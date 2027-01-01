import test from 'node:test'
import assert from 'node:assert/strict'
import { Exchange, symbol } from '../src/stocks.mjs'
const cents = n => Math.round(n * 100) / 100, MIN = 60e3, DAY = 24 * 60 * MIN, T = Date.parse('2027-01-04T02:00:00Z') // a Monday, 10:00 in Taipei
/** a source of prices that says what the test wants */
function world({ cash = 1e6, state, list = ['2330', 'NVDA'] } = {}) {
  const w = { t: T, prices: { '2330.TW': [100, T - 1000], NVDA: [10, T - DAY], 'TWD=X': [30, T] }, events: {}, down: false, asked: 0, heard: [], news: [], skew: 0 }
  const get = async url => {
    w.asked++; if (/twse|tpex/.test(url)) return w.down ? { ok: false } : { ok: true, json: async () => url.includes('twse') ? [{ Code: '2603', Name: '長榮' }, { Code: '030329', Name: '長榮航富邦64購01' }] : [{ SecuritiesCompanyCode: '6488', CompanyName: '環球晶' }] }
    if (w.down) return { ok: false, status: 429 }
    const u = new URL(url); if (u.pathname.includes('/search')) return { ok: true, json: async () => ({ quotes: [{ symbol: 'GME', exchange: 'NYQ', quoteType: 'EQUITY', shortname: 'GameStop' }, { symbol: 'GME.F', exchange: 'FRA', quoteType: 'EQUITY' }] }) }
    const headers = new Headers({ date: new Date(w.t + w.skew - (w.age ?? 0) * 1000).toUTCString(), age: String(w.age ?? 0) })
    if (u.pathname.includes('/chart/')) return { ok: true, headers, json: async () => ({ chart: { result: [{ meta: { currency: 'TWD' }, events: w.events[decodeURIComponent(u.pathname.split('/').pop())] ?? {}, timestamp: [T / 1000, T / 1000 + 60], indicators: { quote: [{ open: [1, null], high: [2, null], low: [1, null], close: [1.234, null], volume: [5, null] }] } }] } }) }
    const all = u.searchParams.get('symbols').split(','); assert.ok(all.length <= 20)
    return { ok: true, headers, json: async () => ({ spark: { result: all.filter(s => w.prices[s]).map(s => { const [p, at] = w.prices[s], us = s === 'NVDA', from = us ? T + 12.5 * 60 * MIN : T - 60 * MIN; return { symbol: s, response: [{ meta: { currency: us ? 'USD' : 'TWD', instrumentType: s === 'BTC-USD' ? 'CRYPTOCURRENCY' : 'EQUITY', exchangeName: us ? 'NMS' : s === 'BTC-USD' ? 'CCC' : s.endsWith('.TWO') ? 'TWO' : 'TAI', regularMarketVolume: w.volume?.[s] ?? 1e9, regularMarketPrice: p, previousClose: p, regularMarketTime: at / 1000, currentTradingPeriod: { regular: { start: from / 1000, end: (from + (us ? 6.5 : 4.5) * 60 * MIN) / 1000 } } } }] } }) } }) }
  }
  w.x = new Exchange({ state, cash, get, now: () => w.t, tell: (n, s) => w.heard.push(n + ': ' + s), list, pace: 0, fee: 0.0015, who: n => /^[ab]\d*$/i.test(n) ? n.toUpperCase() : undefined, shout: t => w.news.push(t) })
  w.act = (n, how, q) => w.x.act(n, { how, ...q }); w.price = (s, p) => { w.prices[s] = [p, w.t] }
  w.pass = async ms => { w.t += ms; for (const s in w.prices) if (w.live !== false) w.prices[s][1] = s === 'NVDA' ? w.prices[s][1] : w.t; await w.x.tick(); await w.x.booking }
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
test('what is no order is refused', async () => {
  const w = world({ cash: 1000 }), no = (how, q, re) => assert.rejects(w.act('A', how, q), re)
  for (const shares of [0, -5, 1.5, 'x', Infinity, undefined]) await no('buy', { symbol: '2330', shares }, /whole number/)
  for (const limit of [0, -1, 'x', Infinity]) await no('buy', { symbol: '2330', shares: 1, limit }, /limit is a price/)
  await no('buy', { symbol: '__proto__', shares: 1 }, /not traded/); await no('buy', { shares: 1 }, /not traded/); await no('steal', {}, /how is one of/); await no('cancel', { id: 99 }, /no such/)
  await no('buy', { symbol: '2330', shares: 1001 }, /100 times is the most/); await no('sell', { symbol: '2330', shares: 1001 }, /100 times is the most/)
})
test('ten times: a gain is ten times as big, and so is a loss, to nothing and below', async () => {
  const w = world({ cash: 1000 }); await w.act('A', 'buy', { symbol: '2330', shares: 100 }); await w.pass(2 * MIN); let m = await w.act('A', 'mine')
  assert.equal(m.cash, 1000 - 10015); assert.equal(m.worth, 985); assert.equal(m.leverage, 10.15)
  w.prices['2330.TW'][0] = 101; await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).worth, 1085)
  await w.act('A', 'buy', { symbol: '2330', shares: 1, limit: 1 }); w.prices['2330.TW'][0] = 85; await w.pass(2 * MIN); m = await w.act('A', 'mine')
  assert.equal(m.shares.length, 0); assert.equal(m.orders.length, 0); assert.equal(m.worth, cents(1000 - 10015 + 8500 * .9985)); assert.match(w.news.join(), /A was wiped out/); assert.match(w.heard.join(), /you were wiped out/)
  await assert.rejects(w.act('A', 'buy', { symbol: '2330', shares: 1 }), /nothing left/)
  w.x.lend('A', 5000); m = await w.act('A', 'mine'); assert.equal(m.worth, cents(1000 - 10015 + 8500 * .9985), 'a loan is no gain'); assert.equal(m.owed, 5000); assert.equal(m.bank, 5000); await w.act('A', 'deposit', { amount: 4000 }); await w.act('A', 'buy', { symbol: '2330', shares: 1 }); await w.pass(2 * MIN)
  assert.equal((await w.act('A', 'repay', { amount: 1000 })).owed, 4000); assert.equal((await w.act('A', 'ranks')).ranks[0].owed, 4000); await assert.rejects(w.act('A', 'repay', { amount: 1e9 }), /bank has only 0/)
})
test('who is wiped out while the market is closed is sold out when it opens; who borrows is watched without asking', async () => {
  const w = world({ cash: 1000 }); w.t = T + 13 * 60 * MIN; w.price('NVDA', 10); await w.act('A', 'buy', { symbol: 'NVDA', shares: 30 }); w.t += 2 * MIN; w.price('NVDA', 10); await w.x.tick(); assert.equal((await w.act('A', 'mine')).shares[0].shares, 30)
  w.t += 2 * MIN; w.price('NVDA', 5); await w.x.tick(); assert.equal(Object.keys(w.x.state.accounts.A.shares).length, 0)
})
test('sold short: it gains when the price falls, pays the dividend, and can be turned round', async () => {
  const w = world(); await w.act('A', 'sell', { symbol: '2330', shares: 100 }); await w.pass(2 * MIN); w.prices['2330.TW'][0] = 90; await w.pass(2 * MIN); let m = await w.act('A', 'mine')
  assert.equal(m.shares[0].shares, -100); assert.equal(m.worth, 1e6 + 1000 - 15); assert.equal(m.shares[0].gain, 985)
  await w.act('A', 'buy', { symbol: '2330', shares: 150 }); await w.pass(2 * MIN); m = await w.act('A', 'mine'); assert.equal(m.shares[0].shares, 50); assert.equal(m.shares[0].paid, cents(4500 * 1.0015)); assert.equal(m.worth, cents(1e6 + 985 - 13500 * .0015))
  const v = world(); await v.act('A', 'sell', { symbol: '2330', shares: 10 }); await v.pass(2 * MIN); const { cash } = await v.act('A', 'mine'); v.t = T + DAY; v.events['2330.TW'] = { dividends: { a: { amount: 2, date: (T + DAY - 60 * MIN) / 1000 } }, splits: { b: { numerator: 2, denominator: 1, date: (T + DAY - 59 * MIN) / 1000 } } }
  await v.pass(7 * 60 * MIN); await v.x.refresh(); await v.x.booking; m = await v.act('A', 'mine'); assert.equal(m.cash, cash - 20); assert.equal(m.shares[0].shares, -20)
})
test('gifts: of what is one\'s own, to somebody who is there', async () => {
  const w = world({ cash: 1000 }), no = (q, re) => assert.rejects(w.act('A', 'give', q), re); await no({ to: 'B', amount: 1 }, /bank has only 0/); await w.act('A', 'withdraw', { amount: 1000 }); await w.act('A', 'give', { to: 'b', amount: 400 }); assert.equal((await w.act('B', 'mine')).worth, 1400)
  await no({ to: 'B', amount: 601 }, /bank has only 600/); await no({ to: 'B', amount: -5 }, /more than 0/); await no({ to: 'B', amount: 'x' }, /more than 0/); await no({ to: 'nobody', amount: 1 }, /nobody called/); await no({ to: 'A', amount: 1 }, /that is you/)
})
test('bank and securities: what is moved changes no worth, what is at stake stays, and the bank is never wiped out', async () => {
  const w = world({ cash: 1000 }), no = (how, amount, re) => assert.rejects(w.act('A', how, { amount }), re); await w.act('A', 'mine'); await no('deposit', 1, /bank has only 0/); for (const x of [0, -5, 'x', undefined, Infinity]) { await no('deposit', x, /more than 0/); await no('withdraw', x, /more than 0/) }
  assert.deepEqual(await w.act('A', 'withdraw', { amount: 400.5 }), { moved: 400.5, to: 'bank', bank: 400.5, cash: 599.5 }); await w.act('A', 'deposit', { amount: .5 }); let m = await w.act('A', 'mine'); assert.deepEqual([m.bank, m.cash, m.securities, m.worth], [400, 600, 600, 1000]); await no('withdraw', 601, /cannot take that much out/)
  await w.act('A', 'buy', { symbol: '2330', shares: 300 }); await w.pass(2 * MIN); await no('withdraw', 400, /cannot take that much out/); assert.equal(w.x.page().people[0].bank, 400)
  w.prices['2330.TW'][0] = 90; await w.pass(2 * MIN); m = await w.act('A', 'mine'); assert.equal(m.shares.length, 0); assert.ok(m.securities < 0); assert.equal(m.bank, 400); assert.match(w.heard.join(), /bank is untouched/); await no('withdraw', 1, /cannot take/)
})
test('an account from before there was a bank keeps all in securities', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 10 }); await w.pass(2 * MIN); const was = await w.act('A', 'mine'), state = structuredClone(w.x.state); delete state.accounts.A.bank
  const v = world({ state }); const m = await v.act('A', 'mine'); assert.equal(m.bank, 0); assert.equal(m.worth, was.worth); assert.equal(m.cash, was.cash); assert.equal(m.shares[0].shares, 10)
})
test('dividends and splits go to who had the shares before, once, also when the news is late', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 11 }); await w.act('A', 'buy', { symbol: '2330', shares: 1, limit: 1 }); await w.pass(2 * MIN); const { cash } = await w.act('A', 'mine')
  const ex = T + DAY - 60 * MIN; w.t = T + DAY; w.price('2330.TW', 50); await w.act('B', 'buy', { symbol: '2330', shares: 3 }); await w.pass(2 * MIN) // B comes after
  w.events['2330.TW'] = { dividends: { a: { amount: 2, date: ex / 1000 } }, splits: { b: { numerator: 3, denominator: 2, date: ex / 1000 } } }
  for (let i = 0; i < 3; i++) await w.pass(7 * 60 * MIN), await w.x.refresh(), await w.x.booking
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
test('the past', async () => { const w = world(), h = await w.act('A', 'history', { symbol: '2330' }); assert.deepEqual(h.prices.length, 1); assert.equal(h.prices[0].close, 1.23); await assert.rejects(w.act('A', 'history', { symbol: '2330', range: 'constructor' }), /range is one of/); assert.equal(symbol(' brk.b '), 'BRK-B') })
test('the whole market: a number of Taiwan on either exchange, nothing that is not a share', async () => {
  const w = world({ list: null }); Object.assign(w.prices, { '6488.TWO': [500, T], 'BTC-USD': [9, T] })
  const r = await w.act('A', 'all', { symbol: ['6488', 'btc-usd', 'NOPE', 'nvda'] }); assert.deepEqual(r.stocks.map(s => s.symbol), ['6488.TWO', 'NVDA']); assert.deepEqual(r.unknown, ['BTC-USD', 'NOPE'])
  const n = w.asked; await w.act('A', 'all', { symbol: 'NOPE' }); assert.equal(w.asked, n, 'what is not there is not asked for again at once')
  await w.act('A', 'buy', { symbol: '6488', shares: 2 }); await w.pass(2 * MIN); assert.equal((await w.act('A', 'mine')).shares[0].symbol, '6488.TWO')
  await w.pass(3 * 60 * MIN); await w.act('B', 'mine'); assert.ok(w.x.state.quotes['6488.TWO'], 'what is held is kept'); await assert.rejects(w.act('A', 'buy', { symbol: 'NOPE', shares: 1 }), /stocks.find/)
})
test('of what is hardly traded only a little can be had, also in pieces', async () => {
  const w = world({ list: null }); w.volume = { '2330.TW': 1000 }; for (let i = 0; i < 3; i++) await w.act('A', 'buy', { symbol: '2330', shares: 5 }); await w.pass(2 * MIN)
  let m = await w.act('A', 'mine'); assert.equal(m.shares[0].shares, 10); assert.match(m.orders[0].waits, /more than 1% of the 1000/); w.volume['2330.TW'] = 1500; await w.pass(2 * MIN); m = await w.act('A', 'mine'); assert.equal(m.shares[0].shares, 15); assert.equal(m.orders.length, 0)
})
test('fifty different stocks, and many questions in a row are not all let through at once', async () => {
  const w = world({ list: null }); for (let i = 0; i < 51; i++) w.prices[`${3000 + i}.TW`] = [10, T]
  for (let i = 0; i < 50; i++) { await w.act('A', 'buy', { symbol: String(3000 + i), shares: 1 }); if (i % 10 === 9) await w.pass(2 * MIN) }
  await assert.rejects(w.act('A', 'buy', { symbol: '3050', shares: 1 }), /50 different/); await w.pass(2 * MIN); await w.act('A', 'buy', { symbol: '3000', shares: 1 })
  const all = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => w.act('A', 'all', { symbol: 'X' + i }))); assert.ok(all.some(r => /too many/.test(r.reason?.message)))
})
test('companies by name', async () => {
  const w = world({ list: null }); assert.deepEqual((await w.act('A', 'find', { words: '長榮' })).found, [{ symbol: '2603.TW', name: '長榮' }]); assert.deepEqual((await w.act('A', 'find', { words: 'game' })).found.map(f => f.symbol), ['GME']); await assert.rejects(w.act('A', 'find', {}), /find what/)
  const o = world(); await o.act('A', 'mine'); assert.deepEqual((await o.act('A', 'find', { words: '23' })).found.map(f => f.symbol), ['2330.TW']); assert.deepEqual((await o.act('A', 'all', { symbol: 'GME' })).unknown, ['GME'])
})
test('an answer the source kept for minutes does not turn the clock back', async () => {
  const w = world(); w.age = 200; w.live = false; w.prices['2330.TW'][1] = T - 100e3; await w.act('A', 'mine'); await w.act('A', 'buy', { symbol: '2330', shares: 1 }); w.t += 2 * MIN; await w.x.tick(); assert.equal((await w.act('A', 'mine')).orders.length, 1); assert.equal(w.x.now(), w.t)
})
test('0.03% if the host says nothing', () => assert.equal(new Exchange().fee, 0.0003))
test('a hair ahead is ahead', async () => {
  const w = world(); for (const n of ['A', 'B', 'C']) await w.act(n, 'mine'); w.x.state.accounts.C.cash += 1; const r = (await w.act('A', 'ranks')).ranks; assert.equal(r[0].name, 'C'); assert.deepEqual(Object.keys(r[0]), ['name', 'profit', 'change', 'worth', 'since'])
})

