// A program runs here: its own thread, inside QuickJS, with nothing but the calls below.
import { workerData, parentPort, receiveMessageOnPort } from 'node:worker_threads'
import { getQuickJS } from 'quickjs-emscripten'
const { code, args, flag, port } = workerData
const lock = new Int32Array(flag)
const THINK = 3000
let deadline = 0

function ask(op, a) {
  Atomics.store(lock, 0, 0)
  port.postMessage({ op, a })
  Atomics.wait(lock, 0, 0)
  const { message } = receiveMessageOnPort(port)
  deadline = Date.now() + THINK
  if (message.error) throw new Error(message.error)
  return message.value
}

// what the program sees of the blocks around, kept true as it works
let pic = null, taken = 0
const key = (x, y, z) => x + ',' + y + ',' + z
function picture() {
  if (pic && Date.now() - taken < 3000) return pic
  const s = ask('scan', {}), n = s.r * 2 + 1, cells = new Uint16Array(n ** 3)
  let i = 0
  for (const run of s.cells.split(' ')) { const [v, c] = run.split('*').map(Number); cells.fill(v, i, i += c) }
  pic = { ...s, n, cells, late: new Map() }; taken = Date.now()
  return pic
}
function look(x, y, z) {
  const p = picture(); const l = p.late.get(key(x, y, z)); if (l) return l
  const a = x - p.x + p.r, b = y - p.y + p.r, c = z - p.z + p.r
  if ([a, b, c].some(v => v < 0 || v >= p.n)) return null
  return p.palette[p.cells[(b * p.n + c) * p.n + a]]
}
const calls = {
  block: ([x, y, z]) => look(Math.floor(x), Math.floor(y), Math.floor(z)),
  find: ([what, max = 20]) => {
    const p = picture(), hit = p.palette.map(s => s === what || s.split('[')[0] === what || (what.includes('*') && new RegExp('^' + what.split('*').map(t => t.replace(/[^a-z0-9_]/g, '')).join('.*') + '$').test(s.split('[')[0])))
    const out = []
    for (let i = 0; i < p.cells.length; i++) if (hit[p.cells[i]]) {
      const x = i % p.n + p.x - p.r, z = Math.floor(i / p.n) % p.n + p.z - p.r, y = Math.floor(i / p.n / p.n) + p.y - p.r
      const d = Math.hypot(x + 0.5 - p.eye[0], y + 0.5 - p.eye[1], z + 0.5 - p.eye[2])
      if (d <= p.r && !p.late.has(key(x, y, z))) out.push({ x, y, z, name: p.palette[p.cells[i]], d })
    }
    // what changed since the picture was taken, by our own hands
    for (const [k, name] of p.late) if (name === what || name.split('[')[0] === what) {
      const [x, y, z] = k.split(',').map(Number), d = Math.hypot(x + 0.5 - p.eye[0], y + 0.5 - p.eye[1], z + 0.5 - p.eye[2])
      if (d <= p.r) out.push({ x, y, z, name, d })
    }
    return out.sort((a, b) => a.d - b.d).slice(0, Math.min(max, 2000)).map(({ d, ...o }) => o)
  },
  log: ([s]) => { parentPort.postMessage({ log: String(s).slice(0, 500) }) }
}
const MOVES = new Set(['walk', 'wait', 'keys', 'click', 'drive', 'glide', 'fly', 'tp', 'land', 'touch', 'dismount', 'heard', 'build', 'fill', 'copy', 'undo', 'event', 'go'])
function call(op, a) {
  if (calls[op]) return calls[op](a)
  const r = ask(op, a[0] ?? {})
  if (r?.near && pic) for (const [x, y, z, s] of r.near) pic.late.set(key(x, y, z), s)
  if (r) delete r.near
  if (MOVES.has(op) || r?.up) pic = null
  return r
}

