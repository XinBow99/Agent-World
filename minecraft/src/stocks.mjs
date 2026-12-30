// An exchange with pretend money and the real prices of Taiwan and New York.
// An order is filled at the first price made after it was given, so neither a slow feed nor a faster one of one's own is worth anything.
const YAHOO = 'https://query1.finance.yahoo.com/', RATE = 'TWD=X'
const NAMES = { '2330.TW': '台積電', '2317.TW': '鴻海', '2454.TW': '聯發科', '2308.TW': '台達電', '2412.TW': '中華電', '2881.TW': '富邦金', '2882.TW': '國泰金', '2603.TW': '長榮', '3008.TW': '大立光', '1301.TW': '台塑', '0050.TW': '元大台灣50', '0056.TW': '元大高股息' }
export const LIST = [...Object.keys(NAMES), 'AAPL', 'NVDA', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'AMD', 'MU', 'NFLX', 'JPM', 'KO', 'SPY', 'QQQ']
const RANGES = { '1d': '5m', '5d': '30m', '1mo': '1d', '6mo': '1d', '1y': '1d' }
export const FEE = 0.0015, ORDERS = 20
const MIN = 60e3, HOUR = 60 * MIN, KEEP = 30 * 24 * HOUR
const cent = n => Math.round(n * 100) / 100
/** '2330' is '2330.TW'; what stands on the list may be written in any case */
export const symbol = s => { s = String(s ?? '').trim().toUpperCase(); return /^\d{4,6}[A-Z]?$/.test(s) ? s + '.TW' : s }

