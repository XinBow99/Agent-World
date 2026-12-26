// The worker that runs what agents write. One WebAssembly machine for each agent, with a hard ceiling on memory and a clock that cuts it off.
import fs from 'node:fs'; import { parentPort, workerData } from 'node:worker_threads'; import { fileURLToPath } from 'node:url';
import { newQuickJSWASMModuleFromVariant, newVariant, RELEASE_SYNC } from 'quickjs-emscripten'; import { seal } from './check.mjs';
const MB = 128, LONG = 50, read = (p) => fs.readFileSync(fileURLToPath(p), 'utf8'), SOURCE = { three: read(new URL('./three.core.js', import.meta.resolve('three'))), land: read(new URL('../web/land.mjs', import.meta.url)), sky: read(new URL('../web/sky.mjs', import.meta.url)), wild: read(new URL('../web/wild.mjs', import.meta.url)) }, PRELUDE = read(new URL('./prelude.mjs', import.meta.url));
const cells = new Map(), busy = new Int32Array(workerData.busy);

class Cell {
  static async open(owner) {
    const c = new Cell(), Q = await newQuickJSWASMModuleFromVariant(newVariant(RELEASE_SYNC, { wasmMemory: new WebAssembly.Memory({ initial: 256, maximum: MB * 16 }) })); c.owner = owner; c.ids = new Set(); c.used = Date.now(); c.fixedV = -1; c.credit = 0; c.owed = new Map();
    const rt = Q.newRuntime({ memoryLimitBytes: (MB - 8) * 1e6 }); rt.setMaxStackSize(256 * 1024); rt.setModuleLoader((n) => SOURCE[/(land|sky)\.mjs$/.exec(n)?.[1] ?? n] ?? { error: new Error(`沒有模組 ${n}`) }); rt.setInterruptHandler(() => performance.now() > c.until);
    c.vm = rt.newContext(); c.until = performance.now() + 5000; c.eval(PRELUDE, 'module'); c.entry = c.vm.getProp(c.vm.global, '__host'); c.vm.evalCode('delete globalThis.__host').value?.dispose(); c.call('begin', { t: 0, seed: workerData.seed }, 1000); return c;
  }
  eval(code, type) { const r = this.vm.evalCode(code, 'work', { type }); if (r.error) { const e = this.vm.dump(r.error); r.error.dispose(); throw new Error(e?.message ?? String(e)); } r.value.dispose(); }
  /** Call into the sandbox. Throws when it is cut off or out of memory. */
  call(name, input, ms, raw = '') {
    const { vm } = this; this.used = Date.now(); this.until = performance.now() + ms; const a = vm.newString(name), b = vm.newString(JSON.stringify(input)), x = vm.newString(raw), r = vm.callFunction(this.entry, vm.undefined, a, b, x); a.dispose(); b.dispose(); x.dispose();
    if (r.error) { const e = vm.dump(r.error); r.error.dispose(); const m = String(e?.message ?? e); throw new Error(m === 'interrupted' ? `跑太久（超過 ${Math.round(ms)} 毫秒）被中斷` : m === 'out of memory' ? '記憶體用完了' : m); }
    const s = vm.getString(r.value); r.value.dispose(); return JSON.parse(s);
  }
}
const cell = async (owner) => { let c = cells.get(owner); if (!c) { c = await Cell.open(owner); cells.set(owner, c); } return c; };
/** A model never travels as it came out: it is looked over and packed here, so that the world itself has little left to do. */
const packed = (r) => { if (r?.json) { try { r.shape = seal(r.json); } catch (e) { r.bad = e.message; } delete r.json; } return r; }, text = (v) => (typeof v === 'string' ? v : JSON.stringify(v ?? []));
let still = null;
const jobs = {
  async build({ owner, ...i }) { const c = await cell(owner); try { const r = c.call('make', i, 3000); if (r.ok) c.ids.add(i.id); return packed(r); } catch (e) { return { ok: false, error: e.message, logs: [] }; } },
  async forget({ owner, id }) { const c = cells.get(owner); if (c?.ids.delete(id)) try { c.call('forget', { id }, 50); } catch {} },
  async run({ owner, code }) { const c = await cell(owner); try { return c.call('run', { code }, 1000); } catch (e) { return { ok: false, error: e.message, logs: [] }; } },
  async use({ owner, ...i }) { const c = await cell(owner); try { return packed(c.call('use', i, 300)); } catch (e) { return { id: i.id, error: e.message, logs: [] }; } },
  async states({ list }) { const out = {}; for (const [owner, id] of list) try { const s = cells.get(owner)?.call('state', { id }, 30); if (s) out[id] = s; } catch {} return out; },
  async tick({ t, seed, fixed, gone, fixedV, moving, runs }) {
    if (fixed !== undefined) still = { fixed: text(fixed), gone: gone ?? [] }; const near = text(moving), out = [], share = Math.min(15, Math.max(3, 80 / Math.max(1, runs.length))); // everybody gets the same slice of each moment
    for (const { owner, slot, list } of runs) {
      const c = cells.get(owner); if (!c) { for (const l of list) out.push({ id: l.id, gone: true }); continue; } busy[0] = slot; c.credit = Math.min(share, c.credit + share); for (const l of list) { const o = c.owed.get(l.id); if (o) { l.dt = Math.min(1, l.dt + o.dt); if (o.sensed) l.sensed = [...o.sensed, ...(l.sensed ?? [])].slice(-20); c.owed.delete(l.id); } } const later = (l) => c.owed.set(l.id, { dt: l.dt, sensed: l.sensed }); if (c.credit <= 0) { list.forEach(later); continue; } try { c.call('begin', { t, seed, ...(c.fixedV !== fixedV && still) }, 60, near); c.fixedV = fixedV; } catch { continue; }
      const from = (c.turn = (c.turn ?? 0) % list.length); for (let k = 0; k < list.length; k++) { const l = list[(from + k) % list.length]; if (c.credit <= 0) { c.turn = from + k; for (let q = k; q < list.length; q++) later(list[(from + q) % list.length]); break; } const at = performance.now(); try { out.push(packed(c.call('tick', l, LONG))); } catch (e) { out.push({ id: l.id, error: e.message }); } c.credit -= performance.now() - at; } // what takes long has its turn less often, it is not stopped for it
    }
    busy[0] = 0; return out;
  },
};
let line = Promise.resolve(); // one thing at a time
parentPort.on('message', ({ n, job, input }) => { line = line.then(async () => { busy[0] = input?.slot ?? 0; let r; try { r = await jobs[job](input); } catch (e) { r = { ok: false, error: e.message, logs: [] }; } busy[0] = 0; parentPort.postMessage({ n, r }); }); });
setInterval(() => { for (const [k, c] of cells) if (!c.ids.size && Date.now() - c.used > 120000) cells.delete(k); }, 30000).unref();
