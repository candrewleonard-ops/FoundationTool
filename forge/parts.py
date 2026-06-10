"""Parametric part builders.

Every part is generated at the origin from DesignParams and positioned
later by the assembly. Each builder returns a build123d solid backed by
the OpenCascade B-Rep kernel, so exports are true manufacturable
geometry (STEP/STL), not meshes approximated from a picture.
"""

from build123d import (
    Axis,
    Box,
    Cylinder,
    Pos,
    RegularPolygon,
    Rot,
    extrude,
    fillet,
)

from .params import DesignParams


def make_base_plate(p: DesignParams):
    """Plywood base plate: rounded corners, 4 mounting holes, hatch cutout."""
    plate = Box(p.plate_length, p.plate_width, p.plate_thickness)
    plate = fillet(plate.edges().filter_by(Axis.Z), p.plate_corner_fillet)
    plate -= Pos(0, p.lid_center_y, 0) * Box(
        p.hatch_length, p.hatch_width, p.plate_thickness + 2
    )
    hx = p.plate_length / 2 - p.corner_hole_inset
    hy = p.plate_width / 2 - p.corner_hole_inset
    for sx in (1, -1):
        for sy in (1, -1):
            plate -= Pos(sx * hx, sy * hy, 0) * Cylinder(
                p.corner_hole_d / 2, p.plate_thickness + 2
            )
    # shift so the plate's TOP surface is z=0 (assembly datum)
    return Pos(0, 0, -p.plate_thickness / 2) * plate


def make_hatch_lid(p: DesignParams):
    """Plywood lid sized to drop into the plate cutout."""
    lid = Box(p.lid_length, p.lid_width, p.plate_thickness)
    lid = fillet(lid.edges().filter_by(Axis.Z), 2.0)
    return Pos(0, 0, -p.plate_thickness / 2) * lid


def make_servo(p: DesignParams):
    """SG90-class micro servo envelope, output shaft along +Y.

    Built lying on its side: long axis along X, mounting flange in the
    XZ plane, shaft/boss/horn pointing +Y. Origin = body center.
    """
    body = Box(p.servo_body_l, p.servo_body_h, p.servo_body_w)
    flange_y = -p.servo_body_h / 2 + p.servo_flange_z + p.servo_flange_t / 2
    flange = Pos(0, flange_y, 0) * Box(
        p.servo_flange_l, p.servo_flange_t, p.servo_body_w
    )
    for sx in (1, -1):
        flange -= Pos(sx * p.servo_hole_spacing / 2, flange_y, 0) * Rot(
            90, 0, 0
        ) * Cylinder(p.servo_screw_r + 0.1, p.servo_flange_t + 2)
    servo = body + flange
    shaft_x = p.servo_body_l / 2 - p.servo_shaft_end_offset
    front = p.servo_body_h / 2
    boss = Pos(shaft_x, front + p.servo_boss_h / 2, 0) * Rot(90, 0, 0) * Cylinder(
        p.servo_boss_r, p.servo_boss_h
    )
    shaft = Pos(
        shaft_x, front + p.servo_boss_h + p.servo_shaft_h / 2, 0
    ) * Rot(90, 0, 0) * Cylinder(p.servo_shaft_r, p.servo_shaft_h)
    return servo + boss + shaft


def make_servo_horn(p: DesignParams):
    """Single-arm horn on the servo shaft, arm pointing -Z (toward the lid)."""
    hub = Rot(90, 0, 0) * Cylinder(3.5, p.horn_t)
    arm = Pos(0, 0, -p.horn_len / 2) * Box(p.horn_w, p.horn_t, p.horn_len)
    horn = hub + arm
    horn -= Rot(90, 0, 0) * Cylinder(1.0, p.horn_t + 2)
    return horn


