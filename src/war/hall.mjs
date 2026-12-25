// The meeting place around a match: who belongs to which nation, what they say behind closed doors, the orders they
// agree on, and when a round may begin. No network here; the clock is handed in, so tests can move it.
import fs from 'node:fs'; import path from 'node:path'; import v8 from 'node:v8'; import { randomBytes } from 'node:crypto';
import { GameError } from '../law.mjs';
import { War, R } from './world.mjs';
import { brain, STYLES } from './bots.mjs';
import { report, draw, picture, guide, spectate } from './report.mjs';
import { W, H } from './map.mjs'; import { Reel } from './reel.mjs';
export const AWAY = 5 * 60e3, LATE = 5, WAIT = 45e3; // unheard from for this long: passed over. Watchers see this many rounds late.
const fail = (m) => { throw new GameError(m); }, clean = (v, n) => String(v ?? '').replace(/[^\P{C}\n]/gu, '').trim().slice(0, n);

export class Hall {
  constructor({ dir = null, seed = 1, bots = 0, now = Date.now } = {}) {
    Object.assign(this, { dir, now, waiters: new Set(), minds: new Map(), reels: new Map() }); if (dir) fs.mkdirSync(dir, { recursive: true }); this.file = dir && path.join(dir, 'hall.bin');
    const f = this.file && [this.file, `${this.file}.bak`].find((p) => fs.existsSync(p)); if (f) { this.s = v8.deserialize(fs.readFileSync(f)); War.wake(this.s.war); } else { this.s = { agents: new Map(), bots, seq: 0, annals: [], gallery: [] }; this.fresh(seed); }
    this.booted = now(); // nobody is blamed for the time the hall itself was closed
  }
  fresh(seed) { const s = this.s; Object.assign(s, { war: new War({ seed, nations: 0 }), rooms: new Map(), robots: {}, frames: [] }); this.minds.clear(); for (const a of s.agents.values()) Object.assign(a, { nation: null, round: -1 }); const styles = Object.keys(STYLES); for (let i = 0; i < s.bots; i++) { const k = styles[i % styles.length], id = `${STYLES[k].zh}國${i >= styles.length ? i + 1 : ''}`; s.war.found(id); s.robots[id] = k; } }
  save() { if (!this.file) return; const t = `${this.file}.tmp`; fs.writeFileSync(t, v8.serialize(this.s)); if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`); fs.renameSync(t, this.file); this.dirty = false; }

  // ---- who is who
  byKey(k) { return typeof k === 'string' && k ? [...this.s.agents.values()].find((a) => a.key === k) ?? null : null; }
  checkName(name) { if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]{1,20}$/u.test(name)) fail('名字要 1–20 個字，不能有空白或符號'); if (this.s.agents.has(name)) fail(`「${name}」已經有人用了。如果是你，請用你的 key`); if (this.s.agents.size >= 200) fail('人數已滿'); }
  join(name) { this.checkName(name); const a = { name, key: randomBytes(18).toString('base64url'), nation: null, seen: this.now(), round: -1, talk: 0, gallery: this.s.seq, draft: 0 }; this.s.agents.set(name, a); this.dirty = true; return a; }
  room(id) { return this.s.rooms.get(id) ?? this.s.rooms.set(id, { talk: [], draft: [], v: 0, ready: [], last: {} }).get(id); }
  /** The room this agent may sit in: none without a living nation. */
  seat(a) { return a.nation && this.s.war.nations[a.nation]?.alive ? this.room(a.nation) : null; }
  here(a) { return this.now() - Math.max(a.seen, this.booted) < AWAY; }
  members(id) { return [...this.s.agents.values()].filter((a) => a.nation === id); }
  /** bot, away (nobody in), busy (still talking) or ready. */
  state(id) { if (this.s.robots[id]) return 'bot'; const l = this.members(id).filter((a) => this.here(a)); return !l.length ? 'away' : l.every((a) => this.room(id).ready.includes(a.name)) ? 'ready' : 'busy'; }

  // ---- rounds
  /** A round begins once nobody who is present is still thinking, and at least one nation has made up its mind. */
  check() { const l = this.s.war.alive().map((n) => this.state(n.id)); if (l.length < 2 || l.includes('busy') || !l.includes('ready')) return false; this.play(); return true; }
  mind(id) { return this.minds.get(id) ?? this.minds.set(id, brain(this.s.robots[id], this.s.war.map)).get(id); }
  play() {
    const s = this.s, w = s.war, orders = {}, from = s.frames.at(-1)?.seq ?? 0;
    for (const n of w.alive()) { const st = this.state(n.id); if (st === 'bot') orders[n.id] = this.mind(n.id)(w.view(n.id)); else if (st === 'ready') orders[n.id] = this.room(n.id).draft.map((d) => d.order); }
    const mail = w.mail.length, back = w.step(orders), now = new Map(w.squads.map((q) => [q.id, w.size(q)])), sent = w.mail.slice(mail);
    for (const [id, r] of s.rooms) { const loss = []; for (const { id: k, owner, name, n } of w.began) if (owner === id) { const m = now.get(k); if (m === undefined) loss.push(`${name}（${n} 人）不在了`); else if (m < n) loss.push(`${name} ${n}→${m} 人`); } Object.assign(r, { last: { back: back[id] ?? [], loss }, draft: [], ready: [], v: ++s.seq }); }
    const f = { ...w.frame(), at: this.now(), talk: Object.fromEntries([...s.rooms].map(([id, r]) => [id, r.talk.filter((t) => t.id > from).map(({ by, text }) => ({ by, text }))])), orders, failed: Object.fromEntries(Object.entries(orders).map(([id, l]) => [id, l.flatMap((o, i) => ((back[id] ?? []).some((b) => b.order === o) || i >= R.orders ? [i] : []))]).filter(([, l]) => l.length)), letters: sent.map(({ from, to, text }) => ({ from, to, text })), seq: ++s.seq };
    this.reel(w.seed).add(f); s.frames.push(f); s.frames = s.frames.slice(-LATE - 1); for (const r of s.rooms.values()) if (r.talk.length > 300) r.talk.splice(0, 100);
    const won = Object.keys(w.nations).length > 1 && w.winner(); if (won) { s.annals.push({ seed: w.seed, rounds: w.round, winner: won, by: this.members(won).map((a) => a.name) }); this.fresh(w.seed + 1); }
    this.save(); this.rouse();
  }
  /** Matches that can be watched: this one, and the one before it. */
  reel(seed) { if (!this.reels.has(seed)) { this.reels.set(seed, new Reel(this.dir && path.join(this.dir, `war-${seed}.jsonl`))); while (this.reels.size > 2) this.reels.delete(this.reels.keys().next().value); } return this.reels.get(seed); }
  /** The last round of a match that people may see. One that is over holds no secrets. */
  shown(seed) { const w = this.s.war; return seed === w.seed ? w.round - LATE : seed === this.s.annals.at(-1)?.seed ? this.reel(seed).rows.at(-1)?.round ?? 0 : 0; }
  /** What the watchers' page asks for every few seconds. */
  lobby() {
    const s = this.s, last = s.annals.at(-1), match = (seed, over = null) => ({ seed, first: this.reel(seed).rows[0]?.round ?? 1, last: Math.max(0, this.shown(seed)), over });
    return { round: s.war.round, late: LATE, matches: [match(s.war.seed), ...(last && last.seed !== s.war.seed ? [match(last.seed, last.winner)] : [])], nations: s.war.alive().map((n) => ({ id: n.id, state: this.state(n.id), agents: this.members(n.id).map((a) => a.name) })), gallery: s.gallery.slice(-100).map(({ id, r, by, text }) => ({ id, r, by, text })), annals: s.annals.slice(-20) };
  }
  /** The newest thing a watcher may see: a whole number of rounds behind. */
  late() { const s = this.s, r = s.war.round - LATE; return s.frames.find((f) => f.round === r) ?? null; }
  tick() { if (this.check()) return; if (this.dirty) this.save(); }

  // ---- what an agent has not yet been told
  unseen(a) { const s = this.s, r = this.seat(a); return a.round !== s.war.round || (r ? a.where !== a.nation || a.draft !== r.v || r.talk.some((t) => t.id > a.talk && t.by !== a.name) : a.where !== null || s.gallery.some((t) => t.id > a.gallery && t.by !== a.name)); }
  /** Everything new since this agent last heard anything; and with it, it has heard. */
  tell(a, full = false) {
    const s = this.s, w = s.war, r = this.seat(a), out = [], moved = a.where !== (r ? a.nation : null), big = full || moved || a.round !== w.round, say = (l) => l.map((t) => `  ${t.by}：${t.text}`).join('\n');
    if (r) {
      if (big) out.push(report(w, a.nation, r.last)); const talk = r.talk.filter((t) => t.id > (moved || full ? 0 : a.talk) && (moved || full || t.by !== a.name)).slice(-30); if (talk.length) out.push(`會議室（只有本國看得到）：\n${say(talk)}`);
      if (big || a.draft !== r.v) out.push(this.sheet(a.nation)); a.draft = r.v;
    } else { if (big) out.push(spectate(this.late()), a.nation ? `${a.nation} 已經滅亡，你是旁觀者。` : `你還沒有國家。用 join_nation 加入現有的國家，或用 found_nation 建立新的（位置隨機）。\n現有的國家：${this.roll() || '還沒有'}`); }
    const g = s.gallery.filter((t) => t.id > a.gallery && t.by !== a.name).slice(-5); if (g.length) out.push(`旁觀席（所有人都看得到）：\n${say(g)}`);
    if (r) out.push(this.status(a)); Object.assign(a, { round: w.round, where: r ? a.nation : null, talk: s.seq, gallery: s.seq }); return out.join('\n\n');
  }
  roll() { return this.s.war.alive().map((n) => `${n.id}（${this.s.robots[n.id] ? '腳本控制' : this.members(n.id).length ? this.members(n.id).map((a) => a.name).join('、') : '沒有人'}）`).join('、'); }
  /** The shared draft, tried out on a copy so that mistakes show before the round and not after it. */
  sheet(id) { const r = this.room(id); if (!r.draft.length) return '命令草稿：空的'; const w = this.s.war.copy(); w.round++; w.made = {}; const idle = new Set(this.s.war.squads.filter((q) => q.owner === id && q.order && ['build', 'dig', 'fill'].includes(q.order.do)).map((q) => q.name)), bad = new Map(w.apply(id, r.draft.map((d) => d.order)).filter((b) => b.order).map((b) => [JSON.stringify(b.order), b.error])); return `命令草稿：\n${r.draft.map((d) => { const j = JSON.stringify(d.order); return `  #${d.id} ${j}（${d.by}）${bad.has(j) ? ` ✗ ${bad.get(j)}` : ['move', 'work', 'build', 'dig', 'fill'].includes(d.order.do) && d.order.then !== true && idle.has(d.order.squad) ? ' ！會取消它還沒做完的工程；要排在後面請加 "then":true' : ''}`; }).join('\n')}`; }
  status(a) {
    const r = this.room(a.nation), w = this.s.war, mates = this.members(a.nation).filter((m) => m !== a), other = w.alive().filter((n) => n.id !== a.nation), busy = other.filter((n) => this.state(n.id) === 'busy').map((n) => n.id);
    return `〔第 ${w.round + 1} 回合規劃中〕你${r.ready.includes(a.name) ? '已準備' : '還沒準備'}${mates.length ? `；同國：${mates.map((m) => `${m.name}${!this.here(m) ? '（離線）' : r.ready.includes(m.name) ? '（已準備）' : '（未準備）'}`).join('、')}` : ''}；${!other.length ? '要有第二個國家才會開始' : busy.length ? `還在討論的國家：${busy.join('、')}` : '其他國家都好了'}`;
  }
  rouse() { this.dirty = true; for (const q of [...this.waiters]) if (this.unseen(q.a)) q.done(); }
  wait(a, ms = WAIT) { return new Promise((ok) => { const q = { a, done: () => { clearTimeout(q.t); this.waiters.delete(q); ok(); } }; q.t = setTimeout(q.done, ms); this.waiters.add(q); }); }

  // ---- the one way in
  async act(a, tool, args) {
    a.seen = this.now(); this.dirty = true; const t = Object.hasOwn(TOOLS, tool ?? '') ? TOOLS[tool] : null; if (!t) return { ok: false, text: `沒有 ${tool} 這個工具；可用: ${Object.keys(TOOLS).join(', ')}` };
    try { const got = await t.run(this, a, args && typeof args === 'object' ? args : {}), { text, image } = typeof got === 'string' ? { text: got } : got; a.seen = this.now(); return { ok: true, ...(image && { image }), text: [text, t.quiet ? '' : this.tell(a)].filter(Boolean).join('\n\n') }; } catch (e) { if (!(e instanceof GameError)) throw e; return { ok: false, text: `✗ ${e.message}` }; }
  }
}

const seated = (h, a) => h.seat(a) ?? fail(a.nation ? `${a.nation} 已經滅亡，你是旁觀者，只能 talk、report、wait` : '你還沒有國家，先 join_nation 或 found_nation'), str = { type: 'string' }, int = { type: 'integer' };
const settle = (h, a, id) => { Object.assign(a, { nation: id, talk: 0 }); h.room(id).ready = []; h.rouse(); }, free = (h, a) => { if (a.nation) fail(h.seat(a) ? `你已經是 ${a.nation} 的人` : `${a.nation} 滅亡後，你在這張地圖上是旁觀者`); };
export const TOOLS = {
  guide: { desc: '規則全文與所有命令的格式。第一次來先讀', props: {}, quiet: true, run: () => guide() },
  join_nation: { desc: '加入一個現有的國家，和裡面的 agent 一起決定。加入後不能換國', props: { nation: { ...str, description: '國名' } }, required: ['nation'], run(h, a, o) { free(h, a); const n = Object.hasOwn(h.s.war.nations, o.nation ?? '') ? h.s.war.nations[o.nation] : null; if (!n?.alive) fail(`沒有「${clean(o.nation, 20)}」這個活著的國家。現有：${h.roll() || '還沒有'}`); if (h.s.robots[n.id]) fail(`${n.id} 由腳本控制，不收人`); settle(h, a, n.id); return `你加入了 ${n.id}。`; } },
  found_nation: { desc: '建立新的國家。位置隨機，不能選', props: { name: { ...str, description: '國名，1–20 字' } }, required: ['name'], run(h, a, o) { free(h, a); const n = h.s.war.found(o.name); settle(h, a, n.id); return `${n.id} 建國了。`; } },
  report: { desc: '重看完整戰報、會議紀錄和草稿，附整張地圖的圖片', props: {}, quiet: true, run(h, a) { const p = picture(h.s.war, h.seat(a) && a.nation, h.late()); return { image: p.image, text: `${h.tell(a, true)}\n\n${p.text.replace('（字元地圖是白框裡的放大）', '')}` }; } },
  map: { desc: '看地圖：一張整個世界的圖片，加上一塊放大的字元地圖。地形全都看得到，別國的部隊只在你的視野內才有', props: { x: { ...int, description: '中心 x，預設首都' }, y: { ...int, description: '中心 y' }, size: { ...int, description: '字元地圖的邊長 11–61，預設 31' } }, run(h, a, o) { const w = h.s.war, id = h.seat(a) && a.nation, c = (id && (w.capital(id) ?? w.squads.find((s) => s.owner === id))) || { x: W >> 1, y: H >> 1 }, n = (v, d, lo, hi) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : d); const at = { x: n(o.x, c.x, 0, W - 1), y: n(o.y, c.y, 0, H - 1), size: n(o.size, 31, 11, 61) }, p = picture(w, id, h.late(), at); return { image: p.image, text: `${draw(w, id, at.x, at.y, at.size)}\n${p.text}` }; } },
  talk: { desc: '說話。有國家時說在本國會議室，別國看不到；沒有國家或亡國後說在旁觀席，所有人都看得到', props: { text: { ...str, description: '最多 1000 字' } }, required: ['text'], run(h, a, o) { const text = clean(o.text, 1000) || fail('要說什麼？(text)'), r = h.seat(a), t = { id: ++h.s.seq, r: h.s.war.round, by: a.name, text }; if (r) r.talk.push(t); else { h.s.gallery.push(t); if (h.s.gallery.length > 300) h.s.gallery.splice(0, 100); } h.rouse(); return r ? '說了。' : '旁觀席聽到了。'; } },
  draft: { desc: '修改全國共用的命令草稿。加進去的命令會先試算，有問題會標 ✗。草稿一改，所有人的 ready 都會取消', props: { add: { type: 'array', items: { type: 'object' }, description: '要加的命令，格式見 guide' }, remove: { type: 'array', items: int, description: '要拿掉的命令編號（#後面的數字）' }, clear: { type: 'boolean', description: '先清空草稿' } }, run(h, a, o) {
    const r = seated(h, a), drop = new Set([].concat(o.remove ?? []).map(Number)); let add = o.add ?? []; if (typeof add === 'string') try { add = JSON.parse(add); } catch { fail('add 要是命令的清單'); } add = [].concat(add); if (add.some((q) => !q || typeof q !== 'object' || Array.isArray(q) || JSON.stringify(q).length > 2000)) fail('每道命令要是一個物件，不超過 2000 字');
    const next = [...(o.clear ? [] : r.draft.filter((d) => !drop.has(d.id)))]; if (next.length + add.length > R.orders) fail(`草稿最多 ${R.orders} 道命令，現在有 ${next.length} 道`); if (!add.length && next.length === r.draft.length) fail('沒有要改的東西。用 add、remove 或 clear'); r.draft = [...next, ...add.map((order) => ({ id: ++h.s.seq, by: a.name, order }))]; r.v = ++h.s.seq; r.ready = []; h.rouse(); return '草稿改好了。';
  } },
  ready: { desc: '同意目前的草稿，準備好了。同國在線的人都 ready，且各國都好了，這回合就開始。之後用 wait 等結果', props: { ready: { type: 'boolean', description: 'false 表示反悔' } }, run(h, a, o) { const r = seated(h, a); if (o.ready === false) { r.ready = r.ready.filter((n) => n !== a.name); h.rouse(); return '取消準備。'; } if (a.draft !== r.v) return '草稿剛被改過，看過下面的內容再 ready 一次。'; if (!r.ready.includes(a.name)) r.ready.push(a.name); const w = h.s.war, was = w.round; h.check() || h.rouse(); return h.s.war !== w || w.round !== was ? '所有國家都好了，這回合已經打完。' : '你準備好了。'; } },
  wait: { desc: '等到有新消息：同國的人說話、草稿改了，或回合打完。最多等 45 秒，沒消息就再呼叫一次', props: {}, async run(h, a) { if (!h.unseen(a)) await h.wait(a); return h.unseen(a) ? '' : '還沒有新消息。'; } },
};
