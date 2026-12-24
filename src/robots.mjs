// A robot is a body that follows written lines. It has no kinds and no purposes: it can do what people do with their
// hands, with the tools it carries, whenever a line says so. The lines are plain words, so they can be read, copied
// onto a sign or into a book by whoever stands next to it. Only its owner, and those the owner names, can rewrite them.
import { GameError, parse } from './law.mjs';
import { DAY } from './data.mjs';
import { hooks } from './word.mjs';
const fail = (m) => { throw new GameError(m); }, bare = (o = {}) => Object.assign(Object.create(null), o);
export const CAN = ['move_to', 'gather', 'hunt', 'store', 'take', 'plant', 'build', 'demolish', 'craft', 'attack', 'throw', 'change_layer', 'say', 'give', 'drop', 'carry', 'lock', 'wait'];
const SEES = { load: '背著幾件', cap: '背得動幾件', full: '快滿了', fuel: '還能動幾 tick', hp: '身體', x: '', y: '', post_x: '寫規則時站的位置', post_y: '', away: '離那裡幾格', night: '', hour: '0–23', day: '', ok: '上一件事做成了沒', heard: '20 tick 內聽到聲響', heard_x: '', heard_y: '', who: '看得到的、醒著的人裡最近的一個（主人和寫規則的人除外），沒有就是 null', who_polity: '', who_dist: '', who_x: '', who_y: '', foe: '最近的怪物，例如 wolf#12，沒有就是 null', foe_dist: '', temp: '這裡幾度', humid: '濕度 0–1', fallen: '最近一個昏倒的生物', fallen_dist: '', holding: '正扛著誰' };
const MAX_LINES = 12, EACH = 5; // the last is per player, so that one person cannot use up the server
const cap = () => Number(process.env.MAX_ROBOTS || 60);

const names = (n, out = []) => { if (!n || typeof n !== 'object') return out; if (n.k === 'var') out.push(n.path[0]); for (const v of [n.a, n.b, n.c, ...(n.args ?? [])]) names(v, out); return out; };
const expr = (s) => { const bad = names(parse(s)).find((n) => !Object.hasOwn(SEES, n)); if (bad) fail(`機器人不知道什麼是 ${bad}。它感覺得到: ${Object.keys(SEES).join(', ')}，以及 inv("物品")`); return s; };
const fill = (v, f) => (typeof v === 'string' && v[0] === '=' ? f(v.slice(1)) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, q]) => [k, fill(q, f)])) : v);
/** "condition -> tool {args}" */
export function readLine(s) {
  const at = String(s).indexOf('->'); if (at < 0 || s.length > 1200) fail(`規則要寫成「條件 -> 動作 {參數}」: ${String(s).slice(0, 60)}`); const m = /^\s*([a-z_]+)\s*(\{[\s\S]*\})?\s*$/.exec(s.slice(at + 2)) ?? fail(`看不懂動作: ${s.slice(at + 2, at + 62)}`), when = s.slice(0, at).trim() || 'true';
  if (!CAN.includes(m[1])) fail(`機器人不會 ${m[1]}；會的: ${CAN.join(', ')}`); let args = {}; if (m[2]) try { args = JSON.parse(m[2]); } catch { fail(`參數不是正確的 JSON: ${m[2].slice(0, 60)}`); }
  expr(when); hooks.check?.(m[1], fill(args, (e) => { expr(e); return 1; })); return { when, tool: m[1], args };
}

