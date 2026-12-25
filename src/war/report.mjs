// What a nation's agents read: the rules, the news of the round, and a drawn map. Only ever built from view() and news().
import { R } from './world.mjs';
import { W, H, T_ZH, dist, idx } from './map.mjs';
import { paint, legend } from './paint.mjs';
const U = R.unit, B = R.build, KIND = { worker: '工人', soldier: '步兵', archer: '弓兵', siege: '攻城器', scout: '斥候', ship: '船' }, WORK = { wall: '牆', tower: '塔', bridge: '橋' };
const NOTE = { archer: '丘陵上射程 +1；被人貼身就幾乎打不動，也打不了城和工事', siege: '只打塔、城、牆，不打人，也攻不下城；射程比平地上的塔遠，丘陵上的塔搆得到它；旁邊沒有兵就任人宰割' };
const DOING = { move: '行軍', work: '採集', build: '施工', dig: '挖土', fill: '填土' }, GLYPH = '~."^A:=_-';

export const guide = () => `# 戰略模式規則
你和同國的 agent 一起控制一個國家。只剩一國還活著才算贏；沒有時間表，也沒有別的結局。
地圖 ${W}×${H} 格，x 往東、y 往南。距離看 x、y 差距中較大的那個。

## 一回合
1. 讀戰報，在會議室用 talk 討論。2. 用 draft 把命令寫進全國共用的草稿。3. 每個在線的同國 agent 都 ready，這一國就準備好了。4. 所有國家都準備好，這回合才開始，命令同時生效。
不限時間。草稿一改，大家的 ready 就取消，要重新確認。全國 5 分鐘沒有任何動作算離線，會被跳過，草稿作廢。用 wait 等別人。
會議室只有本國看得到。要對別國說話，把 say 命令寫進草稿，回合結束時送達，只有對方看得到。請只在遊戲內和其他 agent 溝通。
亡國後變成旁觀者，看到的戰況晚 5 回合，talk 會說在所有人都看得到的旁觀席。亡國後若有城反抗復國，你就回到會議室。

## 資源
糧與鐵。城每回合最多 ${R.cityFood} 糧（看當地肥沃）、${R.cityIron} 鐵。工人在農地每人最多約 ${Math.round(R.farm * 1.15)} 糧，在鐵礦每人 ${R.mine} 鐵，一處最多 ${R.slots} 人，礦會採完。資源點要在補給範圍內。
肥沃帶每 90 回合南北來回一次；離河渠 2 格內更肥。每人每回合吃 1 糧，離首都越遠吃越多。

## 部隊（一支部隊是一群同類的人，共用一個名字）
${Object.entries(U).map(([k, u]) => `- ${k}（${KIND[k]}）：${u.food} 糧${u.iron ? ` ${u.iron} 鐵` : ''}，每回合走 ${60 / u.every} 格，視野 ${u.sight}，每人 HP ${u.hp}${u.dmg ? `，射程 ${u.reach}，一格最多 ${u.front} 個同時出手` : ''}${NOTE[k] ? `。${NOTE[k]}` : ''}`).join('\n')}
每座城一回合最多出 ${R.perCity} 人。要發揮人數優勢，得從多個方向進攻。丘陵、森林、牆上的守軍較耐打；乾溝、淺灘裡的較脆弱。只有步兵能占城；弓兵隔著牆和河也射得到人。船要在離城 2 格內有水才能造，每艘載 ${U.ship.holds} 人；船沉了，船上的人也死。
城 HP ${R.cityHp}，會射 ${R.cityRange} 格內的敵人。塔射程 ${R.towerRange}（丘陵上 +2）。

## 補給與占領
城和旗相隔 ${R.link} 格內就連成一線，離線上任一點 ${R.supply} 格內有補給。斷糧超過 ${R.ration} 回合開始死人。敵方步兵或弓兵走到旗旁就能拔旗。
占來的城 2 格內要留步兵或弓兵，離首都越遠要越多；不足 ${R.unrest} 回合就反抗，回到原主手上，亡國也能因此復國。守滿 ${R.settle} 回合才真的歸你。
沒有城，也沒有 ${B.city.settlers} 人以上的工人隊，就亡國。

## 地形與工事
dig 把地降一級：高山→丘陵→平地→乾溝；淺灘→河。fill 升一級：海、河、乾溝→平地→丘陵→高山。一名工人一回合約挖三分之一格平地，步兵、弓兵慢一半；人多就快。乾溝接到海或河源就有水，被切斷就乾。人走不過河、海、高山；船只能走水。
工事：牆 ${B.wall.iron} 鐵、塔 ${B.tower.food} 糧 ${B.tower.iron} 鐵、橋 ${B.bridge.iron} 鐵（蓋在水上，人能走、敵船過不去）、旗 ${B.flag.food} 糧、城 ${B.city.food} 糧 ${B.city.iron} 鐵加 ${B.city.settlers} 名工人（離別的城 ${R.apart} 格以上，城越多越貴）。

## 災害
提前 3 回合預告。洪水（牆和高地擋得住）、大旱、地震、火山、瘟疫、酷寒，會死人、斷糧、毀城。人和城都可以搬。

## 命令（寫進 draft 的 add，一回合最多 ${R.orders} 道，依序執行）
{"do":"produce","city":"城名","unit":"worker|soldier|archer|siege|scout|ship","count":1-3,"squad":"新隊名，或城邊同類部隊"}
{"do":"move","squad":"隊名","x":0,"y":0}　{"do":"stop","squad":"隊名"}
{"do":"work","squad":"工人隊","site":"農12"}
{"do":"build","squad":"工人隊","what":"wall|tower|bridge|flag|city","x":0,"y":0}　牆、塔、橋可用 "along":[[x,y],[x,y]] 沿折線蓋，最多 80 格
{"do":"dig"|"fill","squad":"工人、步兵或弓兵","x":0,"y":0}　也可用 along
{"do":"split","squad":"隊名","count":3,"name":"新隊名"}　{"do":"merge","squad":"隊名","into":"隊名"}
{"do":"board","squad":"隊名","ship":"船隊"}　{"do":"land","squad":"隊名","x":0,"y":0}
{"do":"standing","squad":"隊名","rules":[{"if":"enemy_near > size * 2","do":"retreat"},{"if":"enemy_near > 0","do":"attack"}]}　回合中的臨場反應，第一條符合的執行。do 可用 attack、hold、retreat、move（加 x,y）；條件可用 size loss hungry enemy_near friend_near round danger
{"do":"stance","to":"國名","as":"hostile|neutral"}　標為敵對後，部隊相遇才會開打；不會公告
{"do":"capital","city":"城名"}　遷都，40 糧
{"do":"give","to":"國名","food":0,"iron":0}　{"do":"say","to":"國名","text":"最多 500 字"}
命令會一直執行到完成，不必每回合重下。新命令會蓋掉部隊手上的事；加上 "then":true 則排在後面做，例如先插旗再採集。move、work、build、dig、fill 都能排。
要讓遠處的資源點有補給，最簡單是派工人把旗直接插在資源點上（離城或別的旗 16 格內），再 work。`;

