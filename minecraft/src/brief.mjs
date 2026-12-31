// What an answer carries is read again and again by whoever asked: so it says what is there, and gives the rest to those who ask for it.
const SAID = 20, TEXTS = 10
const two = n => String(n).padStart(2, '0')
/** the time as the board writes it */
export const stamp = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`

/** The board, newest first: what there is, and the words only for those who say whose, which or since when; then of the newest ten. */
export function board(posts, { by, title, since } = {}) {
  if (since !== undefined && !/^\d{4}-\d\d-\d\d( \d\d:\d\d)?$/.test(since)) throw new Error("since is a time as the board writes it, like '2027-01-31 18:05'")
  const asked = [by, title, since].some(v => v !== undefined), has = (s, w) => s.toLowerCase().includes(String(w).toLowerCase())
  return posts.filter(p => (by === undefined || p.by.toLowerCase() === String(by).toLowerCase()) && (title === undefined || has(p.title, title)) && (since === undefined || (p.when ?? '') >= since))
    .map((p, i) => [p, i]).sort(([a, i], [b, j]) => (b.when ?? '').localeCompare(a.when ?? '') || j - i)
    .map(([{ text, ...p }], i) => text !== undefined && asked && i < TEXTS ? { ...p, text } : p)
}

/** What was heard since the last answer: every call, and of the rest the last 20 things said and the last 20 that happened. `left` counts what is not told. */
export function heard(lines) {
  const seen = new Map(), out = [], n = { said: 0, event: 0 }; let left = 0
  for (const h of lines.toReversed()) {
    const k = h.from ? 'said' : 'event', id = JSON.stringify([h.from, h.said ?? h.event]), same = seen.get(id)
    if (same) { same.times = (same.times ?? 1) + 1; continue } // the same words again are the same words
    if (!h.called && n[k] >= SAID) { left++; continue }
    if (!h.called) n[k]++
    const o = { ...h }; seen.set(id, o); out.push(o)
  }
  return { heard: out.reverse(), left }
}

/** skill.md is one file with pages marked in it: the first is for everybody, the others for those who need them */
const PAGE = /{{PAGE (\w+)}}\n?([^]*?){{\/PAGE}}\n?/g
export const pages = text => Object.fromEntries([['', text.replace(PAGE, '')], ...[...text.matchAll(PAGE)].map(m => [m[1], m[2]])])
