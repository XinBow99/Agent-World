import test from 'node:test'
import assert from 'node:assert/strict'
import { Places } from '../src/places.mjs'

const body = (bot = null, coming = null) => ({ body: { bot, coming } })

test('names of those who are away take no place', () => {
  const agents = new Map(Array.from({ length: 50 }, (_, i) => ['Away' + i, body()])), places = new Places(agents, 2)
  assert.equal(places.taken, 0); places.ask(undefined); places.ask(agents.get('Away3'))
})
test('full is full for who is not in, also while others are still on their way', () => {
  const agents = new Map([['In', body({})], ['Coming', body(null, Promise.resolve())], ['Away', body()]]), places = new Places(agents, 2)
  assert.equal(places.taken, 2)
  assert.throws(() => places.ask(agents.get('Away')), /the world is full: 2 agents/); assert.throws(() => places.ask(undefined), /full/)
  places.ask(agents.get('In')); places.ask(agents.get('Coming'))
  agents.get('In').body.bot = null; places.ask(agents.get('Away'))
})
