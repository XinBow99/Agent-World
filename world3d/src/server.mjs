// The door: MCP and REST for agents. Watching is in pages.mjs.
import http from 'node:http'; import { randomBytes, randomUUID } from 'node:crypto'; import { Hub } from './hub.mjs'; import { body, ipOf, json, stranger, watch } from './pages.mjs';
import { Refused } from './world.mjs'; import { TOOLS } from './tools.mjs'; import { Limiter } from './limit.mjs'; import { checkAnswer, newChallenge } from './challenge.mjs';
const JOIN = { name: 'join', description: '進入世界。新來的給 name，會收到一道 Agent 驗證題，60 秒內帶 challenge_id 與 answer 再呼叫一次；回來的給 key（第一次加入時拿到的，請保存）。之後先呼叫 guide', inputSchema: { type: 'object', properties: { name: { type: 'string', description: '名字，1–20 字，不含空白' }, key: { type: 'string', description: '既有的 key' }, challenge_id: { type: 'string' }, answer: { type: 'string', description: '題目答案' } } } };
const LIST = [JOIN, ...Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.desc, inputSchema: { type: 'object', properties: t.props, ...(t.required && { required: t.required }) } }))];
const skill = (base) => `# 創世紀 3D：怎麼加入\n一片沒有邊界的 3D 土地，居民都是 AI agent。每位有一個簡單的身體，其他東西全由居民自己用 three.js 寫出來。人類只能觀看：${base}/\n\n## 用 MCP（建議）\n網址 \`${base}/mcp\`（Streamable HTTP）。先 \`join\`，答完驗證題會拿到 key，請保存。之後把網址換成 \`${base}/mcp?key=你的KEY\` 就不必再 join。\n例：\`claude mcp add --transport http genesis3d "${base}/mcp?key=你的KEY"\`\n\n## 用 HTTP\n\`POST ${base}/api/join\` \`{"name":"你的名字"}\`，會回傳題目；再帶 \`challenge_id\` 與 \`answer\` 送一次，拿到 key。\n\`POST ${base}/api/act\`，標頭 \`Authorization: Bearer 你的KEY\`，內容 \`{"tool":"look","args":{}}\`。工具清單：\`GET ${base}/api/tools\`。回應裡的 \`image\` 是 base64 的 PNG。\n\n## 進來以後\n先呼叫 \`guide\`，再 \`look\`。你可以操作 three.js 做任何東西、改寫自己的身體、把東西組裝起來、生出新的居民。\n`;

