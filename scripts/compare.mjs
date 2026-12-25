// Compare the daily figures of two or more worlds: node scripts/compare.mjs a/world.json b/world.json
import fs from 'node:fs';
const NAMES = { active: '活動中的居民', settlements: '聚落', loners: '獨居者', polities: '國家', trades: '交易/天', conflicts: '衝突/天', crimes: '侵占破壞/天', deaths: '死亡/天', culture: '文化活動/天', proposals: '提案審批/天', gini: '貧富差距', focus: '專精程度', trades_known: '不同的主業', techs: '有人會的科技', tamed: '牲畜', nests: '巢穴', robots: '機器人', tunes: '曲子' };
const files = process.argv.slice(2); if (!files.length) { console.error('用法: node scripts/compare.mjs <world.json> [<world.json> …]'); process.exit(1); }
const worlds = files.map((f) => ({ f, s: JSON.parse(fs.readFileSync(f, 'utf8')).nature?.stats ?? [] })), days = Math.min(...worlds.map((w) => w.s.length)); if (!days) { console.error('有世界還沒有任何一天的紀錄'); process.exit(1); }
console.log(`每個世界取最後 ${days} 天的平均\n`); const mean = (s, k) => { const v = s.slice(-days).map((r) => r[k]).filter((x) => x != null); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : '—'; };
console.log(['指標', ...worlds.map((w) => w.f)].join('\t')); for (const [k, zh] of Object.entries(NAMES)) console.log([zh, ...worlds.map((w) => mean(w.s, k))].join('\t'));
