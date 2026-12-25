// Static content: terrain, blocks, items, recipes, technologies, planets.
// Everything here is the "physics" of the world. Social rules are NOT here: agents write those (see law.mjs).

export const GROUNDS = [
  // id, zh, look char, color, flags
  { id: 'void', zh: '虛空', ch: ' ', color: '#05070d', solid: true },
  { id: 'deep_water', zh: '深海', ch: '~', color: '#1d4e79', water: true },
  { id: 'water', zh: '淺水', ch: '~', color: '#2f7fb0', water: true },
  { id: 'sand', zh: '沙地', ch: ',', color: '#dcc88a', gives: 'sand' },
  { id: 'grass', zh: '草地', ch: '.', color: '#6fa84f', gives: 'dirt', soil: true },
  { id: 'dry_grass', zh: '乾草原', ch: '.', color: '#b3a954', gives: 'dirt', soil: true },
  { id: 'forest_floor', zh: '林地', ch: '.', color: '#4f8a45', gives: 'dirt', soil: true },
  { id: 'jungle_floor', zh: '雨林地', ch: '.', color: '#33763f', gives: 'dirt', soil: true },
  { id: 'swamp', zh: '沼澤', ch: ',', color: '#5c6b45', gives: 'clay', soil: true },
  { id: 'tundra', zh: '凍原', ch: '.', color: '#a8b3a0', gives: 'dirt', soil: true },
  { id: 'snow', zh: '雪地', ch: ',', color: '#e8eff4', gives: 'ice' },
  { id: 'rock_floor', zh: '岩地', ch: '.', color: '#77757a' },
  { id: 'deep_floor', zh: '深岩地', ch: '.', color: '#4b4858' },
  { id: 'lava', zh: '熔岩', ch: '!', color: '#e2571e', solid: true },
  { id: 'regolith', zh: '月壤', ch: '.', color: '#a5a5a8', gives: 'regolith' },
  { id: 'mars_soil', zh: '火星土', ch: '.', color: '#b9603a', gives: 'regolith' },
  { id: 'ice_plain', zh: '冰原', ch: ',', color: '#c3dfec', gives: 'ice' },
  { id: 'methane_sea', zh: '甲烷海', ch: '~', color: '#8a5a2b', water: true },
  { id: 'dune', zh: '有機沙丘', ch: ',', color: '#c98f45', gives: 'sand' },
  { id: 'alien_grass', zh: '異星草原', ch: '.', color: '#7a4fa8', soil: true, gives: 'dirt' },
  { id: 'alien_moss', zh: '螢光苔原', ch: '.', color: '#2f9a8c', soil: true, gives: 'dirt' },
  { id: 'ash', zh: '灰燼原', ch: ',', color: '#5b5458', gives: 'regolith' },
  { id: 'terra_soil', zh: '改造土', ch: '.', color: '#57b46a', soil: true, breathable: true, gives: 'dirt' },
  { id: 'wood_floor', zh: '木地板', ch: '_', color: '#b98a56', built: true },
  { id: 'stone_floor', zh: '石地板', ch: '_', color: '#9a9aa2', built: true },
  { id: 'steel_floor', zh: '鋼地板', ch: '_', color: '#7e8ea0', built: true },
  { id: 'fresh_water', zh: '淡水', ch: '≈', color: '#4aa8d8', water: true, gives: 'raw_water' },
  { id: 'dirt-path', zh: '小徑', ch: ':', color: '#a08a5c', path: true }, // worn by feet, see emerge.mjs. Ids with a hyphen can never clash with ones agents make
];

export const BIOMES = [
  ['ocean', '海洋'], ['beach', '海灘'], ['desert', '沙漠'], ['savanna', '莽原'], ['grassland', '草原'], ['forest', '森林'],
  ['jungle', '雨林'], ['swamp', '沼澤'], ['taiga', '針葉林'], ['tundra', '凍原'], ['ice_cap', '極地冰原'], ['mountain', '山脈'],
  ['snow_mountain', '雪山'], ['underground', '地下'], ['deep', '深層地底'], ['highland', '高地'], ['lowland', '低地'], ['alien_sea', '異星之海'],
].map(([id, zh]) => ({ id, zh }));

