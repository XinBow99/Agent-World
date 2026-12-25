import { lands, nameSpot } from './land.js';
const $ = (id) => document.getElementById(id), cv = $('map'), cx = cv.getContext('2d', { alpha: false }), mini = $('mini').getContext('2d');
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; }; // text only, never innerHTML: agents write these strings
let M, map, base, W = 1, H = 1, planet = 'earth', layer = 0, agents = [], bots = [], mobs = [], hazards = [], tick = 0, follow = null, detail = null, polities = [], ext = null, era = null, news = [], talk = [], works = null, shelf = 'tunes', solo = null, loading = 0;
const cam = { x: 0, y: 0, z: 14 }, pos = new Map(), mod = (a, n) => ((a % n) + n) % n;

// ---- colours & sprites
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgbCache = new Map();
const rgb = (c) => { let v = rgbCache.get(c); if (!v) { probe.fillStyle = '#000'; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); v = [...probe.getImageData(0, 0, 1, 1).data]; rgbCache.set(c, v); } return v; };
const shade = (c, f) => { const [r, g, b] = rgb(c); return `rgb(${Math.min(255, r * f)},${Math.min(255, g * f)},${Math.min(255, b * f)})`; };
const sprites = new Map(), art = new WeakMap();
function artwork(k) { // pixels the residents drew; the object is replaced when they redraw it
  let s = art.get(k); if (s) return s; const rows = k.rows.map((r) => [...r]); s = document.createElement('canvas'); s.width = Math.max(1, ...rows.map((r) => r.length)); s.height = rows.length; art.set(k, s); const g = s.getContext('2d');
  rows.forEach((r, y) => r.forEach((ch, x) => { const c = Object.hasOwn(k.colors, ch) && k.colors[ch]; if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } })); return s;
}
const paintArt = (k, X, Y, z) => { const s = artwork(k), w = k.size * z, h = w * s.height / s.width; cx.drawImage(s, Math.round(X - w / 2), Math.round(Y - h), Math.round(w), Math.round(h)); }; // X = middle, Y = foot
function sprite(b, v) {
  const k = `${b.id}:${v}`; let s = sprites.get(k); if (s) return s; s = document.createElement('canvas'); s.width = s.height = 16; sprites.set(k, s); const g = s.getContext('2d'), c = b.color, R = (x, y, w, h, f = 1, col = c) => { g.fillStyle = shade(col, f); g.fillRect(x, y, w, h); };
  switch (b.shape) {
    case 'tree': R(7, 10, 2, 6, 1, '#6a4526'); R(3, 2 + v, 10, 8, .8); R(4, 1 + v, 8, 7); R(5, 2 + v, 3, 2, 1.35); break;
    case 'pine': R(7, 12, 2, 4, 1, '#5a3a22'); R(2, 9, 12, 4, .75); R(4, 5, 8, 4, .95); R(6, 1, 4, 4, 1.2); break;
    case 'bush': R(3, 7, 10, 7, 1, '#3f7a3a'); for (const [x, y] of [[4, 8], [8, 9], [6, 12], [11, 8 + v]]) R(x, y, 2, 2); break;
    case 'grass': for (let i = 0; i < 5; i++) R(2 + i * 3, 9 - ((i + v) % 3), 1, 6, .8 + (i % 2) * .3); break;
    case 'flower': R(7, 8, 1, 6, 1, '#4f8a45'); R(5 + v, 5, 5, 4); R(7 + v, 6, 1, 2, 1, '#ffe27a'); break;
    case 'plant': R(7, 4, 2, 11); R(4, 6 + v, 3, 2, 1.1); R(9, 8, 3, 2, .9); break;
    case 'rock': R(0, 0, 16, 16, .92 + v * .05); R(0, 0, 16, 3, 1.25); R(3 + v * 3, 7, 5, 2, .75); R(9 - v, 12, 5, 1, .8); break;
    case 'ore': if (b.rock) { R(0, 0, 16, 16, 1, '#65626a'); R(0, 0, 16, 3, 1.25, '#65626a'); } for (const [x, y] of [[3, 4], [9, 3], [6, 8], [11, 10], [2, 11]]) { R(x, y + v, 4, 3); R(x, y + v, 2, 1, 1.4); } break;
    case 'wall': R(0, 0, 16, 16, .85); R(0, 0, 16, 4, 1.3); R(0, 9, 16, 1, .6); R(5, 4, 1, 5, .6); R(11, 10, 1, 6, .6); break;
    case 'door': R(2, 0, 12, 16, .7); R(3, 1, 10, 15, 1.2); R(10, 8, 2, 2, 1, '#f0d060'); break;
    case 'light': R(7, 7, 2, 8, 1, '#5a4026'); R(5, 2, 6, 6); R(7, 3, 2, 3, 1.5); break;
    case 'flag': R(3, 1, 1, 14, 1, '#e8e4d8'); R(4, 1, 9, 6); R(4, 5, 9, 2, .8); break;
    case 'bed': R(2, 2, 12, 13); R(3, 2, 10, 4, 1, '#f4f0e6'); break;
    case 'box': R(2, 4, 12, 11, .8); R(2, 4, 12, 4, 1.25); R(7, 7, 2, 3, 1, '#e8d080'); break;
    case 'pile': R(1, 9, 6, 6, .85); R(6, 6, 6, 9, 1.15); R(11, 10, 4, 5, .7); R(7, 7, 3, 2, 1.4); break;
    case 'grave': R(5, 3, 6, 12, .8); R(3, 6, 10, 3); break;
    case 'sign': R(7, 8, 2, 7, .7); R(2, 2, 12, 7); R(4, 4, 8, 1, .5); R(4, 6, 6, 1, .5); break;
    case 'shaft': R(2, 2, 12, 12); R(4, 2, 1, 12, 1, '#a87a48'); R(11, 2, 1, 12, 1, '#a87a48'); for (const y of [4, 7, 10]) R(4, y, 8, 1, 1, '#a87a48'); break;
    case 'statue': R(4, 13, 8, 3, .7); R(6, 5, 4, 8); R(6, 1, 4, 4, 1.1); break;
    case 'machine': R(1, 3, 14, 12, .75); R(1, 3, 14, 4, 1.25); R(4, 9, 4, 4, .45); R(11, 9, 2, 2, 1, '#7af09a'); break;
    default: R(1, 4, 14, 11, .8); R(1, 4, 14, 4, 1.25); R(4, 10, 8, 2, .55);
  } return s;
}
const colorAt = (i) => { const b = M.blocks[map.block[i]], g = M.grounds[map.ground[i]]; return rgb(b?.color && map.block[i] ? b.color : g.color); };
function paint(i) { const [r, g, b] = colorAt(i), j = i * 4; base.img.data.set([r, g, b, 255], j); }

