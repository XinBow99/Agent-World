// The door for agents: a small web service. Each agent has a name, a key and a body.
import http from 'node:http'
import fs from 'node:fs'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { Worker, MessageChannel } from 'node:worker_threads'
import { Body } from './body.mjs'
import { hands } from './hands.mjs'
import { film, photo, reel } from './camera.mjs'
import * as skins from './skin.mjs'
import { UNIFORM } from './uniform.mjs'
import { Talk } from './talk.mjs'
import { Calls, names, everyone } from './call.mjs'
import { Exchange } from './stocks.mjs'
import { Bots } from './bots.mjs'
import { Firms } from './firms.mjs'
import { office, firm } from './office.mjs'
import { Live, Land } from './live.mjs'
import * as brief from './brief.mjs'
import { typed, chinese } from './person.mjs'
import { Places } from './places.mjs'

const PORT = +(process.env.PORT || 8150), HOST = process.env.HOST || '127.0.0.1'
const MAX_AGENTS = +(process.env.MAX_AGENTS || 30), JOIN_CODE = process.env.JOIN_CODE || ''
const DATA = new URL('../data/', import.meta.url)
fs.mkdirSync(DATA, { recursive: true })
const file = n => new URL(n, DATA)
const load = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')) } catch { return d } }
const save = (n, v) => { fs.writeFileSync(file(n + '.tmp'), JSON.stringify(v)); fs.renameSync(file(n + '.tmp'), file(n)) }
const keys = load('agents.json', {})          // sha256(key) -> name
const shelf = load('programs.json', {})       // name -> { title: code }
const reflexes = load('reflexes.json', {})   // name -> { code, on, range }; nobody starts with one
const signed = load('skins.json', {})          // what a skin looks like -> as Mojang signed it, so an old one costs nothing
const dressed = new Map()                    // name -> when it last had a new one signed
const WHEN = ['near', 'hit', 'hurt', 'air', 'said', 'called']
// STOCKS=1 opens an exchange with pretend money and real prices; 1 is the whole market of Taiwan and the United States, a list of symbols only those
const { STOCKS } = process.env, FEE = process.env.STOCKS_FEE && +process.env.STOCKS_FEE >= 0 && +process.env.STOCKS_FEE < 10 ? +process.env.STOCKS_FEE : 0.03 // percent
const MOST = +process.env.STOCKS_LEVERAGE >= 1 ? +process.env.STOCKS_LEVERAGE : 100 // times one's own money
const exchange = STOCKS && STOCKS !== '0' ? new Exchange({ state: load('stocks.json', null), save: s => save('stocks.json', s), trail: load('stocks-trail.json', {}), keepTrail: t => save('stocks-trail.json', t), cash: +process.env.STOCKS_CASH > 0 ? +process.env.STOCKS_CASH : 1e6, fee: FEE / 100, most: MOST, who: n => Object.values(keys).find(k => k.toLowerCase() === n.toLowerCase()) ?? exchange.person(n), shout: news => tellAll(news),
  list: STOCKS === '1' ? null : STOCKS.split(',').filter(s => s.trim()), tell: (name, text) => exchange.person(name) ? toPerson(name, text) : agents.get(name)?.body.hear(`(${text})`) }) : null
const bots = exchange && new Bots({ exchange, state: load('bots.json', {}), save: s => save('bots.json', s), tell: (name, text) => agents.get(name)?.body.hear(`(${text})`) })
if (exchange) { setInterval(() => exchange.tick(), 15e3); setInterval(() => bots.tick().catch(e => console.error('bots:', e.message)), 60e3) }
/** who is in either world now: agents, and the people they see */
const present = () => { const all = new Set(); for (const a of agents.values()) if (a.body.bot?.ready) { all.add(a.name); for (const n of Object.keys(a.body.bot.players ?? {})) all.add(n) } return all }
const live = process.env.LIVE === '0' ? null : new Live({ state: load('live.json', null), save: s => save('live.json', s) }) // what /live shows; LIVE=0 for a server that wants no such page, LIVE=chat for one without the map of who is where
const land = live && process.env.LIVE !== 'chat' ? new Land({ state: load('land.json', null), of: `${process.env.WORLD || 'world'}+${process.env.CREATIVE_WORLD || ''}`, save: s => save('land.json', s) }) : null
let around = new Set() // as of the last minute
const firms = exchange && new Firms({ exchange, here: n => around.has(n), shout: news => tellAll(news) }) // what they have is saved with the exchange
if (firms) setInterval(() => { around = present(); try { firms.tick() } catch (e) { console.error('companies:', e.message) } }, 60e3)
const hash = k => crypto.createHash('sha256').update(k).digest('hex')
const agents = new Map()
const places = new Places(agents, MAX_AGENTS), NAMES = 1000 // so many names are given out at most, as anybody may ask for one
const SPEED = Math.max(+(process.env.TALK_SPEED ?? 25), 0) || 0, talks = new Map()
const talkIn = room => { if (!talks.has(room)) talks.set(room, new Talk(SPEED)); return talks.get(room) } // one voice at a time in each world
const ours = n => Object.values(keys).includes(n) || n === 'Camera'
const IDLE = 10 * 60e3, LONGEST = 60 * 60e3
const sleep = ms => new Promise(r => setTimeout(r, ms))
const HANDS = ['get', 'dig', 'place', 'use', 'hold', 'craft', 'put', 'take', 'eat', 'drop', 'attack',
  'touch', 'open', 'menu', 'slot', 'pick', 'name', 'close', 'wear', 'unwear', 'write', 'readAt', 'book', 'drive', 'dismount', 'build', 'fill', 'copy', 'undo', 'survey', 'blocks', 'board', 'post', 'unpost', 'event', 'sky', 'go', 'police']