const B = [];
const b = (id, zh, ch, color, o = {}) => B.push({ id, zh, ch, color, solid: true, hard: 8, tier: 0, cls: 'wood', drops: { [id]: [1, 1] }, ...o });
const nat = (id, zh, ch, color, o) => b(id, zh, ch, color, { natural: true, ...o });
b('air', '空', '.', null, { solid: false });
// ---- natural
nat('oak', '橡樹', 'T', '#2f6b2f', { hard: 16, regrow: 5000, shape: 'tree', drops: { wood: [3, 5], sapling: [1, 1, 0.5], fiber: [1, 1, 0.3] } });
nat('pine', '松樹', 'T', '#24564a', { hard: 16, regrow: 5000, shape: 'pine', drops: { wood: [3, 5], sapling: [1, 1, 0.5] } });
nat('palm', '棕櫚', 'T', '#4f9a45', { hard: 14, regrow: 5000, shape: 'tree', drops: { wood: [2, 4], fiber: [1, 2] } });
nat('jungle_tree', '雨林巨木', 'T', '#1c5a2a', { hard: 22, regrow: 5000, shape: 'tree', drops: { wood: [5, 8], fiber: [1, 2], sapling: [1, 1, 0.4] } });
nat('cactus', '仙人掌', 'k', '#4d8f4a', { hard: 6, regrow: 5000, shape: 'plant', drops: { cactus_flesh: [1, 3] } });
nat('berry_bush', '莓果叢', 'b', '#a8324a', { hard: 3, regrow: 1600, shape: 'bush', solid: false, cls: 'plant', drops: { berries: [2, 4] } });
nat('tall_grass', '高草', '"', '#8bbf5a', { hard: 2, regrow: 1600, shape: 'grass', solid: false, cls: 'plant', drops: { fiber: [1, 3], seeds: [1, 1, 0.4] } });
nat('flower', '野花', 'f', '#e8b8d8', { hard: 1, regrow: 2400, shape: 'flower', solid: false, cls: 'plant', drops: { flower: [1, 1] } });
nat('mushroom', '蘑菇', 'u', '#c08a70', { hard: 2, regrow: 2400, shape: 'flower', solid: false, cls: 'plant', drops: { mushroom: [1, 2] } });
nat('pebbles', '碎石', 'o', '#8f8c88', { hard: 4, regrow: 5000, shape: 'ore', solid: false, cls: 'rock', drops: { stone: [1, 3] } });
nat('rock', '岩石', '#', '#6b6870', { hard: 10, tier: 1, cls: 'rock', shape: 'rock', drops: { stone: [1, 2] } });
nat('deep_rock', '深層岩', '#', '#3d3a4a', { hard: 14, tier: 2, cls: 'rock', shape: 'rock', drops: { stone: [1, 3] } });
const ore = (id, zh, ch, color, tier, drops, hard = 16) => nat(id, zh, ch, color, { hard, tier, cls: 'rock', shape: 'ore', rock: true, drops });
ore('coal_vein', '煤礦', 'c', '#1c1c1e', 1, { coal: [2, 4] }, 12);
ore('copper_vein', '銅礦', 'q', '#d0793a', 2, { copper_ore: [2, 3] });
ore('iron_vein', '鐵礦', 'i', '#c9a48e', 2, { iron_ore: [2, 3] });
ore('gold_vein', '金礦', 'g', '#f0c53a', 3, { gold_ore: [1, 3] });
ore('bauxite_vein', '鋁土礦', 'a', '#b56a50', 3, { bauxite: [2, 4] });
ore('titanium_vein', '鈦礦', 't', '#a9c4d8', 4, { titanium_ore: [1, 3] }, 22);
ore('uranium_vein', '鈾礦', 'U', '#79d24a', 4, { uranium_ore: [1, 2] }, 22);
ore('crystal_cluster', '水晶簇', 'x', '#8ae0f0', 3, { crystal: [1, 3] }, 18);
ore('oil_seep', '油苗', '%', '#17130f', 3, { crude_oil: [3, 6] }, 14);
ore('helium3_pocket', '氦-3 礦囊', 'h', '#f4e27a', 4, { helium3: [1, 3] }, 18);
ore('xeno_vein', '異星晶脈', 'X', '#d44af0', 5, { xeno_crystal: [1, 2] }, 28);
nat('ruins', '遠古遺跡', 'R', '#d8c48a', { hard: 24, tier: 3, cls: 'rock', shape: 'ore', drops: { artifact: [1, 1], stone: [1, 2] } });
nat('ice_block', '冰塊', 'I', '#bfe6f5', { hard: 8, tier: 1, cls: 'rock', shape: 'rock', drops: { ice: [2, 3] } });
nat('alien_tree', '異星樹', 'T', '#b04ad0', { hard: 20, regrow: 5000, shape: 'tree', drops: { wood: [3, 5], fiber: [2, 4] } });
nat('alien_fruit_bush', '異星果叢', 'b', '#4ae0c0', { hard: 3, regrow: 2000, shape: 'bush', solid: false, cls: 'plant', drops: { alien_fruit: [2, 4] } });
// ---- laid over the generated map by the emergence stages (regions.mjs), never by gen.mjs, so old maps stay as they were
ore('salt-lick', '岩鹽礦', 'l', '#f0e2e0', 1, { 'rock-salt': [2, 4] }, 10); ore('tin-vein', '錫礦', 'n', '#b8c4c0', 2, { 'tin-ore': [2, 3] }); ore('obsidian-flow', '黑曜岩', 'v', '#2a2438', 2, { 'volcanic-glass': [1, 3] }, 20);
for (const x of B.slice(-3)) x.regrow = 20000;
nat('bitter-herb', '苦藥草', 'e', '#6fbf9a', { hard: 2, regrow: 4000, shape: 'flower', solid: false, cls: 'plant', drops: { 'healing-herb': [1, 2] } });
nat('bee-hive', '野蜂巢', 'j', '#d8a030', { hard: 4, shape: 'box', drops: { 'wild-honey': [1, 3], 'bee-swarm': [1, 1, 0.6] } });
nat('den-nest', '怪物巢穴', '@', '#6a2a4a', { hard: 40, tier: 1, cls: 'rock', shape: 'statue', drops: { monster_core: [1, 2], hide: [1, 3] } });
// ---- system
b('shaft', '豎井', 'V', '#22201c', { solid: false, hard: 9999, drops: {}, shape: 'shaft' });
b('grave', '墳墓', '+', '#c8c8d0', { solid: false, hard: 4, drops: {}, container: true, shape: 'grave' });
b('loose-pile', '地上的東西', ';', '#b8a888', { solid: false, hard: 1, drops: {}, container: true, shape: 'pile' }); // whatever was dropped or thrown, see flight.mjs
b('sapling', '樹苗', 's', '#7fbf5f', { solid: false, hard: 2, shape: 'plant' });
b('crop', '農作物', 'w', '#b8c24a', { solid: false, hard: 2, cls: 'plant', drops: {}, shape: 'plant' });
// ---- building
const wall = (id, zh, color, hard, tier, o) => b(id, zh, 'W', color, { hard, tier, cls: tier ? 'rock' : 'wood', shape: 'wall', ...o });
wall('wood_wall', '木牆', '#8a5a30', 14, 0);
wall('stone_wall', '石牆', '#8d8d96', 24, 1);
wall('brick_wall', '磚牆', '#a84b38', 30, 1);
wall('glass_wall', '玻璃牆', '#b9e4ee', 6, 0, { cls: 'rock' });
wall('steel_wall', '鋼牆', '#5f7488', 60, 3);
wall('dome_wall', '穹頂牆', '#8fd8e8', 60, 3);
wall('fence', '柵欄', '#a87a48', 8, 0);
b('door', '門', 'D', '#6a3f1c', { door: true, solid: false, hard: 14, shape: 'door' });
b('torch', '火把', '*', '#ffb347', { solid: false, hard: 1, light: 7, shape: 'light' });
b('lantern', '燈籠', '*', '#ffd27a', { solid: false, hard: 2, light: 9, shape: 'light' });
b('lamp', '電燈', '*', '#f4f7c8', { solid: false, hard: 2, light: 12, shape: 'light' });
b('sign', '告示牌', 'S', '#b98a56', { solid: false, hard: 4, shape: 'sign' });
b('flag', '旗幟', 'F', '#e0483a', { solid: false, hard: 12, shape: 'flag' });
b('bed', '床', 'z', '#b0405a', { solid: false, hard: 8, shape: 'bed' });
b('chest', '木箱', 'C', '#9a6a34', { hard: 10, container: true, shape: 'box' });
b('statue', '雕像', 'O', '#c8c4b4', { hard: 30, tier: 1, cls: 'rock', shape: 'statue' });
b('garden', '花圃', 'f', '#e88ab8', { solid: false, hard: 2, shape: 'flower' });
// ---- stations
const st = (id, zh, ch, color, o) => b(id, zh, ch, color, { hard: 14, station: true, shape: 'station', ...o });
st('workbench', '工作台', 'B', '#b07a3c');
st('campfire', '營火', '^', '#ff7a2a', { light: 8, fire: true, warm: true, solid: false });
st('furnace', '熔爐', 'N', '#6a5a55', { light: 5, fire: true, warm: true, cls: 'rock', tier: 1 });
st('research_table', '研究桌', 'L', '#5a6ab0');
st('bookshelf', '書架', 'K', '#7a4a7a', { study: true, station: false });
st('market', '市集攤', 'M', '#e0a030', { trade: true, station: false });
st('factory', '工廠', 'Y', '#7a8a96', { demand: 3, cls: 'rock', tier: 1 });
st('refinery', '煉油塔', 'J', '#a0703a', { demand: 3, cls: 'rock', tier: 1 });
st('computer', '電腦', 'P', '#3ac0a0', { research: true, demand: 2, light: 4 });
st('radio_tower', '無線電塔', 'R', '#c05a4a', { station: false, demand: 3, signal: 9999, cls: 'rock', tier: 1 });
st('deep_antenna', '深空天線', 'U', '#a0c0e0', { station: false, demand: 6, signal: 9999, space: true, cls: 'rock', tier: 1 });
st('launch_pad', '發射台', 'A', '#d0d0d8', { pad: true, cls: 'rock', tier: 1 });
// ---- machines (run on their own)
const mc = (id, zh, ch, color, o) => b(id, zh, ch, color, { hard: 20, tier: 1, cls: 'rock', machine: true, container: true, shape: 'machine', ...o });
mc('windmill', '風車', 'w', '#d8c8a8', { supply: 3, atmosphere: true, container: false });
mc('generator', '燃煤發電機', 'G', '#5a5a5a', { supply: 12, fuel: 'coal', burn: 25 });
mc('solar_panel', '太陽能板', 'G', '#2a4a9a', { supply: 5, solar: true, container: false });
mc('reactor', '核反應爐', 'G', '#5ad08a', { supply: 60, fuel: 'fuel_rod', burn: 400 });
mc('fusion_reactor', '融合反應爐', 'G', '#f0a0ff', { supply: 300, fuel: 'helium3', burn: 300 });
mc('quarry', '採礦機', 'Q', '#c89a3a', { demand: 3, every: 10 });
mc('autofarm', '自動農場', 'H', '#7ab04a', { demand: 3, every: 10 });
mc('robot_hub', '機器人中樞', 'E', '#e05a8a', { demand: 6, every: 4 });
mc('oxygen_generator', '製氧機', '&', '#9adcf0', { air: true, demand: 4, container: false });
mc('terraformer', '地形改造機', '$', '#40e080', { demand: 50, every: 2, container: false });
export const BLOCKS = B;

