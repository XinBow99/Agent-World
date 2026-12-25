// Things can be thrown, and things that are let go of lie where they fall. Hard things hurt, soft ones do not, and whatever was thrown
// can be picked up by anyone. Something springy throws further and harder; what it is called and what it looks like is up to its maker.
import { DAY } from './data.mjs';
import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, rnd = (n) => Math.floor(Math.random() * n), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const PILE = 'loose-pile', FAR = 20, ARM = 6;
const LIES = 20; // quarter days a pile lasts while people are about

export const FlightMixin = {
  // ---- things on the ground
  /** Put something down here, or as near as there is room. What lands in water is gone. */
  shed(p, l, x, y, id, n = 1) {
    const at = this.at(p, l, x, y); if (at?.g.water && !at.bid && !this.iced(p, l, at.i)) return null;
    for (let d = 0; d < 7; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue; const c = this.at(p, l, x + dx, y + dy); if (!c || c.g.solid || c.g.water || (c.bid && c.b.id !== PILE)) continue;
      if (!c.bid) this.set(p, l, c.i, { b: PILE, meta: { inv: Object.create(null), left: LIES } }); const m = this.metaAt(p, l, c.i); m.left = LIES; this.invAdd(m.inv, id, n); return c;
    } return null;
  },
  /** Make room for something to be built. */
  nudge(p, l, c) { if (c.b.id !== PILE) return; const { inv } = this.metaAt(p, l, c.i); this.set(p, l, c.i, { b: 'grave', meta: {} }); for (const k in inv) this.shed(p, l, c.x, c.y, k, inv[k]); this.set(p, l, c.i, { b: 'air' }); },
  tickPiles() { if (this.tick % (DAY / 4)) return; for (const [k, m] of [...this.meta]) { if (m.left === undefined) continue; const [p, l, i] = k.split('/'), W = this.planet(p).w; if (!m.inv || !Object.keys(m.inv).length || (this.near40({ planet: p, layer: +l, x: i % W, y: Math.floor(i / W) }) && --m.left <= 0)) this.set(p, +l, +i, { b: 'air' }); } },

  // ---- flight
  /** The first tile in the way, or null. */
  inWay(a, x, y) {
    const P = this.planet(a.planet); let dx = x - a.x; if (dx > P.w / 2) dx -= P.w; else if (dx < -P.w / 2) dx += P.w; const dy = y - a.y, n = Math.max(Math.abs(dx), Math.abs(dy)); let last = this.at(a.planet, a.layer, a.x, a.y);
    for (let i = 1; i < n; i++) { const c = this.at(a.planet, a.layer, a.x + Math.round((dx * i) / n), a.y + Math.round((dy * i) / n)); if (!c || c.b.solid || c.b.door) return { c, last }; last = c; } return null;
  },
  /** How far and how hard this one can throw that. */
  cast(a, id) {
    const d = this.items[id], L = this.carry(a, 'fling'), by = L && L !== id ? this.items[L] : null, k = by?.fling ?? 1, bulky = d.place || d.robot || d.ship;
    return { by, k, r: Math.min(FAR, Math.round((d.h <= 0 ? ARM / 2 : bulky ? ARM / 1.5 : ARM) * k)), dmg: d.h > 0 || d.dmg ? Math.max((d.dmg ?? 0) * 0.7, d.h * 1.3) * k : 0, draw: by?.draw ?? 4 };
  },
  aim(a, k, d, r) { return clamp(0.97 - (0.55 * d) / Math.max(1, r) + this.skill(a, 'hunt') / 350, 0.15, 0.97); },
  /** Whoever stands on a tile. */
  standing(p, l, x, y, but) { return [...Object.values(this.agents), ...this.robots(), ...this.mobs].find((o) => o !== but && o.hp > 0 && o.planet === p && o.layer === l && o.x === x && o.y === y) ?? null; },
  /** One thing leaves the hand. Returns what it struck. */
  loose(a, id, x, y, o = null) {
    const q = this.cast(a, id), P = this.planet(a.planet), way = this.inWay(a, x, y), to = this.at(a.planet, a.layer, x, y), roof = (c) => !!this.room(a.planet, a.layer, c.x, c.y); this.invAdd(a.inv, id, -1); this.wearTool(a, q.by);
    const lands = (c) => { this.noise(a, c, 12, `丟 ${this.items[id].zh}`, '東西落地的聲音'); return this.shed(a.planet, a.layer, c.x, c.y, id); };
    if (way && (o || a.layer || to.b.solid || roof(a) || roof(to))) { if (way.c) this.batter(a, way.c, id, q); return { fell: lands(way.last), blocked: way.c }; } // otherwise it sails over
    if (!o && (to.b.solid || to.b.door)) { this.batter(a, to, id, q); const near = this.inWay({ ...a, x: to.x, y: to.y }, a.x, a.y); return { fell: lands(near ? near.last : this.edge(a, to)), hit: to.b.zh }; }
    let at = to, victim = null; if (o) { if (Math.random() < this.aim(a, q.k, this.dist(P, a.x, a.y, x, y), q.r)) victim = o; else at = this.at(a.planet, a.layer, x + rnd(3) - 1, y + rnd(3) - 1) ?? to; }
    if (!victim && q.dmg) { const s = this.standing(a.planet, a.layer, at.x, at.y, a); if (s && s !== o && Math.random() < 0.35 && !(a.robot && this.asleep(s))) victim = s; }
    if (victim && q.dmg) this.struck(a, victim, q.dmg); const broke = victim && q.dmg && Math.random() < 0.15; return { fell: broke ? null : lands(victim ?? at), victim, broke };
  },
  /** The free tile on the thrower's side of a wall. */
  edge(a, c) { const P = this.planet(a.planet); let dx = a.x - c.x; if (dx > P.w / 2) dx -= P.w; else if (dx < -P.w / 2) dx += P.w; return this.at(a.planet, a.layer, c.x + Math.sign(dx), c.y + Math.sign(a.y - c.y)) ?? c; },
  /** Hard things wear a wall down from afar, far more slowly than hands with a tool. It adds up with whatever else is done to it. */
  batter(a, c, id, q) {
    const d = this.items[id]; if (!this.stout(c.b) || c.b.tier > d.h || q.dmg <= 0) return; const own = this.ours(a, this.metaAt(a.planet, a.layer, c.i)), k = this.key(a.planet, a.layer, c.i), ctx = { item: c.b.id, block: c.b.id, natural: false, owner: this.whose(this.metaAt(a.planet, a.layer, c.i)), label: this.metaAt(a.planet, a.layer, c.i)?.label ?? null, own }; this.lawCheck(a, 'demolish', ctx, c);
    this.cracks ??= new Map(); let p = this.cracks.get(k); if (!p || p.b !== c.bid || this.tick - p.t > 400) this.cracks.set(k, (p = { b: c.bid, p: 0, t: this.tick })); p.t = this.tick; p.p += q.dmg / (c.b.hard * 25); this.noise(a, c, 30, `砸 (${c.x},${c.y}) 的${c.b.zh}`, '重物砸牆的聲音'); if (p.p < 1) return; this.cracks.delete(k); this.smash(a.planet, a.layer, c, '飛來的東西'); this.lawFire(a, 'demolish', ctx, c);
  },
  /** Struck from afar. Who did it is only known to those who can see them. */
  struck(a, o, dmg) {
    if (o.kind) { this.strike(a, o, dmg); return; } const seen = !!o.robot || this.sees(o, a), was = o.deaths; this.hurt(o, dmg, seen ? this.nameOf(a) : '不知從哪裡飛來的東西', a); if (!o.robot && o.deaths > was) { this.event('conflict', `${a.name} 殺死了 ${o.name}`, a, true); this.lawFire(a, 'kill', { target: o.name }); }
  },
  /** Some creatures throw too. They need no hands full: what they throw is part of them. */
  hurls(m, d, foe) {
    if (!d.hurls || !this.em('flight') || (this.tick + m.id * 2) % 48) return false; const P = this.planet(m.planet), dd = this.dist(P, m.x, m.y, foe.x, foe.y); if (dd < 2 || dd > 7 || this.inWay(m, foe.x, foe.y)) return false;
    if (Math.random() < 0.65) this.hurt(foe, (d.dmg ?? 2) * 0.5, `${d.zh}丟來的東西`, m); else this.notify(foe, `${d.zh}丟來的東西落在你旁邊`); if (Math.random() < 0.3) this.shed(m.planet, m.layer, foe.x, foe.y, d.hurls); return true;
  },
};