test('the page: gains add up, trades are told, and the way stands still while nothing moves', async () => {
  const kept = [], w = world(); w.x.keepTrail = t => kept.push(JSON.stringify(t)); await w.act('A', 'buy', { symbol: '2330', shares: 100 }); await w.act('B', 'mine'); await w.pass(2 * MIN); w.prices['2330.TW'][0] = 110; await w.pass(2 * MIN); await w.act('A', 'sell', { symbol: '2330', shares: 150 }); await w.pass(2 * MIN)
  w.prices['2330.TW'][0] = 105; await w.pass(60 * MIN); let [a, b] = w.x.page(0, n => n === 'A').people; assert.equal(a.name, 'A'); assert.equal(a.bot, true); assert.equal(b.bot, false)
  assert.equal(a.shares[0].shares, -50); assert.ok(Math.abs(a.won + a.shares[0].gain - (a.worth - a.start)) < .05); assert.deepEqual(a.deeds.map(d => d.n), [-150, 100]); assert.equal(a.deeds[1].won, undefined); assert.equal(a.deeds[0].won, a.won)
  assert.equal(a.way.at(-1)[1], Math.round(a.profit)); assert.deepEqual(a.way[0], [a.since, 0]); const still = a.way.at(-3), then = a.way.at(-2); assert.equal(then[0] - still[0], MIN); assert.notEqual(then[1], still[1])
  assert.deepEqual(b.way.map(p => p[1]), [0, 0]); assert.equal(w.x.page(w.t - 10 * MIN).people[0].way[0][0], w.t - 10 * MIN)
  const { Exchange } = await import('../src/stocks.mjs'), again = new Exchange({ state: w.x.state, trail: JSON.parse(kept.at(-1)), now: () => w.t }); assert.deepEqual(again.trail, JSON.parse(JSON.stringify(w.x.trail)))
  assert.deepEqual(new Exchange({ state: { ...w.x.state, accounts: { A: { ...w.x.state.accounts.A, since: w.t } } }, trail: w.x.trail }).trail, {}, 'an account that began anew')
})
test('accounts from before the page, and a trail that stays small', async () => {
  const w = world(); await w.act('A', 'buy', { symbol: '2330', shares: 100 }); await w.pass(2 * MIN); const a = w.x.state.accounts.A; delete a.deeds; delete a.won; w.x.trail = {}; assert.equal(w.x.page().people[0].deeds.length, 0); assert.equal(w.x.page().people[0].won, 0)
  for (let d = 0; d < 30; d++) for (let i = 0; i < 240; i++) { w.t += MIN; w.prices['2330.TW'][0] = 100 + (i + d) % 7; w.x.state.quotes['2330.TW'].price = w.prices['2330.TW'][0]; w.x.settle(); if (i === 239) w.t += 20 * 60 * MIN }
  const l = w.x.trail.A; assert.ok(l.length < 1200, String(l.length)); assert.ok(l.every((p, i) => !i || p[0] > l[i - 1][0])); assert.ok(l[0][0] > a.since, 'what was before is not known'); assert.ok(w.x.way('A').length < 400)
})

