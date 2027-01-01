// One agent's body: a real player on the server.
import mineflayer from 'mineflayer'
import pf from 'mineflayer-pathfinder'
import { hands } from './hands.mjs'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const DOOR = /^(?!iron_).*_(door|fence_gate)$/
const isOpen = b => [true, 'true'].includes(b.getProperties().open)
const PEACEFUL = ['enderman', 'zombified_piglin', 'piglin'] // unless provoked
const { pathfinder, Movements, goals } = pf
/** who is in one room hears each other: with a creative world beside the main one, everybody no longer hears everybody */
const SECOND = process.env.CREATIVE_WORLD && 'minecraft:' + process.env.CREATIVE_WORLD.toLowerCase()
export const roomOf = w => !SECOND ? 'main' : w === SECOND ? 'creative' : w === 'minecraft:agent_events' ? 'event' : 'main'

export class Body {
  constructor(name) { this.name = name; this.room = 'main'; this.heard = []; this.told = 0; this.ears = new Set(); this.ajar = new Map(); this.bot = null; this.coming = null; this.range = 7; this.onthreat = null; this.calm = null; this.walking = null; this.ondeath = null; this.onvoice = null; this.idle = () => true; this.air = null; this.epoch = 0 }
  /** what was said or happened, numbered, so that nothing is missed and nothing is told twice */
  hear(s) {
    const m = /^<(\w+)> ([^]*)$/.exec(s)
    if (m?.[1] === this.name) return
    if (m) this.onvoice?.(m[1], m[2])
    this.heard.push({ n: ++this.told, ...(m ? { from: m[1], said: m[2] } : { event: s }) })
    if (this.heard.length > 100) this.heard.shift()
    const hit = /^\((?:a )?(\S+) \(id (\d+)\) hit you/.exec(s)
    if (hit && hit[1] !== this.name) { const id = +hit[2], who = this.bot?.entities[id]?.username; this.onthreat?.({ why: 'hit', id, what: who ? 'player' : hit[1], ...(who ? { name: who } : {}) }) }
    const hurt = /^\(you are hurt by (.+?); health/.exec(s)
    if (s.startsWith('(your head is under water')) this.onthreat?.({ why: 'air' })
    if (hurt) this.onthreat?.({ why: 'hurt', what: hurt[1] })
    if (/^\(you are (in jail for |free again: )/.test(s)) this.onjail?.(s.slice(1, -1))
    if (m) this.onthreat?.({ why: 'said', name: m[1], said: m[2] })
    if (m || s[0] === '(') for (const f of this.ears) f() // a voice, or something that happens to the body
  }
  since(n) { return this.heard.filter(h => h.n > n).map(({ n, ...h }) => h.said && new RegExp('[@＠](' + this.name + '(?![A-Za-z0-9_])|all\\b|everyone\\b|大家)', 'i').test(h.said) ? { ...h, called: true } : h) }
  news(n) { return this.heard.some(h => h.n > n && (h.from || h.event[0] === '(')) }
  /** Monsters in sight: tell of each one once, and call the reflex when one is close. */
  #watch(bot) {
    const told = new Map(); let n = 0
    bot.on('physicsTick', () => {
      if (++n % 5 || !bot.entity || bot.health <= 0) return
      const eye = bot.entity.position.offset(0, 1.6, 0), now = Date.now()
      const near = Object.values(bot.entities).filter(e => e.type === 'hostile' && !PEACEFUL.includes(e.name)).map(e => ({ e, d: e.position.distanceTo(bot.entity.position) })).filter(o => o.d < Math.max(12, this.range)).sort((a, b) => a.d - b.d)
      for (const { e, d } of near) {
        const to = e.position.offset(0, (e.height || 1) * 0.8, 0).minus(eye), far = to.norm()
        if (bot.world.raycast(eye, to.scaled(1 / far), far)) continue // a wall between
        if (now - (told.get(e.id) ?? 0) > 60000) this.hear(`(a ${e.name} (id ${e.id}) is ${Math.round(d)} blocks away)`)
        told.set(e.id, now)
        if (d <= this.range) { this.onthreat?.({ why: 'near', id: e.id, what: e.name }); break }
      }
      if (told.size > 200) told.clear()
    })
  }
  /** a reflex takes the body over until `calm` */
  async seize(calm) {
    this.calm = calm; calm.then(() => { if (this.calm === calm) this.calm = null })
    this.walking?.(new Error('interrupted')); this.bot?.clearControlStates()
    await hands(this.name, 'interrupt').catch(() => {})
  }
  /** what the body is doing ends here, for good: a program that is stopped must not leave it flying or walking on */
  halt(reflex) { this.epoch++; if (!reflex) this.walking?.(new Error('over')) } // while a reflex moves it, only what waits behind
  /** until someone speaks, something happens to us, or the time is up */
  listen(sec) { return new Promise(ok => { const f = () => { clearTimeout(t); this.ears.delete(f); ok() }; const t = setTimeout(f, sec * 1000); this.ears.add(f) }) }
  /** come into the world, unless already there */
  come() {
    if (this.bot?.ready) return Promise.resolve()
    return this.coming ??= this.#enter().finally(() => { this.coming = null })
  }
  async #enter() {
    await hands(this.name, 'expect')
    const bot = mineflayer.createBot({ host: '127.0.0.1', port: +(process.env.MC_PORT || 25565), username: this.name, auth: 'offline', version: '1.21.11', hideErrors: true, checkTimeoutInterval: 60000 })
    this.bot = bot
    bot.loadPlugin(pathfinder)
    bot.on('messagestr', m => this.hear(m.slice(0, 300)))
    bot.on('death', () => { this.walking?.(new Error('you died')); this.ondeath?.(); hands(this.name, 'interrupt').catch(() => {}) })
    this.air = null // where it hangs in the air, while it flies
    bot.on('forcedMove', () => { if (this.air) { if (this.air.distanceTo(bot.entity.position) > 20) this.walking?.(new Error('you were brought to another place')); this.air = bot.entity.position.clone(); this.pushed++ } })
    bot.on('death', () => { this.air = null })
    bot.on('physicsTick', () => {
      if (!this.air) return
      if (bot.game.gameMode !== 'creative') { this.air = null; return }
      bot.entity.velocity.set(0, 0, 0); bot.entity.position.update(this.air)
    })
    // a body left to itself in deep water keeps its head up
    let afloat = false
    bot.on('physicsTick', () => {
      const under = !this.air && !bot.pathfinder?.goal && this.idle() && bot.blockAt(bot.entity.position.offset(0, 1.4, 0))?.name === 'water'
      if (under !== afloat) { afloat = under; bot.setControlState('jump', under) }
      // what the library leaves out of the game's own swimming: sneaking sinks, and sprinting under water is twice as fast
      const wet = bot.entity.isInWater, c = bot.controlState
      bot.physics.waterInertia = wet && c.sprint && c.forward && this.#wet(bot.entity.position.offset(0, 1.4, 0)) ? 0.9 : 0.8
      if (wet && c.sneak) bot.entity.velocity.y -= 0.04
    })
    this.#watch(bot)
    let world // its name, to know when we are taken to another
    const into = p => { const w = p.worldState?.name; if (world && w && w !== world) { this.air = null; this.walking?.(new Error('you were taken to another world')); this.onworld?.(roomOf(w)) } world = w ?? world; this.room = roomOf(world) }
    bot._client.on('login', into); bot._client.on('respawn', into)
    bot.on('error', () => {})
    bot.on('end', () => { bot.ready = false; if (this.bot === bot) this.bot = null })
    await new Promise((ok, no) => {
      const t = setTimeout(() => { no(new Error('could not enter the world')); bot.end() }, 30000)
      bot.once('spawn', () => { clearTimeout(t); ok() })
      bot.once('kicked', r => { clearTimeout(t); no(new Error('turned away: ' + JSON.stringify(r).slice(0, 200))) })
      bot.once('end', r => { clearTimeout(t); no(new Error('could not enter the world: ' + r)) })
    })
    // The server holds a player to be 0.6000000238 wide. At exactly 0.6 every touch of a wall counts as clipping into it.
    // Both sizes are whole multiples of 1/65536, so that wall + size - size is the wall again, to the last bit. Otherwise at some
    // walls (0.30001 at 1, 128, 1024) the body counts as already inside, walks on into it, and is put back by the server for ever.
    bot.physics.playerHalfWidth = 19661 / 65536
    bot.physics.playerHeight = 117965 / 65536
    const m = new Movements(bot)
    Object.assign(m, { canDig: false, allow1by1towers: false, allowParkour: false, scafoldingBlocks: [], maxDropDown: 3 })
    // Doors and gates that a hand can open are ways through; #doors() works them on the way.
    const plain = m.getBlock.bind(m)
    m.getBlock = (...a) => {
      const b = plain(...a)
      if (DOOR.test(b.name ?? '')) { b.safe = true; b.physical = false; b.height = b.position?.y ?? b.height }
      return b
    }
    // The library leaps into water from any height, and sets out before it knows the whole way: into canals nobody climbs out of.
    // Such a leap is left to #plan, which knows where it ends.
    const lands = m.getLandingBlock.bind(m)
    m.getLandingBlock = (...a) => { const b = lands(...a); return b?.liquid ? null : b }
    bot.pathfinder.setMovements(m)
    bot.pathfinder.thinkTimeout = +(process.env.THINK_MS || 6000)
    await this.#ground(bot)
    bot.ready = true
  }
  /** after a journey: until the land around is there */
  async settle() { await sleep(300); if (this.bot) await this.#ground(this.bot) }
  /** the library waits for where the body was; this waits for where it is, and not for ever */
  async #ground(bot) {
    for (let i = 0; i < 100 && this.bot === bot; i++) {
      const p = bot.entity?.position; let all = !!p
      for (let x = -2; all && x <= 2; x++) for (let z = -2; z <= 2; z++) if (!bot.world.getColumn((p.x >> 4) + x, (p.z >> 4) + z)) { all = false; break }
      if (all) return
      await sleep(100)
    }
  }
  leave() { this.bot?.end(); this.bot = null }
  at() { const p = this.bot.entity.position; return { x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) } }
  async walk({ x, y, z, near = 1 }) {
    const n = [x, z, near].every(Number.isFinite) && (y === undefined || y === null || Number.isFinite(y))
    if (!n) throw new Error('walk(x, y, z) needs numbers')
    const loose = y == null; let goal = loose ? new goals.GoalNearXZ(x, z, Math.max(near, 1)) : new goals.GoalNear(x, y, z, near)
    if (this.air) await this.land()
    let wade = false
    if (!this.bot.vehicle && !this.bot.isSleeping) { // which ground is meant, before the first step: the library would as soon end in a canal
      const way = await this.#plan(this.bot, goal, 12000, loose), end = way?.at(-1)
      if (end && loose) goal = new goals.GoalNear(end.x, end.y, end.z, 1)
      wade = !!way?.some((c, i) => i && way[i - 1].y - c.y > 1 && this.#wet(this.bot.entity.position.clone().set(c.x, c.y, c.z))) // a leap the library no longer makes
    }
    const bot = this.bot, mine = this.epoch; let began = Date.now(), swum = false, legs = false
    if (bot.vehicle) { // the library does not always notice that a ride is over
      if ((await hands(this.name, 'info')).riding) throw new Error('you are riding: drive, or dismount first')
      bot.vehicle = null
    }
    if (bot.isSleeping) throw new Error('you are in bed: keys(["jump"], 0.2) gets you up')
    // on a stair or a slab the feet are half a block down, in the cell below the one the way led to
    const there = () => { const p = bot.entity.position; return goal.isEnd(p.floored()) || bot.entity.onGround && goal.isEnd(p.offset(0, 0.5, 0).floored()) }
    for (let tries = 0; ; tries++) {
      if (this.epoch !== mine) throw new Error('over')
      try {
        if ((wade || this.#wet(bot.entity.position)) && await this.#swim(bot, goal, loose)) break
        await this.#go(bot, goal, began)
        if (there()) break
        throw new Error(tries < 2 ? 'stuck: stopped short' : 'no way through')
      } catch (e) {
        if (!this.bot) throw new Error('not in the world')
        if (e.message === 'interrupted') { await this.calm; if (!this.bot) throw new Error('not in the world'); began = Date.now(); tries = -1; continue }
        if (/^(you died|over)$/.test(e.message) || /air/.test(e.message)) throw e
        if (!legs && /too? long to decide/i.test(e.message)) { // a long way, or one that winds: find it the cheap way, and walk it piece by piece
          legs = true
          try {
            const way = await this.#plan(bot, goal, 150000, loose)
            if (way) {
              for (let i = 12; i < way.length - 1; i += 12) { if (this.epoch !== mine) throw new Error('over'); const c = way[i]; await this.#go(bot, new goals.GoalNear(c.x, c.y, c.z, 1), Date.now() - 45000) }
              began = Date.now(); tries = -1; continue
            }
            e = new Error('no way there was found')
          } catch (e2) { if (e2.message === 'interrupted') { legs = false; await this.calm; began = Date.now(); tries = -1; continue } if (/^(you died|over$|not in|that place is water)/.test(e2.message)) throw e2 }
        }
        if (!swum) { // the path finder knows no way: look for one that may lead through water
          swum = true
          try { if (await this.#swim(bot, goal, loose)) break } catch (e2) { if (e2.message === 'interrupted') { swum = false; await this.calm; began = Date.now(); tries = -1; continue } if (/^(you died|over$|not in|there is a way|that place is water)/.test(e2.message)) throw e2 }
        }
        if (/^stuck/.test(e.message) && tries < 3) { await this.#shove(bot, x, z, tries); if (this.bot) continue; throw new Error('not in the world') }
        const a = this.at(), by = this.#beside()
        throw new Error(`could not get there (${String(e.message).slice(0, 80)}); you are at ${a.x},${a.y},${a.z}${by ? ', beside ' + by : ''}`)
      }
    }
    return this.at()
  }
  /** Creative mode: through the air to a place, round what is in the way, and stay there. */
  async fly({ x, y, z, near = 0 }) {
    if (![x, y, z, near].every(Number.isFinite)) throw new Error('fly(x, y, z) needs numbers')
    const bot = this.bot
    if (bot.game.gameMode !== 'creative') throw new Error('you can fly only in creative mode')
    if (bot.vehicle) throw new Error('you are riding: dismount first')
    const V = bot.entity.position.clone(), to = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }
    await hands(this.name, 'flying', { on: true })
    bot.pathfinder.setGoal(null); bot.clearControlStates()
    this.air = bot.entity.position.clone(); this.pushed = 0
    let cut = null; this.walking = e => { cut = e }
    const seen = new Map()
    const free = (x, y, z) => {
      const k = `${x},${y},${z}`; let v = seen.get(k)
      if (v === undefined) { const b = bot.blockAt(V.set(x, y, z)); v = !!b && !b.shapes.length && !/lava|fire|cobweb|portal/.test(b.name); if (v && /_fence|_wall$/.test(bot.blockAt(V.set(x, y - 1, z))?.name ?? '')) v = false; seen.set(k, v) }
      return v
    }
    const fits = (x, y, z) => free(x, y, z) && free(x, y + 1, z)
    const mid = c => V.clone().set(c.x + 0.5, c.y, c.z + 0.5)
    const clear = (a, b) => { // the whole body along a straight line
      const n = Math.ceil(a.distanceTo(b) * 4)
      for (let i = 0; i <= n; i++) {
        const px = a.x + (b.x - a.x) * i / (n || 1), py = a.y + (b.y - a.y) * i / (n || 1), pz = a.z + (b.z - a.z) * i / (n || 1)
        for (const dx of [-0.31, 0.31]) for (const dz of [-0.31, 0.31]) for (const dy of [0.01, 0.9, 1.81]) if (!free(Math.floor(px + dx), Math.floor(py + dy), Math.floor(pz + dz))) return false
      }
      return true
    }
    const left = c => Math.abs(c.x - to.x) + Math.abs(c.y - to.y) + Math.abs(c.z - to.z)
    const there = p => Math.hypot(p.x - to.x - 0.5, p.y - to.y, p.z - to.z - 0.5) <= Math.max(near, 0.05)
    const route = () => { // cells from here towards the goal; if it is not to be reached yet, as close as we get
      const s = this.air.offset(0, 0.3, 0).floored(), heap = [], done = new Map()
      const push = n => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[i].f <= heap[c].f) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } } return top }
      const add = (x, y, z, g, from) => { const k = `${x},${y},${z}`; if (done.has(k)) return; done.set(k, 1); const c = { x, y, z, g, from }; c.h = left(c); c.f = g + c.h * 1.5; push(c) }
      add(s.x, s.y, s.z, 0, null)
      let best = heap[0]
      for (let n = 0; heap.length && n < 15000; n++) {
        const c = pop(); if (c.h < best.h) best = c
        if (!c.h || (near && there(mid(c)))) { best = c; break }
        for (const [a, b, d] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (fits(c.x + a, c.y + b, c.z + d)) add(c.x + a, c.y + b, c.z + d, c.g + 1, c)
      }
      const way = []; for (let c = best; c; c = c.from) way.unshift(c); return way
    }
    const drift = goal => new Promise((ok, no) => {
      let tick = Date.now()
      const end = e => { clearInterval(watch); bot.removeListener('physicsTick', step); bot.removeListener('end', gone); e ? no(e) : ok() }, gone = () => end(new Error('not in the world'))
      // while the land under the body has not come, the library's clock stands still: look at our own
      const watch = setInterval(() => { if (cut) end(cut); else if (Date.now() - tick > 15000) end(new Error('the land here does not come; leave, and come back')) }, 250)
      const step = () => {
        tick = Date.now()
        if (cut) return end(cut)
        if (!this.air) return end(new Error('you no longer fly'))
        if (this.pushed > 5) return end(new Error('held'))
        const d = goal.minus(this.air), far = d.norm()
        this.air = far <= 0.8 ? goal.clone() : this.air.plus(d.scaled(0.8 / far))
        if (far <= 0.8) end()
      }
      bot.on('physicsTick', step); bot.on('end', gone)
    })
    let hops = 0
    const glide = async goal => { // the game sometimes holds a flying body where the map says it is free: the world lifts it over
      try { await drift(goal) } catch (e) {
        if (e.message !== 'held') throw e
        const d = goal.minus(this.air), far = d.norm(), t = far <= 6 ? goal : this.air.plus(d.scaled(6 / far)); this.pushed = 0
        const by = this.#round()
        if (++hops > 8) throw new Error('something holds you back' + (by ? ', beside ' + by : ''))
        try { await hands(this.name, 'hop', { x: t.x, y: t.y, z: t.z }) } catch (h) { throw new Error(`something holds you back${by ? ', beside ' + by : ''}: ${h.message}`) }
        await sleep(150); this.pushed = 0; if (cut) throw cut
      }
    }
    try {
      const began = Date.now()
      for (let idle = 0; !there(this.air);) {
        if (Date.now() - began > 90000) throw new Error('it took too long')
        seen.clear()
        const known = bot.blockAt(V.set(to.x, to.y, to.z))
        if (known && !near && !fits(to.x, to.y, to.z)) throw new Error('there is no room for you: something solid is there')
        const goal = mid(to)
        if (known && clear(this.air, goal)) { await bot.look(Math.atan2(this.air.x - goal.x, this.air.z - goal.z), 0, true); await glide(goal); continue }
        const way = route(), last = way.at(-1)
        if (way.length < 2 || left(last) >= left(this.air.floored())) { // nothing nearer: perhaps the land ahead is still to come
          if (known || ++idle > 10) throw new Error('no way through the air')
          await sleep(300); if (cut) throw cut; continue
        }
        idle = 0
        await glide(mid(way[0]))
        for (let i = 0; i < way.length - 1;) { // straight on as far as nothing is in the way
          let j = i + 1; for (let s = Math.min(way.length - 1, i + 60); s > j; s = s - 1 - ((s - j) >> 3)) if (clear(this.air, mid(way[s]))) { j = s; break }
          const g = mid(way[j]); if (Math.hypot(g.x - this.air.x, g.z - this.air.z) > 0.5) await bot.look(Math.atan2(this.air.x - g.x, this.air.z - g.z), 0, true)
          await glide(g); i = j
        }
        if (known && !near && !there(this.air)) throw new Error('no way through the air')
      }
    } catch (e) {
      if (/^(interrupted|over$|you died|you were|not in)/.test(e.message)) throw e
      const a = this.at(); throw new Error(`could not fly there (${e.message}); you are at ${a.x},${a.y},${a.z}`)
    } finally { this.walking = null }
    await sleep(60) // the server hears of the last step
    return this.at()
  }
  /** Creative mode: at once to a place or to somebody, and stay there in the air. */
  async tp({ x, y, z, name }) {
    const bot = this.bot
    bot.pathfinder.setGoal(null); bot.clearControlStates()
    const was = this.air; this.air ??= bot.entity.position.clone(); bot.entity.velocity.set(0, 0, 0)
    let to
    try { to = await hands(this.name, 'tp', { x, y, z, name }) } catch (e) { this.air = was; throw e }
    await hands(this.name, 'flying', { on: true })
    for (let i = 0; i < 60 && this.bot === bot && this.air && Math.hypot(this.air.x - to.x, this.air.y - to.y, this.air.z - to.z) > 0.1; i++) await sleep(50) // the body hears of it by another way
    if (this.bot !== bot) throw new Error('not in the world')
    await this.#ground(bot); this.pushed = 0
    return this.at()
  }
  /** stop flying: down to the ground; a fall does no harm in creative mode */
  async land() {
    const bot = this.bot, was = this.air
    this.air = null; bot.entity.velocity.set(0, 0, 0)
    if (was) for (let i = 0; i < 200 && this.bot === bot && !bot.entity.onGround && !bot.entity.isInWater; i++) await sleep(50)
    if (this.bot === bot) await hands(this.name, 'flying', { on: false }).catch(() => {})
    return this.at()
  }
  /** doors and gates next to the body, for when it is stuck */
  #round() {
    const p = this.bot.entity.position.floored(), out = new Set()
    for (let y = -1; y <= 2; y++) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) { const b = this.bot.blockAt(p.offset(x, y, z)); if (b && !/air$/.test(b.name)) out.add(b.name) }
    return [...out].slice(0, 5).join(', ')
  }
  #beside() {
    const p = this.bot.entity.position.floored(), out = []
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
      const b = this.bot.blockAt(p.offset(x, 0, z))
      if (/_(door|fence_gate)$/.test(b?.name ?? '')) out.push(`${b.name} (${isOpen(b) ? 'open' : 'shut'}) at ${b.position.x},${b.position.y},${b.position.z}`)
    }
    return out.join(', ')
  }
  /** While walking: open the door ahead, shut it again behind. An open door stands across the other way, so which is right depends on the way we go. */
  #doors(bot) {
    let path = [], busy = false
    const opened = this.ajar, onPath = r => {
      for (const n of opened.values()) if (far(n) >= 0.6) n.through = false
      path = r.path.map(n => {
        const c = { x: Math.floor(n.x), y: Math.floor(n.y), z: Math.floor(n.z) }
        // the path finder means to stand on top of the door, higher each time it looks: put that step back on the sill
        for (let y = c.y; y > c.y - 6; y--) {
          const b = bot.blockAt(bot.entity.position.clone().set(c.x, y, c.z))
          if (b && DOOR.test(b.name) && b.getProperties().half !== 'upper') { c.y = y; n.x = c.x + 0.5; n.y = y; n.z = c.z + 0.5; break }
          if (b && b.boundingBox === 'block' && !DOOR.test(b.name)) break
        }
        return c
      })
    }
    const work = async pos => { busy = true; try { await hands(this.name, 'use', { x: pos.x, y: pos.y, z: pos.z }) } catch {} finally { busy = false } }
    const far = pos => Math.hypot(bot.entity.position.x - pos.x - 0.5, bot.entity.position.z - pos.z - 0.5)
    const tick = () => {
      if (busy || !bot.entity) return
      for (let i = 0; i < path.length; i++) {
        const n = path[i], b = bot.blockAt(bot.entity.position.clone().set(n.x, n.y, n.z))
        if (!b || !DOOR.test(b.name) || far(n) > 2.4) continue
        const q = path[i + 1] ?? path[i - 1] ?? bot.entity.position.floored(), along = Math.abs(q.x - n.x) > Math.abs(q.z - n.z) ? 'x' : 'z'
        const face = b.getProperties().facing, axis = face === 'east' || face === 'west' ? 'x' : 'z'
        const want = b.name.endsWith('gate') || axis === along
        if (isOpen(b) !== want) { const k = `${n.x},${n.y},${n.z}`; if (!opened.has(k)) opened.set(k, { ...n, was: isOpen(b) }); return work(n) }
      }
      for (const [k, n] of opened) {
        if (far(n) < 0.6) n.through = true
        // shut it once we have gone through, or when the way no longer leads there
        if (far(n) < 1.4 || (!n.through && path.some(p => p.x === n.x && p.z === n.z))) continue
        const someone = Object.values(bot.entities).some(e => e !== bot.entity && Math.hypot(e.position.x - n.x - 0.5, e.position.z - n.z - 0.5) < 1.3)
        if (someone) continue
        opened.delete(k)
        path = path.slice(path.findLastIndex(p => p.x === n.x && p.z === n.z) + 1) // it is behind us now
        const b = bot.blockAt(bot.entity.position.clone().set(n.x, n.y, n.z))
        if (b && DOOR.test(b.name) && isOpen(b) !== n.was) return work(n)
      }
    }
    bot.on('path_update', onPath); bot.on('physicsTick', tick)
    return async () => {
      bot.removeListener('path_update', onPath); path = []
      for (let i = 0; i < 4 && opened.size && this.bot === bot; i++) await sleep(100) // the one just behind
      bot.removeListener('physicsTick', tick)
      for (const [k, n] of opened) { // stopped right beside it; if it is too close to shut, the next walk does it
        const b = this.bot === bot && far(n) > 0.85 && bot.blockAt(bot.entity.position.clone().set(n.x, n.y, n.z))
        if (b) opened.delete(k)
        if (b && DOOR.test(b.name) && isOpen(b) !== n.was) await work(n)
      }
    }
  }
  async #go(bot, goal, began) {
    const done = this.#doors(bot)
    let t, was = bot.entity.position.clone(), still = 0
    try {
      const stuck = new Promise((_, no) => { this.walking = no; t = setInterval(() => {
        const p = bot.entity?.position
        if (!p || bot !== this.bot) return no(new Error('not in the world'))
        if (Date.now() - began > 90000) return no(new Error('it took too long'))
        if (Math.hypot(p.x - was.x, p.z - was.z) > 0.7 || Math.abs(p.y - was.y) > 2) { // bobbing in water is not getting on
          was = p.clone(); still = 0 } else if (bot.pathfinder.isMoving() && ++still >= 6) // thinking is not being stuck
          no(new Error('stuck: something holds or blocks you'))
      }, 500) })
      await Promise.race([bot.pathfinder.goto(goal), stuck])
    } finally { this.walking = null; clearInterval(t); bot.pathfinder?.setGoal(null); await done() }
  }
  #wet(p) { const b = this.bot.blockAt(p); return !!b && (/^(water|kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)$/.test(b.name) || b.getProperties?.().waterlogged === true) }
  /** A way through water and over land, cell by cell, or null. `loose`: only x and z were asked for, so do not end in water one fell into. */
  async #plan(bot, goal, most = 12000, loose = false, from = null) {
    let deep = null, shut = 0
    const V = bot.entity.position.clone(), seen = new Map(), start = from ?? bot.entity.position.offset(0, 0.3, 0).floored()
    const cell = (x, y, z) => { // 0 closed, 1 open, 2 water
      const k = `${x},${y},${z}`; let v = seen.get(k)
      if (v === undefined) { const b = bot.blockAt(V.set(x, y, z)); v = !b || /lava|fire|cactus|powder_snow|cobweb|berry/.test(b.name) ? 0 : DOOR.test(b.name) ? 1 : this.#wet(V) ? (b.boundingBox === 'empty' ? 2 : 0) : b.boundingBox === 'empty' ? 1 : 0; seen.set(k, v) }
      return v
    }
    const fits = (x, y, z) => cell(x, y, z) && cell(x, y + 1, z)
    const rests = (x, y, z) => fits(x, y, z) && (cell(x, y, z) === 2 || !cell(x, y - 1, z) && !/_fence|_wall$|lava|fire|cactus|cobweb|berry/.test(bot.blockAt(V.set(x, y - 1, z))?.name ?? 'fire'))
    const heap = [], push = n => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[i].f <= heap[c].f) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } } return top }
    const best = new Map(), at = (x, y, z, g, from) => {
      const k = `${x},${y},${z}`; if ((best.get(k) ?? 1e9) <= g) return
      best.set(k, g); push({ x, y, z, g, from, f: g + goal.heuristic({ x, y, z }) })
    }
    at(start.x, start.y, start.z, 0, null)
    const epoch = this.epoch; let since = Date.now()
    for (let n = 0; heap.length && n < most; n++) {
      if (n % 64 === 0 && Date.now() - since > 12) { await sleep(4); since = Date.now(); if (this.epoch !== epoch) throw new Error('over'); if (this.bot !== bot) throw new Error('not in the world') } // others live in this process too
      const c = pop(); if (best.get(`${c.x},${c.y},${c.z}`) < c.g) continue
      if (goal.isEnd(c)) {
        const way = []; for (let s = c; s; s = s.from) way.unshift(s)
        if (!loose || cell(c.x, c.y, c.z) !== 2) return way
        let e = way.length - 1; while (e && way[e - 1].y >= way[e].y) e--
        const top = way[e]; if (top.y - c.y < 2) return way // a shore
        if (!deep && await this.#plan(bot, new goals.GoalNear(top.x, top.y, top.z, 1), 6000, false, c)) return way
        deep ??= { ...top, down: top.y - c.y }; if (++shut > 200) break; continue
      }
      const { x, y, z } = c, wet = cell(x, y, z) === 2, cost = wet ? cell(x, y + 1, z) === 2 ? 2.5 : 1.6 : 1
      if (wet && fits(x, y + 1, z) && cell(x, y + 1, z) === 2) at(x, y + 1, z, c.g + cost, c)
      if (cell(x, y - 1, z) === 2) at(x, y - 1, z, c.g + cost, c)
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + a, Z = z + b
        if (rests(X, y, Z)) at(X, y, Z, c.g + cost, c)
        else if (fits(X, y, Z)) { for (let d = 1; d <= 8 && cell(X, y - d, Z); d++) if (rests(X, y - d, Z)) { if (d <= 3 || cell(X, y - d, Z) === 2) at(X, y - d, Z, c.g + cost + d * 0.5, c); break } }
        if (cell(x, y + 2, z) && rests(X, y + 1, Z)) at(X, y + 1, Z, c.g + cost + 0.7, c)
      }
    }
    if (deep) throw new Error(`that place is water, ${deep.down} blocks below ${deep.x},${deep.y},${deep.z}, and no way was found back up; give y too if you mean to go in`)
    return null
  }
  /** follow such a way, steering by hand; false if there is none */
  async #swim(bot, goal, loose) {
    let cut = null
    this.walking = e => { cut = e }
    try {
      let held = null
      for (let again = 0; again < 5; again++) {
        const way = await this.#plan(bot, goal, 12000, loose)
        if (!way) return false
        let under = 0, most = 0
        for (const c of way) { under = this.#wet(bot.entity.position.clone().set(c.x, c.y + 1, c.z)) ? under + 1 : 0; most = Math.max(most, under) }
        if (most > 32) throw new Error(`there is a way, but ${most} blocks of it are under water without air`)
        let lost = false
        for (let i = 1; i < way.length && !lost; i++) {
          const c = way[i], began = Date.now()
          for (;;) {
            if (cut) throw cut
            if (bot !== this.bot || !bot.entity) throw new Error('not in the world')
            const p = bot.entity.position, dx = c.x + 0.5 - p.x, dz = c.z + 0.5 - p.z, h = Math.hypot(dx, dz), dy = c.y - p.y, wet = bot.entity.isInWater
            if (h < (i === way.length - 1 ? 0.3 : 0.45) && dy < 0.35 && dy > (wet ? -0.7 : -0.2)) break
            if (Date.now() - began > 4000 || h > 3.5) { lost = true; break }
            if (h > 0.15) await bot.look(Math.atan2(-dx, -dz), 0, true)
            const up = wet ? dy > -0.05 : dy > 0.55 && h < 1.4
            bot.setControlState('forward', h > 0.15); bot.setControlState('jump', up)
            bot.setControlState('sneak', wet && dy < -0.4); bot.setControlState('sprint', h > 0.6)
            await sleep(40)
          }
        }
        if (lost && held && held.distanceTo(bot.entity.position) < 0.5) return false // twice at the same spot
        held = bot.entity.position.clone()
        if (!lost || goal.isEnd(bot.entity.position.offset(0, 0.3, 0).floored())) return true
      }
      return false
    } finally { bot.clearControlStates(); this.walking = null }
  }
  /** stuck: push on, jumping, a little to one side each time */
  async #shove(bot, x, z, tries) {
    bot.clearControlStates()
    const p = bot.entity.position, side = [0, 0.6, -0.6, 1.2][tries % 4]
    await bot.look(Math.atan2(-(x + 0.5 - p.x), -(z + 0.5 - p.z)) + side, 0, true)
    bot.setControlState('forward', true); bot.setControlState('jump', true)
    await new Promise(r => setTimeout(r, 1200))
    bot.clearControlStates()
  }
  /** look at a place, or with one number at a creature */
  async aim({ x, y, z, id }) {
    const bot = this.bot
    let to
    if (id !== undefined) { const e = bot.entities[id]; if (!e) throw new Error('no such creature in sight'); to = e.position.offset(0, (e.height || 1) * 0.6, 0) }
    else {
      if (![x, y, z].every(Number.isFinite)) throw new Error('aim(x, y, z) or aim(id)')
      const mid = [x, y, z].every(Number.isInteger) ? 0.5 : 0 // whole numbers mean the middle of a block
      to = bot.entity.position.clone(); to.set(x + mid, y + mid, z + mid)
    }
    await bot.lookAt(to, true); await sleep(120)
    return { yaw: Math.round(180 - bot.entity.yaw * 180 / Math.PI) % 360, pitch: Math.round(-bot.entity.pitch * 180 / Math.PI) }
  }
  /** hold keys down for a while */
  async keys({ keys, sec = 0.5 }) {
    const all = ['forward', 'back', 'left', 'right', 'jump', 'sneak', 'sprint']
    if (!Array.isArray(keys) || !keys.length || keys.some(k => !all.includes(k))) throw new Error('keys are ' + all.join(', '))
    const bot = this.bot
    if (bot.isSleeping) { await bot.wake(); return this.at() }
    if (this.air) await this.land()
    for (const k of keys) bot.setControlState(k, true)
    await sleep(Math.min(Math.max(+sec || 0, 0.05), 10) * 1000)
    if (this.bot === bot) for (const k of keys) bot.setControlState(k, false)
    await sleep(100)
    return this.at()
  }
  /** is this the cell the feet are in, on land? */
  under({ x, y, z }) { const b = this.bot, p = b?.ready && this.at(); return !!p && !this.air && !b.vehicle && !b.entity.isInWater && b.game.gameMode !== 'creative' && p.x === x && p.y === y && p.z === z }
  /** jump, and `put` when the feet are high enough */
  async lift(put) {
    const bot = this.bot
    for (let i = 0; i < 20 && this.bot === bot && !bot.entity.onGround; i++) await sleep(50)
    const y = this.at().y, head = bot.blockAt(bot.entity.position.offset(0, 2.1, 0))
    if (head?.boundingBox === 'block') throw new Error('there is no room above your head to jump')
    for (let tries = 0; ; tries++) {
      let up = false
      try {
        await new Promise((ok, no) => {
          let over = 0; const end = e => { clearTimeout(t); bot.removeListener('physicsTick', step); e ? no(e) : ok() }
          const t = setTimeout(() => end(new Error('you could not jump here')), 1500)
          const step = () => { if (bot.entity.position.y >= y + 1.05 && ++over > 1) end() } // the server hears of each tick after it
          bot.on('physicsTick', step); bot.setControlState('jump', true)
        })
        up = true; bot.setControlState('jump', false)
        const r = await put()
        for (let i = 0; i < 20 && this.bot === bot && !bot.entity.onGround; i++) await sleep(50)
        return r
      } catch (e) {
        bot.setControlState('jump', false)
        for (let i = 0; i < 20 && this.bot === bot && !bot.entity.onGround; i++) await sleep(50)
        if (!up || tries > 1 || !/does not fit/.test(e.message) || this.bot !== bot) throw e
      }
    }
  }
  async sneak({ on = true }) { this.bot.setControlState('sneak', !!on); await sleep(100); return { sneaking: !!on } }
  /** the right button with something in hand; what must be held (a bow, a shield, food) is held */
  async click({ item, hold }) {
    const r = await hands(this.name, 'click', { item })
    if (!r.using) return {}
    await sleep(Math.min(Math.max(hold === undefined || hold === null ? 1.8 : +hold || 0, 0.05), 20) * 1000)
    await hands(this.name, 'release')
    return {}
  }
  async glide() {
    const bot = this.bot
    if (bot.entity.onGround) throw new Error('jump off something first')
    await bot.elytraFly(); return {}
  }
  say(lines) { if (!this.bot?.ready) throw new Error('not in the world'); for (const s of lines) this.bot.chat(s) }
}