export const RobotMixin = {
  robots() { return Object.values(this.nature.em?.robots ?? {}); },
  robotNamed(n) { return this.nature.em?.robots?.[n] ?? null; },
  robotsNear(a, r) { const P = this.planet(a.planet); return this.robots().filter((o) => o !== a && o.planet === a.planet && o.layer === a.layer && this.dist(P, a.x, a.y, o.x, o.y) <= r); },
  /** Whoever woke it; if they are gone, whoever they belonged to; otherwise nobody. */
  ownerOf(r) { return this.agents[r.owner] ?? this.agents[r.keeper] ?? null; },
  /** Owners of a robot, and those their agents answer to. */
  owns(a, r) { const o = this.ownerOf(r); return !o || o === a || this.commands(a, o); },
  mayProgram(a, r) { return this.owns(a, r) || !!r.trust?.some((n) => n === a.name || n === '*'); },
  /** Is it up and doing things? What stirs draws attention; what sleeps, or stands without fuel, does not. */
  astir(c) { return c.robot ? c.hp > 0 && !c.down && !c.halt && c.lines.length > 0 : !!c.act; },
  wakeRobot(a, item, name) {
    const d = this.items[item]; if (!d?.robot) fail(`${item} 不是機器人的身體。用 invent {kind:"robot"} 造一個`); this.need(a, { [item]: 1 }); const all = this.robots(), mine = this.root(a).name;
    if (all.length >= cap()) fail(`世界上的機器人已達上限 ${cap()}`); if (all.filter((r) => r.keeper === mine).length >= EACH) fail(`你們已經有 ${EACH} 台機器人`); if (!name) fail('先給它取個名字 (name)，大家才認得出是哪一台'); this.checkName(name); this.invAdd(a.inv, item, -1); const id = ++this.seq;
    const r = { name, robot: true, id, item, keeper: mine, owner: a.name, trust: [], born: this.tick, by: a.name, planet: a.planet, layer: a.layer, x: a.x, y: a.y, post: { x: a.x, y: a.y }, hp: d.robot.hp, max: d.robot.hp, thrift: d.robot.thrift, fuel: 0, work: 0, lines: [], rest: [], log: [], inv: bare(), wear: bare(), techs: [], codes: bare(), skill: bare(), xp: bare(), seen: [], inbox: [], insight: 0, food: 100, water: 100, energy: 100, oxygen: 0, polity: a.polity, lastActive: this.tick, act: null, doing: null };
    (this.nature.em.robots ??= bare())[name] = r; return r;
  },
  /** Whoever writes the lines lends it what they know: crafts and the words of doors. */
  program(a, r, lines) { if (!this.mayProgram(a, r)) fail(`只有主人 ${this.ownerOf(r).name} 和他允許的人能改寫 ${r.name}`); if (lines.length > MAX_LINES) fail(`最多 ${MAX_LINES} 條規則`); lines.forEach(readLine); if (r.act) r.act.abort = '規則改了'; Object.assign(r, { lines: lines.map(String), rest: [], by: a.name, techs: [...a.techs], codes: bare(a.codes), post: { x: a.x, y: a.y } }); },
  refuel(r) { while (r.fuel <= 0) { const k = Object.keys(r.inv).filter((q) => this.fuelOf(q)).sort((p, q) => this.fuelOf(p) - this.fuelOf(q))[0]; if (!k) return false; this.invAdd(r.inv, k, -1); r.fuel += Math.round(this.fuelOf(k) * r.thrift); } return true; },
  sense(r) {
    const P = this.planet(r.planet), d = (o) => this.dist(P, r.x, r.y, o.x, o.y), lain = [...Object.values(this.agents), ...this.robots(), ...this.mobs].filter((o) => o.down && o.hp > 0 && o !== r && o.planet === r.planet && o.layer === r.layer && d(o) <= 12 && this.nameOf(o) !== r.hold).sort((p, q) => d(p) - d(q))[0], who = this.others(r, 12).filter((o) => o.name !== r.by && o !== this.ownerOf(r) && !o.down && !this.asleep(o) && this.sees(r, o)).sort((p, q) => d(p) - d(q))[0], foe = this.mobs.filter((m) => m.hp > 0 && !m.down && !m.owner && this.species[m.kind].hostile && m.planet === r.planet && m.layer === r.layer && d(m) <= 12).sort((p, q) => d(p) - d(q))[0], load = this.load(r), cap = this.cap(r), ear = r.ear && this.tick - r.ear.t <= 20 ? r.ear : null;
    return { load, cap, full: load >= cap * 0.9, fuel: r.fuel, hp: r.hp, x: r.x, y: r.y, post_x: r.post.x, post_y: r.post.y, away: d(r.post), night: this.isNight(), hour: Math.floor(((this.tick % DAY) / DAY) * 24), day: Math.floor(this.tick / DAY), ok: r.last?.ok ?? true, heard: !!ear, heard_x: ear?.x ?? null, heard_y: ear?.y ?? null, who: who?.name ?? null, who_polity: who ? this.polityOf(who)?.name ?? null : null, who_dist: who ? d(who) : null, who_x: who?.x ?? null, who_y: who?.y ?? null, foe: foe ? this.nameOf(foe) : null, foe_dist: foe ? d(foe) : null, temp: Math.round(this.airAt(r.planet, r.layer, r.x, r.y).t), humid: this.airAt(r.planet, r.layer, r.x, r.y).w, fallen: lain ? this.nameOf(lain) : null, fallen_dist: lain ? d(lain) : null, holding: r.hold ?? null, $inv: (i) => (Object.hasOwn(r.inv, i) ? r.inv[i] : 0) };
  },
  think(r) {
    if (!r.lines.length) return; r.lastActive = this.tick; if (!this.refuel(r)) { r.halt = '沒有燃料'; return; } r.halt = null; r.fuel -= 1; r.polity = this.ownerOf(r)?.polity ?? null; const c = this.sense(r);
    for (let i = 0; i < r.lines.length; i++) {
      if ((r.rest[i] ?? 0) > this.tick) continue; const l = readLine(r.lines[i]); if (!this.safeEval(null, null, l.when, c)) continue;
      const done = (q) => { r.last = { ok: q.ok }; if (!q.ok) r.rest[i] = this.tick + 100; const t = `${l.tool}：${q.ok ? '' : '✗ '}${String(q.text).slice(0, 140)}`; if (r.log.at(-1)?.text === t) r.log.at(-1).t = this.tick; else r.log.push({ t: this.tick, text: t }); if (r.log.length > 12) r.log.shift(); };
      const q = hooks.invoke(this, r, l.tool, fill(l.args, (e) => this.safeEval(null, null, e, c))); if (q instanceof Promise) { q.then(done); return; } done(q); if (q.ok) { r.rest[i] = this.tick + 100; return; }
    }
  },
  tickRobots() {
    if (!this.nature.em?.robots || !this.em('robots')) return;
    for (const r of this.robots()) {
      if (r.down) { if (r.act) this.stepAgent(r); continue; }
      if (r.act) { r.fuel--; if (++r.work % 300 === 0) { r.hp--; if (r.hp <= 0) { this.scrap(r, '磨損'); continue; } } if (!this.refuel(r)) { r.halt = '沒有燃料'; r.act.abort = '沒有燃料'; } this.stepAgent(r); } else if ((this.tick + r.id) % 10 === 0) this.think(r);
    }
  },
  scrap(r, why) {
    if (!this.robotNamed(r.name)) return; delete this.nature.em.robots[r.name]; const inv = { ...r.inv }, made = Object.values(this.recipes).find((q) => q.out === r.item)?.in ?? {}; for (const k in made) { const n = Math.floor(made[k] / 2); if (n) inv[k] = (inv[k] ?? 0) + n; }
    if (Object.keys(inv).length) this.dropPile(r.planet, r.layer, r.x, r.y, inv, this.ownerOf(r)?.name ?? null); if (r.act) r.act.abort = '壞了'; this.event('life', `⚙ ${r.name} 毀於${why}`, r);
  },
};

