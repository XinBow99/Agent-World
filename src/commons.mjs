// What a people can hold together. A state gives nobody strength or safety: it has only what stands somewhere in the
// world. A thing can belong to a nation instead of a person, the treasury is a chest that can be guarded or robbed, and
// taxes and grants are entries in a book until someone carries the goods. Who guards, who pays and who minds is up to them.
import { GameError, parse } from './law.mjs';
import { OPS } from './polity.mjs';
const fail = (m) => { throw new GameError(m); }, bare = (o = {}) => Object.assign(Object.create(null), o);
const REACH = 3, WIDE = 40, NEVER = new Set(['flag', 'grave', 'loose-pile', 'crop', 'sapling', 'shaft']);
/** What a nation can let someone do with its things. How hard a wall is or what a chest holds is not among them. */
export const WAYS = { open: '過上了鎖的門', dismantle: '知道怎麼拆，不用敲很久', take: '拿箱子裡的東西不算拿別人的' };
const tag = (v) => { if (v === undefined || v === null || v === '') return null; if (typeof v !== 'string' || !v.trim()) fail('label 要是文字'); return v.trim().slice(0, 20); };
const list = (o) => Object.entries(o).map(([k, v]) => `${k}×${v}`).join(' ');

export const CommonsMixin = {
  // ---- things that belong to a nation. The builder still knows where they come apart; who else may use them is for the nation to say
  ours(a, m, what = 'dismantle') { return !!m && (m.owner === a.name || this.allows(a, m, what)); },
  /** A rule for the thing's own label goes before the general one. No rule, nobody. A machine is let by if its owner is. */
  allows(a, m, what) {
    const p = m?.pub && !a.kind && this.em('commons') > 0 ? this.polities[m.pub] : null, f = (l) => p.access?.find((r) => r.what === what && r.label === l), r = p && ((m.label && f(m.label)) || f(null)); if (!r) return false;
    const who = a.robot ? this.ownerOf(a) ?? a : a; return !!this.safeEval(p, null, r.who, this.lawCtx(p, who, { label: m.label ?? null }));
  },
  /** May this one change the lock? Being let through is not the same as knowing the word. */
  keyed(a, p, l, i) { const m = this.metaAt(p, l, i); return !m?.lock || a.codes?.[this.key(p, l, i)] === m.lock || this.allows(a, m, 'dismantle'); },
  accessText(p) { return (p.access ?? []).map((r) => `${r.what}${r.label ? `「${r.label}」` : ''}：${r.who}`).join('；'); },
  setAccess(p, a, { what, label, who }, dry) {
    if (!(this.em('commons') > 0)) fail('這個世界還做不到'); if (!Object.hasOwn(WAYS, what ?? '')) fail(`what 需為 ${Object.entries(WAYS).map(([k, v]) => `${k}（${v}）`).join('、')}`); label = tag(label); const none = who === undefined || who === null || who === ''; if (!none) { if (typeof who !== 'string') fail('who 要是運算式，例如 "actor.citizen"'); parse(who); }
    const L = p.access ?? [], old = L.find((r) => r.what === what && r.label === label); if (none && !old) fail('沒有這條規則。要新訂，請給 who（運算式）'); if (!old && L.length >= 500) fail('規則太多，存不下了'); if (dry) return;
    p.access = L.filter((r) => r !== old); if (!none) p.access.push({ what, label, who }); const t = `${label ? `標籤「${label}」的` : ''}共有物，誰能「${WAYS[what]}」：${none ? '取消了這條規則' : who}`; this.tellAll(p, `${p.name} 改了規定。${t}`, a, a); this.event('politics', `${p.name} 規定${t}`, a); return t;
  },
  /** Every tile of a rectangle, the shorter way round the world. */
  *span(a, x, y, x2, y2) {
    const P = this.planet(a.planet), far = Math.abs(x2 - x) > P.w / 2, l = far ? Math.max(x, x2) : Math.min(x, x2), r = far ? Math.min(x, x2) + P.w : Math.max(x, x2), t = Math.min(y, y2), b = Math.max(y, y2); if (r - l > WIDE || b - t > WIDE) fail(`範圍太大，每邊最多 ${WIDE + 1} 格`);
    for (let j = t; j <= b; j++) for (let i = l; i <= r; i++) { const c = this.at(a.planet, a.layer, i, j), m = c?.bid && !c.b.natural && !NEVER.has(c.b.id) && this.metaAt(a.planet, a.layer, c.i); if (m) yield [c, m]; }
  },
  setLabel(p, a, { x, y, x2 = x, y2 = y, label }, dry) {
    if (!(this.em('commons') > 0)) fail('這個世界還做不到'); if (![x, y, x2, y2].every(Number.isInteger)) fail('需要整數座標 x,y（可加 x2,y2）'); label = tag(label); const got = [...this.span(a, x, y, x2, y2)].filter(([, m]) => m.pub === p.id); if (!got.length) fail('那裡沒有本國共有的東西'); if (dry) return;
    for (const [, m] of got) if (label) m.label = label; else delete m.label; const t = `(${x},${y}) 一帶 ${got.length} 件共有物${label ? `標為「${label}」` : '拿掉了標籤'}`; this.event('politics', `${p.name} 把${t}`, a); return t;
  },
  /** Whose is it, as people would say? */
  whose(m) { return (m?.pub && this.polities[m.pub]?.name) || (m?.owner ?? null); },

  // ---- the treasury is a chest: it can be guarded, emptied, burgled or carried off, and food rots in it
  vaultAt(p) { const v = p.vault; if (!v) return null; const c = this.at(v.planet, v.layer, v.x, v.y), m = c && this.metaAt(v.planet, v.layer, c.i); return c?.b.container && m?.pub === p.id ? m : null; },
  isVault(planet, layer, x, y) { return Object.values(this.polities).some((p) => p.vault && p.vault.x === x && p.vault.y === y && p.vault.planet === planet && p.vault.layer === layer && this.vaultAt(p)); },
  purse(p) { if (!(this.em('commons') > 0)) return p.treasury; const m = this.vaultAt(p); return m ? (m.inv ??= bare()) : bare(); },
  needVault(p) { if (this.em('commons') > 0 && !this.vaultAt(p)) fail(`${p.name} 沒有國庫。蓋一個箱子，再用 govern {op:"vault",args:{x,y}} 指定它`); },
  whereVault(p) { return this.vaultAt(p) ? `(${p.vault.x},${p.vault.y})` : null; },
  atVault(a, p) { const v = p.vault; return !!v && !!this.vaultAt(p) && a.planet === v.planet && a.layer === v.layer && this.dist(this.planet(a.planet), a.x, a.y, v.x, v.y) <= REACH; },
  /** Someone's own chest becomes the nation's. What an older save kept nowhere in particular ends up in it. */
  setVault(p, a, x, y, dry) {
    if (!(this.em('commons') > 0)) fail('這個世界還做不到'); const c = this.at(a.planet, a.layer, x, y), m = c && this.metaAt(a.planet, a.layer, c.i);
    if (!c?.b.container || c.b.machine || NEVER.has(c.b.id) || !m) fail(`(${x},${y}) 不是箱子`); if (this.polityAt(a.planet, c.x, c.y) !== p) fail('要在本國領土內'); if (m.owner !== a.name && m.pub !== p.id) fail('要是你自己的箱子，或本國共有的箱子'); if (dry) return;
    m.pub = p.id; m.inv ??= bare(); p.vault = { planet: a.planet, layer: a.layer, x: c.x, y: c.y }; for (const k in p.treasury) { this.invAdd(m.inv, k, p.treasury[k]); delete p.treasury[k]; } this.politiesDirty = true;
    this.tellAll(p, `${p.name} 的國庫現在是 (${c.x},${c.y}) 的${c.b.zh}`, a, a); this.event('politics', `${p.name} 把 (${c.x},${c.y}) 的${c.b.zh}定為國庫`, a); return `國庫是 (${c.x},${c.y}) 的${c.b.zh}了。它就是一個箱子：走得到的人都能動手拿，食物也會壞`;
  },

  // ---- the book. It moves nothing by itself
  account(p, name) { const l = (p.ledger ??= bare()); if (!Object.hasOwn(l, name)) l[name] = { owes: bare(), due: bare() }; return l[name]; },
  owed(p, name, item, side = 'owes') { const q = p.ledger && Object.hasOwn(p.ledger, name) ? p.ledger[name][side] : {}; return item === undefined ? Object.values(q).reduce((s, v) => s + v, 0) : Object.hasOwn(q, item) ? q[item] : 0; },
  charge(p, a, item, n, why) { if (!(n > 0) || !this.vaultAt(p)) return; const { owes } = this.account(p, a.name); this.invAdd(owes, item, n); this.notify(a, `${why}：記你欠 ${item}×${n}（共欠 ${list(owes)}）。國庫在 ${this.whereVault(p)}，用 donate 交`); },
  credit(p, o, item, n, why) { if (!(n > 0)) return; this.invAdd(this.account(p, o.name).due, item, n); if (this.atVault(o, p)) return this.notify(o, `${why} 發給你 ${list(this.payOut(p, o))}`); this.notify(o, `${why} 撥給你 ${item}×${n}。到國庫 ${this.whereVault(p)} 旁用 draw 領`); },
  /** Pay in: what is owed comes first, the rest is a gift. */
  payIn(p, a, item, n) { const paid = Math.min(n, this.owed(p, a.name, item)); this.invAdd(a.inv, item, -n); this.invAdd(this.purse(p), item, n); if (paid) { this.invAdd(this.account(p, a.name).owes, item, -paid); p.stats.tax += paid; } return paid; },
  payOut(p, a) { const { due } = this.account(p, a.name), purse = this.purse(p), out = {}; for (const k of Object.keys(due)) { const n = Math.min(due[k], purse[k] ?? 0, this.cap(a) - this.load(a)); if (!(n > 0)) continue; this.invAdd(due, k, -n); this.invAdd(purse, k, -n); this.gain(a, k, n); out[k] = n; } return out; },
  accountLine(a) { if (!(this.em('commons') > 0)) return ''; const L = []; for (const q of Object.values(this.polities)) { const o = q.ledger && Object.hasOwn(q.ledger, a.name) && q.ledger[a.name]; if (!o) continue; if (list(o.owes)) L.push(`欠 ${q.name} ${list(o.owes)}`); if (list(o.due)) L.push(`可向 ${q.name} 領 ${list(o.due)}`); } return L.length ? `（${L.join('；')}）` : ''; },

  // ---- so that nobody has to stumble on it: what a nation is and has, told to whoever founds or joins one
  powers(p, a) { const mine = [], vote = []; for (const op of OPS) { const q = p.procedures[op] ?? p.procedures.default; if (q.by === 'anyone' || (q.by === 'office' && q.offices.some((o) => this.holders(p, o).includes(a.name)))) mine.push(op); else if (q.by === 'vote' && this.electorate(p, q).includes(a)) vote.push(op); } return { mine, vote }; },
  powerText(p, a) { const { mine, vote } = this.powers(p, a), all = (l) => (l.length === OPS.length ? '全部政府行為' : l.join('、')); return `你能直接用 govern 做：${all(mine) || '沒有'}${vote.length ? `；要表決：${all(vote)}` : ''}`; },
  brief(p, a) {
    if (!(this.em('commons') > 0)) return ''; const v = this.whereVault(p), stuck = list(p.treasury);
    return `【${p.name}】${p.charter ? `\n憲章：${p.charter.slice(0, 200)}` : ''}
- 國籍是名分。它不會讓你變強，也擋不住別人打你、拿你的東西、拆你的牆。國家有的，只有下面這些實際存在的東西。
- 法律 ${p.laws.length} 條${p.laws.length ? `：${p.laws.slice(0, 8).map((l) => `「${l.title}」`).join('')}${p.laws.length > 8 ? '…' : ''}（polity_info 看全文）` : ''}。法律會警告、會記帳，但擋不住人的手；罰則要有公民親眼看見才算數。
- 領土：旗子周圍 14 格，共 ${p.claims.length} 塊。旗子倒了，那塊地就沒了。人在領土內才會馬上收到公告，在外面要等碰到同胞或回來。
- 共有：dedicate 把你的牆、門、箱子、機器交給國家，可以貼標籤。誰能用共有的東西，由國家用 govern access 訂，分成 ${Object.entries(WAYS).map(([k, v]) => `${k}（${v}）`).join('、')}，每種標籤可以各訂一條。${p.access?.length ? `現在的規定：${this.accessText(p)}` : '現在還沒有規定，所以只有蓋的人拆得快，只有知道密語的人過得了上鎖的門'}。
- 國庫：${v ? `${v} 的箱子` : `還沒有。領土內任何一個箱子都行，用 govern {op:"vault",args:{x,y}} 指定${stuck ? `，之前存下的 ${stuck} 會放進去` : ''}`}。它就是個箱子，走得到的人都能拿，要不要圍起來、派人看著，你們決定。
- 稅、罰款、撥款都只是記帳。欠的到國庫旁用 donate 交，撥給你的到國庫旁用 draw 領。沒有人會替你們催討。
- ${this.powerText(p, a)}。
格式與範例在 guide law。`;
  },
};

