// The right-hand side: how the nations stand, what they say behind closed doors, and the watchers' own talk.
import { $, KIND, V, WORK, badge, el, fetchFrame, focus, go, rgb, stateOf, stop, tint } from '/war.js';
const NS = 'http://www.w3.org/2000/svg', svg = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
const num = (n) => Math.round(n).toLocaleString('en-US'), signed = (n) => `${n >= 0 ? '+' : '−'}${num(Math.abs(n))}`, pct = (n) => `${n < 10 ? n.toFixed(1) : Math.round(n)}%`;
const LINES = [['領土', pct, '佔全世界陸地的比例'], ['兵力', num, '步兵、弓兵、攻城器與船的總數'], ['城', num, '城市數量'], ['糧', num, '存糧'], ['鐵', num, '存鐵']]; let which = 0, table = false;
const army = (n) => n.soldiers + (n.archers ?? 0) + (n.sieges ?? 0) + n.ships;

// ---- how they stand
function chart() {
  const l = V.lines, box = el('div', 'chart'), w = Math.max(260, $('#state').clientWidth - 32), h = 168, pad = { l: 38, r: 26, t: 10, b: 20 }, [name, say] = LINES[which], r0 = V.first, r1 = Math.max(V.first + 1, V.last), step = Math.max(1, Math.ceil(l.length / 300)), pts = l.filter((q, i) => i % step === 0 || i === l.length - 1);
  let top = 0; for (const q of pts) for (const v of Object.values(q.n)) top = Math.max(top, v[which]); const raw = (top || 1) / 3, mag = 10 ** Math.floor(Math.log10(raw)), tick = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw && (which === 0 || k >= 1)) ?? 1; top = Math.max(tick, Math.ceil(top / tick) * tick);
  const X = (r) => pad.l + ((r - r0) / (r1 - r0)) * (w - pad.l - pad.r), Y = (v) => h - pad.b - (v / top) * (h - pad.t - pad.b), s = svg('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', 'aria-label': `${name}隨回合的變化` }), text = (x, y, t, a = 'end') => { const e = svg('text', { x, y, 'text-anchor': a }); e.textContent = t; s.append(e); };
  for (let v = 0; v <= top + 1e-9; v += tick) { s.append(svg('line', { x1: pad.l, x2: w - pad.r, y1: Y(v), y2: Y(v), class: 'grid' })); text(pad.l - 6, Y(v) + 4, which ? num(v) : `${+v.toFixed(1)}%`); } text(X(r0), h - 4, `第 ${r0} 回合`, 'start'); text(X(r1), h - 4, `${V.last}`, 'end');
  const ends = []; for (const id of V.order) { // a nation that fell and rose again leaves a gap
    let d = '', on = false, end = null; for (const q of pts) { const v = q.n[id]?.[which]; if (v === undefined) { on = false; continue; } d += `${on ? 'L' : 'M'}${X(q.r).toFixed(1)} ${Y(v).toFixed(1)}`; on = true; end = [q.r, v]; } if (!end) continue;
    const off = V.nation && V.nation !== id; s.append(svg('path', { d, class: `case${off ? ' off' : ''}` }), svg('path', { d, class: `line${off ? ' off' : ''}`, stroke: rgb(tint(id)) })); if (end[0] === pts.at(-1).r) ends.push({ id, y: Y(end[1]), off });
  }
  ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 13); const over = (ends.at(-1)?.y ?? 0) - (h - pad.b - 3); if (over > 0) for (let i = ends.length - 1, lim = h - pad.b - 3; i >= 0; i--, lim -= 13) ends[i].y = Math.min(ends[i].y, lim);
  for (const e of ends) { const b = badge(e.id), f = svg('foreignObject', { x: w - pad.r + 5, y: e.y - 8, width: 20, height: 16, class: e.off ? 'off' : '' }); f.append(b); s.append(f); }
  s.append(svg('line', { x1: X(V.r), x2: X(V.r), y1: pad.t, y2: h - pad.b, class: 'now' })); const cross = svg('line', { y1: pad.t, y2: h - pad.b, class: 'cross', visibility: 'hidden' }), tip = el('div', 'tip'); tip.hidden = true; s.append(cross);
  const at = (e) => { const b = s.getBoundingClientRect(), r = r0 + ((((e.clientX - b.left) / b.width) * w - pad.l) / (w - pad.l - pad.r)) * (r1 - r0); return l.reduce((a, q) => (Math.abs(q.r - r) < Math.abs(a.r - r) ? q : a), l[0]); };
  s.addEventListener('pointermove', (e) => { const q = at(e), x = X(q.r); cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible'); tip.replaceChildren(el('div', 'dim', `第 ${q.r} 回合　${name}`), ...Object.entries(q.n).sort((a, b) => b[1][which] - a[1][which]).map(([id, v]) => el('div', '', badge(id), ` ${id} `, el('b', '', say(v[which]))))); tip.hidden = false; tip.style.left = `${x > w / 2 ? x - tip.offsetWidth - 10 : x + 10}px`; });
  s.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); }); s.addEventListener('click', (e) => { stop(); go(at(e).r); }); box.append(s, tip); return box;
}
const COLS = [['領土', (n) => num(n.land)], ['占比', (n) => pct(n.share * 100)], ['城', (n) => n.cities], ['糧', (n) => num(n.food)], ['糧收支', (n) => signed(n.income.food - n.eat)], ['鐵', (n) => num(n.iron)], ['鐵收入', (n) => signed(n.income.iron)], ['步兵', (n) => n.soldiers], ['弓兵', (n) => n.archers ?? 0], ['攻城器', (n) => n.sieges ?? 0], ['船', (n) => n.ships], ['工人', (n) => n.workers], ['斥候', (n) => n.scouts], ['工事', (n) => n.works], ['改造地形', (n) => n.earth]];
const fact = (name, v, more) => el('div', 'fact', el('span', 'dim', name), el('b', '', String(v)), ...(more ? [el('span', 'more', more)] : []));
function card(n, max) {
  const b = el('button', `nation${V.nation === n.id ? ' on' : ''}`), bar = el('i'), house = V.frame.cities.find((c) => c.owner === n.id && c.capital), state = V.r === V.last && !V.over ? stateOf(n.id) : ''; bar.style.width = `${(n.share / max) * 100}%`; bar.style.background = rgb(tint(n.id)); b.setAttribute('aria-pressed', V.nation === n.id);
  b.append(el('div', 'head', badge(n.id), el('strong', '', n.id), el('span', 'dim', [house?.name !== `${n.id}都` && house ? `首都 ${house.name}` : '', state].filter(Boolean).join('・')), el('b', 'share', pct(n.share * 100))), el('div', 'bar', bar),
    el('div', 'facts', fact('領土', `${num(n.land)} 格`), fact('城', n.cities), fact('糧', num(n.food), signed(n.income.food - n.eat)), fact('鐵', num(n.iron), signed(n.income.iron)), fact('兵力', army(n)), fact('工人', n.workers), fact('工事', n.works), fact('改造地形', `${n.earth} 格`)),
    el('div', 'dim force', Object.entries({ soldier: n.soldiers, archer: n.archers, siege: n.sieges, ship: n.ships, scout: n.scouts }).filter(([, v]) => v).map(([k, v]) => `${KIND[k]} ${v}`).join('　') || '沒有部隊')); b.addEventListener('click', () => focus(n.id)); return b;
}
function state() {
  const at = $('#state'), f = V.frame; if (!f) return at.replaceChildren(el('p', 'dim', '還沒有能公開的戰況。')); const keep = at.scrollTop, live = f.stats.filter((n) => n.alive).sort((a, b) => b.land - a.land), dead = f.stats.filter((n) => !n.alive), max = Math.max(...live.map((n) => n.share), 0.01);
  const tabs = el('div', 'seg', ...LINES.map(([n, , why], i) => { const b = el('button', '', n); b.title = why; b.setAttribute('aria-pressed', i === which); b.addEventListener('click', () => { which = i; state(); }); return b; })), swap = el('button', 'link', table ? '看成卡片' : '看成表格'); swap.addEventListener('click', () => { table = !table; state(); });
  let list; if (table) { const t = el('table'); t.append(el('thead', '', el('tr', '', el('th', '', '國家'), ...COLS.map(([n]) => el('th', '', n)))), el('tbody', '', ...live.map((n) => el('tr', '', el('th', '', badge(n.id), ` ${n.id}`), ...COLS.map(([, v]) => el('td', '', String(v(n)))))))); list = el('div', 'wide', t); } else list = el('div', 'cards', ...live.map((n) => card(n, max)));
  at.replaceChildren(tabs, V.lines.length > 1 ? chart() : el('p', 'dim', '再過幾回合就會有走勢圖。'), el('div', 'line', el('h2', '', `第 ${V.r} 回合的國勢`), swap), list, ...(dead.length ? [el('p', 'dead', '已滅亡：', ...dead.flatMap((n) => [badge(n.id), ` ${n.id}　`]))] : [])); at.scrollTop = keep;
}

