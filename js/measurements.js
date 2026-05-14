// FoundationTool — derived measurements and live calculations.
// Hooks the measurement form: computes joist count, perimeter, band length,
// and ensures the form-only inputs round-trip through state.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  function derive() {
    const m = FT.state.getPath('measure');
    const L = num(m.length);
    const W = num(m.width);

    let perimeter = null;
    let area = num(m.areaSqft);
    if (L && W) {
      // Treat rectangles exactly. For non-rectangles, treat L+W as bounding
      // box and bump perimeter by 20% as a reasonable rough adjustment.
      perimeter = 2 * (L + W);
      if (m.shape !== 'rectangle') perimeter *= 1.2;
      if (!area) area = L * W * (m.shape === 'rectangle' ? 1 : 0.85);
    }

    // Joist count auto-calc: dimension perpendicular to joist run divided by
    // spacing (in feet), plus one for the closing joist.
    const spacingFt = num(m.joistSpacing) / 12;
    let joistCount = num(m.joistCount);
    let joistLength = num(m.joistLength);

    if (L && W && spacingFt > 0) {
      let perpDim;
      if (m.joistDirection === 'along_length') {
        // joists run the long way; they're laid across the width
        perpDim = W;
        if (!joistLength) joistLength = L;
      } else {
        perpDim = L;
        if (!joistLength) joistLength = W;
      }
      if (!joistCount) joistCount = Math.floor(perpDim / spacingFt) + 1;
    }

    return {
      perimeterFt: perimeter,
      areaSqft: area,
      joistCount: joistCount || 0,
      joistLengthFt: joistLength || 0,
      spacingFt
    };
  }

  function refresh() {
    const d = derive();
    const perEl = document.getElementById('calc-perimeter');
    const bandEl = document.getElementById('calc-band-length');
    if (perEl) perEl.textContent = d.perimeterFt ? `${d.perimeterFt.toFixed(1)} ft` : '—';
    if (bandEl) {
      const withWaste = d.perimeterFt ? d.perimeterFt * 1.1 : null;
      bandEl.textContent = withWaste ? `${withWaste.toFixed(1)} ft (incl. waste)` : '—';
    }
  }

  function num(v) {
    if (v === '' || v == null) return 0;
    const n = +v;
    return isFinite(n) ? n : 0;
  }

  FT.measurements = { derive, refresh };
})();
