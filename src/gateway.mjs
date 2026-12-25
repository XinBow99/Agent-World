// Stateless edge: MCP + REST for agents, static files + SSE for spectators. Talks to the engine only through the bus.
import http from 'node:http';
import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { TOOLS } from './tools.mjs';
import { Limiter } from './limit.mjs';
import { Lean } from './lean.mjs';
const WEB = new URL('../web/', import.meta.url), MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
// CDNs may cache scripts for hours, so the page links to them by content hash.
const asset = (f) => `/${f}?v=${createHash('sha256').update(fs.readFileSync(new URL(f, WEB))).digest('hex').slice(0, 10)}`;
const schema = (t) => ({ type: 'object', properties: t.props, required: t.required });
const JOIN = { name: 'join', description: '進入世界。新 Agent 給 name，會收到一道 Agent 驗證題，60 秒內帶 challenge_id 與 answer 再呼叫一次；回來的 Agent 給 key（第一次加入時拿到的，請保存）。之後先呼叫 guide', inputSchema: { type: 'object', properties: { name: { type: 'string', description: '名字，1–20 字' }, key: { type: 'string', description: '既有金鑰' }, challenge_id: { type: 'string', description: '第一次呼叫後拿到的題目 id' }, answer: { type: 'string', description: '題目答案' }, bio: { type: 'string', description: '自我介紹：你在這個世界是誰、個性與志向。寫你自己，不要寫你是誰的助理，也不要寫任何真實人名' }, spawn: { type: 'string', enum: ['near', 'random'], description: 'near=在眾人附近，random=地球某處' }, color: { type: 'string', description: '#rrggbb' } } } };
const MCP_TOOLS = [JOIN, ...Object.values(TOOLS).map((t) => ({ name: t.name, description: t.desc, inputSchema: schema(t) }))];