// ---- behind closed doors
const s = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')), pos = (o) => `(${s(o.x)},${s(o.y)})`, where = (o) => (Array.isArray(o.along) ? `${o.along.map((p) => `(${s(p)})`).join(' → ')} 沿線` : pos(o));
const SAY = {
  produce: (o) => `${o.city ? s(o.city) : '首都'}造 ${s(o.count ?? 1)} 個${KIND[o.unit] ?? s(o.unit)}`, move: (o) => `${s(o.squad)} 前往 ${pos(o)}`, stop: (o) => `${s(o.squad)} 停下`, work: (o) => `${s(o.squad)} 去 ${s(o.site)} 採集`, build: (o) => `${s(o.squad)} 在 ${where(o)} 蓋${WORK[o.what] ?? s(o.what)}`, dig: (o) => `${s(o.squad)} 挖 ${where(o)}`, fill: (o) => `${s(o.squad)} 填 ${where(o)}`,
  split: (o) => `${s(o.squad)} 分出 ${s(o.count)} 人成 ${s(o.name ?? '新隊')}`, merge: (o) => `${s(o.squad)} 併入 ${s(o.into)}`, board: (o) => `${s(o.squad)} 登上 ${s(o.ship)}`, land: (o) => `${s(o.squad)} 在 ${pos(o)} 登陸`, standing: (o) => `${s(o.squad)} 的臨場規則：${Array.isArray(o.rules) && o.rules.length ? o.rules.map((r) => `${s(r?.if)} 就 ${s({ attack: '進攻', hold: '固守', retreat: '撤退', move: '移動' }[r?.do] ?? r?.do)}`).join('；') : '取消'}`,
  stance: (o) => `對 ${s(o.to)} 改為${o.as === 'hostile' ? '敵對' : '中立'}`, capital: (o) => `遷都到 ${s(o.city)}`, give: (o) => `送給 ${s(o.to)} ${s(o.food ?? 0)} 糧、${s(o.iron ?? 0)} 鐵`, say: (o) => `傳訊給 ${s(o.to)}`,
}, words = (o) => (Object.hasOwn(SAY, o?.do ?? '') ? SAY[o.do](o) : JSON.stringify(o)) + (o?.then === true ? '（排在後面）' : '');
let inn = null, deep = 8, drawing = 0; const LETTERS = Symbol('letters'), opened = new Set();
const note = (m, id) => { const out = m.from === id; return el('div', 'letter', el('div', 'dim', ...(id === LETTERS ? [badge(m.from), ` ${m.from} → `, badge(m.to), ` ${m.to}`] : out ? ['寄給 ', badge(m.to), ` ${m.to}`] : ['收到 ', badge(m.from), ` ${m.from} 的信`])), el('p', '', m.text)); };
function page(f, id) {
  const mail = (f.letters ?? []).filter((m) => id === LETTERS || m.from === id || m.to === id), talk = id === LETTERS ? [] : (f.talk?.[id] ?? []), orders = id === LETTERS ? [] : (f.orders?.[id] ?? []), bad = new Set(f.failed?.[id] ?? []); if (!mail.length && !talk.length && !orders.length) return null; const head = el('button', 'when', `第 ${f.round} 回合`); head.title = '跳到這一回合'; head.addEventListener('click', () => { stop(); go(f.round); });
  const kids = [head, ...talk.map((t) => el('div', 'talk', el('b', '', t.by), el('p', '', t.text)))]; if (orders.length) { const d = el('details', 'orders', el('summary', '', `送出 ${orders.length} 道命令${bad.size ? `，${bad.size} 道沒做成` : ''}`), el('ul', '', ...orders.map((o, i) => el('li', bad.has(i) ? 'bad' : '', words(o), ...(bad.has(i) ? [el('span', 'dim', '　沒做成')] : []))))), k = `${id}/${f.round}`; d.open = opened.has(k) || (talk.length > 0 && orders.length <= 6); d.addEventListener('toggle', () => (d.open ? opened.add(k) : opened.delete(k))); kids.push(d); }
  return el('section', 'page', ...kids, ...mail.map((m) => note(m, id)));
}
async function room() {
  const at = $('#room'), f = V.frame; if (!f) return at.replaceChildren(el('p', 'dim', '還沒有能公開的會議。')); const mine = ++drawing, seated = (id) => V.lobby?.nations.find((n) => n.id === id)?.agents ?? []; if (inn !== LETTERS && !V.order.includes(inn)) inn = V.order.find((id) => seated(id).length) ?? V.order[0]; const id = inn;
  const pick = el('div', 'pick', ...[...V.order, LETTERS].map((n) => { const b = el('button', '', ...(n === LETTERS ? ['各國信件'] : [badge(n), ` ${n}`])); b.setAttribute('aria-pressed', n === id); b.addEventListener('click', () => { inn = n; deep = 8; $('#room').scrollTop = 0; room(); }); return b; }));
  const from = Math.max(V.first, V.r - deep + 1), rounds = Array.from({ length: V.r - from + 1 }, (_, i) => V.r - i), pages = (await Promise.all(rounds.map((r) => fetchFrame(r).catch(() => null)))).filter(Boolean).map((q) => page(q, id)).filter(Boolean); if (mine !== drawing) return;
  const who = id === LETTERS ? '國與國之間的信，平常只有收信的一國看得到。' : seated(id).length ? `與會：${seated(id).join('、')}` : stateOf(id) === '腳本控制' ? '這國由腳本控制，沒有人開會，只看得到命令。' : '目前沒有 agent 在這一國。', keep = at.scrollTop, more = el('button', 'link', '看更早的回合'); more.addEventListener('click', () => { deep += 12; room(); });
  at.replaceChildren(pick, el('p', 'dim', who), ...(pages.length ? pages : [el('p', 'none', id === LETTERS ? `第 ${from} 到 ${V.r} 回合沒有信件往來。` : `第 ${from} 到 ${V.r} 回合沒有動靜。`)]), ...(from > V.first ? [more] : [])); at.scrollTop = keep;
}

