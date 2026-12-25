// The watchers' page: the map, and playing a match back round by round. Everything shown is already five rounds old.
import { W, H, T, T_ZH } from '/map.mjs';
import { COLORS, CREAM, INK, L, PH, PW, Pen, S, THING, U, counters, px, py, scenery, signs } from '/atlas.mjs';
import { panel } from '/panel.js';
export const $ = (s) => document.querySelector(s), el = (tag, cls = '', ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
export const KIND = { soldier: '步兵', archer: '弓兵', siege: '攻城器', ship: '船', worker: '工人', scout: '斥候' }, WORK = { wall: '牆', tower: '塔', bridge: '橋', flag: '旗', city: '城' };
export const V = { seed: 0, r: 0, first: 1, last: 0, over: null, lobby: null, lines: [], order: [], frame: null, nation: null, live: true, playing: false, speed: 1 };
export const tint = (id) => COLORS[Math.max(0, V.order.indexOf(id)) % COLORS.length].slice(1), rgb = (c) => `rgb(${c.join(' ')})`, dark = (c) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1 < 150;
/** A nation's mark: its colour and the number on its banner. */
export const badge = (id) => { const c = tint(id), b = el('span', 'badge', String(V.order.indexOf(id) + 1)); b.style.background = rgb(c); b.style.color = dark(c) ? '#fffaec' : '#261e1a'; return b; };

// ---- fetching: each round once, with its land drawn
const frames = new Map(), lands = new Map(), jobs = new Map(), worker = new Worker('/ground.js', { type: 'module' }); let job = 0;
worker.onmessage = ({ data }) => { jobs.get(data.id)?.(data.map); jobs.delete(data.id); };
const get = async (u) => { for (let i = 0; ; i++) { const r = await fetch(u); if (r.status === 429 && i < 5) { await new Promise((ok) => setTimeout(ok, 700 * (i + 1))); continue; } if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); } };
const drawn = (land) => { if (!lands.has(land)) { lands.set(land, new Promise((ok) => { jobs.set(++job, ok); worker.postMessage({ id: job, land }); })); if (lands.size > 12) lands.delete(lands.keys().next().value); } return lands.get(land); };
const older = (f) => { if (!f.cities.some((c) => c.capital)) { const seen = new Set(); for (const c of f.cities) if (!seen.has(c.owner)) { seen.add(c.owner); c.capital = true; } } return f; }; // rounds put away before capitals were written down
export const fetchFrame = (r) => { const k = `${V.seed}/${r}`; if (!frames.has(k)) { const p = get(`/api/watch/${k}`).then(older); p.catch(() => frames.delete(k)); frames.set(k, p); if (frames.size > 400) frames.delete(frames.keys().next().value); } return frames.get(k); };

