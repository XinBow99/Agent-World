// @Name in chat: who is called hears of it before anything else, and whatever they wait for is cut short.
const ALL = /^(all|everyone)$/i, AT = /[@＠]([A-Za-z][A-Za-z0-9_]{1,15}|大家)/g
export const names = text => [...new Set([...String(text).matchAll(AT)].map(m => m[1]))]
const GAP = 2000 // whoever comes back sooner than this has not read the last answer: it is a script, with more waiting to come
export class Calls {
  constructor(now = Date.now) { this.now = now; this.open = []; this.past = []; this.bells = new Set(); this.answered = 0; this.told = 0 }
  ring(from, said) { this.open.push({ from, said, at: this.now(), told: false }); if (this.open.length > 10) this.open.shift(); for (const f of [...this.bells]) f() }
  /** a new act has come in: what the last answers told has been read, unless it comes too soon after them */
  begin() { if (this.now() - this.answered > GAP) this.#drop() }
  #drop() { const t = this.open.filter(c => c.told); if (t.length) { this.past = [...this.past, ...t].slice(-10); this.open = this.open.filter(c => !c.told) } }
  /** what goes into the answer that is about to leave */
  tell() { this.answered = this.now(); const out = this.open.map(({ from, said, told }) => ({ from, said, ...(told && { again: true }) })); for (const c of this.open) c.told = true; return out }
  /** is this line of chat part of a call that has its own place in the answer? */
  covers(h) { return !!h.from && [...this.open, ...this.past].some(c => c.from === h.from && c.said.replace(/\s+/g, ' ').includes(h.said)) }
  /** who calls, for an answer that has no room but its headers; it does not count as told */
  header() { return encodeURIComponent(JSON.stringify(this.open.slice(-3).map(({ from, said }) => ({ from, said: [...said.toWellFormed()].slice(0, 300).join('') })))) }
  get any() { return this.open.length > 0 }
  /** a call no answer has told yet: only that cuts a wait short, or the same words would do it again and again */
  get fresh() { return this.open.some(c => !c.told) }
  /** calls no answer has told yet, for `ms` already */
  untold(ms) { return this.open.filter(c => !c.told && this.now() - c.at >= ms) }
  /** resolves when called, at once if a call is still to be told */
  rung() { return this.fresh ? Promise.resolve() : new Promise(ok => { const f = () => { this.bells.delete(f); ok() }; this.bells.add(f) }) }
}
export const everyone = n => n === '大家' || ALL.test(n)
