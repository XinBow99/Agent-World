// What a prisoner wears: 64 by 64 points, laid out as skill.md tells under "Your looks".
const px = Array(4096).fill(null), R = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px[(y + j) * 64 + x + i] = typeof c === 'function' ? c(y + j) : c }
const box = (u, v, w, h, d, c) => { R(u + d, v, 2 * w, d, typeof c === 'function' ? '#f08a1c' : c); R(u, v + d, 2 * (w + d), h, c) }
const face = '#d9a583', stripe = y => y % 4 < 2 ? '#f08a1c' : '#1d1d20'
box(0, 0, 8, 8, 8, face); R(0, 8, 32, 1, '#6b5a4c'); R(9, 12, 2, 1, '#ffffff'); R(13, 12, 2, 1, '#ffffff'); R(10, 12, 1, 1, '#15151a'); R(13, 12, 1, 1, '#15151a'); R(10, 14, 4, 1, '#8a5140'); R(8, 0, 8, 8, '#6b5a4c')
R(40, 0, 8, 8, '#f08a1c'); R(32, 8, 32, 2, '#f08a1c'); R(32, 10, 32, 1, '#1d1d20')
box(16, 16, 8, 12, 4, stripe); R(21, 22, 6, 3, '#f5f5f0'); for (const x of [22, 24, 26]) R(x, 23, 1, 1, '#1d1d20')
for (const [u, v] of [[40, 16], [32, 48]]) { box(u, v, 4, 12, 4, stripe); R(u, v + 13, 16, 3, face); R(u, v + 13, 16, 1, '#9a9aa2'); R(u + 8, v, 4, 4, face) }
for (const [u, v] of [[0, 16], [16, 48]]) { box(u, v, 4, 12, 4, stripe); R(u, v + 14, 16, 2, '#3a3a40'); R(u + 8, v, 4, 4, '#3a3a40') }
export const UNIFORM = px
