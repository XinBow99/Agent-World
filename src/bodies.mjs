// Walls, sounds, bodies and locks: what can physically happen, and nothing about what it means.
// Everything that moves is a creature under the same rules, be it a person, a machine, a sheep or a monster: beaten
// down it drops before it dies, and while it lies there it can be carried off. A wall takes work to break and breaking
// it is loud. A door can be locked with a word. Siege, arrest, rescue, ransom, herding by force: none of that is here.
import { GameError } from './law.mjs';
import { DAY } from './data.mjs';
const fail = (m) => { throw new GameError(m); }, bare = (o = {}) => Object.assign(Object.create(null), o);
export const FAINT = 600, STOUT = 25, LOCK = { stone: 1, rope: 1 };
/** Not a law of the world but of fair play: behind every agent is a person. Nobody is kept from going home for longer than HOLD, or taken again within REST of it. */
export const HOLD = DAY * 6, REST = DAY;
const AWAKE_ENOUGH = new Set(['status', 'guide', 'note', 'wait', 'recipes']);

export const BodiesMixin = {
  // ---- walls. Whoever laid it knows where it comes apart; to anyone else it is just hard work, and work adds up
  stout(b) { return !b.natural && b.id !== 'den-nest' && (b.id === 'flag' || !!b.door || (b.solid && !b.container && !b.machine && !b.station)); },
  *breach(a, c, ticks) {
    const k = this.key(a.planet, a.layer, c.i), P = a.planet, l = a.layer; this.cracks ??= new Map(); let n = 0;
    for (;;) {
      if (this.at(P, l, c.x, c.y).bid !== c.bid) return; let q = this.cracks.get(k); if (!q || q.b !== c.bid || this.tick - q.t > 400) this.cracks.set(k, (q = { b: c.bid, p: 0, t: this.tick }));
      if (n++ % 40 === 0) this.noise(a, c, 30, `拆 (${c.x},${c.y}) 的${c.b.zh}`, '敲打硬物的聲音'); q.t = this.tick; q.p += 1 / ticks; if (q.p >= 1) { this.cracks.delete(k); return; } yield;
    }
  },

  // ---- sound carries round corners: those who can see know who and what, the rest only where from
  noise(a, at, r, seen, heard) {
    if (!this.em('noise')) return; const P = this.planet(a.planet), hear = (o) => o !== a && o.planet === a.planet && o.layer === a.layer && this.dist(P, o.x, o.y, at.x, at.y) <= r;
    for (const o of Object.values(this.agents)) {
      if (!hear(o) || o.down || !(o.act || this.tick - o.lastActive <= 400)) continue; const see = this.sees(o, a), k = `${see ? a.name : ''}/${heard}`; if (o.ear?.k === k && this.tick - o.ear.t < 200) continue; o.ear = { k, t: this.tick };
      this.notify(o, see ? `👁 你看見 ${a.name} 在${seen}` : `👂 你聽見${this.whence(o, at)}傳來${heard}`);
    }
    for (const o of Object.values(this.nature.em.robots ?? {})) if (hear(o)) o.ear = { t: this.tick, x: at.x, y: at.y };
  },
  whence(o, at) { const P = this.planet(o.planet); let dx = at.x - o.x; if (dx > P.w / 2) dx -= P.w; else if (dx < -P.w / 2) dx += P.w; const dy = at.y - o.y, d = Math.max(Math.abs(dx), Math.abs(dy)); if (d < 3) return '身邊'; const s = `${dx * 2 > Math.abs(dy) ? '東' : -dx * 2 > Math.abs(dy) ? '西' : ''}${dy * 2 > Math.abs(dx) ? '南' : -dy * 2 > Math.abs(dx) ? '北' : ''}`; return `${s}邊${d > 15 ? '遠處' : '不遠處'}`; },

  // ---- creatures. People go by name; machines and beasts by kind#number
  creature(ref) { return this.agents[ref] ?? this.robotNamed(ref) ?? this.mobs.find((m) => m.hp > 0 && this.nameOf(m) === ref) ?? null; },
  nameOf(c) { return c.name ?? `${c.kind}#${c.id}`; },
  callOf(c) { return c.name ?? `${this.species[c.kind].zh}(${this.nameOf(c)})`; },
  robust(c) { return c.kind ? this.species[c.kind].hp * (c.genes?.size ?? 1) : c.max ?? 100; },
  holder(c) { const n = this.nameOf(c); return [...Object.values(this.agents), ...this.robots()].find((o) => o.hold === n) ?? null; },
  /** The blow that would kill lays a creature out instead. The next one kills. */
  faint(c, by) {
    c.down = this.tick + FAINT; c.hp = 1; c.angry = false; if (c.hold) this.letGo(c); const t = `約 ${FAINT} tick 後會醒`; if (by.inbox && (c.kind || c.robot)) this.notify(by, `${this.callOf(c)} 倒下了，沒有死，${t}`);
    if (c.kind) { const r = this.byName(c.owner ?? ''); if (r?.mount === c.id) r.mount = null; return; } if (c.act) c.act.abort = `你被 ${this.callOf(by)} 打昏了`; if (!by.kind) this.event('conflict', `${by.name} 打倒了 ${c.name}`, c, true); if (c.robot) return;
    c.far = this.tick - c.lastActive > DAY; c.mount = null; this.notify(c, `你昏倒了，${t}。這段時間別人可以翻你的東西、把你搬走，或再下重手`);
  },
  wake(c) { const h = this.holder(c); if (h) { this.letGo(h); this.notify(h, `${this.callOf(c)} 醒了，掙脫了你`); } c.down = null; c.hp = Math.max(c.hp, Math.ceil(this.robust(c) / 4)); if (!c.kind && !c.robot) { this.visit(c); this.notify(c, `你醒了，在 (${c.x},${c.y})${this.shut(c) ? '。這裡關得死死的，門上了鎖' : ''}`); } },
  /** Only what cannot resist can be lifted: out cold, or a machine without fuel. The rest of the conditions protect players, not characters. */
  liftable(o) {
    if (!o.down && !o.halt) fail(`${this.callOf(o)} 還能反抗，搬不動`); if (this.holder(o)) fail('已經有人搬著了'); if (o.kind || o.robot) return;
    if (o.far) fail(`${o.name} 沉睡超過一天了，沒辦法帶走`); const t = this.tick - (o.taken ?? -Infinity); if (t >= HOLD && t < HOLD + REST) fail(`${o.name} 才剛重獲自由，還不能再帶走`);
  },
  lift(a, o) { this.liftable(o); if (o.kind) o.moved = true; else if (!o.robot && !(this.tick - (o.taken ?? -Infinity) < HOLD)) o.taken = this.tick; a.hold = this.nameOf(o); this.bring(a); },
  letGo(a) { a.hold = null; },
  bring(a) { const o = this.creature(a.hold); if (!o || (!o.down && !o.halt)) return this.letGo(a); if (o.x === a.x && o.y === a.y && o.layer === a.layer && o.planet === a.planet) return; Object.assign(o, { planet: a.planet, layer: a.layer, x: a.x, y: a.y }); },
  tickBodies() { for (const c of [...Object.values(this.agents), ...this.robots(), ...this.mobs]) { if (c.down && c.hp > 0 && this.tick >= c.down) this.wake(c); if (c.hold) this.bring(c); } },

  // ---- locks. The key is a word: it can be told, sold, overheard or guessed
  barred(a, p, l, i) { const m = this.metaAt(p, l, i); return !!m?.lock && !(m.pub && a.polity === m.pub && this.em('commons') > 0) && a.codes?.[this.key(p, l, i)] !== m.lock && this.em('locks') > 0; },
  learnCode(a, p, l, i, code) { (a.codes ??= bare())[this.key(p, l, i)] = code; },
  /** Closed in: a sealed place whose every door is locked to this one. Tools may still open a way. */
  shut(a) { if (!this.em('locks')) return false; const r = this.room(a.planet, a.layer, a.x, a.y); return !!r && r.built > 0 && r.gates.every((i) => this.barred(a, a.planet, a.layer, i)); },
  /** Are two spots in the same closed room? */
  within(at, x, y) { const seen = new Set(), q = [[at.x, at.y]]; while (q.length && seen.size < 400) { const [cx, cy] = q.pop(), c = this.at(at.planet, at.layer, cx, cy); if (!c || seen.has(c.i) || c.b.solid || c.b.door) continue; if (c.x === x && c.y === y) return true; seen.add(c.i); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) q.push([cx + dx, cy + dy]); } return false; },
  freed(a) { if (this.tick - (a.taken ?? -Infinity) < HOLD) a.taken = this.tick - HOLD; },
  bodyLine(a) {
    if (this.classic || !this.nature.em) return ''; const L = []; if (a.down) L.push(`昏倒中，約 ${a.down - this.tick} tick 後醒來`); if (a.hold) L.push(`搬著 ${a.hold}`);
    if (!a.down && this.shut(a)) { const t = (a.taken ?? -Infinity) + HOLD - this.tick; L.push(`被關在上鎖的地方${t > 0 ? `；最多再 ${(t / DAY).toFixed(1)} 天就能用 respawn 脫身` : '，可以用 respawn 脫身'}`); } return L.length ? ` | ${L.join(' | ')}` : '';
  },
  /** Can this one act at all just now? */
  able(a, tool) { if (a.down && !AWAKE_ENOUGH.has(tool)) fail(`你昏倒了，約 ${Math.max(0, a.down - this.tick)} tick 後會醒。可以用 wait 等待`); },
};

