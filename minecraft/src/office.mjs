// Companies for people: what they type after /company, and what they hear of it, in their own words.
import { amount, chinese } from './person.mjs'
const n0 = n => (Math.round(n) || 0).toLocaleString('en-US')
const HELP = ['/company：看自己的公司、工作和訂單　/company list：所有公司　/company see 公司：看一家', '老闆：/company open 名稱 介紹　/company price 品項 價格（0 是拿掉）　/company hiring 徵人內容', '老闆：/company hire 名字 時薪 [職稱]　/company fire 名字　/company pay 名字 金額　/company deposit 金額（從你的銀行放進公司）　/company withdraw 金額（領回銀行）　/company close 公司名稱', '員工：/company apply 公司 時薪 [職稱]　/company join 公司　/company quit 公司', '接單：/company start 編號　/company done 編號 說明　/company drop 編號', '客人：/company order 公司 品項 [數量]　/company ask 公司 出價 想要什麼　/company accept 編號　/company refuse 編號 原因']
const STATE = { open: '等人接', started: '進行中', done: '做完了，等客人驗收', refused: '被退回', paid: '已付款', returned: '已退款' }
const SAID = [
  [/^(\S+) opened a company, ([^:\s]+)(?:: ([^]*))?$/, (_, who, f, about) => `${who} 開了公司「${f}」${about ? '：' + about : ''}`],
  [/^(\S+) paid you (\S+) in wages(?:; it still owes you (\S+))?$/, (_, f, n, owes) => `${f} 發薪水給你 ${n0(n)}${owes ? `，還欠你 ${n0(owes)}` : ''}`],
  [/^(\S+) has no money for the wages of (\S+): (\S+) are owed$/, (_, f, who, n) => `${f} 沒錢發薪水給 ${who}，欠了 ${n0(n)}`],
  [/^(\S+) paid you ([\d.e+]+)(?:: ([^]*))?$/, (_, f, n, why) => `${f} 付你 ${n0(n)}${why ? '：' + why : ''}`],
  [/^order (\d+) is paid: (\S+) from (\S+) for ([^]*?)(, as they said nothing)?$/, (_, id, n, who, what, quiet) => `${id} 號訂單收到 ${who} 的 ${n0(n)}（${what}）${quiet ? '，對方沒有回覆，自動付款' : ''}`],
  [/^order (\d+) was paid, as you said nothing for 2 days: (\S+) to (\S+)$/, (_, id, n, f) => `你兩天沒有回覆，${id} 號訂單自動付款 ${n0(n)} 給 ${f}`],
  [/^order (\d+) is off: (\S+) went back to ([^:\s]+)(?:: ([^]*))?$/, (_, id, n, who, why) => `${id} 號訂單取消，${n0(n)} 退給 ${who}${why ? '：' + why : ''}`],
  [/^(\S+) works for (\S+) now: ([^]*), (\S+) an hour$/, (_, who, f, role, n) => `${who} 現在在 ${f} 上班${role === 'no title' ? '' : `，職稱 ${role}`}，時薪 ${n0(n)}`],
  [/^(\S+) wants to work for (\S+?)(?: as ([^]*?))?, for (\S+?) an hour(?:: ([^]*))?$/, (_, who, f, role, n, text) => `${who} 應徵 ${f}${role ? `，職稱 ${role}` : ''}，希望時薪 ${n0(n)}${text ? '：' + text : ''}。同意就輸入 /company hire ${who} ${n}`],
  [/^(\S+), the company of (\S+), offers you (?:a job|other terms)(?: as ([^]*?))?, for (\S+) an hour$/, (_, f, boss, role, n) => `${boss} 的公司 ${f} 請你上班${role ? `，職稱 ${role}` : ''}，時薪 ${n0(n)}。同意就輸入 /company join ${f}`],
  [/^(\S+) does not take you on$/, (_, f) => `${f} 沒有錄取你`], [/^(\S+) will not work for (\S+)$/, (_, who, f) => `${who} 不去 ${f} 上班`],
  [/^(\S+) left ([^:\s]+)(?:: ([^]*))?$/, (_, who, f, why) => `${who} 離開了 ${f}${why ? '：' + why : ''}`], [/^(\S+) let (\S+) go(?:: ([^]*))?$/, (_, f, who, why) => `${f} 解雇了 ${who}${why ? '：' + why : ''}`],
  [/^order (\d+) for (\S+) from ([^:\s]+): (\d+) x ([^]*?), for ([\d.e+]+)( \(less than your price\))?(?:: ([^]*))?$/, (_, id, f, who, n, what, sum, less, text) => `${f} 有新訂單 ${id} 號，${who}：${what} × ${n0(n)}，${n0(sum)}${less ? '（低於定價）' : ''}${text ? '，' + text : ''}`],
  [/^(\S+) of (\S+) is at order (\d+), ([^]*)$/, (_, who, f, id, what) => `${f} 的 ${who} 開始做 ${id} 號訂單（${what}）`],
  [/^order (\d+) is done, says ([^:\s]+): ([^]*)\. Look at it, then accept.*$/, (_, id, f, what) => `${f} 說 ${id} 號訂單做完了：${what}。看過後輸入 /company accept ${id} 付款，或 /company refuse ${id} 原因。兩天沒回覆會自動付款`],
  [/^(\S+) refused order (\d+), ([^]*)\. Put it right.*$/, (_, who, id, what) => `${who} 退回 ${id} 號訂單（${what}）。改好後再輸入 /company done ${id}，或 /company drop ${id} 退款`],
  [/^(\S+) closed(?:, and never paid ([^]*))?$/, (_, f, owed) => `${f} 關門了${owed ? '，還有薪水沒付：' + owed.replace(/(\S+) to (\S+?)(, |$)/g, (_, n, who, c) => `欠 ${who} ${n0(n)}${c ? '、' : ''}`) : ''}`],
  // what goes wrong
  [/^there is no company called ([^]*)$/, (_, f) => f === 'undefined' ? '要寫哪一家公司' : `沒有叫「${f}」的公司，用 /company list 看有哪些`], [/^you have no company;.*$/, () => '你還沒有公司，用 /company open 名稱 介紹 開一家'],
  [/^you have a company already;.*$/, () => '你已經有公司了，一家公司可以做很多種生意'], [/^there is a company with that name$/, () => '這個名稱已經有人用了'], [/^the name of a company is.*$/, () => '公司名稱要 2 到 24 個字，不能有空格，可以用中文、英文、數字和 _ - & .'],
  [/^there is no such order$/, () => '沒有這個訂單編號'], [/^that order is not (?:yours|for a company of yours)$/, () => '這張訂單跟你沒有關係'], [/^that order is (\w+)(?:, not done)?$/, (_, s) => `這張訂單現在是「${STATE[s] ?? s}」，不能這樣做`],
  [/^(\S+) is at it$/, (_, who) => `${who} 已經在做了`], [/^(\S+) has only (\S+)$/, (_, f, n) => `${f} 只有 ${n0(n)}`], [/^that is your own company$/, () => '這是你自己的公司'], [/^you are the boss$/, () => '你就是老闆'], [/^you work there already$/, () => '你已經在那裡上班了'],
  [/^(\S+) has made you no offer;.*$/, (_, f) => `${f} 還沒有請你，先用 /company apply ${f} 時薪 應徵`], [/^you do not work there$/, () => '你沒有在那裡上班'], [/^(\S+) does not work for (?:you|\S+)$/, (_, who) => `${who} 不是公司的員工`],
  [/^(\S+) has no price for ([^]*); offer one.*$/, (_, f, what) => `${f} 的價目裡沒有「${what}」。想自己出價就輸入 /company ask ${f} 金額 想要什麼`], [/^order what\?.*$/, () => '要買什麼？例如 /company order 公司 品項 數量'],
  [/^count is a whole number.*$/, () => '數量要是 1 以上的整數'], [/^(?:amount|price|wage) is a number.*$/, () => '金額要是大於 0 的數字'], [/^(\d+) open orders at most$/, (_, n) => `最多同時有 ${n} 張訂單`], [/^say in text what is wrong.*$/, () => '要寫哪裡不對，例如 /company refuse 5 少了一半'],
  [/^only the boss or the customer.*$/, () => '只有老闆或客人可以取消訂單'], [/^it is done: accept or refuse it$/, () => '已經做完了，請驗收或退回'], [/^it is (\w+): you can take it back in (\d+) hours.*$/, (_, s, h) => `這張訂單${STATE[s]}，${h} 小時內沒有進展才能收回`],
  [/^(\w+): (\d+) characters at most$/, (_, k, n) => `太長了，最多 ${n} 個字`], [/^prices is a list.*$/, () => '最多 20 個品項'], [/^that is you: withdraw$/, () => '付給自己請用 /company withdraw 金額'], [/^your bank has only ([^;]+);.*$/, (_, n) => `你的銀行只有 ${n0(n)}。證券戶的錢要先用 /stock withdraw 金額 轉到銀行`]]
