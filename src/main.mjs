import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { openBus } from './bus.mjs';
const [role = 'all', ...rest] = process.argv.slice(2), flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : Number(rest[i + 1]); };
const env = process.env, dir = env.DATA_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../data'), port = Number(env.PORT ?? 7777), url = env.GATEWAY ?? `http://localhost:${port}`;
if (!['all', 'engine', 'gateway', 'bots', 'war', 'cube'].includes(role)) { console.error('用法: main.mjs all|engine|gateway|bots|war|cube [--bots N]'); process.exit(1); }
if (role === 'war') await (await import('./war/server.mjs')).serve({ dir: path.join(dir, 'war'), port: Number(env.WAR_PORT ?? 7778), host: env.HOST ?? '127.0.0.1', seed: Number(env.WAR_SEED ?? Date.now() % 1e6), bots: flag('bots', 0) }); // a world of its own, apart from everything below
else if (role === 'cube') { const game = await (await import('./cube/server.mjs')).serve({ dir: path.join(dir, 'cube'), port: Number(env.CUBE_PORT ?? 7779), host: env.HOST ?? '127.0.0.1', seed: Number(env.CUBE_SEED ?? Date.now() % 1e6), delay: Number(env.CUBE_DELAY ?? 20), tribes: flag('tribes', 2), proxy: env.TRUST_PROXY_HEADER?.toLowerCase() }), quit = async () => { await game.stop(); process.exit(0); }; process.on('SIGINT', quit); process.on('SIGTERM', quit); } // blocks that live and blocks that do not
else {
if (role === 'all') env.OPERATOR_TOKEN ??= (await import('node:crypto')).randomUUID(); // residents live in this process
if (role !== 'bots') {
  const bus = await openBus(); let engine;
  if (role !== 'gateway') { const { Engine } = await import('./engine.mjs'); engine = new Engine({ bus, dir, seed: Number(env.SEED ?? 42), tickMs: Number(env.TICK_MS ?? 250) }); await engine.start(); }
  if (role !== 'engine') { const { startGateway } = await import('./gateway.mjs'); await startGateway({ bus, port, host: env.HOST ?? '127.0.0.1' }); }
  const quit = async () => { engine?.stop(); await Promise.race([bus.close(), new Promise((r) => setTimeout(r, 3000))]); process.exit(0); }; process.on('SIGINT', quit); process.on('SIGTERM', quit);
}
const n = role === 'bots' ? Number(rest[0] ?? env.BOTS ?? 4) : flag('bots', 0); if (n) (await import('./residents.mjs')).runResidents({ url, count: n, dir });
}
