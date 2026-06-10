// Builder: blueprint JSON -> three.js scene graph + mass properties.
//
// The assembly is a tree. Every rotating joint becomes a pivot Group
// positioned at the joint anchor, so animating it rotates the whole
// child subtree exactly as the physical mechanism would.

import * as THREE from 'three';
import { MATERIALS } from './blueprint.js';

const DEG = Math.PI / 180;

export function shapeGeometry(p) {
  switch (p.shape) {
    case 'box':
      return new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2], 2, 2, 2);
    case 'cylinder':
      return cylAlongZ(new THREE.CylinderGeometry(p.radius, p.radius, p.height, 48, 4));
    case 'cone':
      return cylAlongZ(new THREE.CylinderGeometry(p.radius_top, p.radius_bottom, p.height, 48, 4));
    case 'sphere':
      return new THREE.SphereGeometry(p.radius, 36, 24);
    case 'tube': {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, p.outer_radius, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, p.inner_radius, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, { depth: p.height, bevelEnabled: false, curveSegments: 48 });
      g.translate(0, 0, -p.height / 2);
      return g;
    }
  }
}

function cylAlongZ(g) { g.rotateX(Math.PI / 2); return g; } // three cylinders are Y-up; we are Z-up

export function partVolumeMm3(p) {
  switch (p.shape) {
    case 'box': return p.size[0] * p.size[1] * p.size[2];
    case 'cylinder': return Math.PI * p.radius ** 2 * p.height;
    case 'tube': return Math.PI * (p.outer_radius ** 2 - p.inner_radius ** 2) * p.height;
    case 'cone': {
      const { radius_bottom: a, radius_top: b, height: h } = p;
      return Math.PI * h * (a * a + a * b + b * b) / 3;
    }
    case 'sphere': return (4 / 3) * Math.PI * p.radius ** 3;
  }
}

export function partMassKg(p) {
  // density g/cm^3 * mm^3 -> grams: /1000; -> kg: /1e6
  return MATERIALS[p.material].density * partVolumeMm3(p) / 1e6;
}

export function buildAssembly(bp) {
  const partById = new Map(bp.parts.map(p => [p.id, p]));
  const jointByChild = new Map((bp.joints ?? []).map(j => [j.child, j]));
  const jointsByParent = new Map();
  for (const j of bp.joints ?? []) {
    if (!jointsByParent.has(j.parent)) jointsByParent.set(j.parent, []);
    jointsByParent.get(j.parent).push(j);
  }
  const roots = bp.parts.filter(p => !jointByChild.has(p.id));

  const assembly = {
    root: new THREE.Group(),
    meshes: new Map(),      // partId -> Mesh
    pivots: [],             // { joint, group, axis(Vector3), angle }
    masses: new Map(),      // partId -> kg
    centers: new Map(),     // partId -> world Vector3 at build pose
    jointByChild, jointsByParent, partById,
    totalMass: 0,
  };

  for (const p of bp.parts) {
    const m = partMassKg(p);
    assembly.masses.set(p.id, m);
    assembly.totalMass += m;
    assembly.centers.set(p.id, new THREE.Vector3(...p.at));
  }

  const center = bp.parts
    .reduce((acc, p) => acc.add(new THREE.Vector3(...p.at)), new THREE.Vector3())
    .divideScalar(bp.parts.length);

  const addPart = (p, parentGroup, frameOrigin) => {
    const geo = shapeGeometry(p);
    const matDef = MATERIALS[p.material];
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: p.color ? new THREE.Color(p.color) : matDef.color,
      metalness: ['steel', 'aluminum', 'copper', 'brass', 'magnet'].includes(p.material) ? 0.55 : 0.05,
      roughness: 0.55,
    }));
    if (p.rotate) mesh.rotation.set(p.rotate[0] * DEG, p.rotate[1] * DEG, p.rotate[2] * DEG);
    mesh.position.set(p.at[0] - frameOrigin.x, p.at[1] - frameOrigin.y, p.at[2] - frameOrigin.z);
    mesh.userData = {
      partId: p.id,
      basePosition: mesh.position.clone(),
      explode: p.explode
        ? new THREE.Vector3(...p.explode)
        : new THREE.Vector3(...p.at).sub(center).normalize().multiplyScalar(45).add(new THREE.Vector3(0, 0, 14)),
    };
    parentGroup.add(mesh);
    assembly.meshes.set(p.id, mesh);

    for (const j of jointsByParent.get(p.id) ?? []) {
      const child = partById.get(j.child);
      const anchor = new THREE.Vector3(...j.anchor);
      let group = parentGroup, childFrame = frameOrigin;
      if (j.axis) { // rotating joint -> pivot group at the anchor
        group = new THREE.Group();
        group.position.copy(anchor).sub(frameOrigin);
        parentGroup.add(group);
        childFrame = anchor;
        assembly.pivots.push({
          joint: j, group,
          axis: new THREE.Vector3(...j.axis).normalize(),
          angle: 0,
        });
      }
      addPart(child, group, childFrame);
    }
  };

  for (const r of roots) addPart(r, assembly.root, new THREE.Vector3());
  assembly.root.updateMatrixWorld(true);
  return assembly;
}

// All part ids in the subtree hanging off `partId` (inclusive).
export function subtreeIds(assembly, partId) {
  const out = [partId];
  for (const j of assembly.jointsByParent.get(partId) ?? []) out.push(...subtreeIds(assembly, j.child));
  return out;
}

// Rough bonded contact area between joint.parent and joint.child (mm^2):
// the smallest face of the child's bounding box, a conservative stand-in
// when the blueprint doesn't specify "contact_area".
export function estimateContactArea(assembly, joint) {
  const child = assembly.partById.get(joint.child);
  const g = shapeGeometry(child);
  g.computeBoundingBox();
  const s = new THREE.Vector3();
  g.boundingBox.getSize(s);
  const dims = [s.x, s.y, s.z].sort((a, b) => a - b);
  return dims[0] * dims[1];
}
