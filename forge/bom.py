"""Bill of materials, derived from the placed assembly.

Quantities are counted from actual instances and dimensions are
measured from the real geometry's bounding box — the BOM can never
drift out of sync with the model.
"""

from .assembly import CATALOG, Instance


def build_bom(instances: list[Instance]) -> list[dict]:
    rows: dict[str, dict] = {}
    order: list[str] = []
    for it in instances:
        if it.key not in rows:
            name, material, note = CATALOG[it.key]
            bb = it.solid.bounding_box()
            dims = " x ".join(
                f"{d:.1f}"
                for d in sorted(
                    (bb.size.X, bb.size.Y, bb.size.Z), reverse=True
                )
            )
            rows[it.key] = {
                "key": it.key,
                "name": name,
                "qty": 0,
                "material": material,
                "dims": dims,
                "note": note,
            }
            order.append(it.key)
        rows[it.key]["qty"] += 1
    return [rows[k] for k in order]
