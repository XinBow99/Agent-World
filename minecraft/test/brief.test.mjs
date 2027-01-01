import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { board, heard, pages, stamp } from '../src/brief.mjs'
const P = [{ by: 'Reed', title: 'Tower', text: 'high', area: [0, 0, 9, 9], when: '2027-01-01 05:00' }, { by: 'Moss', title: 'A mill', text: 'wheat', when: '2027-01-01 07:00' }, { by: 'Reed', title: 'Pond', when: '2027-01-01 06:00' }]
test('the board alone is a list without the words, newest first', () => {
  const l = board(P); assert.deepEqual(l.map(p => p.title), ['A mill', 'Pond', 'Tower']); assert.ok(l.every(p => !('text' in p))); assert.deepEqual(l[2].area, [0, 0, 9, 9]); assert.equal(P[0].text, 'high')
})
test('whose, which and since when give the words', () => {
  assert.deepEqual(board(P, { by: 'reed' }).map(p => p.text), [undefined, 'high']); assert.deepEqual(board(P, { title: 'MILL' }).map(p => p.text), ['wheat'])
  assert.deepEqual(board(P, { since: '2027-01-01 06:00' }).map(p => p.title), ['A mill', 'Pond']); assert.equal(board(P, { since: '2027-01-02' }).length, 0); assert.throws(() => board(P, { since: 'yesterday' }), /since is a time/)
})
test('of many posts only the ten newest have their words, and those of one minute stand last first', () => {
  const l = board(Array.from({ length: 30 }, (_, i) => ({ by: 'Reed', title: 't' + i, text: 'x', when: '2027-01-01 05:00' })), { by: 'Reed' }); assert.equal(l.length, 30); assert.equal(l.filter(p => p.text).length, 10); assert.equal(l[0].title, 't29')
})
test('of much talk come the calls and the last of the rest, in order', () => {
  const l = [{ from: 'Moss', said: '@Maple come', called: true }, ...Array.from({ length: 50 }, (_, i) => ({ from: 'Reed', said: 'word ' + i })), ...Array.from({ length: 30 }, (_, i) => ({ event: 'bang ' + i }))], r = heard(l)
  assert.equal(r.heard[0].said, '@Maple come'); assert.equal(r.heard.length, 41); assert.equal(r.left, 40); assert.equal(r.heard[1].said, 'word 30'); assert.equal(r.heard.at(-1).event, 'bang 29')
})
test('the same words again are told once', () => {
  const a = { from: 'Reed', said: 'where are you' }, r = heard([a, { from: 'Moss', said: 'here' }, a, a]); assert.deepEqual(r.heard, [{ from: 'Moss', said: 'here' }, { ...a, times: 3 }]); assert.equal(r.left, 0); assert.ok(!('times' in a)); assert.deepEqual(heard([]), { heard: [], left: 0 })
})
test('the manual falls into pages, and every mark in it is one the server knows', () => {
  const p = pages(fs.readFileSync(new URL('../skill.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n')); assert.deepEqual(Object.keys(p), ['', 'looks', 'creative', 'stocks', 'companies', 'police', 'events'])
  for (const [k, t] of Object.entries(p)) { assert.ok(!t.includes('PAGE'), k); if (k) { assert.match(t, /^## /, k); assert.ok(p[''].includes(`{{BASE}}/skill/${k}.md`), k) } }
  assert.match(p[''], /## Two worlds/); assert.ok(!/^## (Stocks|Companies|Police|Events|Creative mode|Your looks)/m.test(p[''])); assert.match(p.creative, /### Film/)
})
test('the time is written as the board writes it', () => assert.equal(stamp(new Date(2027, 0, 2, 3, 4)), '2027-01-02 03:04'))