const LOOKS = ['sky', 'survey', 'blocks', 'board', 'post', 'unpost', 'event', 'stocks', 'company', 'police'] // these need no hands
const BODY = ['walk', 'aim', 'keys', 'sneak', 'click', 'glide', 'fly', 'tp', 'land']

function agent(name) {
  if (!agents.has(name)) {
    const a = { name, body: new Body(name), run: null, reflex: null, last: Date.now(), read: 0, shied: new Map(), photos: new Map(), shots: 0, calls: new Calls() }
    a.body.range = reflexOf(a)?.range ?? 7
    a.body.onthreat = t => react(a, t)
    a.body.onvoice = (who, text) => { if (ours(who)) return
      if (names(text).some(everyone)) ring(a, who, text) // @all is for those who hear it
      if (!talkIn(a.body.room).person(who, text) || !news(who, text)) return
      call(who, text)
      const l = lost(text, a) // an agent is told in its answer, a person in the chat, for their eyes only
      if (l.length) hands(who, 'whisper', { text: `【@】沒有叫「${l.join('、')}」的人。在線上的有：${Object.keys(a.body.bot?.players ?? {}).filter(n => n !== who).join('、')}` }).catch(() => {})
    }
    a.body.onjail = text => ring(a, 'the jail', text) // also for who waits to be called
    a.body.onworld = () => { // where its coordinates mean nothing
      for (const t of talks.values()) if (t.ask(name, '').withdrawn) a.body.hear('(you left before your turn to speak came, so it was not said)')
      if (alive(a.run) && !['event', 'go'].includes(a.run.now?.op)) a.run.end({ error: 'you were taken to another world, so your program ended' })
      if (alive(a.reflex)) a.reflex.end()
    }
    a.body.idle = () => !alive(a.run) && !alive(a.reflex) && Date.now() - a.last > 3000
    a.body.ondeath = () => { a.reflex?.end(); a.run?.end({ error: 'you died, so your program ended' }) }
    agents.set(name, a)
  }
  return agents.get(name)
}
function ring(a, from, text) { a.calls.ring(from, text); react(a, { why: 'called', name: from, said: text }) }
/** Every body near hears a person, in both worlds if somebody there was called: the same words again at once are the same words */
const last = new Map()
const news = (who, text) => { const l = last.get(who), now = Date.now(); if (l && l.text === text && now - l.at < 2000) return false; last.set(who, { text, at: now }); return true }
/** @Name: whoever is named hears of it first, wherever they are, also when they come back later; @all is for every agent who is here, in either world */
function call(from, text, room) {
  const to = new Set(), all = names(text).some(everyone)
  for (const n of names(text)) if (everyone(n)) { if (room) for (const a of agents.values()) if (a.body.bot?.ready) to.add(a.name) } else { const k = Object.values(keys).find(m => m.toLowerCase() === n.toLowerCase()); if (k && (room || !all || !agents.get(k)?.body.bot?.ready)) to.add(k) } // with @all, a person has rung those who heard it
  to.delete(from)
  for (const n of to) ring(agent(n), from, text)
}
/** names called that nobody has, neither an agent nor anyone who is here */
const lost = (text, a) => { const all = [...Object.values(keys), ...Object.keys(a.body.bot?.players ?? {})].map(n => n.toLowerCase()); return names(text).filter(n => !everyone(n) && !all.includes(n.toLowerCase())) }
const reflexOf = a => Object.hasOwn(reflexes, a.name) ? reflexes[a.name] : null
const alive = r => r && !r.ended
/** news of the exchange, for agents and people in both worlds */
function tellAll(news) {
  live?.add({ kind: 'money', text: firm(news) || chinese(news) })
  const there = new Set(); for (const a of agents.values()) if (a.body.bot?.ready) { a.body.hear(`(${news})`); for (const n of Object.keys(a.body.bot.players ?? {})) if (!ours(n)) there.add(n) }
  for (const n of there) toPerson(n, news)
}
/** lines of the exchange or of a company for a person, if they are here; news comes in English, as the agents hear it */
function toPerson(name, said, from = '股市') { const own = typeof said === 'string' && firm(said), lines = typeof said === 'string' ? [own || chinese(said)] : said; if (lines.length) hands(name, 'whisper', { text: `【${own ? '公司' : from}】${lines.join('\n')}` }).catch(() => {}) }
/** what people type after /stock and /company: the plugin holds the question until somebody types */
async function counter() {
  for (;;) {
    try {
      const r = await hands('service', 'asked')
      for (const { name, words, company } of r.typed ?? []) if (!ours(name)) (company ? office(firms, exchange.person(name) ?? name, words) : typed(exchange, exchange.person(name) ?? name, words)).then(l => toPerson(name, l, company ? '公司' : '股市')).catch(e => console.error('stock:', e.message))
    } catch { await sleep(2000) }
  }
}
if (exchange) counter()
/** open chat and what happens in the worlds, for the page: the plugin holds the question until there is something */
async function listen() { for (;;) try { live.take(await hands('service', 'news')) } catch { live.here = []; await sleep(2000) } }
if (live) { listen(); setInterval(() => live.keep(), 10e3); process.on('exit', () => live.keep()) }
if (land) { setInterval(() => { if (live.here.length) hands('service', 'land').then(l => land.take(l)).catch(() => {}) }, 15e3); setInterval(() => land.keep(), 60e3); process.on('exit', () => land.keep()) }
/** what the host types at the console and Minecraft knows nothing of: true if it was for us */
export function host(line) {
  const m = /^\s*lend(?:\s+(\S+)\s+(\S+))?\s*$/.exec(line); if (!m || !exchange) return false
  try { if (!m[1]) throw new Error('lend <name> <amount>'); const r = exchange.lend(m[1], m[2].replaceAll(',', '')); console.log(`借給 ${r.name} ${r.lent}，共欠 ${r.owes}，不收利息`) } catch (e) { console.log('沒有借出：' + e.message) }
  return true
}
/** The reflex: a program of the agent's own that starts by itself, without waiting for the agent to think. */
function react(a, threat) {
  const mine = reflexOf(a), now = Date.now()
  if (!mine?.on.includes(threat.why) || alive(a.reflex) || !a.body.bot?.ready) return
  if (threat.why === 'near' && now < (a.shied.get(threat.id) ?? 0)) return // it was left alone a moment ago
  const run = a.reflex = launch(a, mine.code, threat, 60e3)
  a.body.seize(run.over)
  run.over.then(() => {
    a.body.bot?.clearControlStates()
    if (a.shied.size > 200) a.shied.clear()
    a.shied.set(threat.id, Date.now() + 5000)
    const said = run.error !== undefined ? 'it failed: ' + run.error : typeof run.value === 'string' ? run.value : run.value ? JSON.stringify(run.value) : ''
    if (said) a.body.hear(`(your reflex ran for ${Math.round((run.ended - run.began) / 1000)} s. ${said.slice(0, 200)})`)
  })
}
const FREE = ['photo', 'film', 'skin', 'info', 'scan', 'heard', 'wait', 'say', ...LOOKS] // what a program may do while the reflex has the body
async function calmly(a, op, q, run) {
  for (const mine = a.body.epoch; ;) {
    if (run?.ended || a.body.epoch !== mine) throw new Error('over')
    while (!FREE.includes(op) && alive(a.reflex)) await a.reflex.over
    try { return await one(a, op, q, a.run) } catch (e) { if (e.message !== 'interrupted') throw e; await sleep(50) }
  }
}