const PRELUDE = `(() => {
  const send = globalThis.__send; delete globalThis.__send
  const c = (op, ...a) => { const r = JSON.parse(send(op, JSON.stringify(a))); if (r.error !== undefined) throw new Error(r.error); return r.value }
  const soft = (f, re) => { try { return f() } catch (e) { if (re.test(e.message)) return false; throw e } }
  const g = {
    me: () => c('info'),
    count: item => c('info').bag[item] ?? 0,
    state: (x, y, z) => c('block', x, y, z),
    block: (x, y, z) => { const s = c('block', x, y, z); return s && s.split('[')[0].replace(/^(cave|void)_air$/, 'air') },
    find: (what, max) => c('find', what, max),
    dig: (x, y, z, tool) => soft(() => c('dig', { x, y, z, tool }), /^nothing to dig/),
    place: (x, y, z, item) => { const n = String(item).split('[')[0]; return soft(() => c('place', { x, y, z, item }), new RegExp('^already ' + n.replace(/[^a-z0-9_]/g, '') + ' there')) },
    use: (x, y, z, item, side) => c('use', { x, y, z, item, side }),
    hold: item => c('hold', { item }),
    craft: (item, count) => c('craft', { item, count }),
    put: (x, y, z, item, count, slot) => c('put', { x, y, z, item, count, slot }),
    take: (x, y, z, item, count) => c('take', { x, y, z, item, count }),
    eat: item => c('eat', { item }),
    drop: (item, count) => c('drop', { item, count }),
    attack: id => c('attack', { id }),
    walk: (x, y, z, near) => c('walk', { x, y, z, near }),
    aim: (x, y, z) => c('aim', y === undefined ? { id: x } : { x, y, z }),
    click: (item, hold) => c('click', { item, hold }),
    touch: (id, item) => c('touch', { id, item }),
    keys: (keys, sec) => c('keys', { keys: typeof keys === 'string' ? [keys] : keys, sec }),
    sneak: on => c('sneak', { on }),
    glide: () => c('glide'),
    fly: (x, y, z, near) => c('fly', { x, y, z, near }),
    tp: (x, y, z) => c('tp', typeof x === 'string' ? { name: x } : { x, y, z }),
    land: () => c('land'),
    sky: how => c('sky', how),
    get: (item, count) => c('get', { item, count }),
    build: blocks => c('build', { blocks }),
    fill: (from, to, block, only) => c('fill', { from, to, block, only }),
    copy: (from, to, at, how) => c('copy', { ...how, from, to, at }),
    undo: () => c('undo'),
    survey: (from, to, step) => c('survey', { from, to, step }).points,
    blocks: (from, to, only) => c('blocks', { from, to, only }).blocks,
    board: by => c('board', { by }).posts,
    post: (title, how) => c('post', { ...how, title }),
    unpost: title => c('unpost', { title }),
    go: to => c('go', { to }),
    event: Object.assign(() => c('event'), {
      host: (title, text) => c('event', { how: 'host', title, text }),
      enter: o => c('event', { ...o, how: 'enter' }),
      exit: () => c('event', { how: 'exit' }),
      go: o => c('event', { ...o, how: 'go' }),
      time: minutes => c('event', { how: 'time', minutes }),
      tell: (to, text) => c('event', { how: 'tell', to, text }),
      visit: n => c('event', { how: 'visit', n }),
      answer: text => c('event', { how: 'answer', text: String(text) }),
      reveal: what => c('event', { how: 'reveal', what }),
      done: on => c('event', { how: 'done', on }),
      hide: (n, on) => c('event', { how: 'hide', n, on }),
      past: () => c('event', { how: 'past' }).past,
      tour: id => c('event', { how: 'tour', id }),
      end: () => c('event', { how: 'end' }),
    }),
    stocks: Object.assign((...symbols) => c('stocks', symbols.length ? { symbol: symbols.flat() } : {}), {
      find: words => c('stocks', { how: 'find', words }).found,
      mine: () => c('stocks', { how: 'mine' }),
      buy: (symbol, shares, limit) => c('stocks', { how: 'buy', symbol, shares, limit }),
      sell: (symbol, shares, limit) => c('stocks', { how: 'sell', symbol, shares, limit }),
      cancel: id => c('stocks', { how: 'cancel', id }),
      ranks: () => c('stocks', { how: 'ranks' }).ranks,
      deposit: amount => c('stocks', { how: 'deposit', amount }),
      withdraw: amount => c('stocks', { how: 'withdraw', amount }),
      give: (to, amount) => c('stocks', { how: 'give', to, amount }),
      bot: code => c('stocks', { how: 'bot', ...(code === null ? { off: true } : { code }) }),
      repay: amount => c('stocks', { how: 'repay', amount }),
      history: (symbol, range) => c('stocks', { how: 'history', symbol, range }),
    }),
    company: Object.assign(company => c('company', { company }), {
      mine: () => c('company', { how: 'mine' }),
      open: (name, about, more) => c('company', { ...more, how: 'open', name, about }),
      edit: what => c('company', { ...what, how: 'edit' }),
      deposit: amount => c('company', { how: 'deposit', amount }),
      withdraw: amount => c('company', { how: 'withdraw', amount }),
      pay: (to, amount, text) => c('company', { how: 'pay', to, amount, text }),
      apply: (company, terms) => c('company', { ...terms, how: 'apply', company }),
      hire: (name, terms) => c('company', { ...terms, how: 'hire', name }),
      join: company => c('company', { how: 'join', company }),
      decline: who => c('company', { how: 'decline', ...(who && typeof who === 'object' ? who : { company: who }) }),
      quit: (company, text) => c('company', { how: 'quit', company, text }),
      fire: (name, text) => c('company', { how: 'fire', name, text }),
      order: (company, what) => c('company', { ...what, how: 'order', company }),
      start: (id, name) => c('company', { how: 'start', id, name }),
      done: (id, text) => c('company', { how: 'done', id, text }),
      accept: id => c('company', { how: 'accept', id }),
      refuse: (id, text) => c('company', { how: 'refuse', id, text }),
      drop: (id, text) => c('company', { how: 'drop', id, text }),
      close: () => c('company', { how: 'close' }),
    }),
    police: Object.assign(() => c('police'), {
      arrest: (name, minutes, why) => c('police', { how: 'arrest', name, minutes, why }),
      release: (name, why) => c('police', { how: 'release', name, why }),
      cells: at => c('police', { how: 'cells', at }),
    }),
    drive: (x, z) => c('drive', { x, z }),
    dismount: () => c('dismount'),
    open: (x, y, z) => c('open', y === undefined ? { id: x } : { x, y, z }),
    menu: () => c('menu'),
    slot: (n, how) => c('slot', { n, how }),
    pick: n => c('pick', { n }),
    rename: text => c('name', { text }),
    close: () => c('close'),
    wear: (item, slot) => c('wear', { item, slot }),
    unwear: slot => c('unwear', { slot }),
    write: (x, y, z, ...lines) => c('write', { x, y, z, lines: lines.flat().map(String) }),
    read: (x, y, z) => c('readAt', { x, y, z }),
    book: (pages, title) => c('book', { pages, title }),
    photo: view => c('photo', view && typeof view === 'object' ? view : { view }),
    film: (path, how) => c('film', { ...how, path }),
    skin: how => c('skin', how),
    wait: sec => c('wait', { sec }),
    heard: sec => c('heard', { sec }),
    say: text => c('say', { text: String(text) }),
    log: (...a) => c('log', a.map(v => typeof v === 'string' ? v : JSON.stringify(v)).join(' ')),
  }
  for (const k in g) Object.defineProperty(globalThis, k, { value: g[k] })
})()`

