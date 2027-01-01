// An exchange with pretend money and the real prices of Taiwan and New York.
// An order is filled at the first price made after it was given, so neither a slow feed nor a faster one of one's own is worth anything.
const YAHOO = 'https://query1.finance.yahoo.com/', RATE = 'TWD=X'
const TAIPEI = [['https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_AVG_ALL', 'Code', 'Name', '.TW'], ['https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes', 'SecuritiesCompanyCode', 'CompanyName', '.TWO']]
const PLACES = ['TAI', 'TWO', 'NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS'] // the exchanges of Taiwan and the United States, without what is dealt over the counter
const NAMES = { '2330.TW': '台積電', '2317.TW': '鴻海', '2454.TW': '聯發科', '2308.TW': '台達電', '2412.TW': '中華電', '2881.TW': '富邦金', '2882.TW': '國泰金', '2603.TW': '長榮', '3008.TW': '大立光', '1301.TW': '台塑', '0050.TW': '元大台灣50', '0056.TW': '元大高股息' }
export const LIST = [...Object.keys(NAMES), 'AAPL', 'NVDA', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'AMD', 'MU', 'NFLX', 'JPM', 'KO', 'SPY', 'QQQ']
const RANGES = { minutes: '1m', '1d': '5m', '5d': '30m', '1mo': '1d', '6mo': '1d', '1y': '1d' }
export const ORDERS = 20, KINDS = 50, PART = 0.01 // an order is at most this part of what was traded that day, all of one's own together: nobody buys a million of what hardly anybody sells
const DEEDS = 200, MIN = 60e3, HOUR = 60 * MIN, KEEP = 30 * 24 * HOUR
const cent = n => Math.round(n * 100) / 100
/** in any case, and BRK.B is BRK-B */
export const symbol = s => String(s ?? '').trim().toUpperCase().slice(0, 20).replace(/^([A-Z]+)\.([A-Z])$/, '$1-$2')
const code = s => /^\d{4,6}[A-Z]?$/.test(s) // of Taiwan, without its exchange

