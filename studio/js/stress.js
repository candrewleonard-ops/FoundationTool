// Stress overlay: first-order beam bending + shaft torsion estimate,
// painted as per-vertex colors (blue = idle ... red = at/over yield).
//
// Each part is treated as a cantilever supported at its joint anchor
// (or its base, for grounded parts), carrying its subtree's weight and
// external loads; parts in a powered chain also see the motor's
// transmitted torque as torsion. Honest label: estimate, not FEA.

import * as THREE from 'three';
import { MATERIALS } from './blueprint.js';
import { subtreeIds } from './builder.js';
import { radialDistance } from './physics.js';

const G = 9.81;

export function computeStress(bp, assembly, analysis) {
  const gravity = bp.gravity !== false;

  // torque transmitted through each part of a powered chain
  const torsion = new Map(); // partId -> { axis, anchor, torqueNm }
  for (const e of analysis.joints) {
    if (e.joint.type !== 'motor') continue;
    const axis = new THREE.Vector3(...e.joint.axis).normalize();
    for (const id of e.ids) {
      const c = assembly.centers.get(id);
      // only parts actually on the shaft line transmit the torque
      if (radialDistance(c, e.anchor, axis) < 25) {
        torsion.set(id, { axis, anchor: e.anchor, torqueNm: Math.min(e.ratedTorque ?? 0, e.loadTorque ?? 0) || e.loadTorque || 0 });
      }
    }
  }

  const results = new Map(); // partId -> { maxUtil, maxMPa }
  for (const p of bp.parts) {
    const mesh = assembly.meshes.get(p.id);
    const entry = analysis.joints.find(e => e.joint.child === p.id);

    // support point + carried force
    const support = entry
      ? entry.anchor.clone()
      : groundAnchor(assembly, p);
    const ids = subtreeIds(assembly, p.id);
    const F = new THREE.Vector3();
    for (const id of ids) {
      if (gravity) F.add(new THREE.Vector3(0, 0, -assembly.masses.get(id) * G));
      const ext = analysis.loadsByPart.get(id);
      if (ext) F.add(ext);
    }
    const forceN = F.length();

    // load applied at the subtree's center of mass
    const com = new THREE.Vector3();
    let m = 0;
    for (const id of ids) {
      const mi = assembly.masses.get(id);
      com.addScaledVector(assembly.centers.get(id), mi);
      m += mi;
    }
    com.divideScalar(Math.max(m, 1e-9));
    const beamAxis = com.clone().sub(support);
    const beamLen = Math.max(beamAxis.length(), 1);
    beamAxis.normalize();

    // rectangular-section modulus from the part's two smaller bbox dims
    const geo = mesh.geometry;
    geo.computeBoundingBox();
    const size = new THREE.Vector3();
    geo.boundingBox.getSize(size);
    const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
    const sectionZ = Math.max((dims[0] * dims[1] * dims[1]) / 6, 1); // mm^3

    const tor = torsion.get(p.id);
    const Rmax = Math.max(dims[2] / 2, 1);
    const polarJ = (Math.PI / 2) * Rmax ** 4;

    const yieldMPa = MATERIALS[p.material].yield;
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const world = new THREE.Vector3();
    let maxUtil = 0, maxMPa = 0;

    for (let i = 0; i < pos.count; i++) {
      world.fromBufferAttribute(pos, i);
      mesh.localToWorld(world);
      // bending: moment grows toward the support
      const along = THREE.MathUtils.clamp(world.clone().sub(support).dot(beamAxis), 0, beamLen);
      const momentNmm = forceN * (beamLen - along);
      let mpa = momentNmm / sectionZ; // N*mm / mm^3 = MPa
      if (tor) {
        const r = radialDistance(world, tor.anchor, tor.axis);
        const shear = (tor.torqueNm * 1000) * r / polarJ;
        mpa = Math.sqrt(mpa * mpa + 3 * shear * shear);
      }
      const util = mpa / yieldMPa;
      maxUtil = Math.max(maxUtil, util);
      maxMPa = Math.max(maxMPa, mpa);
      const [r, g, b] = heatColor(util);
      colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    results.set(p.id, { maxUtil, maxMPa });
  }
  return results;
}

function groundAnchor(assembly, p) {
  const mesh = assembly.meshes.get(p.id);
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  return new THREE.Vector3(p.at[0], p.at[1], p.at[2] + bb.min.z);
}

// 0 -> deep blue, 0.5 -> green, 0.8 -> yellow, >=1 -> red
export function heatColor(u) {
  const stops = [
    [0.00, [0.15, 0.25, 0.85]],
    [0.35, [0.10, 0.75, 0.85]],
    [0.60, [0.20, 0.80, 0.25]],
    [0.80, [0.95, 0.85, 0.15]],
    [1.00, [0.90, 0.15, 0.10]],
  ];
  const x = Math.min(Math.max(u, 0), 1);
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const t = (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return stops[i - 1][1].map((c, k) => c + t * (stops[i][1][k] - c));
    }
  }
  return stops.at(-1)[1];
}

export function setStressView(assembly, on) {
  for (const mesh of assembly.meshes.values()) {
    if (!mesh.userData.baseColor) mesh.userData.baseColor = mesh.material.color.clone();
    mesh.material.vertexColors = on;
    if (on) mesh.material.color.set(0xffffff);
    else mesh.material.color.copy(mesh.userData.baseColor);
    mesh.material.needsUpdate = true;
  }
}