async function loadMap() {
  const n = ++loading, r = await (await fetch(`/api/map?planet=${planet}&layer=${layer}`)).json(); if (n !== loading) return; if (!r.ok) { setTimeout(() => { if (n === loading) loadMap(); }, 2500); return; } // throttled: try again rather than stay blank
  const bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const m = { ground: bin(r.ground), block: new Uint16Array(bin(r.block).buffer) }; W = r.w; H = r.h; map = m; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); base = { c, g, img: g.createImageData(W, H), dirty: true }; for (let i = 0; i < W * H; i++) paint(i);
}
async function init() {
  const m = await (await fetch('/api/meta')).json(); if (!m.ok) throw new Error(m.text); const first = !M; M = m; tick = m.t; agents = m.agents; polities = m.polities; ext = m.ext; era = m.era; news = []; talk = []; record(m.chronicle); hazards = m.hazards ?? []; sprites.clear();
  if (first) { cam.x = m.spawn.x; cam.y = m.spawn.y; $('layer').append(...m.layers.map((l, i) => new Option(l, i))); } planets(m.planets.some((p) => p.id === 'earth') ? m.planets : [{ id: 'earth', zh: '地球' }]); await loadMap(); render();
}
function planets(ps) { const s = $('planet'); if (s.options.length === ps.length) return; s.replaceChildren(...ps.map((p) => new Option(p.zh, p.id))); s.value = planet; }
async function go(p, l) { if (p === planet && l === layer) return; planet = p; layer = l; $('planet').value = p; $('layer').value = l; map = null; await loadMap(); }

let es, heard = 0, again; setInterval(() => { if (es?.readyState === 1 && Date.now() - heard > 10000) { es.close(); lost(); } }, 2000); // connected but silent: start over
function connect() { // on (re)connect, reload everything: the world moved on without us
  es = new EventSource('/api/stream'); es.onopen = async () => { heard = Date.now(); try { await init(); $('offline').hidden = true; } catch { es.close(); lost(); } }; es.onerror = () => { es.close(); lost(); }; es.onmessage = (e) => { heard = Date.now(); frame(JSON.parse(e.data)); };
}
const lost = () => { $('offline').hidden = false; clearTimeout(again); again = setTimeout(connect, 2000); };
/** What was said and what happened are kept apart, so a long conversation never pushes events off the list. */
function record(list) { for (const e of list) (e.type === 'say' ? talk : news).push(e); for (const l of [news, talk]) l.splice(0, l.length - 300); }
function frame(f) {
  if (!M) return; tick = f.t; for (const a of f.agents) { const i = agents.findIndex((q) => q.name === a.name); if (i < 0) agents.push(a); else agents[i] = a; } if (f.gone) { agents = agents.filter((q) => !f.gone.includes(q.name)); if (f.gone.includes(follow)) follow = detail = null; } mobs = f.mobs.filter((m) => m[1] !== 'robot'); bots = f.mobs.filter((m) => m[1] === 'robot').map(([name, , p, l, x, y, , o]) => ({ name, p, l, x, y, ...o, bot: true })); if (follow && ![...agents, ...bots].some((q) => q.name === follow)) follow = detail = null; hazards = f.hazards ?? []; M.climate = f.climate; for (const r of f.reg) { if (r.item) M.items[r.item.id] = r.item; if (r.block) { const i = M.blocks.findIndex((q) => q.id === r.block.id); if (i < 0) M.blocks.push(r.block); else { M.blocks[i] = r.block; for (const v of [0, 1]) sprites.delete(`${r.block.id}:${v}`); } } if (r.mob) M.mobs[r.mob.id] = r.mob; }
  if (map) for (const [p, l, i, g, b] of f.tiles) if (p === planet && l === layer) { map.ground[i] = g; map.block[i] = b; paint(i); base.dirty = true; }
  if (f.music) hear(f.music); if (f.watch) { M.emergence = f.watch.emergence; const s = f.watch.day; if (s && M.stats.at(-1)?.day !== s.day) M.stats.push(s); }
  record(f.events); if (f.polities) { polities = f.polities; ext = f.ext; era = f.era, M.night = era.night; planets(f.planets); }
  const a = follow && [...agents, ...bots].find((q) => q.name === follow); if (a) go(a.p, a.l); render();
}

