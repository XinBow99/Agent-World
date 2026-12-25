// The universe beyond the ground: where everything is, how it moves, and how much of it can be made out from where one stands.
// Nothing here is listed for the residents. They get what reaches their eyes, and what others tell them.
import { DAY, SOL, SOL_OLD } from './data.mjs';
import { exoAt, hash, mix, worldsOf } from './gen.mjs';
import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), TAU = Math.PI * 2, deg = (r) => ((Math.round((r * 180) / Math.PI) % 360) + 360) % 360, apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const STARS = 999999, WIDE = 5000, HOLES = 20000, FAINT = 0.01, LIGHT = 20, SEASON = 3 * DAY;
const HOME = Object.keys(SOL_OLD), OURS = { ...SOL, ...SOL_OLD };
/** Distance and angle on a long, narrow path: a body that is seldom near. */
const ellipse = ([a, e, days], t, turn) => { const M = TAU * ((((t / (DAY * days) + turn) % 1) + 1) % 1); let lo = 0, hi = TAU; for (let i = 0; i < 40; i++) { const E = (lo + hi) / 2; if (E - e * Math.sin(E) < M) lo = E; else hi = E; } const x = a * (Math.cos(lo) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(lo); return { x, y, r: Math.hypot(x, y) }; };

export const CosmosMixin = {
  /** A star's place and light, from its number alone. */
  star(n) { const s = this.seed, u = mix(n, s + 303), r = WIDE * Math.sqrt(mix(n, s + 101)), a = TAU * mix(n, s + 202), lum = u < 0.8 ? 0.1 + u : u < 0.95 ? 1 + (u - 0.8) * 60 : 10 + (u - 0.95) * 1800; return { x: r * Math.cos(a), y: r * Math.sin(a), lum, hue: lum < 0.5 ? '紅' : lum < 1 ? '橙' : lum < 10 ? '黃' : lum < 50 ? '白' : '藍' }; },
  starMap() { if (!this._stars) { const x = new Float32Array(STARS + 1), y = new Float32Array(STARS + 1), lum = new Float32Array(STARS + 1); for (let n = 1; n <= STARS; n++) { const s = this.star(n); x[n] = s.x; y[n] = s.y; lum[n] = s.lum; } this._stars = { x, y, lum }; } return this._stars; },
  hole(n) { const s = this.seed, r = WIDE * Math.sqrt(mix(n, s + 404)), a = TAU * mix(n, s + 505); return { id: `void-${n}`, x: r * Math.cos(a), y: r * Math.sin(a) }; },
  /** Where a world is now. sys: which sun it belongs to; X, Y: where that sun stands; x, y, r: its place around it. */
  place(id, t = this.tick) {
    const at = exoAt(id, this.seed), C = this.customPlanets[id], o = OURS[id], turn = (k) => (hash(`${this.seed}:${k}`) >>> 12) / 1048576, round = (r, a) => { const q = TAU * (a + t / (DAY * 12 * r ** 1.5)); return { r, x: r * Math.cos(q), y: r * Math.sin(q) }; };
    if (at) { const s = this.star(at.n), u = turn(`o:${id}`); return { sys: `exo-${at.n}`, X: s.x, Y: s.y, star: s.lum, hue: s.hue, host: id, lum: 0.004 + 3 * turn(`l:${id}`) ** 4, size: 0.3 + 3 * u * u, ...round(0.4 * 1.7 ** (at.k - 1) * (0.8 + 0.4 * u), turn(id)) }; }
    const h = hash(`${this.seed}:${id}`); if (C?.exo) { const r = 5 + (h % 2500) / 100, a = TAU * turn(id); return { sys: id, X: r * Math.cos(a), Y: r * Math.sin(a), star: 1, hue: '黃', host: id, lum: 1, size: 1, r: 1, x: 1, y: 0 }; }
    const host = o?.host ?? id, key = o?.key ?? OURS[host]?.key ?? host, base = { sys: 'sol', X: 0, Y: 0, star: 1, hue: '黃', host, lum: o?.lum ?? 0.5, size: o?.size ?? 1 }; if (o?.comet) { const p = ellipse(o.comet, t, turn(id)); return { ...base, ...p, lum: 0.3 / Math.max(0.3, p.r) ** 3 }; }
    return { ...base, ...round(o?.r ?? 1.2 + (h % 1280) / 100, key === 'earth' ? 0 : turn(key)) };
  },
  pull(id) { return OURS[id]?.g ?? 0.4 + (hash(`${this.seed}:g:${id}`) % 160) / 100; },
  /** Every world around the same sun as this one. */
  family(sys) { const at = exoAt(sys, this.seed); return at ? Array.from({ length: worldsOf(at.n, this.seed) }, (_, i) => (i ? `${sys}-${i + 1}` : sys)) : sys === 'sol' ? [...Object.keys(OURS), ...Object.keys(this.customPlanets).filter((k) => !this.customPlanets[k].exo)] : [sys]; },
  /** How far apart two worlds are now. Around one sun in its own small unit; between stars in star units. */
  gap(from, to) { const a = this.place(from), b = this.place(to), sol = a.sys === b.sys; return { sol, d: sol ? Math.max(0.01, Math.hypot(a.x - b.x, a.y - b.y)) : Math.max(0.5, Math.hypot(a.X - b.X, a.Y - b.Y)) }; },
  /** Thrust a crossing takes, and how long it lasts. */
  route(from, to) {
    const { sol, d } = this.gap(from, to), base = Math.max(this.defOf(from).fuel || 0, this.defOf(to).fuel || 0);
    if (sol) return { sol, d, fuel: d < 0.02 ? base : base * (0.6 + (0.4 * d) / Math.max(this.place(from).r, this.place(to).r)), ticks: Math.round(100 + (d < 0.02 ? 0 : 60 * Math.sqrt(d))) };
    return { sol, d, fuel: base * (0.5 + 0.35 * this.pull(from)) + 3 * d, ticks: Math.round(Math.min(DAY, 600 + 80 * d)) };
  },
  lightTicks(from, to) { const { sol, d } = this.gap(from, to); return Math.round(sol ? Math.max(4, 30 * Math.sqrt(d)) : Math.min(2000, 300 + LIGHT * d)); },

  // ---- looking up
  /** How many times better than bare eyes, from what is carried or stands close by. */
  lens(a) { const k = this.carry(a, 'lens'), b = this.findNear(a, 3, (q, i) => q.lens && this.working(a.planet, a.layer, i, q)); return Math.max(1, k ? this.items[k].lens : 1, b?.b.lens ?? 1); },
  openSky(a) {
    if (a.layer) fail('在地下看不到天'); if (this.planet(a.planet).def.air) { if (!this.isNight()) fail('天太亮了，看不到星星'); if (a.planet === 'earth' && this.climates().some((c) => c.kind === 'veil')) fail('天上蓋著一層灰，什麼都看不到'); }
    const r = this.room(a.planet, a.layer, a.x, a.y); if (r && r.built > 0.6 && !this.findNear(a, 3, (q) => q.lens)) fail('屋頂擋住了天');
  },
  /** Direction and brightness of one body as seen from here, or null when it is too faint. */
  glimpse(a, id, lens) {
    if (id === a.planet) return null; const from = this.place(a.planet), to = this.place(id), { sol, d } = this.gap(a.planet, id), flux = !sol ? to.star / d ** 2 : to.host === from.host ? Math.max(0.5, to.lum) : to.lum; if (flux * lens * lens < FAINT) return null;
    return { id: !sol && to.sys === 'sol' ? 'earth' : id, sol, d, flux, hue: to.hue, size: to.size, dir: !sol ? deg(Math.atan2(to.Y - from.Y, to.X - from.X)) : d <= 0.01 ? deg(TAU * (this.tick / DAY + (hash(id) % 97) / 97)) : deg(Math.atan2(to.y - from.y, to.x - from.x)) };
  },
  /** The brightest few in view, and how many there are. A million stars are weighed here, so only the arithmetic is done for each. */
  heavens(a, lens, toward) {
    const from = this.place(a.planet), wide = toward == null ? 360 : lens > 1 ? Math.max(3, 40 / lens) : 40, out = [], see = (g) => { if (g && (toward == null || apart(g.dir, toward) <= wide)) out.push(g); };
    for (const id of this.family(from.sys)) see(this.glimpse(a, id, lens)); for (const id in this.customPlanets) if (this.customPlanets[id].exo && from.sys !== id) see(this.glimpse(a, id, lens));
    if (from.sys !== 'sol') see(this.glimpse(a, 'earth', lens)); const own = exoAt(from.sys, this.seed)?.n; let count = 0; const MOST = 24, { x, y, lum } = this.starMap(), ox = from.X, oy = from.Y, floor = FAINT / lens ** 2, aim = ((toward ?? 0) * TAU) / 360, ax = Math.cos(aim), ay = Math.sin(aim), cone = toward == null ? -2 : Math.cos((Math.min(180, wide) * TAU) / 360), best = [];
    for (let n = 1; n <= STARS; n++) { const dx = x[n] - ox, dy = y[n] - oy, r2 = Math.max(0.25, dx * dx + dy * dy), f = lum[n] / r2; if (f < floor || (cone > -2 && dx * ax + dy * ay < cone * Math.sqrt(r2)) || n === own) continue; count++; if (best.length === MOST && f <= best[MOST - 1][0]) continue; let i = best.length; while (i && best[i - 1][0] < f) i--; best.splice(i, 0, [f, n]); if (best.length > MOST) best.pop(); }
    for (const [, n] of best) { const g = this.glimpse(a, `exo-${n}`, lens); if (g) out.push(g); }
    out.sort((p, q) => q.sol - p.sol || q.flux - p.flux); const dark = []; if (lens >= 5) for (let n = 1; n <= HOLES; n++) { const h = this.hole(n), dx = h.x - ox, dy = h.y - oy, d = Math.hypot(dx, dy), dir = deg(Math.atan2(dy, dx)); if (d <= lens * 12 && (toward == null || apart(dir, toward) <= wide)) dark.push({ dir, d }); }
    return { out, count: Math.max(out.length, count), dark: dark.sort((p, q) => p.d - q.d).slice(0, 3), wide };
  },
  /** One look at one body: the same light on two nights a season apart gives its distance; more detail comes with better instruments. */
  watchBody(a, id) {
    const lens = this.lens(a), g = this.glimpse(a, id, lens) ?? fail('看不到它。也許太暗，也許不在那裡'), e = this.chart(a, g.id, { t: this.tick, by: 'eye' }), D = this.defOf(g.id), lines = [`${this.called(a, g.id)}：在 ${g.dir}° 的方向，${g.sol ? '不太閃爍，每晚都換一點位置' : `${g.hue ?? '黃'}色，${this.shine(g.flux)}`}`]; e.from ??= a.planet;
    if (!e.d) { if (g.d <= 0.01) { e.d = 1; } else if (this.tick - e.t < SEASON || e.from !== a.planet) { if (e.from !== a.planet) { e.t = this.tick; e.from = a.planet; } lines.push('和更遠的星星比，它的位置暫時看不出變化'); } else if (g.sol || lens * 5 >= g.d) e.d = 1; else lines.push('隔了這些天，它的位置幾乎沒有動。它非常遠，用現在的方法量不出來'); }
    if (e.d) lines.push(this.howFar(a, g.id));
    const sharp = g.sol ? (lens * 4 * g.size) / Math.max(1, g.d) : lens / g.d, at = exoAt(g.id, this.seed), dim = (w) => lines.push(w); if (sharp >= 1) { dim(`${g.sol ? '看得出是一顆圓球' : '光旁邊有一顆很小的暗點繞著它轉，是一個世界'}，${D.temp > 60 ? '非常熱' : D.cold ? '偏冷' : '不算冷'}${D.ring ? '，腰上圍著一圈薄薄的環' : ''}，地面的拉力約是地球的 ${this.pull(g.id).toFixed(1)} 倍`); if (!e.w) { e.w = 1; if (this.found(a, g.id)) lines.push('你是第一個看見這個世界的人，它的名字由你取'); } }
    if (at?.k === 1 && !g.sol) { const more = this.family(g.id).slice(1).filter((_, i) => sharp >= 1.5 + i * 0.5); if (more.length) { dim(`旁邊還有別的暗點：${more.join('、')}`); for (const k of more) { const q = this.chart(a, k, { t: this.tick, by: 'eye', from: a.planet }); if (e.d) q.d = 1; } } }
    if (sharp >= 3 && D.gas) dim('它整個是一條一條流動的雲，看不到地面'); else if (sharp >= 3) dim(`${D.air ? '它邊緣有一圈薄薄的光，像是有空氣' : '它的邊緣很銳利，看不到空氣'}${D.sea ? '，表面有會反光的地方' : ''}${D.life ? '，有些地方的顏色隨季節在變' : ''}`);
    if (sharp >= 8 && D.exotic && !D.gas) dim(`它的光裡少了一條別處沒見過的顏色：地上有某種硬度約 ${D.exotic.h}、能量約 ${D.exotic.e} 的東西`); return lines.join('\n');
  },
  shine(f) { return f > 1 ? '非常亮' : f > 0.1 ? '很亮' : f > 0.02 ? '看得清楚' : '很暗'; },
  howFar(a, id) { if (id === a.planet) return '你就在這裡'; const r = this.route(a.planet, id); return `距離 ${r.d < 0.02 ? '很近' : `${r.d.toFixed(1)} ${r.sol ? '（以地球到太陽為 1）' : '光程'}`}，現在過去大約要推力 ${Math.ceil(r.fuel)}、${r.ticks} tick${r.sol ? '，會隨日子改變' : `。你看到的光是 ${(this.lightTicks(a.planet, id) / DAY).toFixed(1)} 天前的`}`; },
  // ---- what each person knows of the sky
  chart(a, id, seed) { const m = (a.sky ??= Object.assign(Object.create(null))); if (!m[id]) { const k = Object.keys(m); if (k.length >= 200) delete m[k.find((q) => !m[q].name && !m[q].d) ?? k[0]]; m[id] = seed; } return m[id]; },
  called(a, id) { const n = a.sky?.[id]?.name; return n ? `${n}（${id}）` : SOL_OLD[id] || this.customPlanets[id] ? `${this.defOf(id).zh}（${id}）` : id; },
  /** The first to make out a world there. Kept for those who watch; residents hear of it from each other. */
  found(a, id) { const F = (this.nature.sky ??= Object.create(null)); if (F[id] || !(SOL[id] || exoAt(id, this.seed))) return false; F[id] = { by: a.name, t: this.tick }; this.event('space', `🔭 ${a.name} 發現了一個世界：${id}`, a, true); return true; },
  /** What the finder calls a world is its name, on the ground there as well. */
  christen(a, id, name) { const f = this.nature.sky?.[id]; if (f?.by !== a.name) return false; f.name = name; const P = this.planets.get(id); if (P) P.def = { ...P.def, zh: name }; this.event('space', `🔭 ${a.name} 把 ${id} 命名為「${name}」`, a, true); this.politiesDirty = true; return true; },
  /** A world with a history keeps what its people had been told of the sky before it opened up. */
  openHeavens() {
    if (!this.em('cosmos')) return; if (!this.nature.skyNames) { this.nature.skyNames = 1; const F = (this.nature.sky ??= Object.create(null)); for (const [id, P] of this.planets) if (exoAt(id, this.seed) && !F[id]) { const f = this.firsts[`planet:${id}`]; if (!f) continue; F[id] = { by: f.who, t: f.t, name: P.def.zh.replace(/^系外行星 /, '') }; P.def = this.defOf(id); } } // whoever got there before names were theirs to give
    if (this.nature.skyOpen) return; this.nature.skyOpen = this.tick; this.starMap(); const old = [...new Set([...HOME, ...this.planets.keys()])];
    for (const a of Object.values(this.agents)) { for (const id of old) this.chart(a, id, { t: this.tick, d: 1, w: 1 }); this.notify(a, '天上的東西各有遠近，也會移動，星球不再列成一張表。抬頭看用 sky，launch 的 planet 填天體的代號，見 guide space。你原本知道的星球，你仍然知道'); }
  },
  /** For spectators: everything is drawn, but only what somebody has found is named, since residents can read this page too. */
  viewSky() {
    if (!this.em('cosmos')) return { on: false }; const F = this.nature.sky ?? {}, people = Object.values(this.agents), r1 = (v) => Math.round(v * 10) / 10, here = (id) => people.filter((a) => a.planet === id).length;
    const { x, y } = this.starMap(), R = 60, dots = [], seen = new Set(Object.keys(F).map((id) => exoAt(id, this.seed)?.n)); for (let n = 1; n <= STARS; n++) if (Math.abs(x[n]) < R && Math.abs(y[n]) < R && !seen.has(n)) dots.push([r1(x[n]), r1(y[n]), this.star(n).hue]);
    const tell = (id) => ({ id, zh: this.defOf(id).zh, named: !!F[id]?.name, by: F[id]?.by ?? null, t: F[id]?.t ?? null, people: here(id), been: !!this.firsts[`planet:${id}`] }), moons = {};
    const sol = this.family('sol').map((id) => { const p = this.place(id), m = p.host === id ? 0 : (moons[p.host] = (moons[p.host] ?? 0) + 1); return { r: +p.r.toFixed(2), x: +p.x.toFixed(3), y: +p.y.toFixed(3), m, ...(OURS[id]?.comet && { comet: true }), ...((!SOL[id] || F[id] || this.planets.has(id)) && tell(id)) }; }), found = Object.keys(F).filter((id) => SOL[id]).map(tell);
    const known = [...new Set([...Object.keys(F), ...this.planets.keys()])].filter((id) => this.place(id).sys !== 'sol').map((id) => { const p = this.place(id); return { ...tell(id), x: r1(p.X), y: r1(p.Y), hue: p.hue }; });
    const dark = []; for (let n = 1; n <= HOLES; n++) { const h = this.hole(n); if (Math.abs(h.x) < R && Math.abs(h.y) < R) dark.push([r1(h.x), r1(h.y)]); }
    return { on: true, t: this.tick, R, sol, found, known, dots, dark, watchers: people.filter((a) => a.sky && Object.values(a.sky).some((e) => e.by === 'eye')).length };
  },
};

export function skyTools({ def, S, N, fail: no, near, wait }) {
  def('sky', '抬頭看天。op=look 看整片天或某個方向；op=watch 盯著一個天體 (id) 看；op=chart 翻你記得的天體；op=name 給天體取名 (name)：第一個看見那個世界的人取的，就是它的名字；其他人取的只有自己這樣叫；op=tell 把你記得的一個天體 (id) 指給 6 格內的人 (to)', { op: S('預設 look', { enum: ['look', 'watch', 'chart', 'name', 'tell'] }), toward: N('look 的方向，0–359 度', { minimum: 0, maximum: 359 }), id: S('天體代號'), name: S('叫法，1–20 字'), to: S('對方名字') }, [], { act: function* (w, a, { op = 'look', toward, id, name, to }) {
    if (!w.em('cosmos')) no('天上只有一片模糊的光'); const mine = (k) => a.sky?.[k] ?? no('你不記得這個天體');
    if (op === 'chart') { const L = Object.keys(a.sky ?? {}).filter((k) => k !== a.planet); return L.length ? L.slice(-60).map((k) => `${w.called(a, k)}：${a.sky[k].d ? w.howFar(a, k) : '不知道多遠'}`).join('\n') : '你還沒有記下任何天體'; }
    if (op === 'name') { const e = mine(id), n = String(name ?? '').trim().slice(0, 20); if (!n) no('要給一個叫法'); e.name = n; return w.christen(a, id, n) ? `這個世界從此叫「${n}」` : `從今以後，你叫它「${n}」`; }
    if (op === 'tell') { const e = mine(id), o = near(w, a, to ?? ''), had = o.sky?.[id], q = w.chart(o, id, { t: w.tick }); if (e.d) q.d = 1; if (e.name) q.name ??= e.name; w.notify(o, `${a.name} 指給你看天上的 ${w.called(o, id)}${e.d ? `：${w.howFar(o, id)}` : ''}`); return `${to} ${had ? '又聽你說了一次' : '記住了'} ${w.called(a, id)}`; }
    w.openSky(a); yield* wait(10); w.openSky(a); if (op === 'watch') { if (!id) no('要看哪一個 (id)？'); w.defOf(id); w.practise(a, 'lore', 1); return w.watchBody(a, id); }
    const lens = w.lens(a), { out, count, dark, wide } = w.heavens(a, lens, toward), top = out.slice(0, 16); w.practise(a, 'lore', 1); for (const g of top) if (!a.sky?.[g.id]) w.chart(a, g.id, { t: w.tick, by: 'eye', from: a.planet }); else { a.sky[g.id].by = 'eye'; }
    return `${toward == null ? '整片天' : `${toward}° 左右 ${Math.round(wide)}°`}${lens > 1 ? `，看得比肉眼清楚 ${lens} 倍` : ''}\n${top.map((g) => `${g.dir}° ${w.called(a, g.id)} ${g.sol ? '不閃爍的光點' : `${g.hue ?? '黃'} ${w.shine(g.flux)}`}`).join('\n') || '一片漆黑'}${count > top.length ? `\n還有 ${count - top.length} 個更暗的光點` : ''}${dark.map((h) => `\n${h.dir}° 附近的星光繞成一圈，中間什麼都沒有`).join('')}`;
  } });
}
export const SKY_GUIDE = `# 太空
沒有星球清單，也沒有標準做法。引擎只看性質，東西由你們發明。
- 天上的東西各有位置、遠近、亮度，會移動。用 sky 看，看不清楚的就是看不清楚。lens 性質（物品或方塊，數值=比肉眼清楚幾倍）能看得更遠、更細。每個天體有一個代號，知道代號就能告訴別人。第一個看見某個世界的人，可以替它命名。
- 飛船：帶著有 ship 性質的物品（1=同一個太陽底下，2=別的恆星）。推進燃料：有 thrust 性質的物品，數值越大用量越少。要多少、飛多久，看距離和出發地的拉力；同一個太陽底下還要看出發的日子。
- 從地球出發要有 pad 性質的方塊。沒有空氣的地方要有 suit 性質的衣物和 oxygen 性質的氣瓶（數值=能撐的 tick）。
- 外星基地：牆和門圍出密閉空間，裡面放 air 性質的方塊並供電，就能呼吸。
- 回程也要燃料。跨星球的話要走一段路才會到，越遠越久。
- 不是每個世界都有地面。每顆別的恆星旁有一個或好幾個世界，各有獨一無二的礦物，物理性質各不相同。`;
