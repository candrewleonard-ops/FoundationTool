"""Single source of truth for every dimension in the design.

Change a value here (or override via CLI flags in build.py) and the
entire assembly — geometry, exports, renders, BOM, report — regenerates
to match. All units are millimetres.
"""

from dataclasses import dataclass


@dataclass
class DesignParams:
    # Base plate (plywood)
    plate_length: float = 160.0     # X
    plate_width: float = 120.0      # Y
    plate_thickness: float = 6.0    # Z
    plate_corner_fillet: float = 8.0
    corner_hole_d: float = 4.5
    corner_hole_inset: float = 9.0

    # Hatch lid (plywood, sits inside a cutout in the plate)
    lid_length: float = 60.0        # X
    lid_width: float = 50.0         # Y
    lid_clearance: float = 1.0      # gap per side between lid and cutout
    lid_center_y: float = -15.0     # cutout position on the plate

    # SG90-class micro servo (purchased part, modelled as envelope)
    servo_body_l: float = 23.0
    servo_body_w: float = 12.4
    servo_body_h: float = 22.7
    servo_flange_l: float = 32.4
    servo_flange_t: float = 2.5
    servo_flange_z: float = 15.9    # flange bottom above servo underside
    servo_hole_spacing: float = 28.0
    servo_shaft_end_offset: float = 5.75  # output shaft offset from body end
    servo_boss_r: float = 5.9
    servo_boss_h: float = 4.0
    servo_shaft_r: float = 2.35
    servo_shaft_h: float = 3.2
    horn_len: float = 18.0
    horn_w: float = 4.0
    horn_t: float = 1.8

    # Servo bracket (aluminium L-bracket with servo window)
    bracket_w: float = 40.0         # X
    bracket_t: float = 3.0          # wall / foot thickness
    bracket_h: float = 35.0         # wall height
    bracket_foot: float = 12.0      # foot depth (Y)
    bracket_window_clear: float = 0.4  # clearance around servo body
    bracket_wall_y: float = -48.0   # back face of the wall

    # Hinge (steel butt hinge: two leaves + pin)
    hinge_leaf_l: float = 30.0      # along the hinge axis (X)
    hinge_leaf_w: float = 16.0      # away from the axis (Y)
    hinge_leaf_t: float = 1.5
    hinge_knuckle_r: float = 2.0
    hinge_pin_r: float = 1.2
    hinge_screw_inset: float = 10.0

    # Fasteners
    m3_shaft_r: float = 1.5
    m3_head_r: float = 2.9
    m3_head_h: float = 2.0
    m3_len: float = 14.0            # bracket-to-plate bolts
    m3_nut_r: float = 3.2           # across-corners
    m3_nut_h: float = 2.4
    servo_screw_r: float = 1.25     # M2.5 servo screws
    servo_screw_len: float = 8.0
    wood_screw_r: float = 1.4       # hinge wood screws
    wood_screw_len: float = 6.0

    # Derived helpers -------------------------------------------------
    @property
    def hatch_length(self) -> float:
        return self.lid_length + 2 * self.lid_clearance

    @property
    def hatch_width(self) -> float:
        return self.lid_width + 2 * self.lid_clearance

    @property
    def lid_back_y(self) -> float:
        """Y of the lid's hinged edge."""
        return self.lid_center_y + self.lid_width / 2
