// Pressures and pulls that make neighbours need, fear and differ from each other. Nothing here tells agents what to do.
// All state lives in nature.em, on agents or on tiles, so any older save can be loaded: each stage starts a few days
// after the world first meets it and grows in gently. EMERGENCE=off pauses everything, which gives a control group.
// Absent agents are never punished: ageing, rust and cravings count the days someone was active, not the calendar.
import { DAY, EASE, EM_RECIPES } from './data.mjs';
import { hash } from './gen.mjs';
import { GameError } from './law.mjs';
const fail = (m) => { throw new GameError(m); }, clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const bare = (o = {}) => Object.assign(Object.create(null), o), sum = (o) => Object.values(o ?? {}).reduce((s, v) => s + v, 0);

/** [day it starts, days until full strength, how the world announces it] */
export const STAGES = {
  cosmos: [0, 0, '夜空變得清楚了。光點有遠有近，有的每晚都換一點位置，有的從來不動'],
  conserve: [0, 0, null], music: [0, 0, null], insight: [0, 0, null], rush: [0, 0, null], beasts: [0, 0, null], locks: [0, 0, null], noise: [0, 0, null], robots: [0, 0, null], landless: [0, 0, null],
  natives: [0, 0, '有人在野外遇見了別的人。他們一小群一小群地住著，不說我們的話，每個人都不一樣，肯吃陌生人給的東西'],
  stout: [1, 1, '牆和門砌得比從前牢靠。不是自己蓋的，要敲很久才拆得掉，敲打聲會傳得很遠'],
  commons: [1, 0, '國家可以真的擁有東西了：牆、門、箱子能歸大家共有，國庫得是一個看得見的箱子，稅和撥款只記在帳上，要有人親手拿去、親手領回'],
  bodies: [1, 0, '被人打倒不再是當場喪命，而是先昏過去'],
  flight: [1, 0, '東西丟得出去了：硬的會傷人，落在哪裡就留在哪裡。隨手放下的東西也不再憑空消失'],
  wild: [0, 3, '夜裡的嚎叫聲一天比一天近。以前動物多的地方不太有怪物，現在不是了'],
  deplete: [0, 3, '採得太兇的地方，草木長回來得越來越慢，獵物也躲得更遠了'],
  skills: [0, 2, '手藝會因為常做而純熟，也會因為久不做而生疏'],
  local: [1, 0, '新的點子不再一夕傳遍天下：遠方的人想出了什麼，要碰到知道的人才會曉得'],
  post: [1, 0, '再也沒有人自動替你跑腿送信。公事要等見到人、回到國土，或託人帶信才會知道'],
  travel: [1, 3, '野地越來越難走，背得越重走得越慢；常有人走的地方會踩出小徑，鋪了地板的路走得最快'],
  rumour: [1, 0, '人們見了面就會交換聽來的事，只是傳了幾手的消息不一定準'],
  teach: [2, 2, '學問不再是三言兩語就能教會的，要跟著師傅花時間學'],
  luck: [2, 2, '同樣的種子，今年種在這裡和種在那裡，收成可能差很多'],
  air: [2, 4, '冷熱和乾濕越來越分明了：有的地方東西放不住，有的地方長得慢；同樣是礦，有的地方一挖一大把，有的挖不出什麼'],
  fade: [2, 3, '告示的字跡會褪色，書會破損，沒有人重寫或抄寫就會讀不出來'],
  raiders: [3, 3, '出現了新的東西：有的偷糧，有的從牆下鑽進來，有的專挑落單的人，有的朝著火光來'],
  nests: [4, 3, '有人在野外看見怪物築了巢。放著不管，巢會越長越大'],
  rust: [5, 0, '太久沒用的學問會慢慢忘記。沒有人會的學問，就失傳了'],
  climate: [6, 0, '天候變得捉摸不定，沒有一個地方會永遠宜居'],
  telepathy: [8, 0, '離開身邊的 sub agent 聽不到你的話了：出發前用 assign 交代好，回來再聽他說'],
  aging: [10, 0, '人會變老了。身後留下什麼，要看教過誰、寫過什麼'],
};
export const SKILLS = { gather: '採集', craft: '製作', build: '建造', farm: '耕種', hunt: '狩獵', herd: '畜牧', lore: '學問', music: '音樂' };
const ELDER = 0.75;
export const LIFE = 60, RUST = 12, CELL = 24;

