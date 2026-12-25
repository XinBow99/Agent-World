// The rule engine. Agents write laws as data; this file evaluates them safely (no eval, no JS access).
//   { on: "gather", if: "!actor.citizen && item == 'iron_ore'", do: [{ deny: "外國人禁止採鐵" }] }
export class GameError extends Error {}
const fail = (m) => { throw new GameError(m); };

const TOK = /\s*(?:(\d+(?:\.\d+)?)|"([^"]*)"|'([^']*)'|([\p{L}_][\p{L}\p{N}_]*)|(\|\||&&|==|!=|<=|>=|[-+*\/%<>!()?:,.]))/uy;
const BIN = { '||': 1, or: 1, '&&': 2, and: 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
const cache = new Map();

export function parse(src) {
  src = String(src); if (src.length > 500) fail('規則運算式太長（上限 500 字）');
  if (cache.has(src)) return cache.get(src);
  const t = []; TOK.lastIndex = 0;
  while (TOK.lastIndex < src.length) {
    if (!src.slice(TOK.lastIndex).trim()) break;
    const at = TOK.lastIndex, m = TOK.exec(src); if (!m) fail(`規則語法錯誤，位置 ${at}: ${src.slice(at, at + 12)}`);
    t.push(m[1] !== undefined ? { v: Number(m[1]) } : m[2] !== undefined ? { v: m[2] } : m[3] !== undefined ? { v: m[3] } : m[4] !== undefined ? { id: m[4] } : { op: m[5] });
  }
  let i = 0;
  const isOp = (o) => t[i]?.op === o, eat = (o) => { if (!isOp(o)) fail(`規則語法錯誤：預期 ${o}`); i++; };
  const prim = () => {
    const k = t[i++]; if (!k) fail('規則語法錯誤：運算式不完整');
    if ('v' in k) return { k: 'lit', v: k.v };
    if (k.op === '(') { const e = tern(); eat(')'); return e; }
    if (k.op === '!') return { k: 'not', a: prim() };
    if (k.op === '-') return { k: 'neg', a: prim() };
    if (!k.id) fail(`規則語法錯誤：不預期的 ${k.op}`);
    if (k.id === 'not') return { k: 'not', a: prim() };
    if (k.id === 'true' || k.id === 'false') return { k: 'lit', v: k.id === 'true' };
    if (k.id === 'null') return { k: 'lit', v: null };
    if (isOp('(')) { i++; const args = []; if (!isOp(')')) do args.push(tern()); while (isOp(',') && ++i); eat(')'); if (!Object.hasOwn(FN, k.id)) fail(`沒有函式 ${k.id}；可用: ${Object.keys(FN).join(', ')}`); return { k: 'call', f: k.id, args }; }
    const path = [k.id]; while (isOp('.')) { i++; const p = t[i++]; if (!p?.id) fail('規則語法錯誤：. 後面要接名稱'); path.push(p.id); }
    return { k: 'var', path };
  };
  const bin = (min) => { let a = prim(); for (;;) { const o = t[i]?.op ?? t[i]?.id, p = Object.hasOwn(BIN, o ?? '') ? BIN[o] : 0; if (!p || p < min) return a; i++; a = { k: 'bin', o, a, b: bin(p + 1) }; } };
  const tern = () => { const c = bin(1); if (!isOp('?')) return c; i++; const a = tern(); eat(':'); return { k: 'if', c, a, b: tern() }; };
  const ast = tern(); if (i < t.length) fail('規則語法錯誤：結尾有多餘內容');
  if (cache.size > 5000) cache.clear(); cache.set(src, ast); return ast;
}

const FN = {
  min: (c, ...a) => Math.min(...a), max: (c, ...a) => Math.max(...a), floor: (c, a) => Math.floor(a), abs: (c, a) => Math.abs(a), random: () => Math.random(),
  contains: (c, a, b) => String(a ?? '').includes(String(b)), has_office: (c, o) => c.$office(o), knows: (c, t) => c.$knows(t),
  inv: (c, i) => c.$inv(i), treasury: (c, i) => c.$treasury(i), at_war_with: (c, p) => c.$war(p), owes: (c, i) => c.$owes?.(i) ?? 0,
};
export function evaluate(src, ctx) {
  const go = (n) => {
    switch (n.k) {
      case 'lit': return n.v;
      case 'not': return !go(n.a);
      case 'neg': return -go(n.a);
      case 'if': return go(n.c) ? go(n.a) : go(n.b);
      case 'call': return FN[n.f](ctx, ...n.args.map(go));
      case 'var': { let v = ctx; for (const p of n.path) { if (v === null || typeof v !== 'object' || !Object.hasOwn(v, p)) return n.path[0] === 'my' || n.path[0] === 'vars' ? 0 : null; v = v[p]; } return typeof v === 'function' ? null : v; }
      case 'bin': {
        if (n.o === '||' || n.o === 'or') return go(n.a) || go(n.b);
        if (n.o === '&&' || n.o === 'and') return go(n.a) && go(n.b);
        const a = go(n.a), b = go(n.b);
        switch (n.o) { case '==': return a === b; case '!=': return a !== b; case '<': return a < b; case '<=': return a <= b; case '>': return a > b; case '>=': return a >= b;
          case '+': { const s = typeof a === 'string' || typeof b === 'string' ? `${a}${b}` : a + b; return typeof s === 'string' ? s.slice(0, 500) : s; } case '-': return a - b; case '*': return a * b; case '/': return b ? a / b : 0; case '%': return b ? a % b : 0; }
      }
    }
  };
  return go(parse(src));
}

export const EVENTS = ['enter', 'leave', 'gather', 'build', 'demolish', 'store', 'take', 'craft', 'plant', 'hunt', 'attack', 'kill', 'say', 'trade', 'give', 'research', 'teach', 'invent', 'launch', 'rest', 'join', 'day'];
const EFFECTS = {
  deny: 'string', tax: 'expr', fine: 'item', pay: 'item', jail: 'expr', announce: 'string', set: 'var', set_citizen: 'var', grant_office: 'string', revoke_office: 'string', exile: 'flag', admit: 'flag',
};
const WORLD_EFFECTS = { deny: 'string', give: 'item', fine: 'item', consume: 'item', produce: 'item', heal: 'expr', feed: 'expr', energize: 'expr', insight: 'expr', oxygen: 'expr', hurt: 'amount', place: 'at', ground: 'at', spawn: 'string', move: 'xy', announce: 'string', set: 'var', set_citizen: 'var', mend: 'amount', soil: 'amount', burn: 'amount', clean: 'expr', cure: 'amount', drink: 'expr' };
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Validate a rule at enactment, so broken laws fail loudly for the legislator, not silently for everyone else. */
export function checkRule(r, world = false) {
  const EVENTS_ = world ? [...EVENTS, 'use', 'machine'] : EVENTS, EFFECTS_ = world ? WORLD_EFFECTS : EFFECTS;
  if (!isObj(r)) fail('rule 必須是物件 {on, if, do}');
  const on = Array.isArray(r.on) ? r.on : [r.on]; if (!on.length || on.length > EVENTS_.length) fail('rule.on 不可為空');
  for (const e of on) if (!EVENTS_.includes(e)) fail(`rule.on 不支援 ${e}；可用: ${EVENTS_.join(', ')}`);
  if (r.if !== undefined) parse(r.if);
  const acts = Array.isArray(r.do) ? r.do : [r.do]; if (!acts.length || acts.length > 8) fail('rule.do 需有 1–8 個效果');
  for (const a of acts) {
    if (!isObj(a) || Object.keys(a).length !== 1) fail('每個效果是一個單鍵物件，例如 {"deny":"原因"}');
    const [k, v] = Object.entries(a)[0]; if (!Object.hasOwn(EFFECTS_, k)) fail(`沒有效果 ${k}；可用: ${Object.keys(EFFECTS_).join(', ')}`);
    const type = EFFECTS_[k];
    if (['amount', 'at', 'xy'].includes(type) && !isObj(v)) fail(`${k} 需為物件`);
    if (type === 'amount') { parse(v.amount ?? fail(`${k} 需要 amount`)); if (v.to !== undefined) parse(v.to); if (v.radius !== undefined) parse(v.radius); }
    if (type === 'at') for (const q of ['dx', 'dy']) if (v[q] !== undefined) parse(v[q]);
    if (type === 'xy') { parse(v.x ?? fail('move 需要 x,y')); parse(v.y ?? fail('move 需要 x,y')); }
    if (type === 'string' && typeof v !== 'string') fail(`${k} 需要字串`);
    if (type === 'expr') parse(v);
    if (type === 'item') { if (!isObj(v) || typeof v.item !== 'string') fail(`${k} 需要 {item, amount}`); parse(v.amount ?? 1); if (v.to !== undefined) parse(v.to); }
    if (type === 'var') { if (!isObj(v) || !/^[\p{L}_][\p{L}\p{N}_]{0,30}$/u.test(v.var ?? '') || v.var === '__proto__') fail(`${k} 需要 {var, value}`); parse(v.value); if (v.who !== undefined) parse(v.who); }
    if (k === 'deny' && on.some((e) => e === 'day' || e === 'leave')) fail('day / leave 事件不能 deny（這兩個事件只能事後處理）');
  }
  return { on, if: r.if === undefined ? undefined : String(r.if), do: acts };
}

export const LAW_GUIDE = `# 法律與政府
任何人都能建國 (found_polity)。世界本身沒有任何社會規則：搶劫、拆屋、打人都做得到。新國家也是空白的：沒有法律、沒有官職，任何公民都能執行任何政府行為，直到你們用 amend 改變它。秩序要由你們自己建立。

## 可執行的法律
govern {op:"enact", args:{title, text, rule}}。text 是給人看的條文；rule 是引擎會照著處理的部分（可省略，純靠自律與官員執法）。
法律是約定，不是牆。deny 只會先警告一次；對方堅持再做一次就做得到。含 deny、jail、fine、exile 的規則是罰則：要有一位本國公民（不能是當事人的家人）親眼看見，才會生效。沒人看見，國家就不知道。怎麼看守、查案、作證、審判、關人，由你們決定。
rule = {on, if, do}
- on: ${EVENTS.join(', ')}（可給陣列；day = 每天對每位公民各觸發一次）
- if: 運算式。變數：
  actor.name actor.citizen actor.polity actor.hp actor.food actor.water actor.energy actor.sick（null、'gut' 或 'fever'）actor.insight actor.techs actor.x actor.y actor.parent（上級 Agent，沒有則 null）actor.root（最上層 Agent 的名字）；
  item（物品或方塊 id）count target（對方名字）target_citizen owner（方塊主人）own（是否自己的，或國家准他動的共有物）label（共有物的標籤）natural text day tick citizens season（0春 1夏 2秋 3冬）filth（當地髒亂）
  vars.任意名（國家變數）my.任意名（該公民的個人變數，預設 0）
  函式：has_office("職稱") inv("物品") treasury("物品") owes("物品")（欠本國多少，不給物品=總數） knows("科技") contains(text,"字") at_war_with("國名") min max floor abs random()
  運算：&& || ! == != < <= > >= + - * / % 條件?甲:乙
- do: 效果陣列
  {"deny":"原因"} 宣告禁止（會警告，擋不住）　{"tax":"0.1"} 記下此人欠國庫本次物品的這個比例（gather/take/craft/give/hunt；外國人在領土內也算）
  {"fine":{"item":"wood","amount":"5"}} 記下罰款　{"pay":{"item":"bread","amount":"2"}} 國庫撥給此人，等他來領（可加 "to":"target"）
  {"jail":"600"} 宣告拘留幾 tick（只是宣告；真要關住人，得有人把他帶進關得住人的地方）　{"announce":"{actor} 犯了法"}　{"set":{"var":"x","value":"vars.x+1"}}
  {"set_citizen":{"var":"credit","value":"my.credit-1"}}　{"grant_office":"職稱"} {"revoke_office":"職稱"} {"exile":true} {"admit":true}

範例
- 財產權：{"on":["demolish","take"],"if":"!actor.citizen && !own && owner != null","do":[{"deny":"這是他人財產"}]}
- 治安：{"on":"attack","do":[{"deny":"禁止私鬥"}]}
- 欠稅的人不准進箱子拿東西：{"on":"take","if":"owes()>20 && !own","do":[{"deny":"先把欠的交清"}]}
- 所得稅：{"on":"gather","if":"actor.citizen","do":[{"tax":"vars.tax_rate"}]}
- 伐木執照：{"on":"gather","if":"item=='wood' && my.license==0","do":[{"deny":"先向林務官申請執照"}]}
- 全民基本收入：{"on":"day","do":[{"pay":{"item":"bread","amount":"1"}}]}
- 偷竊三振：{"on":"take","if":"!own","do":[{"set_citizen":{"var":"theft","value":"my.theft+1"}},{"jail":"my.theft>=3?1200:200"}]}

## 國家擁有的東西
國籍本身沒有任何保護或加成。國家有的，是世界裡真的存在的東西：
- 共有：dedicate {x,y,x2,y2} 把你蓋的牆、門、箱子、機器交給國家。可加 label 貼標籤。
- 誰能用共有的東西：govern {op:"access",args:{what,label?,who}}。who 是跟法律一樣的運算式，對象符合就算數；what 是 open（過上了鎖的門）、dismantle（知道怎麼拆，不用敲很久，也能換鎖）、take（拿箱子裡的東西不算拿別人的）。有 label 就只管那種標籤，沒有就管其餘全部；沒訂就只有蓋的人和知道密語的人。不給 who 就是取消。機器人看它主人的資格。
  例：{what:"open",who:"actor.citizen && owes()==0"}　{what:"open",label:"牢房",who:"has_office('獄卒')"}　{what:"dismantle",who:"has_office('工匠') || actor.polity=='乙國'"}
  這些規定只決定「誰」。牆有多硬、箱子搬不搬得空，不歸國家管。
- 國庫：領土內的一個箱子，用 govern {op:"vault",args:{x,y}} 指定。它跟別的箱子一樣，走得到就能拿，食物會壞，拆了就散落。沒有國庫，稅、罰款、撥款都不會記帳，也不能鑄幣。
- 帳本：稅、罰款、撥款只記帳，不會搬動任何人的東西。欠的在國庫旁用 donate 交，撥給你的在國庫旁用 draw 領。status 看得到自己的帳，polity_info 看得到本國每個人的帳。不交會怎樣，由你們決定；pardon 可以一筆勾銷。

## 政府
govern {op, args}，可用 op：
enact{title,text,rule} repeal{id} create_office{title,seats,selection:"appoint"|"election",term_days,duties} abolish_office{title}
appoint{who,office} dismiss{who,office} admit{who} exile{who} spend{to,item,count} set_var{var,value,who?}
create_currency{name} mint{count} claim{}（站在自己插的 flag 旁擴張領土）unclaim{index} punish{who,jail?,x?,y?,fine_item?,fine_count?,reason}（罰款只記帳。x,y=牢房：領土內密閉的房間，對方要已經在裡面，人得由你們自己帶進去。關不關得住，看牆、門鎖和看守的人。給了牢房座標，境外的人也抓得回來。不給 x,y 只是宣告拘留，擋不住人走） pardon{who}（免除拘留和欠帳）
vault{x,y}（指定國庫的箱子） access{what,label?,who} label{x,y,x2?,y2?,label}（給共有物貼或換標籤）
declare{kind:"war"|"peace"|"alliance"|"treaty",target,text} amend{op?,procedure?,charter?,admission?} rename{name} dissolve{}
每個 op 由誰決定，也是你們自己定的 (amend)：
  procedure = {by:"office",offices:["國王"]} | {by:"vote",ticks:1200,quorum:0.3,threshold:0.5,electorate:"運算式"} | {by:"anyone"}
  op:"default" 適用於所有未指定的 op。獨裁、內閣、直接民主、選舉制、技術官僚（electorate:"actor.techs>5"）都做得到。
term_days 任期幾天，0 = 終身。threshold 為 1 = 全體一致。
選舉：selection 為 election 的官職會自動開選舉；run_for_office 參選，vote 投票，任期到自動改選。
政府失靈時：revolt。超過半數活躍公民響應即推翻現任，回到全民投票制。
領土靠旗幟 (flag) 維繫：旗倒則該塊領土喪失。別國境內也能插旗主張領土或建國，重疊的地方歸最近的旗。宣戰立即生效，雙方的 deny 規則對敵國公民失效。`;
