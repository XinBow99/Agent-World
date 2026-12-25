// What a spectator is sent: a whole frame first and now and then after, and in between only what changed. Most of a frame is the same as the one before it.
const SLOW = ['polities', 'ext', 'era', 'planets', 'watch', 'still', 'hazards', 'climate'], WHOLE = 1200;
export class Lean {
  last = {}; mobs = null; since = 0;
  /** Nobody is watching: the next frame starts afresh. */
  reset() { this.last = {}; this.mobs = null; }
  next(f) {
    const now = new Map((f.mobs ?? []).map((m) => [m[0], JSON.stringify(m)])), was = this.mobs, whole = !was || f.t < this.since || f.t - this.since >= WHOLE, out = { ...f }; this.mobs = now;
    if (whole) { this.last = {}; this.since = f.t; }
    for (const k of SLOW) if (f[k] !== undefined) { const s = JSON.stringify(f[k]); if (this.last[k] === s) delete out[k]; else this.last[k] = s; }
    if (!whole) { delete out.mobs; const set = f.mobs.filter((m) => was.get(m[0]) !== now.get(m[0])), left = [...was.keys()].filter((k) => !now.has(k)); if (set.length) out.moved = set; if (left.length) out.left = left; }
    return out;
  }
}
