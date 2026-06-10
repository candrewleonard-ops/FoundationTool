# Forge Studio — AI blueprint → 3D assembly → physics & stress

A self-contained web app. Paste a JSON blueprint (written by you or by
an AI like Claude), and the app:

1. **Validates** it against the schema and binding rules
2. **Assembles** it into a 3D scene — every rotating joint becomes a real
   pivot, so the mechanism moves the way the physical one would
3. **Computes** mass properties from the actual geometry and material
   densities
4. **Checks every bond**: glue, weld, press-fit, screws, hinges, motors —
   carried load vs. binding capacity, with pass/warn/fail bars
5. **Budgets every motor**: worst-case gravity + payload torque vs. rated
   torque; under-powered motors visibly stall and shudder
6. **Paints stress** on the model (beam bending + shaft torsion estimate,
   blue → red toward material yield) — labelled honestly as a first-order
   estimate, not FEA
7. **Animates** it: spinning motors, oscillating hinges, exploded view slider

## Run

Modules need an HTTP server (not file://):

```bash
cd studio
python3 -m http.server 8000
# open http://localhost:8000
```

## Examples included

- **DC Motor** — a brushed motor assembled part by part from binding
  rules (pressed rotor, glued magnets, screwed end brackets), spinning
- **Servo Hatch** — the `forge/` CAD demo brought to life with an
  oscillating hinge and servo horn
- **Robot Arm** — 2-DOF arm holding a payload: torque margins in the
  warning zone and a stress gradient along the arm

## Blueprint schema (what an AI should emit)

```jsonc
{
  "name": "My machine",
  "gravity": true,
  "parts": [
    { "id": "base", "shape": "box", "size": [100, 60, 8],
      "at": [0, 0, 4], "rotate": [0, 0, 0], "material": "aluminum" }
    // shapes: box, cylinder, tube, cone, sphere
    // materials: steel, aluminum, plywood, abs, nylon, copper, magnet, brass
  ],
  "joints": [
    { "type": "screw", "parent": "base", "child": "post",
      "anchor": [0, 0, 8], "count": 4, "size": "M3" },
    { "type": "motor", "parent": "post", "child": "arm",
      "anchor": [0, 0, 60], "axis": [0, 1, 0],
      "rated_torque": 1.2, "rpm": 30, "limits": [-20, 20] }
    // types: glue, weld, press_fit, screw, hinge, motor
  ],
  "loads": [ { "part": "arm", "force": [0, 0, -10], "label": "1 kg payload" } ]
}
```

Units: mm, newtons, N·m. Z is up. The assembly must be a tree (each part
is the child of at most one joint; parts with no parent are grounded).

## Engine test (headless, no browser)

```bash
cd studio && npm install three@0.160.0 && node test-engine.mjs
```