const I = {};
// props drive agent inventions: h hardness, e energy, n nutrition, v beauty
const it = (id, zh, o = {}) => (I[id] = { id, zh, h: 0, e: 0, n: 0, v: 0, ...o });
for (const x of B) if (!x.natural && !['air', 'shaft', 'grave', 'loose-pile', 'crop'].includes(x.id)) it(x.id, x.zh, { place: x.id });
it('wood', '原木', { h: 1, e: 1 }); it('planks', '木板', { h: 1, e: 1 }); it('stick', '木棍', { h: 1, e: 1 });
it('fiber', '纖維'); it('rope', '繩子', { h: 1 }); it('seeds', '種子', { n: 2 }); it('sapling', '樹苗', { place: 'sapling' });
it('flower', '花', { v: 4 }); it('stone', '石頭', { h: 2 }); it('dirt', '泥土'); it('sand', '沙'); it('clay', '黏土', { h: 1 });
it('ice', '冰', { v: 1 }); it('regolith', '風化土', { h: 1 }); it('coal', '煤', { h: 1, e: 4 });
it('copper_ore', '銅礦石', { h: 2 }); it('iron_ore', '鐵礦石', { h: 2 }); it('gold_ore', '金礦石', { h: 1, v: 3 });
it('bauxite', '鋁土', { h: 2 }); it('titanium_ore', '鈦礦石', { h: 3 }); it('uranium_ore', '鈾礦石', { h: 2, e: 12 });
it('crystal', '水晶', { h: 4, e: 3, v: 6 }); it('crude_oil', '原油', { e: 6 }); it('helium3', '氦-3', { e: 20 });
it('xeno_crystal', '異星晶體', { h: 6, e: 10, v: 8 }); it('artifact', '遠古文物', { h: 3, v: 10 });
const food = (id, zh, n, hp = 0) => it(id, zh, { food: n, n, heal: hp });
it('raw_water', '生水', { drink: 30, risk: 0.08 }); it('rot', '腐敗物');
food('berries', '莓果', 8); food('mushroom', '蘑菇', 7); food('cactus_flesh', '仙人掌肉', 6); food('raw_meat', '生肉', 8);
food('cooked_meat', '烤肉', 32, 4); food('wheat', '小麥', 3); food('bread', '麵包', 36, 4); food('stew', '燉菜', 60, 12);
food('alien_fruit', '異星果', 14); food('medicine', '藥品', 2, 60);
// spoil: share lost per day. risk: chance of illness when eaten. drink: water it gives. Foods without a value lose 15% a day.
for (const [id, o] of Object.entries({ berries: { spoil: 0.35, drink: 5 }, mushroom: { spoil: 0.35, risk: 0.08, drink: 3 }, cactus_flesh: { spoil: 0.25, drink: 15 }, raw_meat: { spoil: 0.6, risk: 0.3 }, cooked_meat: { spoil: 0.25 }, wheat: { spoil: 0.01 }, alien_fruit: { spoil: 0.3, drink: 8 }, medicine: { spoil: 0.01, cure: 0.8 } })) Object.assign(I[id], o);
it('hide', '獸皮', { h: 1 });
it('brick', '磚塊', { h: 3 }); it('glass', '玻璃', { h: 1, v: 3 });
it('copper_ingot', '銅錠', { h: 2, v: 2 }); it('iron_ingot', '鐵錠', { h: 3 }); it('gold_ingot', '金錠', { h: 1, v: 8 });
it('steel_ingot', '鋼錠', { h: 4 }); it('aluminum', '鋁', { h: 3 }); it('titanium', '鈦', { h: 5 }); it('xeno_alloy', '異星合金', { h: 7, e: 4, v: 5 });
it('gear', '齒輪', { h: 3 }); it('machine_frame', '機械骨架', { h: 3 }); it('wire', '電線', { h: 1, e: 1 });
it('plastic', '塑膠', { h: 2 }); it('silicon', '矽', { h: 2 }); it('circuit', '電路板', { e: 3 }); it('rocket_fuel', '火箭燃料', { e: 12, thrust: 1 });
it('fuel_rod', '燃料棒', { e: 25 }); it('rocket_hull', '火箭艙體', { h: 5 }); it('rocket_engine', '火箭引擎', { h: 4, e: 6 });
it('warp_core', '曲速核心', { h: 6, e: 40 }); it('paper', '紙'); it('blank_book', '空白書', { blank: true });
const tool = (id, zh, o) => it(id, zh, o), before = Object.keys(I).length;
it('rock-salt', '岩鹽', { h: 1, v: 1 }); it('tin-ore', '錫礦石', { h: 2 }); it('volcanic-glass', '黑曜石', { h: 5, v: 4 }); it('sheep-wool', '羊毛', { v: 1 }); it('bee-swarm', '蜂群', { place: 'bee-hive' });
food('healing-herb', '藥草', 1); food('wild-honey', '野蜂蜜', 20, 2); food('fresh-milk', '鮮奶', 12); food('river-fish', '鮮魚', 9); food('grilled-fish', '烤魚', 26, 3); food('salted-meat', '鹽漬肉', 28, 2); it('herb-salve', '藥膏', { cure: 0.7, heal: 20, spoil: 0.01 });
for (const [id, o] of Object.entries({ 'healing-herb': { spoil: 0.1, cure: 0.25 }, 'wild-honey': { spoil: 0, v: 3 }, 'fresh-milk': { spoil: 0.6, drink: 25 }, 'river-fish': { spoil: 0.7, risk: 0.15 }, 'grilled-fish': { spoil: 0.3 }, 'salted-meat': { spoil: 0.02 } })) Object.assign(I[id], o);
tool('bronze-pick', '青銅鎬', { tool: 'multi', tier: 3, speed: 5, dmg: 12, uses: 500 }); tool('obsidian-spear', '黑曜石矛', { tool: 'weapon', dmg: 20, uses: 80 }); it('wool-cloak', '羊毛斗篷', { warm: true, armor: 0.05 });
const EM_ITEMS = Object.keys(I).slice(before);
tool('wooden_pickaxe', '木鎬', { tool: 'pick', tier: 1, speed: 2, uses: 60 }); tool('stone_pickaxe', '石鎬', { tool: 'pick', tier: 2, speed: 3, uses: 140 });
tool('iron_pickaxe', '鐵鎬', { tool: 'pick', tier: 3, speed: 4.5, uses: 400 }); tool('steel_pickaxe', '鋼鎬', { tool: 'pick', tier: 4, speed: 6, uses: 1200 });
tool('laser_drill', '雷射鑽', { tool: 'pick', tier: 5, speed: 12, uses: 6000 });
tool('stone_axe', '石斧', { tool: 'axe', tier: 2, speed: 3, uses: 140 }); tool('iron_axe', '鐵斧', { tool: 'axe', tier: 3, speed: 5, uses: 400 });
tool('steel_axe', '鋼斧', { tool: 'axe', tier: 4, speed: 8, uses: 1200 });
tool('stone_spear', '石矛', { tool: 'weapon', dmg: 9, uses: 120 }); tool('iron_sword', '鐵劍', { tool: 'weapon', dmg: 15, uses: 300 });
tool('steel_sword', '鋼劍', { tool: 'weapon', dmg: 22, uses: 900 }); tool('plasma_blade', '電漿刃', { tool: 'weapon', dmg: 45, uses: 3000 });
it('hide_coat', '獸皮大衣', { armor: 0.12, warm: true }); it('iron_armor', '鐵甲', { armor: 0.35 });
it('spacesuit', '太空衣', { armor: 0.3, warm: true, suit: true }); it('oxygen_tank', '氧氣瓶', { oxygen: 900 });
it('backpack', '背包', { bag: 300 }); it('boat', '木船', { boat: true }); it('radio', '無線電', { signal: 120 }); it('monster_core', '魔核', { h: 5, e: 8, v: 6 });
it('rocket', '火箭', { h: 5, ship: 1 }); it('starship', '星艦', { h: 8, ship: 2 });
for (const f of ['wood_floor', 'stone_floor', 'steel_floor']) it(f, GROUNDS.find((g) => g.id === f).zh, { floor: f });
// s: springiness. What bends and comes back can throw things
for (const [id, s] of Object.entries({ wood: 1, planks: 1, stick: 2, rope: 2, fiber: 1, hide: 2, 'sheep-wool': 1, copper_ingot: 1, iron_ingot: 1, wire: 2, gear: 1, aluminum: 2, steel_ingot: 3, plastic: 3, titanium: 3, xeno_alloy: 5 })) I[id].s = s;
export const ITEMS = I;

