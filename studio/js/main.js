// Forge Studio: AI blueprint -> 3D assembly -> physics & stress.

import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { validateBlueprint, MATERIALS, BINDINGS } from './blueprint.js';
import { buildAssembly } from './builder.js';
import { analyze, stepAnimation, setExplode } from './physics.js';
import { computeStress, setStressView, heatColor } from './stress.js';
import { EXAMPLES } from './examples.js';

const $ = id => document.getElementById(id);

// ---------- renderer / scene ----------------------------------------
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181f);
scene.up = new THREE.Vector3(0, 0, 1);

const camera = new THREE.PerspectiveCamera(45, 1, 1, 8000);
camera.up.set(0, 0, 1);
camera.position.set(260, -260, 200);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xcfd8e3, 0x2a2e36, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(250, -180, 320);
scene.add(key);
const fill = new THREE.DirectionalLight(0x99aacc, 0.5);
fill.position.set(-200, 150, 120);
scene.add(fill);

const grid = new THREE.GridHelper(800, 40, 0x39414d, 0x232932);
grid.rotation.x = Math.PI / 2;
scene.add(grid);

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ---------- state -----------------------------------------------------
let assembly = null, analysis = null, stress = null, blueprint = null;
let jointMarkers = [];
let playing = true, stressOn = false, clock = new THREE.Clock(), simTime = 0;

// ---------- build ------------------------------------------------------
function build() {
  let bp;
  try {
    bp = JSON.parse($('editor').value);
  } catch (e) {
    return setStatus(`JSON error: ${e.message}`, true);
  }
  const errors = validateBlueprint(bp);
  if (errors.length) return setStatus(errors.join('\n'), true);

  if (assembly) scene.remove(assembly.root);
  jointMarkers.forEach(m => scene.remove(m));
  jointMarkers = [];

  blueprint = bp;
  assembly = buildAssembly(bp);
  scene.add(assembly.root);
  analysis = analyze(bp, assembly);
  stress = computeStress(bp, assembly, analysis);
  setStressView(assembly, stressOn);
  setExplode(assembly, parseFloat($('explode').value));

  for (const e of analysis.joints) {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 16, 12),
      new THREE.MeshBasicMaterial({ color: e.util > 1 || e.stalled ? 0xff3b30 : e.util > 0.6 ? 0xffcc00 : 0x39d353 })
    );
    marker.position.copy(e.anchor);
    marker.visible = $('show-joints').checked;
    scene.add(marker);
    jointMarkers.push(marker);
  }

  frameCamera();
  renderAnalysis();
  setStatus(`Built "${bp.name ?? 'assembly'}": ${bp.parts.length} parts, ` +
            `${(analysis.totalMass * 1000).toFixed(0)} g total.`);
}

function frameCamera() {
  const box = new THREE.Box3().setFromObject(assembly.root);
  const c = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length() / 2;
  controls.target.copy(c);
  camera.position.copy(c).add(new THREE.Vector3(1.2, -1.2, 0.85).normalize().multiplyScalar(r * 2.6));
  camera.near = r / 100; camera.far = r * 40;
  camera.updateProjectionMatrix();
}

function setStatus(msg, isError = false) {
  const el = $('status');
  el.textContent = msg;
  el.classList.toggle('error', isError);
}

