// What a living thing makes of its surroundings. Everything alive thinks with the same head; belonging to a tribe only
// means there is a voice it may listen to, and how much depends on how it feels, what it is like and what is in front of it.
import { M, HEART, CELL, DIRS } from './stuff.mjs'; import { creature } from './craft.mjs';
import { W, H, N, idx, inside, far } from './land.mjs';
const FEED = 30, pick = (r, a) => a[Math.floor(r() * a.length)];
export const weigh = (b) => b.is.might * (0.4 + 0.6 * (b.hp[0] / (M[HEART].hard * 3))) * (b.role === '遠程' ? 1.25 : 1);
const stranger = (w, b, k) => k.id !== b.id && (b.c ? !w.friend(b.c, k.c) : k.c !== 0 || k.kind !== b.kind);

/** The nearest loose or standing thing that will do, looking outward ring by ring. */
export function find(w, x, y, R, ok) { for (let r = 0; r <= R; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u += Math.abs(v) === r ? 1 : 2 * r || 1) { const X = x + u, Y = y + v; if (inside(X, Y) && ok(idx(X, Y))) return { x: X, y: Y }; } return null; }
const nearNest = (w, k) => w.nests(k.c).some((n) => far(n, k) < 9); // the wild ones keep clear of a nest unless they are starving elsewhere
const home = (w, b) => { let o = null; for (const n of w.nests(b.c)) if (!o || far(n, b) < far(o, b)) o = n; return o; };

