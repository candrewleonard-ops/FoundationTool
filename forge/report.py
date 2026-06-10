"""PDF engineering report: renders, exploded view, BOM, per-part sheets."""

from dataclasses import asdict
from datetime import date

from fpdf import FPDF

from .params import DesignParams

MARGIN = 12
PAGE_W = 210  # A4 mm


class Report(FPDF):
    def header(self):
        if self.page_no() == 1:
            return
        self.set_font("helvetica", "I", 8)
        self.set_text_color(130)
        self.cell(0, 6, "FoundationForge - Servo-Actuated Hatch Assembly", align="L")
        self.cell(0, 6, f"Page {self.page_no()}", align="R")
        self.ln(10)
        self.set_text_color(0)

    def h1(self, text):
        self.set_font("helvetica", "B", 20)
        self.cell(0, 12, text, new_x="LMARGIN", new_y="NEXT")
        self.ln(2)

    def h2(self, text):
        self.set_font("helvetica", "B", 13)
        self.cell(0, 9, text, new_x="LMARGIN", new_y="NEXT")
        self.ln(1)

    def body_text(self, text):
        self.set_font("helvetica", "", 10)
        self.multi_cell(0, 5.2, text)
        self.ln(2)

    def image_centered(self, path, w):
        x = (PAGE_W - w) / 2
        self.image(path, x=x, w=w)


def write_report(path, params: DesignParams, bom_rows, renders, part_pages):
    """renders: dict of view-name -> png path.
    part_pages: list of (name, qty, material, dims, note, png path)."""
    pdf = Report(format="A4")
    pdf.set_margins(MARGIN, MARGIN)
    pdf.set_auto_page_break(True, margin=14)

    # --- cover ---------------------------------------------------------
    pdf.add_page()
    pdf.ln(8)
    pdf.set_font("helvetica", "B", 26)
    pdf.cell(0, 14, "Servo-Actuated Hatch Assembly", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("helvetica", "", 13)
    pdf.set_text_color(90)
    pdf.cell(0, 8, "FoundationForge parametric build report", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 8, f"Generated {date.today().isoformat()} - all dimensions in mm",
             new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(0)
    pdf.ln(4)
    pdf.image_centered(renders["assembly_iso"], 150)
    pdf.ln(4)
    pdf.body_text(
        "Every part in this document was generated from parametric Python code "
        "running on a B-Rep CAD kernel (build123d / OpenCascade). The assembly, "
        "the renders, the bill of materials and the STEP/STL manufacturing files "
        "are all derived from one parameter set: change a dimension and rebuild, "
        "and every artifact regenerates consistently."
    )

    # --- key parameters --------------------------------------------------
    pdf.h2("Key parameters")
    pdf.set_font("helvetica", "", 9)
    shown = [
        ("plate_length", "Plate length"), ("plate_width", "Plate width"),
        ("plate_thickness", "Plate thickness"), ("lid_length", "Lid length"),
        ("lid_width", "Lid width"), ("bracket_h", "Bracket height"),
        ("hinge_leaf_l", "Hinge length"), ("servo_body_l", "Servo body length"),
    ]
    p = asdict(params)
    col_w = (PAGE_W - 2 * MARGIN) / 2
    for i in range(0, len(shown), 2):
        for key, label in shown[i:i + 2]:
            pdf.cell(col_w * 0.62, 6, label, border="B")
            pdf.cell(col_w * 0.38, 6, f"{p[key]:g} mm", border="B", align="R")
        pdf.ln(6)

    # --- assembly views ---------------------------------------------------
    pdf.add_page()
    pdf.h1("Assembled views")
    pdf.image_centered(renders["assembly_iso"], 160)
    pdf.ln(2)
    half = (PAGE_W - 2 * MARGIN - 6) / 2
    y = pdf.get_y()
    pdf.image(renders["assembly_top"], x=MARGIN, y=y, w=half)
    pdf.image(renders["assembly_front"], x=MARGIN + half + 6, y=y, w=half)

    # --- exploded view ------------------------------------------------------
    pdf.add_page()
    pdf.h1("Exploded view")
    pdf.image_centered(renders["exploded"], 178)
    pdf.body_text(
        "Explode offsets are stored per instance in the assembly definition, "
        "so the exploded view stays correct as the design is restructured."
    )

    # --- BOM -----------------------------------------------------------------
    pdf.add_page()
    pdf.h1("Bill of materials")
    widths = [9, 40, 11, 30, 42, 54]
    headers = ["#", "Part", "Qty", "Material", "Envelope (mm)", "Notes"]
    pdf.set_font("helvetica", "B", 9)
    pdf.set_fill_color(235)
    for w, h in zip(widths, headers):
        pdf.cell(w, 7, h, border=1, fill=True)
    pdf.ln(7)
    pdf.set_font("helvetica", "", 8.5)
    for i, row in enumerate(bom_rows, 1):
        cells = [str(i), row["name"], str(row["qty"]), row["material"],
                 row["dims"], row["note"]]
        for w, c in zip(widths, cells):
            pdf.cell(w, 6.5, c, border=1)
        pdf.ln(6.5)
    total = sum(r["qty"] for r in bom_rows)
    pdf.ln(3)
    pdf.set_font("helvetica", "I", 9)
    pdf.cell(0, 6, f"{len(bom_rows)} unique parts, {total} components total.",
             new_x="LMARGIN", new_y="NEXT")

    # --- per-part sheets -------------------------------------------------------
    for name, qty, material, dims, note, png in part_pages:
        pdf.add_page()
        pdf.h1(name)
        pdf.set_font("helvetica", "", 10)
        pdf.cell(0, 6, f"Quantity: {qty}     Material: {material}     "
                       f"Envelope: {dims} mm", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(3)
        pdf.image_centered(png, 130)
        pdf.ln(3)
        pdf.body_text(note)

    pdf.output(path)