// ---------- analysis panel ------------------------------------------------
function renderAnalysis() {
  const rows = analysis.joints.map(e => {
    const pct = Math.min(e.util * 100, 100);
    const cls = e.util > 1 ? 'bad' : e.util > 0.6 ? 'warn' : 'ok';
    let extra = '';
    if (e.joint.type === 'motor') {
      const mCls = e.stalled ? 'bad' : e.margin < 1.5 ? 'warn' : 'ok';
      extra = `<div class="motor-line ${mCls}">
        ${e.stalled ? '&#9888; STALLED' : '&#9655; running'} —
        load ${fmtNm(e.loadTorque)} vs rated ${fmtNm(e.ratedTorque)}
        (${e.margin.toFixed(1)}x margin), ${e.joint.rpm ?? 60} rpm
        ${e.stalled ? '' : `, spin-up ${e.angularAccel.toFixed(1)} rad/s²`}</div>`;
    } else if (e.loadTorque !== undefined) {
      extra = `<div class="motor-line">hinge torque ${fmtNm(e.loadTorque)}</div>`;
    }
    return `<div class="joint ${cls}">
      <div class="joint-head"><b>${e.label}</b><span>${e.typeLabel}</span></div>
      <div class="bar"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
      <div class="joint-nums">${e.forceN.toFixed(1)} N of ${e.capacityN.toFixed(0)} N
        (${(e.util * 100).toFixed(0)}%) — carries ${(e.subtreeMass * 1000).toFixed(0)} g</div>
      ${extra}</div>`;
  }).join('');

  const worst = [...stress.entries()].sort((a, b) => b[1].maxUtil - a[1].maxUtil).slice(0, 5);
  const stressRows = worst.map(([id, s]) => {
    const [r, g, b] = heatColor(s.maxUtil).map(v => Math.round(v * 255));
    return `<div class="stress-row">
      <span class="dot" style="background:rgb(${r},${g},${b})"></span>
      <b>${id}</b> — peak ${s.maxMPa.toFixed(1)} MPa
      (${(s.maxUtil * 100).toFixed(0)}% of yield)</div>`;
  }).join('');

  $('analysis').innerHTML = `
    <div class="stat-line">Total mass <b>${(analysis.totalMass * 1000).toFixed(0)} g</b>
      · ${blueprint.parts.length} parts · ${analysis.joints.length} bonds/joints
      · gravity ${analysis.gravity ? 'on' : 'off'}</div>
    <h3>Bindings &amp; joints</h3>${rows || '<i>none</i>'}
    <h3>Peak part stress <span class="fine">(beam + torsion estimate, not FEA)</span></h3>
    ${stressRows}`;
}

const fmtNm = t => t >= 1 ? `${t.toFixed(2)} N·m` : `${(t * 1000).toFixed(0)} mN·m`;

// ---------- part picking ----------------------------------------------------
const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown', ev => {
  if (!assembly || ev.button !== 0) return;
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - r.left) / r.width) * 2 - 1,
    -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects([...assembly.meshes.values()])[0];
  if (!hit) return;
  const id = hit.object.userData.partId;
  const p = assembly.partById.get(id);
  const s = stress.get(id);
  const mat = MATERIALS[p.material];
  $('selection').innerHTML = `<b>${id}</b> — ${p.shape}, ${mat.label},
    ${(assembly.masses.get(id) * 1000).toFixed(1)} g,
    peak ${s.maxMPa.toFixed(1)} MPa (${(s.maxUtil * 100).toFixed(0)}% of ${mat.yield} MPa yield)`;
});

// ---------- UI wiring ----------------------------------------------------------
const sel = $('example');
for (const name of Object.keys(EXAMPLES)) sel.add(new Option(name, name));
const loadExample = () => { $('editor').value = JSON.stringify(EXAMPLES[sel.value], null, 2); build(); };
sel.addEventListener('change', loadExample);

$('build').addEventListener('click', build);
$('play').addEventListener('click', () => {
  playing = !playing;
  $('play').textContent = playing ? '⏸ Pause' : '▶ Play';
});
$('explode').addEventListener('input', e => assembly && setExplode(assembly, parseFloat(e.target.value)));
$('stress-toggle').addEventListener('change', e => {
  stressOn = e.target.checked;
  if (assembly) setStressView(assembly, stressOn);
});
$('show-joints').addEventListener('change', e => jointMarkers.forEach(m => m.visible = e.target.checked));

$('rules').innerHTML = Object.entries(BINDINGS).map(([k, r]) =>
  `<div><b>${k}</b> — ${r.label}${r.shearMPa ? `, ${r.shearMPa} MPa shear` : ''}${
    r.perScrew ? `, ${Object.entries(r.perScrew).map(([s, n]) => `${s}:${n}N`).join(' ')}` : ''}${
    r.radialN ? `, ${r.radialN} N radial` : ''}</div>`).join('');

// ---------- loop ------------------------------------------------------------------
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (playing && assembly) {
    simTime += dt;
    stepAnimation(assembly, analysis, dt, simTime);
  }
  controls.update();
  renderer.render(scene, camera);
}

resize();
loadExample();
loop();