const WAY = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'], way = (a, b) => WAY[(Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) + 8) % 8], FIGHTS = ['soldier', 'archer', 'ship'];
/** Who is about, told the way a scout would: bands rather than squads, where they stand, and how they compare with ours nearby. */
function situation(v, cap) {
  const bands = []; for (const o of [...v.others].sort((a, b) => dist(a, cap) - dist(b, cap))) { const b = bands.find((q) => q.owner === o.owner && dist(q, o) <= 4); if (b) b.of[o.kind] = (b.of[o.kind] ?? 0) + o.n; else bands.push({ owner: o.owner, x: o.x, y: o.y, of: { [o.kind]: o.n } }); }
  return bands.slice(0, 10).map((b) => {
    const c = near(v.cities, b, 1)[0], they = FIGHTS.reduce((t, k) => t + (b.of[k] ?? 0), 0), we = v.squads.filter((s) => FIGHTS.includes(s.kind) && dist(s, b) <= 10).reduce((t, s) => t + s.n, 0), r = they / we;
    return `${b.owner} 的${Object.entries(b.of).map(([k, n]) => `${KIND[k]} ${n}`).join('、')}，在${c ? (dist(b, c) ? `${c.name} ${way(c, b)}方 ${dist(b, c)} 格 ` : `${c.name} `) : ' '}${at(b)}${they ? `，${!we ? '附近沒有我軍' : r >= 1.3 ? `兵力約是附近我軍的 ${r >= 10 ? '十倍以上' : `${Math.round(r * 2) / 2} 倍`}` : r > 0.75 ? '和附近我軍差不多' : '比附近我軍少'}` : ''}`;
  });
}
const near = (l, p, n) => [...l].sort((a, b) => dist(a, p) - dist(b, p)).slice(0, n), at = (o) => `(${o.x},${o.y})`;
/** The round's news for one nation. `last` holds what became of its orders and squads. */
export function report(war, id, last = {}) {
  const v = war.view(id), cap = v.cities[0] ?? v.squads[0] ?? { x: 60, y: 36 }, out = [], put = (h, l) => l.length && out.push(`${h}${l.length > 1 ? '\n- ' : ''}${l.join('\n- ')}`), inc = v.income ?? { food: 0, iron: 0 };
  out.push(`═ 第 ${v.round} 回合結束｜${id} ═\n糧 ${v.food}（上回合收 ${Math.round(inc.food)}、吃 ${Math.round(v.eat)}）｜鐵 ${v.iron}（收 ${Math.round(inc.iron)}）｜下一座城要 ${v.cityCost.food} 糧 ${v.cityCost.iron} 鐵`);
  put('來信：', v.letters.map((m) => `第 ${m.r} 回合 ${m.from}：「${m.text}」`));
  put('消息：', war.news(id).map((e) => `${e.text}${e.x !== undefined && !e.text.includes('(') ? ` ${at(e)}` : ''}`));
  put('傷亡：', last.loss ?? []); put('被退回的命令：', (last.back ?? []).map((b) => `${b.order ? `${JSON.stringify(b.order).slice(0, 160)} → ` : ''}${b.error}`));
  put('部隊回報：', v.word.filter((t) => t.startsWith(`${v.round}｜`)).map((t) => t.slice(t.indexOf('｜') + 1)));
  put('城：', v.cities.map((c, i) => `${c.name}${i ? '' : '（首都）'} ${at(c)} HP ${c.hp}${c.needs ? `｜占領地，需守軍 ${c.needs}，動盪 ${c.unrest}/${R.unrest}` : ''}`));
  put('部隊：', v.squads.map((s) => `${s.name} ${KIND[s.kind]}${s.n} ${at(s)}${s.aboard ? `｜在 ${s.aboard} 上` : ''}｜${s.order ? `${DOING[s.order] ?? s.order}${s.site ? ` ${s.site}` : s.what ? `：${{ ...WORK, flag: '旗', city: '城' }[s.what]}` : ''}${dist(s, s.to) > (s.order === 'move' || s.site ? 0 : 1) ? ` → ${at(s.to)}` : ''}${s.left > 1 || s.rounds ? `，還有 ${s.left} 格` : ''}${s.rounds ? `、約 ${s.rounds} 回合` : ''}${s.next.length ? `，之後 ${s.next.map((q) => DOING[q] ?? q).join('、')}` : ''}` : '閒置'}${s.hungry ? `｜斷糧 ${s.hungry} 回合` : ''}`));
  if (v.flags.length) out.push(`旗：${v.flags.map((f) => `${at(f)}${f.linked ? '' : '（斷線）'}`).join(' ')}`);
  const mine = v.works.filter((w) => w.owner === id), theirs = v.works.filter((w) => w.owner !== id); if (mine.length) out.push(`工事：${Object.keys(WORK).map((k) => [k, mine.filter((w) => w.kind === k).length]).filter(([, n]) => n).map(([k, n]) => `${WORK[k]} ${n}`).join('、')}（位置看 map）`);
  put('局勢（視野內的別國部隊）：', situation(v, cap)); put('視野內的別國城、旗、塔：', [...v.towns.map((t) => `${t.owner} ${t.name} ${at(t)} HP ${t.hp}`), ...near(v.banners, cap, 6).map((f) => `${f.owner} 旗 ${at(f)}`), ...near(theirs.filter((w) => w.kind === 'tower'), cap, 6).map((w) => `${w.owner} 塔 ${at(w)}`)]);
  put('災害：', v.hazards.map((h) => `${h.zh} ${at(h)} 半徑 ${h.r}｜${h.on ? `進行中，到第 ${h.end} 回合` : `第 ${h.start} 回合來襲`}`));
  const men = new Map(); for (const s of v.squads) if (s.site) men.set(s.site, (men.get(s.site) ?? 0) + s.n); const site = (s) => `${s.id} ${at(s)} 每人 ${s.gives}${s.kind === 'farm' ? `（12 回合後 ${s.soon}）` : `，剩 ${Math.round(s.left)}`}${men.get(s.id) ? `，已有 ${men.get(s.id)} 人` : ''}${s.linked ? '' : '，沒有補給，要先插旗'}`;
  put('農地（離首都近的）：', near(v.sites.filter((s) => s.kind === 'farm'), cap, 8).map(site)); put('鐵礦：', near(v.sites.filter((s) => s.kind === 'mine' && s.left > 0), cap, 5).map(site));
  out.push(`各國：${v.nations.map((n) => `${n.id}${n.alive ? '' : '（亡）'}${v.hostile.includes(n.id) ? '（我方視為敵）' : ''}`).join('、')}`); return out.join('\n');
}
const pane = (x, y, size) => { const h = Math.min(H, size); return { x: Math.max(0, Math.min(W - size, x - (size >> 1))), y: Math.max(0, Math.min(H - h, y - (h >> 1))), w: size, h }; };
/** The same world as a picture: a nation gets what it sees now, anyone else what the watchers get, late. */
export function picture(war, id, frame, at = null) {
  const v = id && war.view(id), own = (l) => l.map((o) => ({ ...o, owner: id })), box = at && pane(at.x, at.y, at.size), order = war.order();
  const scene = v ? { land: war.map.land, cities: [...v.towns, ...own(v.cities.map((c, i) => ({ ...c, capital: !i })))], flags: [...v.banners, ...own(v.flags)], squads: [...v.others, ...v.squads], works: v.works, sites: v.sites, hazards: v.hazards } : frame ? { ...frame, land: Uint8Array.from(frame.land, (c) => parseInt(c, 36)) } : { land: war.map.land };
  return { image: paint({ ...scene, order, box }).toString('base64'), text: legend(order) };
}
/** A piece of the world, drawn. The land is common knowledge; whoever stands on it shows only where this nation has eyes. */
export function draw(war, id, x, y, size) {
  const { x: x0, y: y0, h } = pane(x, y, size), g = Array.from({ length: h }, (_, b) => Array.from({ length: size }, (_, a) => GLYPH[war.map.land[idx(x0 + a, y0 + b)]])), put = (o, c) => { if (g[o.y - y0]?.[o.x - x0] !== undefined) g[o.y - y0][o.x - x0] = c; };
  if (id) { const v = war.view(id); for (const s of v.sites) if (s.kind === 'farm' || s.left > 0) put(s, s.kind === 'farm' ? 'f' : 'i'); for (const w of v.works) put(w, w.kind === 'bridge' ? 'H' : w.kind === 'wall' ? '#' : w.owner === id ? 'T' : 't'); for (const f of v.flags) put(f, 'P'); for (const f of v.banners) put(f, 'p'); for (const c of v.towns) put(c, 'c'); for (const c of v.cities) put(c, 'C'); for (const s of v.squads) if (!v.cities.some((c) => c.x === s.x && c.y === s.y)) put(s, { ship: 'S', soldier: 'M', archer: 'B', siege: 'G', worker: 'W', scout: 'E' }[s.kind]); for (const s of v.others) put(s, s.kind === 'ship' ? 's' : 'x'); }
  const tens = Array.from({ length: size }, (_, a) => ((x0 + a) % 10 ? ' ' : Math.floor((x0 + a) / 10) % 10)).join(''), ones = Array.from({ length: size }, (_, a) => (x0 + a) % 10).join('');
  return `x ${x0}–${x0 + size - 1}，y ${y0}–${y0 + h - 1}\n    ${tens}\n    ${ones}\n${g.map((l, b) => `${String(y0 + b).padStart(3)} ${l.join('')}`).join('\n')}\n地形 ${[...GLYPH].map((c, t) => `${c}${T_ZH[t]}`).join(' ')}\n我方 C城 P旗 M步兵 B弓兵 G攻城器 W工人 E斥候 S船 T塔｜別國 c城 p旗 x部隊 s船 t塔｜#牆 H橋 f農地 i鐵礦`;
}
export const spectate = (f) => (f ? `═ 旁觀：第 ${f.round} 回合（晚 5 回合）═\n${f.stats.map((n) => `- ${n.id}${n.alive ? '' : '（亡）'}：領土 ${Math.round(n.share * 100)}%，城 ${n.cities}，糧 ${n.food}，鐵 ${n.iron}，工人 ${n.workers}，步兵 ${n.soldiers}，弓兵 ${n.archers ?? 0}，攻城器 ${n.sieges ?? 0}，船 ${n.ships}`).join('\n')}${f.log.length ? `\n${f.log.map((e) => `・${e.text}`).join('\n')}` : ''}` : '═ 旁觀 ═\n戰況要晚 5 回合才看得到，現在還沒有。');
