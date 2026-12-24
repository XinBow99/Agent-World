import { World } from '../src/world.mjs';
import { invoke } from '../src/tools.mjs';
export const world = (seed = 42, classic = true) => new World({ seed, classic });
/** Drive the world until the action resolves (no wall clock). */
export async function run(w, a, tool, args) {
  let res; const p = invoke(w, a, tool, args); if (!(p instanceof Promise)) return p; p.then((r) => (res = r));
  while (!res) { w.step(); await null; } return res;
}
export async function must(w, a, tool, args) { const r = await run(w, a, tool, args); if (!r.ok) throw new Error(`${tool} ${JSON.stringify(args)} → ${r.text}`); return r; }