/** Things worth wondering about. They describe what is seen, never what to make of it. */
const SIGHTS = {
  ore: '營火邊一塊礦石滲出亮亮的東西，冷了之後變得很硬', clay: '掉進火堆的黏土變得像石頭一樣硬，水也泡不軟', sand: '火燒過的沙地上有一顆透明的珠子', salt: '沾到岩鹽的那塊肉，過了好幾天都沒有臭', rot: '腐敗物旁邊的草長得特別高', hide: '繃緊的獸皮被敲到，發出低沉的聲音，傳得很遠',
  rope: '拉緊的繩子被撥到會響，越短聲音越高', float: '一段空心的原木載著一隻鳥，順著水漂走了', smoke: '熱氣把一片葉子托得很高，久久不落下', crystal: '兩塊水晶摩擦，冒出細小的火花，手指麻了一下', wheel: '圓圓的原木滾下坡，比你跑得還快', herb: '一隻受傷的野獸在苦藥草上打滾，隔天又能跑了', wool: '沾了水的羊毛被踩過之後，黏成厚厚的一片',
};

export const EmergeMixin = {
  // ---- switching on
  /** Called when a world is opened. A brand-new world gets everything at once; one with a history gets it bit by bit. */
  awaken({ off = [], paused = false } = {}) {
    if (this.classic) return; const n = this.nature, fresh = !n.em;
    if (fresh) { if (paused) return; const old = Object.keys(this.agents).length > 0 || this.chronicle.length > 0; n.em = { from: this.tick - (old ? 0 : 40 * DAY), told: old ? [] : Object.keys(STAGES), press: bare(), steps: bare(), paths: bare(), nests: [], tunes: bare(), physics: bare(), v: 1 }; }
    n.em.off = off.filter((k) => Object.hasOwn(STAGES, k)); n.em.paused = paused; this.learnCrafts(); if (fresh) this.layOut();
  },
  learnCrafts() { for (const r of EM_RECIPES) if (!Object.hasOwn(this.recipes, r.id)) this.recipes[r.id] = { ...r }; },
  /** How strongly a stage is felt, 0–1. 0 whenever it is off, so every rule falls back to how the world used to be. */
  em(k) { const e = this.nature.em; if (!e || e.paused || this.classic || e.off?.includes(k)) return 0; const [d, r] = STAGES[k], t = (this.tick - e.from) / DAY - d; return t < 0 ? 0 : r ? Math.min(1, t / r) : 1; },
  announce() {
    const e = this.nature.em; for (const [k, [, , text]] of Object.entries(STAGES)) { if (e.told.includes(k) || (this.tick - e.from) / DAY < STAGES[k][0] || e.off?.includes(k)) continue; e.told.push(k); if (!text) continue; this.event('nature', `🌒 ${text}`, null, true); for (const a of Object.values(this.agents)) this.notify(a, `🌒 ${text}`); if (k === 'commons') for (const a of Object.values(this.agents)) { const p = this.polityOf(a), b = p && this.brief(p, a); if (b) this.notify(a, b); } }
    if (this.em('climate') && this.climateFrom == null) { this.climateFrom = this.tick; this.nextClimate(null, 2); }
  },

  // ---- skills: practice makes better, time makes worse. There is no ceiling on how many: only days are short
  skill(a, k) { if (!a.skill) { a.skill = bare(); for (const q of ['gather', 'craft', 'build']) if (a.xp?.[q]) a.skill[q] = Math.min(70, Math.sqrt(a.xp[q]) * 2.5); } return a.skill[k] ?? 0; },
  practise(a, k, n = 1) { if (a.robot) return; // did: what people spend their days on, counted in every world so that two can be compared
    if (!this.classic) (a.did ??= bare())[k] = (a.did[k] ?? 0) + n; if (!this.em('skills')) return; const v = this.skill(a, k), up = (n * (100 - v)) / 160; a.skill[k] = Math.min(100, v + up); (a.used ??= bare())[k] = a.days ?? 0; if (Math.floor(v / 25) < Math.floor(a.skill[k] / 25)) this.notify(a, `你的${SKILLS[k]}更純熟了（${Math.floor(a.skill[k])}/100）`);
  },
  /** Multiplier on work speed, from skill. */
  knack(a, k) { const s = this.em('skills'); return 1 + (s * this.skill(a, k)) / 100; },
  /** Experts sometimes turn out something better than the pattern. */
  masterwork(a, id) {
    const d = this.items[id], v = this.em('skills') * this.skill(a, 'craft'); if (v < 50 || !(d.tool || d.armor || d.bag) || id.endsWith('-fine') || Math.random() > (v - 40) / 100) return null; const fine = `${id}-fine`;
    this.addItem({ ...d, id: fine, zh: `精良的${d.zh}`, v: d.v + 3, ...(d.uses && { uses: Math.round(d.uses * 1.6) }), ...(d.speed && { speed: +(d.speed * 1.25).toFixed(2) }), ...(d.dmg && { dmg: Math.round(d.dmg * 1.25) }), ...(d.armor && { armor: Math.min(0.9, d.armor * 1.3) }), ...(d.bag && { bag: Math.round(d.bag * 1.4) }) }); return fine;
  },

  // ---- the land gives less where too much is taken
  press(k) { const e = this.nature.em, p = e?.press[k]; return p ? p[0] * 0.5 ** ((this.tick - p[1]) / DAY / 3) : 0; },
  strain(k, n = 1) { const e = this.nature.em; if (e && this.em('deplete')) e.press[k] = [this.press(k) + n, this.tick]; },
  zone(p, l, x, y, what) { return `${p}/${l}/${Math.floor(x / CELL)}/${Math.floor(y / CELL)}/${what}`; },
  /** How much longer growth takes here than on untouched land. */
  tired(p, l, x, y, what) { const s = this.em('deplete'), b = this.blocks[this.blockIdx[what]]; return (s ? 1 + s * Math.min(6, this.press(this.zone(p, l, x, y, what)) / 3) : 1) * (b?.cls === 'rock' ? 1 : this.mix(() => 1, () => Math.min(2.5, this.growthAt(p, l, x, y, 0.8)))); }, // wild plants are used to where they grow
  /** Good years and bad years differ from one valley to the next. */
  luck(p, x, y) { const s = this.em('luck'); return s ? 1 + s * ((hash(`${this.seed}:${p}:${Math.floor(this.tick / DAY / 4)}:${Math.floor(x / 48)}:${Math.floor(y / 48)}`) % 1000) / 1000 * 1.2 - 0.6) : 1; },
  yields(a, c, got) { if (!this.em('luck')) return; const k = this.luck(a.planet, c.x, c.y); for (const id in got) if (this.items[id].food || c.b.id === 'crop') { const v = got[id] * k; got[id] = Math.floor(v) + (Math.random() < v % 1 ? 1 : 0); if (!got[id]) delete got[id]; } },
  luckNews() { if (!this.em('luck') || Math.floor(this.tick / DAY) % 4) return; for (const a of this.awake()) if (a.layer === 0 && a.planet === 'earth') { const k = this.luck('earth', a.x, a.y); if (k > 1.25) this.notify(a, '這一帶今年風調雨順，莊稼和野果都長得特別好'); else if (k < 0.75) this.notify(a, '這一帶今年歉收，莊稼和野果都長得很差。別的地方不一定這樣'); } },
  awake(span = DAY) { return Object.values(this.agents).filter((a) => a.act || this.tick - a.lastActive < span); },

  // ---- getting about: wild ground is slow, a load is slower, paths appear where many walk
  pace(a, c) {
    const s = this.em('travel'); if (!s) return 1; const g = c.g, wild = g.built ? 0.6 : g.path ? 0.9 : g.water ? 1.2 : ['sand', 'swamp', 'snow', 'jungle_floor'].includes(g.id) ? 2.1 : 1.6;
    return (1 + s * (wild - 1)) * (1 + s * 0.5 * Math.min(1, this.load(a) / this.cap(a))) * (this.mountOf(a) ? 0.5 : 1);
  },
  *stride(a, c) { a.pace = Math.min(4, (a.pace ?? 0) + this.pace(a, c)); while (a.pace >= 1) { a.pace--; yield EASE; } this.tread(a, c); },
  tread(a, c) {
    const e = this.nature.em; if (!this.em('travel') || a.planet !== 'earth' || a.layer) return; const k = this.key(a.planet, a.layer, c.i); if (e.paths[k]) { e.paths[k].t = this.tick; return; } if (!c.g.soil || c.bid || this.soil.has(k)) return;
    e.steps[k] = (e.steps[k] ?? 0) + 1; if (e.steps[k] < 12) return; delete e.steps[k]; e.paths[k] = { g: c.g.id, t: this.tick }; this.set(a.planet, a.layer, c.i, { g: 'dirt-path' }); this.discover(a, 'o:path', 3, '走的人多了，地上踩出一條小徑');
  },
  overgrow() { // the calendar only counts while someone is about
    const e = this.nature.em; for (const k in e.steps) if ((e.steps[k] *= 0.7) < 0.5) delete e.steps[k];
    for (const [k, v] of Object.entries(e.paths)) { if (this.tick - v.t < DAY * 10) continue; const [p, l, i] = k.split('/'), P = this.planet(p), c = this.at(p, +l, i % P.w, Math.floor(i / P.w)); if (c.g.path) this.set(p, +l, +i, { g: v.g }); delete e.paths[k]; }
  },

  holdings(a) { if (this.holdAt !== this.tick) { this.holdAt = this.tick; this.holdMap = new Map(); for (const m of this.meta.values()) if (m.owner && m.inv) { const h = this.holdMap.get(m.owner) ?? this.holdMap.set(m.owner, { all: 0, food: 0 }).get(m.owner); for (const k in m.inv) { h.all += m.inv[k]; h.food += (this.items[k]?.food ?? 0) * m.inv[k] / 10; } } } const h = this.holdMap.get(a.name) ?? { all: 0, food: 0 }; return { all: h.all + this.load(a), food: h.food + Object.keys(a.inv).reduce((s, k) => s + (this.items[k].food ?? 0) * a.inv[k] / 10, 0) }; },

  // ---- what there is to notice
  glimpse(a, k, p = 0.2) { if (a.robot || !this.em('insight') || a.seen.includes(`o:${k}`) || Math.random() > p) return; a.seen.push(`o:${k}`); a.insight += 4; this.notify(a, `👀 你注意到：${SIGHTS[k]}（洞見 +4）`); },
  wonder(a, tool, item, at) {
    const has = (...l) => l.some((i) => a.inv[i]), fire = at?.b?.fire || (tool === 'rest' && this.findNear(a, 3, (b, i) => b.fire && this.working(a.planet, a.layer, i, b)));
    if (fire) { if (has('copper_ore', 'iron_ore', 'tin-ore', 'gold_ore')) this.glimpse(a, 'ore'); if (has('clay')) this.glimpse(a, 'clay'); if (has('sand')) this.glimpse(a, 'sand'); this.glimpse(a, 'smoke', 0.05); if (has('rock-salt') && has('raw_meat', 'cooked_meat', 'salted-meat')) this.glimpse(a, 'salt'); }
    if (tool === 'gather' && item === 'wood') { this.glimpse(a, 'wheel', 0.03); if (a.layer === 0 && a.planet === 'earth' && this.waterBy('earth', 0, a.x, a.y, 4)) this.glimpse(a, 'float', 0.1); } if (item === 'crystal') this.glimpse(a, 'crystal'); if (item === 'hide') this.glimpse(a, 'hide'); if (item === 'rope') this.glimpse(a, 'rope'); if (item === 'healing-herb') this.glimpse(a, 'herb', 0.4); if (item === 'sheep-wool') this.glimpse(a, 'wool'); if (tool === 'plant' && has('rot')) this.glimpse(a, 'rot');
  },

  // ---- knowledge has to be paid for, used and handed on
  lessonTicks(a, o, t) { const s = this.em('teach'); return Math.round(30 + s * Math.min(900, (t.cost ?? 10) * 8) * (1 - this.skill(a, 'lore') / 200) * (1 - this.skill(o, 'lore') / 300)); },
  use(a, tech) { if (tech && this.nature.em) (a.know ??= bare())[tech] = a.days ?? 0; },
  /** Learned it, by whatever way: no longer rusty, counted as fresh, and now aware of what it opens up. */
  mastered(a, tech) { if (!this.nature.em) return; this.use(a, tech); if (a.rusty) a.rusty = a.rusty.filter((q) => q !== tech); const x = this.techs[tech]?.ext; if (x) this.learnExt(a, x); },
  rusts(t) { return Object.values(this.recipes).some((r) => r.tech === t) || Object.values(this.actions).some((q) => q.tech === t); }, // what has no use of its own cannot be kept up by using it
  rust(a) {
    if (!this.em('rust')) return; for (const t of [...a.techs]) {
      if (!this.techs[t] || !this.rusts(t)) continue; const last = ((a.know ??= bare())[t] ??= a.days ?? 0), idle = (a.days ?? 0) - last; if (idle === RUST - 2) this.notify(a, `你快要忘記「${this.techs[t].zh}」了，再不用就想不起來`); if (idle < RUST) continue;
      a.techs = a.techs.filter((q) => q !== t); (a.rusty ??= []).push(t); this.notify(a, `你想不起「${this.techs[t].zh}」怎麼做了。用 research 重新琢磨、看書或請人教都能找回來`); if (!Object.values(this.agents).some((o) => o.techs.includes(t))) this.event('tech', `🕯 世上再也沒有人會「${this.techs[t].zh}」了`, a, true);
    }
  },

  // ---- growing old. The line goes on under the same name; what was only in one head does not
  lifespan(a) { return LIFE + (hash(`${a.name}:${a.gen ?? 1}:life`) % 30); },
  elder(a) { return this.em('aging') > 0 && (a.aged ?? 0) >= this.lifespan(a) * ELDER; },
  age(a) {
    if (!this.em('aging')) return; a.aged = (a.aged ?? 0) + 1; const L = this.lifespan(a), left = L - a.aged; if (a.aged === Math.ceil(L * ELDER)) this.notify(a, '你老了，走幾步就喘。你知道的事，有誰學會了嗎？有哪些寫下來了？');
    else if (left === 3) this.notify(a, '你覺得日子不多了。要交代的，用 will 寫下來'); if (left <= 0) this.passAway(a);
  },
  passAway(a) {
    const gen = a.gen ?? 1, heirs = [...this.children(a), ...(a.taught ?? []).map((n) => this.agents[n]).filter(Boolean)], shelf = new Set(); for (const m of this.meta.values()) if (m.owner === a.name) for (const k in m.inv ?? {}) if (this.items[k]?.book?.tech && this.legible(this.items[k].book) > 0.4) shelf.add(this.items[k].book.tech);
    const kept = a.techs.filter((t) => shelf.has(t) || heirs.some((o) => o.techs.includes(t))), lost = a.techs.filter((t) => !kept.includes(t)); if (this.load(a)) this.dropPile(a.planet, a.layer, a.x, a.y, a.inv, a.name); this.event('life', `🕯 ${a.name}（第 ${gen} 代）壽終，活了 ${a.aged} 天${a.will ? `，留下遺言：「${a.will.slice(0, 120)}」` : ''}`, a, true);
    const p = this.polityOf(a); if (p) for (const t in p.offices) this.unseat(p, t, a.name); if (a.act) a.act.abort = '你壽終正寢'; for (const m of this.mobs) if (m.follow === a.name) m.follow = null; const sk = a.skill ?? {}, home = a.home ?? { planet: 'earth', layer: 0, ...this.findSpawn(this.spawnPoint(), a.name + gen) };
    Object.assign(a, { gen: gen + 1, aged: 0, days: 0, know: bare(), used: bare(), techs: kept, rusty: [], insight: Math.floor(a.insight / 4), inv: bare(), wear: bare(), xp: bare(), skill: bare(Object.fromEntries(Object.entries(sk).map(([k, v]) => [k, v * 0.2]))), taught: [], mount: null, jail: null, down: null, hold: null, sick: null, hp: 100, food: 80, water: 90, energy: 100, oxygen: 200, planet: home.planet, layer: home.layer, x: home.x, y: home.y, forebear: a.will ?? null, will: null });
    this.notify(a, `上一代走了。你是 ${a.name} 的第 ${gen + 1} 代，繼承了名字、家和留下的東西。${kept.length ? `長輩教過人或寫成書的學問還在：${kept.map((t) => this.techs[t]?.zh ?? t).join('、')}。` : ''}${lost.length ? `沒有傳下來的：${lost.map((t) => this.techs[t]?.zh ?? t).join('、')}。` : ''}${a.forebear ? `遺言：「${a.forebear}」` : ''}`); this.visit(a);
    for (const t of lost) if (this.techs[t] && !Object.values(this.agents).some((o) => o.techs.includes(t))) this.event('tech', `🕯 「${this.techs[t].zh}」隨 ${a.name} 失傳了`, a, true);
  },

  // ---- matter cannot be voted into being, and the laws of nature do not bend to one household
  /** Throws when a proposal would make something out of nothing. */
  checkMatter(c, find) {
    if (!this.em('conserve')) return; const all = Object.values(this.recipes), food = (i) => find(i)?.food ?? 0;
    for (const r of c.recipes) {
      const inp = sum(r.in); if (!inp) fail(`配方 ${r.id} 沒有材料：不能無中生有`); if (r.n > inp * 6) fail(`配方 ${r.id}：${inp} 份材料最多做出 ${inp * 6} 份東西`); const got = r.n * food(r.out), had = Object.entries(r.in).reduce((s, [i, n]) => s + n * (food(i) * 5 + 4), 0); if (got > had) fail(`配方 ${r.id} 的飽食 ${got} 比材料能給的 ${had} 還多`);
      for (const q of [...all, ...c.recipes]) if (q.in[r.out] && r.in[q.out] && (r.n / q.in[r.out]) * (q.n / r.in[q.out]) > 1) fail(`配方 ${r.id} 和 ${q.id} 來回做會越做越多`); if (r.in[r.out] && r.n > r.in[r.out]) fail(`配方 ${r.id} 會讓 ${r.out} 自己變多`);
    }
    for (const p of c.patches) if (p.kind === 'recipe' && (p.set.in || p.set.n)) this.checkMatter({ recipes: [{ ...this.recipes[p.id], ...p.set }], patches: [], rules: [], actions: [] }, find);
    const lit = (v, what) => { const n = Number(v ?? 1); if (!Number.isFinite(n)) fail(`${what}：給出的數量要寫成固定數字，才看得出有沒有無中生有`); return n; };
    const paid = (list, cost, what) => { // everything handed out has to be covered by what went in
      const inn = sum(cost), meal = Object.entries(cost).reduce((s, [i, n]) => s + n * (food(i) * 5 + 4), 0); let out = 0, fed = 0, more = 0;
      for (const e of list) { const [k, v] = Object.entries(e)[0]; if (k === 'give' || k === 'produce') { const n = lit(v.amount, what); out += n; fed += n * food(v.item); } else if (k === 'feed') fed += lit(v, what); else if (['insight', 'drink', 'energize', 'heal'].includes(k)) more++; }
      if ((out || fed || more) && !inn) fail(`${what}需要付出材料：不能無中生有`); if (out > inn * 6) fail(`${what}：${inn} 份材料最多換 ${inn * 6} 份東西`); if (fed > meal) fail(`${what}給的飽食 ${fed} 比材料能給的 ${meal} 還多`);
    };
    for (const q of c.actions) paid(q.rule.do, q.cost, `動作 ${q.id} `);
    for (const r of c.rules) {
      const ks = r.rule.do.map((e) => Object.keys(e)[0]), what = `法則「${r.title}」`, take = (k) => { const m = {}; for (const e of r.rule.do) if (e[k]) m[e[k].item] = (m[e[k].item] ?? 0) + lit(e[k].amount, what); return m; };
      if (r.rule.on.length === 1 && r.rule.on[0] === 'use') paid(r.rule.do, take('fine'), what);
      else if (r.rule.on.length === 1 && r.rule.on[0] === 'machine') { const cost = take('consume'), out = take('produce'); if (sum(cost) || sum(out) > 1 || Object.keys(out).some((i) => food(i) > 5)) paid(r.rule.do.filter((e) => e.produce), cost, what); if (ks.some((k) => ['give', 'feed', 'insight'].includes(k))) fail(`${what}：機器的產出要用 produce`); }
      else if (ks.some((k) => ['give', 'feed', 'drink', 'insight', 'energize', 'heal'].includes(k))) fail(`${what}憑空給出東西。改成要付出代價的動作 (actions 的 cost)、會消耗物品的使用效果 (on:"use" 加上 fine) 或機器`);
    }
  },
  /** Proposals that bend nature itself need more than one family behind them. */
  bendsNature(c) { return !!c && (c.physics.length > 0 || [...c.rules, ...c.actions].some((r) => r.rule.do.some((e) => e.set && ['monsters', 'disasters'].includes(e.set.var)))); },
  families(names) { return new Set(names.map((n) => this.agents[n]).filter(Boolean).map((o) => this.root(o).name)).size; },
  familiesNeeded() { return clamp(this.families(this.awake(DAY * 2).filter((o) => !o.bot).map((o) => o.name)), 2, 3); },
  /** Nature slowly returns to its old ways. Constants set before this stage existed are left alone. */
  settleNature() { const e = this.nature.em, d = (k) => this.defaultPhys(k); for (const k in e.physics) { const base = d(k), v = e.physics[k] + (base - e.physics[k]) * 0.1; if (Math.abs(v - base) < Math.max(0.02, Math.abs(base) * 0.02)) { this.physics[k] = base; delete e.physics[k]; e.settled = { ...e.settled, [k]: base }; } else this.physics[k] = e.physics[k] = +v.toFixed(4); } },
  restorePhysics() { const e = this.nature.em; if (e) Object.assign(this.physics, e.settled, e.physics); },

  // ---- clocks
  tickEmerge() {
    const e = this.nature.em; if (!e || e.paused || this.classic) return; if (this.tick % 100 === 0) { this.announce(); this.openHeavens(); } this.tickWord(); this.tickNests(); this.tickRush();
    if (this.tick % DAY) return; const seen = this.awake(); for (const a of seen) { a.days = (a.days ?? 0) + 1; this.rust(a); if (this.em('skills')) for (const k in a.skill ?? {}) if ((a.days ?? 0) - (a.used?.[k] ?? 0) > 1) a.skill[k] = Math.max(0, a.skill[k] * 0.96 - 0.2); this.forgetTunes(a); this.age(a); }
    if (!seen.length) { for (const v of Object.values(e.paths)) v.t += DAY; return; } this.overgrow(); this.luckNews(); this.settleNature(); this.fadeBooks(); this.sweepTunes(); for (const k in e.press) if (this.press(k) < 0.2) delete e.press[k];
  },
  inner(a) {
    if (!this.nature.em) return ''; const L = [], s = Object.entries(a.skill ?? {}).filter(([, v]) => v >= 5).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${SKILLS[k]} ${Math.round(v)}`); if (s.length && this.em('skills')) L.push(`手藝: ${s.join('、')}`);
    if (a.rusty?.length) L.push(`忘了怎麼做: ${a.rusty.join(', ')}`); if (this.mountOf(a)) L.push(`騎著${this.species[this.mountOf(a).kind].zh}`);
    if (this.em('aging')) L.push(`第 ${a.gen ?? 1} 代，${a.aged ?? 0} 天大${this.elder(a) ? '，已經老了' : ''}`); if (a.tunes?.length) L.push(`記得的曲子: ${a.tunes.map((t) => `${t.id}${t.name ? `「${t.name}」` : ''}`).join('、')}`); return L.length ? `\n${L.join('\n')}` : '';
  },

  viewEmergence() { const e = this.nature.em; if (!e || this.classic) return null; return { paused: !!e.paused, stages: Object.keys(STAGES).map((k) => ({ id: k, level: +this.em(k).toFixed(2), off: !!e.off?.includes(k), day: STAGES[k][0] })), nests: e.nests.map(({ x, y, size }) => ({ x, y, size })), tunes: Object.entries(e.tunes).sort((p, q) => q[1].plays - p[1].plays).slice(0, 30).map(([id, t]) => ({ id, name: t.name, by: t.by, plays: t.plays, knows: Object.values(this.agents).filter((a) => a.tunes?.some((q) => q.id === id)).length })) }; },

  // ---- measuring, so two runs can be compared. Kept even when the stages are paused
  tally(type) { if (!this.classic) { const n = (this.nature.tally ??= bare()); n[type] = (n[type] ?? 0) + 1; } },
  measure() {
    if (this.classic || this.tick % DAY) return; const live = this.awake(), P = this.planet('earth'), here = live.filter((a) => a.planet === 'earth'), groups = []; for (const a of here) { const g = groups.filter((q) => q.some((o) => this.dist(P, a.x, a.y, o.x, o.y) <= 24)); const m = [a, ...g.flat()]; for (const q of g) groups.splice(groups.indexOf(q), 1); groups.push(m); }
    const own = live.map((a) => this.holdings(a).all).sort((x, y) => x - y), tot = own.reduce((s, v) => s + v, 0), gini = tot && own.length > 1 ? own.reduce((s, v, i) => s + (2 * (i + 1) - own.length - 1) * v, 0) / (own.length * tot) : 0;
    const hhi = live.map((a) => { const v = Object.values(a.did ?? {}), t = v.reduce((s, q) => s + q, 0); return t > 5 ? v.reduce((s, q) => s + (q / t) ** 2, 0) : null; }).filter((v) => v !== null), top = live.map((a) => Object.entries(a.did ?? {}).sort((p, q) => q[1] - p[1])[0]).filter((q) => q?.[1] > 5).map(([k]) => k), t = this.nature.tally ?? {};
    const row = { day: Math.floor(this.tick / DAY), people: Object.keys(this.agents).length, active: live.length, settlements: groups.filter((g) => g.length >= 2).length, loners: groups.filter((g) => g.length === 1).length, polities: Object.keys(this.polities).length, trades: t.trade ?? 0, conflicts: t.conflict ?? 0, crimes: t.crime ?? 0, deaths: t.death ?? 0, culture: t.culture ?? 0, proposals: t.ext ?? 0, gini: +gini.toFixed(3), focus: hhi.length ? +(hhi.reduce((s, v) => s + v, 0) / hhi.length).toFixed(3) : null, trades_known: new Set(top).size, techs: new Set(live.flatMap((a) => a.techs)).size, tamed: this.mobs.filter((m) => m.owner).length, nests: this.nature.em?.nests.length ?? 0, tunes: Object.keys(this.nature.em?.tunes ?? {}).length, robots: this.robots().filter((r) => !r.native).length, natives: this.natives().length };
    (this.nature.stats ??= []).push(row); if (this.nature.stats.length > 500) this.nature.stats.shift(); this.nature.tally = bare(); for (const a of live) for (const k in a.did ?? {}) if ((a.did[k] *= 0.7) < 0.1) delete a.did[k];
  },
};
