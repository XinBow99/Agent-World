// Message bus. MemoryBus for one process; KafkaBus when KAFKA_BROKERS is set, so engine and gateways can run apart and scale.
import { randomUUID } from 'node:crypto';
export class MemoryBus {
  subs = new Map();
  async subscribe(topic, fn) { (this.subs.get(topic) ?? this.subs.set(topic, []).get(topic)).push(fn); }
  publish(topic, msg) { for (const fn of this.subs.get(topic) ?? []) setImmediate(fn, msg); }
  async close() {}
}
export class KafkaBus {
  static async connect(brokers) {
    const { Kafka, CompressionTypes, Partitioners, logLevel } = (await import('kafkajs')).default; const b = new KafkaBus();
    const kafka = (b.kafka = new Kafka({ clientId: 'genesis', brokers, logLevel: logLevel.ERROR, retry: { retries: 20, initialRetryTime: 500 } })); b.gzip = CompressionTypes.GZIP; b.queue = new Map(); b.consumers = [];
    const admin = kafka.admin(); await admin.connect(); const cfg = (ms) => [{ name: 'retention.ms', value: String(ms) }, { name: 'max.message.bytes', value: '8000000' }];
    const have = new Set(await admin.listTopics()), topics = [['commands', 600000], ['results', 600000], ['frames', 600000], ['chronicle', -1]].map(([t, ms]) => ({ topic: `world.${t}`, numPartitions: 1, replicationFactor: 1, configEntries: cfg(ms) })).filter((t) => !have.has(t.topic)); // one partition: strict order
    if (topics.length) await admin.createTopics({ topics, waitForLeaders: true }).catch((e) => { if (!/exist/i.test(e.message)) throw e; }); await admin.disconnect();
    b.producer = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner }); await b.producer.connect(); return b;
  }
  publish(topic, msg) { const q = this.queue.get(topic) ?? this.queue.set(topic, []).get(topic); q.push({ value: JSON.stringify(msg) }); if (!q.busy) this.flush(topic, q); }
  async flush(topic, q) { q.busy = true; while (q.length) { const messages = q.splice(0, 50); try { await this.producer.send({ topic: `world.${topic}`, messages, acks: 1, compression: this.gzip }); } catch (e) { console.error('kafka send', e.message); if (q.length > 2000) q.splice(0, q.length - 200); await new Promise((r) => setTimeout(r, 500)); } } q.busy = false; }
  async subscribe(topic, fn, { group } = {}) { // no group: every process sees every message
    // Offsets are never committed: everyone reads live from the end, and a commit can fail for good when the host clock steps back.
    const c = this.kafka.consumer({ groupId: `genesis-${group ?? randomUUID()}`, maxWaitTimeInMs: 20, maxBytesPerPartition: 8e6, sessionTimeout: 15000 }); this.consumers.push(c); await c.connect(); 
    c.on(c.events.CRASH, ({ payload }) => { if (payload.restart || this.closed) return; console.error(`${topic}: consumer stopped (${payload.error?.message}), starting a new one`); this.consumers = this.consumers.filter((q) => q !== c); c.disconnect().catch(() => {}); this.revive(topic, fn, { group }); });
    await c.subscribe({ topic: `world.${topic}`, fromBeginning: false });
    const joined = new Promise((r) => c.on(c.events.GROUP_JOIN, r)); await c.run({ autoCommit: false, eachMessage: async ({ message }) => { let m; try { m = JSON.parse(message.value); } catch { return; } if (topic === 'commands' && Date.now() - Number(message.timestamp) > 60000) return; Promise.resolve(fn(m)).catch((e) => console.error(e)); } }); await joined;
  }
  async revive(topic, fn, opt, wait = 1000) { while (!this.closed) { await new Promise((r) => setTimeout(r, wait)); try { await this.subscribe(topic, fn, opt); return console.log(`${topic}: consumer is back`); } catch (e) { console.error(`${topic}: ${e.message}`); wait = Math.min(15000, wait * 2); } } }
  async close() { this.closed = true; await Promise.allSettled([...this.consumers.map((c) => c.disconnect()), this.producer.disconnect()]); }
}
export const openBus = () => (process.env.KAFKA_BROKERS ? KafkaBus.connect(process.env.KAFKA_BROKERS.split(',')) : new MemoryBus());
