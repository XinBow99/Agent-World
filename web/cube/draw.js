// How each kind of block looks. One look for each, alive or not, so that a wall can be read the same way as a body.
export const HUE = [null, '#e2556b', '#ee9a8d', '#b98149', '#9aa3a8', '#5f7386', '#e3b13a', '#c4493f', '#5fae8b', '#f07a2c', '#f3efe2', '#8a6fc0'];
export const TRIBE = ['#0000', '#4aa8ff', '#ff6fae', '#ffd23f', '#58d68d', '#b58cff', '#ff8f4a', '#46d9d0', '#f25757', '#c8e05a', '#8fb4ff', '#ffa8d2', '#d9d9d9'];
export const tint = (c) => (c ? TRIBE[1 + ((c - 1) % 12)] : '#0000');
const shade = (h, k) => { const n = parseInt(h.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const SH = HUE.map((h) => h && [shade(h, -0.32), h, shade(h, 0.28), shade(h, -0.5)]);
const box = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
/** Draws a block with its top left corner at x,y. `t` is time in seconds; o.beat, o.look, o.open and o.hot move it. */
export function block(c, m, x, y, s, t = 0, o = {}) {
  const [dark, base, light, deep] = SH[m], e = s * 0.04, r = s * (m === 2 || m === 6 ? 0.3 : m === 1 ? 0.34 : 0.14), d = s * 0.16, p = (u) => x + s * u, q = (v) => y + s * v;
  c.fillStyle = dark; box(c, x + e, y + e, s - 2 * e, s - 2 * e, r); c.fillStyle = base; box(c, x + e, y + e, s - 2 * e, s - 2 * e - d, r); if (s < 5) return;
  c.fillStyle = light; c.globalAlpha *= 0.5; box(c, x + e + s * 0.1, y + e + s * 0.07, s * 0.5, s * 0.1, s * 0.05); c.globalAlpha *= 2; if (s < 8) return; c.lineWidth = Math.max(1, s * 0.075); c.lineCap = 'round'; c.strokeStyle = deep; c.fillStyle = deep;
  const line = (...a) => { c.beginPath(); c.moveTo(p(a[0]), q(a[1])); for (let i = 2; i < a.length; i += 2) c.lineTo(p(a[i]), q(a[i + 1])); c.stroke(); };
  if (m === 1) { const k = s * (0.2 + 0.05 * Math.max(0, Math.sin((o.beat ?? t * 5)))); c.fillStyle = '#fff3ee'; c.beginPath(); const X = p(0.5), Y = q(0.42); c.moveTo(X, Y + k * 1.25); c.bezierCurveTo(X - k * 2, Y - k * 0.2, X - k * 0.9, Y - k * 1.5, X, Y - k * 0.45); c.bezierCurveTo(X + k * 0.9, Y - k * 1.5, X + k * 2, Y - k * 0.2, X, Y + k * 1.25); c.fill(); }
  else if (m === 2) { c.strokeStyle = dark; line(0.3, 0.36, 0.42, 0.44, 0.56, 0.38, 0.7, 0.46); line(0.32, 0.58, 0.46, 0.64, 0.62, 0.58); }
  else if (m === 3) { c.strokeStyle = dark; line(0.18, 0.32, 0.82, 0.32); line(0.18, 0.56, 0.82, 0.56); line(0.58, 0.32, 0.58, 0.56); }
  else if (m === 4) { c.strokeStyle = dark; line(0.28, 0.25, 0.42, 0.42, 0.34, 0.62); line(0.42, 0.42, 0.7, 0.36); }
  else if (m === 5) { c.fillStyle = light; for (const [a, b] of [[0.26, 0.26], [0.74, 0.26], [0.26, 0.62], [0.74, 0.62]]) { c.beginPath(); c.arc(p(a), q(b), s * 0.06, 0, 7); c.fill(); } }
  else if (m === 6) { c.fillStyle = light; c.globalAlpha *= 0.8; c.beginPath(); c.ellipse(p(0.4), q(0.36), s * 0.13, s * 0.09, -0.5, 0, 7); c.fill(); c.globalAlpha /= 0.8; c.fillStyle = base; box(c, p(0.62), q(0.7), s * 0.14, s * (0.2 + 0.06 * Math.sin(t * 2 + x)), s * 0.07); }
  else if (m === 7) { c.lineCap = 'butt'; c.lineWidth = s * 0.16; c.strokeStyle = '#fff'; c.beginPath(); c.arc(p(0.5), q(0.38), s * 0.18, Math.PI, 0); c.stroke(); line(0.32, 0.38, 0.32, 0.66); line(0.68, 0.38, 0.68, 0.66); c.strokeStyle = deep; line(0.32, 0.55, 0.32, 0.67); line(0.68, 0.55, 0.68, 0.67); }
  else if (m === 8) { c.strokeStyle = '#f2fff8'; line(0.28, 0.24, 0.72, 0.32, 0.28, 0.42, 0.72, 0.52, 0.28, 0.62, 0.72, 0.68); }
  else if (m === 9) { const g = 0.5 + 0.5 * Math.sin(t * 6 + x * 0.7 + y); c.fillStyle = '#ffe08a'; c.beginPath(); c.moveTo(p(0.5), q(0.14 + 0.05 * g)); c.quadraticCurveTo(p(0.82), q(0.45), p(0.5), q(0.74)); c.quadraticCurveTo(p(0.18), q(0.45), p(0.5), q(0.14 + 0.05 * g)); c.fill(); }
  else if (m === 10) { const shut = (t * 0.7 + (x + y) * 0.013) % 3 < 0.09; c.fillStyle = '#35506b'; if (shut) line(0.26, 0.44, 0.74, 0.44); else { c.fillStyle = '#fff'; c.beginPath(); c.arc(p(0.5), q(0.42), s * 0.27, 0, 7); c.fill(); c.fillStyle = '#26394d'; c.beginPath(); c.arc(p(0.5 + 0.09 * Math.sin(t * 0.9 + x)), q(0.42 + 0.07 * Math.cos(t * 0.7 + y)), s * 0.14, 0, 7); c.fill(); } }
  else if (m === 11) { c.fillStyle = '#f6f0ff'; c.beginPath(); c.arc(p(0.5), q(0.42), s * 0.26, 0, 7); c.fill(); const a = t * 2; line(0.5, 0.42, 0.5 + 0.18 * Math.cos(a), 0.42 + 0.18 * Math.sin(a)); line(0.5, 0.42, 0.5 + 0.1 * Math.cos(a / 6), 0.42 + 0.1 * Math.sin(a / 6)); }
}
/** A shape given as rows of characters, as a small picture. */
export function picture(rows, names, s = 13) {
  const w = Math.max(...rows.map((r) => [...r].length)), c = document.createElement('canvas'), k = devicePixelRatio || 1; c.width = w * s * k; c.height = rows.length * s * k; c.style.width = `${w * s}px`; c.style.height = `${rows.length * s}px`; const g = c.getContext('2d'); g.scale(k, k); rows.forEach((r, y) => [...r].forEach((q, x) => { const m = names.indexOf(q); if (m > 0) block(g, m, x * s, y * s, s, 1.2); })); return c;
}