export function flightTools({ def, S, N, fail: no, body, itemOf, wait, strife }) {
  def('throw', '丟東西。丟向生物 (target) 要看得見牠，中間不能有牆或樹；硬的東西會傷人。也可以丟到一格 (x,y)：在露天能越過牆頭，但進不了密閉的屋子；丟向牆會慢慢把牆砸壞。東西會留在落地的地方，誰都能撿 (take)。帶著有彈性的投射器具（invent kind="launcher"）會丟得更遠更重', { item: S('物品'), target: S('名字；動物和怪物寫成 kind#編號'), x: N('x'), y: N('y'), count: N('連續丟幾次，預設 1', { minimum: 1, maximum: 20 }) }, ['item'], { act: function* (w, a, { item, target, x, y, count = 1 }) {
    if (!(w.em('flight') > 0)) no('這個世界還做不到'); const d = itemOf(w, item); w.need(a, { [item]: 1 }); const P = w.planet(a.planet), o = target ? body(w, a, target, FAR, true) : null; if (!o && (x === undefined || y === undefined)) no('要給 target，或 x 和 y'); if (o && a.robot && w.asleep(o)) no('它不會對沉睡的人動手');
    if (!o && !w.at(a.planet, a.layer, x, y)) no('界外'); const out = !!o?.down, was = o?.deaths, { ev, ctx } = o ? strife(w, a, o, target) : {}, res = { 命中: 0, 落空: 0 }; let told = false, last = null, n = 0;
    const gone = () => o && (o.kind ? o.hp <= 0 || !w.mobs.includes(o) : o.robot ? !w.robotNamed(target) : o.deaths > was);
    for (; n < count && a.inv[item] > 0; n++) {
      const q = w.cast(a, item), tx = o ? o.x : x, ty = o ? o.y : y, reach = () => w.dist(P, a.x, a.y, o ? o.x : x, o ? o.y : y); if (gone() || (o?.down && !out)) break; const stop = (m) => { if (n) return true; no(m); };
      if (o && (o.planet !== a.planet || o.layer !== a.layer)) { stop('對方不在這裡了'); break; } if (reach() > q.r && stop(`太遠了：${d.zh} 最多丟 ${q.r} 格，現在 ${reach()} 格`)) break; if (o && w.inWay(a, tx, ty) && stop('被擋住了，看不見目標')) break; if (o && (a.layer || w.isNight()) && reach() > 4 && !w.lit(o) && stop('太暗了，看不清楚目標')) break;
      if (o && q.dmg) { w.lawCheck(a, ev, ctx, o); if (!told && !o.kind) { told = true; w.event('conflict', `${a.name} 向 ${target} 丟${d.zh}`, a, true); if (w.sees(o, a)) w.notify(o, `${a.name} 正在朝你丟${d.zh}！`); w.lawFire(a, 'attack', ctx, o); } }
      yield* wait(q.draw + Math.ceil(reach() / 6)); if (!(a.inv[item] > 0)) break; if (o && (gone() || (o.down && !out) || reach() > q.r + 2)) continue; last = w.loose(a, item, o ? o.x : x, o ? o.y : y, o); if (o) res[last.victim === o ? '命中' : '落空']++; w.practise(a, 'hunt', 0.4);
    }
    const lies = last?.fell ? `落在 (${last.fell.x},${last.fell.y})` : last?.broke ? '碎了' : last ? '不見了' : ''; if (!o) return `丟了 ${d.zh}×${n}，${last?.blocked ? `被${last.blocked.b?.zh ?? '東西'}擋住，` : ''}${last?.victim ? `打中了 ${w.callOf(last.victim)}，` : ''}${lies}`;
    return `丟了 ${d.zh}×${n}：命中 ${res.命中}、落空 ${res.落空}${gone() ? `。${target} ${o.robot && !o.native ? '被打壞了' : o.kind && o.hp > 0 ? '不見了' : '死了'}` : o.down && !out ? `。${target} 昏倒了` : ''}${lies ? `。最後一個${lies}` : ''}`;
  } });
}