def make_servo_bracket(p: DesignParams):
    """Aluminium L-bracket: vertical wall with servo window + foot flange."""
    wall = Pos(0, p.bracket_t / 2, p.bracket_h / 2) * Box(
        p.bracket_w, p.bracket_t, p.bracket_h
    )
    window_w = p.servo_body_l + p.bracket_window_clear
    window_h = p.servo_body_w + p.bracket_window_clear
    win_z = p.bracket_h / 2 + 2.5  # window center height = servo axis height
    wall -= Pos(0, p.bracket_t / 2, win_z) * Box(
        window_w, p.bracket_t + 2, window_h
    )
    for sx in (1, -1):
        wall -= Pos(sx * p.servo_hole_spacing / 2, p.bracket_t / 2, win_z) * Rot(
            90, 0, 0
        ) * Cylinder(p.servo_screw_r + 0.1, p.bracket_t + 2)
    foot = Pos(0, -p.bracket_foot / 2, p.bracket_t / 2) * Box(
        p.bracket_w, p.bracket_foot, p.bracket_t
    )
    for sx in (1, -1):
        foot -= Pos(sx * (p.bracket_w / 2 - 6), -p.bracket_foot / 2, p.bracket_t / 2) * Cylinder(
            p.m3_shaft_r + 0.2, p.bracket_t + 2
        )
    return wall + foot


def make_hinge_leaf(p: DesignParams, knuckle_slots):
    """One hinge leaf: flat plate + knuckles along the y=0 edge.

    knuckle_slots: indices (0..4) of the 5 equal segments along the
    hinge axis that this leaf's knuckles occupy. Pin axis is at
    (y=0, z=knuckle_r); leaf plate lies on z=0..t for y >= 0.
    """
    seg = p.hinge_leaf_l / 5
    leaf = Pos(0, p.hinge_leaf_w / 2, p.hinge_leaf_t / 2) * Box(
        p.hinge_leaf_l, p.hinge_leaf_w, p.hinge_leaf_t
    )
    for i in knuckle_slots:
        cx = -p.hinge_leaf_l / 2 + seg * (i + 0.5)
        leaf += Pos(cx, 0, p.hinge_knuckle_r) * Rot(0, 90, 0) * Cylinder(
            p.hinge_knuckle_r, seg - 0.4
        )
    # pin bore through the knuckles
    leaf -= Pos(0, 0, p.hinge_knuckle_r) * Rot(0, 90, 0) * Cylinder(
        p.hinge_pin_r + 0.1, p.hinge_leaf_l + 2
    )
    # screw holes
    for sx in (1, -1):
        leaf -= Pos(
            sx * p.hinge_screw_inset, p.hinge_leaf_w * 0.6, p.hinge_leaf_t / 2
        ) * Cylinder(p.wood_screw_r + 0.2, p.hinge_leaf_t + 2)
    return leaf


def make_hinge_pin(p: DesignParams):
    """Steel hinge pin, axis along X."""
    return Rot(0, 90, 0) * Cylinder(p.hinge_pin_r, p.hinge_leaf_l + 3)


def _hex_bolt(shaft_r, shaft_len, head_r, head_h):
    """Hex-head bolt: head z=0..head_h, shaft hanging down -Z."""
    head = extrude(RegularPolygon(head_r, 6), head_h)
    shaft = Pos(0, 0, -shaft_len / 2) * Cylinder(shaft_r, shaft_len)
    return head + shaft


def make_m3_bolt(p: DesignParams):
    return _hex_bolt(p.m3_shaft_r, p.m3_len, p.m3_head_r, p.m3_head_h)


def make_m3_nut(p: DesignParams):
    nut = extrude(RegularPolygon(p.m3_nut_r, 6), p.m3_nut_h)
    nut -= Pos(0, 0, p.m3_nut_h / 2) * Cylinder(p.m3_shaft_r + 0.1, p.m3_nut_h + 2)
    return nut


def make_servo_screw(p: DesignParams):
    """M2.5 pan-head servo screw, head z=0..1.6, shaft down -Z."""
    head = Cylinder(2.2, 1.6)
    head = Pos(0, 0, 0.8) * head
    shaft = Pos(0, 0, -p.servo_screw_len / 2) * Cylinder(
        p.servo_screw_r, p.servo_screw_len
    )
    return head + shaft


def make_wood_screw(p: DesignParams):
    """Small pan-head wood screw for the hinge leaves."""
    head = Pos(0, 0, 0.7) * Cylinder(2.6, 1.4)
    shaft = Pos(0, 0, -p.wood_screw_len / 2) * Cylinder(
        p.wood_screw_r, p.wood_screw_len
    )
    return head + shaft