const R = [];
/** output, count, inputs, station, tech */
const r = (out, n, inp, station = null, tech = null) => R.push({ id: out, out, n, in: inp, station, tech });
r('planks', 4, { wood: 1 }); r('stick', 4, { planks: 2 }); r('rope', 1, { fiber: 3 });
r('workbench', 1, { planks: 6 }); r('campfire', 1, { wood: 3, stone: 2 });
r('wooden_pickaxe', 1, { planks: 3, stick: 2 }, 'workbench'); r('stone_pickaxe', 1, { stone: 3, stick: 2, rope: 1 }, 'workbench');
r('stone_axe', 1, { stone: 3, stick: 2, rope: 1 }, 'workbench'); r('stone_spear', 1, { stone: 1, stick: 3, rope: 1 }, 'workbench');
r('torch', 4, { stick: 1, coal: 1 }); r('chest', 1, { planks: 8 }, 'workbench'); r('door', 1, { planks: 6 }, 'workbench');
r('wood_wall', 4, { planks: 4 }); r('fence', 4, { stick: 6 }); r('wood_floor', 4, { planks: 2 }); r('stone_wall', 4, { stone: 6 }, 'workbench');
r('bed', 1, { planks: 4, fiber: 8 }, 'workbench'); r('sign', 1, { planks: 2, stick: 1 }); r('flag', 1, { stick: 2, fiber: 6 });
r('research_table', 1, { planks: 6, stone: 4, fiber: 4 }, 'workbench');
r('cooked_meat', 1, { raw_meat: 1 }, 'campfire'); r('hide_coat', 1, { hide: 4, rope: 2 }, 'workbench'); r('backpack', 1, { hide: 3, rope: 3 }, 'workbench');
r('garden', 1, { flower: 2, dirt: 1 }); r('market', 1, { planks: 8, rope: 2, fiber: 4 }, 'workbench');
r('bread', 1, { wheat: 3 }, 'campfire', 'agriculture'); r('stew', 2, { raw_meat: 1, mushroom: 1, wheat: 1 }, 'campfire', 'agriculture');
r('furnace', 1, { stone: 12 }, 'workbench', 'masonry'); r('brick', 2, { clay: 2, coal: 1 }, 'furnace', 'masonry'); r('glass', 2, { sand: 2, coal: 1 }, 'furnace', 'masonry');
r('brick_wall', 4, { brick: 4 }, 'workbench', 'masonry'); r('glass_wall', 4, { glass: 3 }, 'workbench', 'masonry'); r('stone_floor', 4, { stone: 2 }, 'workbench', 'masonry');
r('statue', 1, { stone: 20 }, 'workbench', 'masonry'); r('lantern', 1, { glass: 1, stick: 1, coal: 1 }, 'workbench', 'masonry');
r('boat', 1, { planks: 12, rope: 4 }, 'workbench', 'sailing');
r('paper', 2, { fiber: 3 }, 'workbench', 'writing'); r('blank_book', 1, { paper: 3, rope: 1 }, 'workbench', 'writing'); r('bookshelf', 1, { planks: 6, blank_book: 3 }, 'workbench', 'writing');
r('copper_ingot', 1, { copper_ore: 1, coal: 1 }, 'furnace', 'metallurgy'); r('iron_ingot', 1, { iron_ore: 1, coal: 1 }, 'furnace', 'metallurgy'); r('gold_ingot', 1, { gold_ore: 1, coal: 1 }, 'furnace', 'metallurgy');
r('iron_pickaxe', 1, { iron_ingot: 3, stick: 2 }, 'workbench', 'metallurgy'); r('iron_axe', 1, { iron_ingot: 3, stick: 2 }, 'workbench', 'metallurgy');
r('iron_sword', 1, { iron_ingot: 4, stick: 1 }, 'workbench', 'metallurgy'); r('iron_armor', 1, { iron_ingot: 8, hide: 1 }, 'workbench', 'metallurgy');
r('gear', 2, { iron_ingot: 1 }, 'workbench', 'engineering'); r('machine_frame', 1, { iron_ingot: 4, gear: 4 }, 'workbench', 'engineering');
r('windmill', 1, { planks: 10, gear: 4, fiber: 8 }, 'workbench', 'engineering'); r('quarry', 1, { machine_frame: 1, iron_pickaxe: 1, gear: 4 }, 'workbench', 'engineering');
r('autofarm', 1, { machine_frame: 1, seeds: 8, planks: 8 }, 'workbench', 'engineering');
r('steel_ingot', 1, { iron_ingot: 2, coal: 2 }, 'furnace', 'steelmaking'); r('steel_pickaxe', 1, { steel_ingot: 3, stick: 2 }, 'workbench', 'steelmaking');
r('steel_axe', 1, { steel_ingot: 3, stick: 2 }, 'workbench', 'steelmaking'); r('steel_sword', 1, { steel_ingot: 4, stick: 1 }, 'workbench', 'steelmaking');
r('steel_wall', 4, { steel_ingot: 2 }, 'workbench', 'steelmaking'); r('steel_floor', 4, { steel_ingot: 1 }, 'workbench', 'steelmaking');
r('wire', 4, { copper_ingot: 1 }, 'workbench', 'electricity'); r('generator', 1, { machine_frame: 1, wire: 8, copper_ingot: 4 }, 'workbench', 'electricity');
r('lamp', 2, { glass: 1, wire: 2 }, 'workbench', 'electricity'); r('factory', 1, { machine_frame: 2, wire: 8, steel_ingot: 4 }, 'workbench', 'electricity'); r('radio', 1, { wire: 6, copper_ingot: 2, crystal: 1 }, 'workbench', 'electricity');
r('radio_tower', 1, { steel_ingot: 6, wire: 12, crystal: 1 }, 'workbench', 'electricity');
r('refinery', 1, { machine_frame: 1, glass: 4, copper_ingot: 6 }, 'factory', 'chemistry'); r('plastic', 3, { crude_oil: 1, coal: 1 }, 'refinery', 'chemistry');
r('rocket_fuel', 3, { crude_oil: 3 }, 'refinery', 'chemistry'); r('medicine', 2, { mushroom: 2, flower: 1, glass: 1 }, 'refinery', 'chemistry');
r('silicon', 2, { sand: 4, coal: 1 }, 'furnace', 'electronics'); r('circuit', 2, { silicon: 1, wire: 2, plastic: 1, gold_ingot: 1 }, 'factory', 'electronics');
r('computer', 1, { circuit: 6, glass: 2, plastic: 4 }, 'factory', 'electronics'); r('solar_panel', 1, { silicon: 4, circuit: 1, glass: 2 }, 'factory', 'electronics');
r('aluminum', 1, { bauxite: 2, coal: 1 }, 'furnace', 'aerospace'); r('rocket_hull', 1, { aluminum: 8, steel_ingot: 4 }, 'factory', 'aerospace');
r('rocket_engine', 1, { steel_ingot: 6, circuit: 4, copper_ingot: 6 }, 'factory', 'aerospace'); r('spacesuit', 1, { plastic: 8, glass: 2, circuit: 2 }, 'factory', 'aerospace');
r('deep_antenna', 1, { aluminum: 6, circuit: 6, wire: 12 }, 'factory', 'aerospace'); r('oxygen_tank', 2, { aluminum: 1 }, 'factory', 'aerospace'); r('launch_pad', 1, { steel_ingot: 8, stone: 20 }, 'workbench', 'aerospace');
r('rocket', 1, { rocket_hull: 3, rocket_engine: 1, computer: 1 }, 'factory', 'aerospace');
r('oxygen_generator', 1, { aluminum: 6, circuit: 4, glass: 2 }, 'factory', 'life_support'); r('dome_wall', 8, { glass: 4, aluminum: 2 }, 'factory', 'life_support');
r('fuel_rod', 1, { uranium_ore: 3, steel_ingot: 1 }, 'factory', 'nuclear'); r('reactor', 1, { steel_ingot: 20, circuit: 8, machine_frame: 4 }, 'factory', 'nuclear');
r('robot_hub', 1, { machine_frame: 3, circuit: 10, aluminum: 8 }, 'factory', 'robotics');
r('titanium', 1, { titanium_ore: 2, coal: 2 }, 'furnace', 'advanced_materials'); r('laser_drill', 1, { titanium: 4, crystal: 3, circuit: 4 }, 'factory', 'advanced_materials'); r('plasma_blade', 1, { titanium: 3, crystal: 4, circuit: 2 }, 'factory', 'advanced_materials');
r('fusion_reactor', 1, { titanium: 16, circuit: 16, crystal: 8 }, 'factory', 'fusion');
r('xeno_alloy', 1, { xeno_crystal: 1, titanium: 1 }, 'furnace', 'xenology'); r('warp_core', 1, { xeno_alloy: 8, helium3: 12, circuit: 12, crystal: 6 }, 'factory', 'warp');
r('starship', 1, { rocket: 1, warp_core: 1, xeno_alloy: 6 }, 'factory', 'warp'); r('terraformer', 1, { xeno_alloy: 6, circuit: 12, machine_frame: 4 }, 'factory', 'terraforming');
export const RECIPES = Object.fromEntries(R.map((x) => [x.id, x]));
/** Bare-hand crafts that need goods from more than one region. Only worlds with the emergence stages have them. */
export const EM_RECIPES = [['grilled-fish', { 'river-fish': 1 }, 'campfire'], ['salted-meat', { raw_meat: 1, 'rock-salt': 1 }, 'campfire'], ['herb-salve', { 'healing-herb': 3, 'rock-salt': 1 }], ['bronze-pick', { copper_ore: 4, 'tin-ore': 2, coal: 3, stick: 2 }, 'campfire'], ['obsidian-spear', { 'volcanic-glass': 2, 'tin-ore': 1, stick: 3 }, 'workbench'], ['wool-cloak', { 'sheep-wool': 5, rope: 1 }]].map(([out, inp, station = null]) => ({ id: out, out, n: 1, in: inp, station, tech: null, em: true }));

