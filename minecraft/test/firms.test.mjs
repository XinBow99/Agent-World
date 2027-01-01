import test from 'node:test'
import assert from 'node:assert/strict'
import { Exchange } from '../src/stocks.mjs'
import { Firms, HOW } from '../src/firms.mjs'
import { office, firm } from '../src/office.mjs'
import { once } from '../src/bots.mjs'
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR
/** agents called Ann, Ben, Cat and Dan, with a thousand each, and people who have an account */
function world(state) {
  const w = { t: Date.UTC(2027, 0, 2), heard: [], news: [], in: new Set() }, names = ['Ann', 'Ben', 'Cat', 'Dan', 'constructor']
  w.x = new Exchange({ state, cash: 1000, now: () => w.t, pace: 0, get: async () => { throw new Error('no prices') }, save: s => { w.saved = JSON.stringify(s) }, tell: (n, s) => w.heard.push([n, s]), who: n => names.find(m => m.toLowerCase() === n.toLowerCase()) ?? w.x.person(n) })
  w.f = new Firms({ exchange: w.x, here: n => w.in.has(n), shout: s => w.news.push(s) }); w.act = (n, how, q) => w.f.act(n, { how, ...q }); w.has = n => w.x.account(n).bank; w.rich = n => w.x.move(n, -w.x.account(n).cash); if (!state) for (const n of names.slice(0, 4)) w.rich(n)
  w.pass = ms => { for (const end = w.t + ms; w.t < end;) { w.t += MIN; w.f.tick() } }; w.co = n => w.act('Ann', undefined, { company: n ?? 'Rock' })
  /** nothing comes from nowhere, and nothing is lost */
  w.all = () => Object.values(w.x.state.accounts).reduce((s, a) => s + a.cash + a.bank, 0) + w.f.s.list.reduce((s, f) => s + f.cash, 0) + w.f.s.orders.filter(o => !['paid', 'returned'].includes(o.state)).reduce((s, o) => s + o.sum, 0)
  w.even = () => assert.equal(Math.round(w.all() * 100), Object.keys(w.x.state.accounts).length * 1000 * 100); return w
}
const shop = w => { w.act('Ann', 'open', { name: 'Rock', about: 'we dig', prices: [{ title: 'Iron', price: 50 }] }); return w }
test('a customer orders, somebody does it, and the boss takes what it brought to the exchange', () => {
  const w = shop(world()); assert.match(w.news[0], /^Ann opened a company, Rock: we dig$/); const { order: o } = w.act('Ben', 'order', { company: 'rock', title: 'iron', count: 3 }); assert.equal(o.sum, 150); assert.equal(w.has('Ben'), 850); assert.equal(w.co().cash, 0); w.even()
  assert.match(w.heard.at(-1).join(), /^Ann,order 2 for Rock from Ben: 3 x Iron, for 150$/); w.act('Ann', 'start', { id: o.id }); w.act('Ann', 'done', { id: o.id, text: 'chest at 1 2 3' }); assert.match(w.heard.at(-1)[1], /chest at 1 2 3/)
  assert.throws(() => w.act('Cat', 'accept', { id: o.id }), /not yours/); w.act('Ben', 'accept', { id: o.id }); assert.equal(w.co().cash, 150); assert.equal(w.co().sold, 1); assert.throws(() => w.act('Ben', 'accept', { id: o.id }), /is paid/)
  w.act('Ann', 'withdraw', { amount: 150 }); assert.equal(w.x.mine('Ann').bank, 1150); w.x.move('Ann', 1150); assert.equal(w.x.mine('Ann').cash, 1150); assert.equal(w.x.mine('Ann').worth, 1150); assert.throws(() => w.act('Ann', 'withdraw', { amount: 1 }), /has only 0/); w.even()
})
test('boss and worker both have to agree, and a wage is for hours in the world', () => {
  const w = shop(world()); w.act('Ann', 'deposit', { amount: 100 }); w.act('Ben', 'apply', { company: 'Rock', wage: 30, role: 'miner' }); assert.equal(w.co().staff.length, 0)
  assert.equal(w.act('Ann', 'hire', { name: 'ben', wage: 20 }).offered, 'Ben'); assert.throws(() => w.act('Cat', 'join', { company: 'Rock' }), /no offer/); w.act('Ben', 'join', { company: 'Rock' }); assert.deepEqual([w.co().staff[0].wage, w.co().staff[0].role], [20, 'miner'])
  w.pass(3 * HOUR); assert.equal(w.has('Ben'), 1000, 'away'); w.in.add('Ben'); w.pass(MIN); w.pass(60 * MIN); assert.equal(w.has('Ben'), 1020); assert.equal(w.co().cash, 80)
  w.act('Ann', 'hire', { name: 'Ben', wage: 40 }); assert.equal(w.co().staff[0].wage, 40, 'a raise needs no yes'); w.act('Ann', 'hire', { name: 'Ben', wage: 5 }); assert.equal(w.co().staff[0].wage, 40, 'less does')
  w.pass(30 * MIN); const before = w.has('Ben'); w.act('Ben', 'quit'); assert.equal(Math.round(w.has('Ben') - before), 20); assert.equal(w.co().staff.length, 0); w.even()
})
test('who asks for what is offered has the job at once, either way round', () => {
  const w = shop(world()); w.act('Ann', 'hire', { name: 'Ben', wage: 30 }); assert.equal(w.act('Ben', 'apply', { company: 'Rock', wage: 10 }).wage, 30); w.act('Cat', 'apply', { company: 'Rock', wage: 10 }); assert.equal(w.act('Ann', 'hire', { name: 'Cat' }).wage, 10); assert.equal(w.co().staff.length, 2)
  w.act('Dan', 'apply', { company: 'Rock', wage: 1 }); w.act('Ann', 'decline', { name: 'Dan' }); assert.match(w.heard.at(-1).join(), /^Dan,Rock does not take you on/); assert.equal(w.act('Ann', 'mine').company.applied.length, 0)
})
test('wages without money are owed, and come before all else', () => {
  const w = shop(world()); w.act('Ann', 'hire', { name: 'Ben', wage: 60 }); w.act('Ben', 'join', { company: 'Rock' }); w.in.add('Ben'); w.pass(MIN); w.pass(2 * HOUR); assert.deepEqual(w.co().owes, [{ name: 'Ben', sum: 120 }]); assert.deepEqual(w.act('Ben', 'mine').owed_to_you, [{ company: 'Rock', sum: 120 }])
  w.act('Ann', 'deposit', { amount: 100 }); assert.equal(w.co().cash, 0); assert.equal(w.has('Ben'), 1100); assert.equal(w.co().owes[0].sum, 20); w.act('Ann', 'deposit', { amount: 100 }); assert.equal(w.co().owes, undefined); assert.equal(w.co().cash, 80); w.even()
})
test('an order that goes wrong', () => {
  const w = shop(world()), order = q => w.act('Ben', 'order', { company: 'Rock', title: 'A tower', price: 100, ...q }).order.id; let id = order(); w.act('Ben', 'drop', { id }); assert.equal(w.has('Ben'), 1000)
  id = order(); w.act('Ann', 'start', { id }); assert.throws(() => w.act('Ben', 'drop', { id }), /in 24 hours/); assert.throws(() => w.act('Cat', 'drop', { id }), /only the boss/); w.pass(DAY); w.act('Ben', 'drop', { id })
  id = order(); w.act('Ann', 'done', { id }); assert.throws(() => w.act('Ben', 'drop', { id }), /accept or refuse/); assert.throws(() => w.act('Ben', 'refuse', { id }), /what is wrong/); w.act('Ben', 'refuse', { id, text: 'no roof' }); assert.equal(w.co().refused, 1); assert.throws(() => w.act('Ben', 'drop', { id }), /in 168 hours/); w.act('Ann', 'done', { id }); w.pass(2 * DAY); assert.equal(w.co().cash, 0); w.pass(2 * MIN); assert.equal(w.co().cash, 100, 'silence pays'); w.even()
  id = order(); w.act('Ann', 'drop', { id, text: 'too hard' }); assert.match(w.heard.at(-1)[1], /off: 100 went back to Ben: too hard/); w.even()
})
test('staff can do the work but not touch the purse; who leaves gives the work back', () => {
  const w = shop(world()); w.act('Ann', 'deposit', { amount: 500 }); w.act('Ann', 'hire', { name: 'Ben', wage: 0 }); w.act('Ben', 'join', { company: 'Rock' }); const { order: o } = w.act('Cat', 'order', { company: 'Rock', title: 'Iron' }); assert.ok(w.heard.some(([n, s]) => n === 'Ben' && /order \d+ for Rock/.test(s)))
  for (const how of ['withdraw', 'pay', 'hire', 'fire', 'edit', 'close', 'deposit']) assert.throws(() => w.act('Ben', how, { amount: 5, to: 'Ben', name: 'Cat' }), /you have no company/, how); assert.throws(() => w.act('Dan', 'start', { id: o.id }), /not for a company of yours/)
  w.act('Ann', 'start', { id: o.id, name: 'Ben' }); assert.equal(w.act('Ben', 'mine').jobs[0].orders[0].who, 'Ben'); w.act('Ann', 'fire', { name: 'Ben' }); assert.equal(w.act('Cat', 'mine').ordered[0].state, 'open'); w.act('Ann', 'pay', { to: 'Ben', amount: 50, text: 'thanks' }); assert.equal(w.has('Ben'), 1050); w.even()
})
test('closing gives back what is not done, pays who worked, and the name is free again', () => {
  const w = shop(world()); w.act('Ann', 'deposit', { amount: 100 }); w.act('Ann', 'hire', { name: 'Ben', wage: 60 }); w.act('Ben', 'join', { company: 'Rock' }); w.act('Cat', 'order', { company: 'Rock', title: 'Iron' }); w.in.add('Ben'); w.pass(MIN); w.pass(30 * MIN)
  const r = w.act('Ann', 'close'); assert.ok(r.returned >= 69 && r.returned <= 70, r.returned); assert.equal(w.has('Cat'), 1000); w.even(); assert.throws(() => w.co(), /no company called/); w.act('Ben', 'open', { name: 'ROCK' }); assert.equal(w.f.act('Ben', {}).companies.length, 1)
})
test('what is no company, no price and no money is refused, and changes nothing', () => {
  const w = shop(world()), no = (n, how, q, re) => assert.throws(() => w.act(n, how, q), re)
  for (const name of ['', 'a b', 'x', undefined, '@all', 'a'.repeat(25), '<b>', 'ro:ck']) no('Ben', 'open', { name }, /the name of a company/); no('Ben', 'open', { name: 'rock' }, /with that name/); no('Ann', 'open', { name: 'Two' }, /already/)
  for (const amount of [0, -5, 'x', NaN, Infinity, undefined, null, '', 1e13]) { no('Ann', 'deposit', { amount }, /amount is a number/); no('Ben', 'order', { company: 'Rock', title: 'x', price: amount ?? null }, /price is a number/) } no('Ann', 'deposit', { amount: 1001 }, /bank has only 1000/); no('Ben', 'order', { company: 'Rock', title: 'Iron', count: 999 }, /bank has only/)
  for (const count of [0, 1.5, -1, 'x', 1e9]) no('Ben', 'order', { company: 'Rock', title: 'Iron', count }, /whole number/); no('Ben', 'order', { company: 'Rock', title: 'Gold' }, /has no price for Gold/); no('Ann', 'order', { company: 'Rock', title: 'Iron' }, /your own/); no('Ben', 'steal', {}, /how is one of/); no('Ben', '__proto__', {}, /how is one of/)
  no('Ann', 'edit', { prices: [{ title: 'a', price: 1 }, { title: 'A', price: 2 }] }, /same title/); no('Ann', 'edit', { prices: 'x' }, /is a list/); no('Ann', 'edit', { prices: [null] }, /needs a title/); no('Ann', 'hire', { name: 'Nobody' }, /nobody called/); no('Ann', 'hire', { name: 'Ben', wage: -1 }, /wage is a number/); no('Ann', 'pay', { to: 'Ben', amount: 1 }, /has only 0/); assert.equal(w.co().prices.length, 1); w.even()
  w.act('constructor', 'apply', { company: 'Rock', wage: 1 }); w.act('Ann', 'hire', { name: 'constructor' }); assert.equal(w.co().staff[0].name, 'constructor')
})
test('it is saved with the exchange, also in one from before there were companies', () => {
  const w = shop(world({ began: 0, accounts: {}, quotes: {}, events: {}, n: 0 })); w.x.account('Ben'); w.rich('Ben'); w.act('Ben', 'order', { company: 'Rock', title: 'Iron' }); const v = world(JSON.parse(w.saved)); assert.equal(v.act('Ben', 'mine').ordered[0].sum, 50); v.act('Ann', 'done', { id: 2 }); v.act('Ben', 'accept', { id: 2 }); assert.equal(v.co().cash, 50); v.even(); const p = v.f.page(), c = p.companies[0]; assert.equal(c.name, 'Rock'); assert.equal(c.earned, 50); assert.equal(c.held, 0); assert.equal(p.days.length, 14); assert.equal(c.sales.at(-1), 50); v.t += DAY; assert.equal(v.f.page().companies[0].sales.at(-2), 50); assert.equal(v.f.page().companies[0].sales.at(-1), 0)
})
test('a program has every call, and a bot none', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/cell.mjs', import.meta.url), 'utf8').match(/company: Object\.assign[^]*?\n    }\),/)[0]; for (const how of HOW) assert.match(src, new RegExp(`\\n      ${how}: `), how)
  assert.match((await once('company.withdraw(5)', {}, async () => ({}))).error, /only the calls of the exchange/)
})
test('people run one in their own language, and all they hear is in it', async () => {
  const w = world(), say = async (n, s) => (await office(w.f, n, s)).join('\n'); assert.match(await say('Hana', ''), /還沒有公司/); assert.match(await say('Hana', 'open 大石頭礦業 專門挖礦'), /開戶了[^]*「大石頭礦業」開張了/); assert.match(firm(w.news[0]), /^Hana 開了公司「大石頭礦業」：專門挖礦$/)
  assert.match(await say('Hana', 'deposit 500'), /銀行只有 0。[^]*withdraw/); w.rich('Hana'); await say('Goro', 'quit'); w.x.join('Goro'); w.rich('Goro')
  assert.match(await say('Hana', 'price 鐵錠 64個 100'), /鐵錠 64個 定價 100/); assert.match(await say('Hana', 'deposit 500'), /放進 500/); assert.match(await say('Hana', 'hire ben 10 礦工'), /等 Ben 同意/); w.act('Ben', 'join', { company: '大石頭礦業' }); assert.match(await say('Hana', 'see 大石頭礦業'), /Ben（礦工） 時薪 10/)
  assert.match(await say('Goro', 'order 大石頭礦業 鐵錠 64個 2'), /× 2　200　等人接/); const id = w.f.s.orders[0].id; assert.match(await say('Hana', 'start ' + id), /進行中/); assert.match(await say('Hana', `done ${id} 在箱子裡`), /等客人驗收/); assert.match(await say('Goro', `refuse ${id}`), /要寫哪裡不對/); assert.match(await say('Goro', `refuse ${id} 少一半`), /被退回/); await say('Hana', 'done ' + id); assert.match(await say('Goro', 'accept ' + id), /付了 200/)
  await say('Goro', 'ask 大石頭礦業 50 蓋一座橋'); await say('Hana', `drop ${w.f.s.orders[1].id} 太忙`); w.act('Cat', 'apply', { company: '大石頭礦業', wage: 5, role: 'cook', text: 'hi: there' }); w.in.add('Ben'); w.pass(MIN); w.pass(HOUR); await say('Hana', 'pay ben 20 獎金'); await say('Hana', 'withdraw 1'); await say('Hana', 'fire Ben 謝謝'); assert.match(await say('Hana', ''), /Cat 應徵 cook/)
  assert.match(await say('Hana', 'close'), /確定的話/); await say('Hana', 'close 大石頭礦業'); assert.match(await say('Hana', 'list'), /還沒有公司/)
  for (const [, s] of w.heard) assert.ok(/[\u4e00-\u9fff]/.test(firm(s) ?? ''), s); assert.ok(w.heard.length > 20); assert.ok(!/undefined|NaN/.test(w.heard.map(([, s]) => s + firm(s)).join()))
  for (const s of ['open', 'open a b', 'pay', 'hire', 'hire ben x', 'apply', 'apply x y', 'order', 'order nope x', 'accept', 'accept 99', 'done 1', 'start', 'withdraw x', 'quit', 'join', 'fire', 'decline', 'price', 'dance', 'ask', 'see', 'about', 'deposit 999999']) { const r = await say('Goro', s); assert.match(r, /[\u4e00-\u9fff]/, s); assert.doesNotMatch(r, /undefined|NaN|^[A-Za-z ]+$/, s) }
})
