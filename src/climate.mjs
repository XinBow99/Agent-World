// Long swings of the whole planet, one after another in no fixed order: heat, megadrought, years of rain, a volcanic dust veil, sometimes ice.
// No place stays good for ever. w.climatePlan is the one under way (or the next, while its start lies ahead); without a plan, a started climate follows the old fixed CYCLE.
// Deliberately not one of the PHYSICS constants: weather is not decided by vote. Classic worlds, and worlds whose climate never started, keep a mild one.
import { DAY } from './data.mjs';
import { hash } from './gen.mjs';
const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
/** Days within one cycle: [until, kind, reach at the start, reach at the end]. Ice: rows from each pole. Heat: rows either side of the equator. */
export const CYCLE = [[1, null], [7, 'ice', 25, 112], [13, 'ice', 112, 112], [18, 'ice', 112, 20], [20, null], [25, 'heat', 5, 50], [31, 'heat', 50, 50], [36, 'heat', 50, 5]], YEARS = CYCLE.at(-1)[0];
export const ZH = { ice: '冰封', heat: '焦熱', drought: '大旱', rain: '長雨', veil: '塵幕' };
/** w: how often. grow/hold/fade in days. from → to: reach of the band (ice: from each pole). any: may lie at any latitude. The veil covers everything. */
export const KINDS = { heat: { w: 2, grow: 5, hold: 4, fade: 3, from: 5, to: 50 }, drought: { w: 3, grow: 3, hold: 5, fade: 2, from: 10, to: 45, any: true }, rain: { w: 3, grow: 2, hold: 5, fade: 2, from: 10, to: 45, any: true }, veil: { w: 2, grow: 0.5, hold: 4, fade: 1.5 }, ice: { w: 1, grow: 6, hold: 3, fade: 4, from: 25, to: 95 } };
const span = (K) => K.grow + K.hold + K.fade, EDGE = { ice: '冰線', heat: '熱浪', drought: '大旱', rain: '雨區' };
const NEWS = { ice: ['冰線從兩極往赤道推進，熱帶以外永冬', '冰線停了下來', '冰線開始退去'], heat: ['熱浪從赤道往外擴張', '熱浪停了下來', '熱浪開始消退'], drought: ['好久沒有下雨了，水塘一個個乾掉，乾旱還在擴大', '大旱沒有要結束的樣子', '大旱開始縮小'], rain: ['雨下個不停，雨區還在擴大', '雨還是沒有停', '雨區開始縮小'], veil: ['遠方的火山大爆發，塵幕遮住了太陽，整個地球都暗了下來', '太陽只剩一個暗淡的圓盤', '塵幕慢慢落下，天色開始變亮'] };

