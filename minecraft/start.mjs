// npm start: the Minecraft server, then the door for agents. Type "stop" to save and close both.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { write } from './plugin/city/pack.mjs'
const at = p => new URL(p, import.meta.url)
if (!fs.existsSync(at('./server/plugins/AgentHands.jar'))) { console.error('Not set up yet. Run: npm run setup'); process.exit(1) }
if (!/^\s*eula\s*=\s*true/m.test(fs.existsSync(at('./server/eula.txt')) ? fs.readFileSync(at('./server/eula.txt'), 'utf8') : '')) {
  console.error('Read https://aka.ms/MinecraftEULA. If you agree, run: npm run setup -- --accept-eula'); process.exit(1)
}
// WORLD: a world of its own beside the others. LEVEL_TYPE (flat, normal...) counts when a world is made.
// LEVEL_TYPE=city makes a world that is the brutalist city; it needs a WORLD of its own, and stays the city afterwards.
const { WORLD } = process.env; let { LEVEL_TYPE } = process.env
if (WORLD && !/^[\w-]{1,40}$/.test(WORLD)) { console.error('WORLD is letters, digits, _ and -'); process.exit(1) }
const place = WORLD && fileURLToPath(new URL(`./server/${WORLD}`, import.meta.url)).replaceAll('\\', '/'), pack = place && place + '/datapacks/city', more = []
if (LEVEL_TYPE === 'city') {
  if (!WORLD) { console.error('LEVEL_TYPE=city needs a WORLD, for instance WORLD=city'); process.exit(1) }
  if (fs.existsSync(place + '/level.dat') && !fs.existsSync(pack)) { console.error(`The world ${WORLD} is already something else. Choose another name.`); process.exit(1) }
  LEVEL_TYPE = 'normal'; write(place)
} else if (place && fs.existsSync(pack)) write(place)
if (place && fs.existsSync(pack)) {
  fs.writeFileSync(at('./server/city.yml'), `settings:\n  connection-throttle: -1\nworlds:\n  ${WORLD}:\n    generator: City\n`)
  more.push('--bukkit-settings', 'city.yml'); process.env.CITY = '1'
}
if (LEVEL_TYPE) {
  if (!/^\w+$/.test(LEVEL_TYPE)) { console.error('LEVEL_TYPE is a word like flat or normal'); process.exit(1) }
  const f = at('./server/server.properties'), rest = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('level-type='))
  fs.writeFileSync(f, [...rest, 'level-type=minecraft\\:' + LEVEL_TYPE, ''].join('\n'))
}
// CREATIVE_WORLD: a creative world beside the main one, at the same time. It is made flat if it is not there yet; one that is there is used as it is.
const { CREATIVE_WORLD } = process.env
if (CREATIVE_WORLD) {
  const bad = !/^[\w-]{1,40}$/.test(CREATIVE_WORLD) ? 'CREATIVE_WORLD is letters, digits, _ and -'
    : [WORLD || 'world', 'agent_events'].some(w => w.toLowerCase() === CREATIVE_WORLD.toLowerCase()) || /_(nether|the_end)$/i.test(CREATIVE_WORLD) ? 'CREATIVE_WORLD needs a world of its own, not the one of WORLD'
      : process.env.GAME_MODE === 'creative' ? 'With CREATIVE_WORLD the main world is for survival: set GAME_MODE=survival'
        : fs.existsSync(at(`./server/${CREATIVE_WORLD}/datapacks/city`)) ? `The world ${CREATIVE_WORLD} is the city: it can only be WORLD` : ''
  if (bad) { console.error(bad); process.exit(1) }
}
if (process.env.GAME_MODE && !/^(survival|creative)$/.test(process.env.GAME_MODE)) { console.error('GAME_MODE is survival or creative'); process.exit(1) }
// Java 25.0.4 looks every minute for memory to give back, and now and then brings itself down over it ("master free list MT safety protocol"); an older Java does not know the word and passes over it
const CALM = ['-XX:+IgnoreUnrecognizedVMOptions', '-XX:+UnlockDiagnosticVMOptions', '-XX:-G1UseTimeBasedHeapSizing']
// Into a pipe Java writes in the code page of Windows (Big5 on a Chinese one), while Node reads and writes UTF-8
const UTF8 = ['stdin', 'stdout'].map(s => `-D${s}.encoding=UTF-8`)
const java = spawn('java', [...CALM, ...UTF8, '-Xms1G', `-Xmx${process.env.JAVA_MEMORY || (CREATIVE_WORLD ? '4G' : '3G')}`, '-jar', 'paper.jar', '--nogui', '--port', process.env.MC_PORT || '25565', ...(WORLD ? ['--world', WORLD] : []), ...more],
  { cwd: at('./server/'), stdio: ['pipe', 'pipe', 'inherit'] })
let door, tail = ''
java.stdout.on('data', d => { process.stdout.write(d); if (door) return; tail = (tail + d).slice(-400); if (/Done \(/.test(tail)) door = import('./src/main.mjs') })
createInterface({ input: process.stdin }).on('line', async l => { const m = /^\s*lend\b/.test(l) && await door; if (!m || !m.host(l)) java.stdin.write(l + '\n') }) // "lend" is for the exchange, the rest for Minecraft
java.on('error', e => { console.error('Java did not start:', e.message); process.exit(1) })
java.on('exit', c => process.exit(c ?? 0))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => java.stdin.write('stop\n'))
