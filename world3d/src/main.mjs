// node src/main.mjs            everything in one process
// node src/main.mjs world      the world and the agents' door; news goes to Kafka (KAFKA_BROKERS)
// node src/main.mjs gateway    the audience, fed from Kafka; passes agents on to the world (WORLD_URL)
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const env = process.env, role = process.argv[2] ?? 'all', port = Number(env.PORT ?? 7790), host = env.HOST ?? '127.0.0.1'; if (!['all', 'world', 'gateway'].includes(role)) throw new Error(`不認得 ${role}`); const bus = role === 'all' ? null : await (await import('./bus.mjs')).Bus.connect((env.KAFKA_BROKERS ?? 'localhost:9092').split(',')); let end = () => {};
if (role === 'gateway') { const { gateway } = await import('./gateway.mjs'); await gateway({ bus, port, host, world: env.WORLD_URL ?? 'http://localhost:7791' }); console.log(`觀看服務 http://localhost:${port}`); }
else {
  const { World } = await import('./world.mjs'), { serve } = await import('./server.mjs'), dir = env.DATA_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../data'), world = await new World({ dir, seed: Number(env.SEED ?? 7), max: Number(env.MAX_AGENTS ?? 50) }).start(); end = world.run(); await serve(world, { port, host, bus });
  console.log(`創世紀 3D http://localhost:${port}\nMCP      http://localhost:${port}/mcp\n種子 ${world.seed}，居民 ${world.agents.size}，東西 ${world.ents.size}${bus ? '，消息送到 Kafka' : ''}`);
}
for (const g of ['SIGINT', 'SIGTERM']) process.once(g, async () => { end(); await Promise.race([bus?.close(), new Promise((r) => setTimeout(r, 3000))]); process.exit(0); });