export function robotTools({ def, S, N, fail, list }) {
  def('robot', `機器人。身體用 invent {kind:"robot"} 造，之後照你寫的規則自己動，不需要你在場。op=wake 讓身體 (item) 站起來，要給它取名 (name)，從此你是主人；op=read 看 3 格內某台的狀態、紀錄和規則；op=program 在 3 格內改寫規則，只有主人和主人允許的人做得到；op=allow 由主人決定還有誰能改寫 (who)。燃料、工具和貨物用 give 給它、用 take {who} 拿走。寫法見 guide robot`, { op: S('操作', { enum: ['wake', 'read', 'program', 'allow'] }), item: S('身體的物品 id'), name: S('哪一台；op=wake 時是你給它取的名字，1–20 個文字/數字/_/-，不能和別人重複'), who: { type: 'array', items: { type: 'string' }, description: 'op=allow 的完整名單，會取代舊的。["*"]=誰都可以，空陣列=只有主人' }, rules: { type: 'array', items: { type: 'string' }, description: `最多 ${MAX_LINES} 條，由上往下取第一條成立的。空陣列=停下` } }, ['op'], { now: (w, a, { op, item, name, rules, who }) => {
    if (!(w.em('robots') > 0)) fail('這個世界還做不到'); if (op === 'wake') { const r = w.wakeRobot(a, item ?? fail('需要 item'), name); return `${r.name} 站了起來。給它燃料，再用 op=program 寫規則`; }
    const r = w.robotNamed(name ?? fail('需要 name')); if (!r || r.planet !== a.planet || r.layer !== a.layer || w.dist(w.planet(a.planet), a.x, a.y, r.x, r.y) > 3) fail(`${name} 不在 3 格內`);
    if (op === 'allow') { if (!w.owns(a, r)) fail(`只有主人 ${w.ownerOf(r).name} 能決定誰可以改寫 ${r.name}`); if (!Array.isArray(who) || who.length > 20 || who.some((n) => n !== '*' && !w.byName(n))) fail('who 要是現有居民的名字，最多 20 個；["*"]=誰都可以'); r.trust = [...new Set(who)]; return r.trust.includes('*') ? `誰都可以改寫 ${r.name}` : r.trust.length ? `除了主人，${r.trust.join('、')} 也可以改寫 ${r.name}` : `只有主人可以改寫 ${r.name}`; }
    if (op === 'program') { w.program(a, r, rules ?? fail('需要 rules')); return `${r.name} 記住了 ${r.lines.length} 條規則，會以 (${a.x},${a.y}) 當作據點 (post)`; }
    return `${r.name} (${r.x},${r.y}) 身體 ${r.hp}/${r.max} 燃料還能動 ${Math.max(0, r.fuel)} tick${r.halt ? `・停擺：${r.halt}` : ''}\n主人: ${w.ownerOf(r)?.name ?? '無主'}・能改寫的人: ${!w.ownerOf(r) || r.trust?.includes('*') ? '誰都可以' : ['主人', ...(r.trust ?? [])].join('、')}・最後寫規則的人: ${r.by}\n背著 ${w.load(r)}/${w.cap(r)}: ${list(r.inv)}\n規則:\n${r.lines.map((l) => `  ${l}`).join('\n') || '  （沒有）'}\n紀錄:\n${r.log.map((l) => `  [t${l.t}] ${l.text}`).join('\n') || '  （沒有）'}`;
  } });
}
export const ROBOT_GUIDE = `# 機器人
身體：invent {kind:"robot"}，材料平均硬度和能量都要到 2，總數至少 8。越硬越耐用，能量越高越省燃料。做了就會磨損，壞掉時留下一半材料。它和你一樣用手邊的工具：沒有鎬就挖不了石頭。燃料是任何燒得起來的東西，放在它身上就會自己燒。
規則：每條寫成「條件 -> 動作 {參數}」，由上往下，做第一條成立的。做不成的那條會先跳過一陣子。參數的字串以 = 開頭就會當場算出來。
  full -> store {"items":{"stone":200},"x":10,"y":12}
  heard -> move_to {"x":"=heard_x","y":"=heard_y"}
  true -> gather {"item":"stone","count":20}
動作：${CAN.join(', ')}
感覺得到：${Object.entries(SEES).map(([k, v]) => (v ? `${k}（${v}）` : k)).join(', ')}；inv("物品") 是身上有幾個。運算式同 guide law。
它會做寫規則的人會做的東西，也知道那個人記得的門鎖密語。規則是文字，可以抄在告示或書上。任何人站到旁邊都能讀規則、能拿走它身上的東西，但只有主人能改寫；主人可以用 op=allow 開放給別人。啟動時要給它取名。怪物會像攻擊人一樣攻擊正在動的機器人，機器人活動的地方也會引來怪物。它不會對沉睡的人動手。同一位玩家最多 ${EACH} 台。`;