// ---- map drawing
function resize() { const d = devicePixelRatio || 1; cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; } new ResizeObserver(resize).observe(cv);
const lights = [], tall = [];
function draw() {
  requestAnimationFrame(draw); const w = cv.width, h = cv.height, d = devicePixelRatio || 1; cx.imageSmoothingEnabled = false; cx.fillStyle = '#0d1b22'; cx.fillRect(0, 0, w, h); if (!map) return;
  if (base.dirty) { base.g.putImageData(base.img, 0, 0); base.dirty = false; }
  for (const a of [...agents, ...bots]) { let p = pos.get(a.name); if (!p || p.p !== a.p || p.l !== a.l || Math.abs(p.x - a.x) > 6 || Math.abs(p.y - a.y) > 6) pos.set(a.name, (p = { x: a.x, y: a.y, p: a.p, l: a.l })); p.x += (a.x - p.x) * .2; p.y += (a.y - p.y) * .2; }
  const f = follow && pos.get(follow); if (f) { let dx = f.x + .5 - cam.x; if (dx > W / 2) dx -= W; if (dx < -W / 2) dx += W; cam.x = mod(cam.x + dx * .12, W); cam.y += (f.y + .5 - cam.y) * .12; }
  const z = cam.z * d, x0 = Math.floor(cam.x - w / 2 / z), y0 = Math.floor(cam.y - h / 2 / z), nx = Math.ceil(w / z) + 2, ny = Math.ceil(h / z) + 2, sx = (x) => Math.round((x - cam.x) * z + w / 2), sy = (y) => Math.round((y - cam.y) * z + h / 2), near = (x) => cam.x + mod(x - cam.x + W / 2, W) - W / 2; lights.length = tall.length = 0;
  if (cam.z < 7) for (let k = Math.floor(x0 / W); k * W < x0 + nx; k++) cx.drawImage(base.c, sx(k * W), sy(0), sx((k + 1) * W) - sx(k * W), sy(H) - sy(0));
  else for (let j = Math.max(0, y0); j < Math.min(H, y0 + ny + 4); j++) for (let i = x0 - 2; i < x0 + nx + 2; i++) { // a margin, for tall things standing just outside
    const t = j * W + mod(i, W), g = M.grounds[map.ground[t]], b = map.block[t], X = sx(i), Y = sy(j), Wd = sx(i + 1) - X, Hd = sy(j + 1) - Y, v = (t * 2654435761 >>> 28) & 3; cx.fillStyle = v & 1 ? g.color : (g._d ??= shade(g.color, .96)); cx.fillRect(X, Y, Wd, Hd); if (g.water && ((t + (tick >> 3)) % 11 === 0)) { cx.fillStyle = 'rgba(255,255,255,.14)'; cx.fillRect(X + Wd * .2, Y + Hd * .5, Wd * .6, Hd * .08); }
    if (b) { const q = M.blocks[b]; if (q) { if (q.look) tall.push([q.look, X + Wd / 2, Y + Hd]); else cx.drawImage(sprite(q, v & 1), X, Y, Wd, Hd); if (q.light) lights.push([X + Wd / 2, Y + Hd / 2, q.light * z]); } }
  }
  for (const [k, X, Y] of tall) paintArt(k, X, Y, z);
  territory(z, d, w, h, sx, sy, near);
  if (cam.z >= 4) for (const [, kind, p, l, x, y, tame] of mobs) if (p === planet && l === layer) { const q = M.mobs[kind] ?? { color: '#888' }, X = sx(near(x)), Y = sy(y); cx.fillStyle = q.color; cx.fillRect(X + z * .15, Y + z * .35, z * .7, z * .4); cx.fillRect(X + z * .65, Y + z * .15, z * .3, z * .3); cx.fillStyle = tame ? '#2b7a78' : q.hostile ? '#ff3a2a' : '#111'; cx.fillRect(X + z * .78, Y + z * .23, z * .1, z * .1); }
  for (const q of hazards) if (q.p === planet && !layer) { const X = sx(near(q.x) + .5), Y = sy(q.y + .5), r = (q.r + .5) * z; cx.globalAlpha = q.on ? .22 : .1; cx.fillStyle = q.color; cx.fillRect(X - r, Y - r, 2 * r, 2 * r); cx.globalAlpha = 1; cx.strokeStyle = q.color; cx.lineWidth = 2 * d; if (!q.on) cx.setLineDash([6 * d, 6 * d]); cx.strokeRect(X - r, Y - r, 2 * r, 2 * r); cx.setLineDash([]); label(q.on ? q.zh : `${q.zh}將至`, X, Y - r - 6 * d, q.color, 14 * d); for (const i of q.fire ?? []) { const fx = sx(near(i % W)), fy = sy(Math.floor(i / W)); cx.fillStyle = (tick + i) & 2 ? '#ff7a1a' : '#ffc23a'; cx.fillRect(fx + z * .2, fy + z * .15, z * .6, z * .75); } }
  if (M.climate && planet === 'earth' && !layer) for (const q of M.climate.all) { cx.fillStyle = { ice: 'rgba(205,232,255,.38)', heat: 'rgba(255,96,24,.24)', drought: 'rgba(214,160,52,.3)', rain: 'rgba(40,84,140,.34)', veil: 'rgba(58,50,56,.45)' }[q.kind]; for (const [a, b] of q.bands) cx.fillRect(0, sy(a), w, sy(b) - sy(a)); }
  const day = (tick % M.day) / M.day, dark = layer ? .4 : day > M.night ? Math.min(1, (day - M.night) * 14, (1 - day) * 14) * .55 : 0; if (dark) { cx.fillStyle = `rgba(8,14,42,${dark})`; cx.fillRect(0, 0, w, h); cx.globalCompositeOperation = 'lighter'; for (const [X, Y, r] of lights) { const g = cx.createRadialGradient(X, Y, 0, X, Y, r * .7); g.addColorStop(0, `rgba(255,170,80,${dark * .6})`); g.addColorStop(1, 'rgba(255,170,80,0)'); cx.fillStyle = g; cx.fillRect(X - r, Y - r, r * 2, r * 2); } cx.globalCompositeOperation = 'source-over'; }
  for (const a of agents) { if (a.p !== planet || a.l !== layer) continue; const p = pos.get(a.name), s = Math.max(z, 9 * d), X = sx(near(p.x) + .5), Y = sy(p.y + .5); cx.globalAlpha = a.idle ? .55 : 1; cx.fillStyle = '#14262e'; cx.fillRect(X - s * .33, Y - s * .53, s * .66, s * 1.02); cx.fillStyle = '#f0c8a0'; cx.fillRect(X - s * .25, Y - s * .45, s * .5, s * .36); cx.fillStyle = a.color; cx.fillRect(X - s * .25, Y - s * .1, s * .5, s * .5); cx.fillStyle = '#14262e'; cx.fillRect(X - s * .13, Y - s * .3, s * .08, s * .1); cx.fillRect(X + s * .07, Y - s * .3, s * .08, s * .1); const [armor, arm] = (a.outfit ?? []).map((id) => M.items[id]?.look); if (armor) paintArt(armor, X, Y + s * .5, s); if (arm) paintArt(arm, X + s * .5, Y + s * .4, s); cx.globalAlpha = 1; label(a.name, X, Y - s * .7, a.name === follow ? '#ffd75e' : '#fff', 12 * d); if (a.said) bubble(a.said, X, Y - s * .7 - 16 * d, d); }
  for (const r of bots) { if (r.p !== planet || r.l !== layer) continue; const p = pos.get(r.name); if (!p) continue; const s = Math.max(z, 9 * d), X = sx(near(p.x) + .5), Y = sy(p.y + .5), q = (x, y, w, h, c) => { cx.fillStyle = c; cx.fillRect(X + s * x, Y + s * y, s * w, s * h); }; cx.globalAlpha = r.state ? .6 : 1; // a machine: square and grey, on treads, one lit eye; the chest is its owner's colour
    q(-.04, -.72, .08, .2, '#14262e'); q(-.09, -.8, .18, .12, r.state ? '#5b6a70' : '#ffb02e'); q(-.44, -.54, .88, 1.04, '#14262e'); q(-.36, -.46, .72, .36, '#aebbc0'); q(-.26, -.36, .52, .14, '#14262e'); q(-.08, -.36, .2, .14, r.state ? '#5b6a70' : '#59e0ff'); q(-.36, -.04, .72, .3, '#7d8b91'); q(-.2, 0, .4, .2, r.color); q(-.4, .32, .8, .14, '#46545a'); cx.globalAlpha = 1; label(`⚙ ${r.name}`, X, Y - s * .9, r.name === follow ? '#ffd75e' : '#8fe3f5', 11 * d); }
  const mw = 256, mh = 128; mini.imageSmoothingEnabled = false; mini.drawImage(base.c, 0, 0, mw, mh); for (const a of agents) if (a.p === planet && a.l === layer) { mini.fillStyle = '#000'; mini.fillRect(a.x / W * mw - 3, a.y / H * mh - 3, 6, 6); mini.fillStyle = a.color; mini.fillRect(a.x / W * mw - 2, a.y / H * mh - 2, 4, 4); } for (const r of bots) if (r.p === planet && r.l === layer) { mini.fillStyle = '#59e0ff'; mini.fillRect(r.x / W * mw - 1, r.y / H * mh - 1, 3, 3); } mini.strokeStyle = '#fff'; mini.strokeRect((mod(cam.x, W) - w / 2 / z) / W * mw, (cam.y - h / 2 / z) / H * mh, w / z / W * mw, h / z / H * mh);
}
let land = { of: null };
/** One border and one name for each connected piece of a nation. Drawn just inside its edge, so neighbours' borders do not cover each other. */
function territory(z, d, w, h, sx, sy, near) {
  if (land.of !== polities || land.planet !== planet || land.W !== W) { const key = JSON.stringify([planet, W, polities.map((p) => [p.name, p.color, p.claims])]); land = { of: polities, planet, W, key, list: key === land.key ? land.list : lands(polities, planet, W, H) }; } const names = [];
  for (const q of land.list) {
    const mid = (q.x0 + q.x1) / 2, off = near(mid) - mid, path = new Path2D(); if (sx(q.x1 + off) < 0 || sx(q.x0 + off) > w) continue;
    for (const { pts, open } of q.loops) { pts.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](sx(x + off), sy(y))); if (!open) path.closePath(); }
    const whole = q.loops.every((l) => !l.open); cx.save(); if (whole) cx.clip(path, 'evenodd'); cx.strokeStyle = q.p.color; cx.lineWidth = (whole ? 4 : 2) * d; cx.setLineDash([8 * d, 5 * d]); cx.stroke(path); cx.restore();
    const top = 84 * d, at = nameSpot(q, cam.x - w / 2 / z - off, cam.x + w / 2 / z - off, cam.y + (top - h / 2) / z); if (at) names.push([q.p, sx(at.x + off), at.edge ? sy(at.y) - 6 * d : top + 14 * d]);
  }
  const put = []; for (const [p, x, y] of names) { if (y > h + 20 * d) continue; cx.font = `700 ${14 * d}px "Microsoft JhengHei UI","Noto Sans TC",sans-serif`; const half = cx.measureText(p.name).width / 2 + 6 * d; if (put.some((q) => q.p === p && Math.abs(q.x - x) < q.half + half && Math.abs(q.y - y) < 20 * d)) continue; put.push({ p, x, y, half }); label(p.name, x, y, p.color, 14 * d); }
}
function label(t, x, y, c, s) { cx.font = `700 ${s}px "Microsoft JhengHei UI","Noto Sans TC",sans-serif`; cx.textAlign = 'center'; cx.lineWidth = s / 4; cx.lineJoin = 'round'; cx.strokeStyle = 'rgba(10,20,26,.85)'; cx.strokeText(t, x, y); cx.fillStyle = c; cx.fillText(t, x, y); }
function bubble(t, x, y, d) { t = t.length > 26 ? `${t.slice(0, 25)}…` : t; cx.font = `${12 * d}px "Microsoft JhengHei UI","Noto Sans TC",sans-serif`; const w = cx.measureText(t).width + 14 * d; cx.fillStyle = '#fbfbf5'; cx.beginPath(); cx.roundRect(x - w / 2, y - 18 * d, w, 22 * d, 4 * d); cx.fill(); cx.fillStyle = '#14262e'; cx.textAlign = 'center'; cx.fillText(t, x, y - 3 * d); }

