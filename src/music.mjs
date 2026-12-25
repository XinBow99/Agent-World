// Sound from matter. There is no scale, key or note name anywhere in the rules: only what is struck, how long the piece is and how hard.
// A material's overtones decide which intervals sound smooth on it, liking comes from having heard something like it before,
// and copying from memory is never exact. Everything else (styles, scales, songs) is left to happen.

import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** p: overtone ratios. pow: how pitch falls with length. f: pitch at 30 cm. ring: seconds. carry: how far a hard blow travels, in voices. */
export const TIMBRES = {
  string: { zh: '弦', p: [1, 2, 3, 4, 5, 6], pow: 1, f: 260, ring: 1.1, carry: 1.2, how: '撥弦聲' }, wood: { zh: '木', p: [1, 2.756, 5.404], pow: 2, f: 300, ring: 0.35, carry: 1.5, how: '木頭的敲擊聲' }, stone: { zh: '石', p: [1, 2.72, 5.2, 8.4], pow: 2, f: 520, ring: 0.6, carry: 1.6, how: '石片聲' },
  metal: { zh: '金屬', p: [1, 2.756, 5.404, 8.933], pow: 2, f: 620, ring: 2.6, carry: 2.5, how: '金屬聲' }, glass: { zh: '晶石', p: [1, 2.32, 4.25, 6.63], pow: 1.5, f: 800, ring: 2, carry: 1.3, how: '清脆的晶石聲' }, skin: { zh: '鼓皮', p: [1, 1.593, 2.136, 2.296, 2.653, 2.917], pow: 1, f: 110, ring: 0.5, carry: 4, how: '鼓聲' }, dull: { zh: '悶響', p: [1, 1.41, 1.83], pow: 1, f: 170, ring: 0.12, carry: 0.8, how: '悶悶的聲音' },
};
const KIND = { string: ['rope', 'fiber', 'sheep-wool', 'wire'], skin: ['hide', 'hide_coat'], glass: ['crystal', 'glass', 'volcanic-glass', 'ice', 'xeno_crystal', 'lantern'], wood: ['wood', 'planks', 'stick', 'wood_wall', 'door', 'chest', 'fence', 'sapling'], stone: ['stone', 'stone_wall', 'brick', 'coal', 'iron_ore', 'copper_ore', 'tin-ore', 'gold_ore', 'rock-salt', 'bauxite', 'artifact'], dull: ['dirt', 'sand', 'clay', 'rot', 'seeds', 'flower'] };
const TABLE = Object.fromEntries(Object.entries(KIND).flatMap(([k, l]) => l.map((i) => [i, k]))), DROP = 0.8, MEMORY = 10, LAPSE = 15;
/** Sensory roughness of two tones, after Plomp & Levelt: overtones that nearly meet beat against each other. */
const rough = (A, B) => { let d = 0; A.forEach(([f, a]) => B.forEach(([g, b]) => { const lo = Math.min(f, g), x = (0.24 / (0.021 * lo + 19)) * Math.abs(f - g); d += Math.min(a, b) * (Math.exp(-3.5 * x) - Math.exp(-5.75 * x)); })); return d; };
const cents = (a, b) => 1200 * Math.log2(b / a);

