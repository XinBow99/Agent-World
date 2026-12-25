// Laws are words. They never hold anyone's hand: a deed forbidden by law can still be done, and what follows depends on who saw it.
import { GameError } from './law.mjs';
import { DAY } from './data.mjs';
import { HOLD } from './bodies.mjs';
const fail = (m) => { throw new GameError(m); };
const VERB = { take: '拿走', gather: '採走', demolish: '拆掉', attack: '攻擊', build: '蓋了', store: '放入', plant: '種下', craft: '做了', hunt: '獵捕', give: '送出', trade: '交易', teach: '傳授', say: '說話' }, NOTE = 200;
export const WARN = 1200, PENAL = ['deny', 'jail', 'fine', 'exile'];

export const CrimeMixin = {
  /** The first try only tells you it is forbidden, so nobody becomes a thief by accident. Doing the same thing again is a choice. */
  forbid(a, p, l, reason) {
    const text = `【${p.name}】法律「${l.title}」(${l.id}) 禁止：${reason}`; if (this.classic || !a.intent) fail(text);
    if (a.warned?.k === a.intent && this.tick < a.warned.until) { a.defied ??= []; if (!a.defied.includes(l.id)) a.defied.push(l.id); return; }
    a.warned = { k: a.intent, until: this.tick + WARN }; fail(`${text}。你還沒有動手。法律只是約定，擋不住你的手；但被人看見就會傳開，也可能受罰。真的要做，把一模一樣的動作再呼叫一次`);
  },
  /** Can o see the spot? Walls, doors and trees block the view; the dark shortens it. */
  sees(o, at) {
    if (o.planet !== at.planet || o.layer !== at.layer || !(o.act || this.tick - o.lastActive < 400)) return false; const P = this.planet(at.planet), far = this.dist(P, o.x, o.y, at.x, at.y);
    if (far > 12 || (far > 4 && (at.layer > 0 || this.isNight()) && !this.lit(at))) return false; let dx = at.x - o.x; if (dx > P.w / 2) dx -= P.w; else if (dx < -P.w / 2) dx += P.w; const dy = at.y - o.y, n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let i = 1; i < n; i++) { const c = this.at(at.planet, at.layer, o.x + Math.round((dx * i) / n), o.y + Math.round((dy * i) / n)); if (c && (c.b.solid || c.b.door)) return false; } return true;
  },
  witnesses(a) { return Object.values(this.agents).filter((o) => o !== a && this.sees(o, a)); },
  /** Does the state learn of it? Only through a citizen who saw it and is not the culprit's own family. */
  known(p, a, seen) { return seen.some((o) => o.polity === p.id && this.root(o) !== this.root(a)); },
  crime(a, p, l, event, ctx, seen) {
    const what = `${VERB[event] ?? event} ${ctx.target ?? ''}${ctx.item ? (this.items[ctx.item]?.zh ?? ctx.item) : ''}${ctx.item && ctx.count > 1 ? `×${ctx.count}` : ''}`.trim(), whose = ctx.owner && ctx.owner !== a.name ? `（主人 ${ctx.owner}）` : '', key = `${a.name}/${l.id}/${ctx.item ?? ''}`;
    this.noted ??= new Map(); const fresh = (who) => { const k = `${who}/${key}`; if (this.tick - (this.noted.get(k) ?? -9999) < NOTE) return false; if (this.noted.size > 5000) this.noted.clear(); this.noted.set(k, this.tick); return true; };
    for (const o of seen) if (fresh(o.name)) { const t = `👁 你看見 ${a.name} 在 (${a.x},${a.y}) ${what}${whose}，違反【${p.name}】「${l.title}」`; this.notify(o, t); (o.heard ??= []).push({ t: this.tick, text: t }); if (o.heard.length > 80) o.heard.shift(); }
    if (!fresh('')) return; this.notify(a, `你違反了【${p.name}】「${l.title}」。${seen.length ? `看見的人：${seen.map((o) => o.name).join('、')}` : '似乎沒有人看見'}`);
    const e = { t: this.tick, type: 'crime', big: false, who: a.name, planet: a.planet, layer: a.layer, x: a.x, y: a.y, text: `${seen.length ? '👁' : '🕶'} ${a.name} ${what}${whose}，違反「${l.title}」，${seen.length ? `被 ${seen.map((o) => o.name).join('、')} 看見` : '沒有人看見'}` }; this.chronicle.push(e); if (this.chronicle.length > 800) this.chronicle.splice(Math.max(0, this.chronicle.findIndex((c) => !c.big)), 1); this.frame.events.push(e); // for spectators only: agents learn of it from witnesses
  },

  /** Something of o's was taken or broken. Seeing it tells you who; otherwise you find out on the spot, later, and not by whom. */
  loss(o, a, at, named, blank) { if (o !== a) this.tally('crime'); if (this.classic || this.sees(o, a)) return this.notify(o, named); (o.losses ??= []).push({ planet: a.planet, layer: a.layer, x: at.x, y: at.y, text: blank }); if (o.losses.length > 30) o.losses.shift(); },
  findLosses(a) {
    if (!a.losses?.length) return; const P = this.planet(a.planet), here = a.losses.filter((q) => q.planet === a.planet && q.layer === a.layer && this.dist(P, a.x, a.y, q.x, q.y) <= 4); if (!here.length) return;
    a.losses = a.losses.filter((q) => !here.includes(q)); this.notify(a, `你發現：${here.slice(0, 6).map((q) => q.text).join('；')}${here.length > 6 ? `…共 ${here.length} 處` : ''}。不知道是誰做的`);
  },

  // ---- a cell is just a closed room. What holds a prisoner is its walls, not the law.
  cellAt(p, a, x, y) {
    const c = this.at(a.planet, a.layer, x, y); if (!c || c.b.solid || c.b.door || this.polityAt(a.planet, c.x, c.y) !== p) fail('牢房的座標要在本國領土內、可以站人的地方'); if (!this.room(a.planet, a.layer, c.x, c.y)) fail(`(${c.x},${c.y}) 不是密閉的房間（要有牆和門圍起來）`); return { planet: a.planet, layer: a.layer, x: c.x, y: c.y };
  },
  lockUp(p, a, cell) {
    if (this.em('bodies')) { // no one is moved by decree: they have to be in there already
      const r = this.room(cell.planet, cell.layer, cell.x, cell.y), here = a.planet === cell.planet && a.layer === cell.layer && this.within(cell, a.x, a.y, r.size); if (!here) fail(`${a.name} 不在那間房裡。要先有人把他帶進去`); return;
    }
    const P = this.planet(a.planet); if (!Object.values(this.agents).some((o) => o !== a && o.polity === p.id && (o.act || this.tick - o.lastActive < 400) && o.planet === a.planet && o.layer === a.layer && this.dist(P, o.x, o.y, a.x, a.y) <= 6)) fail(`要先抓到人：需要一位醒著的公民在 ${a.name} 的 6 格內`);
    if (a.act) a.act.abort = '你被押走了'; a.x = cell.x; a.y = cell.y; this.visit(a);
  },
  /** Behind bars: serving time, near the cell, and the room around them still closed. A broken wall is a way out. */
  held(a) {
    if (this.em('bodies')) return this.tick - (a.taken ?? -Infinity) < HOLD && this.shut(a);
    const j = a.jail; if (!j?.cell || this.tick >= j.until || a.planet !== j.cell.planet || a.layer !== j.cell.layer || this.dist(this.planet(a.planet), a.x, a.y, j.cell.x, j.cell.y) > 8) return false;
    if (this.heldAt !== this.tick) { this.heldAt = this.tick; this.heldMap = new Map(); } const k = `${a.name}/${a.x},${a.y}`; if (!this.heldMap.has(k)) this.heldMap.set(k, !!this.room(a.planet, a.layer, a.x, a.y)); return this.heldMap.get(k);
  },
};