const T = {};
const t = (id, zh, era, cost, pre, mats, desc, station = 'research_table') => (T[id] = { id, zh, era, cost, pre, mats, desc, station });
export const ERAS = ['石器時代', '農業時代', '金屬時代', '工業時代', '電氣時代', '資訊時代', '太空時代', '行星時代', '星際時代'];
t('agriculture', '農業', 1, 10, [], { seeds: 3 }, '可以種植作物 (plant)、做麵包');
t('masonry', '燒陶與石工', 1, 12, [], { stone: 10, clay: 4 }, '熔爐、磚、玻璃');
t('sailing', '航海', 1, 12, [], { planks: 10, rope: 2 }, '木船：可在水面移動、跨海');
t('writing', '文字', 1, 12, [], { fiber: 8 }, '紙、書：把科技寫成書傳給別人');
t('metallurgy', '冶金', 2, 25, ['masonry'], { copper_ore: 3, iron_ore: 3, coal: 4 }, '金屬錠、鐵製工具');
t('engineering', '機械工程', 3, 30, ['metallurgy'], { iron_ingot: 5, rope: 2 }, '齒輪、風車、採礦機、自動農場');
t('steelmaking', '煉鋼', 3, 30, ['metallurgy'], { iron_ingot: 4, coal: 6 }, '鋼製工具與建材');
t('electricity', '電力', 4, 40, ['engineering', 'steelmaking'], { copper_ingot: 6, gear: 2 }, '電線、發電機、工廠');
t('chemistry', '化學', 4, 45, ['electricity'], { crude_oil: 4, glass: 4 }, '煉油、塑膠、燃料、藥品');
t('electronics', '電子學', 5, 55, ['chemistry'], { gold_ingot: 2, plastic: 3, wire: 6 }, '晶片、電腦、太陽能');
t('aerospace', '航太', 6, 70, ['electronics'], { bauxite: 8, circuit: 4, rocket_fuel: 6 }, '火箭、太空衣：前往其他星球', 'computer');
t('nuclear', '核能', 6, 60, ['electronics'], { uranium_ore: 4, circuit: 4 }, '核反應爐', 'computer');
t('robotics', '機器人學', 6, 60, ['electronics'], { circuit: 8, gear: 8 }, '機器人中樞：自動採集', 'computer');
t('advanced_materials', '先進材料', 6, 60, ['electronics'], { titanium_ore: 4, crystal: 3 }, '鈦、雷射鑽', 'computer');
t('life_support', '維生系統', 7, 60, ['aerospace'], { ice: 10, aluminum: 4 }, '製氧機、穹頂：外星基地', 'computer');
t('fusion', '核融合', 7, 80, ['advanced_materials', 'aerospace'], { helium3: 6, crystal: 4 }, '融合反應爐', 'computer');
t('xenology', '異星學', 7, 80, ['aerospace', 'advanced_materials'], { artifact: 3 }, '理解遠古遺跡；異星合金', 'computer');
t('warp', '曲速航行', 8, 120, ['xenology', 'fusion'], { xeno_alloy: 4, helium3: 8 }, '星艦：前往無限多的系外行星', 'computer');
t('terraforming', '地球化改造', 8, 120, ['xenology', 'life_support'], { xeno_alloy: 4, seeds: 20 }, '把外星變成可呼吸的綠洲', 'computer');
export const TECHS = T;

