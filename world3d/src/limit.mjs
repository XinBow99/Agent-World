/** Token bucket per id: `rate` per second, up to `burst`. */
export class Limiter {
  constructor(rate, burst) { this.rate = rate; this.burst = burst; this.b = new Map(); }
  take(id, now = Date.now()) {
    const q = this.b.get(id) ?? { n: this.burst, t: now }; q.n = Math.min(this.burst, q.n + ((now - q.t) / 1000) * this.rate); q.t = now;
    if (this.b.size > 20000) for (const [k, v] of this.b) if (v.n + ((now - v.t) / 1000) * this.rate >= this.burst) this.b.delete(k); // full buckets carry no information
    this.b.set(id, q); if (q.n < 1) return false; q.n--; return true;
  }
}
