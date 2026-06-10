// Example blueprints. These are exactly the JSON an AI assistant can
// emit: paste any of them (or your own) into the editor and Build.

export const EXAMPLES = {

  // A DC motor assembled part by part from binding rules: pressed,
  // glued and screwed together, then driven by its own motor joint.
  'DC Motor': {
    name: 'Brushed DC motor (exploded-buildable)',
    gravity: true,
    parts: [
      { id: 'base',        shape: 'box',      size: [110, 70, 8],  at: [0, 0, 4],   material: 'aluminum' },
      { id: 'bracket_a',   shape: 'box',      size: [8, 50, 52],   at: [-38, 0, 34], material: 'aluminum' },
      { id: 'bracket_b',   shape: 'box',      size: [8, 50, 52],   at: [38, 0, 34],  material: 'aluminum' },
      { id: 'stator',      shape: 'tube',     outer_radius: 20, inner_radius: 16.5, height: 60, at: [0, 0, 40], rotate: [0, 90, 0], material: 'steel' },
      { id: 'magnet_top',  shape: 'box',      size: [50, 8, 5],    at: [0, 0, 53.5], material: 'magnet' },
      { id: 'magnet_bot',  shape: 'box',      size: [50, 8, 5],    at: [0, 0, 26.5], material: 'magnet' },
      { id: 'end_cap_a',   shape: 'cylinder', radius: 20, height: 4, at: [-32, 0, 40], rotate: [0, 90, 0], material: 'abs' },
      { id: 'end_cap_b',   shape: 'cylinder', radius: 20, height: 4, at: [32, 0, 40],  rotate: [0, 90, 0], material: 'abs' },
      { id: 'shaft',       shape: 'cylinder', radius: 3, height: 110, at: [0, 0, 40], rotate: [0, 90, 0], material: 'steel' },
      { id: 'rotor_core',  shape: 'tube',     outer_radius: 11, inner_radius: 3.1, height: 34, at: [0, 0, 40], rotate: [0, 90, 0], material: 'steel' },
      { id: 'windings',    shape: 'tube',     outer_radius: 15, inner_radius: 11.1, height: 30, at: [0, 0, 40], rotate: [0, 90, 0], material: 'copper' },
      { id: 'commutator',  shape: 'cylinder', radius: 6, height: 10, at: [-25, 0, 40], rotate: [0, 90, 0], material: 'copper' },
      { id: 'pulley',      shape: 'cylinder', radius: 12, height: 10, at: [48, 0, 40], rotate: [0, 90, 0], material: 'brass' },
    ],
    joints: [
      { type: 'screw', parent: 'base', child: 'bracket_a', anchor: [-38, 0, 8], count: 2, size: 'M4' },
      { type: 'screw', parent: 'base', child: 'bracket_b', anchor: [38, 0, 8],  count: 2, size: 'M4' },
      { type: 'screw', parent: 'bracket_a', child: 'stator', anchor: [-30, 0, 40], count: 4, size: 'M3' },
      { type: 'glue',  parent: 'stator', child: 'magnet_top', anchor: [0, 0, 56] },
      { type: 'glue',  parent: 'stator', child: 'magnet_bot', anchor: [0, 0, 24] },
      { type: 'press_fit', parent: 'stator', child: 'end_cap_a', anchor: [-30, 0, 40] },
      { type: 'press_fit', parent: 'stator', child: 'end_cap_b', anchor: [30, 0, 40] },
      // the electromagnetic interface IS the motor joint
      { type: 'motor', parent: 'stator', child: 'shaft', anchor: [0, 0, 40], axis: [1, 0, 0], rated_torque: 0.12, rpm: 240 },
      { type: 'press_fit', parent: 'shaft', child: 'rotor_core', anchor: [0, 0, 40] },
      { type: 'glue', parent: 'rotor_core', child: 'windings', anchor: [0, 0, 51] },
      { type: 'press_fit', parent: 'shaft', child: 'commutator', anchor: [-25, 0, 40] },
      { type: 'press_fit', parent: 'shaft', child: 'pulley', anchor: [48, 0, 40] },
    ],
    loads: [],
  },

  // The forge/ demo, alive: hinge oscillates, servo horn actuates.
  'Servo Hatch': {
    name: 'Servo-actuated hatch',
    gravity: true,
    parts: [
      { id: 'plate',   shape: 'box', size: [160, 120, 6], at: [0, 0, -3], material: 'plywood' },
      { id: 'lid',     shape: 'box', size: [60, 50, 6],   at: [0, -15, -3], material: 'plywood' },
      { id: 'bracket', shape: 'box', size: [40, 3, 35],   at: [0, -46.5, 17.5], material: 'aluminum' },
      { id: 'servo',   shape: 'box', size: [23, 22.7, 12.4], at: [0, -55, 20], material: 'abs', color: '#2a6fd6' },
      { id: 'horn',    shape: 'box', size: [4, 2, 18],    at: [5.75, -37, 12], material: 'nylon' },
    ],
    joints: [
      { type: 'screw', parent: 'plate', child: 'bracket', anchor: [0, -54, 0], count: 2, size: 'M3' },
      { type: 'screw', parent: 'bracket', child: 'servo', anchor: [0, -48, 20], count: 2, size: 'M2.5' },
      { type: 'hinge', parent: 'plate', child: 'lid', anchor: [0, 10, 0], axis: [1, 0, 0], limits: [0, 55] },
      { type: 'motor', parent: 'servo', child: 'horn', anchor: [5.75, -38.5, 20], axis: [0, 1, 0], rated_torque: 0.176, rpm: 60, limits: [-35, 35] },
    ],
    loads: [],
  },

  // Stress showcase: a 2-DOF arm holding a payload. The long upper arm
  // glows hot near the shoulder; try raising the payload until joints fail.
  'Robot Arm': {
    name: '2-DOF robot arm with payload',
    gravity: true,
    parts: [
      { id: 'base',      shape: 'cylinder', radius: 45, height: 12, at: [0, 0, 6], material: 'steel' },
      { id: 'column',    shape: 'cylinder', radius: 16, height: 90, at: [0, 0, 57], material: 'steel' },
      { id: 'shoulder',  shape: 'box', size: [40, 36, 40], at: [0, 0, 122], material: 'aluminum' },
      { id: 'upper_arm', shape: 'box', size: [200, 24, 14], at: [110, 0, 122], material: 'aluminum' },
      { id: 'elbow',     shape: 'cylinder', radius: 14, height: 30, at: [210, 0, 122], rotate: [90, 0, 0], material: 'aluminum' },
      { id: 'forearm',   shape: 'box', size: [150, 18, 10], at: [285, 0, 122], material: 'aluminum' },
      { id: 'gripper',   shape: 'box', size: [24, 30, 26], at: [372, 0, 122], material: 'abs' },
    ],
    joints: [
      { type: 'screw', parent: 'base', child: 'column', anchor: [0, 0, 12], count: 4, size: 'M5' },
      { type: 'screw', parent: 'column', child: 'shoulder', anchor: [0, 0, 102], count: 4, size: 'M5' },
      { type: 'motor', parent: 'shoulder', child: 'upper_arm', anchor: [10, 0, 122], axis: [0, 1, 0], rated_torque: 9.0, rpm: 20, limits: [-18, 14] },
      { type: 'motor', parent: 'elbow', child: 'forearm', anchor: [210, 0, 122], axis: [0, 1, 0], rated_torque: 2.5, rpm: 30, limits: [-25, 25] },
      { type: 'screw', parent: 'upper_arm', child: 'elbow', anchor: [210, 0, 122], count: 2, size: 'M4' },
      { type: 'glue', parent: 'forearm', child: 'gripper', anchor: [360, 0, 122] },
    ],
    loads: [
      { part: 'gripper', force: [0, 0, -12], label: '12 N payload' },
    ],
  },
};