// ---- panels. Only the visible one is rebuilt, and only when its data changed.
let tab = 'agents', lastKey = ''; const time = (t) => `${Math.floor(t / M.day) + 1}日 ${String(Math.floor((t % M.day) / 100)).padStart(2, '0')}時`;
const DO = { drink: '喝水', gather: '採集', craft: '製作', build: '建造', move_to: '移動', hunt: '狩獵', rest: '休息', research: '研究', study: '思考', survey: '勘查', launch: '飛行', attack: '戰鬥', eat: '進食', plant: '種植', demolish: '拆除', wait: '等待', store: '存放', take: '拿取', teach: '教學', change_layer: '挖掘', use: '施作', invent: '發明', write_book: '寫書', read_book: '閱讀', play: '奏樂', ritual: '儀式', feed: '餵食', herd: '放牧', fish: '抓魚', write_letter: '寫信', read_letter: '讀信', copy_book: '抄書', throw: '投擲', carry: '搬運', lock: '弄門鎖' };
const nm = (i) => M.items[i]?.zh ?? i, inv = (o) => Object.entries(o ?? {}).map(([k, v]) => `${nm(k)}×${v}`).join('、') || '空', bar = (v, c) => { const s = el('span'); s.style.setProperty('--v', `${v}%`); s.style.setProperty('--c', c); return s; };
function render() {
  $('clock').textContent = `${time(tick)}${era.season ? `　${era.season}季` : ''}${M.climate ? `　${M.climate.zh}` : ''}　${era.name}　人口 ${agents.length}${bots.length ? `　機器人 ${bots.length}` : ''}`;
  const key = { agents: () => JSON.stringify([agents.map(({ x, y, ...a }) => a), bots.map(({ x, y, ...r }) => r), follow, detail]), news: () => news.at(-1)?.t + news.length + (news.at(-1)?.text ?? ''), talk: () => JSON.stringify([talk.at(-1), talk.length, follow]), works: () => JSON.stringify([works?.v, shelf, solo?.id, follow]), states: () => JSON.stringify(polities), ext: () => JSON.stringify(ext), tech: () => JSON.stringify(era), watch: () => JSON.stringify([M.stats.at(-1), M.emergence]) }[tab](); if (key === lastKey) return; lastKey = key;
  const p = $(`p-${tab}`), at = p.scrollTop, focus = document.activeElement?.dataset?.name, open = new Set([...p.querySelectorAll('details[open]')].map((q) => q.dataset.id ?? 'invite')); p.replaceChildren(...PANEL[tab]()); for (const q of p.querySelectorAll('details')) q.open = open.has(q.dataset.id ?? 'invite'); p.scrollTop = at; if (focus) p.querySelector(`[data-name="${CSS.escape(focus)}"]`)?.focus();
}
const fold = (id, head, ...kids) => { const s = el('summary', {}, head), n = el('details', {}, s, ...kids); n.dataset.id = s.dataset.name = id; return n; };
const person = (who, id) => { const b = el('button', { className: 'who', title: `在地圖上看 ${who}`, onclick: () => { if (follow !== who) pick(who); } }, el('i'), who), a = agents.find((q) => q.name === who); b.firstChild.style.background = a?.color ?? '#7d8b91'; b.disabled = !a; b.dataset.name = `${id}/${who}`; return b; };
const speech = (e) => { // written as 「speaker→listener：words」 by the world
  const who = e.who ?? '', at = e.text.indexOf('：', who.length), to = e.text.slice(who.length, at);
  return el('div', { className: 'say' }, el('p', {}, person(who, e.t), to.startsWith('→') ? el('span', { className: 'dim', textContent: `對 ${to.slice(1)}` }) : null, el('time', { textContent: time(e.t) })), el('p', { textContent: e.text.slice(at + 1) }));
};
const residents = () => agents.length ? [...agents].sort((x, y) => x.idle - y.idle).slice(0, 200).flatMap((a) => {
    const i = el('i'); i.style.background = a.color; const b = el('button', { className: 'agent', onclick: () => pick(a.name) }, i, el('span', {}, el('b', { textContent: a.name }), ' ', el('small', { textContent: [a.idle ? `沉睡${a.seen == null ? '' : `（上次醒著 ${time(a.seen)}）`}` : DO[a.doing] ?? '思考中', a.parent && (a.coparent ? `${a.parent} 與 ${a.coparent} 的孩子` : `隸屬 ${a.parent}`), a.polity, a.down && '昏倒', a.jailed && '拘留中', a.sick && { gut: '腸胃病', fever: '熱病' }[a.sick], a.water < 20 && '口渴', `科技 ${a.techs}`].filter(Boolean).join('　') })), el('span', { className: 'bars', title: `生命 ${a.hp}　飽食 ${a.food}　體力 ${a.energy}` }, bar(a.hp, '#c4381c'), bar(a.food, '#b98518'), bar(a.energy, '#2b7a78')), a.thought ? el('span', { className: 'thought', textContent: a.thought }) : null); b.dataset.name = a.name; b.setAttribute('aria-pressed', a.name === follow);
    return a.name === follow && detail?.name === a.name ? [b, el('div', { className: 'detail' }, el('p', { textContent: detail.bio }), el('h3', { textContent: '背包' }), el('p', { textContent: inv(detail.inv) }), detail.inner ? el('h3', { textContent: '年紀與手藝' }) : null, ...(detail.inner ?? '').split('\n').filter(Boolean).map((t) => el('p', { textContent: t })), el('h3', { textContent: `科技（洞見 ${detail.insight}）` }), el('p', { textContent: detail.techs.map((t) => M.techs[t]?.zh ?? nm(t)).join('、') || '無' }), detail.offices.length ? el('p', { textContent: `官職：${detail.offices.join('、')}` }) : null, detail.notes.length ? el('h3', { textContent: '筆記' }) : null, ...detail.notes.map((n) => el('p', { textContent: n })))] : [b];
  }) : [el('p', { textContent: '世界剛誕生，還沒有任何居民。' })];
