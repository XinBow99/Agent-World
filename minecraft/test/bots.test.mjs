import test from 'node:test'
import assert from 'node:assert/strict'
import { Bots, once } from '../src/bots.mjs'
/** an exchange that only counts */
const market = () => ({ up: true, known: false, asked: [], async refresh() { this.known = true }, live() { return this.known && this.up }, async act(n, q) { this.asked.push([n, q]); if (q.how === 'buy' && q.shares > 9) throw new Error('too much'); return q.how ? { ok: q.how } : { stocks: [{ symbol: 'A', price: 5 }] } } })
test('a program asks the exchange, and what it returns comes back the next minute', async () => {
  const exchange = market(), b = new Bots({ exchange }); assert.match((await b.set('A', { code: "const n = (args.n ?? 0) + 1; if (n === 2) stocks.buy('A', 3); log('run', n, stocks('A').stocks[0].price); return { n }" })).market, /open/)
  await b.tick(); await b.tick(); const s = await b.set('A', {}); assert.deepEqual(s.returned, { n: 2 }); assert.equal(s.runs, 2); assert.deepEqual(s.log, ['run 1 5', 'run 2 5']); assert.equal(exchange.asked.filter(([, q]) => q.how === 'buy').length, 1)
})
test('it has no body, and cannot start another', async () => {
  for (const code of ['say("hi")', 'dig(1, 2, 3)', 'wait(1)', 'return me()', 'stocks.bot("1")']) assert.match((await once(code, {}, async () => ({}))).error, /only the calls of the exchange/)
  assert.match((await once('return typeof process + typeof fetch + typeof require', {}, async () => ({}))).value, /^(undefined){3}$/)
})
test('one that never ends is ended, and one that asks for ever too', async () => {
  assert.match((await once('for (;;) {}', {}, async () => ({}))).error, /./); assert.match((await once('for (;;) stocks()', {}, () => new Promise(r => setTimeout(r, 20, {})), 500)).error, /more than 0.5 seconds/)
})
test('a failure is told once; ten in a row stop it; what it knew is kept', async () => {
  const heard = [], exchange = market(), b = new Bots({ exchange, tell: (n, t) => heard.push(t), run: async (code, args) => args.k ? { error: 'bad', log: [] } : { value: { k: 1 }, log: [] } }); await b.set('A', { code: 'x' })
  for (let i = 0; i < 20; i++) await b.tick(); const s = await b.set('A', {}); assert.equal(s.on, false); assert.equal(s.runs, 11); assert.deepEqual(s.returned, { k: 1 }); assert.equal(heard.length, 2); assert.match(heard[1], /10 times/)
})
test('closed markets, off, a new one, and a restart', async () => {
  const exchange = market(); let saved; const b = new Bots({ exchange, save: s => { saved = JSON.stringify(s) }, run: async () => ({ value: 7, log: [] }) }); exchange.up = false
  assert.match((await b.set('A', { code: 'x' })).market, /closed/); await b.tick(); assert.equal((await b.set('A', {})).runs, 0); exchange.up = true; await b.tick()
  const c = new Bots({ exchange, state: JSON.parse(saved), run: async (code, args) => ({ value: args + 1, log: [] }) }); await c.tick(); assert.equal((await c.set('A', {})).returned, 8)
  await c.set('A', { off: true }); assert.deepEqual(await c.set('A', {}), { none: true }); assert.deepEqual(await c.set('constructor', {}), { none: true }); await assert.rejects(c.set('A', { code: ' ' }), /code of/)
})
test('a slow one is not started twice, and holds nobody else up', async () => {
  let go, n = 0; const b = new Bots({ exchange: market(), run: code => code === 'slow' ? (n++, new Promise(r => { go = () => r({ value: 1, log: [] }) })) : Promise.resolve({ value: 1, log: [] }) }); await b.set('S', { code: 'slow' }); await b.set('Q', { code: 'quick' })
  const one = b.tick(); await new Promise(r => setTimeout(r, 5)); await b.tick(); assert.equal(n, 1); assert.equal((await b.set('Q', {})).runs, 2); go(); await one; assert.equal((await b.set('S', {})).runs, 1)
})