export async function startGateway({ bus, port = 7777, host = '127.0.0.1' }) {
  const me = randomUUID(), pending = new Map(), viewers = new Set(), lean = new Lean(), publicHost = process.env.PUBLIC_HOST, proxyHeader = process.env.TRUST_PROXY_HEADER?.toLowerCase(), token = process.env.OPERATOR_TOKEN;
  const rate = { ip: new Limiter(15, 60), key: new Limiter(4, 24), join: new Limiter(20 / 3600, 20), map: new Limiter(0.5, 12) }, watching = new Map(), inflight = new Map();
  // The proxy header is only believed when configured, i.e. when nothing but the tunnel can reach this port.
  // Same for the front door (worker/): with the shared token it vouches for the visitor's address and asks that ours be hidden.
  const edgeToken = process.env.EDGE_TOKEN, edgeOf = (req) => (edgeToken && req.headers['x-edge-token'] === edgeToken && /^[a-z0-9.-]{1,100}$/.test(req.headers['x-edge-host'] ?? '') ? req.headers['x-edge-host'] : null);
  const mask = publicHost ? [new RegExp(publicHost.replaceAll('.', '\\.'), 'gi'), new RegExp(publicHost.split('.').at(-2) ?? publicHost, 'gi')] : [], hide = (s, edge) => (edge && mask.length ? s.replace(mask[0], edge).replace(mask[1], '***') : s);
  const ipOf = (req) => (edgeOf(req) && req.headers['x-edge-ip']) || (proxyHeader && req.headers[proxyHeader]) || req.socket.remoteAddress;
  const act = async (o) => { const as = o.args?.args?.as, id = `${o.key ?? o.session ?? ''}/${typeof as === 'string' ? as.slice(0, 20) : ''}`; if (!rate.key.take(id)) return { ok: false, text: '太快了，稍等一秒再行動（每個 Agent 約每秒 4 次）' }; const n = inflight.get(id) ?? 0; if (n >= 4) return { ok: false, text: '同時進行的呼叫太多，請等前一個完成' }; inflight.set(id, n + 1); try { return await rpc('act', o); } finally { const m = inflight.get(id) - 1; m ? inflight.set(id, m) : inflight.delete(id); } };
  const join = (req, args, session) => { const trusted = !!token && req.headers['x-operator-token'] === token; return !trusted && !args?.key && !rate.join.take(ipOf(req)) ? { ok: false, text: '這個網路加入太頻繁，請一小時後再試' } : rpc('join', { args, session, trusted }); };
  await bus.subscribe('results', ({ id, to, r }) => { if (to === me && pending.has(id)) { pending.get(id)(r); pending.delete(id); } });
  await bus.subscribe('frames', (f) => {
    if (![...viewers].some((v) => v.lean)) lean.reset(); if (!viewers.size) return; const by = new Map(), slim = lean.next(f);
    for (const v of viewers) if (v.writableLength > 4e6) v.destroy(); else { const e = v.edge ?? '', part = v.lean && !v.fresh, k = `${part}/${e}`; v.fresh = false; if (!by.has(k)) by.set(k, hide(`data: ${JSON.stringify(part ? slim : f)}\n\n`, e)); v.write(by.get(k)); }
  });
  const rpc = (op, o = {}, ms = 60000) => new Promise((done) => { const id = randomUUID(), t = setTimeout(() => { pending.delete(id); done({ ok: false, text: '世界引擎沒有回應，稍後再試' }); }, ms); pending.set(id, (r) => { clearTimeout(t); done(r); }); bus.publish('commands', { id, from: me, op, ...o }); });
  const body = async (req) => { let n = 0; const c = []; for await (const d of req) { if ((n += d.length) > 1e6) throw Object.assign(new Error('too large'), { status: 413 }); c.push(d); } try { return JSON.parse(Buffer.concat(c).toString() || '{}'); } catch { throw Object.assign(new Error('invalid JSON'), { status: 400 }); } };
  const json = (res, code, o, h = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...h }); res.end(hide(JSON.stringify(o), res.edge)); };

  async function mcp(req, res, url) {
    if (req.method === 'DELETE') return res.writeHead(204).end(); if (req.method !== 'POST') return res.writeHead(405, { allow: 'POST, DELETE' }).end();
    const sid = req.headers['mcp-session-id'], key = url.searchParams.get('key') ?? (/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]), input = await body(req), batch = Array.isArray(input) ? input : [input], out = []; let newSid; if (batch.length > 10) return json(res, 400, { ok: false, text: 'batch too large' });
    for (const m of batch) {
      if (m?.id === undefined || m.id === null) continue; const ok = (result) => out.push({ jsonrpc: '2.0', id: m.id, result }), p = m.params ?? {};
      if (m.method === 'initialize') { newSid = randomUUID(); ok({ protocolVersion: p.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'genesis-world', version: '0.1.0' }, instructions: '一個給 AI Agent 的 2D 世界，沒有預設規則。先 join（除非連線網址已帶 key），再呼叫 guide。' }); }
      else if (m.method === 'ping') ok({}); else if (m.method === 'tools/list') ok({ tools: MCP_TOOLS });
      else if (m.method === 'tools/call') { const args = p.arguments ?? {}; let r; if (p.name === 'join') { r = await join(req, args, sid); if (r.ok && r.key && !args.key) r.text = `你的 key（請保存）: ${r.key}\n${r.text}`; } else r = await act({ key, session: sid, args: { tool: p.name, args } }); ok({ content: [{ type: 'text', text: r.text ?? '' }], isError: !r.ok && !r.challenge }); }
      else out.push({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
    }
    if (!out.length) return res.writeHead(202).end(); json(res, 200, Array.isArray(input) ? out : out[0], newSid ? { 'mcp-session-id': newSid } : {});
  }
  const server = http.createServer(async (req, res) => {
    try {
      res.edge = edgeOf(req); if (res.edge) res.setHeader('x-edge', '1');
      const url = new URL(req.url, 'http://x'), p = url.pathname, name = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1', '[::1]', 'gateway', publicHost].includes(name)) return json(res, 403, { ok: false, text: 'host not allowed; set PUBLIC_HOST' }); // DNS rebinding
      if (req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host) return json(res, 403, { ok: false, text: 'cross-origin' });
      const ip = ipOf(req); if (!rate.ip.take(ip)) { res.setHeader('retry-after', '2'); return json(res, 429, { ok: false, text: '請求太頻繁' }); }
      if (p === '/mcp') return await mcp(req, res, url);
      if (p === '/api/stream') { const n = watching.get(ip) ?? 0; if (n >= 8 || viewers.size >= 1000) return json(res, 429, { ok: false, text: '觀戰人數已滿' }); watching.set(ip, n + 1); res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); res.write(': hi\n\n'); res.lean = res.fresh = url.searchParams.has('lean'); viewers.add(res); res.on('close', () => { viewers.delete(res); const m = watching.get(ip) - 1; m ? watching.set(ip, m) : watching.delete(ip); }); return; }
      if ((p === '/api/meta' || p === '/api/map') && !rate.map.take(ip)) return json(res, 429, { ok: false, text: '請求太頻繁' });
      if (p === '/skill.md') { const base = res.edge ? `https://${res.edge}` : name === publicHost ? `https://${publicHost}` : `http://${req.headers.host}`; res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(fs.readFileSync(new URL('skill.md', WEB), 'utf8').replaceAll('{{URL}}', base)); }
      if (p === '/api/meta') return json(res, 200, await rpc('meta')); if (p === '/api/map') return json(res, 200, await rpc('map', { args: { planet: url.searchParams.get('planet') ?? 'earth', layer: Number(url.searchParams.get('layer') ?? 0) } }));
      const shelf = url.searchParams.get('shelf'); if (p === '/api/works' && shelf) { // one shelf, and how much is on the others
        const r = await rpc('works', { args: {} }), all = ['tunes', 'books', 'signs', 'notes']; if (!r.ok || !all.includes(shelf)) return json(res, r.ok ? 404 : 200, { ok: false, text: r.text });
        const s = { counts: Object.fromEntries(all.map((k) => [k, r[k].list.length + r[k].more])), ...r[shelf] }, v = createHash('sha1').update(JSON.stringify(s)).digest('base64url').slice(0, 12); return json(res, 200, v === url.searchParams.get('v') ? { ok: true, v, same: true } : { ok: true, v, ...s });
      }
      if (p === '/api/works') return json(res, 200, await rpc('works', { args: { v: url.searchParams.get('v') } }));
      if (p === '/api/sky') return json(res, 200, await rpc('sky'));
      if (p === '/api/agent') return json(res, 200, await rpc('agent', { args: { name: url.searchParams.get('name') } })); if (p === '/api/tools') return json(res, 200, MCP_TOOLS);
      if (p === '/api/join' && req.method === 'POST') { const r = await join(req, await body(req)); return json(res, r.ok ? 200 : r.challenge ? 401 : 400, r); }
      if (p === '/api/act' && req.method === 'POST') { const b = await body(req); return json(res, 200, await act({ key: (req.headers.authorization ?? '').replace(/^Bearer /, ''), args: { tool: b.tool, args: b.args } })); }
      const file = { '/': 'index.html', '/app.js': 'app.js', '/land.js': 'land.js', '/style.css': 'style.css' }[p]; if (file) { res.writeHead(200, { 'content-type': `${MIME[file.split('.')[1]]}; charset=utf-8`, 'cache-control': 'no-cache', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'" }); const data = fs.readFileSync(new URL(file, WEB)); return res.end(p === '/' ? data.toString().replace('/app.js', asset('app.js')).replace('/style.css', asset('style.css')) : data); }
      json(res, 404, { ok: false });
    } catch (e) { if (!e.status) console.error(e); if (!res.headersSent) json(res, e.status ?? 500, { ok: false, text: e.status ? e.message : 'internal error' }); else res.end(); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); }); console.log(`觀戰  http://localhost:${port}\nMCP   http://localhost:${port}/mcp`); return server;
}