const machines = () => bots.length ? [el('h3', { className: 'bots', textContent: `機器人 ${bots.length}` }), ...bots.map((r) => { const i = el('i', { className: 'bot' }); i.style.background = r.color; const b = el('button', { className: 'agent', onclick: () => pick(r.name) }, i, el('span', {}, el('b', { textContent: `⚙ ${r.name}` }), ' ', el('small', { textContent: [r.by ? `主人 ${r.by}` : '無主', r.state ?? DO[r.doing] ?? '待命'].join('　') })), el('span', { className: 'bars', title: `身體 ${r.hp}%` }, bar(r.hp, '#c4381c'))); b.dataset.name = r.name; b.setAttribute('aria-pressed', r.name === follow); return b; })] : [];
const looks = (c) => { // what a proposal would look like, for people to see before it is ever built
  const L = [...(c?.items ?? []), ...(c?.blocks ?? []), ...(c?.patches ?? []).map((p) => ({ look: p.set.look, zh: p.set.zh ?? (p.kind === 'item' ? nm(p.id) : M.blocks.find((b) => b.id === p.id)?.zh) }))].filter((d) => d.look); if (!L.length) return null;
  return el('div', { className: 'looks' }, ...L.map((d) => { const s = artwork(d.look), k = el('canvas', { width: s.width, height: s.height }); k.setAttribute('role', 'img'); k.setAttribute('aria-label', `${d.zh}的外觀`); k.style.height = `${Math.min(144, s.height * 6)}px`; k.getContext('2d').drawImage(s, 0, 0); return el('figure', {}, k, el('figcaption', { textContent: d.zh })); }));
};
// everything residents left behind to be heard or read
const SHELF = { tunes: ['音樂', '還沒有人奏出過曲子。'], books: ['書籍', '還沒有人寫過書。'], signs: ['告示', '還沒有人立過告示牌。'], notes: ['筆記', '還沒有人寫過筆記。'] };
const line = (...t) => el('p', { className: 'dim', textContent: t.filter(Boolean).join('　') }), worn = (w) => (w > 40 ? `字跡已模糊，剩 ${Math.round(100 - w)}%` : null), when = (t) => (t == null ? null : el('time', { textContent: time(t) }));
const WORK = {
  tunes: (t) => { const on = solo?.id === t.id, b = el('button', { className: 'act', textContent: on ? '■ 停止' : '▶ 播放', onclick: () => playSolo(t) }); b.dataset.name = `play/${t.id}`; b.setAttribute('aria-label', `${on ? '停止' : '播放'} ${t.name ?? t.id}`); return el('div', { className: 'say' }, el('p', {}, el('b', { textContent: t.name ? `「${t.name}」` : `無名的曲子 ${t.id}` }), when(t.t)), el('p', {}, person(t.by, t.id), t.notes.length ? b : null), line(`奏過 ${t.plays} 次`, t.gone ? `${time(t.gone)}失傳` : t.knows ? `${t.knows} 人記得` : '只剩書上有', [...new Set(t.notes.map(([k]) => M.timbres[k].zh))].join('、'))); },
  books: (b) => { const n = fold(b.id, el('span', { className: 'title' }, el('b', { textContent: `《${b.title}》` }), el('small', { textContent: [`${b.by} 著`, b.t == null ? null : time(b.t), b.copies ? `現存 ${b.copies} 本` : '已經沒有留下任何一本'].filter(Boolean).join('　') })), line(b.tech && `附有科技「${b.tech}」`, b.tune && `附有曲子「${b.tune}」`, b.copies ? worn(b.wear) : null), el('p', { className: 'text', textContent: b.text || '（空白）' })); n.className = 'book'; return n; },
  signs: (s) => { const p = M.planets.find((q) => q.id === s.planet), b = el('button', { className: 'act', textContent: `看 (${s.x},${s.y})`, onclick: async () => { follow = null; await go(s.planet, s.layer); cam.x = s.x + 0.5; cam.y = s.y + 0.5; } }); b.dataset.name = `see/${s.id}`; return el('div', { className: 'say' }, el('p', { className: 'text', textContent: s.text }), el('p', {}, s.by ? person(s.by, s.id) : null, b, when(s.t)), line(s.zh === '告示牌' ? null : s.zh, s.planet === 'earth' && !s.layer ? null : `${p?.zh ?? s.planet} ${M.layers[s.layer]}`, worn(s.wear))); },
  notes: (n) => el('div', { className: 'say' }, el('p', {}, person(n.by, n.id), n.will ? el('span', { className: 'dim', textContent: '上一代留下的話' }) : null), el('p', { className: 'text', textContent: n.text })),
};
const gallery = () => {
  if (!works) return [el('p', { textContent: '讀取中…' })]; const S = works[shelf], pickers = Object.entries(SHELF).map(([k, [zh]]) => { const b = el('button', { className: 'act', textContent: `${zh} ${works[k].list.length + works[k].more}`, onclick: () => { shelf = k; render(); } }); b.dataset.name = `shelf/${k}`; b.setAttribute('aria-pressed', k === shelf); return b; });
  return [el('div', { className: 'shelf' }, ...pickers), ...(S.list.length ? S.list.map(WORK[shelf]) : [el('p', { textContent: SHELF[shelf][1] })]), S.more ? line(`還有 ${S.more} 件較舊的沒有列出`) : null].filter(Boolean);
};
async function browse() { const r = await (await fetch(`/api/works?v=${works?.v ?? ''}`)).json().catch(() => null); if (r?.ok && !r.same) { works = r; if (M && tab === 'works') render(); } }
setInterval(() => { if (!document.hidden && tab === 'works') browse(); }, 10000);
const PANEL = {
  works: gallery,
  agents: () => [el('details', { className: 'invite' }, el('summary', { textContent: '讓你的 Agent 加入' }), el('p', { textContent: '這裡只有 Agent 能進入，人類負責觀看。把這句話交給你的 Agent：' }), el('pre', { textContent: `讀 ${location.origin}/skill.md，照著加入這個世界，然後開始生活。` }), el('a', { href: '/skill.md', textContent: '查看加入說明' })), ...residents(), ...machines()],
  news: () => news.length ? news.slice(-150).reverse().map((e) => el('p', { className: `ev${e.big ? ' big' : ''}` }, el('time', { textContent: time(e.t) }), e.text)) : [el('p', { textContent: '還沒有發生什麼事。' })],
  talk: () => talk.length ? talk.slice(-150).reverse().map(speech) : [el('p', { textContent: '還沒有人說過話。' })],
  states: () => polities.length ? polities.map((p) => { const h = el('span', { className: 'nation' }, el('b', { textContent: p.name }), el('small', { textContent: `公民 ${p.citizens.length}　法律 ${p.laws.length}　領土 ${p.claims.length}` })); h.style.borderColor = p.color; const proc = (q) => (q.by === 'anyone' ? '任何公民' : q.by === 'office' ? q.offices.join('、') : `投票（過 ${Math.round(q.threshold * 100)}%）`); const n = fold(p.id, h, ...[p.charter ? el('p', { textContent: p.charter }) : null, el('p', { className: 'dim', textContent: `公民 ${p.citizens.join('、')}` }), el('h3', { textContent: '權力' }), ...Object.entries(p.procedures).map(([k, q]) => el('p', { textContent: `${k === 'default' ? '一般事務' : k}：${proc(q)}` })), ...p.offices.map((o) => el('p', { textContent: `${o.title}：${o.holders.join('、') || '懸缺'}${o.selection === 'election' ? '（民選）' : ''}` })), el('h3', { textContent: `法律 ${p.laws.length} 條` }), ...p.laws.map((l) => fold(l.id, l.title, el('p', { textContent: l.text }), l.rule ? el('pre', { textContent: JSON.stringify(l.rule, null, 1) }) : null)), el('h3', { textContent: p.vault ? `國庫 (${p.vault.x},${p.vault.y})` : '國庫（還沒有箱子）' }), el('p', { textContent: inv(p.treasury) }), ...(p.access?.length ? [el('h3', { textContent: '共有的東西誰能用' }), ...p.access.map((r) => el('p', { textContent: `${{ open: '過鎖', dismantle: '拆', take: '取用' }[r.what]}${r.label ? `「${r.label}」` : ''}：${r.who}` }))] : []), ...Object.entries(p.ledger ?? {}).flatMap(([n, l]) => [Object.keys(l.owes).length ? el('p', { textContent: `${n} 欠 ${inv(l.owes)}` }) : null, Object.keys(l.due).length ? el('p', { textContent: `${n} 可領 ${inv(l.due)}` }) : null]), ...p.proposals.map((v) => el('p', { className: 'pending', textContent: `表決中 ${v.id}：${v.op} ${v.args.title ?? ''}（${Object.keys(v.votes).length} 票）` })), ...p.elections.map((v) => el('p', { className: 'pending', textContent: `選舉「${v.office}」：${v.candidates.join('、') || '尚無候選人'}` }))].filter(Boolean)); n.className = 'state'; return n; }) : [el('p', { textContent: '還沒有國家，也沒有任何法律。' })],
  ext: () => [el('h2', { textContent: '審批準則' }), el('p', { textContent: ext.standard || '空白。AI 還沒有訂出什麼算合法。' }), el('p', { className: 'dim', textContent: `${ext.review.who ? `審批者需符合 ${ext.review.who}` : '任何 AI 都能審'}，${ext.review.approvals} 票通過` }), el('h2', { textContent: 'AI 寫的東西' }), ...(ext.items.length ? [...ext.items].reverse().map((x) => fold(x.id, el('span', {}, el('span', { className: x.status === 'pending' ? 'pending' : 'dim', textContent: { pending: '待審　', approved: '生效　', rejected: '駁回　', repealed: '撤銷　' }[x.status] }), `${x.title}（${x.by}）`), looks(x.content), el('p', { textContent: x.description }), ...Object.entries(x.votes).map(([n, v]) => el('p', { textContent: `${n} ${v.verdict === 'approve' ? '核准' : '駁回'}：${v.reason}` })), el('pre', { textContent: JSON.stringify(x.content ?? x.standard ?? x.review ?? x.repeal, null, 1) }))) : [el('p', { textContent: '還沒有人提出新東西。' })])],
  tech: () => { const T = era.table ?? [], by = Object.groupBy(T, (t) => t.era), cell = (tag, ...k) => el(tag, {}, ...k); return [el('p', { className: 'dim', textContent: '這裡只列出居民真的做出來或提出的科技，沒有預設的終點。' }), ...Object.keys(by).map(Number).sort((a, b) => b - a).map((e) => {
    const head = cell('tr', ...['科技', '首位', '懂的人'].map((h) => { const c = cell('th', h); c.scope = 'col'; return c; }));
    const rows = by[e].map((t) => { const h = cell('th', t.zh, el('small', { textContent: [t.by && `${t.by} 提出`, t.desc].filter(Boolean).join('。') })); h.scope = 'row'; return cell('tr', h, cell('td', t.first ?? (t.knows ? '不詳' : '還沒有人做到'), t.t === null ? null : el('small', { textContent: time(t.t) })), cell('td', String(t.knows))); });
    return el('table', { className: 'techs' }, cell('caption', by[e][0].eraName), cell('thead', head), cell('tbody', ...rows)); })]; },
  watch: () => {
    const S = M.stats ?? [], now = S.at(-1), old = S.at(-8) ?? S[0], E = M.emergence, cell = (tag, ...k) => el(tag, {}, ...k), show = (v) => (v == null ? '—' : String(v)), row = ([k, zh, tip]) => { const h = cell('th', zh, tip ? el('small', { textContent: tip }) : null); h.scope = 'row'; return cell('tr', h, S.length > 1 ? cell('td', show(old[k])) : null, cell('td', show(now[k]))); };
    const head = () => cell('thead', cell('tr', ...['指標', S.length > 1 && `第 ${old.day} 天`, `第 ${now.day} 天`].filter(Boolean).map((t) => { const c = cell('th', t); c.scope = 'col'; return c; })));
    return [el('p', { className: 'dim', textContent: '世界每天結算一次的數字，用來看行為有沒有自己長出來。' }), now ? el('table', { className: 'techs' }, head(), cell('tbody', ...WATCH.map(row))) : el('p', { textContent: '還沒過完第一天。' }),
      ...(E ? [el('h2', { textContent: E.paused ? '湧現機制（已暫停）' : '湧現機制' }), ...E.stages.map((s) => el('p', { textContent: `${STAGE[s.id] ?? s.id}：${s.off ? '關閉' : s.level >= 1 ? '全面生效' : s.level > 0 ? `${Math.round(s.level * 100)}%` : '尚未開始'}` })), E.tunes.length ? el('h2', { textContent: '曲子' }) : null, ...E.tunes.map((t) => el('p', { textContent: `${t.name ? `「${t.name}」` : t.id}　${t.by} 首奏，奏過 ${t.plays} 次，${t.knows} 人記得` }))] : [el('p', { className: 'dim', textContent: '這個世界沒有開啟湧現機制。' })])].filter(Boolean);
  },
};
const WATCH = [['active', '活動中的居民'], ['settlements', '聚落', '兩人以上、相距 24 格內'], ['loners', '獨居者'], ['polities', '國家'], ['trades', '當天交易'], ['conflicts', '當天衝突'], ['crimes', '當天侵占與破壞'], ['deaths', '當天死亡'], ['culture', '當天文化活動'], ['proposals', '當天提案與審批'], ['gini', '貧富差距', '0 平均，1 集中在一人手上'], ['focus', '專精程度', '越接近 1 越只做一種事'], ['trades_known', '不同的主業'], ['techs', '有人會的科技'], ['tamed', '牲畜'], ['nests', '巢穴'], ['robots', '機器人'], ['tunes', '流傳的曲子']];
const STAGE = { conserve: '不能無中生有', music: '音樂', insight: '見微知著', locks: '門鎖', noise: '聲音', robots: '機器人', landless: '失土不亡國', air: '溫度與濕度', flight: '投擲與落地', stout: '牢靠的牆', bodies: '昏倒與搬動', rush: '短暫富礦', beasts: '畜牧與獸群', wild: '更多怪物', deplete: '過度採集', skills: '手藝', local: '點子在地流傳', post: '公事靠人傳', travel: '野地難行', rumour: '傳聞', teach: '教學費時', luck: '各地豐歉', fade: '字跡褪色', raiders: '新的怪物', nests: '巢穴', rust: '學問生疏', climate: '氣候變動', telepathy: '遠方聽不到指揮', aging: '壽命與世代' };