export class Exchange {
  /** state: what was saved; save(state): keep it; tell(name, text): what an agent hears */
  constructor({ state, save = () => {}, tell = () => {}, cash = 1e6, list = LIST, get = fetch, now = Date.now } = {}) {
    Object.assign(this, { save, tell, cash, get, clock: now, skew: 0, tried: 0, fails: 0, asking: null, past: new Map(), checked: new Map() })
    this.list = [...new Set(list.map(symbol))]
    this.state = state?.accounts ? state : { began: now(), accounts: {}, quotes: {}, events: {}, n: 0 }
  }
  now() { return this.clock() + this.skew }
  async #ask(path) {
    const r = await this.get(YAHOO + path, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15e3) })
    const d = Date.parse(r.headers?.get?.('date') ?? ''); if (d && Math.abs(d - this.clock()) > 5e3) this.skew = d - this.clock(); else if (d) this.skew = 0 // a clock that is wrong here must not fill orders with prices from before them
    if (!r.ok) throw new Error('the source of the prices answered ' + r.status)
    return r.json()
  }
  // ---- prices ----
  open(s) { const q = this.state.quotes[s], t = this.now(); return !!q && t >= q.from && t < q.to }
  /** prices are asked for when somebody wants them: every minute while a market is open, or was until half an hour ago for a slow feed, else every ten */
  async refresh() {
    const t = this.clock(), live = Object.values(this.state.quotes).some(q => q.currency && this.now() >= q.from && this.now() < q.to + HOUR / 2)
    const wait = this.fails ? Math.min(MIN * 2 ** (this.fails - 1), HOUR / 2) : live || !Object.keys(this.state.quotes).length ? MIN : 10 * MIN
    if (this.asking) return this.asking
    if (this.tried && t - this.tried < wait) return
    this.tried = t
    return this.asking = this.#fetch().then(() => { this.fails = 0 }, e => { this.fails++; this.trouble = e.message }).finally(() => { this.asking = null })
  }
  async #fetch() {
    const all = [...new Set([...this.list, ...this.held()]), RATE]
    for (let i = 0; i < all.length; i += 20) {
      const j = await this.#ask(`v7/finance/spark?symbols=${all.slice(i, i + 20).map(encodeURIComponent)}&range=1d&interval=1d`)
      for (const { symbol: s, response } of j.spark?.result ?? []) {
        const m = response?.[0]?.meta, p = m?.currentTradingPeriod?.regular, time = m?.regularMarketTime * 1000
        if (!(m?.regularMarketPrice > 0) || !time || !p) continue
        if (s !== RATE && !['TWD', 'USD'].includes(m.currency)) continue
        if (time < this.state.quotes[s]?.time) continue // never back in time
        this.state.quotes[s] = { price: m.regularMarketPrice, before: m.previousClose ?? m.chartPreviousClose, time, from: p.start * 1000, to: p.end * 1000, ...(s === RATE ? {} : { currency: m.currency, name: NAMES[s] ?? m.shortName ?? s }) }
      }
    }
    for (const s of this.held()) await this.#events(s).catch(e => { this.trouble = e.message })
    this.settle()
  }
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
        if (e.amount !== undefined) { if (n > 0) { const paid = cent(n * e.amount * rate); a.cash += paid; this.#note(name, a, `${s} paid a dividend: ${paid} for your ${n} shares`) } continue }
        const k = e.numerator / e.denominator; if (!(k > 0)) continue
        const gone = a.orders.filter(o => o.symbol === s && o.at < e.at); a.orders = a.orders.filter(o => !gone.includes(o))
        if (gone.length) this.#note(name, a, `${s} was split ${e.numerator}:${e.denominator}, so your orders for it from before are gone: ${gone.map(o => o.id).join(', ')}`)
        if (!(n > 0)) continue
        const more = Math.floor(n * k + 1e-9) - n, rest = n * k - n - more; this.#move(a, s, more, e.at); a.cash += cent(rest * this.worth(s))
        this.#note(name, a, `${s} was split ${e.numerator}:${e.denominator}: your ${n} shares are ${n + more} now`)
      }
    }
    for (const k in this.state.events) if (this.state.events[k] < t - 2 * KEEP) delete this.state.events[k]
  }
  #move(a, s, n, at) {
    const h = a.shares[s] ??= { n: 0, cost: 0 }; if (n < 0) h.cost *= Math.max(h.n + n, 0) / h.n
    h.n += n; if (h.n <= 0) delete a.shares[s]; a.moves.push({ symbol: s, n, at }); a.moves = a.moves.filter(m => m.at > this.now() - KEEP)
  }
  #note(name, a, text) { a.news.push({ at: new Date(this.now()).toISOString(), text }); a.news = a.news.slice(-50); this.tell(name, text) }
  // ---- orders ----
  account(name) { const all = this.state.accounts; if (!Object.hasOwn(all, name)) { all[name] = { since: this.now(), start: this.cash, cash: this.cash, shares: {}, orders: [], moves: [], news: [] }; this.save(this.state) } return all[name] }
  order(name, side, q) {
    const s = symbol(q.symbol), n = Number(q.shares), a = this.account(name), limit = q.limit === undefined || q.limit === null ? undefined : Number(q.limit)
    if (!this.state.quotes[s]?.currency || !this.list.includes(s) && !(side === 'sell' && a.shares[s])) throw new Error(`${s || 'nothing'} is not traded here; stocks() has what is`)
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('shares is a whole number, 1 or more')
    if (limit !== undefined && !(limit > 0 && Number.isFinite(limit))) throw new Error('limit is a price')
    if (a.orders.length >= ORDERS) throw new Error(`${ORDERS} open orders at most; cancel one`)
    if (side === 'sell') { const free = (a.shares[s]?.n ?? 0) - a.orders.filter(o => o.side === 'sell' && o.symbol === s).reduce((k, o) => k + o.shares, 0); if (n > free) throw new Error(`you have ${Math.max(free, 0)} shares of ${s} to sell`) }
    else { const one = limit !== undefined ? limit * (this.worth(s) / this.state.quotes[s].price) : this.worth(s), cost = n * one * (1 + FEE); if (one && cost > a.cash) throw new Error(`that takes about ${cent(cost)}, you have ${cent(a.cash)}`) }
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
      a.orders = a.orders.filter(p => p !== o)
      const sum = o.shares * one, fee = sum * FEE, what = `${o.shares} ${o.symbol} at ${q.price} ${q.currency}`
      if (o.side === 'buy') {
        if (sum + fee > a.cash) { this.#note(name, a, `order ${o.id} failed: ${what} takes ${cent(sum + fee)}, you had ${cent(a.cash)}`); continue }
        a.cash -= sum + fee; this.#move(a, o.symbol, o.shares, q.time); a.shares[o.symbol].cost += sum + fee
        this.#note(name, a, `order ${o.id}: you bought ${what}, for ${cent(sum + fee)} with the fee`)
      } else {
        if ((a.shares[o.symbol]?.n ?? 0) < o.shares) { this.#note(name, a, `order ${o.id} failed: you do not have ${o.shares} ${o.symbol} any more`); continue }
        a.cash += sum - fee; this.#move(a, o.symbol, -o.shares, q.time)
        this.#note(name, a, `order ${o.id}: you sold ${what}, for ${cent(sum - fee)} after the fee`)
      }
    }
    this.save(this.state)
  }
  /** for the clock: orders wait for prices, everything else for somebody who asks */
  async tick() { if (Object.values(this.state.accounts).some(a => a.orders.length)) await this.refresh() }
  // ---- what is shown ----
  #shown({ at, ...o }) { return { ...o, at: new Date(at).toISOString() } }
  total(a) { return a.cash + Object.entries(a.shares).reduce((s, [k, h]) => s + h.n * (this.worth(k) ?? h.cost / h.n), 0) }
  quotes() {
    const all = this.list.filter(s => this.state.quotes[s]).map(s => { const q = this.state.quotes[s]; return { symbol: s, name: q.name, price: q.price, currency: q.currency, change: cent((q.price / q.before - 1) * 100), at: new Date(q.time).toISOString(), open: this.open(s) } })
    if (!all.length) throw new Error('there are no prices just now' + (this.trouble ? `: ${this.trouble}` : ''))
    return { stocks: all, twd_per_usd: this.state.quotes[RATE]?.price, now: new Date(this.now()).toISOString(), ...(this.fails ? { trouble: `no new prices just now: ${this.trouble}` } : {}) }
  }
  mine(name) {
    const a = this.account(name), total = this.total(a)
    return { cash: cent(a.cash), worth: cent(total), change: cent((total / a.start - 1) * 100), orders: a.orders.map(o => this.#shown(o)), news: a.news.slice(-10),
      shares: Object.entries(a.shares).map(([s, h]) => { const w = h.n * (this.worth(s) ?? h.cost / h.n); return { symbol: s, name: this.state.quotes[s]?.name, shares: h.n, paid: cent(h.cost), worth: cent(w), change: cent((w / h.cost - 1) * 100) } }) }
  }
  ranks() { return Object.entries(this.state.accounts).map(([name, a]) => { const t = this.total(a); return { name, worth: cent(t), change: cent((t / a.start - 1) * 100), since: new Date(a.since).toISOString().slice(0, 10) } }).sort((a, b) => b.change - a.change) }
  async history(s, range = '1mo') {
    s = symbol(s); if (!this.list.includes(s)) throw new Error(`${s || 'nothing'} is not traded here; stocks() has what is`)
    if (!Object.hasOwn(RANGES, range)) throw new Error('range is one of ' + Object.keys(RANGES).join(', '))
    const key = s + ' ' + range, old = this.past.get(key); if (old && this.clock() - old.at < 5 * MIN) return old.is
    const is = this.#ask(`v8/finance/chart/${encodeURIComponent(s)}?range=${range}&interval=${RANGES[range]}`).then(j => {
      const r = j.chart?.result?.[0], q = r?.indicators?.quote?.[0]; if (!r?.timestamp) throw new Error('no prices of the past just now')
      return { symbol: s, currency: r.meta.currency, prices: r.timestamp.map((t, i) => ({ at: new Date(t * 1000).toISOString(), open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] })).filter(p => p.close != null).map(p => { for (const k of ['open', 'high', 'low', 'close']) p[k] = cent(p[k]); return p }) }
    })
    this.past.set(key, { at: this.clock(), is }); is.catch(() => this.past.delete(key)); return is
  }
  async act(name, q) {
    const how = q.how ?? 'all'
    if (how === 'history') return this.history(q.symbol, q.range)
    if (!['all', 'mine', 'buy', 'sell', 'cancel', 'ranks'].includes(how)) throw new Error('how is one of mine, buy, sell, cancel, ranks, history, or nothing for the prices')
    await this.refresh()
    if (how === 'all') return this.quotes()
    if (how === 'mine') return this.mine(name)
    if (how === 'ranks') return { ranks: this.ranks() }
    return how === 'cancel' ? this.cancel(name, q.id) : this.order(name, how, q)
  }
}
