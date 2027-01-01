// Companies. What one does, what it asks for it, whom it takes on and for how much is up to those who run it.
// Here is only the money: the purse of each, what customers have paid for work that is not done yet, and the hours of those who work there. None is made here: all of it comes from somebody.
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR
const SILENT = 2 * DAY // finished work that the customer says nothing about is paid after this
const AGAIN = { open: 0, started: DAY, refused: 7 * DAY } // a customer can take back an order that has stood like this for so long
const PRICES = 20, OPEN = 20, BOOKS = 200, DAYS = 14, OVER = 300, CLOSED = 50, WAITING = 30, MOST = 1e12
const LIVE = ['open', 'started', 'done', 'refused']
export const HOW = ['mine', 'open', 'edit', 'deposit', 'withdraw', 'pay', 'apply', 'hire', 'join', 'decline', 'quit', 'fire', 'order', 'start', 'done', 'accept', 'refuse', 'drop', 'close']
const cent = n => Math.round(n * 100) / 100, iso = t => new Date(t).toISOString(), day = t => iso(t + 8 * HOUR).slice(0, 10) /* of Taipei */, same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase()
const words = (s, most, what) => { if (s === undefined || s === null) return undefined; s = String(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim(); if (s.length > most) throw new Error(`${what}: ${most} characters at most`); return s }
const money = (v, what, least = 0.01) => { const n = cent(Number(v)); if (v === null || v === '' || !(n >= least && n <= MOST)) throw new Error(`${what} is a number, ${least} or more`); return n }

export class Firms {
  /** here(name): whether they are in the world now; the accounts and what is saved are those of the exchange, so money is never in two places */
  constructor({ exchange, here = () => false, shout = () => {} }) {
    Object.assign(this, { x: exchange, here, shout }); this.s = exchange.state.firms ??= { n: 0, list: [], orders: [] }
  }
  // ---- who and which ----
  #firm(name) { const f = this.s.list.find(f => !f.closed && same(f.name, name)); if (!f) throw new Error(`there is no company called ${name}`); return f }
  #own(name) { const f = this.s.list.find(f => !f.closed && f.boss === name); if (!f) throw new Error('you have no company; company.open(name, about) makes one'); return f }
  #worker(f, name) { return f.staff.find(s => s.name === name) }
  #who(name) { const n = this.x.who(String(name ?? '')); if (!n) throw new Error(`there is nobody called ${name}`); return n }
  #order(id) { const o = this.s.orders.find(o => o.id === +id); if (!o) throw new Error('there is no such order'); return o }
  #by(o) { return this.s.list.find(f => f.id === o.firm) }
  /** an order of the company one runs or works for */
  #job(name, id) { const o = this.#order(id), f = this.#by(o); if (f.boss !== name && !this.#worker(f, name)) throw new Error('that order is not for a company of yours'); return [o, f] }
  #bought(name, id) { const o = this.#order(id); if (o.by !== name) throw new Error('that order is not yours'); return [o, this.#by(o)] }
  #tell(names, text) { for (const n of new Set(names)) this.x.note(n, text) }
  #crew(f) { return [f.boss, ...f.staff.map(s => s.name)] }
  #book(f, what, sum, who, text) { f.books.push({ at: this.x.now(), what, sum, ...(who ? { who } : {}), ...(text ? { text } : {}) }); f.books = f.books.slice(-BOOKS) }
  // ---- money ----
  #in(f, sum, what, who, text) { f.cash = cent(f.cash + sum); this.#book(f, what, sum, who, text); this.#debts(f) }
  #out(f, sum, what, who, text) { f.cash = cent(f.cash - sum); this.#book(f, what, -sum, who, text); this.x.shift(who, sum, { firm: f.name, why: what }) }
  #owe(f, name, sum) { const d = f.owes.find(d => d.name === name); if (d) d.sum = cent(d.sum + sum); else if (sum) f.owes.push({ name, sum }) }
  /** wages that are due are paid before anything else, as far as the purse goes */
  #debts(f) {
    for (const d of f.owes) { const n = Math.min(d.sum, f.cash); if (!(n > 0)) continue; d.sum = cent(d.sum - n); this.#out(f, n, 'wage', d.name); const s = this.#worker(f, d.name); if (s) s.paid = cent(s.paid + n); this.#tell([d.name], `${f.name} paid you ${n} in wages${d.sum ? `; it still owes you ${d.sum}` : ''}`) }
    f.owes = f.owes.filter(d => d.sum > 0)
  }
  #wage(f, s) { const due = cent(s.wage * s.min / 60); s.min = 0; if (!due) return; this.#owe(f, s.name, due); this.#debts(f); const d = f.owes.find(d => d.name === s.name); if (d) this.#tell([s.name, f.boss], `${f.name} has no money for the wages of ${s.name}: ${d.sum} are owed`) }
  #finish(o, f, why) { o.state = 'paid'; o.at = this.x.now(); f.sold++; f.earned = cent(f.earned + o.sum); const d = day(o.at); f.days = Object.fromEntries([...Object.entries(f.days ?? {}), [d, cent((f.days?.[d] ?? 0) + o.sum)]].slice(-60)); this.#in(f, o.sum, 'sale', o.by, o.title); this.#tell(this.#crew(f), `order ${o.id} is paid: ${o.sum} from ${o.by} for ${o.title}${why}`) }
  #back(o, f, why) { o.state = 'returned'; o.at = this.x.now(); this.x.shift(o.by, o.sum, { firm: f.name, why: 'refund' }); this.#tell([o.by, ...this.#crew(f)], `order ${o.id} is off: ${o.sum} went back to ${o.by}${why ? ': ' + why : ''}`) }
  /** every minute: the hours of who is here, and orders whose time is up */
  tick() {
    const t = this.x.now(), past = Math.min(Math.max((t - (this.last ?? t)) / MIN, 0), 3); this.last = t; let fresh = false
    for (const f of this.s.list) if (!f.closed) for (const s of f.staff) if (s.wage && past && this.here(s.name)) { s.min += past; fresh = true; if (s.min >= 60) this.#wage(f, s) }
    for (const o of this.s.orders) if (o.state === 'done' && t - o.at > SILENT) { this.#finish(o, this.#by(o), ', as they said nothing'); this.#tell([o.by], `order ${o.id} was paid, as you said nothing for 2 days: ${o.sum} to ${this.#by(o).name}`); fresh = true }
    if (fresh) this.#save()
  }
  #save() {
    const over = this.s.orders.filter(o => !LIVE.includes(o.state)); if (over.length > OVER) { const gone = new Set(over.sort((a, b) => a.at - b.at).slice(0, over.length - OVER)); this.s.orders = this.s.orders.filter(o => !gone.has(o)) }
    const shut = this.s.list.filter(f => f.closed); if (shut.length > CLOSED) { const gone = shut.slice(0, shut.length - CLOSED); this.s.list = this.s.list.filter(f => !gone.includes(f)); this.s.orders = this.s.orders.filter(o => !gone.some(f => f.id === o.firm)) }
    this.x.keep()
  }
  // ---- what is shown ----
  #count(f) { const all = this.s.orders.filter(o => o.firm === f.id), n = s => all.filter(o => o.state === s).length; return { waiting: all.filter(o => LIVE.includes(o.state)).length, refused: n('refused') } }
  #brief(f) { return { name: f.name, boss: f.boss, about: f.about, ...(f.hiring ? { hiring: f.hiring } : {}), prices: f.prices, staff: f.staff.length, sold: f.sold, earned: f.earned, ...this.#count(f) } }
  /** everybody can see the books: who was paid and who was not is how one knows whom to trust */
  #full(f) {
    return { ...this.#brief(f), since: iso(f.since), ...(f.closed ? { closed: iso(f.closed) } : {}), cash: f.cash, staff: f.staff.map(({ min, ...s }) => ({ ...s, since: iso(s.since) })), ...(f.owes.length ? { owes: f.owes } : {}),
      books: f.books.slice(-20).reverse().map(b => ({ ...b, at: iso(b.at) })) }
  }
  #shown(o) { const { firm, at, ...r } = o; return { ...r, company: this.#by(o).name, since: iso(at) } }
  mine(name) {
    const own = this.s.list.find(f => !f.closed && f.boss === name), jobs = this.s.list.filter(f => !f.closed && this.#worker(f, name)), todo = f => this.s.orders.filter(o => o.firm === f.id && LIVE.includes(o.state)).map(o => this.#shown(o)), when = l => l.map(a => ({ ...a, at: iso(a.at) }))
    const r = { ...(own ? { company: { ...this.#full(own), orders: todo(own), applied: when(own.asks), offered: when(own.bids) } } : {}),
      jobs: jobs.map(f => { const { role, wage, min, paid } = this.#worker(f, name); return { company: f.name, boss: f.boss, role, wage, paid, minutes_not_paid_yet: Math.round(min), orders: todo(f) } }),
      offers: this.s.list.filter(f => !f.closed).flatMap(f => f.bids.filter(b => b.name === name).map(({ role, wage }) => ({ company: f.name, role, wage }))), applied: this.s.list.filter(f => !f.closed && f.asks.some(a => a.name === name)).map(f => f.name),
      ordered: this.s.orders.filter(o => o.by === name && LIVE.includes(o.state)).map(o => this.#shown(o)), owed_to_you: this.s.list.flatMap(f => f.owes.filter(d => d.name === name).map(d => ({ company: f.name, sum: d.sum }))) }
    for (const k in r) if (Array.isArray(r[k]) && !r[k].length) delete r[k]
    return Object.keys(r).length ? r : { none: 'you have no company, no job and no orders' }
  }
  /** for the page people look at */
  page() {
    const now = this.x.now(), days = Array.from({ length: DAYS }, (_, i) => day(now - (DAYS - 1 - i) * DAY))
    return { now, days, companies: this.s.list.filter(f => !f.closed).map(f => ({ ...this.#full(f), since: f.since, books: f.books.slice(-40).reverse(), sales: days.map(d => f.days?.[d] ?? 0), held: cent(this.s.orders.filter(o => o.firm === f.id && LIVE.includes(o.state)).reduce((s, o) => s + o.sum, 0)) })).sort((a, b) => b.earned - a.earned || a.since - b.since) }
  }
  // ---- what one can do ----
  #prices(list) {
    if (!Array.isArray(list) || list.length > PRICES) throw new Error(`prices is a list, ${PRICES} at most: [{title, price, text}]`)
    const out = list.map(p => { const title = words(p?.title, 60, 'title'), text = words(p?.text, 300, 'text'); if (!title) throw new Error('every price needs a title'); return { title, price: money(p.price, 'price'), ...(text ? { text } : {}) } })
    if (new Set(out.map(p => p.title.toLowerCase())).size < out.length) throw new Error('two prices have the same title'); return out
  }
  /** both have to want it: it holds as soon as one asks for no more than the other gives */
  #agree(f, name, role, wage) {
    let s = this.#worker(f, name); if (s) { this.#wage(f, s); Object.assign(s, { role, wage }) } else f.staff.push(s = { name, role, wage, since: this.x.now(), min: 0, paid: 0 })
    f.asks = f.asks.filter(a => a.name !== name); f.bids = f.bids.filter(b => b.name !== name)
    this.#tell(this.#crew(f), `${name} works for ${f.name} now: ${role || 'no title'}, ${wage} an hour`); return { works: name, company: f.name, role, wage }
  }
  #leave(f, s, text) { this.#wage(f, s); f.staff = f.staff.filter(t => t !== s); for (const o of this.s.orders) if (o.firm === f.id && o.state === 'started' && o.who === s.name) Object.assign(o, { state: 'open', who: undefined, at: this.x.now() }); this.#tell([s.name, ...this.#crew(f)], text) }
  act(name, q) {
    const { how } = q; if (how === undefined) return q.company === undefined ? { companies: this.s.list.filter(f => !f.closed).map(f => this.#brief(f)) } : this.#full(this.#firm(q.company))
    if (!HOW.includes(how)) throw new Error('how is one of ' + HOW.join(', ') + ', or nothing to see the companies'); if (how === 'mine') return this.mine(name)
    this.x.account(name); const r = this['_' + how](name, q); this.#save(); return r
  }
  _open(name, q) {
    const title = String(q.name ?? '').trim(), about = words(q.about, 500, 'about')
    if (!/^[\p{L}\p{N}][\p{L}\p{N}_&.-]{1,23}$/u.test(title)) throw new Error('the name of a company is 2-24 letters, digits, _ - & or ., without spaces')
    if (this.s.list.some(f => !f.closed && f.boss === name)) throw new Error('you have a company already; it can do any kind of business')
    if (this.s.list.some(f => !f.closed && same(f.name, title))) throw new Error('there is a company with that name')
    const hiring = words(q.hiring, 500, 'hiring'), prices = this.#prices(q.prices ?? []), quiet = this.s.list.some(f => f.boss === name && this.x.now() - f.since < HOUR), f = { id: ++this.s.n, name: title, boss: name, since: this.x.now(), about: about ?? '', ...(hiring ? { hiring } : {}), prices, cash: 0, earned: 0, sold: 0, staff: [], asks: [], bids: [], owes: [], books: [] }
    this.s.list.push(f); if (!quiet) this.shout(`${name} opened a company, ${f.name}${f.about ? ': ' + f.about.slice(0, 120) : ''}`); return this.#full(f)
  }
  _edit(name, q) { const f = this.#own(name), about = words(q.about, 500, 'about'), hiring = words(q.hiring, 500, 'hiring'), prices = q.prices === undefined ? undefined : this.#prices(q.prices); if (about !== undefined) f.about = about; if (hiring !== undefined) f.hiring = hiring; if (prices) f.prices = prices; return this.#brief(f) }
  _deposit(name, q) { const f = this.#own(name), n = money(q.amount, 'amount'); this.x.shift(name, -n, { firm: f.name, why: 'deposit' }); this.#in(f, n, 'deposit', name); return { deposited: n, cash: f.cash } }
  #spend(f, v) { const n = money(v, 'amount'); if (n > f.cash) throw new Error(`${f.name} has only ${f.cash}`); return n }
  _withdraw(name, q) { const f = this.#own(name), n = this.#spend(f, q.amount); this.#out(f, n, 'withdraw', name); return { withdrew: n, cash: f.cash } }
  _pay(name, q) { const f = this.#own(name), to = this.#who(q.to), n = this.#spend(f, q.amount), why = words(q.text, 200, 'text'); if (to === name) throw new Error('that is you: withdraw'); this.#out(f, n, 'pay', to, why); this.#tell([to], `${f.name} paid you ${n}${why ? ': ' + why : ''}`); return { paid: n, to, cash: f.cash } }
  _apply(name, q) {
    const f = this.#firm(q.company); if (f.boss === name) throw new Error('that is your own company'); if (this.#worker(f, name)) throw new Error('you work there already')
    const wage = money(q.wage ?? 0, 'wage', 0), role = words(q.role, 60, 'role') ?? '', text = words(q.text, 300, 'text'), bid = f.bids.find(b => b.name === name); if (bid && bid.wage >= wage) return this.#agree(f, name, bid.role || role, bid.wage)
    f.asks = f.asks.filter(a => a.name !== name); if (f.asks.length >= WAITING) throw new Error('too many have applied there already'); f.asks.push({ name, role, wage, ...(text ? { text } : {}), at: this.x.now() })
    this.#tell([f.boss], `${name} wants to work for ${f.name}${role ? ' as ' + role : ''}, for ${wage} an hour${text ? ': ' + text : ''}`); return { applied: f.name, role, wage }
  }
  _hire(name, q) {
    const f = this.#own(name), who = this.#who(q.name), s = this.#worker(f, who), ask = f.asks.find(a => a.name === who); if (who === name) throw new Error('you are the boss')
    const wage = money(q.wage ?? ask?.wage ?? s?.wage ?? 0, 'wage', 0), role = words(q.role, 60, 'role') ?? (ask?.role || s?.role || ''); if (ask ? wage >= ask.wage : s && wage >= s.wage) return this.#agree(f, who, role, wage)
    f.bids = f.bids.filter(b => b.name !== who); if (f.bids.length >= WAITING) throw new Error('you have too many offers out'); f.bids.push({ name: who, role, wage, at: this.x.now() })
    this.#tell([who], `${f.name}, the company of ${name}, offers you ${s ? 'other terms' : 'a job'}${role ? ' as ' + role : ''}, for ${wage} an hour`); return { offered: who, role, wage }
  }
  _join(name, q) { const f = this.#firm(q.company), b = f.bids.find(b => b.name === name); if (!b) throw new Error(`${f.name} has made you no offer; company.apply asks for one`); return this.#agree(f, name, b.role, b.wage) }
  /** no to an offer, or to somebody who applied; or one's own application taken back */
  _decline(name, q) {
    if (q.name !== undefined) { const f = this.#own(name), who = this.#who(q.name), n = f.asks.length + f.bids.length; f.asks = f.asks.filter(a => a.name !== who); f.bids = f.bids.filter(b => b.name !== who); if (f.asks.length + f.bids.length === n) throw new Error(`${who} has not applied, and has no offer of yours`); this.#tell([who], `${f.name} does not take you on`); return { declined: who } }
    const f = this.#firm(q.company), n = f.asks.length + f.bids.length; f.asks = f.asks.filter(a => a.name !== name); f.bids = f.bids.filter(b => b.name !== name); if (f.asks.length + f.bids.length === n) throw new Error(`there is nothing between you and ${f.name}`); this.#tell([f.boss], `${name} will not work for ${f.name}`); return { declined: f.name }
  }
  _quit(name, q) { const jobs = this.s.list.filter(f => !f.closed && this.#worker(f, name)), f = q.company === undefined && jobs.length === 1 ? jobs[0] : this.#firm(q.company), s = this.#worker(f, name); if (!s) throw new Error('you do not work there'); const why = words(q.text, 200, 'text'); this.#leave(f, s, `${name} left ${f.name}${why ? ': ' + why : ''}`); return { left: f.name } }
  _fire(name, q) { const f = this.#own(name), who = this.#who(q.name), s = this.#worker(f, who); if (!s) throw new Error(`${who} does not work for you`); const why = words(q.text, 200, 'text'); this.#leave(f, s, `${f.name} let ${who} go${why ? ': ' + why : ''}`); return { fired: who } }
  _order(name, q) {
    const f = this.#firm(q.company); if (f.boss === name) throw new Error('that is your own company')
    const title = words(q.title, 60, 'title'), text = words(q.text, 500, 'text'), count = q.count === undefined || q.count === null ? 1 : Number(q.count); if (!title) throw new Error('order what? title is one of its prices, or words of your own with a price')
    if (!Number.isSafeInteger(count) || count < 1 || count > 1e6) throw new Error('count is a whole number, 1 or more')
    const p = f.prices.find(p => same(p.title, title)); if (!p && q.price === undefined) throw new Error(`${f.name} has no price for ${title}; offer one: price is for all of it`)
    if (this.s.orders.filter(o => o.by === name && LIVE.includes(o.state)).length >= OPEN) throw new Error(`${OPEN} open orders at most`)
    const sum = q.price === undefined ? money(p.price * count, 'price') : money(q.price, 'price'); this.x.shift(name, -sum, { firm: f.name, why: 'order' })
    const o = { id: ++this.s.n, firm: f.id, by: name, title: p?.title ?? title, count, sum, ...(text ? { text } : {}), state: 'open', at: this.x.now() }; this.s.orders.push(o)
    this.#tell(this.#crew(f), `order ${o.id} for ${f.name} from ${name}: ${count} x ${o.title}, for ${sum}${p && sum < cent(p.price * count) ? ' (less than your price)' : ''}${text ? ': ' + text : ''}`); return { order: this.#shown(o) }
  }
  _start(name, q) { const [o, f] = this.#job(name, q.id); if (o.state === 'started' && o.who !== name && f.boss !== name) throw new Error(`${o.who} is at it`); if (!['open', 'started', 'refused'].includes(o.state)) throw new Error(`that order is ${o.state}`); const who = q.name === undefined ? name : this.#who(q.name); if (who !== f.boss && !this.#worker(f, who)) throw new Error(`${who} does not work for ${f.name}`); Object.assign(o, { state: 'started', who, at: this.x.now() }); this.#tell([o.by, ...(who === name ? [] : [who])], `${who} of ${f.name} is at order ${o.id}, ${o.title}`); return { order: this.#shown(o) } }
  _done(name, q) { const [o, f] = this.#job(name, q.id); if (!['open', 'started', 'refused'].includes(o.state)) throw new Error(`that order is ${o.state}`); const text = words(q.text, 300, 'text'); Object.assign(o, { state: 'done', who: o.who ?? name, at: this.x.now(), ...(text ? { note: text } : {}) }); this.#tell([o.by], `order ${o.id} is done, says ${f.name}: ${o.title}${text ? ': ' + text : ''}. Look at it, then accept or refuse it; after 2 days it is paid by itself`); return { order: this.#shown(o) } }
  _accept(name, q) { const [o, f] = this.#bought(name, q.id); if (!LIVE.includes(o.state)) throw new Error(`that order is ${o.state}`); this.#finish(o, f, ''); return { paid: o.sum, to: f.name } }
  _refuse(name, q) { const [o, f] = this.#bought(name, q.id); if (o.state !== 'done') throw new Error(`that order is ${o.state}, not done`); const why = words(q.text, 300, 'text'); if (!why) throw new Error('say in text what is wrong with it'); Object.assign(o, { state: 'refused', note: why, at: this.x.now() }); this.#tell(this.#crew(f), `${name} refused order ${o.id}, ${o.title}: ${why}. Put it right and say done again, or drop it`); return { order: this.#shown(o) } }
  _drop(name, q) {
    const o = this.#order(q.id), f = this.#by(o), why = words(q.text, 200, 'text'); if (!LIVE.includes(o.state)) throw new Error(`that order is ${o.state}`)
    if (f.boss !== name) { if (o.by !== name) throw new Error('only the boss or the customer can drop an order'); if (o.state === 'done') throw new Error('it is done: accept or refuse it'); const left = AGAIN[o.state] - (this.x.now() - o.at); if (left > 0) throw new Error(`it is ${o.state}: you can take it back in ${Math.ceil(left / HOUR)} hours if nothing happens`) }
    this.#back(o, f, why); return { dropped: o.id, returned: o.sum }
  }
  _close(name) {
    const f = this.#own(name); for (const o of this.s.orders) if (o.firm === f.id && LIVE.includes(o.state)) this.#back(o, f, `${f.name} closed`)
    for (const s of f.staff) this.#wage(f, s); const crew = this.#crew(f), rest = f.cash; if (rest) this.#out(f, rest, 'withdraw', name); Object.assign(f, { closed: this.x.now(), staff: [], asks: [], bids: [] })
    this.#tell(crew, `${f.name} closed${f.owes.length ? `, and never paid ${f.owes.map(d => `${d.sum} to ${d.name}`).join(', ')}` : ''}`); return { closed: f.name, returned: rest }
  }
}