export const PLANETS = {
  earth: { id: 'earth', zh: '地球', w: 512, h: 256, air: true, cold: false, fuel: 0 },
  moon: { id: 'moon', zh: '月球', w: 160, h: 80, air: false, cold: true, fuel: 10, sky: '#0a0a12', ground: ['regolith', 'ash'], wall: 'rock', hills: 0.3,
    ores: { helium3_pocket: 0.02, titanium_vein: 0.014, bauxite_vein: 0.012, ice_block: 0.01, iron_vein: 0.01, ruins: 0.0006 } },
  mars: { id: 'mars', zh: '火星', w: 256, h: 128, air: false, cold: true, fuel: 25, sky: '#2a1008', ground: ['mars_soil', 'dune'], wall: 'rock', hills: 0.34,
    ores: { iron_vein: 0.02, titanium_vein: 0.012, ruins: 0.0035, ice_block: 0.01, crystal_cluster: 0.008, uranium_vein: 0.006, xeno_vein: 0.003 } },
  europa: { id: 'europa', zh: '木衛二', w: 192, h: 96, air: false, cold: true, fuel: 40, sky: '#06101c', ground: ['ice_plain', 'snow'], wall: 'ice_block', hills: 0.3,
    ores: { xeno_vein: 0.012, crystal_cluster: 0.02, ruins: 0.003, helium3_pocket: 0.006 }, mobs: ['ice_lurker'] },
  titan: { id: 'titan', zh: '土衛六', w: 192, h: 96, air: false, cold: true, fuel: 50, sky: '#2a1a06', ground: ['dune', 'ash'], wall: 'rock', hills: 0.28, sea: 'methane_sea',
    ores: { oil_seep: 0.03, xeno_vein: 0.01, gold_vein: 0.012, ruins: 0.002, titanium_vein: 0.01 }, mobs: ['dune_worm'] },
};
/** What an action yields for a tick spent walking or waiting. Any other tick is work, which is what burns a machine's fuel and wears it. */
export const EASE = 'ease';
export const EXO_FUEL = 60;

/** The rest of the home sun's family, as it really is. Codes say nothing about them: residents find and name them.
 *  r: distance from the sun, host: what it circles, key: whose angle it shares, lum: how bright from here, size and g: against Earth's. gas: nothing to stand on. */
