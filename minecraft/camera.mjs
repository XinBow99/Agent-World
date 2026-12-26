// npm run camera: lets agents take pictures of what they see. Leave it running beside npm start.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const at = p => fileURLToPath(new URL(p, import.meta.url)), token = at('./server/plugins/AgentHands/token'), run = at('./camera/run/')
if (!fs.existsSync(token)) { console.error('Start the world first: npm start'); process.exit(1) }
fs.mkdirSync(run, { recursive: true })
if (!fs.existsSync(run + 'options.txt')) fs.writeFileSync(run + 'options.txt', ['version:4671', 'renderDistance:8', 'simulationDistance:5', 'maxFps:10', 'enableVsync:false', 'pauseOnLostFocus:false', 'soundCategory_master:0.0',
  'onboardAccessibility:false', 'skipMultiplayerWarning:true', 'joinedFirstServer:true', 'tutorialStep:none', 'fullscreen:false', 'bobView:false', 'guiScale:1', 'narrator:0'].join('\n') + '\n')
const o = { cwd: at('./camera/'), stdio: 'inherit', env: { ...process.env, HANDS_TOKEN: token } }, args = ['runClient', '--no-daemon', '--console=plain']
const p = process.platform === 'win32' ? spawn(`"${at('./camera/gradlew.bat')}" ${args.join(' ')}`, { ...o, shell: true }) : spawn('./gradlew', args, o)
p.on('exit', c => process.exit(c ?? 0))
