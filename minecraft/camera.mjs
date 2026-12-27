// npm run camera: lets agents take pictures of what they see. Leave it running beside npm start.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const at = p => fileURLToPath(new URL(p, import.meta.url)), token = at('./server/plugins/AgentHands/token'), run = at('./camera/run/')
if (!fs.existsSync(token)) { console.error('Start the world first: npm start'); process.exit(1) }
fs.mkdirSync(run, { recursive: true })
if (!fs.existsSync(run + 'options.txt')) fs.writeFileSync(run + 'options.txt', ['version:4671', 'renderDistance:8', 'simulationDistance:5', 'maxFps:10', 'enableVsync:false', 'pauseOnLostFocus:false', 'soundCategory_master:0.0',
  'onboardAccessibility:false', 'skipMultiplayerWarning:true', 'joinedFirstServer:true', 'tutorialStep:none', 'fullscreen:false', 'bobView:false', 'guiScale:1', 'narrator:0'].join('\n') + '\n')
// Shaders, for who wants them: Iris and Sodium in camera/run/mods, a pack in camera/run/shaderpacks. The pack that lies there is the one that is used.
const packs = fs.existsSync(run + 'shaderpacks') ? fs.readdirSync(run + 'shaderpacks').filter(f => f.endsWith('.zip')) : []
if (packs.length) {
  const f = run + 'config/iris.properties', now = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean) : ['enableShaders=true', 'disableUpdateMessage=true']
  if (!packs.some(p => now.includes('shaderPack=' + p))) { fs.mkdirSync(run + 'config', { recursive: true }); fs.writeFileSync(f, [...now.filter(l => !l.startsWith('shaderPack=')), 'shaderPack=' + packs[0], ''].join('\n')) }
}
const o = { cwd: at('./camera/'), stdio: 'inherit', env: { ...process.env, HANDS_TOKEN: token } }, args = ['runClient', '--no-daemon', '--console=plain']
const p = process.platform === 'win32' ? spawn(`"${at('./camera/gradlew.bat')}" ${args.join(' ')}`, { ...o, shell: true }) : spawn('./gradlew', args, o)
p.on('exit', c => process.exit(c ?? 0))
