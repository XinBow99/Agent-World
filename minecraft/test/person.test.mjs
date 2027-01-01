import test from 'node:test'
import assert from 'node:assert/strict'
import { Exchange } from '../src/stocks.mjs'
import { typed, chinese, amount } from '../src/person.mjs'
const T = Date.UTC(2026, 0, 5, 2), MIN = 60e3
/** an exchange with 2330 at 100, an agent called Reed and a person called Hana */
function world() {
  const w = { t: T, price: 100, heard: [] }
  const get = async url => ({ ok: true, headers: new Map(), json: async () => ({ chart: {}, spark: { result: (decodeURIComponent(/symbols=([^&]*)/.exec(url)?.[1] ?? '')).split(',').filter(s => ['2330.TW', 'TWD=X'].includes(s)).map(symbol => ({ symbol, response: [{ meta: { regularMarketPrice: symbol === 'TWD=X' ? 30 : w.price, previousClose: 100, regularMarketTime: w.t / 1000, currentTradingPeriod: { regular: { start: (T - 60 * MIN) / 1000, end: (T + 200 * MIN) / 1000 } }, exchangeName: 'TAI', currency: 'TWD', instrumentType: 'EQUITY', regularMarketVolume: 1e9 } }] })) } }) })
  w.x = new Exchange({ now: () => w.t, get, pace: 0, who: n => n.toLowerCase() === 'reed' ? 'Reed' : w.x.person(n), tell: (n, s) => w.heard.push([n, chinese(s)]), shout: s => w.heard.push(['all', chinese(s)]) })
  w.say = async s => (await typed(w.x, 'Hana', s)).join('\n'); w.pass = async () => { w.t += 2 * MIN; await w.x.refresh() }; return w
}
test('amounts as people write them', () => { assert.equal(amount('200,000'), 2e5); assert.equal(amount('20萬'), 2e5); assert.equal(amount('1.5億'), 1.5e8); assert.equal(amount('10'), 10); for (const s of ['', 'x', '-5', '1e9', undefined, '萬', '..']) assert.ok(Number.isNaN(amount(s)), s) })
test('a person opens an account, trades, and is told in their language', async () => {
  const w = world(); assert.match(await w.say('ranks'), /還沒有人開戶/); assert.match(await w.say('price 2330'), /2330 台積電　100 TWD（0%）/); assert.equal(Object.keys(w.x.state.accounts).length, 0)
  assert.match(await w.say(''), /開戶了！給你 1,000,000/); assert.doesNotMatch(await w.say(''), /開戶/); assert.match(await w.say('buy 2330 10'), /收到 1 號：買進 10 股 2330。會用下一個股價/); await w.pass()
  assert.match(w.heard.at(-1)[1], /^1 號單成交：買進 10 股 2330，成交價 100 TWD，含手續費共 1,000$/); assert.match(await w.say(''), /2330 台積電　10 股/); assert.match(await w.say('SELL 2330 20 150'), /限價 150/); assert.match(await w.say(''), /等成交 2 號：賣出/); assert.match(await w.say('cancel 2'), /取消了 2 號單/)
  assert.match(await w.say('ranks'), /1\. Hana/); assert.equal(w.x.page().people[0].person, true)
})
test('borrowing from an agent, and paying back', async () => {
  const w = world(); w.x.account('Reed'); w.x.move('Reed', -5e5); assert.throws(() => w.x.give('Reed', 'hana', 5e4), /nobody called/); await w.say(''); w.x.give('Reed', 'hana', 5e4); assert.deepEqual(w.heard.at(-1), ['Hana', 'Reed 轉了 50,000 給你'])
  assert.match(await w.say('give reed 6萬'), /銀行只有 50,000。[^]*withdraw/); assert.match(await w.say('withdraw 1萬'), /轉了 10,000 到銀行。銀行 60,000　證券戶現金 990,000/); assert.equal(await w.say('give reed 6萬'), ''); assert.equal(w.x.mine('Reed').worth, 1010000); assert.ok(w.heard.some(([n, s]) => n === 'Hana' && s === '你轉了 60,000 給 Reed')); w.x.lend('HANA', 1000); assert.match(await w.say('repay 1000'), /還欠 0/)
})
test('what goes wrong is said in their language', async () => {
  const w = world(); await w.say('')
  for (const [s, re] of [['dance', /沒有「dance」/], ['buy', /要幾股/], ['buy 2330', /要幾股/], ['buy 2330 1.5', /整數/], ['buy 2330 x', /整數/], ['buy 2330 5 x', /限價要是數字/], ['buy NOPE 5', /找不到 NOPE/], ['buy 2330 99999999', /買太多了.*只有 1,000,000/], ['cancel 9', /沒有這張單/], ['give Hana 5', /不能轉給自己/], ['give Nobody 5', /沒有叫 Nobody 的人/], ['give Reed', /例如/], ['give Reed -5', /大於 0/], ['give Reed 9億', /銀行只有 0/], ['withdraw 9億', /不能轉出這麼多/], ['deposit 5', /銀行只有 0/], ['deposit x', /大於 0/], ['repay 5', /沒有欠/], ['find', /要找什麼/]]) assert.match(await w.say(s), re, s)
  assert.match(chinese('Bruno was wiped out on the exchange: 5 A at 3 USD closed, worth -76803.81 now'), /^Bruno 爆倉了，.*剩 -76,804$/); assert.equal(chinese('something new'), 'something new')
  assert.match(chinese('order 5 for 10 2330.TW at 100 TWD failed: you have nothing left in your securities account: 0'), /5 號單沒有成交（10 股 2330）：你的證券戶沒有錢了/)
})