export const ClimateMixin = {
  /** Every climate under way: { kind, reach, mid, days: until the next turn, trend }. Two may overlap when times are hard (climateHard). */
  climates() {
    if (this.classic || this.climateFrom == null) return []; if (this.climateMemo?.t === this.tick) return this.climateMemo.v; const v = (this.climatePlan ? [this.climatePlan, this.climatePlan2].map((p) => p && this.planNow(p)) : [this.cycleNow()]).filter(Boolean); this.climateMemo = { t: this.tick, v }; return v;
  },
  /** The first of them, or null while the weather is mild. */
  climate() { return this.climates()[0] ?? null; },
  cycleNow() {
    const d = ((this.tick - this.climateFrom) / DAY) % YEARS; let from = 0;
    for (const [to, kind, a, b] of CYCLE) { if (d < to) return kind && d >= 0 ? { kind, reach: lerp(a, b, (d - from) / (to - from)), days: to - d, trend: Math.sign(b - a) } : null; from = to; } return null;
  },
  planNow(pl) {
    const K = KINDS[pl.kind], d = (this.tick - pl.at) / DAY; if (d < 0 || d >= span(K)) return null; const phase = d < K.grow ? 0 : d < K.grow + K.hold ? 1 : 2, H = this.planet('earth').h;
    return { kind: pl.kind, mid: pl.y ?? H / 2, reach: K.to === undefined ? H : [lerp(K.from, K.to, d / K.grow), K.to, lerp(K.to, K.from, (d - K.grow - K.hold) / K.fade)][phase], days: [K.grow, K.grow + K.hold, span(K)][phase] - d, trend: 1 - phase };
  },
  /** What comes next is anyone's guess, except that it is not the same again. */
  nextClimate(last, rest = this.climateHard ? Math.random() * 0.5 : 1 + Math.random() * 2, slot = 'climatePlan') {
    const other = this[slot === 'climatePlan' ? 'climatePlan2' : 'climatePlan']?.kind, L = Object.entries(KINDS).filter(([k]) => k !== last && k !== other); let t = Math.random() * L.reduce((s, [, k]) => s + k.w, 0); const kind = (L.find(([, k]) => (t -= k.w) < 0) ?? L[0])[0], H = this.planet('earth').h; this.climateMemo = null;
    return (this[slot] = { kind, at: this.tick + Math.round(rest * DAY), ...(KINDS[kind].any && { y: Math.round(H * (0.12 + Math.random() * 0.76)) }) });
  },
  /** How many rows inside the harsh zone (negative: how far outside). -Infinity when mild, off Earth, or underground. */
  depth(p, l, y) { let d = -Infinity; if (p === 'earth' && l === 0) for (const c of this.climates()) d = Math.max(d, this.depthOf(c, y)); return d; },
  depthOf(c, y) { const H = this.planet('earth').h; return c.kind === 'ice' ? c.reach - Math.min(y, H - 1 - y) : c.reach - Math.abs(y - (c.mid ?? H / 2)); },
  /** Which climate rules here; where two overlap, the one whose heart is nearer. */
  harsh(p, l, y) { if (p !== 'earth' || l !== 0) return null; let best = null, d = 0; for (const c of this.climates()) { const n = this.depthOf(c, y); if (n > d) { d = n; best = c.kind; } } return best; },
  /** Ice and dust are felt everywhere but in the tropics: winter does not end. */
  glacial(p = 'earth') { return p === 'earth' && this.climates().some((c) => c.kind === 'ice' || c.kind === 'veil'); },
  sunless(p, l, y) { return ['veil', 'rain'].includes(this.harsh(p, l, y)); },
  /** In a megadrought ponds dry up one after another, most of all at its heart. */
  dried(p, l, c) { return c.g.id === 'fresh_water' && (this.parched(p, l, c) || (this.harsh(p, l, c.y) === 'drought' && hash(`${this.seed}:dry:${c.x >> 4}:${c.y >> 4}`) % 100 < 25 + this.depth(p, l, c.y) * 1.5)); },
  climateText(a) { return a.planet === 'earth' ? this.climates().map((c) => this.tellClimate(c, a)).filter(Boolean).join('\n') : ''; },
  tellClimate(c, a) {
    if (c.kind === 'veil') return '🌍 塵幕遮住了太陽：白天昏暗，熱帶以外像冬天一樣冷'; const n = Math.round(this.depthOf(c, a.y)), what = EDGE[c.kind], move = c.trend > 0 ? '還在擴張' : c.trend < 0 ? '正在退去' : '停在這裡不動';
    if (n <= -40) return c.kind === 'ice' ? '🌍 冰河時期：熱帶以外都是永冬' : ''; const H = this.planet('earth').h, north = a.y < (c.mid ?? H / 2), away = (c.kind === 'ice') === north ? '南' : '北';
    return n > 0 ? `🌍 這一帶正逢${ZH[c.kind]}：往${away} ${n} 格才出得去；${what}${move}${c.kind === 'ice' && n > 15 && this.em('air') < 1 ? '。這裡冷到連屋裡的爐火都擋不住，待下去會死' : ''}` : `🌍 ${what}離這裡 ${-n} 格，${move}`;
  },
  /** Heat by day in the open. Shade or water close by softens it. */
  swelter(a) {
    if (this.harsh(a.planet, a.layer, a.y) !== 'heat' || this.isNight()) return 0; let v = 0.9; if (this.room(a.planet, a.layer, a.x, a.y)) v *= 0.25; if (this.waterBy(a.planet, a.layer, a.x, a.y, 2)) v *= 0.4; return v * this.phys('cold');
  },
  waterBy(p, l, x, y, r) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const c = this.at(p, l, x + dx, y + dy); if (c?.g.id === 'fresh_water' && !this.dried(p, l, c)) return true; } return false; },
  tickClimate() {
    if (this.classic || this.climateFrom == null) return; if (this.climateHard && this.climatePlan && !this.climatePlan2) this.nextClimate(this.climatePlan.kind, undefined, 'climatePlan2');
    for (const [slot, k] of [['climatePlan', 'climateKey'], ['climatePlan2', 'climateKey2']]) {
      const pl = this[slot]; if (!pl && k === 'climateKey2') continue; const c = pl ? this.planNow(pl) : this.cycleNow(), key = c ? `${c.kind}${c.trend}` : 'mild';
      if (key !== this[k]) { if (this[k] !== undefined) this.event('nature', c ? `🌍 ${NEWS[c.kind][1 - c.trend]}` : this.climates().length ? `🌍 ${ZH[this[k].replace(/-?\d$/, '')]}過去了` : '🌍 氣候暫時溫和了', null, true); this[k] = key; }
      if (pl && this.tick >= pl.at + span(KINDS[pl.kind]) * DAY) { if (slot === 'climatePlan2' && !this.climateHard) { this.climatePlan2 = this.climateKey2 = undefined; this.climateMemo = null; } else this.nextClimate(pl.kind, undefined, slot); }
    }
    if (this.tick % (DAY / 4)) return; for (const a of Object.values(this.agents)) { if (a.layer) continue; const t = this.climateText(a), n = t ? this.climates().map((c) => `${c.kind}${Math.round(this.depthOf(c, a.y) / 10)}`).join() : null; if (t && a.climateNote !== n) { a.climateNote = n; this.notify(a, t); } }
  },
};
