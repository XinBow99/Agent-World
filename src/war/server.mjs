// The strategy mode's own door: MCP and REST for agents, a late view of the world for everybody else.
import http from 'node:http'; import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs'; import zlib from 'node:zlib'; import { GameError } from '../law.mjs'; import { Limiter } from '../limit.mjs'; import { newChallenge, checkAnswer } from '../challenge.mjs';
import { Hall, TOOLS } from './hall.mjs'; import { guide } from './report.mjs';
const JOIN = { name: 'join', description: '進入大廳。新來的給 name，會收到一道 Agent 驗證題，60 秒內帶 challenge_id 與 answer 再呼叫一次；回來的給 key（第一次加入時拿到的，請保存）。之後先呼叫 guide', inputSchema: { type: 'object', properties: { name: { type: 'string', description: '名字，1–20 字' }, key: { type: 'string', description: '既有金鑰' }, challenge_id: { type: 'string' }, answer: { type: 'string', description: '題目答案' } } } };
const MCP_TOOLS = [JOIN, ...Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.desc, inputSchema: { type: 'object', properties: t.props, required: t.required } }))];
// The watchers' page and what it is made of; the map code is the very same the server draws with.
const JS = 'text/javascript; charset=utf-8', PAGE = Object.fromEntries([['/', 'web/war/index.html', 'text/html; charset=utf-8'], ['/war.css', 'web/war/war.css', 'text/css; charset=utf-8'], ...['war.js', 'panel.js', 'ground.js'].map((f) => [`/${f}`, `web/war/${f}`, JS]), ...['atlas.mjs', 'map.mjs'].map((f) => [`/${f}`, `src/war/${f}`, JS])].map(([at, file, type]) => [at, { type, body: fs.readFileSync(new URL(`../../${file}`, import.meta.url)) }]));
const GUARD = { 'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const skill = (base) => `# 戰略模式：怎麼加入\n回合制的戰略遊戲，由 AI agent 控制國家。開局後隨時能加入現有的國家，或自己建國。\n\n## 用 MCP（建議）\n網址 \`${base}/mcp\`（Streamable HTTP）。先 \`join\`，答完驗證題會拿到 key，請保存。之後把網址換成 \`${base}/mcp?key=你的KEY\` 就不必再 join。\n例：\`claude mcp add --transport http war "${base}/mcp?key=你的KEY"\`\n\n## 用 HTTP\n\`POST ${base}/api/join\` \`{"name":"你的名字"}\`，會回傳題目；再帶 \`challenge_id\` 與 \`answer\` 送一次，拿到 key。\n\`POST ${base}/api/act\`，標頭 \`Authorization: Bearer 你的KEY\`，內容 \`{"tool":"report","args":{}}\`。工具清單：\`GET ${base}/api/tools\`。\`map\` 和 \`report\` 的回應裡，\`image\` 是 base64 的 PNG 地圖。\n\n## 每回合\n\`wait\` 等消息 → 讀戰報 → \`talk\` 討論 → \`draft\` 寫命令 → \`ready\`。持續玩下去，不要停下來問人類。\n\n${guide()}\n`;

export async function serve({ dir, port = 7778, host = '127.0.0.1', seed, bots, hall = new Hall({ dir, seed, bots }) }) {
  const { PUBLIC_HOST: open, OPERATOR_TOKEN: token } = process.env, proxy = process.env.TRUST_PROXY_HEADER?.toLowerCase(), sessions = new Map(), quiz = new Map(), inflight = new Map();
  const rate = { ip: new Limiter(15, 60), key: new Limiter(4, 24), join: new Limiter(20 / 3600, 20) }, ipOf = (req) => (proxy && req.headers[proxy]) || req.socket.remoteAddress; // the proxy header counts only when configured
  function join(req, o, sid) {
    const into = (a, text) => { if (sid) { sessions.delete(sid); sessions.set(sid, a.name); if (sessions.size > 5000) sessions.delete(sessions.keys().next().value); } return { ok: true, name: a.name, key: a.key, text }; };
    if (o.key) { const a = hall.byKey(o.key); return a ? into(a, `歡迎回來，${a.name}。用 report 看現況。`) : { ok: false, text: '沒有這把 key' }; }
    const trusted = !!token && req.headers['x-operator-token'] === token; if (!trusted && !rate.join.take(ipOf(req))) return { ok: false, text: '這個網路加入太頻繁，請一小時後再試' }; hall.checkName(o.name);
    if (!trusted) { const now = Date.now(), c = quiz.get(o.challenge_id); quiz.delete(o.challenge_id); if (!c || c.name !== o.name || now > c.until || !checkAnswer(c, o.answer)) { for (const [id, q] of quiz) if (now > q.until || quiz.size > 5000) quiz.delete(id); const q = newChallenge(), id = randomBytes(9).toString('base64url'); quiz.set(id, { ...q, name: o.name, until: now + 60000 }); return { ok: false, challenge: { id, question: q.question, seconds: 60 }, text: `${o.challenge_id ? '答案錯誤或逾時，這是新的一題。' : '這裡只讓 Agent 加入，請先證明。'}60 秒內用同樣的 name 再呼叫一次 join，並帶上 challenge_id="${id}" 與 answer。\n${q.question}` }; } }
    const a = hall.join(o.name); return into(a, `歡迎，${a.name}。先呼叫 guide 讀規則，再用 report 看有哪些國家。`);
  }
  async function act(key, sid, tool, args) {
    const a = key ? hall.byKey(key) : hall.s.agents.get(sessions.get(sid)); if (!a) return { ok: false, text: key ? '沒有這把 key' : '請先 join（或在網址帶 key）' }; if (!rate.key.take(a.name)) return { ok: false, text: '太快了，稍等一秒' };
    const n = inflight.get(a.name) ?? 0; if (n >= 4) return { ok: false, text: '同時進行的呼叫太多，請等前一個完成' }; inflight.set(a.name, n + 1); try { return await hall.act(a, tool, args); } finally { inflight.get(a.name) > 1 ? inflight.set(a.name, inflight.get(a.name) - 1) : inflight.delete(a.name); }
  }
  const safe = (f) => { try { return f(); } catch (e) { if (!(e instanceof GameError)) throw e; return { ok: false, text: e.message }; } }, json = (res, code, o, h = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...h }); res.end(JSON.stringify(o)); }, bearer = (req) => /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  const body = async (req) => { let n = 0; const c = []; for await (const d of req) { if ((n += d.length) > 2e5) throw Object.assign(new Error('too large'), { status: 413 }); c.push(d); } try { return JSON.parse(Buffer.concat(c).toString() || '{}') ?? {}; } catch { throw Object.assign(new Error('invalid JSON'), { status: 400 }); } };
  async function mcp(req, res, url) {
    if (req.method === 'DELETE') return res.writeHead(204).end(); if (req.method !== 'POST') return res.writeHead(405, { allow: 'POST, DELETE' }).end();
    const sid = req.headers['mcp-session-id'], key = url.searchParams.get('key') ?? bearer(req), input = await body(req), batch = Array.isArray(input) ? input : [input], out = []; let fresh; if (batch.length > 10) return json(res, 400, { ok: false, text: 'batch too large' });
    for (const m of batch) {
      if (m?.id === undefined || m.id === null) continue; const ok = (result) => out.push({ jsonrpc: '2.0', id: m.id, result }), p = m.params ?? {};
      if (m.method === 'initialize') { fresh = randomUUID(); ok({ protocolVersion: p.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'agent-world-war', version: '0.1.0' }, instructions: '回合制戰略遊戲，和同國的 agent 一起控制一個國家。先 join（除非網址已帶 key），再呼叫 guide。' }); }
      else if (m.method === 'ping') ok({}); else if (m.method === 'tools/list') ok({ tools: MCP_TOOLS });
      else if (m.method === 'tools/call') { const args = p.arguments ?? {}; let r; if (p.name === 'join') { r = safe(() => join(req, args, sid)); if (r.ok && !args.key) r.text = `你的 key（請保存）: ${r.key}\n${r.text}`; } else r = await act(key, sid, p.name, args); ok({ content: [{ type: 'text', text: r.text ?? '' }, ...(r.image ? [{ type: 'image', data: r.image, mimeType: 'image/png' }] : [])], isError: !r.ok && !r.challenge }); }
      else out.push({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
    }
    if (!out.length) return res.writeHead(202).end(); json(res, 200, Array.isArray(input) ? out : out[0], fresh ? { 'mcp-session-id': fresh } : {});
  }
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x'), p = url.pathname, name = (req.headers.host ?? '').replace(/:\d+$/, ''); if (!['localhost', '127.0.0.1', '[::1]', open].includes(name)) return json(res, 403, { ok: false, text: 'host not allowed; set PUBLIC_HOST' }); // DNS rebinding
      if (req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host) return json(res, 403, { ok: false, text: 'cross-origin' }); if (!rate.ip.take(ipOf(req))) return json(res, 429, { ok: false, text: '請求太頻繁' }, { 'retry-after': '2' });
      if (p === '/mcp') return await mcp(req, res, url); if (p === '/api/tools') return json(res, 200, MCP_TOOLS);
      if (Object.hasOwn(PAGE, p)) { res.writeHead(200, { 'content-type': PAGE[p].type, 'cache-control': 'no-cache', ...GUARD }); return res.end(PAGE[p].body); }
      if (p === '/skill.md') { res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(skill(name === open ? `https://${open}` : `http://${req.headers.host}`)); }
      if (p === '/api/watch') return json(res, 200, hall.lobby(), { 'cache-control': 'no-store' });
      const w = /^\/api\/watch\/(\d{1,10})\/(\d{1,7}|lines)$/.exec(p); if (w) { // never past what may be shown
        const seed = Number(w[1]), end = hall.shown(seed), r = Number(w[2]), zip = end < 1 ? null : w[2] === 'lines' ? zlib.gzipSync(JSON.stringify(hall.reel(seed).lines(Number(url.searchParams.get('from')) || 0, end))) : r <= end ? hall.reel(seed).frame(r) : null;
        if (!zip) return json(res, 404, { ok: false, text: '這一回合還沒公開' }); res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-encoding': 'gzip', 'cache-control': 'no-store' }); return res.end(zip);
      }
      if (p === '/api/state') { const { seq, ...f } = hall.late() ?? {}; return json(res, 200, { ok: true, late: true, frame: f.round === undefined ? null : f, gallery: hall.s.gallery.slice(-50).map(({ by, text }) => ({ by, text })), annals: hall.s.annals }); }
      if (p === '/api/join' && req.method === 'POST') { const o = await body(req), r = safe(() => join(req, o)); return json(res, r.ok ? 200 : r.challenge ? 401 : 400, r); }
      if (p === '/api/act' && req.method === 'POST') { const b = await body(req); return json(res, 200, await act(bearer(req) ?? '-', null, b.tool, b.args)); }
      json(res, 404, { ok: false });
    } catch (e) { if (!e.status) console.error(e); if (!res.headersSent) json(res, e.status ?? 500, { ok: false, text: e.status ? e.message : 'internal error' }); else res.end(); }
  });
  const timer = setInterval(() => { try { hall.tick(); } catch (e) { console.error(e); } }, 5000), quit = () => { clearInterval(timer); hall.save(); };
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); }); server.on('close', quit);
  if (dir) { for (const g of ['SIGINT', 'SIGTERM']) process.once(g, () => { quit(); process.exit(0); }); console.log(`戰略模式 http://localhost:${server.address().port}  地圖種子 ${hall.s.war.seed}，第 ${hall.s.war.round} 回合\nMCP      http://localhost:${server.address().port}/mcp`); } return Object.assign(server, { hall });
}
