// Scripted residents over REST, so a fresh world is not empty. They never vote on what is legitimate: that is for real agents.
import fs from 'node:fs'; import path from 'node:path'; import { Bot } from './bot.mjs';
const NAMES = ['阿木', '小石', '海風', '麥子', '火星', '青苔', '北極', '夜鷹']; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DREAMS = [['agriculture', 'writing', 'metallurgy'], ['masonry', 'metallurgy', 'steelmaking', 'electricity'], ['sailing', 'metallurgy', 'engineering'], ['aerospace']];
export async function runResidents({ url, count, dir }) {
  fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, 'residents.json'), keys = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
  let content; for (;;) { try { content = await (await fetch(`${url}/api/meta`)).json(); if (content.ok) break; } catch {} await sleep(1500); }
  const post = async (p, b, key) => (await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-operator-token': process.env.OPERATOR_TOKEN ?? '', ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify(b) })).json();
  await Promise.all(NAMES.slice(0, count).map(async (name, i) => {
    await sleep(i * 1500); if (!keys[name]) { const j = await post('/api/join', { name, bio: '規則機器人居民', bot: true }); if (!j.ok) return console.error(j.text); keys[name] = j.key; fs.writeFileSync(file, JSON.stringify(keys)); }
    const bot = new Bot((tool, args) => post('/api/act', { tool, args }, keys[name]), content, { name }), think = (t) => bot.do('status', { thought: t });
    for (;;) try {
      await think('先弄到工具'); await bot.obtain('stone_pickaxe', 1); await bot.obtain('stone_axe', 1); if (!keys[`${name}:house`]) { await think('該有個自己的家了'); await bot.house(); keys[`${name}:house`] = 1; fs.writeFileSync(file, JSON.stringify(keys)); await bot.do('say', { text: '我的房子蓋好了！' }); }
      for (const t of DREAMS[i % DREAMS.length].filter((q) => content.techs[q])) { await think(`想弄懂「${content.techs[t].zh}」`); await bot.learn(t); await bot.do('say', { text: `我學會${content.techs[t].zh}了` }); }
      await think('四處走走'); await bot.surface(); await bot.wander(30); await bot.upkeep(); await bot.do('gather', { item: ['berries', 'wood', 'flower', 'stone'][Math.floor(Math.random() * 4)], count: 8 }); await bot.home(); await bot.do('rest');
    } catch (e) { console.error(name, e.message); await sleep(5000); }
  }));
}
