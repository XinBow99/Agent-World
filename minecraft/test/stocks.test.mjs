import test from 'node:test'
import assert from 'node:assert/strict'
import { Exchange, symbol } from '../src/stocks.mjs'
const MIN = 60e3, DAY = 24 * 60 * MIN, T = Date.parse('2027-01-04T02:00:00Z') // a Monday, 10:00 in Taipei
/** a source of prices that says what the test wants */
function world({ cash = 1e6, state } = {}) {
  const w = { t: T, prices: { '2330.TW': [100, T - 1000], NVDA: [10, T - DAY], 'TWD=X': [30, T] }, events: {}, down: false, asked: 0, heard: [], skew: 0 }
  const get = async url => {
    w.asked++; if (w.down) return { ok: false, status: 429 }
    const u = new URL(url), headers = new Headers({ date: new Date(w.t + w.skew).toUTCString() })
    if (u.pathname.includes('/chart/')) return { ok: true, headers, json: async () => ({ chart: { result: [{ meta: { currency: 'TWD' }, events: w.events[decodeURIComponent(u.pathname.split('/').pop())] ?? {}, timestamp: [T / 1000, T / 1000 + 60], indicators: { quote: [{ open: [1, null], high: [2, null], low: [1, null], close: [1.234, null], volume: [5, null] }] } }] } }) }
    const all = u.searchParams.get('symbols').split(','); assert.ok(all.length <= 20)
    return { ok: true, headers, json: async () => ({ spark: { result: all.filter(s => w.prices[s]).map(s => { const [p, at] = w.prices[s], us = s === 'NVDA', from = us ? T + 12.5 * 60 * MIN : T - 60 * MIN; return { symbol: s, response: [{ meta: { currency: s === 'TWD=X' ? 'TWD' : us ? 'USD' : 'TWD', regularMarketPrice: p, previousClose: p, regularMarketTime: at / 1000, currentTradingPeriod: { regular: { start: from / 1000, end: (from + (us ? 6.5 : 4.5) * 60 * MIN) / 1000 } } } }] } }) } }) }
  }
  w.x = new Exchange({ state, cash, get, now: () => w.t, tell: (n, s) => w.heard.push(n + ': ' + s), list: ['2330', 'NVDA'] })
  w.act = (n, how, q) => w.x.act(n, { how, ...q }); w.price = (s, p) => { w.prices[s] = [p, w.t] }
  w.pass = async ms => { w.t += ms; for (const s in w.prices) if (w.live !== false) w.prices[s][1] = s === 'NVDA' ? w.prices[s][1] : w.t; await w.x.tick() }
  return w
}
test('an order is filled at the first price made after it, not at the one that was seen', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 10 }); w.live = false
  await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).orders.length, 1, 'a slow feed: that price was made before')
  w.t += 2 * MIN; w.price('2330.TW', 110); await w.x.tick(); const m = await w.act('A', 'mine')
  assert.equal(m.orders.length, 0); assert.equal(m.cash, 1e6 - 1100 * 1.0015); assert.equal(m.shares[0].shares, 10); assert.match(w.heard[0], /bought 10 2330.TW at 110/)
})
test('a closed market keeps the order until it opens, and dollars are changed', async () => {
  const w = world(); assert.match((await w.act('A', 'buy', { symbol: 'nvda', shares: 100 })).market, /closed/)
  await w.pass(11 * 60 * MIN); assert.equal((await w.act('A', 'mine')).shares.length, 0)
  w.t = T + 12.6 * 60 * MIN; w.price('NVDA', 12); await w.x.tick(); assert.equal((await w.act('A', 'mine')).cash, 1e6 - 36000 * 1.0015)
})
test('a limit waits for its price', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 1, limit: 95 }); await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).orders.length, 1)
  w.prices['2330.TW'][0] = 94; await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).shares[0].paid, 94.14)
})
test('nobody spends or sells what they do not have', async () => {
  const w = world({ cash: 1000 }), no = (how, q, re) => assert.rejects(w.act('A', how, q), re)
  await no('buy', { symbol: '2330', shares: 10 }, /that takes about/); await no('sell', { symbol: '2330', shares: 1 }, /you have 0 shares/)
  for (const shares of [0, -5, 1.5, 'x', Infinity, undefined]) await no('buy', { symbol: '2330', shares }, /whole number/)
  for (const limit of [0, -1, 'x', Infinity]) await no('buy', { symbol: '2330', shares: 1, limit }, /limit is a price/)
  await no('buy', { symbol: '__proto__', shares: 1 }, /not traded/); await no('buy', { shares: 1 }, /not traded/); await no('steal', {}, /how is one of/)
  await w.act('A', 'buy', { symbol: '2330', shares: 6 }); await w.act('A', 'buy', { symbol: '2330', shares: 6 }); await w.pass(2 * MIN)
  const m = await w.act('A', 'mine'); assert.equal(m.shares[0].shares, 6); assert.ok(m.cash >= 0); assert.match(w.heard[1], /order 2 failed/)
  await w.act('A', 'sell', { symbol: '2330', shares: 4 }); await no('sell', { symbol: '2330', shares: 3 }, /you have 2 shares/)
  await no('cancel', { id: 99 }, /no such/); await w.act('A', 'cancel', { id: 3 }); await w.act('A', 'sell', { symbol: '2330', shares: 6 }); await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).shares.length, 0)
})
test('dividends and splits go to who had the shares before, once, also when the news is late', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 11 }); await w.act('A', 'buy', { symbol: '2330', shares: 1, limit: 1 }); await w.pass(2 * MIN); const { cash } = await w.act('A', 'mine')
  const ex = T + DAY - 60 * MIN; w.t = T + DAY; w.price('2330.TW', 50); await w.act('B', 'buy', { symbol: '2330', shares: 3 }); await w.pass(2 * MIN) // B comes after
  w.events['2330.TW'] = { dividends: { a: { amount: 2, date: ex / 1000 } }, splits: { b: { numerator: 3, denominator: 2, date: ex / 1000 } } }
  for (let i = 0; i < 3; i++) await w.pass(7 * 60 * MIN), await w.x.refresh()
  const a = await w.act('A', 'mine'), b = await w.act('B', 'mine'); assert.equal(a.shares[0].shares, 16); assert.equal(a.cash, cash + 22 + 25); assert.equal(a.orders.length, 0); assert.equal(b.shares[0].shares, 3)
})
test('when the source is silent the old prices stay, nothing is filled, and it is asked less and less', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 1 }); w.down = true; w.asked = 0; for (let i = 0; i < 120; i++) await w.pass(MIN)
  assert.ok(w.asked < 12, 'asked ' + w.asked); const q = await w.act('A', 'all'); assert.match(q.trouble, /429/); assert.equal(q.stocks[0].price, 100); assert.equal((await w.act('A', 'mine')).orders.length, 1)
  w.down = false; await w.pass(31 * MIN); assert.equal((await w.act('A', 'mine')).orders.length, 0)
  const n = world(); n.down = true; await assert.rejects(n.act('A', 'all'), /no prices just now/)
})
test('a clock that is slow here does not let old prices in', async () => {
  const w = world(); w.skew = 5 * MIN; w.live = false; w.prices['2330.TW'][1] = T + 4 * MIN; await w.act('A', 'buy', { symbol: '2330', shares: 1 }); await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).orders.length, 1)
})
test('nobody asks, nothing is fetched; many who ask at once are one', async () => {
  const w = world(); for (let i = 0; i < 9; i++) await w.pass(MIN); assert.equal(w.asked, 0); await Promise.all(Array.from({ length: 30 }, (_, i) => w.act('A' + i, 'mine'))); assert.equal(w.asked, 1)
})
test('it goes on after a restart, and ranks by gain', async () => {
  const w = world(); await w.act('A', 'mine'); await w.act('B', 'buy', { symbol: '2330.tw', shares: 1000 }); await w.pass(2 * MIN); w.prices['2330.TW'][0] = 200; await w.pass(2 * MIN); await w.x.refresh()
  const v = world({ state: JSON.parse(JSON.stringify(w.x.state)) }); v.down = true; const r = (await v.act('A', 'ranks')).ranks; assert.deepEqual(r.map(x => x.name), ['B', 'A']); assert.equal(r[0].change, 9.99)
})
test('the past', async () => { const w = world(), h = await w.act('A', 'history', { symbol: '2330' }); assert.deepEqual(h.prices.length, 1); assert.equal(h.prices[0].close, 1.23); await assert.rejects(w.act('A', 'history', { symbol: '2330', range: 'constructor' }), /range is one of/); assert.equal(symbol(' 0050 '), '0050.TW') })
