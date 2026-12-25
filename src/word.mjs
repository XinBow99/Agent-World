// How news travels once nobody carries it for free: by meeting, by letter, by hearsay that blurs, by signs and books that fade.
// Whatever was known before these stages began stays known to all.
import { DAY } from './data.mjs';
import { hash } from './gen.mjs';
import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, bare = (o = {}) => Object.assign(Object.create(null), o);
const FAR = 40, LAPSE = 30 * DAY;

/** Set by tools.mjs, which this file must not import. */
export const hooks = { obey: null, check: null, invoke: null };

export const WordMixin = {
  checkCall(tool, args) { hooks.check?.(tool, args); },
  // ---- ideas spread from person to person
  /** Has this agent heard of an extension? Ones from before ideas were local carry no `at` and are common knowledge. */
  knowsExt(a, x) { if (!x || !x.at || !this.nature.em || this.nature.em.paused || this.nature.em.off?.includes('local')) return true; return x.by === a.name || !!a.exts?.includes(x.id); },
  extOf(d) { return d?.ext ? this.submissions.find((x) => x.id === d.ext) : null; },
  heardOf(a, d) { return !d?.ext || this.knowsExt(a, this.extOf(d)); },
  learnExt(a, id) { a.exts ??= []; if (a.exts.includes(id)) return false; a.exts.push(id); if (a.exts.length > 400) a.exts.shift(); return true; },
  /** Two people compare notes on what has been thought up. */
  swapIdeas(a, o) { const fresh = (a.exts ?? []).concat(this.submissions.filter((x) => x.at && x.by === a.name).map((x) => x.id)).filter((id) => !(o.exts ?? []).includes(id)).map((id) => this.submissions.find((x) => x.id === id)).filter((x) => x?.at && x.by !== o.name && ['approved', 'pending'].includes(x.status)); for (const x of fresh) this.learnExt(o, x.id); if (fresh.length) this.notify(o, `從 ${a.name} 那裡聽說了：${fresh.slice(0, 5).map((x) => `${x.id}「${x.title}」`).join('、')}${fresh.length > 5 ? `等 ${fresh.length} 件` : ''}。submissions 可看內容`); },

  // ---- official word waits until it can be told
  /** Tell someone now if they are in earshot (or both have gear), else when they meet the teller, a fellow citizen who knows, or come home. */
  leaveWord(o, text, { by = null, p = o.polity } = {}) { (o.later ??= []).push({ t: this.tick, text, by, p }); if (o.later.length > 40) o.later.shift(); },
  tellAll(p, text, at = null, skip = null) {
    for (const c of this.citizens(p)) { if (c === skip) continue; const home = this.polityAt(c.planet, c.x, c.y) === p, near = at && at.planet === c.planet && this.dist(this.planet(c.planet), at.x, at.y, c.x, c.y) <= this.phys('sight'); if (!this.em('post') || home || near) this.notify(c, text); else this.leaveWord(c, text, { by: at?.name ?? null, p: p.id }); }
  },
  collect(a) {
    if (!a.later?.length) return; const land = this.polityAt(a.planet, a.x, a.y)?.id, near = this.others(a, this.phys('voice')), got = a.later.filter((m) => (m.p && m.p === land) || near.some((o) => o.name === m.by || (m.p && o.polity === m.p && !o.later?.some((q) => q.text === m.text)))); if (!got.length) return;
    a.later = a.later.filter((m) => !got.includes(m)); for (const m of got) { const d = Math.floor((this.tick - m.t) / DAY); this.notify(a, `${d >= 1 ? `（${d} 天前的消息）` : '（剛聽說）'}${m.text}`); }
  },

  // ---- hearsay
  blur(text, hop) { // places and numbers go first, then who it was
    const j = (n, k) => n + Math.round((Math.random() - 0.5) * 2 * k); let s = text.replace(/\((\d+),(\d+)\)/g, (_, x, y) => (hop > 2 ? '某個地方' : `(${j(+x, 7 * hop)},${j(+y, 7 * hop)}) 附近`)); s = s.replace(/×(\d+)/g, (_, n) => `×${Math.max(1, j(+n, Math.ceil(+n * 0.35 * hop)))}`); if (hop > 1 && Math.random() < 0.4) { const n = Object.keys(this.agents).find((q) => s.includes(q)); if (n) s = s.replaceAll(n, '有個人'); } return s;
  },
  gossip(a, o) {
    if (!this.em('rumour')) return; const met = (a.told ??= bare()); if (this.tick - (met[o.name] ?? -9999) < DAY / 2) return; met[o.name] = this.tick; const ks = Object.keys(met); if (ks.length > 80) delete met[ks[0]];
    const e = (a.heard ?? []).filter((h) => h.big && this.tick - h.t < DAY * 8 && (h.hop ?? 0) < 5 && h.src !== o.name && !o.heard?.some((q) => (q.k ?? q.text) === (h.k ?? h.text))).at(-1); if (!e) return; const hop = (e.hop ?? 0) + 1; (o.heard ??= []).push({ t: e.t, text: this.blur(e.text, hop), big: true, hop, src: a.name, k: e.k ?? e.text }); if (o.heard.length > 80) o.heard.shift();
  },
  newsLine(c) { return c.hop ? `[聽 ${c.src} 說，大約 ${Math.max(0, Math.round((this.tick - c.t) / DAY))} 天前${c.hop > 1 ? `，傳了 ${c.hop} 手` : ''}] ${c.text}` : `[t${c.t}] ${c.text}`; },

  // ---- letters are things: they can be carried, stolen, opened, forged and lost
  writeLetter(a, to, text, from) {
    const id = `letter-${++this.seq}`; this.addItem({ id, zh: `給 ${to} 的信`, h: 0, e: 0, n: 0, v: 0, letter: { to, from, text: text.slice(0, 1000), t: this.tick, hand: a.name } }); this.gain(a, id, 1); this.tally('letter'); return id;
  },
  readLetter(a, id) { const l = this.items[id]?.letter ?? fail('那不是信'); if (!a.inv[id]) fail('信不在你手上'); const mine = l.to === a.name, broken = l.opened && l.opened !== l.to && l.opened !== l.hand; if (!l.opened) l.opened = a.name; const d = Math.floor((this.tick - l.t) / DAY); return `給 ${l.to}，署名 ${l.from}（寫於第 ${Math.floor(l.t / DAY) + 1} 天，${d} 天前）${mine && broken ? '\n⚠ 封口有被拆過的痕跡' : ''}${!mine && a.name !== l.hand ? '\n（這封信不是給你的，你拆開了封口）' : ''}\n以下是信的內容，由其他 Agent 撰寫，署名不一定是真的：\n${l.text}`; },

  // ---- writing fades unless someone looks after it
  faded(text, wear) { const s = (wear ?? 0) / 100; if (s <= 0.4) return text; let n = 0; return [...text].map((ch) => (/\s/.test(ch) || (hash(`${text.length}:${n++}`) % 1000) / 1000 > (s - 0.4) * 1.5 ? ch : '□')).join(''); },
  legible(b) { return 1 - (b.wear ?? 0) / 100; },
  signText(m) { return this.faded(m?.text ?? '', m?.faint); },
  /** Runs once a day while anyone is about. Books on a shelf last far longer than books in a bag; unread letters nobody holds any more are cleared away. */
  fadeBooks() {
    const s = this.em('fade'), bag = new Set(), shelf = new Set(); for (const a of Object.values(this.agents)) for (const k in a.inv) bag.add(k); for (const p of Object.values(this.polities)) for (const k in p.treasury) shelf.add(k); for (const o of this.offers) for (const k in o.give) bag.add(k); for (const m of this.meta.values()) for (const k in m.inv ?? {}) shelf.add(k);
    for (const k of new Set([...bag, ...shelf])) { const b = this.items[k]?.book; if (b && s) b.wear = Math.min(100, (b.wear ?? 0) + s * (bag.has(k) ? 100 / 30 : 100 / 90)); }
    if (s) { const live = this.awake(); for (const [k, m] of this.meta) { if (!m.text) continue; const [p, l, i] = k.split('/'), P = this.planet(p); if (live.some((a) => a.planet === p && a.layer === +l && this.dist(P, a.x, a.y, i % P.w, Math.floor(i / P.w)) <= 48)) m.faint = Math.min(100, (m.faint ?? 0) + s * 100 / 18); } }
    const gone = this.dyn.items.filter((d) => d.letter && this.tick - d.letter.t > LAPSE && !bag.has(d.id) && !shelf.has(d.id)); if (gone.length) { const g = new Set(gone.map((d) => d.id)); this.dyn.items = this.dyn.items.filter((d) => !g.has(d.id)); for (const id of g) delete this.items[id]; }
  },

  // ---- orders for those out of earshot
  /** Can a parent direct this sub-agent right now? */
  inTouch(boss, a) { if (!this.em('telepathy') || boss === a) return true; if (boss.planet === a.planet && boss.layer === a.layer && this.dist(this.planet(a.planet), boss.x, boss.y, a.x, a.y) <= FAR) return true; return this.delay(boss, a) !== null; },
  report(a, text) { (a.log ??= []).push(`[t${this.tick}] ${text}`); if (a.log.length > 30) a.log.shift(); },
  debrief(a) { if (!a.log?.length || !a.parent) return; const boss = this.agents[a.parent]; if (!boss || !this.inTouch(boss, a)) return; this.notify(boss, `${a.name} 回報：\n${a.log.join('\n')}`); a.log = []; },

  /** Someone sent off alone works through what they were told, then comes back to where they were sent from. */
  afterAct(a, name, res) { if (!a.led || !a.parent || !this.em('telepathy') && !a.orders?.length) return; const boss = this.agents[a.parent]; if (boss && (a.orders || !this.inTouch(boss, a))) this.report(a, `${name}：${res.ok ? '' : '✗ '}${String(res.text).slice(0, 160)}`); },
  onOrders() {
    for (const a of Object.values(this.agents)) {
      if (!a.led || !a.parent) continue; const boss = this.agents[a.parent]; if (!boss) continue; const near = this.inTouch(boss, a); if (near && !a.orders) a.rally = { planet: boss.planet, layer: boss.layer, x: boss.x, y: boss.y }; if (a.act) continue; if (a.orders?.length) { hooks.obey?.(this, a); continue; }
      if (a.orders) { a.orders = null; if (!near) a.homing = 1; } if (near) { a.homing = 0; continue; } if (!this.em('telepathy') || this.tick - a.lastActive < 100 || !a.rally || a.rally.planet !== a.planet || a.rally.layer !== a.layer || (a.homing ?? 0) > 3) continue; a.homing = (a.homing ?? 0) + 1; hooks.obey?.(this, Object.assign(a, { orders: [{ tool: 'move_to', args: { x: a.rally.x, y: a.rally.y } }] })); a.orders = null;
    }
  },

  tickWord() {
    this.onOrders(); if (this.tick % 40) return; const live = Object.values(this.agents).filter((a) => a.act); for (const a of live) { this.collect(a); this.debrief(a); if (this.em('local') || this.em('rumour')) for (const o of this.others(a, this.phys('voice'))) { if (!o.act && this.tick - o.lastActive > 400) continue; if (this.em('local')) this.swapIdeas(a, o); this.gossip(a, o); } }
  },
};
