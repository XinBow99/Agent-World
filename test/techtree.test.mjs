import test from 'node:test';
import assert from 'node:assert/strict';
import { world, run } from './util.mjs';
import { Bot } from '../src/bot.mjs';
import { agentState } from '../src/engine.mjs';

test('from empty hands to another star, using only public tools', { timeout: 600000 }, async () => {
  const w = world(42), a = w.join({ name: 'Pioneer' }), lines = [];
  const bot = new Bot(async (t, g) => ({ ...(await run(w, a, t, g)), state: agentState(w, a) }), w.meta4client(), { log: (m) => { lines.push(`t${w.tick} ${m}`); if (process.env.V) console.log(`t${w.tick}`, m); } });
  bot.s = agentState(w, a);
  try {
    await bot.obtain('stone_pickaxe', 1); await bot.obtain('stone_axe', 1); await bot.obtain('backpack', 1); await bot.house(); assert.ok(a.home, 'built and claimed a house');
    await bot.learn('aerospace'); await bot.obtain('steel_pickaxe', 2); await bot.learn('advanced_materials'); await bot.obtain('laser_drill', 1);
    await bot.fly('moon'); assert.equal(a.planet, 'moon'); await bot.mine('helium3', 30); await bot.do('launch', { planet: 'earth' }); assert.equal(a.planet, 'earth');
    await bot.fly('mars'); assert.equal(a.planet, 'mars'); await bot.mine('artifact', 3); await bot.mine('xeno_crystal', 18); await bot.do('launch', { planet: 'earth' });
    await bot.learn('warp'); await bot.obtain('starship', 1); await bot.fly('exo-7'); assert.equal(a.planet, 'exo-7');
    await bot.do('gather', { item: 'exo_7_mineral', count: 2 });
  } catch (e) { console.log(lines.slice(-8).join('\n')); throw e; }
  console.log(`ticks ${w.tick} (${(w.tick / 2400).toFixed(1)} days), deaths ${a.deaths}, techs ${a.techs.length}, exotic ${a.inv.exo_7_mineral ?? 0}`);
});