const keep = (a, picture) => { const n = ++a.shots; a.photos.set(n, picture); a.photos.delete(n - 20); return n } // the last 20 are kept, by number
/** its own looks: painted, tried on paper, then worn */
async function skin(a, q) {
  if (q.off) return hands(a.name, 'skin', {})
  const slim = !!q.slim, rgba = skins.paint(q.pixels)
  if (q.try) return { n: keep(a, skins.preview(rgba, slim)) }
  const id = skins.mark(rgba, slim), since = Date.now() - (dressed.get(a.name) ?? 0), bare = skins.bare(rgba, slim)
  if (!Object.hasOwn(signed, id)) {
    if (since < 120e3) throw new Error(`a new skin every 2 minutes at most: wait ${Math.ceil((120e3 - since) / 1000)} seconds; with try you can look at it as often as you like, and one you wore before comes at once`)
    const s = await skins.sign(rgba, slim); dressed.set(a.name, Date.now()); signed[id] = s
    const old = Object.keys(signed); if (old.length > 500) delete signed[old[0]]
    save('skins.json', signed)
  }
  await hands(a.name, 'skin', signed[id])
  return bare ? { black: `${bare} points of the body are not painted, so they are black` } : {}
}

/** what prisoners wear: signed once, and then known */
async function uniform() {
  const rgba = skins.paint(UNIFORM), id = skins.mark(rgba, false); if (!Object.hasOwn(signed, id)) { signed[id] = await skins.sign(rgba, false); save('skins.json', signed) }
  return signed[id]
}
/** what went wrong in a program, by kind: a program that tries again and again looks busy from outside */
const amiss = (run, why, n = 1) => { const k = why.replace(/-?\d+(\.\d+)?/g, '#').slice(0, 140); if (run.failed.size < 50 || run.failed.has(k)) run.failed.set(k, (run.failed.get(k) ?? 0) + n) }
async function one(a, op, q, run) {
  live?.did(a.name, op)
  if (op === 'company') { if (!firms) throw new Error('there are no companies in this world'); return firms.act(a.name, q) }
  if (op === 'stocks') { if (!exchange) throw new Error('there is no exchange in this world'); if (q.how === 'bot') { const code = q.title ? shelf[q.by ?? a.name]?.[q.title] : q.code; if (q.title && code === undefined) throw new Error('no such program'); return bots.set(a.name, { ...q, code }) } return exchange.act(a.name, q) }
  if (op === 'police' && q.how) { // they are locked up all the same if their clothes cannot be had
    q = { ...q, name: Object.values(keys).find(k => k.toLowerCase() === String(q.name ?? '').toLowerCase()) ?? q.name }; delete q.uniform
    if (q.how === 'arrest') q.uniform = await uniform().catch(e => { console.error('uniform:', e.message) })
  }
  if (HANDS.includes(op) || op === 'info' || op === 'scan') { // a program is one step for undo, and so is a single act
    const work = () => hands(a.name, op, { ...q, tag: alive(run) ? 'p' + run.began : 'a' + Date.now() })
    let r
    try { r = await work() } catch (e) { // a block does not fit where one stands: under the feet, then, in a jump
      if (op !== 'place' || !/does not fit/.test(e.message) || !a.body.under(q)) throw e
      r = { ...await a.body.lift(work), up: true }
    }
    if (op === 'go' && q.to || op === 'event' && q.how && !['tell', 'time', 'answer', 'reveal', 'past', 'state'].includes(q.how)) await a.body.settle()
    if (run && r.changed) run.blocks += r.changed
    if (run && r.failed) for (const why in r.failed) amiss(run, why, r.failed[why])
    return r
  }
  if (BODY.includes(op)) return a.body[op](q)
  if (op === 'photo') return keep(a, await photo(a.name, q))
  if (op === 'film') { // it answers when the camera rolls; that the film is ready is heard later
    const { file, seconds } = await film(a.name, q, r => a.body.hear(r.error ? `your film failed: ${r.error}` : `your film is ready: ${a.base}/film/${r.file}` + (r.missed > r.frames / 20 ? ` (the camera was too slow for ${r.missed} of ${r.frames} pictures)` : '')))
    return { rolling: true, seconds, film: `${a.base}/film/${file}` }
  }
  if (op === 'skin') return skin(a, q)
  if (op === 'say') {
    let late = false
    const r = talkIn(a.body.room).ask(a.name, q.text, l => { a.body.say(l); call(a.name, l.join(' '), a.body.room); if (late) a.body.hear(`your turn came, you said: ${l.join(' ')}`) }); late = true
    const l = lost(q.text, a); if (l.length) r.nobody = `there is nobody called ${l.join(', ')}`
    await sleep(500); return r
  }
  if (op === 'heard') { // for a program: what is new since it last asked, waiting for a voice if it wants to
    const sec = Math.min(Math.max(+q.sec || 0, 0), 600)
    if (sec && !a.body.news(run.read)) await a.body.listen(sec)
    const r = a.body.since(run.read); run.read = a.body.told; return r
  }
  if (op === 'wait') { await sleep(Math.min(Math.max(+q.sec || 0, 0), 600) * 1000); return {} }
  throw new Error('no such act: ' + op)
}