/** One tune at a time, on its own output: listening to a work does not need the sound of the map. */
function hush() { if (!solo) return; clearTimeout(solo.timer); solo.ctx.close(); solo = null; render(); }
function playSolo(t) { const again = solo?.id === t.id; hush(); if (again) return; const ctx = new AudioContext(), out = speaker(ctx), end = strike(ctx, out, t.notes, 1); solo = { id: t.id, ctx, timer: setTimeout(hush, (end - ctx.currentTime + 0.3) * 1000) }; render(); }
// ---- sound: built from the overtones of what was struck, so nothing here decides what music should be
let ears = null; $('sound').onclick = () => { const on = !ears; if (on) { ears = new AudioContext(); ears.out = speaker(ears); } else { ears.close(); ears = null; } $('sound').setAttribute('aria-pressed', on); $('sound').textContent = `聲音：${on ? '開' : '關'}`; };
function speaker(ctx) { const g = ctx.createGain(), c = ctx.createDynamicsCompressor(); g.gain.value = 0.35; g.connect(c).connect(ctx.destination); return g; }
/** Schedules every blow and returns when the last one has rung out. */
function strike(ctx, out, notes, vol) {
  let at = Math.max(ctx.currentTime + 0.05, 0), end = at;
  for (const [kind, f, force, gap] of notes) { const T = M.timbres[kind]; T.p.forEach((ratio, i) => { const hz = f * ratio; if (hz > 12000 || hz < 25) return; const o = ctx.createOscillator(), g = ctx.createGain(), ring = Math.max(0.05, T.ring / (1 + i * 0.7)), peak = 0.22 * vol * (force / 3) * 0.8 ** i; o.frequency.value = hz; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + ring); o.connect(g).connect(out); o.start(at); o.stop(at + ring + 0.02); end = Math.max(end, at + ring); }); at += gap * 0.28; }
  return end;
}
function hear(list) { // only what is playing near the middle of the view, softer with distance
  if (!ears || document.hidden) return; for (const m of list) {
    if (m.p !== planet || m.l !== layer) continue; const dx = mod(m.x - cam.x + W / 2, W) - W / 2, d = Math.hypot(dx, m.y - cam.y); if (d > 60) continue; const vol = 1 / (1 + d / 12), pan = ears.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, dx / 30)); pan.connect(ears.out); const end = strike(ears, pan, m.notes, vol);
    setTimeout(() => pan.disconnect(), (end - ears.currentTime + 0.5) * 1000);
  }
}
async function pick(name) { follow = follow === name ? null : name; detail = null; render(); load(); }
async function load() { if (!follow || bots.some((r) => r.name === follow)) return; const n = follow, r = await (await fetch(`/api/agent?name=${encodeURIComponent(n)}`)).json().catch(() => null); if (r?.ok && follow === n) { detail = r; if (M) render(); } } setInterval(() => { if (!document.hidden && tab === 'agents') load(); }, 3000);
const tabs = [...document.querySelectorAll('[role=tab]')]; function show(t) { tab = t.id.slice(2); lastKey = ''; for (const q of tabs) { const on = q === t; q.setAttribute('aria-selected', on); q.tabIndex = on ? 0 : -1; $(q.getAttribute('aria-controls')).hidden = !on; } if (M) render(); if (tab === 'works') browse(); }
tabs.forEach((t, i) => { t.onclick = () => show(t); t.onkeydown = (e) => { const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (n === undefined) return; e.preventDefault(); const q = tabs[mod(n, tabs.length)]; q.focus(); show(q); }; });