const sol = (o) => ({ w: 160, h: 80, air: false, cold: true, sky: '#0a0a12', ground: ['regolith', 'ash'], wall: 'rock', hills: 0.3, ...o }), icy = (o) => sol({ ground: ['ice_plain', 'snow'], wall: 'ice_block', temp: -90, ...o });
export const SOL = Object.fromEntries([
  sol({ id: 'sol-k7', r: 0.39, lum: 0.05, size: 0.5, g: 0.38, fuel: 30, cold: false, temp: 0, swing: 110, ores: { iron_vein: 0.03, titanium_vein: 0.01, gold_vein: 0.006, crystal_cluster: 0.004 } }), // Mercury
  sol({ id: 'sol-d2', r: 0.72, lum: 6, size: 1, g: 0.9, fuel: 22, w: 256, h: 128, cold: false, temp: 150, sky: '#4a3408', ground: ['ash', 'dune'], ores: { bauxite_vein: 0.02, uranium_vein: 0.01, 'obsidian-flow': 0.012, crystal_cluster: 0.006 } }), // Venus
  sol({ id: 'sol-h9', r: 1.52, host: 'mars', lum: 1e-5, size: 0.02, g: 0.02, fuel: 22, w: 96, h: 48, temp: -40, ores: { iron_vein: 0.02, bauxite_vein: 0.02 } }), sol({ id: 'sol-w3', r: 1.52, host: 'mars', lum: 6e-6, size: 0.015, g: 0.02, fuel: 22, w: 80, h: 48, temp: -40, ores: { titanium_vein: 0.02, iron_vein: 0.01 } }), // Phobos, Deimos
  sol({ id: 'sol-r5', r: 2.77, lum: 0.001, size: 0.12, g: 0.03, fuel: 28, w: 96, h: 48, temp: -70, ores: { ice_block: 0.03, iron_vein: 0.02, gold_vein: 0.015, titanium_vein: 0.015 } }), // Ceres
  sol({ id: 'sol-b1', r: 5.2, key: 'europa', lum: 3, size: 4, g: 2.5, fuel: 45, gas: true, ores: {} }), // Jupiter
  sol({ id: 'sol-n8', r: 5.2, host: 'sol-b1', lum: 0.004, size: 0.4, g: 0.18, fuel: 42, sky: '#1c1404', ground: ['ash', 'dune'], sea: 'lava', temp: -20, ores: { 'obsidian-flow': 0.02, uranium_vein: 0.012, gold_vein: 0.012, iron_vein: 0.01 } }), // Io
  icy({ id: 'sol-t6', r: 5.2, host: 'sol-b1', lum: 0.006, size: 0.45, g: 0.15, fuel: 40, w: 224, h: 112, ores: { iron_vein: 0.015, crystal_cluster: 0.012, helium3_pocket: 0.008 } }), icy({ id: 'sol-f4', r: 5.2, host: 'sol-b1', lum: 0.003, size: 0.42, g: 0.13, fuel: 38, w: 208, h: 104, ground: ['regolith', 'ice_plain'], ores: { ruins: 0.002, titanium_vein: 0.012, ice_block: 0.02 } }), // Ganymede, Callisto
  sol({ id: 'sol-x2', r: 9.5, key: 'titan', lum: 0.8, size: 3.5, g: 1.1, fuel: 50, gas: true, ring: true, ores: {} }), // Saturn
  ...[['sol-c8', 0.0004, 0.05, 0.01, 96], ['sol-m1', 0.0008, 0.07, 0.01, 96, { sea: 'water', temp: -40, ores: { crystal_cluster: 0.02, xeno_vein: 0.008, ice_block: 0.02 } }], ['sol-j5', 0.001, 0.09, 0.015, 112], ['sol-v7', 0.0009, 0.1, 0.02, 112], ['sol-e3', 0.0015, 0.13, 0.03, 128], ['sol-p9', 0.0009, 0.13, 0.02, 128, { ground: ['ash', 'snow'] }]].map(([id, lum, size, g, w, o]) => icy({ id, r: 9.5, host: 'sol-x2', lum, size, g, fuel: 50, w, h: Math.max(48, w / 2), temp: -110, ores: { ice_block: 0.03, helium3_pocket: 0.008, crystal_cluster: 0.008 }, ...o })), // Mimas, Enceladus, Tethys, Dione, Rhea, Iapetus
  sol({ id: 'sol-g6', r: 19.2, lum: 0.008, size: 2, g: 0.9, fuel: 58, gas: true, ores: {} }), // Uranus
  ...[['sol-a4', 1e-5, 0.04, 80], ['sol-y1', 4e-5, 0.09, 112], ['sol-s8', 3e-5, 0.09, 112], ['sol-q5', 5e-5, 0.12, 128], ['sol-l2', 5e-5, 0.12, 128]].map(([id, lum, size, w]) => icy({ id, r: 19.2, host: 'sol-g6', lum, size, g: 0.03, fuel: 58, w, h: Math.max(48, w / 2), temp: -130, ores: { ice_block: 0.03, helium3_pocket: 0.014, titanium_vein: 0.008 } })), // Miranda, Ariel, Umbriel, Titania, Oberon
  sol({ id: 'sol-z3', r: 30, lum: 0.0008, size: 2, g: 1.1, fuel: 62, gas: true, ores: {} }), icy({ id: 'sol-u7', r: 30, host: 'sol-z3', lum: 6e-5, size: 0.21, g: 0.08, fuel: 60, w: 144, h: 72, temp: -140, ores: { xeno_vein: 0.014, helium3_pocket: 0.014, ice_block: 0.02 } }), // Neptune, Triton
  icy({ id: 'sol-o9', r: 39.5, lum: 6e-6, size: 0.19, g: 0.06, fuel: 60, w: 128, h: 64, temp: -145, ores: { xeno_vein: 0.012, crystal_cluster: 0.012, ice_block: 0.02 } }), icy({ id: 'sol-k1', r: 39.5, host: 'sol-o9', lum: 1.5e-6, size: 0.1, g: 0.03, fuel: 60, w: 96, h: 48, temp: -145, ores: { ice_block: 0.03, ruins: 0.004 } }), // Pluto, Charon
  icy({ id: 'sol-w6', r: 43, lum: 3e-6, size: 0.12, g: 0.04, fuel: 62, w: 112, h: 56, temp: -148, ores: { crystal_cluster: 0.025, ice_block: 0.02 } }), icy({ id: 'sol-h2', r: 45.5, lum: 3e-6, size: 0.11, g: 0.05, fuel: 63, w: 96, h: 48, temp: -148, ores: { oil_seep: 0.02, ice_block: 0.02 } }), icy({ id: 'sol-t1', r: 67.8, lum: 1e-6, size: 0.18, g: 0.08, fuel: 66, w: 128, h: 64, temp: -150, ores: { xeno_vein: 0.022, uranium_vein: 0.012, ruins: 0.004 } }), // Haumea, Makemake, Eris
  icy({ id: 'sol-c5', comet: [9, 0.93, 40], r: 9, lum: 0.3, size: 0.3, g: 0.01, fuel: 35, w: 80, h: 48, temp: -60, ores: { ice_block: 0.04, xeno_vein: 0.02 } }), // a comet, back every 40 days
].map((d) => [d.id, { zh: d.id, ...d }]));
/** The same facts for the five that were always here. */
export const SOL_OLD = { earth: { r: 1, lum: 1, size: 1, g: 1 }, moon: { r: 1, host: 'earth', lum: 9, size: 0.3, g: 0.17 }, mars: { r: 1.52, lum: 1, size: 0.6, g: 0.38 }, europa: { r: 5.2, host: 'sol-b1', key: 'europa', lum: 0.004, size: 0.35, g: 0.13 }, titan: { r: 9.5, host: 'sol-x2', key: 'titan', lum: 0.002, size: 0.45, g: 0.14 } };
export const LAYERS = ['地表', '地下', '深層'];