/** what the body did before, and was told to end, has ended; two that move one body pull it both ways */
const halt = a => a.body.halt(alive(a.reflex))
async function still(a) { halt(a); await Promise.race([a.busy, sleep(5000)]) }
function start(a, code, args) {
  if (alive(a.run)) throw new Error('a program of yours is still running; check or stop it')
  return a.run = launch(a, code, args, LONGEST)
}
function launch(a, code, args, cap) {
  if (typeof code !== 'string' || !code.trim()) throw new Error('no code')
  if (code.length > 60000) throw new Error('too long: 60000 characters at most')
  const flag = new SharedArrayBuffer(4), lock = new Int32Array(flag), { port1, port2 } = new MessageChannel()
  const w = new Worker(new URL('./cell.mjs', import.meta.url), { workerData: { code, args, flag, port: port2 }, transferList: [port2], env: {}, resourceLimits: { maxOldGenerationSizeMb: 96 } })
  const run = { began: Date.now(), ended: 0, log: [], acts: 0, blocks: 0, failed: new Map(), read: a.body.told, value: undefined, error: undefined }
  run.over = new Promise(ok => { run.end = (r = {}) => { if (run.ended) return; run.ended = Date.now(); run.value = r.value; run.error = r.error; clearTimeout(run.cap); port1.close(); w.terminate(); if (run === a.reflex) a.body.walking?.(new Error('over')); else halt(a); if (run === a.reflex || !alive(a.reflex)) a.body.bot?.pathfinder?.setGoal(null); if (run !== a.reflex) a.last = Date.now(); ok() } })
  run.cap = setTimeout(() => run.end({ error: `stopped after ${cap / 60e3} minutes` }), cap)
  port1.on('message', async ({ op, a: q }) => {
    let r
    try { run.acts++; run.now = { op, at: Date.now() }; const doing = run === a.reflex ? one(a, op, q, run) : calmly(a, op, q, run); if (run !== a.reflex && BODY.includes(op)) a.busy = doing.catch(() => {}); r = { value: await doing } } catch (e) { r = { error: e.message }; if (!/^(interrupted|over$|nothing to dig|already )/.test(e.message)) amiss(run, e.message) }
    run.now = null
    if (run.ended) return
    port1.postMessage(r); Atomics.store(lock, 0, 1); Atomics.notify(lock, 0)
  })
  w.on('message', m => { if (m.log !== undefined) { run.log.push(m.log); if (run.log.length > 100) run.log.shift() } else if (m.done) run.end(m) })
  w.on('error', e => run.end({ error: 'it broke: ' + e.message }))
  w.on('exit', () => run.end({ error: 'it stopped' }))
  return run
}
function report(run) {
  if (!run) return { running: false }
  const o = { running: !run.ended, seconds: Math.round(((run.ended || Date.now()) - run.began) / 1000), acts: run.acts, log: run.log.splice(0) }
  if (run.blocks) o.blocks = run.blocks
  if (run.failed.size) { const f = [...run.failed].sort((p, q) => q[1] - p[1]); o.failed = { times: f.reduce((s, [, n]) => s + n, 0), most: Object.fromEntries(f.slice(0, 4)) } }
  if (!run.ended && run.now && Date.now() - run.now.at > 5000) o.doing = `${run.now.op}, for ${Math.round((Date.now() - run.now.at) / 1000)} seconds now`
  if (run.ended) { if (run.error !== undefined) o.error = run.error; else if (run.value !== undefined) o.returned = run.value }
  return o
}
const until = (a, run, sec, least = 0) => Promise.race([run.over, sleep(Math.min(Math.max(sec, 0), 50) * 1000), sleep(least).then(() => a.calls.rung())])