// ---- the standing picture of one round, at twice the size
const still = document.createElement('canvas'), big = 2; still.width = PW * big; still.height = PH * big; let stage = null; // {frame, before, tokens, gone, t0, span}
function compose(f, map) {
  const g = still.getContext('2d'); g.setTransform(big, 0, 0, big, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(map, 0, 0); const p = new Pen(g);
  scenery(p, { ...f, land: Uint8Array.from(f.land, (c) => parseInt(c, 36)) });
}
let turn = 0;
/** Go to a round. From the one just before it, everybody walks there; from anywhere else they are simply there. */
async function show(r, walk = false) {
  const mine = ++turn, f = await fetchFrame(r), before = walk && r > V.first ? await fetchFrame(r - 1).catch(() => null) : null, map = await drawn(f.land); if (mine !== turn) return false;
  V.r = r; V.frame = f; V.order = f.order; compose(f, map); const was = new Map((before?.squads ?? []).map((s) => [`${s.owner}/${s.name}`, s])), tokens = counters(f.squads, f.cities), here = new Set(f.squads.map((s) => `${s.owner}/${s.name}`));
  for (const c of tokens) { const o = c.of.map((s) => was.get(`${s.owner}/${s.name}`)).filter(Boolean).sort((a, b) => b.n - a.n)[0]; c.from = o ? [px(o.x) + c.X - px(c.of[0].x), py(o.y)] : before ? null : [c.X, c.Y]; }
  const gone = before ? counters(before.squads.filter((s) => !here.has(`${s.owner}/${s.name}`)), before.cities) : [];
  stage = { f, before, tokens, gone, t0: performance.now(), span: before ? 1100 / V.speed : 1 }; paintDeck(); paintNews(f); draw(); panel.round(); if (r < V.last) fetchFrame(r + 1).then((n) => drawn(n.land)).catch(() => {}); return true;
}

// ---- the picture as it moves
const cv = $('#map'), box = $('#field'), view = { k: 1, x: 0, y: 0, whole: true }; let queued = false;
const fit = () => Math.min(cv.clientWidth / PW, cv.clientHeight / PH), hold = () => { const k = view.k, w = cv.clientWidth, h = cv.clientHeight, lim = (o, size, room) => (size * k <= room ? (room - size * k) / 2 : Math.min(0, Math.max(room - size * k, o))); view.x = lim(view.x, PW, w); view.y = lim(view.y, PH, h); };
const zoom = (f, x = cv.clientWidth / 2, y = cv.clientHeight / 2) => { const k = f ? Math.max(fit(), Math.min(4, view.k * f)) : fit(); view.x = x - ((x - view.x) * k) / view.k; view.y = y - ((y - view.y) * k) / view.k; view.k = k; view.whole = k <= fit() * 1.001; hold(); draw(); };
const resize = () => { const d = devicePixelRatio || 1; cv.width = Math.round(box.clientWidth * d); cv.height = Math.round(box.clientHeight * d); if (view.whole) view.k = fit(); else view.k = Math.max(fit(), view.k); hold(); draw(); };
export const draw = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), calm = matchMedia('(prefers-reduced-motion: reduce)');
const label = (g, text, x, y, size, c = CREAM) => { g.font = `700 ${size}px "Noto Serif TC","Songti TC","PMingLiU",serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = size / 3.6; g.strokeStyle = rgb(INK); g.strokeText(text, x, y); g.fillStyle = rgb(c); g.fillText(text, x, y); };
function render(now) {
  queued = false; const g = cv.getContext('2d'), d = devicePixelRatio || 1; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); if (!stage) return; g.setTransform(d * view.k, 0, 0, d * view.k, d * view.x, d * view.y); g.imageSmoothingQuality = 'high'; g.drawImage(still, 0, 0, PW, PH);
  const { f, tokens, gone, before, t0, span } = stage, raw = calm.matches ? 1 : Math.min(1, (now - t0) / span), t = ease(Math.min(1, raw / 0.7)), p = new Pen(g);
  if (V.nation) { const c = f.cities.find((q) => q.owner === V.nation && q.capital); if (c) { g.strokeStyle = rgb(CREAM); g.lineWidth = 3; g.setLineDash([7, 6]); g.beginPath(); g.arc(px(c.x), py(c.y) - 6, 38, 0, 7); g.stroke(); g.setLineDash([]); } }
  const grow = Math.max(1, Math.min(1.45, 0.85 / view.k)), counter = (c, x, y) => { g.save(); g.translate(x, y); g.scale(grow, grow); THING.token(p, 0, 0, tint(c.owner), c.kind, c.n); g.restore(); }; // seen from afar, people are drawn larger than life
  signs(p, f.hazards); if (raw < 1) for (const c of gone) { g.globalAlpha = 1 - t; counter(c, c.X, c.Y); } g.globalAlpha = 1;
  const clash = raw < 1 ? Math.sin(Math.max(0, (raw - 0.35) / 0.65) * Math.PI) : 0.75; for (const q of f.fights ?? []) if (q.d >= 40) burst(p, g, px(q.x), py(q.y) - 4, Math.min(30, 16 + Math.sqrt(q.d) / 3) * (before ? clash : 0.75));
  for (const c of tokens) { const [x, y] = c.from ? [c.from[0] + (c.X - c.from[0]) * t, c.from[1] + (c.Y - c.from[1]) * t] : [c.X, c.Y]; g.globalAlpha = c.from ? 1 : t; counter(c, x, y); } g.globalAlpha = 1;
  if (raw < 1) for (const m of f.letters ?? []) { const a = f.cities.find((c) => c.owner === m.from && c.capital), b = f.cities.find((c) => c.owner === m.to && c.capital); if (a && b) letter(p, g, [px(a.x), py(a.y) - 10], [px(b.x), py(b.y) - 10], raw, tint(m.from)); }
  const names = view.k > 0.95; for (const c of f.cities) if (c.capital || names) label(g, c.capital ? c.owner : c.name, px(c.x), py(c.y) - (c.capital ? 43 : 42), c.capital ? 15 / Math.min(1, view.k * 1.25) : 11);
  if (raw < 1) draw();
}
function burst(p, g, x, y, r) { if (r < 2) return; const l = Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8, q = i % 2 ? r * 0.5 : r; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }); p.solid(l, [222, 58, 34], 1.4); p.poly(l.map(([a, b]) => [x + (a - x) * 0.55, y + (b - y) * 0.55]), [255, 214, 82]); }
function letter(p, g, [x1, y1], [x2, y2], t, c) { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.22, q = (s) => [(1 - s) ** 2 * x1 + 2 * s * (1 - s) * mx + s * s * x2, (1 - s) ** 2 * y1 + 2 * s * (1 - s) * my + s * s * y2], l = Array.from({ length: 25 }, (_, i) => q((i / 24) * t)); g.setLineDash([2, 7]); p.path(l, 3.4, INK).path(l, 2, CREAM); g.setLineDash([]); const [x, y] = q(t); p.solid([[x - 10, y - 7], [x + 10, y - 7], [x + 10, y + 7], [x - 10, y + 7]], CREAM, 1.4).path([[x - 9, y - 6], [x, y + 1], [x + 9, y - 6]], 1.6, INK).disc(x, y + 1, 3, c); }

// ---- hands on the map
const spot = (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; return { x, y, tx: Math.floor(((x - view.x) / view.k - L) / S), ty: Math.floor(((y - view.y) / view.k - U) / S) }; }, held = new Map(); let pinch = 0;
cv.addEventListener('wheel', (e) => { e.preventDefault(); const q = spot(e); zoom(Math.exp(-e.deltaY * 0.0016), q.x, q.y); }, { passive: false });
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); held.set(e.pointerId, spot(e)); pinch = 0; cv.classList.add('drag'); });
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, (e) => { held.delete(e.pointerId); pinch = 0; cv.classList.remove('drag'); });
cv.addEventListener('pointermove', (e) => {
  const q = spot(e), h = held.get(e.pointerId); if (!h) return tip(q); held.set(e.pointerId, q); $('#tip').hidden = true; const l = [...held.values()];
  if (l.length === 2) { const d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y); if (pinch) zoom(d / pinch, (l[0].x + l[1].x) / 2, (l[0].y + l[1].y) / 2); pinch = d; } else if (l.length === 1) { view.x += q.x - h.x; view.y += q.y - h.y; hold(); draw(); }
});
cv.addEventListener('pointerleave', () => { $('#tip').hidden = true; }); cv.addEventListener('dblclick', (e) => { const q = spot(e); zoom(1.8, q.x, q.y); });
function tip({ x, y, tx, ty }) {
  const t = $('#tip'), f = V.frame; if (!f || tx < 0 || ty < 0 || tx >= W || ty >= H) return void (t.hidden = true); const on = (o, r = 0) => Math.max(Math.abs(o.x - tx), Math.abs(o.y - ty)) <= r, town = f.cities.find((c) => on(c, 1)), rows = []; // a town is drawn larger than its tile
  const row = (id, text) => rows.push(el('div', '', ...(id ? [badge(id), ' '] : []), text)); if (town) row(town.owner, `${town.name}${town.capital ? '（首都）' : ''}　耐久 ${town.hp}${town.unrest ? `　動盪 ${town.unrest}` : ''}`);
  for (const c of counters(f.squads.filter((s) => on(s) || (town && on(town, 1) && s.x === town.x && s.y === town.y)), [])) row(c.owner, `${c.owner} 的${KIND[c.kind]} ${c.n}（${c.of.map((s) => s.name).join('、')}）`); for (const w of f.works) if (on(w)) row(w.owner, `${w.owner} 的${WORK[w.kind]}`); for (const q of f.flags) if (on(q)) row(q.owner, `${q.owner} 的旗`);
  for (const s of f.sites) if (on(s) && (s.kind === 'farm' || s.left > 0)) row(null, s.kind === 'farm' ? '農地' : `鐵礦，剩 ${Math.round(s.left)}`); for (const h of f.hazards) if (on(h, h.r)) row(null, `${h.zh}${h.on ? `，到第 ${h.end} 回合` : `，第 ${h.start} 回合來襲`}`);
  t.replaceChildren(el('div', 'dim', `(${tx},${ty}) ${T_ZH[parseInt(f.land[ty * W + tx], 36)]}`), ...rows); t.hidden = false; t.style.left = `${Math.min(x + 14, cv.clientWidth - t.offsetWidth - 6)}px`; t.style.top = `${y + 18 + t.offsetHeight > cv.clientHeight ? y - t.offsetHeight - 8 : y + 18}px`;
}
/** Put a nation in the middle, and its talk in the meeting tab. */
export function focus(id) { V.nation = V.nation === id ? null : id; const c = V.nation && V.frame?.cities.find((q) => q.owner === id && q.capital); if (c && view.k > fit() * 1.05) { view.x = cv.clientWidth / 2 - px(c.x) * view.k; view.y = cv.clientHeight / 2 - py(c.y) * view.k; hold(); } draw(); panel.round(); }
$('#zoom').addEventListener('click', (e) => { const z = e.target.dataset.z; if (z !== undefined) zoom(Number(z)); }); new ResizeObserver(resize).observe(box);

// ---- the legend, drawn with the very same signs
$('#key').addEventListener('click', () => {
  const l = $('#legend'), open = l.hidden; l.hidden = !open; $('#key').setAttribute('aria-expanded', open); if (l.childElementCount) return; const c = COLORS[0].slice(1), d = devicePixelRatio || 1;
  const add = (name, f) => { const v = el('canvas'); v.width = v.height = 44 * d; const g = v.getContext('2d'); g.scale(d, d); f(new Pen(g)); l.append(el('div', '', v, name)); };
  for (const [k, n] of Object.entries(KIND)) add(n, (p) => THING.token(p, 20, 17, c, k, 8)); add('首都', (p) => { p.g.scale(0.9, 0.9); THING.city(p, 24, 35, c, 1, true); }); add('旗：延伸補給', (p) => THING.flag(p, 20, 29, c)); add('塔', (p) => THING.tower(p, 22, 26, c)); add('農地', (p) => THING.farm(p, 22, 22)); add('鐵礦', (p) => THING.mine(p, 22, 22)); add('交戰', (p) => burst(p, p.g, 22, 22, 15));
  for (const [k, n] of Object.entries({ flood: '洪水', drought: '大旱', quake: '地震', volcano: '火山', plague: '瘟疫', freeze: '酷寒' })) add(n, (p) => THING.sign(p, 21, 21, k)); l.append(el('p', '', '棋子顏色和旗上的號碼是哪一國，數字是人數。災害的虛線框是預告，實線框是進行中。'));
});

// ---- the deck
const LOUD = { city: 5, fall: 6, back: 6, revolt: 5, ruin: 5, new: 4, settle: 2, seat: 3, hazard: 3, warn: 1, flag: 1 };
function paintNews(f) { const l = f.log.filter((e) => LOUD[e.kind]).sort((a, b) => LOUD[b.kind] - LOUD[a.kind]); $('#news').replaceChildren(...(V.over && f.round === V.last ? [el('li', 'city', badge(V.over), ` ${V.over} 統一天下`)] : []), ...l.slice(0, 4).map((e) => el('li', e.kind, ...(e.who && V.order.includes(e.who) ? [badge(e.who), ' '] : []), e.text)), ...(l.length > 4 ? [el('li', 'dim', `還有 ${l.length - 4} 件`)] : [])); }
function paintDeck() { const w = $('#when'); w.min = V.first; w.max = Math.max(V.first, V.last); w.value = V.r; $('#round').textContent = `第 ${V.r} 回合／${V.last}`; $('#play').textContent = V.playing ? '❚❚' : '▶'; $('#play').setAttribute('aria-label', V.playing ? '暫停' : '播放'); $('#live').setAttribute('aria-pressed', V.live); $('#live').textContent = V.over ? '看結局' : '跟著最新'; $('#speed').textContent = `${V.speed}×`; }
function paintMarks() { const n = Math.max(1, V.last - V.first); $('#marks').replaceChildren(...V.lines.flatMap(({ r, e }) => e.filter((q) => ['city', 'revolt', 'fall', 'back'].includes(q.kind)).slice(0, 1).map((q) => { const i = el('i', q.kind); i.style.left = `${((r - V.first) / n) * 100}%`; return i; }))); }
export const go = (r, walk = false) => { r = Math.max(V.first, Math.min(V.last, r)); V.live = r === V.last && (V.live || !V.playing); return show(r, walk && r === V.r + 1).catch((e) => { console.error(e); return false; }); }, stop = () => { V.playing = false; paintDeck(); };
async function run() { while (V.playing) { if (V.r >= V.last) { V.playing = false; V.live = true; break; } const t = performance.now(); if (!(await go(V.r + 1, true)) || !V.playing) break; await new Promise((ok) => setTimeout(ok, Math.max(0, 1500 / V.speed - (performance.now() - t)))); } V.playing = false; paintDeck(); }
const toggle = () => { if (V.playing) return stop(); if (!V.last) return; V.playing = true; V.live = false; if (V.r >= V.last) go(V.first).then(run); else run(); };
$('#play').addEventListener('click', toggle); $('#back').addEventListener('click', () => { stop(); go(V.r - 1); }); $('#next').addEventListener('click', () => { stop(); go(V.r + 1, true); }); $('#when').addEventListener('input', (e) => { const r = Number(e.target.value); stop(); go(r); e.target.value = r; });
$('#speed').addEventListener('click', () => { V.speed = { 1: 2, 2: 4, 4: 8, 8: 1 }[V.speed]; paintDeck(); }); $('#live').addEventListener('click', () => { stop(); V.live = true; go(V.last); });
addEventListener('keydown', (e) => { if (e.target.closest?.('input,select,button,a,summary,[role=tab]') || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowLeft') $('#back').click(); else if (e.key === 'ArrowRight') $('#next').click(); });

// ---- keeping up
const WAITING = { busy: '還在討論', away: '不在線上', ready: '準備好了', bot: '腳本控制' };
async function watch(m) { Object.assign(V, { seed: m.seed, first: m.first, last: m.last, over: m.over, r: 0, lines: [], frame: null, live: true, playing: false, nation: null }); stage = null; await catchUp(); }
async function catchUp() { const from = (V.lines.at(-1)?.r ?? 0) + 1, seed = V.seed; if (from > V.last) return; const l = await get(`/api/watch/${seed}/lines?from=${from}`); if (seed !== V.seed) return; V.lines.push(...l.filter((q) => q.r > (V.lines.at(-1)?.r ?? 0))); V.first = V.lines[0]?.r ?? V.first; paintMarks(); if (V.live && V.last) await go(V.last, V.r === V.last - 1); else { paintDeck(); panel.round(); } }
let pick = null; // a match chosen by hand; otherwise the running one, or the last one until there is something to see
async function poll() {
  try {
    const q = (V.lobby = await get('/api/watch')), [cur, old] = q.matches, m = q.matches.find((o) => o.seed === pick) ?? (cur.last || !old ? cur : old), busy = q.nations.filter((n) => n.state === 'busy').map((n) => n.id);
    $('#now').textContent = q.nations.length < 2 ? '等第二個國家加入才會開始' : `正在規劃第 ${q.round + 1} 回合${busy.length ? `，等 ${busy.join('、')} 討論` : ''}`;
    const s = $('#match'); s.hidden = !old; if (old && s.dataset.of !== `${cur.seed}/${old.seed}`) { s.dataset.of = `${cur.seed}/${old.seed}`; s.replaceChildren(...q.matches.map((o) => { const t = el('option', '', o.over ? `上一局：${o.over} 統一天下` : '這一局'); t.value = o.seed; return t; })); } s.value = m.seed;
    $('#empty').hidden = m.last > 0; if (!m.last) $('#empty').replaceChildren(el('strong', '', '還沒有能公開的戰況'), el('p', '', `為了不讓各國偷看對手，畫面晚 ${q.late} 回合。再打 ${q.late + 1 - q.round} 回合就看得到第一回合。`));
    if (m.seed !== V.seed) await watch(m); else if (m.last > V.last) { V.last = m.last; await catchUp(); } panel.lobby();
  } catch (e) { console.error(e); $('#now').textContent = '連不上伺服器，稍後再試'; }
}
export const stateOf = (id) => WAITING[V.lobby?.nations.find((n) => n.id === id)?.state] ?? '';
$('#match').addEventListener('change', (e) => { pick = Number(e.target.value); poll(); });
panel.start(); resize(); (async function loop() { if (!document.hidden) await poll(); setTimeout(loop, 4000); })(); document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
