"""Programmatic assembly: places every part instance in world space.

Each instance records its placed solid, an explode vector (for the
exploded-view render), and which catalog entry it belongs to. All
positions are derived from DesignParams, so changing a parameter
re-derives the whole layout.
"""

from dataclasses import dataclass, field

from build123d import Pos, Rot

from . import parts
from .params import DesignParams

# key -> (display name, material, BOM note)
CATALOG = {
    "base_plate": ("Base plate", "Plywood 6 mm", "CNC route or jigsaw; 4x M4 mounting holes"),
    "hatch_lid": ("Hatch lid", "Plywood 6 mm", "Drops into plate cutout, 1 mm clearance/side"),
    "servo_bracket": ("Servo bracket", "Aluminium 3 mm", "Bend or machine; window fits SG90 body"),
    "hinge_leaf": ("Hinge leaf", "Steel 1.5 mm", "Butt hinge half, 5-knuckle pattern"),
    "hinge_pin": ("Hinge pin", "Steel rod", "1.2 mm dia, light press fit"),
    "servo": ("SG90 micro servo", "Purchased", "9 g hobby servo, 4.8-6 V supply"),
    "servo_horn": ("Servo horn", "Nylon (with servo)", "Single arm, actuates the lid"),
    "m3_bolt": ("M3x14 hex bolt", "Steel, zinc", "Bracket foot to plate"),
    "m3_nut": ("M3 hex nut", "Steel, zinc", "Under plate"),
    "servo_screw": ("M2.5x8 screw", "Steel", "Servo flange to bracket wall"),
    "wood_screw": ("No.4 x 6 wood screw", "Steel", "Hinge leaves to plate/lid"),
}

COLORS = {
    "base_plate": "#C8A165",
    "hatch_lid": "#D9B97E",
    "servo_bracket": "#9AA3AD",
    "hinge_leaf": "#B08D57",
    "hinge_pin": "#8A8A8A",
    "servo": "#2A6FD6",
    "servo_horn": "#F2F2F2",
    "m3_bolt": "#4A4F55",
    "m3_nut": "#4A4F55",
    "servo_screw": "#3B3F44",
    "wood_screw": "#5A5247",
}


@dataclass
class Instance:
    key: str
    solid: object
    explode: tuple = field(default=(0.0, 0.0, 0.0))

    @property
    def color(self) -> str:
        return COLORS[self.key]


def build_assembly(p: DesignParams) -> list[Instance]:
    inst: list[Instance] = []

    # --- wood ---------------------------------------------------------
    inst.append(Instance("base_plate", parts.make_base_plate(p)))
    inst.append(
        Instance(
            "hatch_lid",
            Pos(0, p.lid_center_y, 0) * parts.make_hatch_lid(p),
            explode=(0, 0, 22),
        )
    )

    # --- hinge along the lid's back edge ------------------------------
    hy = p.lid_back_y
    leaf_plate = parts.make_hinge_leaf(p, knuckle_slots=(0, 2, 4))
    leaf_lid = parts.make_hinge_leaf(p, knuckle_slots=(1, 3))
    inst.append(Instance("hinge_leaf", Pos(0, hy, 0) * leaf_plate, explode=(0, 0, 45)))
    inst.append(
        Instance("hinge_leaf", Pos(0, hy, 0) * Rot(0, 0, 180) * leaf_lid, explode=(0, 0, 45))
    )
    inst.append(
        Instance(
            "hinge_pin",
            Pos(0, hy, p.hinge_knuckle_r) * parts.make_hinge_pin(p),
            explode=(0, 0, 62),
        )
    )
    screw_y = p.hinge_leaf_w * 0.6
    for sy, ydir in ((screw_y, 1), (-screw_y, -1)):
        for sx in (1, -1):
            inst.append(
                Instance(
                    "wood_screw",
                    Pos(sx * p.hinge_screw_inset, hy + sy, p.hinge_leaf_t)
                    * parts.make_wood_screw(p),
                    explode=(0, 0, 80),
                )
            )

    # --- servo bracket on the plate, in front of the lid ---------------
    wall_y = p.bracket_wall_y
    inst.append(
        Instance("servo_bracket", Pos(0, wall_y, 0) * parts.make_servo_bracket(p), explode=(0, -30, 0))
    )
    foot_hole_x = p.bracket_w / 2 - 6
    for sx in (1, -1):
        inst.append(
            Instance(
                "m3_bolt",
                Pos(sx * foot_hole_x, wall_y - p.bracket_foot / 2, p.bracket_t)
                * parts.make_m3_bolt(p),
                explode=(0, -30, 32),
            )
        )
        inst.append(
            Instance(
                "m3_nut",
                Pos(
                    sx * foot_hole_x,
                    wall_y - p.bracket_foot / 2,
                    -p.plate_thickness - p.m3_nut_h,
                )
                * parts.make_m3_nut(p),
                explode=(0, -30, -28),
            )
        )

    # --- servo through the bracket window ------------------------------
    axis_z = p.bracket_h / 2 + 2.5  # servo/window center height
    # flange front face sits against the wall's back face (y = wall_y)
    flange_front_local = -p.servo_body_h / 2 + p.servo_flange_z + p.servo_flange_t
    servo_y = wall_y - flange_front_local
    inst.append(
        Instance("servo", Pos(0, servo_y, axis_z) * parts.make_servo(p), explode=(0, -62, 10))
    )
    for sx in (1, -1):
        inst.append(
            Instance(
                "servo_screw",
                Pos(
                    sx * p.servo_hole_spacing / 2,
                    servo_y + flange_front_local - p.servo_flange_t,
                    axis_z,
                )
                * Rot(90, 0, 0)
                * parts.make_servo_screw(p),
                explode=(0, -95, 10),
            )
        )

    # --- horn on the shaft, arm hanging over the lid edge ---------------
    shaft_x = p.servo_body_l / 2 - p.servo_shaft_end_offset
    shaft_tip_y = (
        servo_y + p.servo_body_h / 2 + p.servo_boss_h + p.servo_shaft_h
    )
    inst.append(
        Instance(
            "servo_horn",
            Pos(shaft_x, shaft_tip_y + p.horn_t / 2, axis_z) * parts.make_servo_horn(p),
            explode=(0, -95, -15),
        )
    )

    return inst