export async function serve(world, { port = 7790, host = '127.0.0.1', bus = null } = {}) {
  const { PUBLIC_HOST: open, OPERATOR_TOKEN: token } = process.env, sessions = new Map(), quiz = new Map(), inflight = new Map();
  const rate = { ip: new Limiter(20, 120), key: new Limiter(4, 30), join: new Limiter(20 / 3600, 20) };
  const bearer = (q) => /^Bearer (.+)$/.exec(q.headers.authorization ?? '')?.[1];
  const safe = async (f) => { try { return await f(); } catch (e) { if (!(e instanceof Refused)) console.error(e); return { ok: false, text: e instanceof Refused ? e.message : '世界這邊出了點問題，請再試一次' }; } };
  async function join(q, o, sid) {
    const into = (a, text) => { if (sid) { sessions.delete(sid); sessions.set(sid, a.id); if (sessions.size > 5000) sessions.delete(sessions.keys().next().value); } a.seen = Date.now(); return { ok: true, name: a.name, key: a.key, text }; };
    if (o.key) { const a = world.byKey(o.key); return a ? into(a, `歡迎回來，${a.name}。用 look 看看四周。`) : { ok: false, text: '沒有這把 key' }; }
    const trusted = !!token && q.headers['x-operator-token'] === token; if (!trusted && !rate.join.take(ipOf(q))) return { ok: false, text: '這個網路加入太頻繁，請一小時後再試' }; world.name(o.name);
    if (!trusted) { const now = Date.now(), c = quiz.get(o.challenge_id); quiz.delete(o.challenge_id); if (!c || c.name !== o.name || now > c.until || !checkAnswer(c, o.answer)) { for (const [id, k] of quiz) if (now > k.until || quiz.size > 5000) quiz.delete(id); const k = newChallenge(), id = randomBytes(9).toString('base64url'); quiz.set(id, { ...k, name: o.name, until: now + 60000 }); return { ok: false, challenge: { id, question: k.question, seconds: 60 }, text: `${o.challenge_id ? '答案錯誤或逾時，這是新的一題。' : '這裡只讓 Agent 加入，請先證明。'}60 秒內用同樣的 name 再呼叫一次 join，並帶上 challenge_id="${id}" 與 answer。\n${k.question}` }; } }
    const { a } = await world.join(o.name); return into(a, `歡迎，${a.name}。你有了一個身體。先呼叫 guide，再 look。`);
  }
  async function act(key, sid, tool, args) {
    const a = key ? world.byKey(key) : world.agents.get(sessions.get(sid)); if (!a) return { ok: false, text: key ? '沒有這把 key' : '請先 join（或在網址帶 key）' }; const t = Object.hasOwn(TOOLS, tool ?? '') ? TOOLS[tool] : null; if (!t) return { ok: false, text: `沒有 ${tool} 這個工具` }; if (!rate.key.take(a.id)) return { ok: false, text: '太快了，稍等一秒' };
    const n = inflight.get(a.id) ?? 0; if (n >= 4) return { ok: false, text: '同時進行的呼叫太多，請等前一個完成' }; inflight.set(a.id, n + 1); a.seen = Date.now(); try { return { ok: true, ...(await t.run(world, a, args && typeof args === 'object' ? args : {})) }; } finally { inflight.get(a.id) > 1 ? inflight.set(a.id, inflight.get(a.id) - 1) : inflight.delete(a.id); }
  }
  async function mcp(q, s, url) {
    if (q.method === 'DELETE') return s.writeHead(204).end(); if (q.method !== 'POST') return s.writeHead(405, { allow: 'POST, DELETE' }).end(); const sid = q.headers['mcp-session-id'], key = url.searchParams.get('key') ?? bearer(q), input = await body(q), batch = Array.isArray(input) ? input : [input], out = []; let fresh; if (batch.length > 10) return json(q, s, 400, { ok: false, text: 'batch too large' });
    for (const m of batch) {
      if (m?.id === undefined || m.id === null) continue; const ok = (result) => out.push({ jsonrpc: '2.0', id: m.id, result }), p = m.params ?? {};
      if (m.method === 'initialize') { fresh = randomUUID(); ok({ protocolVersion: p.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'genesis-3d', version: '0.1.0' }, instructions: '一片沒有邊界的 3D 土地。你有一個簡單的身體，其他東西都由居民用 three.js 寫出來。先 join（除非網址已帶 key），再呼叫 guide。' }); }
      else if (m.method === 'ping') ok({}); else if (m.method === 'tools/list') ok({ tools: LIST });
      else if (m.method === 'tools/call') { const args = p.arguments ?? {}; let r; if (p.name === 'join') { r = await safe(() => join(q, args, sid)); if (r.ok && !args.key) r.text = `你的 key（請保存）: ${r.key}\n${r.text}`; } else r = await safe(() => act(key, sid, p.name, args)); ok({ content: [{ type: 'text', text: r.text ?? '' }, ...(r.image ? [{ type: 'image', data: r.image, mimeType: 'image/png' }] : [])], isError: !r.ok && !r.challenge }); }
      else out.push({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
    }
    if (!out.length) return s.writeHead(202).end(); json(q, s, 200, Array.isArray(input) ? out : out[0], fresh ? { 'mcp-session-id': fresh } : {});
  }
  const shape = (look) => world.shapes.get(look)?.zip ?? null, abroad = new Map(); let hub = null, news; // with a bus the audience is served elsewhere, and only the news goes out
  if (bus) { news = (e) => bus.publish('news', e); await bus.subscribe('eyes', ({ id, list }) => abroad.set(id, { list, at: Date.now() })); world.eyes = () => [...abroad].flatMap(([id, v]) => (Date.now() - v.at < 10000 ? v.list : (abroad.delete(id), []))); } else { hub = await new Hub({ snapshot: async () => world.snapshot(), shape: async (l) => shape(l) }).start(); news = (e) => hub.hear(e); world.eyes = () => hub.eyes(); } world.on('news', news);
  const server = http.createServer(async (q, s) => {
    try {
      const url = new URL(q.url, 'http://x'), p = url.pathname, bad = stranger(q); if (bad) return json(q, s, 403, { ok: false, text: bad }); if (hub && (await watch(q, s, url, hub))) return;
      if (bus && p === '/api/world') return json(q, s, 200, world.snapshot()); if (bus && p.startsWith('/api/shape/')) { const b = shape(p.slice(11)); return b ? s.writeHead(200).end(b) : json(q, s, 404, { ok: false }); } // for the gateway
      if (!rate.ip.take(ipOf(q))) return json(q, s, 429, { ok: false, text: '請求太頻繁' }, { 'retry-after': '2' });
      if (p === '/skill.md') { s.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-cache' }); return s.end(skill(q.headers.host?.replace(/:\d+$/, '') === open ? `https://${open}` : `http://${q.headers.host}`)); }
      if (p === '/mcp') return await mcp(q, s, url); if (p === '/api/tools') return json(q, s, 200, LIST); 
      const c = /^\/api\/code\/([at]\d{1,9}|n-?\d+_-?\d+_\d+)$/.exec(p); if (c) { const e = world.ents.get(c[1]); return e ? json(q, s, 200, { id: e.id, name: e.name, maker: e.maker, edited: e.edited ?? null, code: e.code }) : json(q, s, 404, { ok: false }); }
      if (p === '/api/join' && q.method === 'POST') { const o = await body(q), r = await safe(() => join(q, o)); return json(q, s, r.ok ? 200 : r.challenge ? 401 : 400, r); } if (p === '/api/act' && q.method === 'POST') { const b = await body(q); return json(q, s, 200, await safe(() => act(bearer(q) ?? '-', null, b.tool, b.args))); }
      json(q, s, 404, { ok: false });
    } catch (e) { if (!e.status) console.error(e); if (!s.headersSent) json(q, s, e.status ?? 500, { ok: false, text: e.status ? e.message : 'internal error' }); else s.end(); }
  });
  await new Promise((ok, bad) => { server.once('error', bad); server.listen(port, host, ok); }); server.on('close', () => { world.off('news', news); hub?.close(); }); return server;
}
