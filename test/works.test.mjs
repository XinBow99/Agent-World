import test from 'node:test'; import assert from 'node:assert/strict';
import { World } from '../src/world.mjs'; import { invoke } from '../src/tools.mjs';
const fresh = () => { const w = new World({ seed: 42 }); w.awaken({ off: ['aging', 'raiders', 'nests', 'wild'] }); const [a, b] = ['Ada', 'Bob'].map((name) => w.join({ name, key: name })); Object.assign(b, { x: a.x, y: a.y, planet: a.planet, layer: a.layer }); return { w, a, b }; };
const act = async (w, a, tool, args) => { const p = invoke(w, a, tool, args); for (let i = 0; a.act && i < 4000; i++) w.step(); const r = await p; assert.ok(r.ok, `${tool}: ${r.text}`); return r; };
const reload = (w) => World.load(w.serialize());

test('tunes: as first played, how many know them, and still there for watchers once forgotten', async () => {
  const { w, a, b } = fresh(); w.invAdd(a.inv, 'stick', 5); w.invAdd(a.inv, 'stone', 5);
  await act(w, a, 'play', { notes: ['stick 40 2 1', 'stone 30 3 0.5', 'stick 60 1 1'], name: '晨歌' }); const [t] = w.viewWorks().tunes.list;
  assert.equal(t.name, '晨歌'); assert.equal(t.by, 'Ada'); assert.equal(t.knows, 2); assert.deepEqual(t.notes.map((n) => [n[0], n[2], n[3]]), [['wood', 2, 1], ['stone', 3, 0.5], ['wood', 1, 1]]);
  const score = JSON.stringify(t.notes); await act(w, a, 'play', { tune: t.id }); assert.equal(JSON.stringify(w.viewWorks().tunes.list[0].notes), score, 'later, looser performances do not change the record');
  const old = reload(w); delete old.nature.em.tunes[t.id].score; assert.equal(old.viewWorks().tunes.list[0].notes.length, 3, 'a tune from before the record is given as someone remembers it');
  a.tunes = []; b.tunes = []; w.sweepTunes(); const gone = reload(w).viewWorks().tunes.list[0]; assert.equal(gone.knows, 0); assert.ok(gone.gone >= 0); assert.equal(JSON.stringify(gone.notes), score);
});

test('books: copies are counted with their original, and a lost book stays on record', async () => {
  const { w, a } = fresh(); w.addItem({ id: 'blank_book', zh: '空白書', h: 0, e: 0, n: 0, v: 0, blank: true }); w.invAdd(a.inv, 'blank_book', 3); await act(w, a, 'write_book', { title: '海的故事', text: '很久以前，海是甜的。' }); const id = Object.keys(a.inv).find((k) => k.startsWith('book_'));
  await act(w, a, 'copy_book', { item: id }); w.items[id].book.wear = 90; await act(w, a, 'copy_book', { item: id }); let B = w.viewWorks().books.list;
  assert.equal(B.length, 1, 'even a copy with holes is the same book'); assert.equal(B[0].copies, 3); assert.equal(B[0].text, '很久以前，海是甜的。'); assert.equal(B[0].wear, 0, 'the best copy counts');
  for (const k in a.inv) if (k.startsWith('book_')) delete a.inv[k]; B = reload(w).viewWorks().books.list; assert.equal(B[0].copies, 0); assert.equal(B[0].text, '很久以前，海是甜的。');
});

test('signs and notes: who wrote them, newest first; letters stay private; old saves work', async () => {
  const { w, a, b } = fresh(); w.invAdd(a.inv, 'sign', 2); const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => w.at(a.planet, a.layer, a.x + x, a.y + y)).find((c) => c && c.b.id === 'air' && !c.g.liquid);
  await act(w, a, 'build', { item: 'sign', x: spot.x, y: spot.y, text: '往東有水' }); let [s] = w.viewWorks().signs.list; assert.deepEqual([s.text, s.by, s.x, s.y], ['往東有水', 'Ada', spot.x, spot.y]);
  await act(w, b, 'configure', { x: spot.x, y: spot.y, text: '這裡是我的' }); [s] = w.viewWorks().signs.list; assert.deepEqual([s.text, s.by], ['這裡是我的', 'Bob'], 'whoever wrote the words, not whoever owns the board');
  delete w.metaAt(a.planet, a.layer, spot.i).wrote; assert.equal(reload(w).viewWorks().signs.list[0].by, 'Ada'); await act(w, a, 'note', { text: '第一則' }); await act(w, a, 'note', { text: '第二則' }); w.writeLetter(a, 'Bob', '不可告人', 'Ada');
  const all = w.viewWorks(); assert.deepEqual(all.notes.list.map((n) => n.text), ['第二則', '第一則']); assert.ok(!JSON.stringify(all).includes('不可告人'));
  a.notes = Array.from({ length: 200 }, (_, i) => `${i}`.padEnd(500, 'x')); const n = w.viewWorks().notes; assert.ok(n.more > 0 && n.list.length + n.more === 200, 'the list has a limit and says what it leaves out');
  const plain = new World({ seed: 1 }); assert.deepEqual(plain.viewWorks().tunes, { list: [], more: 0 });
});