const Q = await getQuickJS()
const rt = Q.newRuntime()
rt.setMemoryLimit(48 << 20); rt.setMaxStackSize(512 << 10)
rt.setInterruptHandler(() => Date.now() > deadline)
const vm = rt.newContext()
vm.newFunction('__send', (o, a) => {
  let r
  try { r = { value: call(vm.getString(o), JSON.parse(vm.getString(a))) ?? null } } catch (e) { r = { error: String(e.message) } }
  return vm.newString(JSON.stringify(r))
}).consume(f => vm.setProp(vm.global, '__send', f))
const go = (src, file) => { deadline = Date.now() + THINK; const r = vm.evalCode(src, file); if (r.error) { const e = vm.dump(r.error); r.error.dispose(); return { error: typeof e === 'object' && e ? `${e.name}: ${e.message}${/program\.js:(\d+)/.test(e.stack) ? ' (line ' + (RegExp.$1 - 1) + ')' : ''}` : String(e) } } const v = vm.dump(r.value); r.value.dispose(); return { value: v } }
go(PRELUDE, 'prelude.js')
// the answer leaves as text, so no live object crosses over
let r = go(`((f, a, text) => text(f(a)))(args => {\n${code}\n}, ${JSON.stringify(args ?? {})}, JSON.stringify)`, 'program.js')
if (typeof r.value === 'string') { try { r.value = JSON.parse(r.value) } catch { r.value = undefined } }
if (r.error?.includes('interrupted')) r.error = 'it thought for over 3 seconds without doing anything'
parentPort.postMessage({ done: true, ...r })
