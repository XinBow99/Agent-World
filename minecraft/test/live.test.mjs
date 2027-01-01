import test from 'node:test'
import assert from 'node:assert/strict'
import { Live, Land, died } from '../src/live.mjs'
test('lines are numbered, and a page that asks again gets only what is new', () => {
  const l = new Live({ now: () => 5 }); l.take({ news: [{ kind: 'say', who: 'Ann', world: 'city', text: 'hi' }, { kind: 'join', who: 'Ben', world: 'city' }], here: [{ name: 'Ann', world: 'city', agent: true }, { name: 'Cat', world: 'creative' }] })
  const p = l.page({}, n => n === 'Ann' ? 'dig' : 'never'); assert.deepEqual(p.lines.map(x => [x.n, x.kind, x.who]), [[1, 'say', 'Ann'], [2, 'join', 'Ben']]); assert.equal(p.here[0].doing, 'dig'); assert.equal(p.here[1].doing, undefined)
  l.add({ kind: 'news', text: 'x' }); assert.deepEqual(l.page({ after: 2 }).lines.map(x => x.n), [3]); assert.deepEqual(l.page({ after: 3 }).lines, [])
  assert.deepEqual(l.page({ before: 3 }).lines.map(x => x.n), [1, 2])
})
test('who was seen first keeps their place, and so their colour, also after a restart', () => {
  let kept; const l = new Live({ save: s => { kept = JSON.stringify(s) } }); for (const who of ['Ann', 'Ben', 'Ann']) l.add({ kind: 'say', who, text: 'a' }); l.keep()
  const m = new Live({ state: JSON.parse(kept) }); m.add({ kind: 'say', who: 'Cat', text: 'b' }); assert.deepEqual(m.page().who, ['Ann', 'Ben', 'Cat']); assert.equal(m.page().last, 4)
})
test('a page that knows more than the book is told to begin anew', () => { const l = new Live(); l.add({ kind: 'say', who: 'Ann', text: 'a' }); const p = l.page({ after: 90 }); assert.equal(p.anew, true); assert.equal(p.lines.length, 1) })
test('the book does not grow for ever', () => { const l = new Live(); for (let i = 0; i < 3100; i++) l.add({ kind: 'say', who: 'Ann', text: 'a' }); assert.equal(l.s.lines.length, 3000); assert.equal(l.page().first, 101); assert.equal(l.page().lines.length, 300) })
test('a death is told in Chinese where there are words for it, else as the game says it', () => {
  assert.equal(died({ key: 'death.attack.mob', args: ['Ann', 'entity.minecraft.zombie'] }), '被殭屍打死了'); assert.equal(died({ key: 'death.attack.arrow.item', args: ['Ann', 'entity.minecraft.skeleton', 'Bow'] }), '被骷髏射死了')
  assert.equal(died({ key: 'death.attack.player', args: ['Ann', 'Ben'] }), '被 Ben 打死了'); assert.equal(died({ key: 'death.attack.drown.player', args: ['Ann', 'Ben'] }), '淹死了'); assert.equal(died({ key: 'death.fell.accident.generic', args: ['Ann'] }), '從高處摔死了'); assert.equal(died({ key: 'death.attack.nonsense' }), null)
  const l = new Live(); l.add({ kind: 'death', who: 'Ann', text: 'Ann was eaten away by the rain' }); assert.equal(l.page().lines[0].text, 'was eaten away by the rain')
})
test('the page shows about where somebody is, and how long they have neither gone anywhere nor done anything', () => {
  let t = 0; const l = new Live({ now: () => t }), at = (x, more) => l.take({ here: [{ name: 'Ann', world: 'city', agent: true, x, y: 64.2, z: -13, ...more }] }), ann = () => l.page().here[0]
  at(101); t = 60e3; at(102); assert.deepEqual([ann().x, ann().z, ann().still, 'y' in ann()], [104, -16, 60, false]); l.did('Ann', 'say'); l.did('Ann', 'wait'); assert.equal(ann().still, 60); l.did('Ann', 'dig'); assert.equal(ann().still, 0)
  t = 120e3; at(140); assert.equal(ann().still, 0); t = 180e3; l.take({ here: [] }); assert.deepEqual(l.page().away, [['Ann', 120e3]]); const p = l.page({}, undefined, false); assert.equal(p.away, undefined)
  at(140); assert.equal('x' in l.page({}, undefined, false).here[0], false)
})
test('of the land a page gets what has changed, and another world begins a map of its own', () => {
  let kept; const l = new Land({ of: 'a', save: s => { kept = JSON.parse(JSON.stringify(s)) } }); l.take({ inks: ['', '#fff'], worlds: { city: { '0,0': 'AA', '0,1': 'BB' } } }); const { n } = l.page('city'); l.take({ worlds: { city: { '0,0': 'AA', '0,1': 'CC' } } })
  assert.deepEqual(l.page('city', n).chunks, { '0,1': 'CC' }); assert.deepEqual(Object.keys(l.page('city').chunks).sort(), ['0,0', '0,1']); assert.deepEqual(l.page('constructor').chunks, {}); assert.equal(l.page('city', 99).anew, true)
  l.keep(); assert.equal(Object.keys(new Land({ state: kept, of: 'a' }).page('city').chunks).length, 2); assert.deepEqual(new Land({ state: kept, of: 'b' }).page('city').chunks, {})
})
