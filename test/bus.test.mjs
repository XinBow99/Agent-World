import test from 'node:test'; import assert from 'node:assert/strict'; import { KafkaBus } from '../src/bus.mjs';
test('a consumer that dies for good is replaced, keeps its group, and never commits offsets', async () => {
  const made = [], b = new KafkaBus(); b.consumers = []; b.producer = { disconnect: async () => {} };
  b.kafka = { consumer: (o) => { const on = {}, c = { o, events: { CRASH: 'crash', GROUP_JOIN: 'join' }, on: (k, f) => (on[k] = f), fire: (k, p) => on[k]?.({ payload: p }), connect: async () => { if (made.length === 2) throw new Error('broker away'); }, subscribe: async () => {}, disconnect: async () => {}, run: async (r) => { c.r = r; setImmediate(() => on.join({})); } }; made.push(c); return c; } };
  const got = []; await b.subscribe('commands', (m) => { got.push(m.n); }, { group: 'engine' }); assert.equal(made[0].r.autoCommit, false); made[0].fire('crash', { restart: true, error: new Error('x') }); assert.equal(made.length, 1);
  made[0].fire('crash', { restart: false, error: new Error('clock') }); while (made.length < 3 || !made[2].r) await new Promise((r) => setTimeout(r, 50)); assert.equal(made[2].o.groupId, 'genesis-engine'); await made[2].r.eachMessage({ message: { value: '{"n":7}', timestamp: String(Date.now()) } }); assert.deepEqual(got, [7]); await b.close();
  made[2].fire('crash', { restart: false, error: new Error('x') }); await new Promise((r) => setTimeout(r, 1200)); assert.equal(made.length, 3, 'nothing is revived after closing');
});