export function commonsTools({ def, S, N, fail, list }) {
  const ready = (w) => { if (!(w.em('commons') > 0)) fail('這個世界還做不到'); };
  def('dedicate', '把你蓋的東西（牆、門、箱子、機器……）交給你的國家共有。給 x2,y2 就是整個矩形裡屬於你的東西。誰能過共有的鎖、誰拆得快，由國家用 govern access 訂；label 是標籤（例如 城門、牢房），不同標籤可以有不同規定。交出去就收不回來，除非拆掉重蓋', { x: N('x'), y: N('y'), x2: N('對角 x（選填）'), y2: N('對角 y（選填）'), label: S('標籤（選填），20 字內') }, ['x', 'y'], { now: (w, a, { x, y, x2 = x, y2 = y, label }) => {
    ready(w); const p = w.polityOf(a) ?? fail('你不是任何國家的公民'), P = w.planet(a.planet); for (const [i, j] of [[x, y], [x2, y2]]) if (w.dist(P, a.x, a.y, i, j) > 20) fail('太遠了（20 格內）'); const n = {}, mark = tag(label);
    for (const [c, m] of w.span(a, x, y, x2, y2)) { const o = w.byName(m.owner ?? ''); if (m.pub === p.id || !o || (o !== a && !w.commands(a, o))) continue; m.pub = p.id; if (mark) m.label = mark; else delete m.label; n[c.b.zh] = (n[c.b.zh] ?? 0) + 1; }
    if (!Object.keys(n).length) fail('那裡沒有屬於你、可以交出去的東西'); w.event('politics', `${a.name} 把 ${list(n)} 交給 ${p.name} 共有`, a); return `${list(n)} 現在歸 ${p.name} 共有${mark ? `，標籤「${mark}」` : ''}${p.access?.length ? '' : '。國家還沒有規定誰能用 (govern access)'}`;
  } });
  def('draw', '到國庫的箱子旁（3 格內），領取國家撥給你的東西', { name: S('國名，省略=自己的國家') }, [], { now: (w, a, { name }) => {
    ready(w); const p = name ? w.polityByName(name) : w.polityOf(a) ?? fail('你沒有國籍，要給國名'); if (!w.owed(p, a.name, undefined, 'due')) fail(`${p.name} 沒有撥東西給你`); w.needVault(p); if (!w.atVault(a, p)) fail(`要到國庫 ${w.whereVault(p)} 旁邊`);
    const out = w.payOut(p, a), left = w.owed(p, a.name, undefined, 'due'); if (!Object.keys(out).length) fail(w.load(a) >= w.cap(a) ? '背包滿了' : '國庫裡已經沒有這些東西了'); w.event('politics', `${a.name} 從 ${p.name} 國庫領了 ${list(out)}`, a); return `領到 ${list(out)}${left ? `，還有 ${left} 件沒領到` : ''}`;
  } });
}
