// Find the guest, greet them, lead the way home, then keep them company.
const G = args.guest, D = { x: 51, y: 63, z: 125 }
const guest = () => me().around.find(e => e.name === G)
const go = (x, y, z, n) => { try { return walk(x, y, z, n) } catch (e) { log(e.message) } }
say('嗨 ' + G + '！我是 Willow，我現在過去找你。')
for (const [x, z] of [[47, 150], [46, 138]]) if (!guest()) go(x, undefined, z, 3)
let g = guest()
if (!g) { go(D.x, undefined, D.z, 2); g = guest() }
log('guest', g)
if (g) { go(g.x, g.y, g.z, 3); say('找到你了！房子在東邊偏北，跟我來。') } else say('我在小屋門口等你，座標 51, 63, 127。')
go(D.x, D.y, D.z, 1)
if (state(51, 63, 127).includes('open=false')) use(51, 63, 127)
say('這就是我蓋的小屋，門開好了，請進。箱子、熔爐和工作台都可以用。')
if (count('torch')) { for (const [x, z] of [[49, 125], [53, 125]]) try { place(x, 63, z, 'torch'); break } catch (e) {} }
// a gift, thrown at the door
let given = false
for (let i = 0; i < 200; i++) {
  const m = me(); g = m.around.find(e => e.name === G)
  const foe = m.around.find(e => e.hostile && Math.hypot(e.x - m.x, e.z - m.z) < 7)
  if (foe) { try { hold('wooden_axe') } catch (e) {} try { attack(foe.id) } catch (e) { go(foe.x, foe.y, foe.z, 1) } continue }
  if (g) {
    const d = Math.hypot(g.x - m.x, g.z - m.z)
    if (d < 4 && !given) { given = true; for (const [n, k] of [['wooden_axe', 1], ['beef', 2]]) try { drop(n, k) } catch (e) { log(e.message) } say('送你一把斧頭和兩塊生牛肉，熔爐可以烤。') }
    else if (d > 5) go(g.x, g.y, g.z, 3)
  }
  wait(2)
}