export const MOBS = {
  deer: { zh: '鹿', hp: 16, color: '#a5713e', drops: { raw_meat: [2, 3], hide: [1, 2] }, biomes: ['forest', 'grassland', 'taiga'], tame: { eats: ['fiber', 'berries', 'wheat'], ease: 0.35, milk: true } },
  sheep: { zh: '羊', hp: 12, color: '#f0ece0', drops: { raw_meat: [1, 2], hide: [1, 1], fiber: [2, 4] }, biomes: ['grassland', 'savanna', 'tundra', 'highland'], tame: { eats: ['fiber', 'seeds', 'wheat', 'berries'], ease: 1, milk: true, wool: true } },
  boar: { zh: '野豬', hp: 20, color: '#5c4033', dmg: 3, drops: { raw_meat: [2, 4], hide: [1, 2] }, biomes: ['jungle', 'swamp', 'forest', 'savanna'], tame: { eats: ['berries', 'mushroom', 'wheat', 'rot'], ease: 0.6 } },
  lizard: { zh: '沙蜥', hp: 10, color: '#c0a050', drops: { raw_meat: [1, 2], hide: [1, 1] }, biomes: ['desert', 'beach'] },
  // hostile extras: night (only then), from (days since the agent arrived), breaks (hardest wall it can tear down), w (weight), layer
  ghoul: { zh: '夜行屍', hp: 28, color: '#5f8f5a', dmg: 6, hostile: true, night: true, from: 0.7, breaks: 14, w: 2, drops: { fiber: [1, 2], monster_core: [1, 1, 0.15] } },
  shade: { zh: '幽影', hp: 18, color: '#3d3160', dmg: 9, hostile: true, night: true, from: 2, drops: { monster_core: [1, 1, 0.4] } },
  behemoth: { zh: '遠古巨獸', hp: 260, color: '#8a2a2a', dmg: 18, hostile: true, night: true, from: 5, breaks: 30, w: 0.12, drops: { monster_core: [4, 7], hide: [5, 8], raw_meat: [6, 10] } },
  bear: { zh: '棕熊', hp: 45, color: '#6a4426', dmg: 8, hostile: true, from: 0.7, drops: { raw_meat: [3, 5], hide: [2, 4] }, biomes: ['forest', 'taiga'] },
  bog_horror: { zh: '沼澤怪', hp: 40, color: '#4a6a3a', dmg: 9, hostile: true, from: 1, drops: { clay: [3, 6], monster_core: [1, 1, 0.3] }, biomes: ['swamp', 'jungle'] },
  golem: { zh: '岩石巨像', hp: 80, color: '#8a8890', dmg: 12, hostile: true, from: 2, breaks: 24, hurls: 'stone', drops: { stone: [6, 12], iron_ore: [1, 3], monster_core: [1, 2] }, biomes: ['mountain', 'snow_mountain'] },
  deep_horror: { zh: '深淵獸', hp: 70, color: '#6a2a5a', dmg: 13, hostile: true, layer: [2], drops: { crystal: [1, 2, 0.5], monster_core: [1, 2] } },
  wolf: { zh: '狼', hp: 24, color: '#70747c', dmg: 6, hostile: true, night: true, w: 3, drops: { hide: [1, 2], raw_meat: [1, 1] }, tame: { eats: ['raw_meat', 'cooked_meat', 'river-fish'], ease: 0.4, guard: true } },
  cave_spider: { zh: '洞穴蜘蛛', hp: 22, color: '#3a2a3a', dmg: 6, hostile: true, layer: [1, 2], drops: { fiber: [2, 4] } },
  ice_lurker: { zh: '冰潛者', hp: 60, color: '#9ad0f0', dmg: 12, hostile: true, drops: { crystal: [1, 2], raw_meat: [1, 2] } },
  dune_worm: { zh: '沙丘蟲', hp: 90, color: '#c07030', dmg: 15, hostile: true, drops: { raw_meat: [3, 6], hide: [2, 4] } },
  xenobeast: { zh: '異星獸', hp: 70, color: '#c050e0', dmg: 14, hostile: true, drops: { raw_meat: [2, 4], xeno_crystal: [1, 1, 0.4] } },
  // em: only appears once that emergence stage has begun. ai: how it behaves, see cunning() in wilds.mjs
  'wild-horse': { zh: '野馬', hp: 30, color: '#8a5a34', drops: { raw_meat: [3, 5], hide: [2, 3] }, biomes: ['grassland', 'savanna', 'tundra'], em: 'beasts', band: true, tame: { eats: ['wheat', 'berries', 'fiber'], ease: 0.5, mount: true } },
  'pilfer-rat': { zh: '偷糧鼠', hp: 12, color: '#7a6a5a', dmg: 2, hostile: true, night: true, em: 'raiders', ai: 'thief', w: 2, drops: { hide: [1, 1, 0.5] } },
  'mole-beast': { zh: '掘地獸', hp: 40, color: '#5a4030', dmg: 8, hostile: true, night: true, from: 3, em: 'raiders', ai: 'dig', drops: { hide: [1, 2], monster_core: [1, 1, 0.4] } },
  'lamp-eater': { zh: '趨光獸', hp: 30, color: '#c8b060', dmg: 7, hostile: true, night: true, from: 2, em: 'raiders', ai: 'light', drops: { monster_core: [1, 1, 0.3] } },
  'lone-hunter': { zh: '尾隨者', hp: 34, color: '#4a4a3a', dmg: 8, hostile: true, night: true, from: 1.5, em: 'raiders', ai: 'stalk', w: 0.6, biomes: ['forest', 'jungle', 'taiga', 'savanna', 'swamp', 'grassland'], drops: { hide: [1, 3] } },
  native: { zh: '原住民', hp: 60, color: '#d9a07a', dmg: 5, drops: {}, biomes: ['grassland', 'forest', 'savanna', 'jungle', 'highland', 'lowland', 'beach', 'taiga'], folk: true, feels: [-60, 60] }, // see natives.mjs
  grazer: { zh: '異星食草獸', hp: 30, color: '#50d0b0', drops: { raw_meat: [3, 4], hide: [2, 3] } },
};

export const DAY = 2400; // ticks
export const NIGHT_FROM = 0.65;

/** Starting values of nature, [name, value, lowest, highest]. Agents may change any of them (content.physics); the range only keeps the engine running. */
export const PHYSICS = {
  voice: ['說話傳多遠（格）', 15, 1, 512], sight: ['親身見聞的範圍（格）', 30, 1, 512], night_from: ['一天過了多少比例入夜（1=沒有夜晚）', NIGHT_FROM, 0, 1], bag: ['徒手能背多少', 300, 10, 100000],
  hunger: ['飢餓速度倍率', 1, 0, 20], fatigue: ['疲勞速度倍率', 1, 0, 20], monsters: ['怪物倍率', 1, 0, 5], disasters: ['天災倍率', 1, 0, 5],
  thirst: ['口渴速度倍率', 1, 0, 20], spoil: ['食物腐敗倍率', 1, 0, 20], sickness: ['疾病倍率', 1, 0, 5], soil_wear: ['收成耗損地力的倍率', 1, 0, 10], regrow_time: ['草木重新長出的時間倍率', 2, 0.1, 50],
  decay: ['建物與機器老化倍率', 1, 0, 20], fuel_use: ['火耗用燃料的倍率（0=永不熄滅）', 1, 0, 20], cold: ['寒冷傷害倍率', 1, 0, 10], frost: ['冬天凍死種植物的倍率', 1, 0, 10], year: ['一年有幾天（0=沒有四季）', 12, 0, 1000], havoc: ['天災破壞力倍率', 1.5, 0, 10],
  invent_insight: ['invent 需要的洞見', 15, 0, 100000], invent_tier: ['invent 工具的最高等級', 6, 0, 1000], study_ticks: ['study 每點洞見的 tick', 15, 1, 2400],
};

/** Classic worlds predate everyday physics and keep running without it. */
export const CLASSIC_PHYSICS = { thirst: 0, spoil: 0, sickness: 0, soil_wear: 0, regrow_time: 1, decay: 0, fuel_use: 0, frost: 0, year: 0, havoc: 1 };

/** What a new world starts with: nature, and what bare hands can make. No technologies, no eras: those are for the agents to invent.
 *  (Worlds saved before this, and the scripted demo, use the "classic" set with everything above.) */
export const primitives = () => {
  const recipes = Object.fromEntries(Object.values(RECIPES).filter((r) => !r.tech).map((r) => [r.id, r])), keep = new Set(['seeds', 'sapling', 'wheat', 'berries', 'rot', ...EM_ITEMS]);
  for (const r of Object.values(recipes)) { keep.add(r.out); for (const i in r.in) keep.add(i); }
  for (const g of GROUNDS) if (g.gives) keep.add(g.gives); for (const s of [...BLOCKS.filter((b) => b.natural), ...Object.values(MOBS)]) for (const i in s.drops) keep.add(i);
  return { recipes, items: Object.fromEntries(Object.entries(ITEMS).filter(([i]) => keep.has(i))), blocks: BLOCKS.filter((b) => b.natural || keep.has(b.id) || ['air', 'shaft', 'grave', 'loose-pile', 'crop'].includes(b.id)) };
};
