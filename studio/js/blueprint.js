// Blueprint schema, material library, and binding (joint) rules.
//
// A blueprint is plain JSON an AI can emit:
// {
//   "name": "...", "gravity": true,
//   "parts":  [{ "id", "shape", ...dims, "at":[x,y,z], "rotate":[deg],
//                "material", "color?", "explode?":[x,y,z] }],
//   "joints": [{ "type", "parent", "child", "anchor":[x,y,z],
//                "axis?":[x,y,z], ...type-specific fields }],
//   "loads":  [{ "part", "force":[N x,y,z], "label?" }]
// }
// Units: mm, newtons, N*m for torque. Z is up.

export const MATERIALS = {
  steel:    { density: 7.85, yield: 250, color: 0x8b95a1, label: 'Steel' },
  aluminum: { density: 2.70, yield: 95,  color: 0xb8c0c8, label: 'Aluminium' },
  plywood:  { density: 0.60, yield: 30,  color: 0xc8a165, label: 'Plywood' },
  abs:      { density: 1.04, yield: 40,  color: 0x4a90d9, label: 'ABS plastic' },
  nylon:    { density: 1.15, yield: 50,  color: 0xe8e8e0, label: 'Nylon' },
  copper:   { density: 8.96, yield: 70,  color: 0xc77c45, label: 'Copper' },
  magnet:   { density: 7.50, yield: 80,  color: 0x3a3f47, label: 'Neodymium' },
  brass:    { density: 8.50, yield: 130, color: 0xc9a849, label: 'Brass' },
};
// density g/cm^3, yield strength MPa

// Binding rules: how parts may be joined and what each bond can carry.
// Strengths are deliberately conservative first-order ratings.
export const BINDINGS = {
  glue:      { label: 'Adhesive (epoxy)', shearMPa: 10,  needsArea: true },
  weld:      { label: 'Weld',             shearMPa: 80,  needsArea: true },
  press_fit: { label: 'Press fit',        shearMPa: 4,   needsArea: true },
  screw:     { label: 'Screws',           perScrew: { 'M2': 300, 'M2.5': 500, 'M3': 900, 'M4': 1600, 'M5': 2600 } },
  hinge:     { label: 'Hinge (free/oscillating)', radialN: 200, rotates: true },
  motor:     { label: 'Motor (powered)',          radialN: 300, rotates: true, powered: true },
};

const SHAPES = {
  box:      ['size'],
  cylinder: ['radius', 'height'],
  tube:     ['outer_radius', 'inner_radius', 'height'],
  cone:     ['radius_bottom', 'radius_top', 'height'],
  sphere:   ['radius'],
};

export function validateBlueprint(bp) {
  const errors = [];
  if (!bp || typeof bp !== 'object') return ['Blueprint must be a JSON object.'];
  if (!Array.isArray(bp.parts) || bp.parts.length === 0) errors.push('Blueprint needs a non-empty "parts" array.');
  const ids = new Set();
  for (const p of bp.parts ?? []) {
    if (!p.id) errors.push('Every part needs an "id".');
    if (ids.has(p.id)) errors.push(`Duplicate part id "${p.id}".`);
    ids.add(p.id);
    if (!SHAPES[p.shape]) errors.push(`Part "${p.id}": unknown shape "${p.shape}". Use ${Object.keys(SHAPES).join('/')}.`);
    else for (const field of SHAPES[p.shape]) {
      if (p[field] === undefined) errors.push(`Part "${p.id}" (${p.shape}) is missing "${field}".`);
    }
    if (!MATERIALS[p.material]) errors.push(`Part "${p.id}": unknown material "${p.material}". Use ${Object.keys(MATERIALS).join('/')}.`);
    if (!Array.isArray(p.at) || p.at.length !== 3) errors.push(`Part "${p.id}" needs "at":[x,y,z].`);
  }
  const children = new Set();
  for (const j of bp.joints ?? []) {
    if (!BINDINGS[j.type]) errors.push(`Joint ${j.parent}->${j.child}: unknown type "${j.type}". Use ${Object.keys(BINDINGS).join('/')}.`);
    if (!ids.has(j.parent)) errors.push(`Joint references unknown parent "${j.parent}".`);
    if (!ids.has(j.child)) errors.push(`Joint references unknown child "${j.child}".`);
    if (children.has(j.child)) errors.push(`Part "${j.child}" is the child of two joints; the assembly must be a tree.`);
    children.add(j.child);
    if (!Array.isArray(j.anchor) || j.anchor.length !== 3) errors.push(`Joint ${j.parent}->${j.child} needs "anchor":[x,y,z].`);
    if (BINDINGS[j.type]?.rotates && !Array.isArray(j.axis)) errors.push(`Joint ${j.parent}->${j.child} (${j.type}) needs "axis":[x,y,z].`);
    if (j.type === 'motor' && !(j.rated_torque > 0)) errors.push(`Motor ${j.parent}->${j.child} needs "rated_torque" (N*m).`);
    if (j.type === 'screw' && !BINDINGS.screw.perScrew[j.size ?? 'M3']) errors.push(`Screw joint ${j.parent}->${j.child}: unknown size "${j.size}".`);
  }
  for (const l of bp.loads ?? []) {
    if (!ids.has(l.part)) errors.push(`Load references unknown part "${l.part}".`);
    if (!Array.isArray(l.force) || l.force.length !== 3) errors.push(`Load on "${l.part}" needs "force":[x,y,z] in newtons.`);
  }
  // detect cycles / check tree reaches every non-root part
  return errors;
}

// Static capacity of one binding in newtons.
export function bindingCapacity(joint, contactAreaMm2) {
  const rule = BINDINGS[joint.type];
  if (rule.perScrew) return (joint.count ?? 2) * rule.perScrew[joint.size ?? 'M3'];
  if (rule.needsArea) return rule.shearMPa * (joint.contact_area ?? contactAreaMm2);
  return joint.radial_capacity ?? rule.radialN;
}
