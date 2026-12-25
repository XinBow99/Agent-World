// Kafka between the world and those who serve the audience. The world never waits for it: if it is away, news is dropped and watchers start over from a fresh picture.
import { randomUUID } from 'node:crypto';
const T = (t) => `world3d.${t}`;
export class Bus {
  static async connect(brokers) {
    const { Kafka, CompressionTypes, Partitioners, logLevel } = (await import('kafkajs')).default, b = new Bus(); Object.assign(b, { gzip: CompressionTypes.GZIP, queue: new Map(), consumers: new Set(), closed: false }); b.kafka = new Kafka({ clientId: 'genesis-3d', brokers, logLevel: logLevel.ERROR, retry: { retries: 20, initialRetryTime: 300 } });
    const admin = b.kafka.admin(); await admin.connect(); const have = new Set(await admin.listTopics()), topics = ['news', 'eyes'].filter((t) => !have.has(T(t))).map((t) => ({ topic: T(t), numPartitions: 1, replicationFactor: 1, configEntries: [{ name: 'retention.ms', value: '600000' }, { name: 'segment.bytes', value: '33554432' }] })); // one partition: strict order; ten minutes are plenty
    if (topics.length) await admin.createTopics({ topics, waitForLeaders: true }).catch((e) => { if (!/exist/i.test(e.message)) throw e; }); await admin.disconnect(); b.producer = b.kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner }); await b.producer.connect(); return b;
  }
  publish(topic, msg) { let q = this.queue.get(topic); if (!q) this.queue.set(topic, (q = [])); q.push(msg); if (q.length > 5000) q.splice(0, 4000); if (!q.busy) { q.busy = true; setTimeout(() => this.flush(topic, q), 40); } } // what happens close together travels together
  async flush(topic, q) { while (q.length && !this.closed) { const list = q.splice(0, 500); try { await this.producer.send({ topic: T(topic), acks: 1, compression: this.gzip, messages: [{ value: JSON.stringify(list) }] }); } catch (e) { if (!this.closed) console.error('kafka', e.message); await new Promise((r) => setTimeout(r, 500)); } } q.busy = false; }
  /** Everybody hears everything from now on. */
  async subscribe(topic, fn) {
    const c = this.kafka.consumer({ groupId: `genesis-3d-${randomUUID()}`, maxWaitTimeInMs: 50, sessionTimeout: 15000 }); this.consumers.add(c); await c.connect(); c.on(c.events.CRASH, async ({ payload }) => { if (payload.restart || this.closed) return; console.error(`${topic}: ${payload.error?.message}`); this.consumers.delete(c); c.disconnect().catch(() => {}); while (!this.closed) { await new Promise((r) => setTimeout(r, 1500)); try { return await this.subscribe(topic, fn); } catch (e) { console.error(e.message); } } });
    await c.subscribe({ topic: T(topic), fromBeginning: false }); const joined = new Promise((r) => c.on(c.events.GROUP_JOIN, r)); await c.run({ autoCommit: false, eachMessage: async ({ message }) => { let l; try { l = JSON.parse(message.value); } catch { return; } for (const m of l) try { fn(m); } catch (e) { console.error(e); } } }); await joined;
  }
  async close() { this.closed = true; await Promise.allSettled([...this.consumers, this.producer].map((c) => c.disconnect())); }
}
