// The world's side of the sandbox: asks the worker, and replaces it if it ever stops answering.
import { availableParallelism } from 'node:os'; import { Worker } from 'node:worker_threads';

export class Sandbox {
  constructor({ seed = 1, patience = 8000, onLost = () => {} } = {}) { Object.assign(this, { seed, patience, onLost, n: 0, wait: new Map(), slots: new Map(), closed: false }); this.open(); }
  open() {
    this.sent = null;     this.busy = new SharedArrayBuffer(4); const w = (this.worker = new Worker(new URL('./cells.mjs', import.meta.url), { workerData: { busy: this.busy, seed: this.seed }, resourceLimits: { maxOldGenerationSizeMb: 512 } }));
    w.on('message', ({ n, r }) => { const q = this.wait.get(n); if (!q) return; this.wait.delete(n); this.beat = Date.now(); q.ok(r); }); w.on('error', (e) => this.lost(w, e.message)); w.on('exit', () => this.lost(w, 'exit')); this.beat = Date.now();
    clearInterval(this.watch); this.watch = setInterval(() => { if (this.wait.size && Date.now() - Math.max(this.beat, [...this.wait.values()][0].at) > this.patience) this.lost(w, '沒有回應'); }, 1000); this.watch.unref();
  }
  /** Everything that lived in there is gone; whoever was running at the time is named. */
  lost(w, why) { if (this.closed || w !== this.worker) return; const slot = new Int32Array(this.busy)[0], who = [...this.slots].find(([, s]) => s === slot)?.[0] ?? null, waiting = [...this.wait.values()]; this.wait.clear(); this.worker = null; w.terminate(); this.open(); for (const q of waiting) q.ok({ ok: false, error: '沙箱重新啟動了，請再試一次', logs: [], lost: true }); this.onLost(who, why); }
  slot(owner) { if (!this.slots.has(owner)) this.slots.set(owner, this.slots.size + 1); return this.slots.get(owner); }
  ask(job, input) {
    if (job === 'tick') { const { fixed, gone, ...rest } = input; input = { ...rest, runs: input.runs.map((r) => ({ ...r, slot: this.slot(r.owner) })), ...(this.sent !== input.fixedV && { fixed, gone }) }; this.sent = input.fixedV; } // what stands still is told once
    return new Promise((ok) => { const n = ++this.n; this.wait.set(n, { ok, at: Date.now() }); this.worker.postMessage({ n, job, input: input.owner ? { ...input, slot: this.slot(input.owner) } : input }); }); }
  async close() { this.closed = true; clearInterval(this.watch); await this.worker.terminate(); }
}

/** Several workers side by side, so that many residents' code uses many cores, and one that breaks takes few others with it. A resident stays with one worker. */
export class Pool {
  constructor({ size = Math.max(1, Math.min(4, availableParallelism() - 1)), onLost = () => {}, ...o } = {}) { Object.assign(this, { size, onLost, o, boxes: [], home: new Map(), closed: false }); }
  of(owner) { let i = this.home.get(owner); if (i === undefined) { const n = Array(this.size).fill(0); for (const k of this.home.values()) n[k]++; i = n.indexOf(Math.min(...n)); this.home.set(owner, i); } return (this.boxes[i] ??= new Sandbox({ ...this.o, onLost: (who, why) => this.onLost(who, why, (o) => this.home.get(o) === i) })); }
  split(list, owner) { const m = new Map(); for (const l of list) { const b = this.of(owner(l)); if (!m.has(b)) m.set(b, []); m.get(b).push(l); } return [...m]; }
  async ask(job, input) {
    if (job === 'tick') return (await Promise.all(this.split(input.runs, (r) => r.owner).map(([b, runs]) => b.ask(job, { ...input, runs })))).flatMap((r) => (Array.isArray(r) ? r : []));
    if (job === 'states') return Object.assign({}, ...(await Promise.all(this.split(input.list, (l) => l[0]).map(([b, list]) => b.ask(job, { list })))).map((r) => (r.lost ? {} : r))); return this.of(input.owner).ask(job, input);
  }
  async close() { await Promise.all(this.boxes.filter(Boolean).map((b) => b.close())); }
}
