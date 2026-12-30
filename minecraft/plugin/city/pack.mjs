// Writes the data pack of the city into a world: its height, its climate, and the loot tables made from loot.json.
import fs from 'node:fs'
const here = p => new URL(p, import.meta.url), put = (f, o) => { fs.mkdirSync(f.slice(0, f.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)) }
const WORN = /_(pickaxe|axe|sword|hoe|shovel|helmet|chestplate|leggings|boots)$|^(bow|crossbow|shears|shield|spyglass)$/, between = (min, max) => ({ type: 'minecraft:uniform', min, max })
export function table({ rolls, items }) {
  return { type: 'minecraft:chest', pools: [{ rolls: between(...rolls), entries: Object.entries(items).map(([name, [weight, min, max]]) => ({ type: 'minecraft:item', name: 'minecraft:' + name, weight, functions: [
    ...(max > 1 ? [{ function: 'minecraft:set_count', count: between(min, max) }] : []),
    ...(WORN.test(name) ? [{ function: 'minecraft:set_damage', damage: between(.1, .5) }] : []), // what is left of it
    ...(name === 'enchanted_book' ? [{ function: 'minecraft:enchant_randomly' }] : [])] })) }] }
}
export function write(world) {
  const at = `${world}/datapacks/city/`, read = f => JSON.parse(fs.readFileSync(here(f), 'utf8'))
  put(at + 'pack.mcmeta', { pack: { description: 'The brutalist city', min_format: 94, max_format: 94 } })
  const sky = read('./dimension.json'); put(at + 'data/minecraft/dimension_type/overworld.json', sky)
  // an ordinary world beside the city keeps the height and the sky it was made with
  put(at + 'data/city/dimension_type/plain.json', { ...sky, ambient_light: 0, min_y: -64, attributes: { ...sky.attributes, 'minecraft:visual/cloud_color': '#ccffffff', 'minecraft:visual/cloud_height': 192.33, 'minecraft:visual/fog_color': '#c0d8ff', 'minecraft:visual/sky_color': '#78a7ff' } })
  for (const b of ['cold', 'temperate', 'warm']) put(`${at}data/city/worldgen/biome/${b}.json`, read(`./biome/${b}.json`))
  put(at + 'data/city/damage_type/acid_rain.json', { message_id: 'acid_rain', exhaustion: 0, scaling: 'never' })
  for (const t of ['bypasses_armor', 'no_knockback']) put(`${at}data/minecraft/tags/damage_type/${t}.json`, { values: ['city:acid_rain'] })
  for (const [k, v] of Object.entries(read('./loot.json'))) if (v.items || v.kinds) put(`${at}data/city/loot_table/${k}.json`, v.items ? table(v) : { type: 'minecraft:chest', pools: [{ rolls: 1, entries: Object.entries(v.kinds).map(([t, weight]) => ({ type: 'minecraft:loot_table', value: 'city:' + t, weight })) }] })
}
