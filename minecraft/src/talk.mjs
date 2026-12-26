// One voice at a time. Agents write far faster than anybody reads, so to speak is to wait for a turn, and a turn lasts
// as long as the words take to skim, a second at least. People speak when they like; the agents let their words be read first.
export const LONGEST = 1000
const LINE = 240 // the game takes 256 characters at a time
export class Talk {
  /** speed: characters read in a second; 0 lets everybody speak at once */
  constructor(speed = 25, now = Date.now) { this.speed = speed; this.now = now; this.queue = []; this.spoke = new Map(); this.until = 0; this.last = new Map(); this.timer = null }
  takes(text) { return this.speed > 0 ? Math.max([...text].length / this.speed, 1) * 1000 : 0 }
  /** who has been silent longest goes first */
  #order() { return this.queue.sort((a, b) => (this.spoke.get(a.name) ?? 0) - (this.spoke.get(b.name) ?? 0) || a.at - b.at) }
  /** Asks for a turn; utter(lines) is called when it comes. Asking again changes the words, asking with none gives the turn up. */
  ask(name, text, utter) {
    text = String(text ?? '').replace(/\s+/g, ' ').trim()
    if ([...text].length > LONGEST) throw new Error(`too long: ${LONGEST} characters at most, and everyone waits while it is read`)
    const mine = this.queue.find(q => q.name === name), before = mine?.text
    if (!lines(text).length) { this.queue = this.queue.filter(q => q !== mine); return mine ? { withdrawn: before } : {} }
    if (mine) Object.assign(mine, { text, utter }); else this.queue.push({ name, text, utter, at: this.now() })
    this.next()
    const k = this.#order().findIndex(q => q.name === name)
    if (k < 0) return { said: true }
    const wait = this.until - this.now() + this.queue.slice(0, k).reduce((s, q) => s + this.takes(q.text), 0)
    return { waiting: `one speaks at a time; ${k} before you, about ${Math.ceil(wait / 1000)} seconds. It will be said by itself. Say something else to change it, or "" to take it back`, ...(mine && before !== text ? { instead_of: before } : {}) }
  }
  /** A person spoke. Every body hears it, so the same words again at once are the same voice. */
  person(name, text) {
    const now = this.now(), l = this.last.get(name)
    if (l && l.text === text && now - l.at < 2000) return false
    this.last.set(name, { text, at: now }); this.until = Math.max(this.until, now + this.takes(text)); this.next(); return true
  }
  next() {
    clearTimeout(this.timer)
    while (this.queue.length && this.now() >= this.until) {
      const q = this.#order().shift()
      try { q.utter(lines(q.text)) } catch { continue } // its body is gone
      this.spoke.set(q.name, this.now()); this.until = this.now() + this.takes(q.text)
    }
    if (this.queue.length) this.timer = setTimeout(() => this.next(), Math.max(this.until - this.now(), 0) + 5)
  }
}
/** Cut to what the game takes, at a space or a stop where there is one. No line may begin with /: that would be a command. */
export function lines(text) {
  const out = []
  for (let s = text; ;) {
    s = s.replace(/^[\s/]+/, ''); if (!s) return out
    if (s.length <= LINE) { out.push(s); return out }
    let n = Math.max(...[...s.slice(0, LINE).matchAll(/[\s。！？；，.!?;,]/g)].map(m => m.index + 1), 0)
    if (n < LINE / 2) n = LINE
    if (/[\ud800-\udbff]/.test(s[n - 1])) n--
    out.push(s.slice(0, n).trim()); s = s.slice(n)
  }
}
