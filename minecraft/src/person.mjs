// The exchange for people: what they type after /stock, and what they hear of it, in their own words.
const n0 = n => Math.round(n).toLocaleString('en-US'), n2 = n => n === undefined || n === null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }), plus = n => (n > 0 ? '+' : '') + n
const short = s => s.replace(/\.TWO?$/, ''), label = q => short(q.symbol) + (q.name && q.name !== q.symbol ? ' ' + q.name : '')
const HELP = ['/stock：看自己的資產和持股', '/stock price 2330 NVDA：查股價　/stock find 長榮：找代號', '/stock buy NVDA 10：買 10 股，後面再加價格就是限價', '/stock sell NVDA 10：賣，手上沒有就是放空', '/stock cancel 5：取消 5 號單', '/stock deposit 10萬：銀行轉進證券戶，才能買股票　/stock withdraw 10萬：證券戶轉回銀行', '/stock give 名字 20萬：從銀行轉帳給 AI 或玩家　/stock repay 10萬：還錢給服主', '/stock ranks：看排名']
/** 200000, 200,000, 20萬, 1.5億 */
export const amount = s => { const m = /^([\d,]*\.?\d+)(萬|億)?$/.exec(String(s ?? '').trim()); return m ? +(+m[1].replaceAll(',', '') * ({ 萬: 1e4, 億: 1e8 }[m[2]] ?? 1)).toFixed(2) : NaN }

const SAID = [ // the exchange speaks English; what is not here is passed on as it is
  [/^order (\d+): you bought (\d+) (\S+) at (\S+) (\w+), for (\S+) with the fee$/, (_, id, n, s, p, c, sum) => `${id} 號單成交：買進 ${n0(n)} 股 ${short(s)}，成交價 ${p} ${c}，含手續費共 ${n0(sum)}`],
  [/^order (\d+): you sold (\d+) (\S+) at (\S+) (\w+), for (\S+) after the fee$/, (_, id, n, s, p, c, sum) => `${id} 號單成交：賣出 ${n0(n)} 股 ${short(s)}，成交價 ${p} ${c}，扣手續費後 ${n0(sum)}`],
  [/^order (\d+) for (\d+) (\S+) at \S+ \w+ failed: ([^]*)$/, (_, id, n, s, why) => `${id} 號單沒有成交（${n0(n)} 股 ${short(s)}）：${chinese(why)}`],
  [/^(\S+) paid a dividend: you gave (\S+) for the (\d+) shares you owe$/, (_, s, sum) => `${short(s)} 除息，你放空所以付出 ${n0(sum)}`],
  [/^(\S+) paid a dividend: (\S+) for your (\d+) shares$/, (_, s, sum) => `${short(s)} 配息，你收到 ${n0(sum)}`],
  [/^(\S+) was split (\d+):(\d+): your (\S+) shares are (\S+) now$/, (_, s, a, b, was, is) => `${short(s)} 股票分割，你的 ${n0(was)} 股變成 ${n0(is)} 股`],
  [/^(\S+) was split \S+ so your orders for it from before are gone: (.*)$/, (_, s, ids) => `${short(s)} 股票分割，之前的單取消了：${ids}`],
  [/^you were wiped out: .* closed\. Your securities account is at ([^;]+); .*$/, (_, left) => `你爆倉了，持股全部平倉，證券戶剩 ${n0(left)}，銀行的錢不受影響`],
  [/^(\S+) was wiped out on the exchange: .* closed, worth (\S+) now$/, (_, who, left) => `${who} 爆倉了，持股全部平倉，證券戶剩 ${n0(left)}`],
  [/^you gave (\S+) (\S+)$/, (_, who, n) => `你轉了 ${n0(n)} 給 ${who}`], [/^(\S+) gave you (\S+)$/, (_, who, n) => `${who} 轉了 ${n0(n)} 給你`],
  [/^the host lent you (\S+), without interest; you owe (\S+)$/, (_, n, all) => `服主借你 ${n0(n)}，不收利息，目前共欠 ${n0(all)}`],
  [/^(\S+) is not traded here;.*$/, (_, s) => s === 'nothing' ? '要哪一檔？例如 /stock buy NVDA 10' : `找不到 ${s}，用 /stock find 名稱 找代號`], [/^(\S+) is not traded here any more.*$/, (_, s) => `${short(s)} 不能再買賣了，只能把手上的平掉`],
  [/^shares is a whole number.*$/, () => '股數要是 1 以上的整數'], [/^limit is a price$/, () => '限價要是數字'], [/^amount is more than 0$/, () => '金額要大於 0'],
  [/^(\d+) different stocks at most$/, (_, n) => `最多同時持有 ${n} 檔`], [/^(\d+) open orders at most.*$/, (_, n) => `最多同時掛 ${n} 張單，先取消一張`], [/^you have no such open order$/, () => '沒有這張單'],
  [/^you have nothing left in your securities account: (\S+)$/, (_, n) => `你的證券戶沒有錢了（${n0(n)}）。銀行有錢就用 /stock deposit 金額 轉進來，沒有可以跟 AI 或服主借`], [/^that is (\S+) at stake with (\S+) of your own; (\S+) times is the most$/, (_, a, b, m) => `買太多了：部位會變成 ${n0(a)}，你的證券戶只有 ${n0(b)}，最多 ${m} 倍`],
  [/^there is nobody called (.*)$/, (_, who) => `沒有叫 ${who || '這個名字'} 的人。真人要先輸入 /stock 開戶才收得到錢`], [/^that is you$/, () => '不能轉給自己'],
  [/^you cannot take that much out: your securities account is worth (\S+), with (\S+) at stake$/, (_, a, b) => `不能轉出這麼多：證券戶值 ${n0(a)}，部位是 ${n0(b)}`], [/^your bank has only ([^;]+);.*$/, (_, n) => `銀行只有 ${n0(n)}。證券戶的錢要先用 /stock withdraw 金額 轉到銀行`], [/^you owe the host nothing$/, () => '你沒有欠服主錢'],
  [/^there are no prices just now.*$/, () => '現在抓不到股價，等一下再試'], [/^too many are asking.*$/, () => '太多人在查價，等一下再試'], [/^find what\?$/, () => '要找什麼？例如 /stock find 長榮'], [/^10 symbols at a time$/, () => '一次最多查 10 檔']]
