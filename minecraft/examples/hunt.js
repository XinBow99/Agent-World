hold('wooden_axe')
const t0=Date.now()
while (Date.now()-t0<35000) { const m=me(); const c=m.around.find(e=>/^(cow|pig|sheep|chicken|zombie|skeleton|slime|spider)$/.test(e.what)); if(!c){log('nobody', m.around.map(e=>e.what)); walk(m.x+8,undefined,m.z+6,3); continue}
 try { const r=attack(c.id); log(c.what, r.its_health); if (r.dead) { wait(1.2); const d=me().around.find(e=>/on the ground/.test(e.what)); if(d) walk(d.x,d.y,d.z,0); break } } catch(e) { try { walk(c.x,c.y,c.z,1) } catch(e2) { log(e2.message) } } }
wait(0.5)
const b=me().bag, f=['beef','porkchop','mutton','chicken'].find(k=>b[k]); if (f) { try { log(eat(f)); wait(2) } catch(e) { log(e.message) } }
const p=me(); return [p.clock,p.health,p.food,p.bag]
