"""Pipeline orchestrator: spec -> geometry -> exports -> renders -> report.

    python3 -m forge.build [--out DIR] [--plate-length MM] ...

Each stage consumes the previous stage's real output; nothing is drawn
or written that the geometry kernel didn't actually build.
"""

import argparse
import copy
import json
import time
from dataclasses import asdict
from pathlib import Path

from build123d import Compound, export_step, export_stl

from . import parts as part_builders
from .assembly import CATALOG, build_assembly
from .bom import build_bom
from .params import DesignParams
from .render import instance_meshes, render_meshes, tessellate
from .report import write_report

PART_MAKERS = {
    "base_plate": part_builders.make_base_plate,
    "hatch_lid": part_builders.make_hatch_lid,
    "servo_bracket": part_builders.make_servo_bracket,
    "hinge_leaf": lambda p: part_builders.make_hinge_leaf(p, (0, 2, 4)),
    "hinge_pin": part_builders.make_hinge_pin,
    "servo": part_builders.make_servo,
    "servo_horn": part_builders.make_servo_horn,
    "m3_bolt": part_builders.make_m3_bolt,
    "m3_nut": part_builders.make_m3_nut,
    "servo_screw": part_builders.make_servo_screw,
    "wood_screw": part_builders.make_wood_screw,
}


def parse_args():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="forge/output")
    defaults = DesignParams()
    for name in ("plate_length", "plate_width", "plate_thickness",
                 "lid_length", "lid_width", "bracket_h", "hinge_leaf_l"):
        ap.add_argument(f"--{name.replace('_', '-')}", type=float,
                        default=getattr(defaults, name))
    args = ap.parse_args()
    params = DesignParams(**{
        k: getattr(args, k) for k in vars(args) if k != "out"
    })
    return params, Path(args.out)


def main():
    params, out = parse_args()
    t0 = time.time()
    for sub in ("step", "stl", "png"):
        (out / sub).mkdir(parents=True, exist_ok=True)

    print("[1/6] Building parametric geometry on the CAD kernel...")
    instances = build_assembly(params)
    print(f"      {len(instances)} component instances built")

    print("[2/6] Exporting manufacturing files (STEP + STL)...")
    solids = [copy.copy(it.solid) for it in instances]
    export_step(Compound(children=solids), str(out / "step" / "assembly.step"))
    for key, maker in PART_MAKERS.items():
        export_stl(maker(params), str(out / "stl" / f"{key}.stl"))

    print("[3/6] Rendering assembly views...")
    meshes = instance_meshes(instances)
    renders = {
        "assembly_iso": str(out / "png" / "assembly_iso.png"),
        "assembly_top": str(out / "png" / "assembly_top.png"),
        "assembly_front": str(out / "png" / "assembly_front.png"),
        "exploded": str(out / "png" / "assembly_exploded.png"),
    }
    render_meshes(meshes, renders["assembly_iso"], elev=28, azim=-55)
    render_meshes(meshes, renders["assembly_top"], elev=88, azim=-90)
    render_meshes(meshes, renders["assembly_front"], elev=4, azim=-90)
    render_meshes(instance_meshes(instances, explode_scale=1.0),
                  renders["exploded"], elev=22, azim=-55)

    print("[4/6] Deriving bill of materials from geometry...")
    bom_rows = build_bom(instances)

    print("[5/6] Rendering per-part sheets...")
    part_pages = []
    qty = {r["key"]: r["qty"] for r in bom_rows}
    dims = {r["key"]: r["dims"] for r in bom_rows}
    for key, maker in PART_MAKERS.items():
        png = str(out / "png" / f"part_{key}.png")
        v, f = tessellate(maker(params))
        from .assembly import COLORS
        render_meshes([(v, f, COLORS[key])], png, elev=24, azim=-50)
        name, material, note = CATALOG[key]
        part_pages.append((name, qty[key], material, dims[key], note, png))

    print("[6/6] Writing PDF report...")
    write_report(str(out / "report.pdf"), params, bom_rows, renders, part_pages)
    (out / "params.json").write_text(json.dumps(asdict(params), indent=2))

    print(f"Done in {time.time() - t0:.1f}s -> {out}/report.pdf")


if __name__ == "__main__":
    main()
