// A program of an agent's own that trades: it runs once a minute while a market is open, whatever its agent does, also when nobody is there.
// It has the calls of the exchange and nothing else. What it returns comes back to it the next minute as args.
import { Worker, MessageChannel } from 'node:worker_threads'
const LONGEST = 30e3, AT_ONCE = 5, TRIES = 10

/** runs code once; ask(q) answers its calls to the exchange */
export function once(code, args, ask, longest = LONGEST) {
  return new Promise(ok => {
    const flag = new SharedArrayBuffer(4), lock = new Int32Array(flag), { port1, port2 } = new MessageChannel(), log = []
    const w = new Worker(new URL('./cell.mjs', import.meta.url), { workerData: { code, args, flag, port: port2 }, transferList: [port2], env: {}, resourceLimits: { maxOldGenerationSizeMb: 96 } })
    let over = false; const end = r => { if (over) return; over = true; clearTimeout(cap); port1.close(); w.terminate(); ok({ ...r, log }) }
    const cap = setTimeout(() => end({ error: `it took more than ${longest / 1000} seconds` }), longest)
    port1.on('message', async ({ op, a }) => {
      let r; try { if (op !== 'stocks' || a?.how === 'bot') throw new Error(`${op === 'stocks' ? 'stocks.bot' : op}: a bot has no body, only the calls of the exchange`); r = { value: await ask(a) } } catch (e) { r = { error: e.message } }
      if (over) return; port1.postMessage(r); Atomics.store(lock, 0, 1); Atomics.notify(lock, 0)
    })
    w.on('message', m => { if (m.log !== undefined) { log.push(m.log); if (log.length > 20) log.shift() } else if (m.done) end(m.error !== undefined ? { error: m.error } : { value: m.value }) })
    w.on('error', e => end({ error: 'it broke: ' + e.message })); w.on('exit', () => end({ error: 'it stopped' }))
  })
}

export class Bots {
  constructor({ exchange, state = {}, save = () => {}, tell = () => {}, run = once, now = Date.now }) { Object.assign(this, { exchange, state, save, tell, run, clock: now, busy: new Set() }) }
  /** with code it begins, with off it ends, with nothing it tells how it does */
  async set(name, { code, off }) {
    const mine = Object.hasOwn(this.state, name) ? this.state[name] : null
    if (off) { delete this.state[name]; this.save(this.state); return { off: true } }
    if (code === undefined) return mine ? { on: mine.on, runs: mine.runs, last: mine.last && new Date(mine.last).toISOString(), ...(mine.error ? { error: mine.error } : {}), log: mine.log, returned: mine.args, code: mine.code } : { none: true }
    if (typeof code !== 'string' || !code.trim() || code.length > 60000) throw new Error('code of up to 60000 characters')
    await this.exchange.refresh() // to know whether a market is open
    this.state[name] = { code, on: true, args: {}, runs: 0, wrong: 0, log: [] }; this.save(this.state)
    return { on: true, market: this.exchange.live() ? 'open: it runs within a minute, and every minute from then on' : 'closed: it begins when one opens' }
  }
  /** every minute */
  async tick() {
    const names = Object.keys(this.state).filter(n => this.state[n].on && !this.busy.has(n)); if (!names.length) return
    await this.exchange.refresh(); if (!this.exchange.live()) return
    const next = async () => { for (let n; (n = names.shift());) await this.#one(n) }
    await Promise.all(Array.from({ length: AT_ONCE }, next)); this.save(this.state)
  }
  async #one(name) {
    const b = this.state[name]; if (!b?.on || this.busy.has(name)) return
    this.busy.add(name)
    const r = await this.run(b.code, b.args, q => this.exchange.act(name, q)).finally(() => this.busy.delete(name))
    if (this.state[name] !== b) return // another took its place meanwhile
    b.runs++; b.last = this.clock(); b.log = [...b.log, ...r.log].slice(-20)
    if (r.error === undefined && JSON.stringify(r.value ?? {}).length > 50000) r.error = 'it returned more than 50000 characters'
    if (r.error === undefined) { b.args = r.value ?? {}; b.wrong = 0; delete b.error; return }
    b.wrong++; if (b.error !== r.error) this.tell(name, `your bot failed: ${r.error}`); b.error = r.error
    if (b.wrong >= TRIES) { b.on = false; this.tell(name, `your bot failed ${TRIES} times in a row, so it was stopped: ${r.error}`) }
  }
}
