// Headless engine test: build + analyze + stress every example blueprint.
import { validateBlueprint } from './js/blueprint.js';
import { buildAssembly } from './js/builder.js';
import { analyze, stepAnimation, setExplode } from './js/physics.js';
import { computeStress } from './js/stress.js';
import { EXAMPLES } from './js/examples.js';

let failures = 0;
for (const [name, bp] of Object.entries(EXAMPLES)) {
  const errs = validateBlueprint(bp);
  if (errs.length) { console.error(`FAIL ${name}: ${errs.join('; ')}`); failures++; continue; }
  const asm = buildAssembly(bp);
  const an = analyze(bp, asm);
  const st = computeStress(bp, asm, an);
  for (let t = 0; t < 2; t += 0.016) stepAnimation(asm, an, 0.016, t);
  setExplode(asm, 1.0); setExplode(asm, 0);
  const motors = an.joints.filter(j => j.joint.type === 'motor');
  console.log(`OK  ${name}: ${bp.parts.length} parts, ${(an.totalMass*1000).toFixed(0)} g, ` +
    motors.map(m => `${m.joint.child} ${m.stalled?'STALLED':'runs'} (load ${(m.loadTorque*1000).toFixed(0)}/${(m.ratedTorque*1000).toFixed(0)} mNm)`).join('; '));
  const worst = [...st.entries()].sort((a,b)=>b[1].maxUtil-a[1].maxUtil)[0];
  console.log(`    peak stress: ${worst[0]} ${worst[1].maxMPa.toFixed(1)} MPa (${(worst[1].maxUtil*100).toFixed(0)}% yield)`);
}
process.exit(failures ? 1 : 0);