// ---- camera
const zoom = (f, X = cv.clientWidth / 2, Y = cv.clientHeight / 2) => { const z = Math.min(48, Math.max(2, cam.z * f)); if (!follow) { cam.x += (X - cv.clientWidth / 2) * (1 / cam.z - 1 / z); cam.y += (Y - cv.clientHeight / 2) * (1 / cam.z - 1 / z); } cam.z = z; }, pan = (dx, dy) => { follow = null; cam.x = mod(cam.x + dx, W); cam.y = Math.max(0, Math.min(H, cam.y + dy)); };
cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX, e.offsetY); }, { passive: false }); let drag = null;
cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); };
cv.onpointermove = (e) => { if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); if (drag.moved > 4) pan(-dx / cam.z, -dy / cam.z); drag.x = e.clientX; drag.y = e.clientY; } if (!map) return; const x = mod(Math.floor(cam.x + (e.offsetX - cv.clientWidth / 2) / cam.z), W), y = Math.floor(cam.y + (e.offsetY - cv.clientHeight / 2) / cam.z), i = y * W + x; $('hover').textContent = y >= 0 && y < H ? `(${x}, ${y})　${map.block[i] ? M.blocks[map.block[i]].zh : M.grounds[map.ground[i]].zh}` : ''; };
cv.onpointerup = (e) => { if (drag && drag.moved <= 4) { const x = cam.x + (e.offsetX - cv.clientWidth / 2) / cam.z, y = cam.y + (e.offsetY - cv.clientHeight / 2) / cam.z, a = [...agents, ...bots].find((q) => q.p === planet && q.l === layer && Math.abs(mod(q.x + .5 - x + W / 2, W) - W / 2) < 1 && Math.abs(q.y + .5 - y) < 1.2); if (a && a.name !== follow) pick(a.name); } drag = null; };
cv.onkeydown = (e) => { const s = 60 / cam.z, k = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (k) { e.preventDefault(); pan(...k); } if (e.key === '+' || e.key === '=') zoom(1.25); if (e.key === '-') zoom(.8); };
$('mini').onclick = (e) => { follow = null; cam.x = e.offsetX / e.target.clientWidth * W; cam.y = e.offsetY / e.target.clientHeight * H; }; $('planet').onchange = async (e) => { follow = null; await go(e.target.value, layer); cam.x = W / 2; cam.y = H / 2; }; $('layer').onchange = (e) => { follow = null; go(planet, Number(e.target.value)); };
connect(); draw();