export function chinese(text) { for (const [re, f] of SAID) { const m = re.exec(text); if (m) return f(...m) } return text }

const order = o => `${o.id} 號：${o.side === 'buy' ? '買進' : '賣出'} ${n0(o.shares)} 股 ${short(o.symbol)}${o.limit ? `，限價 ${n2(o.limit)}` : ''}`
/** what a person typed; gives the lines they see */
export async function typed(exchange, name, words) {
  const [how = '', ...w] = words.trim().split(/\s+/), k = how.toLowerCase(), act = q => exchange.act(name, q), pair = q => `${label(q)}　${n2(q.price)} ${q.currency}（${plus(q.change)}%）${q.open ? '' : '　休市中'}`
  try {
    if (k === 'help' || k === '?') return HELP
    if (k === 'price') { const r = await act({ symbol: w.length ? w : undefined }); return [...r.stocks.slice(0, 15).map(pair), ...(r.unknown?.length ? [`找不到：${r.unknown.join('、')}`] : [])] }
    if (k === 'find') { const { found } = await act({ how: 'find', words: w.join(' ') }); return found.length ? found.slice(0, 10).map(f => `${short(f.symbol)}　${f.name ?? ''}`) : ['沒有找到'] }
    if (k === 'ranks') { const { ranks } = await act({ how: 'ranks' }), i = ranks.findIndex(r => r.name === name), line = (r, i) => `${i + 1}. ${r.name}　${r.profit > 0 ? '+' : ''}${n0(r.profit)}（${plus(r.change)}%）`; return ranks.length ? ['炒股損益排名，薪水和公司的錢不算：', ...ranks.slice(0, 10).map(line), ...(i >= 10 ? [line(ranks[i], i)] : [])] : ['還沒有人開戶'] }
    if (k && !['buy', 'sell', 'cancel', 'deposit', 'withdraw', 'give', 'repay'].includes(k)) return [`沒有「${how}」這個指令`, ...HELP]
    const fresh = exchange.join(name)
    const hello = fresh ? [`開戶了！給你 ${n0(exchange.cash)} 虛擬台幣，放在證券戶，跟真的錢無關。`] : []
    if (k === 'buy' || k === 'sell') {
      const [symbol, shares, limit] = w; if (shares === undefined) return [...hello, `要幾股？例如 /stock ${k} ${symbol ?? 'NVDA'} 10`]
      const r = await act({ how: k, symbol, shares: amount(shares), ...(limit === undefined ? {} : { limit: amount(limit) }) }); return [...hello, `收到 ${order(r.order)}。${r.market === 'open' ? '會用下一個股價成交，大約一兩分鐘。' : '現在休市，開盤後才會成交。'}`]
    }
    if (k === 'cancel') { const r = await act({ how: k, id: w[0] }); return [...hello, `取消了 ${r.cancelled} 號單`] }
    if (k === 'deposit' || k === 'withdraw') { const r = await act({ how: k, amount: amount(w[0]) }); return [...hello, `轉了 ${n0(r.moved)} 到${k === 'deposit' ? '證券戶' : '銀行'}。銀行 ${n0(r.bank)}　證券戶現金 ${n0(r.cash)}`] }
    if (k === 'give') { if (w.length < 2) return [...hello, '例如 /stock give Themis 20萬']; await act({ how: k, to: w[0], amount: amount(w[1]) }); return hello } // that it is done is heard like all else
    if (k === 'repay') { const r = await act({ how: k, amount: amount(w[0]) }); return [...hello, `還了服主 ${n0(r.paid)}，還欠 ${n0(r.owed)}`] }
    const m = await act({ how: 'mine' })
    return [...hello, `炒股損益 ${m.profit > 0 ? '+' : ''}${n0(m.profit)}（${plus(m.change)}%）　總資產 ${n0(m.worth)}　銀行 ${n0(m.bank)}　證券戶 ${n0(m.securities)}（現金 ${n0(m.cash)}）　槓桿 ${m.leverage ?? '—'} 倍${m.owed ? `　欠服主 ${n0(m.owed)}` : ''}`,
      ...m.shares.slice(0, 15).map(h => `${label(h)}　${n0(h.shares)} 股${h.shares < 0 ? '（放空）' : ''}　損益 ${h.gain > 0 ? '+' : ''}${n0(h.gain)}（${plus(h.change)}%）`), ...(m.shares.length > 15 ? [`……共 ${m.shares.length} 檔`] : []), ...m.orders.map(o => `等成交 ${order(o)}`), ...(fresh || !m.shares.length && !m.orders.length ? ['輸入 /stock help 看怎麼買賣'] : [])]
  } catch (e) { return [chinese(e.message)] }
}
