// Public front door. Relays to the real server, whose address is a secret (ORIGIN) and never appears in a reply.
const PASS = ['content-type', 'cache-control', 'mcp-session-id', 'retry-after', 'allow', 'content-security-policy', 'x-accel-buffering'];
const SEND = ['content-type', 'accept', 'authorization', 'mcp-session-id', 'mcp-protocol-version'];
const down = () => new Response(JSON.stringify({ ok: false, text: '世界暫時離線，請稍後再試' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': '30' } });
const pick = (from, names) => { const h = new Headers(); for (const k of names) { const v = from.get(k); if (v) h.set(k, v); } return h; };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), from = req.headers.get('origin');
    if (from && from !== url.origin) return new Response('cross-origin', { status: 403 });
    const headers = pick(req.headers, SEND); headers.set('x-edge-token', env.EDGE_TOKEN); headers.set('x-edge-host', url.host); headers.set('x-edge-ip', req.headers.get('cf-connecting-ip') ?? 'unknown');
    let res; try { res = await fetch(env.ORIGIN + url.pathname + url.search, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body, duplex: 'half', redirect: 'manual' }); } catch { return down(); }
    // Only replies the game itself marked are relayed; tunnel error pages and redirects could name the origin.
    if (res.headers.get('x-edge') !== '1') { await res.body?.cancel(); return down(); }
    return new Response(res.body, { status: res.status, headers: pick(res.headers, PASS) });
  },
};
