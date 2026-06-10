// Physics: static joint loads, motor torque budgets, and animation.
//
// First-order rigid-body statics evaluated at the build pose, with
// worst-case gravity torque over a full revolution for rotating joints.
// This is an engineering estimate for design feedback, not a dynamics
// simulation.

import * as THREE from 'three';
import { bindingCapacity, BINDINGS } from './blueprint.js';
import { estimateContactArea, subtreeIds } from './builder.js';

const G = 9.81;

export function analyze(bp, assembly) {
  const gravity = bp.gravity !== false;
  const loadsByPart = new Map();
  for (const l of bp.loads ?? []) {
    const f = new THREE.Vector3(...l.force);
    loadsByPart.set(l.part, (loadsByPart.get(l.part) ?? new THREE.Vector3()).add(f));
  }

  const joints = [];
  for (const j of bp.joints ?? []) {
    const ids = subtreeIds(assembly, j.child);
    const anchor = new THREE.Vector3(...j.anchor);

    // net force carried by the bond
    const F = new THREE.Vector3();
    let subtreeMass = 0;
    for (const id of ids) {
      const m = assembly.masses.get(id);
      subtreeMass += m;
      if (gravity) F.add(new THREE.Vector3(0, 0, -m * G));
      const ext = loadsByPart.get(id);
      if (ext) F.add(ext);
    }

    const capacity = bindingCapacity(j, estimateContactArea(assembly, j));
    const util = F.length() / capacity;

    const entry = {
      joint: j, ids, anchor, subtreeMass,
      forceN: F.length(), capacityN: capacity, util,
      label: `${j.parent} → ${j.child}`,
      typeLabel: BINDINGS[j.type].label,
    };

    if (j.axis) {
      const axis = new THREE.Vector3(...j.axis).normalize();
      const sinTilt = Math.sqrt(Math.max(0, 1 - axis.dot(new THREE.Vector3(0, 0, -1)) ** 2));
      let torque = 0;     // N*m, worst case over rotation
      let inertia = 1e-9; // kg*m^2 about the axis
      for (const id of ids) {
        const c = assembly.centers.get(id);
        const m = assembly.masses.get(id);
        const radial = radialDistance(c, anchor, axis) / 1000; // m
        if (gravity) torque += m * G * radial * sinTilt;
        inertia += m * radial * radial;
        const ext = loadsByPart.get(id);
        if (ext) {
          const lever = c.clone().sub(anchor).multiplyScalar(1 / 1000);
          torque += Math.abs(lever.cross(ext.clone()).dot(axis));
        }
      }
      entry.loadTorque = torque;
      entry.inertia = inertia;
      if (j.type === 'motor') {
        entry.ratedTorque = j.rated_torque;
        entry.margin = j.rated_torque / Math.max(torque, 1e-9);
        entry.stalled = entry.margin < 1;
        entry.rpm = j.rpm ?? 60;
        entry.angularAccel = Math.max(0, (j.rated_torque - torque)) / entry.inertia; // rad/s^2
      }
    }
    joints.push(entry);
  }

  return { gravity, joints, loadsByPart, totalMass: assembly.totalMass };
}

export function radialDistance(point, anchor, axis) {
  const v = point.clone().sub(anchor);
  return v.sub(axis.clone().multiplyScalar(v.dot(axis))).length();
}

// Advance joint angles; called once per frame.
export function stepAnimation(assembly, analysis, dt, time) {
  for (const pivot of assembly.pivots) {
    const j = pivot.joint;
    const info = analysis.joints.find(e => e.joint === j);
    if (j.type === 'motor') {
      if (info?.stalled) {
        pivot.angle = Math.sin(time * 40) * 0.012; // strained shudder
      } else if (j.oscillate || j.limits) {
        const [lo, hi] = (j.limits ?? [0, 90]).map(d => d * Math.PI / 180);
        pivot.angle = lo + (hi - lo) * (0.5 + 0.5 * Math.sin(time * 1.6));
      } else {
        pivot.angle += ((j.rpm ?? 60) / 60) * 2 * Math.PI * dt;
      }
    } else if (j.type === 'hinge' && j.oscillate !== false) {
      const [lo, hi] = (j.limits ?? [0, 60]).map(d => d * Math.PI / 180);
      pivot.angle = lo + (hi - lo) * (0.5 + 0.5 * Math.sin(time * 1.1 + 1));
    }
    pivot.group.quaternion.setFromAxisAngle(pivot.axis, pivot.angle);
  }
}

export function setExplode(assembly, t) {
  for (const mesh of assembly.meshes.values()) {
    mesh.position.copy(mesh.userData.basePosition)
      .addScaledVector(mesh.userData.explode, t);
  }
}
