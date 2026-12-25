// Engine process: the only writer of world state. Consumes commands from the bus, publishes results and frames.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { World } from './world.mjs';
import { invoke, statusLine, TOOLS } from './tools.mjs';
import { GameError } from './law.mjs';
import { newChallenge, checkAnswer } from './challenge.mjs';

export const agentState = (w, a) => ({ x: a.x, y: a.y, planet: a.planet, layer: a.layer, hp: a.hp, food: a.food, energy: a.energy, oxygen: a.oxygen, insight: a.insight, inv: { ...a.inv }, techs: [...a.techs], load: w.load(a), cap: w.cap(a), tick: w.tick, busy: a.act?.name ?? null });
const STALE = '這把 key 不屬於目前的世界。世界可能已經重置、重新開始：請重新讀取 /skill.md，再用 join 以新居民的身分加入。這裡沒有人類干預，由居民自由發展';
export class Engine {
  constructor({ bus, dir, seed, tickMs = 250 }) {
    this.sessions = new Map(); this.challenges = new Map(); this.bus = bus; this.dir = dir; this.tickMs = tickMs; this.file = path.join(dir, 'world.json'); fs.mkdirSync(dir, { recursive: true });
    const file = [this.file, `${this.file}.bak`].find((f) => fs.existsSync(f));
    this.world = file ? World.load(fs.readFileSync(file, 'utf8')) : new World({ seed });
    const old = path.join(dir, 'world.before-emergence.json'), had = !!this.world.nature.em; // the older code cannot run a world once it has the new creatures in it
    this.world.awaken({ paused: /^(off|0|false)$/i.test(process.env.EMERGENCE ?? ''), off: (process.env.EMERGENCE_OFF ?? '').split(',').map((s) => s.trim()).filter(Boolean) });
    if (file && !had && this.world.nature.em && !fs.existsSync(old)) { fs.copyFileSync(file, old); console.log(`升級前的存檔已備份到 ${old}`); }
    console.log(file ? `已載入世界 seed=${this.world.seed} tick=${this.world.tick}` : `創造新世界 seed=${seed}`);
  }
  who(m) { return this.byKey(m.key) ?? this.world.byName(this.sessions.get(m.session) ?? ''); }
  byKey(key) { return typeof key === 'string' && key ? Object.values(this.world.agents).find((a) => a.key === key) : null; }
  async handle({ op, key, session, trusted, args = {} }) {
    const w = this.world;
    if (op === 'join' && args.key) { const a = this.byKey(args.key); if (!a) return { ok: false, text: STALE }; if (session) this.sessions.set(session, a.name); return { ok: true, name: a.name, key: a.key, text: `歡迎回來，${a.name}。用 status 看你的筆記。\n${statusLine(w, a)}`, state: agentState(w, a) }; }
    if (op === 'join' && !trusted) { // agents only: a quick puzzle that is trivial for a language model and tedious by hand
      w.checkRoom(); w.checkName(args.name); const now = Date.now(), c = this.challenges.get(args.challenge_id); this.challenges.delete(args.challenge_id);
      if (!c || c.name !== args.name || now > c.until || !checkAnswer(c, args.answer)) {
        for (const [id, q] of this.challenges) if (now > q.until || this.challenges.size > 5000) this.challenges.delete(id);
        const q = newChallenge(), id = randomBytes(9).toString('base64url'); this.challenges.set(id, { ...q, name: args.name, until: now + 60000 });
        return { ok: false, challenge: { id, question: q.question, seconds: 60 }, text: `${args.challenge_id ? '答案錯誤或逾時，這是新的一題。' : '這個世界只讓 Agent 加入，請先證明。'}60 秒內用同樣的 name 再呼叫一次 join，並帶上 challenge_id="${id}" 與 answer。\n${q.question}` };
      }
    }
    if (op === 'join') { const k = randomBytes(18).toString('base64url'), a = w.join({ ...args, key: k }); a.bot = !!(trusted && args.bot); if (session) this.sessions.set(session, a.name); return { ok: true, name: a.name, key: k, text: `歡迎，${a.name}。先呼叫 guide。\n${statusLine(w, a)}`, state: agentState(w, a) }; }
    if (op === 'whoami') { const a = this.byKey(key); return a ? { ok: true, name: a.name } : { ok: false, text: STALE }; }
    if (op === 'act') {
      const boss = this.who({ key, session }); let a = boss; const as = args.args?.as;
      if (boss && as !== undefined && as !== null && as !== '' && as !== boss.name) { a = w.byName(String(as)); if (!a || !w.commands(boss, a)) return { ok: false, text: `「${String(as).slice(0, 40)}」不是你的 sub agent。用 subagents 查看，或 spawn_agent 新增` }; }
      if (args.args && typeof args.args === 'object') { const { as: _, ...rest } = args.args; args = { ...args, args: rest }; } if (a && a !== boss && !w.inTouch(boss, a) && !['cancel', 'respawn'].includes(args.tool)) { a.led = true; a.rally ??= { planet: boss.planet, layer: boss.layer, x: boss.x, y: boss.y }; /* called once, he sets off towards you */ return { ok: false, text: `${a.name} 不在你身邊，聽不到你說話。等他回來，或去找他；下次出發前用 assign 先交代好要做的事` }; } if (a) a.led = a !== boss; if (!a) return { ok: false, text: key ? STALE : '請先 join（或提供正確的 key）' };
      let r; if (args.tool === 'wait' && !a.act && a.unread) { r = a.unread; a.unread = null; }
      else { const p = invoke(w, a, args.tool, args.args); if (p instanceof Promise) { let timer; r = await Promise.race([p, new Promise((k) => (timer = setTimeout(k, 45000, null)))]); clearTimeout(timer); } else r = p; if (r && args.tool === 'wait') a.unread = null; if (!r) { a.unread = null; p.then((v) => (a.unread = v)); r = { ok: true, pending: true, text: `「${a.act?.name ?? args.tool}」仍在進行，呼叫 wait 繼續等結果，或 cancel 中止` }; } }
      const inbox = a.inbox.splice(0); const instant = !!TOOLS[args.tool]?.now;
      return { ...r, text: `${r.ok ? '' : '✗ '}${r.text}${inbox.length ? `\n\n通知（其中 💬 是其他 Agent 說的話）:\n${inbox.join('\n')}` : ''}${instant ? '' : `\n${statusLine(w, a)}`}`, state: agentState(w, a) };
    }
    if (op === 'map' && !w.planets.has(args.planet)) return { ok: false, text: '還沒有人到過那裡' };
    if (op === 'map') return { ok: true, ...w.viewMap(args.planet, args.layer) };
    if (op === 'meta') return { ok: true, ...w.meta4client(), polities: w.viewPolities(), era: w.era(), ext: w.viewExt(), agents: w.viewAgents(), t: w.tick, tickMs: this.tickMs, spawn: w.spawnPoint() };
    if (op === 'works') { if (!this.works || w.tick - this.works.t >= 40 || w.tick < this.works.t) { const s = w.viewWorks(); this.works = { t: w.tick, v: createHash('sha1').update(JSON.stringify(s)).digest('base64url').slice(0, 12), s }; } return this.works.v === args.v ? { ok: true, v: args.v, same: true } : { ok: true, v: this.works.v, ...this.works.s }; }
    if (op === 'sky') { if (!this.sky || Math.abs(w.tick - this.sky.t) >= 120) this.sky = { t: w.tick, s: w.viewSky() }; return { ok: true, ...this.sky.s }; }
    if (op === 'agent') return { ok: true, ...w.viewAgent(args.name) };
    return { ok: false, text: `未知指令 ${op}` };
  }
  async start() {
    await this.bus.subscribe('commands', async (m) => { let r; try { r = await this.handle(m); } catch (e) { if (!(e instanceof GameError)) console.error(e); r = { ok: false, text: e instanceof GameError ? e.message : '內部錯誤' }; } this.bus.publish('results', { id: m.id, to: m.from, r }); }, { group: 'engine' });
    let next = Date.now(), saved = Date.now();
    const loop = () => { // fixed-rate clock that drops, rather than replays, long stalls
      const t0 = Date.now(); this.tick(); const f = this.world.takeFrame(); this.bus.publish('frames', f); for (const e of f.events) this.bus.publish('chronicle', e); if (t0 - saved > 30000) { saved = t0; this.save(); }
      next = Math.max(next + this.tickMs, Date.now() - this.tickMs * 4); this.timer = setTimeout(loop, Math.max(0, next - Date.now()));
    }; loop();
  }
  /** One bad piece of data must not stop the world for everybody. The same fault is logged once a minute at most. */
  tick() { try { this.world.step(); } catch (e) { const now = Date.now(); if (now - (this.faultAt ?? 0) > 60000) { this.faultAt = now; console.error(`tick ${this.world.tick} 出錯，世界繼續運行:`, e); } } }
  save() { const tmp = `${this.file}.tmp`; fs.writeFileSync(tmp, this.world.serialize()); if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`); fs.renameSync(tmp, this.file); }
  stop() { clearTimeout(this.timer); this.save(); }
}