export function bodyTools({ def, S, N, fail, body, wait }) {
  const door = function* (w, a, x, y) { if (!(w.em('locks') > 0)) fail('這個世界沒有開啟湧現機制 (EMERGENCE)'); const c = w.at(a.planet, a.layer, x, y); if (!c?.b.door) fail('那裡沒有門'); if (!(yield* w.walk(a, c.x, c.y, 1))) fail('走不到門邊'); return { c, m: w.metaAt(a.planet, a.layer, c.i) ?? fail('門不見了') }; };
  def('lock', `門鎖。鑰匙是一個字詞，說對的人才能通行，所以可以告訴別人，也可能被聽見或猜到。op=set 裝鎖或換密語（裝鎖要 ${Object.entries(LOCK).map(([k, v]) => `${k}×${v}`).join(' ')}，換密語要先知道舊的）；op=say 對鎖說出密語，說對之後就能一直通行；op=remove 拆掉鎖`, { op: S('操作', { enum: ['set', 'say', 'remove'] }), x: N('門的 x'), y: N('門的 y'), code: S('密語，1–40 字') }, ['op', 'x', 'y'], { act: function* (w, a, { op, x, y, code }) {
    const { c, m } = yield* door(w, a, x, y), shut = w.barred(a, a.planet, a.layer, c.i); code = code?.trim().slice(0, 40);
    if (op === 'say') { if (!m.lock) return '這扇門沒有上鎖'; if (!code) fail('需要 code'); yield* wait(20); if (code !== m.lock) { w.noise(a, c, 12, `撥弄 (${c.x},${c.y}) 的門鎖`, '撥弄門鎖的聲音'); fail('不對，鎖沒有動'); } w.learnCode(a, a.planet, a.layer, c.i, code); return '鎖開了，你記住了這個密語'; }
    if (shut) fail('你不知道這道鎖的密語'); if (op === 'remove') { if (!m.lock) fail('這扇門沒有上鎖'); yield* wait(10); delete m.lock; return '鎖拆掉了'; }
    if (!code) fail('需要 code'); if (!m.lock) w.need(a, LOCK); yield* wait(10); if (w.at(a.planet, a.layer, c.x, c.y).bid !== c.bid) fail('門不見了'); if (!m.lock) { w.need(a, LOCK); for (const k in LOCK) w.invAdd(a.inv, k, -LOCK[k]); } m.lock = code; w.learnCode(a, a.planet, a.layer, c.i, code); return `(${c.x},${c.y}) 的門上了鎖。不知道密語的人從哪一邊都過不去`;
  } });
  def('carry', '扛起一個不能反抗的生物：昏倒的人、動物、怪物，或沒有燃料的機器人。你走到哪就帶到哪，直到你放下或牠醒來。扛著東西走得慢很多。省略 target 就是放下', { target: S('名字；動物和怪物寫成 kind#編號，look 看得到') }, [], { act: function* (w, a, { target }) {
    if (!target) { if (!a.hold) fail('你沒有扛著誰'); const n = a.hold; w.letGo(a); yield; return `放下了 ${n}`; } if (!(w.em('bodies') > 0)) fail('這個世界還做不到'); if (a.hold) fail(`你已經扛著 ${a.hold}`); const o = body(w, a, target, 8, true); w.liftable(o); if (!(yield* w.walk(a, o.x, o.y, 1))) fail('走不到旁邊'); yield* wait(10); body(w, a, target, 2, true); w.lift(a, o); return `你扛起了 ${target}${o.down ? `，約 ${o.down - w.tick} tick 後會醒` : ''}`;
  } });
}