/** It does what it was taught, unless something in it is stronger than teaching. */
export function think(w, b) {
  if (b.nest) return; const { r, t } = w, c = w.tribes.get(b.c); b.next = t + 0.45 + r() * 0.2; if (c) notice(w, b, c, [...w.around(b.x, b.y, b.is.sight)].filter((k) => k.id !== b.id));
  while (b.bag.includes(CELL) && b.e < b.is.full * 0.5) { b.bag.splice(b.bag.indexOf(CELL), 1); eat(w, b); }
  for (let i = 1; i < b.plan.length; i++) if (b.hp[i] <= 0 && b.bag.includes(b.plan[i][2]) && attached(b, i)) { b.bag.splice(b.bag.indexOf(b.plan[i][2]), 1); b.hp[i] = M[b.plan[i][2]].hard * 2; w.feel(b); break; } // what it carries goes back where it is missing
  if (b.prog) { const why = b.e < b.is.full * 0.12 ? '餓昏了，顧不得學過的' : b.mood < 0.25 && r() < 0.5 ? '才不想照著做' : t - b.hit < 1.5 && b.brave < 0.3 && r() < 0.6 ? '嚇壞了' : ''; if (why) w.speak(b, why); else { if (c) heard(w, b, c); if (creature(w, b, () => instinct(w, b), () => follow(w, b, c)) || !w.bodies.has(b.id)) return; } }
  instinct(w, b);
}
function follow(w, b, c) {
  const o = c && heard(w, b, c); if (!o) return false; const others = [...w.around(b.x, b.y, b.is.sight)].filter((k) => stranger(w, b, k)), a = obey(w, b, c, o, home(w, b), others); if (!a) return false; b.act = { ...a[0], o: o.id, t: w.t }; w.speak(b, a[1]); delete o.no[b.id]; return true;
}
function instinct(w, b) {
  const { r, t } = w, c = w.tribes.get(b.c), is = b.is, seen = [...w.around(b.x, b.y, is.sight)].filter((k) => k.id !== b.id), mine = weigh(b), opts = [], add = (s, act, say) => opts.push([s, act, say]);
  const hunger = 1 - b.e / is.full, others = seen.filter((k) => stranger(w, b, k)), nest = c && home(w, b), kin = c ? seen.filter((k) => k.c === b.c && !k.nest) : [];

  // Being in danger, and being angry.
  for (const k of others) { const d = far(k, b), after = k.act?.id === b.id || (b.foe === k.id && t - b.hit < 8), strong = weigh(k) / Math.max(1, mine + kin.reduce((s, q) => s + (far(q, b) < 7 ? weigh(q) * 0.5 : 0), 0));
    if (after && d < 10 && strong > 0.7 + b.brave * 1.2) add(1.35 - d * 0.05, { do: 'flee', id: k.id }, `${k.kind}追過來了，快跑`);
    else if (after && d < 9) add(0.95 + b.brave * 0.3, { do: 'hunt', id: k.id }, `敢咬我？${k.name}別走`);
    else if (c && k.c && nest && far(k, nest) < 13 && strong < 0.9 + b.brave) add(0.55 + b.brave * 0.35, { do: 'hunt', id: k.id, near: nest.id }, `有外人在巢邊，去趕走${k.name}`); }

  // Being hungry. A wild thing that is not hungry still eats, because that is how there come to be more of it.
  if (hunger > (c ? 0.4 : 0.05)) { const want = Math.max(c ? 0 : 0.3, hunger ** 1.5 * 1.7);
    if (nest && c.power > 5) add(want * (1 - far(b, nest) / 200), { do: 'feed', id: nest.id }, '餓了，回巢吃點東西');
    const f = find(w, b.x, b.y, Math.min(16, is.sight), (i) => (w.lm[i] === CELL && !(b.c && w.lo[i] === b.c)) || (w.wall[i] === CELL && w.own[i] !== b.c)); if (f) add(want * 0.95, { do: 'eat', ...f }, '前面有能'); 
    let p = null; for (const k of others) if (!k.nest && k.is.cell && !(!b.c && k.c && (nearNest(w, k) || hunger < 0.6)) && weigh(k) < mine * (0.75 + b.greedy * 0.5) && (!p || far(k, b) < far(p, b))) p = k; if (p && hunger > 0.3) add(want * (0.6 + b.greedy * 0.4), { do: 'hunt', id: p.id }, `肚子餓，盯上了${p.name}`);
    if (!f && !b.c) { if (!b.goal || far(b, b.goal) < 5 || t > b.goal.t) { const q = r() < 0.55 ? smell(w, b) : roam(w, b); b.goal = { ...q, t: t + 60 }; } add(want * 0.7, { do: 'go', x: b.goal.x, y: b.goal.y, near: 3 }, '到別處找吃的'); } }

  // Missing something it was made with.
  const lost = b.plan.findIndex((p, i) => i && b.hp[i] <= 0); if (lost > 0 && b.bag.length < is.holds) { const m = b.plan[lost][2], f = find(w, b.x, b.y, 9, (i) => w.lm[i] === m); if (f) add(0.5, { do: 'pick', ...f }, `少了一塊${M[m].ch}，撿一塊補上`); else if (nest && c.stock[m] > 0) add(0.44, { do: 'fetch', id: nest.id, m }, `回巢補一塊${M[m].ch}`); }

  // The voice.
  if (c) { const o = heard(w, b, c); if (o) { const a = obey(w, b, c, o, nest, others); if (a) { let will = 0.15 + b.mood * 0.95 - (Math.sin(t / 37 + b.id) > 0.75 ? b.lazy * 0.7 : 0); if (['hunt', 'steal', 'spark', 'raze'].includes(o.do)) will += (b.brave - 0.5) * 0.4; if (will < 0.35) { o.no[b.id] = b.mood < 0.3 ? '心情很差，不想聽' : b.lazy > 0.4 ? '正在偷懶' : '不敢去'; } else { delete o.no[b.id]; add(will, { ...a[0], o: o.id }, a[1]); } } } else if (b.order) b.order = 0;
    // Left to itself: fetch something, look about, keep company.
    if (nest) { if (b.bag.length >= is.holds || (b.bag.length && r() < 0.1)) add(0.42, { do: 'home', id: nest.id }, `把${M[b.bag[0]].ch}帶回巢`); else { const g = forage(w, b, c, null, nest); if (g) add(0.24 + b.greedy * 0.14, ...g); } }
    if (!nest && !w.bare) add(0.2, { do: 'root' }, '巢沒了，找個地方重新落腳'); }
  if (t > (b.bored ?? 0)) { b.bored = t + 9 + r() * 14; const f = kin.length ? pick(r, kin) : null; b.whim = r() < 0.2 + b.curious * 0.5 ? [{ do: 'go', ...roam(w, b), near: 2 }, pick(r, ['那邊不知道有什麼', '出去走走', '沒去過那裡'])] : f ? [{ do: 'follow', id: f.id }, `跟著${f.name}晃`] : [{ do: 'stay' }, pick(r, ['曬太陽', '發呆', '看風景', '打瞌睡'])]; }
  add(0.16 + b.curious * 0.12, ...b.whim); if (hunger < 0.5 && b.act?.do === 'stay') b.mood = Math.min(1, b.mood + 0.002);
  if (c) { if (hunger < 0.5) b.mood = Math.min(1, b.mood + 0.0025); if (hunger > 0.75) b.mood = Math.max(0, b.mood - 0.008); if (b.mood < 0.12 && r() < 0.08) return leave(w, b, c); }

  opts.sort((a, z) => z[0] - a[0]); const [s, a, say] = opts[0]; if (b.act && b.act.do === a.do && b.act.id === a.id && b.act.x === a.x && b.act.y === a.y) { b.act.s = s; b.act.o = a.o; } else { b.act = { ...a, s, t }; b.jam = 0; } if (b.say !== say) { b.say = say; b.said = true; }
}
const attached = (b, i) => b.plan.some((p, j) => b.hp[j] > 0 && Math.abs(p[0] - b.plan[i][0]) + Math.abs(p[1] - b.plan[i][1]) === 1);
const roam = (w, b) => { for (let k = 0; k < 12; k++) { const x = b.x + Math.floor(w.r() * 61) - 30, y = b.y + Math.floor(w.r() * 61) - 30; if (inside(x, y) && w.ground[idx(x, y)] && w.clear[idx(x, y)] > 1) return { x, y }; } return { x: b.x, y: b.y }; };
const smell = (w, b) => { let o = null, best = 70; for (const p of w.points) if (p.m === CELL && p.left && far(p, b) * (0.6 + w.r()) < best) { best = far(p, b); o = p; } return o ? { x: o.x, y: o.y } : roam(w, b); }; // much meat can be smelt from far away
function leave(w, b, c) { w.tell(`${b.name}離開了${c.name}，自己過日子去了`, { x: b.x, y: b.y, c: c.id, kind: 'leave' }); w.note(c.id, 'leave', `${b.name}（${b.kind}）心灰意冷，離開了`); w.life(b, `離開了${c.name}`); b.c = 0; b.mood = 0.6; b.order = 0; b.act = null; b.fresh = true; if (!w.kinds.has(b.kind)) w.kinds.set(b.kind, { name: b.kind, plan: b.plan, role: b.role, prog: b.prog, know: b.know, t: Math.round(w.t) }); }
export function eat(w, b, from = 0) {
  b.e = Math.min(b.is.full, b.e + FEED); b.mood = Math.min(1, b.mood + 0.03); b.fed++; if (b.c || !from) return; b.fond[from] = (b.fond[from] ?? 0) + 1;
  if (b.fond[from] >= 4) { const c = w.tribes.get(from); if (!c || c.over || [...w.bodies.values()].filter((k) => k.c === from).length >= 40) return; b.c = from; b.fond = {}; b.mood = 0.6; b.fresh = true; w.life(b, `一直吃${c.name}給的東西，就跟著他們了`); w.tell(`野生的${b.name}跟了${c.name}`, { x: b.x, y: b.y, c: from, kind: 'tame', big: true }); w.note(from, 'tame', `野生的${b.kind}「${b.name}」吃慣了你們放的能，跟過來了`); }
}
function notice(w, b, c, seen) {
  for (const p of w.points) if (!c.known[p.id] && far(p, b) <= b.is.sight) { c.known[p.id] = { id: p.id, m: p.m, x: p.x, y: p.y, name: p.name, t: Math.round(w.t) }; w.note(c.id, 'point', `${b.name}發現${p.name} (${p.x},${p.y})，大約 ${p.left} 塊`); }
  for (const k of seen) if (k.c && k.c !== b.c) { const o = w.tribes.get(k.c), m = c.met[k.c]; if (!m || k.nest || w.t - m.t > 60) { if (!m || w.t - m.t > 60) w.note(c.id, 'stranger', `${b.name}在 (${k.x},${k.y}) 看見${o.name}的${k.kind}`); c.met[k.c] = { t: w.t, x: k.x, y: k.y, home: k.nest ? { x: k.x, y: k.y } : m?.home }; } else m.t = w.t; }
}