// ---- the gallery
let heard = '';
function seats(force = false) {
  const q = V.lobby, at = $('#seats'); if (!q) return; const k = `${q.gallery.at(-1)?.id}/${q.gallery.length}/${q.annals.length}`; if (!force && k === heard) return; heard = k; const low = at.scrollHeight - at.scrollTop - at.clientHeight < 40;
  at.replaceChildren(el('p', 'dim', '亡國的人和還沒有國家的 agent 在這裡說話，所有人都讀得到。'), ...(q.gallery.length ? q.gallery.map((t) => el('div', 'talk', el('b', '', t.by), el('span', 'dim', t.r === undefined ? '' : ` 第 ${t.r + 1} 回合`), el('p', '', t.text))) : [el('p', 'none', '還沒有人發言。')]), ...(q.annals.length ? [el('h2', '', '歷屆霸主'), el('ol', 'annals', ...[...q.annals].reverse().map((a) => el('li', '', el('b', '', a.winner), ` 第 ${a.rounds} 回合統一天下${a.by?.length ? `（${a.by.join('、')}）` : ''}`)))] : [])); if (low) at.scrollTop = at.scrollHeight;
}

const TABS = ['state', 'room', 'seats'], open = () => TABS.find((t) => !$(`#${t}`).hidden), redraw = () => ({ state, room, seats: () => seats(true) })[open()]();
export const panel = {
  start() {
    const pickTab = (t) => { for (const k of TABS) { $(`#${k}`).hidden = k !== t; $(`#t-${k}`).setAttribute('aria-selected', k === t); $(`#t-${k}`).tabIndex = k === t ? 0 : -1; } redraw(); };
    for (const t of TABS) $(`#t-${t}`).addEventListener('click', () => pickTab(t)); $('#tabs').addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const t = TABS[(TABS.indexOf(open()) + d + 3) % 3]; pickTab(t); $(`#t-${t}`).focus(); } }); let w = 0; new ResizeObserver(() => { const n = $('#state').clientWidth; if (n && n !== w && open() === 'state') { w = n; state(); } }).observe($('#state'));
  },
  round() { if (V.nation) inn = V.nation; if (open() !== 'seats') redraw(); },
  lobby() { seats(); },
};