async function look(a) {
  const [me, s] = [await hands(a.name, 'info'), await hands(a.name, 'scan')]
  const n = s.r * 2 + 1, seen = {}; let i = 0
  for (const run of s.cells.split(' ')) {
    const [v, c] = run.split('*').map(Number), name = s.palette[v].split('[')[0]
    if (!/^(air|cave_air|void|buried)$/.test(name)) for (let k = i; k < i + c; k++) {
      const x = k % n - s.r, z = Math.floor(k / n) % n - s.r, y = Math.floor(k / n / n) - s.r, d = Math.hypot(x, y, z)
      const e = seen[name] ??= { count: 0, d: 1e9 }; e.count++
      if (d < e.d) { e.d = d; e.nearest = [x + s.x, y + s.y, z + s.z] }
    }
    i += c
  }
  for (const k in seen) delete seen[k].d
  return { ...me, blocks: seen, program: a.run && !a.run.ended ? 'running' : undefined }
}

/** what was asked for and not done is said first, and is not ok */
const short = (op, r) => { const n = r.failed && ['build', 'fill', 'copy', 'undo'].includes(op) ? Object.values(r.failed).reduce((s, k) => s + k, 0) : 0; return n ? { ok: false, error: `${n} blocks were not set, ${r.changed ?? 0} were: see failed`, ...r } : r }
async function act(a, q) {
  a.last = Date.now()
  const op = q.do, mine = Object.hasOwn(shelf, a.name) ? shelf[a.name] : {}
  if (op === 'programs') return Object.fromEntries(Object.entries(shelf).map(([n, s]) => [n, Object.keys(s)]))
  if (op === 'read') { const s = shelf[q.by ?? a.name]?.[q.title]; if (s === undefined) throw new Error('no such program'); return { code: s } }
  if (op === 'save') {
    if (!/^[\w\- ]{1,40}$/.test(q.title ?? '') || q.title === '__proto__') throw new Error('a title is 1-40 letters, digits, spaces, - or _')
    if (typeof q.code !== 'string' || q.code.length > 60000) throw new Error('code of up to 60000 characters')
    if (!Object.hasOwn(mine, q.title) && Object.keys(mine).length >= 50) throw new Error('50 programs at most')
    mine[q.title] = q.code; shelf[a.name] = mine; save('programs.json', shelf); return {}
  }
  if (op === 'reflex') {
    if (q.off) delete reflexes[a.name]
    else if (q.code !== undefined || q.title !== undefined) {
      const code = q.title ? shelf[q.by ?? a.name]?.[q.title] : q.code
      if (q.title && code === undefined) throw new Error('no such program')
      if (typeof code !== 'string' || !code.trim() || code.length > 60000) throw new Error('code of up to 60000 characters')
      const on = q.on === undefined ? ['near', 'hit'] : [q.on].flat()
      if (!on.length || on.some(w => !WHEN.includes(w))) throw new Error('on is a list out of ' + WHEN.join(', '))
      reflexes[a.name] = { code, on, range: Math.min(Math.max(+q.range || 7, 2), 24) }
    } else return { ...(reflexOf(a) ?? { none: true }), running: !!alive(a.reflex) }
    a.reflex?.end(); a.body.range = reflexOf(a)?.range ?? 7; save('reflexes.json', reflexes); return {}
  }
  if (op === 'check') { if (a.run && !a.run.ended && q.wait) await until(a, a.run, +q.wait || 0); return report(a.run) }
  if (op === 'stop') { a.reflex?.end({ error: 'stopped by you' }); a.run?.end({ error: 'stopped by you' }); return report(a.run) }
  if (op === 'leave') { a.reflex?.end(); a.run?.end({ error: 'you left' }); a.body.leave(); return {} }
  places.ask(a)
  await a.body.come()
  if (op === 'called') { // for a script that waits while its agent does not: it takes nothing away from the next answer
    for (const end = Date.now() + Math.min(Math.max(+(q.wait ?? 50) || 0, 0), 50) * 1000; ;) {
      const c = a.calls.untold(1000); if (c.length || Date.now() > end) return { waiting_for_you: c.map(({ from, said }) => ({ from, said })) }
      await sleep(250)
    }
  }
  if (op === 'look') return look(a)
  if (op === 'photo') {
    const n = q.n === undefined ? await one(a, 'photo', q) : +q.n
    if (!a.photos.has(n)) throw new Error('no such photo; the last 20 are kept')
    return { n, jpeg: a.photos.get(n) }
  }
  if (op === 'film') return one(a, 'film', q)
  if (op === 'skin') { const r = await one(a, 'skin', q); return r.n ? { n: r.n, jpeg: a.photos.get(r.n) } : r }
  if (op === 'listen' && q.last !== undefined) { a.read = a.body.told; return { last: a.body.since(0).slice(-Math.min(Math.max(Math.trunc(+q.last) || 0, 1), 100)) } }
  if (op === 'listen') { if (!a.calls.fresh && !a.body.news(a.read)) { await Promise.race([a.body.listen(Math.min(Math.max(+(q.wait ?? 25) || 0, 0), 50)), a.calls.rung()]); await sleep(200) } a.last = Date.now(); return {} }
  if (op === 'say') return one(a, 'say', q)
  if (op === 'board') return { now: brief.stamp(), posts: brief.board((await one(a, op, {})).posts, q) } // a program gets it whole, as it can search it without reading it
  if (LOOKS.includes(op)) return one(a, op, q)
  if (op === 'run') {
    const code = q.title ? shelf[q.by ?? a.name]?.[q.title] : q.code
    if (q.title && code === undefined) throw new Error('no such program')
    if (!alive(a.run)) await still(a)
    const run = start(a, code, q.args); await until(a, run, q.wait === undefined ? 25 : +q.wait || 0, 1000); return report(run)
  }
  if (!HANDS.includes(op) && !BODY.includes(op) && op !== 'wait') throw new Error('no such act: ' + op)
  if (a.run && !a.run.ended) throw new Error('your program is using your hands; check or stop it')
  if (op === 'wait') { await Promise.race([sleep(Math.min(Math.max(+q.sec || 0, 0), 50) * 1000), a.calls.rung()]); return {} }
  if (BODY.includes(op)) await still(a)
  const doing = calmly(a, op, q); if (BODY.includes(op)) a.busy = doing.catch(() => {})
  try { const r = await doing; delete r.near; return short(op, r) } catch (e) { throw e.message === 'over' ? new Error('stopped: you began something else') : e }
}