/** The newest call that is meant for it and still has room. */
function heard(w, b, c) {
  for (let k = c.orders.length - 1; k >= 0; k--) { const o = c.orders[k]; if (o.done || !(o.who === '全部' || o.who === b.kind || o.who === b.name)) continue; o.ids = o.ids.filter((id) => w.bodies.get(id)?.order === o.id); if (o.ids.includes(b.id)) return o; if (o.n && o.ids.length >= o.n) continue; const old = c.orders.find((q) => q.id === b.order && !q.done); if (old && old.who === b.name && o.who !== b.name) continue; b.order = o.id; o.ids.push(b.id); return o; }
  return null;
}
const loose = (w, m, b, any) => (i) => w.lm[i] && (!m || w.lm[i] === m) && (any || !(w.lo[i] === b.c && !w.lp[i]));
function forage(w, b, c, o, nest) {
  const m = o?.m ?? 0; if (o && b.bag.length >= b.is.holds) return [{ do: 'home', id: nest?.id }, `把${M[b.bag[0]].ch}帶回巢`];
  if (o?.x !== undefined && far(b, o) > 12) return [{ do: 'go', x: o.x, y: o.y, near: 5 }, `去${o.at}搬${m ? M[m].ch : '東西'}`];
  const f = find(w, b.x, b.y, Math.min(14, b.is.sight), loose(w, m, b, !!o)); if (f && (o || !nest || far(f, nest) < 60)) return [{ do: 'pick', ...f }, `撿${M[w.lm[idx(f.x, f.y)]].ch}`];
  if (b.want && (!c.known[b.want] || c.known[b.want].dry || (m && c.known[b.want].m !== m) || far(c.known[b.want], b) < 4)) { if (c.known[b.want] && far(c.known[b.want], b) < 4 && (!m || c.known[b.want].m === m)) c.known[b.want].dry = true; b.want = 0; }
  if (!b.want) { let best = 1e9; for (const p of Object.values(c.known)) if (!p.dry && (!m || p.m === m)) { const s = far(p, b) + (m ? 0 : Math.min(60, (c.stock[p.m] ?? 0) * 1.5)) + w.r() * 25; if (s < best) { best = s; b.want = p.id; } } }
  const p = c.known[b.want]; if (p) return [{ do: 'go', x: p.x, y: p.y, near: 3 }, `去${p.name}看看`]; if (!o) return null;
  if (b.bag.length) return [{ do: 'home', id: nest?.id }, '找不到更多了，先回巢']; if (!b.goal || far(b, b.goal) < 4 || w.t > b.goal.t) b.goal = { ...roam(w, b), t: w.t + 40 }; return [{ do: 'go', x: b.goal.x, y: b.goal.y, near: 3 }, `到處找${m ? M[m].ch : '東西'}`];
}
function obey(w, b, c, o, nest, others) {
  const near = (d) => far(b, o) <= d, go = (say, d = 3) => [{ do: 'go', x: o.x, y: o.y, near: d }, say];
  const target = () => { let best = null; for (const k of others) if ((o.id_ ? k.id === o.id_ : o.c ? k.c === o.c : !k.c) && !(o.c === undefined && k.c) && (!best || far(k, b) < far(best, b))) best = k; return best; };
  switch (o.do) {
    case 'gather': return forage(w, b, c, o, nest);
    case 'go': return near(3) ? [{ do: 'stay' }, `在${o.at}待著`] : go(`往${o.at}去`);
    case 'guard': { let k = null; for (const q of others) if (far(q, o) < 10 && (q.c || q.act?.do === 'hunt') && (!k || far(q, b) < far(k, b))) k = q; return k ? [{ do: 'hunt', id: k.id }, `守著${o.at}，擋住${k.name}`] : near(4) ? [{ do: 'stay' }, `守著${o.at}`] : go(`去守${o.at}`); }
    case 'hunt': { const k = target(); if (k) return [{ do: 'hunt', id: k.id }, `奉命去打${k.name}`]; if (o.x !== undefined && !near(5)) return go(`去${o.at}找對手`, 4); if (!b.goal || far(b, b.goal) < 4 || w.t > b.goal.t) { const q = roam(w, o.x !== undefined ? o : b); b.goal = { ...q, t: w.t + 30 }; } return [{ do: 'go', x: b.goal.x, y: b.goal.y, near: 2 }, '四處找對手']; }
    case 'steal': { const k = [...w.bodies.values()].find((q) => q.c === o.c && q.nest); if (b.bag.length >= b.is.holds) return [{ do: 'home', id: nest?.id }, '得手了，快回去']; if (!k) { o.done = true; return null; } const h = c.met[o.c]?.home; return h ? [{ do: 'steal', id: k.id }, `摸進${w.tribes.get(o.c).name}的巢`] : null; }
    case 'follow': { const k = w.bodies.get(o.id_); if (!k) { o.done = true; return null; } return [{ do: 'follow', id: k.id }, `跟緊${k.name}`]; }
    case 'root': return near(1) ? [{ do: 'root', o: o.id }, '就在這裡落腳'] : go(`去${o.at}落腳`, 1);
    case 'home': return nest ? [{ do: 'home', id: nest.id }, '回巢'] : null;
    case 'raze': { if (b.bag.length < b.is.holds) { const f = find(w, o.x, o.y, 5, loose(w, 0, b, true)); if (f && w.r() < 0.6) return [{ do: 'pick', ...f }, '把敲下來的撿走']; } else return [{ do: 'home', id: nest?.id }, `把${M[b.bag[0]].ch}帶回巢`]; const f = find(w, o.x, o.y, 6, (i) => w.wall[i] && w.own[i] !== b.c && w.clear[i] === 0 && open(w, i)); if (!f) { o.done = true; w.note(c.id, 'built', `${o.at}那邊拆完了`); return null; } return [{ do: 'gnaw', ...f }, `拆${o.at}的${M[w.wall[idx(f.x, f.y)]].ch}`]; }
    case 'lay': { if (o.left <= 0 && !b.bag.includes(o.m)) { if (![...w.bodies.values()].some((k) => k.order === o.id && k.bag.includes(o.m))) { o.done = true; w.note(c.id, 'built', `${o.at}的${M[o.m].ch}放好了`); } return null; } if (b.bag.includes(o.m)) return [{ do: 'lay', x: o.x, y: o.y, m: o.m }, `把${M[o.m].ch}放到${o.at}`]; return nest && c.stock[o.m] > 0 ? [{ do: 'fetch', id: nest.id, m: o.m, lay: o.id }, `回巢拿${M[o.m].ch}`] : null; }
    case 'build': return build(w, b, c, o, nest);
  } return null;
}
const open = (w, i) => { const x = i % W, y = (i - x) / W; return DIRS.some(([a, c]) => inside(x + a, y + c) && !w.wall[idx(x + a, y + c)] && w.ground[idx(x + a, y + c)]); };
function build(w, b, c, o, nest) {
  const s = w.sites.get(o.site); if (!s) { o.done = true; return null; } const todo = s.cells.filter((q) => w.wall[idx(q.x, q.y)] !== q.m || (q.brick && w.bricks.get(idx(q.x, q.y))?.name !== q.brick)); if (!todo.length) { if (!s.done) { s.done = true; w.note(c.id, 'built', `「${s.name}」蓋好了`); w.tell(`${c.name}蓋好了「${s.name}」`, { x: s.x, y: s.y, c: c.id, kind: 'built', big: true, shape: s.rows }); } o.done = true; return null; }
  const free = (q) => !q.by || q.by === b.id || w.t > q.until || !w.bodies.has(q.by), have = todo.filter((q) => free(q) && b.bag.includes(q.m)); let near = null; for (const q of have) if (!near || far(q, b) < far(near, b)) near = q;
  if (near) { near.by = b.id; near.until = w.t + 25; return [{ do: 'set', x: near.x, y: near.y, m: near.m, brick: near.brick, site: s.id }, `把${near.brick ?? M[near.m].ch}立到「${s.name}」上`]; }
  if (b.bag.length >= b.is.holds) return nest ? [{ do: 'home', id: nest.id }, '先把手上的放回巢'] : null; const need = todo.filter(free).map((q) => q.m); if (nest) for (const m of need) if (c.stock[m] > 0) return [{ do: 'fetch', id: nest.id, m }, `回巢拿${M[m].ch}`]; const m = need[0]; return m ? forage(w, b, c, { m, at: '' }, nest) : [{ do: 'stay' }, '等著輪到自己'];
}

