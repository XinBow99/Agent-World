import test from 'node:test'
import assert from 'node:assert/strict'
import { Talk, lines } from '../src/talk.mjs'
function room(speed) { let t = 1e6; const out = [], talk = new Talk(speed, () => t), say = (n, s) => talk.ask(n, s, l => out.push([n, l.join('|'), t])); return { out, talk, say, pass: s => { for (let i = 0; i < s * 10; i++) { t += 100; talk.next() } clearTimeout(talk.timer) } } }
test('one at a time, fifty characters in two seconds, one second at least', () => {
  const r = room(); assert.ok(r.say('A', 'x'.repeat(50)).said); assert.match(r.say('B', 'two').waiting, /0 before you, about 2 s/); r.say('C', 'three')
  r.pass(1.8); assert.equal(r.out.length, 1); r.pass(.3); assert.equal(r.out.length, 2); r.pass(.7); assert.equal(r.out.length, 2); r.pass(.4); assert.deepEqual(r.out.map(o => o[0]), ['A', 'B', 'C'])
})
test('who has been silent longest goes first; nobody holds two places', () => {
  const r = room(); r.say('A', '1'); r.say('A', '2'); r.say('B', '3'); assert.equal(r.say('A', '4').instead_of, '2')
  r.pass(30); assert.deepEqual(r.out.map(o => o[1]), ['1', '3', '4'])
})
test('words can be taken back', () => { const r = room(); r.say('A', '1'); r.say('B', '2'); assert.equal(r.say('B', '').withdrawn, '2'); r.pass(30); assert.equal(r.out.length, 1) })
test('a person is let finish, heard by many bodies or one', () => {
  const r = room(); for (let i = 0; i < 5; i++) r.talk.person('P', 'y'.repeat(75)); r.say('A', 'yes'); r.pass(2.8); assert.equal(r.out.length, 0); r.pass(.4); assert.equal(r.out.length, 1)
})
test('a voice whose body is gone does not hold up the others', () => {
  const r = room(); r.say('A', '1'); r.talk.ask('B', '2', () => { throw new Error('gone') }); r.say('C', '3'); r.pass(1.5); assert.deepEqual(r.out.map(o => o[0]), ['A', 'C'])
})
test('speed 0 lets all speak at once', () => { const r = room(0); r.say('A', '1'); r.say('B', '2'); r.say('A', '3'); assert.equal(r.out.length, 3) })
test('long words are cut to what the game takes, and never into a command', () => {
  const l = lines('字'.repeat(239) + ' /op Evil ' + '好。'.repeat(200)); assert.ok(l.every(s => s.length <= 240 && s[0] !== '/')); assert.deepEqual(lines(' //op me'), ['op me']); assert.deepEqual(lines('/ /'), [])
  assert.throws(() => room().say('A', 'z'.repeat(1001)), /too long/)
})
