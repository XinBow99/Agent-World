// Everything people have made to be heard or read, gathered for those who watch. The residents themselves get none of
// this: they still have to be there, own the book or remember the tune. Letters are private and stay out.
const list = (m) => Object.values(m ?? {}), HOLE = '□';
/** Characters sent per kind, newest first, so that one long-lived world still fits in one message. */
const ROOM = { signs: 40000, books: 120000, notes: 60000 }, TUNES = 300;
const same = (copy, page) => copy.length === page.length && copy.every((ch, i) => ch === HOLE || ch === page[i]);
const fit = (rows, room) => { let n = 0; const out = rows.filter((r) => (n += r.text.length + 40) <= room); return { list: out, more: rows.length - out.length }; };

export const WorksMixin = {
  /** A score as it sounds: what is struck, pitch in Hz, how hard, how long until the next. */
  sound(notes) { return notes.filter(([id]) => this.items[id]).map(([id, len, force, gap]) => [this.timbre(id), Math.round(this.tone(id, len) * 10) / 10, force, gap]); },
  viewWorks() {
    const e = this.nature.em, people = list(this.agents), held = new Map(), count = (inv) => { for (const k in inv ?? {}) if (this.items[k]?.book) held.set(k, (held.get(k) ?? 0) + inv[k]); };
    for (const a of [...people, ...list(e?.robots)]) count(a.inv); for (const m of this.meta.values()) count(m.inv); for (const p of list(this.polities)) count(p.treasury); for (const o of this.offers) count(o.give);

    // a tune was first played one way; for tunes older than this record, the closest thing is how someone remembers it
    const kept = (id) => { const by = e.tunes[id].by, m = people.flatMap((a) => (a.tunes ?? []).filter((t) => t.id === id).map((t) => ({ ...t, own: a.name === by }))).sort((p, q) => q.own - p.own)[0] ?? list(this.items).find((d) => d.book?.tune?.id === id)?.book.tune; return m ? this.sound(m.notes) : []; };
    const tune = (id, t, gone) => ({ id, name: t.name, by: t.by, t: t.t, where: t.where, plays: t.plays, knows: gone ? 0 : people.filter((a) => a.tunes?.some((q) => q.id === id)).length, notes: t.score ?? (gone ? [] : kept(id)), ...(gone && { gone: t.gone }) });
    const tunes = e ? [...Object.entries(e.tunes).map(([id, t]) => tune(id, t)), ...(e.lostTunes ?? []).map((t) => tune(t.id, t, true))].sort((p, q) => q.t - p.t) : [];

    // copies made by hand belong with the book they were copied from; a copy has holes where the page could not be read
    const books = [], from = (b) => books.find((q) => q.title === b.title && q.by === b.by && same([...b.text], [...q.text]));
    for (const d of list(this.items)) { const b = d.book; if (!b) continue; const n = held.get(d.id) ?? 0, w = b.wear ?? 0, q = b.copied && from(b); if (q) { if (n) q.wear = q.copies ? Math.min(q.wear, w) : w; q.copies += n; continue; } books.push({ id: d.id, title: b.title, by: b.by, t: b.t ?? null, text: b.text, tech: b.tech ? this.techs[b.tech]?.zh ?? b.tech : null, tune: b.tune ? b.tune.name ?? b.tune.id : null, copies: n, wear: w }); }

    const signs = []; for (const [k, m] of this.meta) if (m.text) { const [planet, layer, i] = k.split('/'), W = this.planet(planet).w; signs.push({ id: k, text: m.text, by: m.wrote?.by ?? m.owner ?? null, t: m.wrote?.t ?? null, zh: this.at(planet, +layer, i % W, Math.floor(i / W)).b.zh, planet, layer: +layer, x: i % W, y: Math.floor(i / W), wear: m.faint ?? 0 }); }
    const notes = people.flatMap((a) => [...(a.forebear ? [{ id: `${a.name}/will`, by: a.name, will: true, text: a.forebear }] : []), ...a.notes.map((text, i) => ({ id: `${a.name}/${i}`, by: a.name, text })).reverse()]);
    const late = (rows) => rows.map((r, i) => [r, i]).sort(([p, i], [q, j]) => (q.t ?? -1) - (p.t ?? -1) || j - i).map(([r]) => r); return { tunes: { list: tunes.slice(0, TUNES), more: Math.max(0, tunes.length - TUNES) }, books: fit(late(books), ROOM.books), signs: fit(late(signs), ROOM.signs), notes: fit(notes, ROOM.notes) };
  },
};
