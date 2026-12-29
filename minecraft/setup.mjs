// npm run setup: fetches the server, writes its settings, builds the plugin. Safe to run again.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(here, ...p)
const PAPER = { url: 'https://fill-data.papermc.io/v1/objects/2b1e11c038d4ea44d7932c3bbd00c41b120f7e5b7824dd008fdc4dd18e5e8db1/paper-1.21.11-133.jar', sha256: '2b1e11c038d4ea44d7932c3bbd00c41b120f7e5b7824dd008fdc4dd18e5e8db1' }
const die = m => { console.error(m); process.exit(1) }
const run = (c, a, o = {}) => execFileSync(c, a, { stdio: 'inherit', ...o })

/** goes on where it left off when the line drops */
async function fetchTo(url, file) {
  for (let tries = 0, shown = -1; ; tries++) {
    const have = fs.existsSync(file) ? fs.statSync(file).size : 0
    const out = fs.openSync(file, 'a')
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'agent-craft-setup', ...(have && { Range: `bytes=${have}-` }) } })
      if (r.status === 416) return // we have it all
      if (!r.ok) throw new Error('the server answered ' + r.status)
      if (have && r.status !== 206) fs.ftruncateSync(out, 0)
      let done = r.status === 206 ? have : 0
      const all = done + +(r.headers.get('content-length') || 0)
      for await (const c of r.body) {
        fs.writeSync(out, c); done += c.length
        const pc = Math.floor(done / all * 10) * 10
        if (pc > shown) console.log(`Fetching Paper: ${shown = pc}% of ${Math.round(all / 1e6)} MB`)
      }
      return
    } catch (e) {
      if (tries >= 5) die('Paper could not be fetched: ' + e.message + '. Run setup again to go on from here.')
      await new Promise(ok => setTimeout(ok, 2000))
    } finally { fs.closeSync(out) }
  }
}

let javac
try { javac = execFileSync('javac', ['-version'], { encoding: 'utf8' }) } catch { die('A JDK (21 or newer) is needed, with javac on the PATH.') }
if (+/(\d+)/.exec(javac)[1] < 21) die(`JDK 21 or newer is needed; this is ${javac.trim()}.`)
fs.mkdirSync(at('server', 'plugins'), { recursive: true })

const jar = at('server', 'paper.jar'), sum = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
if (!fs.existsSync(jar) || sum(jar) !== PAPER.sha256) {
  await fetchTo(PAPER.url, jar + '.part')
  if (sum(jar + '.part') !== PAPER.sha256) { fs.rmSync(jar + '.part'); die('The Paper file is not what it should be; try again.') }
  fs.renameSync(jar + '.part', jar)
}
for (const f of ['server.properties', 'bukkit.yml']) if (!fs.existsSync(at('server', f))) fs.copyFileSync(at('config', f), at('server', f))
if (process.argv.includes('--accept-eula')) fs.writeFileSync(at('server', 'eula.txt'), 'eula=true\n')

if (!fs.existsSync(at('server', 'versions', '1.21.11', 'paper-1.21.11.jar'))) {
  console.log('Preparing the server (it fetches Minecraft from Mojang)...')
  run('java', ['-Dpaperclip.patchonly=true', '-jar', 'paper.jar'], { cwd: at('server') })
}
console.log('Building the plugin...')
const jars = ['versions', 'libraries'].flatMap(d => fs.readdirSync(at('server', d), { recursive: true }).filter(f => f.endsWith('.jar')).map(f => at('server', d, f).replaceAll('\\', '/')))
const out = at('plugin', 'out')
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out)
fs.writeFileSync(at('plugin', 'cp.args'), `-cp "${jars.join(path.delimiter)}"\n`)
fs.writeFileSync(at('plugin', 'manifest.txt'), 'paperweight-mappings-namespace: mojang\n')
run('javac', ['-nowarn', '--release', '21', '-encoding', 'UTF-8', '-d', 'out', '@cp.args', ...fs.readdirSync(at('plugin', 'src', 'hands')).map(f => 'src/hands/' + f)], { cwd: at('plugin') })
fs.copyFileSync(at('plugin', 'plugin.yml'), path.join(out, 'plugin.yml'))
run('jar', ['cfm', at('server', 'plugins', 'AgentHands.jar'), 'manifest.txt', '-C', 'out', '.'], { cwd: at('plugin') })
const city = at('plugin', 'city', 'out'), all = d => fs.readdirSync(d, { recursive: true }).filter(f => f.endsWith('.java')).map(f => 'src/' + f.replaceAll('\\', '/'))
fs.rmSync(city, { recursive: true, force: true }); fs.mkdirSync(city)
run('javac', ['-nowarn', '--release', '21', '-encoding', 'UTF-8', '-d', 'out', '@../cp.args', ...all(at('plugin', 'city', 'src'))], { cwd: at('plugin', 'city') })
fs.copyFileSync(at('plugin', 'city', 'plugin.yml'), path.join(city, 'plugin.yml'))
run('jar', ['cfm', at('server', 'plugins', 'City.jar'), '../manifest.txt', '-C', 'out', '.'], { cwd: at('plugin', 'city') })
console.log(fs.existsSync(at('server', 'eula.txt')) ? '\nReady. Start it with: npm start' : '\nBuilt. Read https://aka.ms/MinecraftEULA; if you agree, run: npm run setup -- --accept-eula')