test('what trading brings is told apart from wages, orders, gifts and loans', async () => {
  const w = world(), a = () => w.x.state.accounts.A; await w.act('A', 'mine'); await w.act('B', 'mine'); await w.pass(2 * MIN)
  await w.act('A', 'withdraw', { amount: 50000 }); await w.pass(2 * MIN); w.x.shift('A', -800, { firm: 'F', why: 'order' }); w.x.keep(); await w.pass(2 * MIN); await w.act('A', 'give', { to: 'B', amount: 1000 }); w.x.lend('A', 30000); await w.pass(2 * MIN)
  let r = (await w.act('A', 'ranks')).ranks; assert.ok(r.every(x => x.profit === 0 && x.change === 0), 'nobody has traded'); assert.ok(w.x.way('A').every(p => p[1] === 0) && w.x.way('B').every(p => p[1] === 0)); assert.ok(w.x.page().people.every(p => !p.traded))
  await w.act('A', 'buy', { symbol: '2330.TW', shares: 1000 }); await w.pass(2 * MIN); w.prices['2330.TW'][0] = 200; await w.pass(2 * MIN); await w.x.refresh(); w.x.shift('A', 5000, { firm: 'F', why: 'wage' }); w.x.keep()
  const p = w.x.page().people[0]; assert.equal(p.name, 'A'); assert.ok(p.traded); assert.ok(Math.abs(p.profit - 99900) < 200, String(p.profit)); assert.ok(Math.abs(p.change - p.profit / 1e4) < .02); assert.equal(p.aside, 3200); assert.ok(Math.abs(p.start + p.profit + p.aside - p.worth) < .02); assert.equal(p.way.at(-1)[1], Math.round(p.profit))
  await w.act('A', 'deposit', { amount: 80000 }); assert.equal(w.x.profit(a()), p.profit, 'to move money is no gain'); assert.ok(w.x.rate(a()) < p.profit / 1e4, 'more money at work')
  const old = JSON.parse(JSON.stringify(w.x.state)); for (const b of Object.values(old.accounts)) { delete b.side; delete b.put } // kept before the two were told apart
  const v = world({ state: old, trail: JSON.parse(JSON.stringify(w.x.trail)) }); for (const n of ['A', 'B']) { assert.equal(v.x.profit(v.x.state.accounts[n]), w.x.profit(w.x.state.accounts[n])); assert.deepEqual(v.x.state.accounts[n].put, w.x.state.accounts[n].put); assert.deepEqual(v.x.state.accounts[n].side, w.x.state.accounts[n].side) }
})
