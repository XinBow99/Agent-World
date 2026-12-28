// npm start: the Minecraft server, then the door for agents. Type "stop" to save and close both.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const at = p => new URL(p, import.meta.url)
if (!fs.existsSync(at('./server/plugins/AgentHands.jar'))) { console.error('Not set up yet. Run: npm run setup'); process.exit(1) }
if (!/^\s*eula\s*=\s*true/m.test(fs.existsSync(at('./server/eula.txt')) ? fs.readFileSync(at('./server/eula.txt'), 'utf8') : '')) {
  console.error('Read https://aka.ms/MinecraftEULA. If you agree, run: npm run setup -- --accept-eula'); process.exit(1)
}
// WORLD: a world of its own beside the others. LEVEL_TYPE (flat, normal...) counts when a world is made.
const { WORLD, LEVEL_TYPE } = process.env
if (WORLD && !/^[\w-]{1,40}$/.test(WORLD)) { console.error('WORLD is letters, digits, _ and -'); process.exit(1) }
if (LEVEL_TYPE) {
  if (!/^\w+$/.test(LEVEL_TYPE)) { console.error('LEVEL_TYPE is a word like flat or normal'); process.exit(1) }
  const f = at('./server/server.properties'), rest = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('level-type='))
  fs.writeFileSync(f, [...rest, 'level-type=minecraft\\:' + LEVEL_TYPE, ''].join('\n'))
}
if (process.env.GAME_MODE && !/^(survival|creative)$/.test(process.env.GAME_MODE)) { console.error('GAME_MODE is survival or creative'); process.exit(1) }
// Java 25.0.4 looks every minute for memory to give back, and now and then brings itself down over it ("master free list MT safety protocol"); an older Java does not know the word and passes over it
const CALM = ['-XX:+IgnoreUnrecognizedVMOptions', '-XX:+UnlockDiagnosticVMOptions', '-XX:-G1UseTimeBasedHeapSizing']
// Into a pipe Java writes in the code page of Windows (Big5 on a Chinese one), while Node reads and writes UTF-8
const UTF8 = ['stdin', 'stdout'].map(s => `-D${s}.encoding=UTF-8`)
const java = spawn('java', [...CALM, ...UTF8, '-Xms1G', `-Xmx${process.env.JAVA_MEMORY || '3G'}`, '-jar', 'paper.jar', '--nogui', '--port', process.env.MC_PORT || '25565', ...(WORLD ? ['--world', WORLD] : [])],
  { cwd: at('./server/'), stdio: ['pipe', 'pipe', 'inherit'] })
let door, tail = ''
java.stdout.on('data', d => { process.stdout.write(d); if (door) return; tail = (tail + d).slice(-400); if (/Done \(/.test(tail)) door = import('./src/main.mjs') })
process.stdin.on('data', d => java.stdin.write(d))
java.on('error', e => { console.error('Java did not start:', e.message); process.exit(1) })
java.on('exit', c => process.exit(c ?? 0))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => java.stdin.write('stop\n'))