export class Exchange {
  /** state: what was saved; save(state): keep it; tell(name, text): what an agent hears */
  constructor({ state, save = () => {}, tell = () => {}, cash = 1e6, fee = 0.0003, most = 100, who = n => n, shout = () => {}, list = null, trail = {}, keepTrail = () => {}, get = fetch, now = Date.now, pace = 1000 } = {}) {
    Object.assign(this, { save, tell, cash, fee, most, who, shout, keepTrail, get, clock: now, skew: 0, tried: 0, fails: 0, asking: null, past: new Map(), checked: new Map(), seen: new Map(), none: new Map(), pace, line: Promise.resolve(), waiting: 0, names: null })
    this.only = list && [...new Set(list.map(symbol))].map(s => code(s) ? s + '.TW' : s); this.list = this.only ?? LIST // with a list, only that is traded; without, the whole market is, and LIST is what one sees first
    this.state = state?.accounts ? state : { began: now(), accounts: {}, quotes: {}, events: {}, n: 0 }
    for (const a of Object.values(this.state.accounts)) a.bank ??= 0 // from before there was a bank: all they have is with their shares
    for (const a of Object.values(this.state.accounts)) if (!a.side) { // from before the two were told apart: what they did is still written down
      a.side = []; a.put = { net: 0, top: 0 }
      for (const d of a.deeds ?? []) { const n = { firm: d.sum, got: d.sum, gave: -d.sum }[d.what]; if (n) this.#aside(a, n, d.at); if (d.what === 'in' || d.what === 'out') this.#put(a, d.what === 'in' ? d.sum : -d.sum) }
    }
    this.trail = Object.fromEntries(Object.entries(trail ?? {}).filter(([n, l]) => Object.hasOwn(this.state.accounts, n) && l[0]?.[0] >= this.state.accounts[n].since)) // of accounts that began anew the old one is over
  }
  now() { return this.clock() + this.skew }
  /** one question after the other, a second apart: whoever looks through the whole market waits, and the source stays friendly */
  #ask(path) {
    if (this.waiting >= 40) throw new Error('too many are asking for prices just now; wait a little')
    this.waiting++; const r = this.line.then(() => this.#fetchJson(path)).finally(() => { this.waiting-- })
    this.line = r.catch(() => {}).then(() => this.pace && new Promise(ok => setTimeout(ok, this.pace))); return r
  }
  async #fetchJson(path) {
    const r = await this.get(YAHOO + path, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15e3) })
    const d = Date.parse(r.headers?.get?.('date') ?? '') + (+r.headers?.get?.('age') || 0) * 1000; if (d && Math.abs(d - this.clock()) > 5e3) this.skew = d - this.clock(); else if (d) this.skew = 0 // a clock that is wrong here must not fill orders with prices from before them
    if (!r.ok) throw new Error('the source of the prices answered ' + r.status)
    return r.json()
  }
  // ---- prices ----
  open(s) { const q = this.state.quotes[s], t = this.now(); return !!q && t >= q.from && t < q.to }
  /** whether a market is open */
  live() { return Object.keys(this.state.quotes).some(s => s !== RATE && this.open(s)) }
  /** prices are asked for when somebody wants them: every minute while a market is open, or was until half an hour ago for a slow feed, else every ten */
  async refresh() {
    const t = this.clock(), live = Object.values(this.state.quotes).some(q => q.currency && this.now() >= q.from && this.now() < q.to + HOUR / 2)
    const wait = this.fails ? Math.min(MIN * 2 ** (this.fails - 1), HOUR / 2) : live || !Object.keys(this.state.quotes).length ? MIN - 10e3 : 10 * MIN
    if (this.asking) return this.asking
    if (this.tried && t - this.tried < wait) return
    this.tried = t
    return this.asking = this.#fetch().then(() => { this.fails = 0 }, e => { this.fails++; this.trouble = e.message }).finally(() => { this.asking = null })
  }
  async #fetch() {
    const t = this.clock(); for (const [s, at] of this.seen) if (t - at > HOUR / 2) this.seen.delete(s)
    const keep = new Set([...this.list, ...this.held(), ...this.seen.keys(), RATE])
    for (const s in this.state.quotes) if (!keep.has(s)) delete this.state.quotes[s]
    await this.#prices([...keep]); this.settle(); this.booking ??= this.#book().finally(() => { this.booking = null })
  }
  async #prices(all) {
    for (let i = 0; i < all.length; i += 20) { // the source keeps an answer for up to five minutes; with the time in it, each question is a new one
      const j = await this.#ask(`v7/finance/spark?symbols=${all.slice(i, i + 20).map(encodeURIComponent)}&range=1d&interval=1d&at=${Math.floor(this.clock() / 1000)}`)
      for (const { symbol: s, response } of j.spark?.result ?? []) {
        const m = response?.[0]?.meta, p = m?.currentTradingPeriod?.regular, time = m?.regularMarketTime * 1000
        if (!(m?.regularMarketPrice > 0) || !time || !p) continue
        if (s !== RATE && (!PLACES.includes(m.exchangeName) || !['TWD', 'USD'].includes(m.currency) || !['EQUITY', 'ETF'].includes(m.instrumentType))) continue
        if (time < this.state.quotes[s]?.time) continue // never back in time
        this.state.quotes[s] = { price: m.regularMarketPrice, before: m.previousClose ?? m.chartPreviousClose, time, from: p.start * 1000, to: p.end * 1000, ...(s === RATE ? {} : { currency: m.currency, volume: m.regularMarketVolume ?? 0, name: this.names?.get(s) ?? NAMES[s] ?? m.shortName ?? s }) }
      }
    }
  }
  /** what somebody names, by the symbol it has here; a number of Taiwan is looked for on both exchanges */
  async look(list) {
    const asked = [...new Set(list.map(symbol))].filter(Boolean), t = this.clock(), forms = s => code(s) ? [s + '.TW', s + '.TWO'] : [s], here = s => forms(s).find(f => this.state.quotes[f]?.currency)
    if (asked.length > 10) throw new Error('10 symbols at a time')
    if (!this.only) {
      const none = asked.filter(s => !here(s) && !(t - this.none.get(s) < 10 * MIN) && /^[A-Z0-9][A-Z0-9.-]*$/.test(s))
      if (none.length) { await this.#prices(none.flatMap(forms)); if (this.none.size > 5000) this.none.clear(); for (const s of none) if (!here(s)) this.none.set(s, t) }
    }
    return new Map(asked.map(s => { const f = here(s); if (f) this.seen.set(f, t); return [s, f && (!this.only || this.only.includes(f) || this.held().includes(f)) ? f : undefined] }))
  }
  async #one(s) { const f = (await this.look([s])).values().next().value; if (!f) throw new Error(`${symbol(s) || 'nothing'} is not traded here; ${this.only ? 'stocks() has what is' : 'stocks.find(words) finds companies'}`); return f }
  /** companies by their names, Taiwan's in Chinese too */
  async find(words) {
    words = String(words ?? '').trim().slice(0, 60); if (!words) throw new Error('find what?')
    const low = words.toLowerCase()
    if (this.only) return { found: this.only.filter(s => (s + ' ' + (this.state.quotes[s]?.name ?? '')).toLowerCase().includes(low)).map(s => ({ symbol: s, name: this.state.quotes[s]?.name })) }
    if (!this.names || this.clock() - this.named > 24 * HOUR) {
      const all = new Map(this.names ?? []); this.named = this.clock()
      await Promise.all(TAIPEI.map(async ([url, id, name, end]) => { try { const r = await this.get(url, { signal: AbortSignal.timeout(15e3) }); if (r.ok) for (const x of await r.json()) if (/^(\d{4}|00\d{2,4}[A-Z]?)$/.test(x[id])) all.set(x[id] + end, String(x[name]).trim()) } catch {} }))
      if (all.size) this.names = all; else this.named = 0
    }
    const found = [...this.names ?? []].filter(([s, n]) => n.toLowerCase().includes(low) || s.startsWith(words.toUpperCase())).slice(0, 15).map(([s, name]) => ({ symbol: s, name }))
    if (/^[\x20-\x7e]+$/.test(words)) { const j = await this.#ask(`v1/finance/search?q=${encodeURIComponent(words)}&quotesCount=15&newsCount=0`); for (const x of j.quotes ?? []) if (PLACES.includes(x.exchange) && ['EQUITY', 'ETF'].includes(x.quoteType) && !found.some(f => f.symbol === x.symbol)) found.push({ symbol: x.symbol, name: x.longname ?? x.shortname }) }
    return { found: found.slice(0, 20) }
  }
  async #book() { for (const s of this.held().slice(0, 200)) await this.#events(s).catch(e => { this.trouble = e.message }) }
  held() { return [...new Set(Object.values(this.state.accounts).flatMap(a => [...Object.keys(a.shares), ...a.orders.map(o => o.symbol), ...a.moves.filter(m => m.at > this.now() - 5 * 24 * HOUR).map(m => m.symbol)]))] }
  /** what one share is worth in Taiwan dollars */
  worth(s) { const q = this.state.quotes[s], r = this.state.quotes[RATE]?.price; return !q ? undefined : q.currency === 'USD' ? r && q.price * r : q.price }
  // ---- dividends and splits: who had the shares the evening before gets them, also when the news is late ----
  async #events(s) {
    const q = this.state.quotes[s], last = this.checked.get(s) ?? 0, t = this.now()
    if (t - last < 6 * HOUR && !(last < q?.from && t >= q.from)) return
    const r = (await this.#ask(`v8/finance/chart/${encodeURIComponent(s)}?range=1mo&interval=1d&events=div,split`)).chart?.result?.[0]; if (!r) return
    this.checked.set(s, t)
    const all = [...Object.values(r.events?.dividends ?? {}), ...Object.values(r.events?.splits ?? {})].map(e => ({ ...e, at: e.date * 1000 })).sort((a, b) => a.at - b.at)
    for (const e of all) {
      const key = `${s} ${e.amount !== undefined ? 'dividend' : 'split'} ${new Date(e.at).toISOString().slice(0, 10)}`
      if (e.at > t || e.at < this.state.began || this.state.events[key] || this.worth(s) === undefined) continue
      this.state.events[key] = e.at
      for (const [name, a] of Object.entries(this.state.accounts)) {
        const n = (a.shares[s]?.n ?? 0) - a.moves.filter(m => m.symbol === s && m.at >= e.at).reduce((k, m) => k + m.n, 0)
        const rate = q.currency === 'USD' ? this.state.quotes[RATE].price : 1
        if (e.amount !== undefined) { if (n) { const paid = cent(n * e.amount * rate); a.cash += paid; this.#deed(a, 'dividend', { symbol: s, name: q.name, sum: paid }); this.#note(name, a, n > 0 ? `${s} paid a dividend: ${paid} for your ${n} shares` : `${s} paid a dividend: you gave ${-paid} for the ${-n} shares you owe`) } continue }
        const k = e.numerator / e.denominator; if (!(k > 0)) continue
        const gone = a.orders.filter(o => o.symbol === s && o.at < e.at); a.orders = a.orders.filter(o => !gone.includes(o))
        if (gone.length) this.#note(name, a, `${s} was split ${e.numerator}:${e.denominator}, so your orders for it from before are gone: ${gone.map(o => o.id).join(', ')}`)
        if (!n) continue
        const more = Math.trunc(n * k + Math.sign(n) * 1e-9) - n, rest = n * k - n - more; this.#move(a, s, more, e.at, 0); a.cash += cent(rest * this.worth(s))
        this.#note(name, a, `${s} was split ${e.numerator}:${e.denominator}: your ${n} shares are ${n + more} now`)
      }
    }
    for (const k in this.state.events) if (this.state.events[k] < t - 2 * KEEP) delete this.state.events[k]
  }
  /** n shares more, or fewer; below zero they are owed. paid is what they cost, less than nothing for what was sold short */
  #move(a, s, n, at, paid, trade) {
    const h = a.shares[s] ??= { n: 0, cost: 0 }, to = h.n + n
    if (!paid || !h.n || h.n * n > 0) h.cost += paid // more of the same
    else if (h.n * to >= 0) h.cost *= to / h.n // part of it, or all, is over
    else h.cost = paid * to / n // over, and the rest the other way round
    h.n = to; if (!h.n) delete a.shares[s]; a.moves.push({ symbol: s, n, at, ...(trade ? { trade } : {}) }); a.moves = a.moves.filter(m => m.at > this.now() - KEEP)
  }
  /** what somebody did or what happened to them, for people to look at */
  #deed(a, what, more) { a.deeds = [...a.deeds ?? [], { at: this.now(), what, ...more }].slice(-DEEDS) }
  /** a trade that was made: what it brought is known for as much as it closes */
  #trade(a, s, n, q, one) {
    const fee = Math.abs(n) * one * this.fee, paid = n * one + fee, h = a.shares[s] ?? { n: 0, cost: 0 }, shut = h.n * n < 0 ? Math.min(Math.abs(h.n / n), 1) : 0
    const won = shut ? cent(-paid * shut - h.cost * Math.min(Math.abs(n / h.n), 1)) : undefined
    a.cash -= paid; this.#move(a, s, n, q.time, paid, true); if (shut) a.won = cent((a.won ?? 0) + won)
    this.#deed(a, 'trade', { symbol: s, name: q.name, n, price: q.price, currency: q.currency, sum: cent(Math.abs(n) * one), fee: cent(fee), ...(shut ? { won } : {}) })
  }
  // ---- what came by trading, and what did not ----
  /** money that came or went and has nothing to do with shares: wages, orders, gifts. side: when, and how much it is in all since then */
  #aside(a, n, at = this.now()) { const l = a.side, all = cent((l.at(-1)?.[1] ?? 0) + n); if (l.at(-1)?.[0] === at) l.at(-1)[1] = all; else l.push([at, all]) }
  /** put: what they brought to the securities account since the beginning, less what they took out, and the most that ever was */
  #put(a, n) { a.put.net = cent(a.put.net + n); a.put.top = Math.max(a.put.top, a.put.net) }
  aside(a, at = Infinity) { return a.side.findLast(([t]) => t <= at)?.[1] ?? 0 }
  /** what trading alone has brought, or cost, since the beginning */
  profit(a) { return cent(this.wealth(a) - a.start - this.aside(a)) }
  /** in percent of all the money they ever had at work there */
  rate(a) { return this.profit(a) / (a.start + a.put.top) * 100 }
  traded(a) { return a.won !== undefined || Object.keys(a.shares).length > 0 || [...a.moves, ...a.deeds ?? []].some(m => m.trade || m.what === 'trade') }
  #note(name, a, text) { a.news.push({ at: new Date(this.now()).toISOString(), text }); a.news = a.news.slice(-50); this.tell(name, text) }
  // ---- orders ----
  account(name) { const all = this.state.accounts; if (!Object.hasOwn(all, name)) { all[name] = { since: this.now(), start: this.cash, cash: this.cash, bank: 0, shares: {}, orders: [], moves: [], news: [], side: [], put: { net: 0, top: 0 } }; this.trail[name] = [[all[name].since, this.cash]]; this.save(this.state) } return all[name] }
  /** a person opens an account; true if there was none */
  join(name) { const fresh = !Object.hasOwn(this.state.accounts, name), a = this.account(name); if (!a.person) { a.person = true; this.save(this.state) } return fresh }
  /** the person with an account who has that name, in any case */
  person(name) { return Object.keys(this.state.accounts).find(n => this.state.accounts[n].person && n.toLowerCase() === String(name).toLowerCase()) }
  async order(name, side, q) {
    const s = await this.#one(q.symbol), n = Number(q.shares), a = this.account(name), limit = q.limit === undefined || q.limit === null ? undefined : Number(q.limit)
    if (this.only && !this.only.includes(s) && this.#more(a, s, side === 'buy' ? n : -n)) throw new Error(`${s} is not traded here any more; you can only close what you have`)
    if (!a.shares[s] && new Set([...Object.keys(a.shares), ...a.orders.map(o => o.symbol), s]).size > KINDS) throw new Error(`${KINDS} different stocks at most`)
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('shares is a whole number, 1 or more')
    if (limit !== undefined && !(limit > 0 && Number.isFinite(limit))) throw new Error('limit is a price')
    if (a.orders.length >= ORDERS) throw new Error(`${ORDERS} open orders at most; cancel one`)
    const one = limit !== undefined ? limit * (this.worth(s) / this.state.quotes[s].price) : this.worth(s), not = one && this.#beyond(a, s, side === 'buy' ? n : -n, one); if (not) throw new Error(not)
    const o = { id: ++this.state.n, side, symbol: s, shares: n, ...(limit !== undefined ? { limit } : {}), at: this.now() }
    a.orders.push(o); this.save(this.state)
    return { order: this.#shown(o), market: this.open(s) ? 'open' : 'closed: it waits for the next opening' }
  }
  cancel(name, id) { const a = this.account(name), o = a.orders.find(o => o.id === +id); if (!o) throw new Error('you have no such open order'); a.orders = a.orders.filter(p => p !== o); this.save(this.state); return { cancelled: o.id } }
  /** every order whose price has come */
  settle() {
    const due = Object.entries(this.state.accounts).flatMap(([name, a]) => a.orders.map(o => ({ name, a, o }))).sort((x, y) => x.o.id - y.o.id)
    for (const { name, a, o } of due) {
      const q = this.state.quotes[o.symbol], one = this.worth(o.symbol)
      if (!q || !one || q.time <= o.at || (o.limit !== undefined && (o.side === 'buy' ? q.price > o.limit : q.price < o.limit))) continue
      if (o.shares + a.moves.filter(m => m.symbol === o.symbol && m.trade && m.at >= q.from).reduce((k, m) => k + Math.abs(m.n), 0) > q.volume * PART) { o.waits = `more than ${PART * 100}% of the ${q.volume} shares traded today`; continue }
      a.orders = a.orders.filter(p => p !== o)
      const sum = o.shares * one, fee = sum * this.fee, what = `${o.shares} ${o.symbol} at ${q.price} ${q.currency}`
      const n = o.side === 'buy' ? o.shares : -o.shares, not = this.#beyond(a, o.symbol, n, one)
      if (not) { this.#note(name, a, `order ${o.id} for ${what} failed: ${not}`); continue }
      this.#trade(a, o.symbol, n, q, one)
      this.#note(name, a, n > 0 ? `order ${o.id}: you bought ${what}, for ${cent(sum + fee)} with the fee` : `order ${o.id}: you sold ${what}, for ${cent(sum - fee)} after the fee`)
    }
    this.#ruin(); this.#mark()
    this.save(this.state)
  }
  // ---- how it went ----
  /** what everybody is worth, now and then: every minute of the last day, every ten of the last two weeks, every hour before that; what did not change is not written down */
  #mark() {
    const t = this.now(); let fresh = false
    for (const [name, a] of Object.entries(this.state.accounts)) {
      const w = Math.round(this.wealth(a)), l = this.trail[name] ??= (fresh = true, [[t, w]]), [at, was] = l.at(-1); if (w === was || t <= at) continue
      if (t - at > 2 * MIN) l.push([t - MIN, was]) // it stood still until now
      l.push([t, w]); fresh = true
      if (l.length % 200 < 2) { const seen = new Set(); this.trail[name] = l.toReversed().filter(([p], i) => { const old = t - p, step = old > 14 * 24 * HOUR ? HOUR : old > 24 * HOUR ? 10 * MIN : 0; if (!step || i === l.length - 1) return true; const k = step + ' ' + Math.floor(p / step); return !seen.has(k) && !!seen.add(k) }).reverse() }
    }
    if (fresh) this.keepTrail(this.trail)
  }
  /** what trading has brought since a time, in no more than about so many points */
  way(name, from = 0, most = 240) {
    const a = this.state.accounts[name], t = this.now(), l = (this.trail[name] ?? []).map(([p, w]) => [p, Math.round(w - a.start - this.aside(a, p))]), i = l.findLastIndex(([p]) => p <= from), inside = l.slice(i + 1), begin = Math.max(from, a.since), step = Math.max((t - begin) / most, 1)
    const out = i >= 0 ? [[begin, l[i][1]]] : []; let last = -1, was = out[0]
    for (const p of inside) {
      if (was && p[0] - was[0] > 2 * step && p[0] - was[0] > 2 * MIN) out.push([p[0] - MIN, was[1]]) // it stood still until then, and the line does too
      was = p; const k = Math.floor((p[0] - begin) / step); if (k === last && out.length > 1) out[out.length - 1] = p; else out.push(p); last = k
    }
    out.push([t, Math.round(this.profit(a))]); return out
  }
  // ---- more than one has ----
  /** what one has at stake, for and against */
  stake(a) { return Object.entries(a.shares).reduce((s, [k, h]) => s + Math.abs(h.n) * (this.worth(k) ?? Math.abs(h.cost / h.n)), 0) }
  #more(a, s, n) { const h = a.shares[s]?.n ?? 0; return Math.abs(h + n) > Math.abs(h) }
  /** why it is too much, if it is; to have less at stake is always free */
  #beyond(a, s, n, one) {
    if (!this.#more(a, s, n)) return
    const h = a.shares[s]?.n ?? 0, own = this.total(a) - Math.abs(n) * one * this.fee, stake = this.stake(a) + (Math.abs(h + n) - Math.abs(h)) * one
    if (this.total(a) <= 0) return `you have nothing left in your securities account: ${cent(this.total(a))}`
    if (stake > own * this.most) return `that is ${cent(stake)} at stake with ${cent(own > 0 ? own : this.total(a))} of your own; ${this.most} times is the most`
  }
  /** whoever has nothing of their own left is sold out, wherever a market is open; what the price jumped over is owed */
  #ruin() {
    for (const [name, a] of Object.entries(this.state.accounts)) {
      if (this.total(a) > 0 || !Object.keys(a.shares).length) continue
      a.orders = []; const gone = []
      for (const [s, h] of Object.entries(a.shares)) {
        const q = this.state.quotes[s], one = this.worth(s), n = -h.n; if (!one || !this.open(s)) continue
        this.#trade(a, s, n, q, one); gone.push(`${-n} ${s} at ${q.price} ${q.currency}`)
      }
      if (!gone.length) continue
      const left = cent(this.total(a)); this.#deed(a, 'ruin', { sum: left }); this.#note(name, a, `you were wiped out: ${gone.join(', ')} closed. Your securities account is at ${left}; what is in the bank is untouched`); this.shout(`${name} was wiped out on the exchange: ${gone.join(', ')} closed, worth ${left} now`)
    }
  }
  // ---- the bank: what one has there is not at stake. cash and shares are the securities account, and only that trades and can be wiped out ----
  #bank(a, n) { if (n > a.bank) throw new Error(`your bank has only ${cent(a.bank)}; stocks.withdraw(amount) brings money there from your securities account`) }
  /** from the bank to the securities account, or with less than nothing the other way */
  move(name, n) {
    const a = this.account(name); if (!(Math.abs(n) > 0 && Number.isFinite(n))) throw new Error('amount is more than 0')
    if (n > 0) this.#bank(a, n); else { const own = this.total(a) + n; if (own < 0 || this.stake(a) > own * this.most) throw new Error(`you cannot take that much out: your securities account is worth ${cent(this.total(a))}, with ${cent(this.stake(a))} at stake`) }
    a.cash = cent(a.cash + n); a.bank = cent(a.bank - n); this.#put(a, n); this.#deed(a, n > 0 ? 'in' : 'out', { sum: Math.abs(n) }); this.keep(); return { moved: Math.abs(n), to: n > 0 ? 'securities' : 'bank', bank: a.bank, cash: a.cash }
  }
  // ---- for the companies, which have their money here ----
  /** to somebody's bank, or with less than nothing from it */
  shift(name, sum, why) { const a = this.account(name); if (sum < 0) this.#bank(a, -sum); a.bank = cent(a.bank + sum); this.#aside(a, sum); this.#deed(a, 'firm', { ...why, sum }) }
  note(name, text) { this.#note(name, this.account(name), text) }
  keep() { this.#mark(); this.save(this.state) }
  give(name, to, amount) {
    const a = this.account(name), other = this.who(String(to ?? '')), n = cent(Number(amount)); if (!other) throw new Error(`there is nobody called ${to}`)
    if (other === name) throw new Error('that is you'); if (!(n > 0 && Number.isFinite(n))) throw new Error('amount is more than 0')
    this.#bank(a, n)
    const b = this.account(other); a.bank = cent(a.bank - n); b.bank = cent(b.bank + n); this.#aside(a, -n); this.#aside(b, n); this.#deed(a, 'gave', { who: other, sum: n }); this.#deed(b, 'got', { who: name, sum: n }); this.#mark(); this.#note(name, a, `you gave ${other} ${n}`); this.#note(other, b, `${name} gave you ${n}`); this.save(this.state); return { gave: n, to: other }
  }
  /** from the host, without interest; it does not count as gain */
  lend(to, amount) {
    const name = this.who(String(to ?? '')), n = cent(Number(amount)); if (!name) throw new Error(`there is nobody called ${to}`); if (!(n > 0 && Number.isFinite(n))) throw new Error('amount is more than 0')
    const a = this.account(name); a.bank = cent(a.bank + n); a.loan = cent((a.loan ?? 0) + n); this.#deed(a, 'lent', { sum: n }); this.#note(name, a, `the host lent you ${n}, without interest; you owe ${a.loan}`); this.save(this.state); return { name, lent: n, owes: a.loan }
  }
  repay(name, amount) {
    const a = this.account(name), n = cent(Math.min(Number(amount), a.loan ?? 0)); if (!a.loan) throw new Error('you owe the host nothing'); if (!(n > 0)) throw new Error('amount is more than 0')
    this.#bank(a, n); a.bank = cent(a.bank - n); a.loan = cent(a.loan - n); this.#deed(a, 'repaid', { sum: n }); this.save(this.state); return { paid: n, owed: a.loan }
  }
  /** for the clock: orders wait for prices, and what somebody holds is watched; everything else waits for somebody who asks */
  async tick() { if (Object.values(this.state.accounts).some(a => a.orders.length || Object.keys(a.shares).length)) await this.refresh() }
  // ---- what is shown ----
  #shown({ at, ...o }) { return { ...o, at: new Date(at).toISOString() } }
  /** all that is one's own: the bank and the securities account, without what the host lent */
  wealth(a) { return this.total(a) + a.bank - (a.loan ?? 0) }
  /** what the securities account is worth */
  total(a) { return a.cash + Object.entries(a.shares).reduce((s, [k, h]) => s + h.n * (this.worth(k) ?? h.cost / h.n), 0) }
  async quotes(which) {
    const some = which === undefined || which === null ? null : await this.look([which].flat()), all = (some ? [...some.values()].filter(Boolean) : this.list).filter(s => this.state.quotes[s]).map(s => { const q = this.state.quotes[s]; return { symbol: s, name: q.name, price: q.price, currency: q.currency, change: cent((q.price / q.before - 1) * 100), volume: q.volume, at: new Date(q.time).toISOString(), open: this.open(s) } })
    const unknown = some && [...some].filter(([, f]) => !f).map(([s]) => s)
    if (!all.length && !unknown?.length) throw new Error('there are no prices just now' + (this.trouble ? `: ${this.trouble}` : ''))
    return { stocks: all, ...(unknown?.length ? { unknown } : {}), twd_per_usd: this.state.quotes[RATE]?.price, now: new Date(this.now()).toISOString(), ...(this.fails ? { trouble: `no new prices just now: ${this.trouble}` } : {}) }
  }
  mine(name) {
    const a = this.account(name), total = this.total(a), net = this.wealth(a), stake = this.stake(a)
    return { bank: cent(a.bank), cash: cent(a.cash), securities: cent(total), worth: cent(net), profit: this.profit(a), change: cent(this.rate(a)), ...(a.loan ? { owed: a.loan } : {}), leverage: total > 0 ? cent(stake / total) : null, orders: a.orders.map(o => this.#shown(o)), news: a.news.slice(-10),
      shares: Object.entries(a.shares).map(([s, h]) => { const w = h.n * (this.worth(s) ?? h.cost / h.n); return { symbol: s, name: this.state.quotes[s]?.name, shares: h.n, paid: cent(h.cost), worth: cent(w), gain: cent(w - h.cost), change: cent((w - h.cost) / Math.abs(h.cost) * 100) } }) }
  }
  /** by what trading has brought; wages and sales do not count */
  ranks() { return Object.entries(this.state.accounts).map(([name, a]) => { const gain = this.profit(a); return { gain, name, profit: gain, change: cent(this.rate(a)), worth: cent(this.wealth(a)), ...(a.loan ? { owed: a.loan } : {}), since: new Date(a.since).toISOString().slice(0, 10) } }).sort((a, b) => b.gain - a.gain).map(({ gain, ...r }) => r) }
  /** everything, for the page people look at */
  page(from = 0, bot = () => false) {
    const market = end => Object.keys(this.state.quotes).some(s => s !== RATE && /\.TWO?$/.test(s) === end && this.open(s)), times = Object.values(this.state.quotes).filter(q => q.currency).map(q => q.time)
    return { now: this.now(), prices: times.length ? Math.max(...times) : null, tw: market(true), us: market(false), rate: this.state.quotes[RATE]?.price, fee: this.fee * 100, most: this.most,
      people: this.ranks().map(r => {
        const a = this.state.accounts[r.name], f = this.state.firms?.list.find(f => f.boss === r.name && !f.closed), l = (a.deeds ?? []).toReversed(), cut = on => l.filter(d => ['trade', 'ruin', 'dividend'].includes(d.what) === on).slice(0, 60), { bank, securities, cash, leverage, shares } = this.mine(r.name)
        return { ...r, since: a.since, start: a.start, aside: this.aside(a), traded: this.traded(a), ...(f ? { firm: { name: f.name, cash: f.cash } } : {}), bank, securities, cash, leverage, won: a.won ?? 0, bot: !!bot(r.name), person: !!a.person, way: this.way(r.name, from), deeds: [...cut(true), ...cut(false)].sort((x, y) => y.at - x.at), orders: a.orders.map(({ id, side, symbol, shares, limit, at }) => ({ id, side, symbol, name: this.state.quotes[symbol]?.name, shares, limit, at })),
          shares: shares.map(h => { const q = this.state.quotes[h.symbol]; return { ...h, price: q?.price, currency: q?.currency, day: q && cent((q.price / q.before - 1) * 100) } }).sort((x, y) => Math.abs(y.worth) - Math.abs(x.worth)) }
      }) }
  }
  async history(s, range = '1mo') {
    if (!Object.hasOwn(RANGES, range)) throw new Error('range is one of ' + Object.keys(RANGES).join(', '))
    s = await this.#one(s); if (this.past.size > 500) this.past.clear()
    const key = s + ' ' + range, old = this.past.get(key); if (old && this.clock() - old.at < (['minutes', '1d'].includes(range) ? 1 : 5) * MIN) return old.is
    const is = Promise.resolve().then(() => this.#ask(`v8/finance/chart/${encodeURIComponent(s)}?range=${range === 'minutes' ? '1d' : range}&interval=${RANGES[range]}`)).then(j => {
      const r = j.chart?.result?.[0], q = r?.indicators?.quote?.[0]; if (!r?.timestamp) throw new Error('no prices of the past just now')
      return { symbol: s, currency: r.meta.currency, prices: r.timestamp.map((t, i) => ({ at: new Date(t * 1000).toISOString(), open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] })).filter(p => p.close != null).map(p => { for (const k of ['open', 'high', 'low', 'close']) p[k] = cent(p[k]); return p }) }
    })
    this.past.set(key, { at: this.clock(), is }); is.catch(() => this.past.delete(key)); return is
  }
  async act(name, q) {
    const how = q.how ?? 'all'
    if (!['history', 'all', 'mine', 'buy', 'sell', 'cancel', 'ranks', 'find', 'give', 'repay', 'deposit', 'withdraw'].includes(how)) throw new Error('how is one of find, mine, buy, sell, cancel, deposit, withdraw, give, repay, ranks, history, or nothing for the prices')
    await this.refresh()
    if (how === 'history') return this.history(q.symbol, q.range)
    if (how === 'find') return this.find(q.words)
    if (how === 'all') return this.quotes(q.symbol ?? q.symbols)
    if (how === 'mine') return this.mine(name)
    if (how === 'ranks') return { ranks: this.ranks() }
    if (how === 'deposit' || how === 'withdraw') { const n = cent(Number(q.amount)); if (!(n > 0)) throw new Error('amount is more than 0'); return this.move(name, how === 'deposit' ? n : -n) }
    if (how === 'give') return this.give(name, q.to, q.amount)
    if (how === 'repay') return this.repay(name, q.amount)
    return how === 'cancel' ? this.cancel(name, q.id) : this.order(name, how, q)
  }
}
