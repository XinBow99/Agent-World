// Every round of one match, for playing it back. Kept zipped, as the browser wants it, so that a frame is only handed over.
import fs from 'node:fs'; import zlib from 'node:zlib';
const LOUD = ['city', 'revolt', 'fall', 'back', 'ruin', 'settle', 'new', 'seat'], army = (n) => n.soldiers + (n.archers ?? 0) + (n.sieges ?? 0) + n.ships;

export class Reel {
  constructor(file = null) {
    this.rows = []; this.file = file; if (!file || !fs.existsSync(file)) return; const b = fs.readFileSync(file); let land; // the archive writes the land only when it changed
    for (let i = 0, j; i < b.length; i = j + 1) { j = b.indexOf(10, i); if (j < 0) j = b.length; let f; try { f = JSON.parse(b.toString('utf8', i, j)); } catch { continue; } land = f.land ?? land; if (land) this.keep({ ...f, land }); }
  }
  /** A round played again (a crash, a match begun afresh) takes the place of the old one and of all that followed. */
  keep({ seq, ...f }) { while (this.rows.at(-1)?.round >= f.round) this.rows.pop(); this.land = f.land; this.rows.push({ round: f.round, zip: zlib.gzipSync(JSON.stringify(f), { level: 6 }), line: { r: f.round, n: Object.fromEntries(f.stats.filter((n) => n.alive).map((n) => [n.id, [+(n.share * 100).toFixed(2), army(n), n.cities, n.food, n.iron]])), e: f.log.filter((e) => LOUD.includes(e.kind)).map(({ kind, text, who }) => ({ kind, text, who })) } }); }
  add(f) { if (this.file) fs.appendFileSync(this.file, `${JSON.stringify({ ...f, land: f.land === this.land ? undefined : f.land })}\n`); this.keep(f); }
  frame(r) { return this.rows.find((q) => q.round === r)?.zip ?? null; }
  /** The course of the match in a few numbers a round: share of the land, people under arms, cities, food, iron. */
  lines(from, to) { return this.rows.filter((q) => q.round >= from && q.round <= to).map((q) => q.line); }
}