export const MusicMixin = {
  /** What a thing sounds like, from what it is made of. Makers may also say so themselves (sound). */
  timbre(id) { const d = this.items[id]; if (d.sound && TIMBRES[d.sound]) return d.sound; if (TABLE[id]) return TABLE[id]; if (/ingot|steel|iron|copper|gold|bronze|gear|bell|銅|鐵|鋼|金屬|鐘/.test(`${id}${d.zh}`)) return 'metal'; if (/鼓|皮/.test(d.zh)) return 'skin'; if (/弦|琴|繩/.test(d.zh)) return 'string'; if (d.food) return 'dull'; return d.h >= 5 ? 'glass' : d.h >= 3 ? 'metal' : d.h >= 2 ? 'stone' : d.h >= 1 ? 'wood' : 'dull'; },
  tone(id, len) { const T = TIMBRES[this.timbre(id)], g = this.items[id].h || 1; return T.f * (30 / len) ** T.pow * (1 + 0.03 * Math.min(10, g)); },
  /** "material length force wait" per blow. Lengths in cm, any number: the instrument has no built-in steps. */
  score(rows) {
    if (!rows?.length || rows.length > 48) fail('notes 需 1–48 下，每下寫成「材料 長度 力道 間隔」，例如 "rope 42 2 1"'); return rows.map((r) => { const [id, len, force = 2, gap = 1] = String(r).trim().split(/\s+/); if (!Object.hasOwn(this.items, id ?? '')) fail(`沒有物品「${id}」`); const n = [Number(len), Number(force), Number(gap)]; if (!(n[0] >= 5 && n[0] <= 200)) fail('長度需 5–200（公分），越長越低'); if (!(n[1] >= 1 && n[1] <= 3)) fail('力道需 1–3'); if (!(n[2] >= 0 && n[2] <= 8)) fail('間隔需 0–8 拍（0=和下一下同時）'); return [id, +n[0].toFixed(1), n[1], +n[2].toFixed(2)]; });
  },
  /** How smooth neighbouring sounds are together, 0 (harsh) to 1 (smooth), measured against the same instrument's own worst. */
  smooth(notes) {
    const spec = (id, f) => TIMBRES[this.timbre(id)].p.map((p, i) => [f * p, DROP ** i]); let s = 0, n = 0; for (let i = 1; i < notes.length; i++) { const [a, la] = notes[i - 1], [b, lb] = notes[i], A = spec(a, this.tone(a, la)), f = this.tone(b, lb), B = spec(b, f), self = rough(A, A), worst = Math.max(...[1.05, 1.07, 1.1].map((k) => rough(A, spec(b, this.tone(a, la) * k)))); s += clamp(1 - (rough(A, B) - self * 0.5) / Math.max(1e-6, worst - self * 0.5)); n++; } return n ? s / n : 1;
  },
  /** A tune as ears keep it: steps up and down, the rhythm, and what it is played on. */
  shape(notes) { return notes.slice(0, 24).map(([id, len, , gap], i) => ({ c: i ? clamp(cents(this.tone(notes[i - 1][0], notes[i - 1][1]), this.tone(id, len)), -2400, 2400) : 0, g: gap, k: this.timbre(id) })); },
  alike(A, B) { const n = Math.max(A.length, B.length), m = Math.min(A.length, B.length); let s = 0; for (let i = 0; i < m; i++) s += 0.6 * Math.exp(-Math.abs(A[i].c - B[i].c) / 180) + 0.25 * Math.exp(-Math.abs(A[i].g - B[i].g)) + 0.15 * (A[i].k === B[i].k); return n ? s / n : 0; },
  describe(notes, sm) {
    const f = notes.map(([id, l]) => this.tone(id, l)), mean = Math.exp(f.reduce((s, x) => s + Math.log(x), 0) / f.length), span = Math.abs(cents(Math.min(...f), Math.max(...f))), wait = notes.reduce((s, x) => s + x[3], 0) / notes.length, kinds = [...new Set(notes.map(([id]) => TIMBRES[this.timbre(id)].how))];
    return `${kinds.slice(0, 3).join('、')}，${mean < 160 ? '低沉' : mean < 420 ? '不高不低' : mean < 900 ? '明亮' : '又高又尖'}，${span < 200 ? '幾乎沒有起伏' : span < 900 ? '有些起伏' : '大起大落'}，${wait < 0.75 ? '急促' : wait < 1.6 ? '從容' : '緩慢'}，${sm > 0.75 ? '聽起來很順' : sm > 0.45 ? '有點粗糙' : '相當刺耳'}`;
  },
  /** Playing by heart is never quite what was heard. The better the player, the closer. */
  recall(a, t) { const e = this.em('skills') ? 1 - this.skill(a, 'music') / 130 : 0.5; return t.notes.map(([id, l, f, g]) => [id, +clamp(l * (1 + (Math.random() + Math.random() - 1) * 0.09 * e), 5, 200).toFixed(1), f, Math.random() < 0.05 * e ? clamp(g + (Math.random() < 0.5 ? -0.5 : 0.5), 0, 8) : g]); },
  remember(a, id, name, notes, by, where) { a.tunes ??= []; const old = a.tunes.find((t) => t.id === id); if (old) { old.n++; old.last = a.days ?? 0; if (old.by !== a.name) old.notes = notes; if (name) old.name = name; return old; } const t = { id, name: name ?? null, notes, by, where, n: 1, last: a.days ?? 0 }; a.tunes.push(t); if (a.tunes.length > MEMORY) { const w = a.tunes.filter((q) => q !== t).sort((p, q) => (p.by === a.name) - (q.by === a.name) || p.last - q.last || p.n - q.n)[0]; a.tunes.splice(a.tunes.indexOf(w), 1); } return t; },
  /** Everyone in earshot hears it, judges it by what they already know, and may carry it off. */
  perform(a, notes, { id, name }) {
    const e = this.nature.em, P = this.planet(a.planet), loud = Math.max(...notes.map(([i, , f]) => (TIMBRES[this.timbre(i)].carry * f) / 2)), reach = Math.round(this.phys('voice') * Math.max(1, loud)), sm = this.smooth(notes), sh = this.shape(notes), text = this.describe(notes, sm); id ??= (a.tunes ?? []).find((t) => this.alike(sh, this.shape(t.notes)) > 0.93)?.id; id ??= `song-${++this.seq}`;
    const known = (e.tunes[id] ??= { name: name ?? null, by: a.name, t: this.tick, where: `(${a.x},${a.y})`, plays: 0 }); known.plays++; if (known.plays === 1) known.score = this.sound(notes); if (name) known.name = name; a.playing = { until: this.tick + 80, id }; const band = [a, ...this.others(a, 10).filter((o) => (o.playing?.until ?? 0) > this.tick)], heard = [];
    for (const o of this.others(a, reach)) {
      if (!o.act && this.tick - o.lastActive > 400) continue; const far = this.dist(P, a.x, a.y, o.x, o.y), t = o.tunes ?? [], own = t.find((q) => q.id === id), near = t.map((q) => [this.alike(sh, this.shape(q.notes)), q]).sort((x, y) => y[0] - x[0])[0], fam = own ? 1 : near?.[0] ?? 0, stale = own ? Math.min(1, own.n / 12) : 0, like = clamp(0.25 + 0.35 * sm + 0.5 * (1 - ((fam - 0.6) / 0.6) ** 2) - 0.6 * stale); heard.push(o.name);
      const from = own ? `，是你聽過的${own.name ? `「${own.name}」` : `那首 ${id}`}${stale > 0.7 ? '，已經聽膩了' : ''}` : near && near[0] > 0.62 ? `，很像你在 ${near[1].where} 一帶聽過的${near[1].name ? `「${near[1].name}」` : '曲子'}` : t.length >= 3 ? '，跟你熟悉的調子很不一樣，像是外地來的' : ''; if (this.tick - (o.tuneNote ?? -999) > 40 || !own) { o.tuneNote = this.tick; this.notify(o, `🎵 ${far > this.phys('voice') ? `遠處${this.bearing(P, o.x, o.y, a.x, a.y)}邊傳來` : `${a.name} 奏出`}${text}${from}`); }
      if (far > this.phys('voice')) continue; this.remember(o, id, known.name, this.recall(o, { notes }), known.by, `(${a.x},${a.y})`); if (this.tick - (o.moved ?? -9999) > 300) { o.moved = this.tick; o.energy = Math.min(100, o.energy + 5 * like); }
    }
    this.remember(a, id, known.name, notes, known.by, `(${a.x},${a.y})`); (this.frame.music ??= []).push({ p: a.planet, l: a.layer, x: a.x, y: a.y, by: a.name, notes: this.sound(notes) });
    if (known.plays === 1) this.event('culture', `🎵 ${a.name} 奏出${known.name ? `「${known.name}」` : '一段新的曲子'}`, a); this.first('music', '奏出世界第一首曲子', a); return { id, text, heard, band: band.length, reach };
  },
  forgetTunes(a) { if (!a.tunes?.length || !this.nature.em) return; const lost = a.tunes.filter((t) => (a.days ?? 0) - t.last > LAPSE + Math.min(15, t.n)); if (!lost.length) return; a.tunes = a.tunes.filter((t) => !lost.includes(t)); this.sweepTunes(); },
  /** A tune in nobody's head and no book is gone. Only one that had a life of its own is worth a line in the annals. */
  sweepTunes() { const e = this.nature.em, live = new Set([...Object.values(this.agents).flatMap((a) => (a.tunes ?? []).map((t) => t.id)), ...Object.values(this.items).map((d) => d.book?.tune?.id)]); for (const [id, t] of Object.entries(e.tunes)) if (!live.has(id)) { delete e.tunes[id]; if (t.score) { (e.lostTunes ??= []).push({ ...t, id, gone: this.tick }); if (e.lostTunes.length > 200) e.lostTunes.shift(); } // only those who watch can still hear it
     if (t.name || t.plays >= 5) this.event('culture', `🕯 再也沒有人記得曲子${t.name ? `「${t.name}」` : ` ${id}`}了`, null); } },
};