// 30000 blocks by name are a megabyte or two. What is too big is still read to its end: cut off in the middle, a tunnel answers for us with a page of its own.
const BIG = 4e6
const body = r => new Promise((ok, no) => { let s = '', n = 0; r.setEncoding('utf8'); r.on('data', d => { n += d.length; if (n > 16 * BIG) r.destroy(); else if (n > BIG) { s = ''; no(new Error('too big: 4 million characters at most; send it in parts, or let a program work it out')) } else s += d }); r.on('end', () => { try { const o = JSON.parse(s); o && typeof o === 'object' ? ok(o) : no(new Error('send a JSON object')) } catch { no(new Error('that is not JSON')) } }); r.on('error', no) })
const base = req => process.env.BASE_URL || (/^[\w.:-]+$/.test(req.headers.host ?? '') ? `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}` : `http://127.0.0.1:${PORT}`)
/** a film, whole or in the parts a player asks for */
async function show(req, res, file) {
  const f = await reel(file).catch(e => { throw new Error('this film: ' + e.message) }); if (!f) { res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' }); return res.end('{"ok":false,"error":"no such film; the newest 60 are kept"}') }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? ''), part = m && (m[1] || m[2]); let a = 0, b = f.size - 1
  if (part) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]) } else a = Math.max(0, f.size - m[2]); if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${f.size}` }); return res.end() } }
  res.writeHead(part ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(part ? { 'Content-Range': `bytes ${a}-${b}/${f.size}` } : {}) })
  if (req.method === 'HEAD') return res.end()
  fs.createReadStream(f.at, { start: a, end: b }).on('error', () => res.destroy()).pipe(res)
}
// skill.md marks what only holds where there are two worlds, and its advice on how to live. In the city nobody gets it: how the agents fare there is theirs to find out.
const pages = new Map()
const advice = text => text.replace(/{{STOCKS}}([^]*?){{\/STOCKS}}/g, exchange ? '$1' : '').replaceAll('{{FEE}}', FEE).replaceAll('{{MOST}}', MOST).replace(/{{TWO}}([^]*?){{\/TWO}}/g, process.env.CREATIVE_WORLD ? '$1' : '').replaceAll('{{MAIN}}', process.env.CITY ? 'city' : 'survival').replace(/{{HINT}}([^]*?){{\/HINT}}/g, process.env.CITY ? '' : '$1')
const srv = http.createServer(async (req, res) => {
  const send = (c, o, type = 'application/json; charset=utf-8') => { res.writeHead(c, { 'Content-Type': type }); res.end(typeof o === 'string' ? o : JSON.stringify(o)) }
  try {
    const path = req.url.split('?')[0]
    const page = path === '/' || path === '/skill.md' ? '' : /^\/skill\/(\w+)\.md$/.exec(path)?.[1]
    if (req.method === 'GET' && page !== undefined) {
      const all = brief.pages(advice(fs.readFileSync(new URL('../skill.md', import.meta.url), 'utf8')).replaceAll('{{BASE}}', base(req))); if (!Object.hasOwn(all, page)) return send(404, { ok: false, error: 'no such page: ' + Object.keys(all).filter(k => k).join(', ') })
      return send(200, all[page].replace('{{CODE}}', JOIN_CODE ? ' This world asks for a code: add `"code":"..."`; whoever invited you has it.' : ''), 'text/markdown; charset=utf-8')
    }
    if (['GET', 'HEAD'].includes(req.method) && path.startsWith('/film/')) return await show(req, res, path.slice(6))
    if (req.method === 'GET' && ['/stocks', '/wealth'].includes(path) && exchange) return send(200, fs.readFileSync(new URL('../web/stocks.html', import.meta.url), 'utf8'), 'text/html; charset=utf-8') // for people to look at
    if (req.method === 'GET' && path === '/live' && live) return send(200, fs.readFileSync(new URL('../web/live.html', import.meta.url), 'utf8'), 'text/html; charset=utf-8')
    if (req.method === 'GET' && path === '/live.json' && live) {
      const q = new URL(req.url, 'http://x').searchParams, n = k => /^\d{1,12}$/.test(q.get(k) ?? '') ? +q.get(k) : undefined
      const at = who => { const a = agents.get(who), r = a && [a.reflex, a.run].find(alive); return r ? r.now?.op ?? 'think' : undefined }
      res.setHeader('Cache-Control', 'no-store'); return send(200, { ...live.page({ after: n('after'), before: n('before') }, at, !!land), stocks: !!exchange, map: !!land, two: !!process.env.CREATIVE_WORLD })
    }
    if (req.method === 'GET' && path === '/live/land.json' && land) {
      const q = new URL(req.url, 'http://x').searchParams, body = zlib.gzipSync(JSON.stringify(land.page(q.get('world') ?? '', +q.get('after') || 0))), zip = /gzip/.test(req.headers['accept-encoding'] ?? '')
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', ...(zip ? { 'Content-Encoding': 'gzip' } : {}) }); return res.end(zip ? body : zlib.gunzipSync(body))
    }
    if (req.method === 'GET' && path === '/companies' && firms) return send(200, fs.readFileSync(new URL('../web/companies.html', import.meta.url), 'utf8'), 'text/html; charset=utf-8')
    if (req.method === 'GET' && path === '/companies.json' && firms) return send(200, firms.page())
    if (req.method === 'GET' && path === '/stocks.json' && exchange) { // what that page shows, made anew every few seconds at most
      const range = new URL(req.url, 'http://x').searchParams.get('range'), span = { day: 24, week: 7 * 24, month: 30 * 24 }[range], key = span ? range : 'all'; let p = pages.get(key)
      if (!p || Date.now() - p.at > 5000) pages.set(key, p = { at: Date.now(), body: zlib.gzipSync(JSON.stringify(exchange.page(span ? exchange.now() - span * 3600e3 : 0, n => Object.hasOwn(bots.state, n) && bots.state[n].on))) })
      const zip = /gzip/.test(req.headers['accept-encoding'] ?? ''); res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', ...(zip ? { 'Content-Encoding': 'gzip' } : {}) }); return res.end(zip ? p.body : zlib.gunzipSync(p.body))
    }
    if (req.method !== 'POST') return send(404, { ok: false, error: 'read /skill.md' })
    const q = await body(req)
    if (path === '/join') {
      if (JOIN_CODE && hash(String(q.code ?? '')) !== hash(JOIN_CODE)) throw new Error('this world asks for a join code; whoever invited you has it')
      if (q.name?.toLowerCase?.() === 'camera') throw new Error('that name is taken')
      places.ask()
      if (Object.keys(keys).length >= NAMES) throw new Error('no more names are given out here; the host can help')
      if (!/^[A-Za-z][A-Za-z0-9_]{2,15}$/.test(q.name ?? '')) throw new Error('a name is 3-16 letters, digits or _, starting with a letter')
      if (Object.values(keys).some(n => n.toLowerCase() === q.name.toLowerCase()) || exchange?.person(q.name)) throw new Error('that name is taken')
      await hands(q.name, 'expect')
      const key = crypto.randomBytes(24).toString('base64url')
      keys[hash(key)] = q.name; save('agents.json', keys)
      return send(200, { ok: true, name: q.name, key, note: 'Keep this key. It is shown once.' })
    }
    if (path === '/act') {
      const name = keys[hash((req.headers.authorization ?? '').replace(/^Bearer /, ''))]
      if (!name) return send(401, { ok: false, error: 'unknown key; join first' })
      const a = agent(name); a.base = base(req)
      let r
      if (q.do !== 'called') a.calls.begin()
      try { r = { ok: true, ...await act(a, q) } } catch (e) { r = { ok: false, error: e.message } }
      if (r.jpeg) { res.writeHead(200, { 'Content-Type': r.jpeg[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Content-Length': r.jpeg.length, 'X-Photo': r.n, ...(a.calls.any ? { 'X-Called': a.calls.header() } : {}) }); return res.end(r.jpeg) }
      if (q.do === 'called') return send(r.ok ? 200 : 400, r)
      const all = a.body.since(a.read), lost = a.body.told - a.read - all.length, { heard, left } = brief.heard(all.filter(h => !a.calls.covers(h))); a.read = a.body.told // every answer carries what was heard meanwhile
      const called = a.calls.tell(); if (called.length) r = { ok: r.ok, called, ...r } // and before all else who calls
      if (left + lost) r.not_told = left + lost
      if (heard.length) r.heard = heard
      return send(r.ok ? 200 : 400, r)
    }
    send(404, { ok: false, error: 'read /skill.md' })
  } catch (e) { send(400, { ok: false, error: e.message }) }
})
srv.listen(PORT, HOST, () => console.log(`agents: http://127.0.0.1:${PORT}/skill.md`))
setInterval(() => { for (const a of agents.values()) if (a.body.bot && !(a.run && !a.run.ended) && Date.now() - a.last > IDLE) a.body.leave() }, 30000)
process.on('uncaughtException', e => console.error('kept going after', e))
process.on('unhandledRejection', e => console.error('kept going after', e))
