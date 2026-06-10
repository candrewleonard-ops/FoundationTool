# FoundationForge — code-defined CAD pipeline

Parametric Python → real B-Rep geometry (build123d / OpenCascade) →
STEP/STL manufacturing files → shaded renders → BOM → PDF report.

```bash
pip install -r forge/requirements.txt
python3 -m forge.build                      # default design
python3 -m forge.build --plate-length 220 --lid-width 70   # restructure
```

Everything in `forge/output/` (renders, BOM, report.pdf, STEP/STL) is
generated from one parameter set in `forge/params.py`.

See `studio/` for the interactive blueprint → assembly → physics app.
