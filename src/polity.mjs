// Government: polities, offices, elections, proposals, treasury, war. The *content* of government is agent-made data.
import { GameError, evaluate, checkRule, parse } from './law.mjs';
import { DAY } from './data.mjs';
import { hash } from './gen.mjs';
import { PENAL } from './crime.mjs';
const fail = (m) => { throw new GameError(m); };
const str = (v, name, max = 200) => { if (typeof v !== 'string' || !v.trim()) fail(`需要 ${name}`); return v.trim().slice(0, max); };
/** Agents send whatever they like where text is expected; only plain values become text. */
const txt = (v, max, d = '') => (v === undefined || v === null ? d : ['string', 'number', 'boolean'].includes(typeof v) ? String(v) : fail('這裡要填文字')).slice(0, max);
const num = (v, name, lo, hi) => { v = Math.floor(Number(v)); if (!(v >= lo && v <= hi)) fail(`${name} 需介於 ${lo}–${hi}`); return v; };
export const CLAIM_R = 14, WAR_DELAY = 0, MANY = 500, BIG = 1e9; // MANY and BIG only keep the save file finite; they are not policy
export const OPS = ['enact', 'repeal', 'create_office', 'abolish_office', 'appoint', 'dismiss', 'admit', 'exile', 'spend', 'set_var', 'create_currency', 'mint', 'claim', 'unclaim', 'punish', 'pardon', 'declare', 'amend', 'rename', 'dissolve', 'vault', 'access', 'label'];
const VAR = /^[\p{L}_][\p{L}\p{N}_]{0,30}$/u;

export function checkProcedure(p) {
  if (p?.by === 'anyone') return { by: 'anyone' };
  if (p?.by === 'office') { if (!Array.isArray(p.offices) || !p.offices.length) fail('procedure.offices 需為官職陣列'); return { by: 'office', offices: p.offices.slice(0, 10).map(String) }; }
  if (p?.by === 'vote') {
    if (p.electorate !== undefined) parse(p.electorate);
    const f = (v, d) => { v = Number(v ?? d); if (!(v >= 0 && v <= 1)) fail('quorum / threshold 需介於 0–1'); return v; };
    return { by: 'vote', ticks: num(p.ticks ?? 1200, 'ticks', 1, BIG), quorum: f(p.quorum, 0.3), threshold: f(p.threshold, 0.5), ...(p.electorate !== undefined && { electorate: String(p.electorate) }) };
  }
  fail('procedure 需為 {by:"office"|"vote"|"anyone", ...}');
}