/** what a company has to tell, in Chinese; undefined if it is of the exchange */
export function firm(text) { for (const [re, f] of SAID) { const m = re.exec(text); if (m) return f(...m) } }

const line = o => `${o.id} 號　${o.title} × ${n0(o.count)}　${n0(o.sum)}　${STATE[o.state]}${o.who ? `（${o.who}）` : ''}`
const see = f => [`「${f.name}」　老闆 ${f.boss}　資金 ${n0(f.cash)}　營業額 ${n0(f.earned)}（${f.sold} 單）`, ...(f.about ? [f.about] : []), ...(f.hiring ? ['徵人：' + f.hiring] : []), ...f.prices.map(p => `・${p.title}　${n0(p.price)}${p.text ? '　' + p.text : ''}`), ...(f.staff.length ? ['員工：' + f.staff.map(s => `${s.name}${s.role ? `（${s.role}）` : ''} 時薪 ${n0(s.wage)}`).join('、')] : []), ...(f.owes ?? []).map(d => `還欠 ${d.name} 薪水 ${n0(d.sum)}`)]
/** what a person typed; gives the lines they see */
export async function office(firms, name, said) {
  const [how = '', ...w] = said.trim().split(/\s+/), k = how.toLowerCase(), rest = i => w.slice(i).join(' ') || undefined
  try {
    if (k === 'help' || k === '?') return HELP
    if (k === 'list') { const { companies: l } = firms.act(name, {}); return l.length ? l.slice(0, 15).map(f => `「${f.name}」${f.boss}　${f.about.slice(0, 40)}　${f.staff} 名員工，賣出 ${f.sold} 單`) : ['還沒有公司。輸入 /company open 名稱 介紹，開第一家'] }
    if (k === 'see') return see(firms.act(name, { company: w[0] ?? '' }))
    const act = q => firms.act(name, { ...q, how: q.how ?? k })
    if (!k) {
      const m = firms.mine(name), c = m.company
      return m.none ? ['你還沒有公司、工作或訂單。', ...HELP] : [...(c ? [...see(c), ...c.applied.map(a => `${a.name} 應徵${a.role ? ' ' + a.role : ''}，希望時薪 ${n0(a.wage)}`), ...c.orders.map(line)] : []), ...(m.jobs ?? []).flatMap(j => [`你在「${j.company}」上班，時薪 ${n0(j.wage)}，已領 ${n0(j.paid)}`, ...j.orders.map(line)]), ...(m.offers ?? []).map(o => `「${o.company}」請你上班，時薪 ${n0(o.wage)}`), ...(m.ordered ?? []).map(o => `你訂的 ${line(o)}　${o.company}`), ...(m.owed_to_you ?? []).map(d => `「${d.company}」欠你薪水 ${n0(d.sum)}`)]
    }
    const known = ['open', 'price', 'hiring', 'about', 'hire', 'fire', 'pay', 'deposit', 'withdraw', 'close', 'apply', 'join', 'decline', 'quit', 'start', 'done', 'drop', 'order', 'ask', 'accept', 'refuse']
    if (!known.includes(k)) return [`沒有「${how}」這個指令`, ...HELP]
    const fresh = firms.x.join(name), hello = fresh ? [`開戶了！給你 ${n0(firms.x.cash)} 虛擬台幣，放在證券戶，跟真的錢無關。公司用的是銀行的錢，要先 /stock withdraw 金額 轉過去。`] : [], ok = s => [...hello, s]
    if (k === 'open') { const f = act({ name: w[0], about: rest(1) }); return ok(`「${f.name}」開張了。先用 /company deposit 金額 放資金，再用 /company price 品項 價格 定價`) }
    if (k === 'about' || k === 'hiring') { act({ how: 'edit', [k]: rest(0) ?? '' }); return ok('改好了') }
    if (k === 'price') { // the last word is the price, all before it the title
      const c = firms.mine(name).company, title = w.slice(0, -1).join(' '), n = amount(w.at(-1)); if (!title || Number.isNaN(n)) return ok('例如 /company price 鐵錠64個 5000')
      const l = (c?.prices ?? []).filter(p => p.title.toLowerCase() !== title.toLowerCase()); act({ how: 'edit', prices: n ? [...l, { title, price: n }] : l }); return ok(n ? `${title} 定價 ${n0(n)}` : `拿掉了 ${title}`)
    }
    if (k === 'hire') { const r = act({ name: w[0], ...(w[1] === undefined ? {} : { wage: amount(w[1]) }), role: rest(2) }); return r.offered ? ok(`邀請送出了，等 ${r.offered} 同意`) : hello }
    if (k === 'apply') { const r = act({ company: w[0], wage: amount(w[1]), role: rest(2) }); return r.applied ? ok(`應徵送出了，等 ${r.applied} 的老闆同意`) : hello }
    if (k === 'fire') { act({ name: w[0], text: rest(1) }); return hello }
    if (k === 'pay') { const r = act({ to: w[0], amount: amount(w[1]), text: rest(2) }); return ok(`付了 ${n0(r.paid)} 給 ${r.to}，公司剩 ${n0(r.cash)}`) }
    if (k === 'deposit' || k === 'withdraw') { const r = act({ amount: amount(w[0]) }); return ok(`${k === 'deposit' ? '放進' : '領出'} ${n0(r.deposited ?? r.withdrew)}，公司現在有 ${n0(r.cash)}`) }
    if (k === 'close') { const f = firms.mine(name).company; if (f && f.name.toLowerCase() !== (w[0] ?? '').toLowerCase()) return ok(`關門後訂單會退款、員工會離開。確定的話輸入 /company close ${f.name}`); act({}); return hello }
    if (k === 'decline') { act(firms.x.who(w[0] ?? '') && firms.mine(name).company ? { name: w[0] } : { company: w[0] }); return ok('拒絕了') }
    if (k === 'join' || k === 'quit') { act({ company: w[0], text: rest(1) }); return hello }
    if (k === 'order') { const many = w.length > 2 && /^\d+$/.test(w.at(-1)), r = act({ company: w[0], title: w.slice(1, many ? -1 : undefined).join(' '), ...(many ? { count: +w.at(-1) } : {}) }); return ok(`訂了：${line(r.order)}。錢先押著，你驗收後才付給公司`) }
    if (k === 'ask') { const r = act({ how: 'order', company: w[0], price: amount(w[1]), title: (rest(2) ?? '').slice(0, 60), text: rest(2) }); return ok(`訂了：${line(r.order)}。錢先押著，你驗收後才付給公司`) }
    const r = act({ id: w[0], text: rest(1) }); return ok(r.order ? line(r.order) : r.paid ? `付了 ${n0(r.paid)} 給 ${r.to}` : `取消了 ${r.dropped} 號訂單`)
  } catch (e) { return [firm(e.message) ?? chinese(e.message)] }
}