// --- doing it
/** Steps to every reachable cell from one place, with room for something `r` wide each way. */
function field(w, x, y, r) {
  const key = `${x},${y},${r}`; let f = w.fields.get(key); if (f) return f; f = new Int16Array(N).fill(-1); const q = new Int32Array(N); let n = 1; q[0] = idx(x, y); f[q[0]] = 0;
  for (let k = 0; k < n; k++) { const i = q[k], X = i % W, d = f[i] + 1; for (let a = 0; a < 4; a++) { const j = a === 0 ? i - W : a === 1 ? i + 1 : a === 2 ? i + W : i - 1; if (j < 0 || j >= N || (a === 1 && X === W - 1) || (a === 3 && X === 0) || f[j] >= 0) continue; if ((w.clear[j] <= r && d > r + 2) || w.wall[j] || !w.ground[j]) continue; f[j] = d; q[n++] = j; } }
  w.fields.set(key, f); if (w.fields.size > 140) w.fields.delete(w.fields.keys().next().value); return f;
}
function walk(w, b, x, y, near) {
  const d0 = far(b, { x, y }); if (d0 <= near) return true; const t = w.t; let v = b.is.speed; if (b.dash > t) v *= 1.9; if (b.act?.do === 'stay' || b.act?.do === 'follow') v *= 0.6; if (b.bag.length) v *= 1 - Math.min(0.4, 0.03 * b.bag.reduce((s, m) => s + M[m].w, 0));
  b.go = Math.min(1.5, b.go + v / 5); while (b.go >= 1) { b.go -= 1; if (!step(w, b, x, y, near)) break; if (!w.bodies.has(b.id) || far(b, { x, y }) <= near) return true; } return false;
}
function step(w, b, x, y) {
  const i = idx(b.x, b.y), chase = b.act?.do === 'hunt' && far(b, { x, y }) < 9; let f = null, best = -1; const opts = [];
  if (!chase || b.jam > 2) { f = field(w, x, y, b.jam > 5 ? 0 : Math.min(2, b.r)); if (f[i] < 0) f = field(w, x, y, 0); }
  for (let d = 0; d < 4; d++) { const X = b.x + DIRS[d][0], Y = b.y + DIRS[d][1]; if (!inside(X, Y)) continue; const n = f ? f[idx(X, Y)] : Math.abs(X - x) + Math.abs(Y - y); if (f && n < 0) continue; opts.push([n + (d === b.dir ? -0.4 : 0) + w.r() * 0.5 + (b.jam > 3 ? w.r() * 4 : 0), d]); }
  if (!opts.length) { b.jam = (b.jam ?? 0) + 1; if (b.jam > 8) giveUp(w, b); return false; } opts.sort((a, z) => a[0] - z[0]);
  for (const [, d] of opts.slice(0, b.jam > 3 ? 3 : 2)) { const X = b.x + DIRS[d][0], Y = b.y + DIRS[d][1], D = w.fits(b, X, Y, d) ? d : w.fits(b, X, Y, b.dir) ? b.dir : -1; if (D < 0) { best = best < 0 ? d : best; continue; } const c = clash(w, b, X, Y, D); if (c.length) { if (b.act?.do === 'hunt' || (b.foe && c.some((q) => q[1].id === b.foe))) { bite(w, b, c); return false; } continue; } b.e -= 0.008 * b.is.w * (b.dash > w.t ? 3 : 1); b.jam = Math.max(0, (b.jam ?? 0) - 1); w.put(b, X, Y, D); return true; }
  b.jam = (b.jam ?? 0) + 1; if (b.jam > 6 && best >= 0) chew(w, b, best); if (b.jam > 24) giveUp(w, b); return false;
}
const giveUp = (w, b) => { b.jam = 0; b.act = null; b.goal = null; b.want = 0; b.bored = 0; b.next = w.t + 1.5; if (!b.nest) w.settle(b); };
const clash = (w, b, x, y, d) => { const o = []; for (const [u, v, i] of w.cells(b, x, y, d)) { const k = w.at(u, v); if (k && k.id !== b.id && stranger(w, b, k)) { const p = w.cells(k).find((q) => q[0] === u && q[1] === v); if (p) o.push([i, k, p[2]]); } } return o; };
const force = (w, b) => (1 + b.is.cell) * (0.6 + b.is.w * 0.06) * (b.dash > w.t ? 1.5 : 1) * (b.role === '遠程' ? 0.4 : 1);
function bite(w, b, c) {
  if (w.t - (b.bit ?? -9) < 0.5) return; b.bit = w.t; b.e -= 0.4; const F = force(w, b); for (const [i, k, j] of c.slice(0, 3)) { const a = M[b.plan[i][2]].hard, h = M[k.plan[j][2]].hard; w.hurt(k, j, (F * 1.6 * a) / (a + h), b); if (a < h) w.hurt(b, i, (F * 0.4 * h) / (a + h), k); if (!w.bodies.has(b.id)) return; }
}
/** Whatever stands in the way and will not move can be worn down. */
function chew(w, b, d) { if (w.t - (b.bit ?? -9) < 0.5) return; b.bit = w.t; for (const [u, v] of w.cells(b, b.x + DIRS[d][0], b.y + DIRS[d][1])) if (inside(u, v) && w.wall[idx(u, v)] && !(b.c && w.own[idx(u, v)] === b.c && b.jam < 16)) { w.batter(idx(u, v), force(w, b) * 0.9, 'bite'); b.jam = Math.min(b.jam, 12); return; } }
const fill = (b, c) => { const n = Math.max(0, Math.min(b.is.full - b.e, c.power)); b.e += n; c.power -= n; if (n > 10) b.mood = Math.min(1, b.mood + 0.03); }; // a nest gives back what it holds
export function act(w, b) {
  const a = b.act, t = w.t; if (!a || b.nest) return; const k = a.id ? w.bodies.get(a.id) : null; if (a.id && !k) { b.act = null; b.next = t; return; } const c = w.tribes.get(b.c), done = () => { b.act = null; b.next = Math.min(b.next, t + 0.25); };
  switch (a.do) {
    case 'go': if (walk(w, b, a.x, a.y, a.near ?? 1)) { if (b.goal) b.goal = null; done(); } return;
    case 'stay': if (t > (b.fidget ?? 0)) { b.fidget = t + 1.5 + w.r() * 4; const q = roam(w, b); b.spot = { x: b.x + Math.sign(q.x - b.x), y: b.y + Math.sign(q.y - b.y) }; } if (b.spot && walk(w, b, b.spot.x, b.spot.y, 0)) b.spot = null; return;
    case 'follow': walk(w, b, k.x, k.y, 3 + b.r + k.r); return;
    case 'flee': { b.go = Math.min(1.5, b.go + (b.is.speed * 1.1) / 5); if (b.go < 1) return; b.go -= 1; let best = null, s = -1; for (let d = 0; d < 4; d++) { const X = b.x + DIRS[d][0], Y = b.y + DIRS[d][1], D = w.fits(b, X, Y, d) ? d : w.fits(b, X, Y, b.dir) ? b.dir : -1; if (D < 0) continue; const q = Math.hypot(X - k.x, Y - k.y) + w.clear[idx(X, Y)] * 0.3 + w.r() * 0.6; if (q > s) { s = q; best = [X, Y, D]; } } if (best && !clash(w, b, ...best).length) w.put(b, ...best); return; }
    case 'hunt': { const d = far(b, k); if (d > 26 && !a.o) return done(); if (b.role === '遠程') { if (d < 10) w.fire(b, b.shell ?? Object.keys(b.know)[0] ?? '石彈', k.x, k.y); if (d < 5) { const X = Math.sign(b.x - k.x) || 1, Y = Math.sign(b.y - k.y); walk(w, b, Math.max(0, Math.min(W - 1, b.x + X * 3)), Math.max(0, Math.min(H - 1, b.y + Y * 3)), 0); } else walk(w, b, k.x, k.y, 7); return; } if (d <= 4 && !a.taught && t - (b.leapt ?? -9) > 3) { b.leapt = t; b.dash = t + 0.8; } walk(w, b, k.x, k.y, 0); return; }
    case 'eat': { const i = idx(a.x, a.y); if (w.lm[i] !== CELL && w.wall[i] !== CELL) return done(); if (walk(w, b, a.x, a.y, 1 + b.r * (w.wall[i] ? 1 : 0))) { if (t < (b.busy ?? 0)) return; b.busy = t + 0.6; const o = w.wall[i] ? w.own[i] : w.lp[i] ? 0 : w.lo[i]; if (w.wall[i]) w.fall(i, false); else w.take(i); eat(w, b, o); w.out.fx.push(['e', a.x, a.y]); if (b.e > b.is.full - 8) done(); } return; }
    case 'pick': { const i = idx(a.x, a.y); if (!w.lm[i]) return done(); if (walk(w, b, a.x, a.y, 1)) { if (t < (b.busy ?? 0)) return; b.busy = t + 0.4; b.bag.push(w.take(i)); b.fresh = true; done(); } return; }
    case 'home': if (walk(w, b, k.x, k.y, k.r + b.r + 1)) { for (const m of b.bag) c.stock[m] = (c.stock[m] ?? 0) + 1; if (b.bag.length) { w.out.fx.push(['p', k.x, k.y]); b.fresh = true; } b.bag = []; fill(b, c); done(); } return;
    case 'feed': if (walk(w, b, k.x, k.y, k.r + b.r + 1)) { fill(b, c); done(); } return;
    case 'fetch': if (walk(w, b, k.x, k.y, k.r + b.r + 1)) { const o = a.lay && c.orders.find((q) => q.id === a.lay); while (b.bag.length < b.is.holds && c.stock[a.m] > 0 && (!o || o.left > 0)) { c.stock[a.m]--; b.bag.push(a.m); if (o) o.left--; else break; } b.fresh = true; done(); } return;
    case 'steal': if (walk(w, b, k.x, k.y, k.r + b.r + 1)) { if (t < (b.busy ?? 0)) return; b.busy = t + 1; const v = w.tribes.get(k.c), ms = Object.keys(v.stock).filter((m) => v.stock[m] > 0); if (!ms.length) return done(); const m = +pick(w.r, ms); v.stock[m]--; b.bag.push(m); b.fresh = true; w.note(v.id, 'hurt', `巢裡少了一塊${M[m].ch}，附近有${w.whose(b)}`); if (b.bag.length >= b.is.holds) { w.life(b, `從${v.name}偷到了${M[m].ch}`); done(); } } return;
    case 'lay': if (walk(w, b, a.x, a.y, 1)) { const n = b.bag.indexOf(a.m); if (n >= 0) { b.bag.splice(n, 1); w.drop(a.x, a.y, a.m, b.c); b.fresh = true; } done(); } return;
    case 'set': { const i = idx(a.x, a.y); if (w.wall[i] === a.m && !a.brick) return done(); if (walk(w, b, a.x, a.y, b.r + 1)) { const o = w.at(a.x, a.y); if (o) { if (o.c === b.c && !o.nest) { for (const [u, v] of DIRS) if (w.shove(o, u, v, 2)) break; } a.tries = (a.tries ?? 0) + 1; if (a.tries > 15) done(); return; } const n = b.bag.indexOf(a.m); if (n >= 0) { b.bag.splice(n, 1); if (w.wall[i]) w.fall(i); if (!w.ground[i]) { w.ground[i] = 2; } w.stand(i, a.m, b.c, a.brick && Object.hasOwn(c.bricks, a.brick) ? { name: a.brick, prog: c.bricks[a.brick].prog, know: structuredClone(c.shells) } : null); w.out.fx.push(['p', a.x, a.y]); b.fresh = true; } done(); } return; }
    case 'gnaw': { const i = idx(a.x, a.y); if (!w.wall[i]) return done(); if (walk(w, b, a.x, a.y, b.r + 1) && t - (b.bit ?? -9) > 0.5) { b.bit = t; w.batter(i, force(w, b) * 1.2, 'bite'); } return; }
    case 'root': { if (!c) return done(); const o = c.orders.find((q) => q.id === a.o); if (w.clear[idx(b.x, b.y)] <= b.r) return done(); b.nest = true; b.act = null; b.say = '這裡就是家了'; b.fresh = true; if (o) o.done = true; w.life(b, '紮了根，成了巢'); w.tell(`${c.name}的${b.name}在${w.bearing(b.x, b.y)}紮了根，成了新巢`, { x: b.x, y: b.y, c: c.id, kind: 'nest', big: true }); w.note(c.id, 'built', `${b.name}在 (${b.x},${b.y}) 成了新巢`); return; }
  }
}