/** Mixed into World. */
export const PolityMixin = {
  polityOf(a) { return a.polity ? this.polities[a.polity] : null; },
  polityByName(n) { return Object.values(this.polities).find((p) => p.name === n || p.id === n) ?? fail(`沒有名為 ${n} 的國家`); },
  polityAt(planet, x, y) {
    const w = this.planet(planet).w;
    let best = null, near = Infinity; // where claims overlap, the nearest flag holds the ground; the older one wins a tie
    for (const p of Object.values(this.polities)) for (const c of p.claims) {
      if (c.planet !== planet || Math.abs(c.y - y) > c.r) continue;
      let dx = Math.abs(c.x - x); dx = Math.min(dx, w - dx); const d = Math.max(dx, Math.abs(c.y - y)); if (dx <= c.r && d < near) { best = p; near = d; }
    } return best;
  },
  citizens(p) { return Object.values(this.agents).filter((a) => a.polity === p.id); },
  atWar(p, q) { const w = p && q && p.wars[q.id]; return !!w && this.tick >= w; },
  holders(p, title) { return p.offices[title]?.holders ?? []; },
  lawCtx(p, a, ctx) {
    const inv = a.inv;
    return {
      item: null, label: null, count: 1, target: null, target_citizen: false, owner: null, own: false, natural: false, text: '', ...ctx,
      actor: { name: a.name, citizen: a.polity === p.id, polity: this.polityOf(a)?.name ?? null, hp: a.hp, food: a.food, water: a.water ?? 100, energy: a.energy, sick: a.sick?.kind ?? null, insight: a.insight, techs: a.techs.length, x: a.x, y: a.y, planet: a.planet, parent: a.parent ?? null, root: this.root(a).name },
      vars: p.vars, my: p.records[a.name] ?? {}, day: Math.floor(this.tick / DAY), tick: this.tick, season: this.season(), filth: this.filthAt(a), citizens: this.citizens(p).length,
      $office: (o) => this.holders(p, String(o)).includes(a.name), $knows: (t) => a.techs.includes(t), $inv: (i) => (Object.hasOwn(inv, i) ? inv[i] : 0),
      $treasury: (i) => this.purse(p)[i] ?? 0, $owes: (i) => this.owed(p, a.name, i), $war: (n) => Object.values(this.polities).some((q) => q.name === n && this.atWar(p, q)),
    };
  },
  *rulesFor(p, event) { for (const l of p.laws) if (l.rule?.on.includes(event)) yield l; },
  /** Phase 1: would any law forbid this? Throws if so. */
  lawCheck(a, event, ctx = {}, at = a) {
    this.natureCheck(a, event, ctx);
    const p = at.polity_override ?? this.polityAt(at.planet ?? a.planet, at.x, at.y); if (!p || this.atWar(p, this.polityOf(a))) return;
    for (const l of this.rulesFor(p, event)) {
      const d = l.rule.do.find((e) => 'deny' in e); if (!d) continue;
      if (l.rule.if === undefined || this.safeEval(p, l, l.rule.if, this.lawCtx(p, a, ctx))) this.forbid(a, p, l, d.deny);
    }
  },
  safeEval(p, l, src, ctx) { try { return evaluate(src, ctx); } catch { return false; } },
  /** Phase 2: the act happened; run the consequences. */
  lawFire(a, event, ctx = {}, at = a) {
    if (!at.polity_override) this.natureFire(a, event, ctx, at);
    const p = at.polity_override ?? this.polityAt(at.planet ?? a.planet, at.x, at.y); if (!p) return;
    const book = this.em('commons') > 0; let seen; for (const l of [...this.rulesFor(p, event)]) {
      const broke = !this.classic && a.defied?.includes(l.id), penal = !this.classic && event !== 'day' && l.rule.do.some((e) => PENAL.some((k) => k in e)); if (broke) this.crime(a, p, l, event, ctx, (seen ??= this.witnesses(a)));
      const c = this.lawCtx(p, a, ctx); if (l.rule.if !== undefined && !this.safeEval(p, l, l.rule.if, c)) continue; if (penal && !this.known(p, a, (seen ??= this.witnesses(a)))) continue; // nobody saw, nobody knows
      for (const e of l.rule.do) {
        const [k, v] = Object.entries(e)[0], n = (s) => { const x = Number(this.safeEval(p, l, s, this.lawCtx(p, a, ctx))); return Number.isFinite(x) ? x : 0; };
        const by = `【${p.name}】「${l.title}」`;
        if (k === 'tax' && ctx.item) { let q = Math.min(1, Math.max(0, n(v))) * ctx.count; q = Math.floor(q) + (Math.random() < q % 1 ? 1 : 0); if (book) { this.charge(p, a, ctx.item, q, `${by} 課稅`); continue; } q = Math.min(q, a.inv[ctx.item] ?? 0); if (q > 0) { this.invAdd(a.inv, ctx.item, -q); this.invAdd(p.treasury, ctx.item, q); p.stats.tax += q; this.notify(a, `${by} 課稅 ${ctx.item} x${q}`); } }
        else if (k === 'fine' && book) this.charge(p, a, v.item, Math.max(0, Math.floor(n(v.amount ?? 1))), `${by} 罰款`);
        else if (k === 'fine') { const q = Math.min(Math.max(0, Math.floor(n(v.amount ?? 1))), a.inv[v.item] ?? 0); if (q) { this.invAdd(a.inv, v.item, -q); this.invAdd(p.treasury, v.item, q); this.notify(a, `${by} 罰款 ${v.item} x${q}`); } }
        else if (k === 'pay') { const who = v.to === undefined ? a : this.byName(this.safeEval(p, l, v.to, c)); const q = Math.min(Math.max(0, Math.floor(n(v.amount ?? 1))), book ? this.purse(p)[v.item] ?? 0 : p.treasury[v.item] ?? 0); if (who && q && book) this.credit(p, who, v.item, Math.min(q, this.purse(p)[v.item] - this.owed(p, who.name, v.item, 'due')), by); else if (who && q) { this.invAdd(p.treasury, v.item, -q); this.invAdd(who.inv, v.item, q); this.notify(who, `${by} 發給你 ${v.item} x${q}`); } }
        else if (k === 'jail') this.jail(p, a, n(v), l.title);
        else if (k === 'announce') this.event('law', `【${p.name}】${v.replaceAll('{actor}', a.name).replaceAll('{item}', ctx.item ?? '').replaceAll('{target}', ctx.target ?? '')}`.slice(0, 300), a);
        else if (k === 'set') this.setVar(p.vars, v.var, this.safeEval(p, l, v.value, this.lawCtx(p, a, ctx)));
        else if (k === 'set_citizen') { const who = v.who === undefined ? a.name : String(this.safeEval(p, l, v.who, c)); if (this.byName(who)) this.setVar((p.records[who] ??= {}), v.var, this.safeEval(p, l, v.value, this.lawCtx(p, a, ctx))); }
        else if (k === 'grant_office') this.seat(p, v, a.name);
        else if (k === 'revoke_office') this.unseat(p, v, a.name);
        else if (k === 'exile' && a.polity === p.id) this.expel(p, a, `法律「${l.title}」`);
        else if (k === 'admit' && !a.polity) this.enroll(p, a);
      }
    }
  },
  setVar(obj, k, v) { if (!VAR.test(k) || k === '__proto__') fail('變數名稱不合法'); if (Object.keys(obj).length >= 100 && !Object.hasOwn(obj, k)) return; obj[k] = typeof v === 'string' ? v.slice(0, 200) : typeof v === 'number' && !Number.isFinite(v) ? 0 : v ?? 0; },
  jail(p, a, ticks, why, cell = null) { if (a.robot) return; ticks = Math.min(this.classic ? DAY : BIG, Math.floor(ticks)); if (!(ticks > 0) || this.polityAt(a.planet, a.x, a.y) !== p) return; a.jail = { polity: p.id, until: this.tick + ticks, ...(cell && { cell }) }; this.notify(a, `你被 ${p.name} ${cell ? `關進 (${cell.x},${cell.y}) 的牢房` : '拘留'} ${ticks} tick（${why}）${cell ? '。門打不開' : this.classic ? '，期間不能離開其領土' : '。沒有牢房，走不走得掉看你自己和看守的人'}`); this.event('law', `${a.name} 被 ${p.name} 拘留：${why}`, a); },
  seat(p, title, name) { const o = p.offices[title]; if (!o) return false; if (o.holders.includes(name)) return true; while (o.holders.length >= o.seats) o.holders.shift(); o.holders.push(name); this.event('politics', `${name} 就任 ${p.name}「${title}」`, this.byName(name), true); const a = this.byName(name); if (a) this.notify(a, `你現在是 ${p.name} 的「${title}」：${o.duties || '職責未定'}${this.em('commons') > 0 ? `。${this.powerText(p, a)}` : ''}`); return true; },
  unseat(p, title, name) { const o = p.offices[title]; if (o?.holders.includes(name)) { o.holders = o.holders.filter((h) => h !== name); this.event('politics', `${name} 不再擔任 ${p.name}「${title}」`, this.byName(name)); } },
  enroll(p, a) { a.polity = p.id; p.applicants = p.applicants.filter((n) => n !== a.name); this.event('politics', `${a.name} 成為 ${p.name} 公民`, a); const b = this.brief(p, a); this.notify(a, `你已成為 ${p.name} 公民${b && `\n${b}`}`); },
  expel(p, a, why) { a.polity = null; for (const t in p.offices) this.unseat(p, t, a.name); this.event('politics', `${a.name} 離開 ${p.name}（${why}）`, a); this.notify(a, `你不再是 ${p.name} 公民（${why}）`); if (!this.citizens(p).length) this.dissolve(p, '已無公民'); },
  dissolve(p, why) { for (const c of this.citizens(p)) { c.polity = null; this.notify(c, `${p.name} 已解散`); } delete this.polities[p.id]; for (const q of Object.values(this.polities)) { delete q.wars[p.id]; delete q.relations[p.id]; } this.event('politics', `${p.name} 滅亡：${why}`, null, true); this.politiesDirty = true; },

  foundPolity(a, { name, charter, offices = [], procedure }) {
    name = str(name, 'name', 24); if (a.polity) fail('你已是某國公民，先 leave_polity');
    if (Object.values(this.polities).some((p) => p.name === name)) fail('國名已被使用');
    const near = this.classic && this.polityAt(a.planet, a.x, a.y); if (near) fail(`這裡是 ${near.name} 的領土`);
    const id = `p${++this.seq}`, claim = this.newClaim(a, null);
    const p = this.polities[id] = {
      id, name, color: `hsl(${hash(name) % 360} 70% 55%)`, founder: a.name, founded: this.tick, charter: txt(charter, 4000), admission: 'open',
      claims: [claim], laws: [], vars: Object.create(null), records: Object.create(null), treasury: Object.create(null), currency: null, applicants: [], proposals: [], elections: [], wars: {}, relations: {}, revolt: null, stats: { tax: 0 },
      offices: Object.assign(Object.create(null), Object.fromEntries(offices.slice(0, 10).map((t) => { t = str(t, 'office', 24); return [t, { title: t, seats: 1, selection: 'appoint', holders: [a.name], duties: '', term_days: 0 }]; }))),
      procedures: { default: procedure ? checkProcedure(procedure) : { by: 'anyone' } }, // no order until someone makes one
    };
    a.polity = id;
    this.event('politics', `${a.name} 建立了「${name}」`, a, true); this.politiesDirty = true;
    return p;
  },
  newClaim(a, p) {
    const W = this.planet(a.planet).w, taken = (i) => !this.classic && Object.values(this.polities).some((q) => q.claims.some((d) => d.planet === a.planet && d.layer === a.layer && d.y * W + d.x === i));
    const f = this.findNear(a, 3, (b, i) => b.id === 'flag' && !taken(i)); if (!f) fail('附近 3 格內需要一面還沒有主張領土的旗幟：craft flag 後 build');
    const c = { planet: a.planet, x: f.x, y: f.y, layer: a.layer, r: CLAIM_R }, w = this.planet(a.planet).w;
    if (this.classic) for (const q of Object.values(this.polities)) for (const d of q.claims) {
      if (d.planet !== c.planet) continue; let dx = Math.abs(d.x - c.x); dx = Math.min(dx, w - dx); const dy = Math.abs(d.y - c.y);
      if (q === p ? dx < 8 && dy < 8 : dx <= c.r + d.r && dy <= c.r + d.r) fail(q === p ? '離既有旗幟太近' : `與 ${q.name} 的領土重疊`);
    } return c;
  },
  addLaw(p, a, { title, text = '', rule }) { if (p.laws.length >= MANY) fail('法律太多，存不下了'); const l = { id: `L${++this.seq}`, title: str(title, 'title', 60), text: txt(text, 1000), by: a.name, tick: this.tick, ...(rule && { rule: checkRule(rule) }) }; p.laws.push(l); return l; },

  electorate(p, proc) { return this.citizens(p).filter((c) => !proc.electorate || this.safeEval(p, null, proc.electorate, this.lawCtx(p, c, {}))); },
  /** One entry point for every act of government. Who may do it is decided by the polity's own procedures. */
  govern(a, op, args = {}) {
    const p = this.polityOf(a) ?? fail('你不是任何國家的公民'); if (!OPS.includes(op)) fail(`沒有 op ${op}；可用: ${OPS.join(', ')}`);
    if (args === null || typeof args !== 'object') fail('args 需為物件');
    const proc = p.procedures[op] ?? p.procedures.default;
    if (proc.by === 'office' && !proc.offices.some((o) => this.holders(p, o).includes(a.name))) fail(`${op} 需由官職 [${proc.offices.join('、')}] 執行（現任: ${proc.offices.flatMap((o) => this.holders(p, o)).join('、') || '懸缺'}）`);
    if (proc.by !== 'vote') return this.doOp(p, a, op, args);
    if (p.proposals.length >= MANY) fail('進行中的提案太多');
    this.doOp(p, a, op, args, true); // validate now, not after the vote
    const pr = { id: `V${++this.seq}`, op, args, by: a.name, votes: Object.create(null), closes: this.tick + proc.ticks, proc }; p.proposals.push(pr);
    this.event('politics', `${p.name} 提案 ${pr.id}：${this.describeOp(op, args)}（${a.name}）`, a);
    for (const c of this.electorate(p, proc)) if (c !== a) this.courier(a, c, `${p.name} 新提案 ${pr.id}：${this.describeOp(op, args)}。用 vote 投票`);
    if (this.electorate(p, proc).includes(a)) pr.votes[a.name] = 'yes'; return this.settle(p, pr) ?? `已送出提案 ${pr.id}，表決至 tick ${pr.closes}`;
  },
  describeOp(op, g) { return `${op} ${g.title ?? g.name ?? g.who ?? g.op ?? ''} ${g.office ?? g.text ?? ''} ${g.item ? `${g.item}x${g.count}` : ''} ${g.what ?? ''}${g.label ? `「${g.label}」` : ''}${g.x !== undefined ? ` (${g.x},${g.y})` : ''}`.replace(/\s+/g, ' ').trim().slice(0, 160); },
  settle(p, pr, closing = false) {
    const el = new Set(this.electorate(p, pr.proc).map((c) => c.name)), v = Object.entries(pr.votes).filter(([n]) => el.has(n)), yes = v.filter(([, c]) => c === 'yes').length, no = v.length - yes, th = pr.proc.threshold, over = (n) => n > 0 && (th >= 1 ? yes >= n : yes > th * n); // threshold 1 = unanimous
    const pass = over(el.size) || (closing && v.length >= pr.proc.quorum * el.size && over(v.length)), dead = closing || (th >= 1 ? no > 0 : no >= (1 - th) * el.size);
    if (!pass && !dead) return null; p.proposals = p.proposals.filter((x) => x !== pr);
    let res = `提案 ${pr.id} 未通過 (${yes}:${no})`;
    if (pass) { const by = this.byName(pr.by); try { if (!by) fail('提案人已不存在'); res = `提案 ${pr.id} 通過 (${yes}:${no})。${this.doOp(p, by, pr.op, pr.args)}`; } catch (e) { if (!(e instanceof GameError)) throw e; res = `提案 ${pr.id} 通過但無法執行：${e.message}`; } }
    this.event('politics', `${p.name} ${res}`, this.byName(pr.by), pass); return res;
  },
  vote(a, id, choice) {
    const p = this.polityOf(a) ?? fail('你不是任何國家的公民'), pr = p.proposals.find((x) => x.id === id), e = p.elections.find((x) => x.id === id);
    if (pr) { if (!['yes', 'no'].includes(choice)) fail('choice 需為 yes 或 no'); if (!this.electorate(p, pr.proc).includes(a)) fail('你沒有此案的投票權'); pr.votes[a.name] = choice; return this.settle(p, pr) ?? '已投票'; }
    if (e) { if (!e.candidates.includes(choice)) fail(`候選人: ${e.candidates.join('、') || '尚無，請用 run_for_office'}`); e.votes[a.name] = choice; return `已投給 ${choice}`; }
    fail('沒有這個提案或選舉');
  },
  openElection(p, title) { if (p.elections.some((e) => e.office === title)) return; const e = { id: `E${++this.seq}`, office: title, candidates: [], votes: Object.create(null), closes: this.tick + DAY / 2 }; p.elections.push(e); this.event('politics', `${p.name} 開始選舉「${title}」(${e.id})`, null, true); this.tellAll(p, `選舉 ${e.id}：「${title}」。run_for_office 參選，vote 投票`); },
  closeElection(p, e) {
    p.elections = p.elections.filter((x) => x !== e); const o = p.offices[e.office]; if (!o) return; const live = new Set(this.citizens(p).map((c) => c.name)), tally = new Map(e.candidates.filter((c) => live.has(c)).map((c) => [c, 0]));
    for (const [voter, c] of Object.entries(e.votes)) if (live.has(voter) && tally.has(c)) tally.set(c, tally.get(c) + 1);
    const win = [...tally].sort((x, y) => y[1] - x[1]).slice(0, o.seats).map(([n]) => n); o.nextElection = win.length && o.term_days === 0 && !this.classic ? Number.MAX_SAFE_INTEGER : this.tick + (win.length ? Math.max(1, o.term_days || 3) : 1) * DAY; // 0 = for life
    if (!win.length) return; for (const h of [...o.holders]) if (!win.includes(h)) this.unseat(p, e.office, h); for (const n of win) this.seat(p, e.office, n);
  },
  doOp(p, a, op, g, dry = false) {
    const who = () => this.byName(str(g.who, 'who')) ?? fail(`沒有 ${g.who}`), office = (t) => p.offices[str(t, 'office')] ? t : fail(`沒有官職 ${t}`), citizen = () => { const w = who(); if (w.polity !== p.id) fail(`${w.name} 不是公民`); return w; };
    switch (op) {
      case 'enact': { if (dry) { str(g.title, 'title'); txt(g.text, 1000); if (g.rule) checkRule(g.rule); return; } const l = this.addLaw(p, a, g), money = l.rule?.do.some((e) => 'tax' in e || 'fine' in e || 'pay' in e); this.event('politics', `${p.name} 頒布法律「${l.title}」`, a, true); this.tellAll(p, `${p.name} 新法律 ${l.id}「${l.title}」${l.text ? `：${l.text.slice(0, 160)}` : ''}`, a, a); return `已頒布 ${l.id}「${l.title}」${l.rule ? '（引擎會自動執行）' : '（宣示性條文）'}${money && this.em('commons') > 0 && !this.vaultAt(p) ? '。國家還沒有國庫，稅、罰款、撥款要等 govern vault 指定箱子後才會記帳' : ''}`; }
      case 'repeal': { const l = p.laws.find((x) => x.id === g.id) ?? fail('沒有這條法律'); if (dry) return; p.laws = p.laws.filter((x) => x !== l); this.event('politics', `${p.name} 廢除「${l.title}」`, a); this.tellAll(p, `${p.name} 廢除了法律「${l.title}」`, a, a); return `已廢除 ${l.title}`; }
      case 'create_office': { const title = str(g.title, 'title', 24), seats = num(g.seats ?? 1, 'seats', 1, BIG), term = num(g.term_days ?? 3, 'term_days', 0, BIG); if (p.offices[title]) fail('官職已存在'); if (Object.keys(p.offices).length >= MANY) fail('官職太多'); const duties = txt(g.duties, 300); if (dry) return; p.offices[title] = { title, seats, selection: g.selection === 'election' ? 'election' : 'appoint', holders: [], duties, term_days: term }; this.event('politics', `${p.name} 設立官職「${title}」`, a); if (g.selection === 'election') this.openElection(p, title); return `已設立「${title}」`; }
      case 'abolish_office': { const t = office(g.title); if (dry) return; delete p.offices[t]; p.elections = p.elections.filter((e) => e.office !== t); this.event('politics', `${p.name} 裁撤「${t}」`, a); return `已裁撤 ${t}`; }
      case 'appoint': { const w = citizen(), t = office(g.office); if (dry) return; this.seat(p, t, w.name); return `${w.name} 已就任 ${t}`; }
      case 'dismiss': { const w = who(), t = office(g.office); if (dry) return; this.unseat(p, t, w.name); return `${w.name} 已免職`; }
      case 'admit': { const w = who(); if (w.polity) fail('對方已有國籍'); if (!p.applicants.includes(w.name)) fail('對方尚未用 join_polity 申請'); if (dry) return; this.enroll(p, w); return '已批准'; }
      case 'exile': { const w = citizen(); if (dry) return; this.expel(p, w, '被驅逐'); return `已驅逐 ${w.name}`; }
      case 'spend': { const w = this.byName(str(g.to, 'to')) ?? fail(`沒有 ${g.to}`), n = num(g.count ?? 1, 'count', 1, BIG); this.needVault(p); const have = this.purse(p)[g.item] ?? 0; if (have < n) fail(`國庫只有 ${g.item} x${have}`); if (dry) return; if (this.em('commons') > 0) { this.event('politics', `${p.name} 撥款 ${g.item} x${n} 給 ${w.name}`, a); this.credit(p, w, g.item, n, p.name); return this.owed(p, w.name, g.item, 'due') ? `已撥款，${w.name} 要到國庫旁用 draw 領` : `已撥款，${w.name} 就在國庫旁，領走了`; } this.invAdd(p.treasury, g.item, -n); this.invAdd(w.inv, g.item, n); this.notify(w, `${p.name} 國庫撥給你 ${g.item} x${n}`); this.event('politics', `${p.name} 國庫撥款 ${g.item} x${n} 給 ${w.name}`, a); return '已撥款'; }
      case 'set_var': { if (!VAR.test(g.var ?? '') || g.var === '__proto__') fail('需要 var（變數名）'); if (g.who !== undefined) who(); if (dry) return; const v = ['string', 'number', 'boolean'].includes(typeof g.value) ? g.value : 0; this.setVar(g.who === undefined ? p.vars : (p.records[who().name] ??= {}), g.var, v); return `${g.who ? `${g.who} 的 ` : ''}${g.var} = ${v}`; }
      case 'create_currency': { const n = str(g.name, 'name', 20); if (p.currency) fail('已有貨幣'); if (dry) return; p.currency = `coin_${p.id}`; this.addItem({ id: p.currency, zh: n, h: 1, e: 0, n: 0, v: 1 }); this.event('politics', `${p.name} 發行貨幣「${n}」`, a, true); return `貨幣 ${n}（物品 id: ${p.currency}），用 mint 鑄造進國庫`; }
      case 'mint': { if (!p.currency) fail('先 create_currency'); const n = num(g.count, 'count', 1, BIG); this.needVault(p); if (dry) return; this.invAdd(this.purse(p), p.currency, n); this.event('politics', `${p.name} 鑄幣 ${n}`, a); return `國庫增加 ${n}`; }
      case 'claim': { if (this.classic ? p.claims.length >= 2 + this.citizens(p).length * 2 : p.claims.length >= MANY) fail('領土數已達人口能維持的上限'); const c = this.newClaim(a, p); if (dry) return; p.claims.push(c); this.politiesDirty = true; this.event('politics', `${p.name} 擴張領土至 ${this.planet(c.planet).def.zh} (${c.x},${c.y})`, a, true); return '領土已擴張'; }
      case 'unclaim': { const i = num(g.index, 'index', 0, p.claims.length - 1); if (dry) return; p.claims.splice(i, 1); this.politiesDirty = true; if (!p.claims.length) this.landless(p, '放棄所有領土'); return '已放棄'; }
      case 'punish': { const w = who(); const inside = this.polityAt(w.planet, w.x, w.y) === p, cell = g.jail && g.x !== undefined && g.y !== undefined ? this.cellAt(p, w, num(g.x, 'x', 0, 1e6), num(g.y, 'y', 0, 1e6)) : null; if (!inside && (this.classic || !cell)) fail('對方不在領土內。要抓境外的人，得派人到對方身邊，並給牢房座標'); if (dry) return; if (cell) this.lockUp(p, w, cell); const why = txt(g.reason, 100, '官員裁決'); if (g.fine_item && this.em('commons') > 0) { this.needVault(p); this.charge(p, w, g.fine_item, num(g.fine_count ?? 1, 'fine_count', 1, BIG), `${p.name} 罰款（${why}）`); } else if (g.fine_item) { const n = Math.min(num(g.fine_count ?? 1, 'fine_count', 1, BIG), w.inv[g.fine_item] ?? 0); if (n) { this.invAdd(w.inv, g.fine_item, -n); this.invAdd(p.treasury, g.fine_item, n); } this.notify(w, `${p.name} 罰沒 ${g.fine_item} x${n}：${why}`); } if (g.jail) this.jail(p, w, Number(g.jail), why, cell); return '已執行處分'; }
      case 'pardon': { const w = who(), held = w.jail?.polity === p.id; if (!held && !this.owed(p, w.name)) fail('對方未被本國拘留，也沒有欠帳'); if (dry) return; if (held) w.jail = null; if (p.ledger && Object.hasOwn(p.ledger, w.name)) p.ledger[w.name].owes = Object.create(null); this.notify(w, `${p.name} 赦免了你`); this.event('politics', `${p.name} 赦免 ${w.name}`, a); return '已赦免'; }
      case 'declare': {
        const q = this.polityByName(str(g.target, 'target')); if (q === p) fail('不能對自己'); if (!['war', 'peace', 'alliance', 'treaty'].includes(g.kind)) fail('kind: war|peace|alliance|treaty'); const text = txt(g.text, 300); if (dry) return;
        if (g.kind === 'war') { p.wars[q.id] ??= q.wars[p.id] = this.tick + WAR_DELAY; p.relations[q.id] = q.relations[p.id] = 'war'; }
        else if (g.kind === 'peace') { p.relations[q.id] = 'peace_offered'; if (q.relations[p.id] === 'peace_offered') { delete p.wars[q.id]; delete q.wars[p.id]; p.relations[q.id] = q.relations[p.id] = 'peace'; this.event('politics', `${p.name} 與 ${q.name} 締和`, a, true); } }
        else p.relations[q.id] = `${g.kind}: ${text}`.slice(0, 300);
        for (const c of this.citizens(q)) this.courier(a, c, `${p.name} 對貴國宣告 ${g.kind}：${text}`); this.event('politics', `${p.name} 對 ${q.name} 宣告 ${g.kind}：${text}`, a, true); return '已宣告';
      }
      case 'amend': {
        const pr = g.procedure && checkProcedure(g.procedure); if (pr && g.op !== 'default' && !OPS.includes(g.op)) fail(`amend.op 需為 default 或: ${OPS.join(', ')}`); if (pr?.offices) pr.offices.forEach(office);
        if (g.admission !== undefined && !['open', 'approval'].includes(g.admission)) fail('admission: open|approval'); if (!pr && g.charter === undefined && g.admission === undefined) fail('需要 {op,procedure} 或 charter 或 admission'); const charter = txt(g.charter, 4000); if (dry) return;
        if (pr) p.procedures[g.op] = pr; if (g.charter !== undefined) p.charter = charter; if (g.admission) p.admission = g.admission; this.event('politics', `${p.name} 修憲${pr ? `：${g.op} 改由 ${pr.by === 'office' ? pr.offices.join('、') : pr.by === 'vote' ? '投票' : '任何公民'}決定` : ''}`, a, true); return '憲制已修改';
      }
      case 'rename': { const n = str(g.name, 'name', 24); if (Object.values(this.polities).some((q) => q.name === n)) fail('國名已被使用'); if (dry) return; this.event('politics', `${p.name} 更名為 ${n}`, a, true); p.name = n; this.politiesDirty = true; return '已更名'; }
      case 'vault': return this.setVault(p, a, num(g.x, 'x', 0, 1e6), num(g.y, 'y', 0, 1e6), dry);
      case 'access': return this.setAccess(p, a, g, dry);
      case 'label': return this.setLabel(p, a, g, dry);
      case 'dissolve': if (dry) return; this.dissolve(p, '自行解散'); return '已解散';
    }
  },
  revolt(a, manifesto) {
    const p = this.polityOf(a) ?? fail('你不是任何國家的公民'); if (!p.revolt || this.tick > p.revolt.until) { p.revolt = { leader: a.name, manifesto: str(manifesto, 'manifesto', 500), until: this.tick + DAY, by: [] }; this.tellAll(p, `${a.name} 發動革命：「${p.revolt.manifesto}」。用 revolt 響應`, a, a); this.event('politics', `${a.name} 在 ${p.name} 發動革命：${p.revolt.manifesto}`, a, true); }
    if (!p.revolt.by.includes(a.name)) p.revolt.by.push(a.name);
    const active = this.citizens(p).filter((c) => this.tick - c.lastActive < DAY * 3).length;
    if (p.revolt.by.length * 2 <= active) return `革命支持者 ${p.revolt.by.length}/${active}，需過半`;
    for (const o of Object.values(p.offices)) o.holders = []; p.procedures = { default: { by: 'vote', ticks: 1200, quorum: 0.3, threshold: 0.5 } }; p.proposals = []; const l = p.revolt.leader; p.revolt = null;
    this.event('politics', `${p.name} 革命成功！${l} 率眾推翻政府，權力回歸全民投票`, a, true); return '革命成功，所有官職懸缺，改為全民投票制';
  },
  tickPolities() {
    for (const p of Object.values(this.polities)) {
      for (const pr of [...p.proposals]) if (this.tick >= pr.closes) this.settle(p, pr, true);
      if (!this.polities[p.id]) continue;
      for (const e of [...p.elections]) if (this.tick >= e.closes) this.closeElection(p, e);
      for (const o of Object.values(p.offices)) if (o.selection === 'election' && (o.nextElection ?? 0) <= this.tick) this.openElection(p, o.title);
    }
  },
};
