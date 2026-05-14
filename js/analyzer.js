// FoundationTool — analysis engine.
// Input: state (intake, diagnostics, measurements, level readings).
// Output: a structured analysis with:
//   geometry      — house, joists, sides
//   pierPlan      — existing + recommended piers, with reasons
//   beamPlan      — intermediate beams to break long spans
//   bandPlan      — sections to replace, or full wrap
//   joistActions  — sister/replace/shim per joist
//   findings      — triggered diagnostics
//   takeoff       — material list
//   instructions  — generated step-by-step list (delegated to instructions.js)

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  function run() {
    const s = FT.state.raw;
    const m = s.measure;
    const lev = s.levels;
    const intake = s.intake;
    const derived = FT.measurements.derive();

    const geometry = buildGeometry(m, derived);
    const readings = bucketReadings(lev, geometry);
    const beamPlan = planBeams(m, geometry, readings);
    const pierPlan = planPiers(m, geometry, beamPlan, readings);
    const joistActions = planJoistActions(m, geometry, readings);
    const bandPlan = planBand(m, geometry, FT.diagnosticsModule.getTriggeredFindings(), readings);
    const findings = FT.diagnosticsModule.getTriggeredFindings();
    const takeoff = computeTakeoff(geometry, pierPlan, beamPlan, bandPlan, joistActions, m);

    const analysis = {
      intake,
      geometry,
      readings,
      pierPlan,
      beamPlan,
      bandPlan,
      joistActions,
      findings,
      takeoff,
      summary: FT.diagnosticsModule.computeSummary(),
      derived
    };

    // Instructions module reads from analysis on its own; we don't bake them
    // into analysis state since they're for display only.
    FT.state.setPath('analysis', analysis, { silent: true });
    return analysis;
  }

  // ---------------------------------------------------------------------------
  // Geometry — bounding box, joist positions, sides.
  // ---------------------------------------------------------------------------
  function buildGeometry(m, derived) {
    const L = +m.length || 0;
    const W = +m.width || 0;
    const spacingFt = +m.joistSpacing / 12;
    const joistCount = derived.joistCount || 0;
    const joistLengthFt = derived.joistLengthFt || 0;
    const direction = m.joistDirection;

    // Joist positions: index 1..N at offset from the "starting" wall.
    // If joists run along_length, they span the long axis and are laid across W.
    // If joists run along_width, they span the short axis and are laid across L.
    const joists = [];
    if (joistCount && spacingFt) {
      for (let i = 1; i <= joistCount; i++) {
        const offsetFt = +(spacingFt * (i - 1)).toFixed(3);
        joists.push({
          index: i,
          offsetFt,
          lengthFt: joistLengthFt
        });
      }
    }

    // Sides of the rectangle in wrap order, with length and bearing direction.
    // 'front' = bottom, 'right', 'back' = top, 'left' (standard plan view).
    const sides = [
      { id: 'front', lengthFt: L, x1: 0, y1: 0, x2: L, y2: 0 },
      { id: 'right', lengthFt: W, x1: L, y1: 0, x2: L, y2: W },
      { id: 'back',  lengthFt: L, x1: L, y1: W, x2: 0, y2: W },
      { id: 'left',  lengthFt: W, x1: 0, y1: W, x2: 0, y2: 0 }
    ];

    return {
      L, W,
      direction,
      spacingFt,
      joistCount,
      joistLengthFt,
      joists,
      sides,
      perimeterFt: 2 * (L + W),
      areaSqft: L * W
    };
  }

  // ---------------------------------------------------------------------------
  // Reading buckets — map raw readings to per-joist averages and "problem zones".
  // ---------------------------------------------------------------------------
  function bucketReadings(lev, geometry) {
    const tol = +lev.tolerance || 0.75;
    const crit = +lev.critical || 1.5;

    // Apply benchmark shift.
    const all = FT.levelsModule.collectAll();
    if (!all.length) {
      return { tol, crit, shift: 0, perJoist: {}, slabPoints: [], lowestOverall: null, highestOverall: null, problemJoists: [], criticalJoists: [] };
    }
    const max = Math.max(...all.map(r => r.value));
    const shift = lev.benchmark === 'highest' ? -max : 0;

    const perJoist = {}; // joist -> { stations: [{atFt, value}], min, max, avg, range }
    const slabPoints = [];
    all.forEach(r => {
      const v = r.value + shift;
      if (r.kind === 'joist') {
        if (!perJoist[r.joist]) perJoist[r.joist] = { stations: [], min: Infinity, max: -Infinity };
        perJoist[r.joist].stations.push({ atFt: r.atFt, value: v });
        if (v < perJoist[r.joist].min) perJoist[r.joist].min = v;
        if (v > perJoist[r.joist].max) perJoist[r.joist].max = v;
      } else {
        slabPoints.push({ xFt: r.xFt, yFt: r.yFt, value: v });
      }
    });
    Object.values(perJoist).forEach(j => {
      const vs = j.stations.map(s => s.value);
      j.avg = vs.reduce((a, b) => a + b, 0) / vs.length;
      j.range = j.max - j.min;
    });

    const problemJoists = Object.entries(perJoist)
      .filter(([_, j]) => Math.abs(j.min) >= tol || j.range >= tol)
      .map(([i, j]) => ({ joist: +i, ...j }));
    const criticalJoists = problemJoists.filter(j => Math.abs(j.min) >= crit || j.range >= crit);

    const adjVals = all.map(r => r.value + shift);
    return {
      tol, crit, shift,
      perJoist, slabPoints,
      lowestOverall: Math.min(...adjVals),
      highestOverall: Math.max(...adjVals),
      problemJoists, criticalJoists
    };
  }

  // ---------------------------------------------------------------------------
  // Beam plan — break joists that are over-spanned with intermediate beams.
  // We always run beams perpendicular to the joists.
  // ---------------------------------------------------------------------------
  function planBeams(m, geometry, readings) {
    const beams = [];
    const tbl = FT.joistSpanTable[m.joistSize];
    const maxJoistSpan = tbl ? tbl[m.joistSpacing] : 0;
    const span = geometry.joistLengthFt;

    if (!geometry.joistCount || !span) return beams;

    // Number of supports needed end-to-end:
    //   ceil(span / maxJoistSpan). The two ends are bands; the middle ones
    //   become intermediate beams.
    const supportsNeeded = Math.max(2, Math.ceil(span / maxJoistSpan) + 1);
    const intermediate = Math.max(0, supportsNeeded - 2);

    for (let i = 1; i <= intermediate; i++) {
      const atFt = +(span * (i / (intermediate + 1))).toFixed(2);
      beams.push({
        id: `B${i}`,
        atFtAlongJoist: atFt,
        runDirection: m.joistDirection === 'along_length' ? 'across the width' : 'across the length',
        startJoist: 1,
        endJoist: geometry.joistCount,
        spans: geometry.joistCount,
        lengthFt: m.joistDirection === 'along_length' ? geometry.W : geometry.L,
        sizeKey: m.beamSize,
        sizeLabel: beamLabel(m.beamSize),
        reason: `Breaks the ${span.toFixed(1)} ft joist span (max ${maxJoistSpan.toFixed(1)} ft for ${m.joistSize} @ ${m.joistSpacing}" O.C.)`
      });
    }

    // Add an extra beam under a continuous low strip if 3+ adjacent joists are critical
    const critGroups = clusterAdjacent(readings.criticalJoists.map(j => j.joist));
    critGroups.forEach((grp, idx) => {
      if (grp.length >= 3 && intermediate === 0) {
        // there's no intermediate beam yet — add a "lift" beam at mid-span
        const atFt = +(span / 2).toFixed(2);
        beams.push({
          id: `BL${idx + 1}`,
          atFtAlongJoist: atFt,
          runDirection: m.joistDirection === 'along_length' ? 'across the width' : 'across the length',
          startJoist: grp[0],
          endJoist: grp[grp.length - 1],
          spans: grp.length,
          lengthFt: (grp.length - 1) * geometry.spacingFt,
          sizeKey: m.beamSize,
          sizeLabel: beamLabel(m.beamSize),
          reason: `Lift beam under critical joist cluster (${grp[0]}–${grp[grp.length - 1]})`
        });
      }
    });

    return beams;
  }

  // ---------------------------------------------------------------------------
  // Pier plan — for each beam, lay out piers at <= maxPierSpacing intervals.
  // Also keep "lift-only" piers under specific low joists if the cluster
  // analysis spawned a lift beam.
  // ---------------------------------------------------------------------------
  function planPiers(m, geometry, beamPlan, readings) {
    const maxSpacing = +m.maxPierSpacing || 8;
    const pad = FT.pierFootprint[m.pierType] || FT.pierFootprint.concrete_block;
    const piers = [];

    beamPlan.forEach((beam) => {
      const beamLength = beam.lengthFt;
      const n = Math.max(2, Math.ceil(beamLength / maxSpacing) + 1);
      const spacing = beamLength / (n - 1);
      for (let i = 0; i < n; i++) {
        const distFromStart = +(spacing * i).toFixed(2);
        // Convert station to joist number (closest joist).
        const joistAt = Math.min(geometry.joistCount, Math.max(1,
          Math.round(distFromStart / geometry.spacingFt) + 1
        ));
        const lowReading = (readings.perJoist[joistAt] && readings.perJoist[joistAt].min) ?? null;
        const targetEl = 0; // benchmark
        piers.push({
          id: `${beam.id}-P${i + 1}`,
          beamId: beam.id,
          alongBeamFt: distFromStart,
          atJoistAlongFt: beam.atFtAlongJoist,
          joistNumber: joistAt,
          padW: pad.w, padH: pad.h, padDepth: 12,
          pierTypeKey: m.pierType,
          pierTypeLabel: pad.label,
          referenceEdge: i === 0 ? 'starting' : (i === n - 1 ? 'far' : 'starting'),
          distanceFromEdge: distFromStart,
          targetElevation: targetEl,
          beamDirection: 'across_joists',
          beamSizeLabel: beam.sizeLabel,
          beamStartJoist: beam.startJoist,
          beamEndJoist: beam.endJoist,
          beamSpans: beam.spans,
          lowReading,
          reason: lowReading != null && Math.abs(lowReading) >= readings.tol
            ? `Lift point — joist ${joistAt} reads ${lowReading.toFixed(2)}"`
            : `Layout pier under beam ${beam.id}`
        });
      }
    });

    // If there are no beams (small house), drop perimeter piers under the band
    // at maxSpacing on each side.
    if (!beamPlan.length && geometry.L && geometry.W) {
      geometry.sides.forEach(side => {
        const n = Math.max(2, Math.ceil(side.lengthFt / maxSpacing) + 1);
        const sp = side.lengthFt / (n - 1);
        for (let i = 0; i < n; i++) {
          piers.push({
            id: `${side.id.toUpperCase()}-P${i + 1}`,
            beamId: null,
            side: side.id,
            alongSideFt: +(sp * i).toFixed(2),
            padW: pad.w, padH: pad.h, padDepth: 12,
            pierTypeKey: m.pierType,
            pierTypeLabel: pad.label,
            referenceEdge: 'corner',
            distanceFromEdge: +(sp * i).toFixed(2),
            targetElevation: 0,
            beamSpans: 1,
            reason: `Perimeter pier on ${side.id} side (no intermediate beam needed)`
          });
        }
      });
    }
    return piers;
  }

  // ---------------------------------------------------------------------------
  // Joist actions — per-joist: shim / sister / replace.
  // ---------------------------------------------------------------------------
  function planJoistActions(m, geometry, readings) {
    const out = [];
    const findings = FT.diagnosticsModule.getTriggeredFindings();
    const hasRot = findings.some(f => f.tags.includes('rot') || f.tags.includes('replace'));
    const hasTermite = findings.some(f => f.tags.includes('pest'));
    const tbl = FT.joistSpanTable[m.joistSize];
    const maxSpan = tbl ? tbl[m.joistSpacing] : 0;
    const overSpan = geometry.joistLengthFt > maxSpan;

    Object.entries(readings.perJoist).forEach(([idx, j]) => {
      const joist = +idx;
      const absMin = Math.abs(j.min);
      let action = null;
      const ctx = {
        joistNumber: joist,
        joistSize: m.joistSize,
        species: speciesLabel(m.joistSpecies),
        lengthFt: geometry.joistLengthFt,
        hangerSize: m.joistSize.replace('2x', '210').replace('210', m.joistSize.split('x')[1] === '6' ? '26' : m.joistSize.split('x')[1] === '8' ? '28' : m.joistSize.split('x')[1] === '10' ? '210' : '212'),
        bearingEnd1: 'band board',
        bearingEnd2: 'beam',
        reading: j.min,
        shimAmount: absMin,
        pierLabel: 'nearest'
      };
      if (absMin >= readings.crit) {
        if (hasRot || hasTermite || overSpan) {
          action = { type: 'replace', ctx, reason: 'Critical deflection + rot/termite/over-span' };
        } else {
          action = { type: 'sister', ctx, reason: 'Critical deflection, structure otherwise sound' };
        }
      } else if (absMin >= readings.tol) {
        action = { type: 'shim', ctx, reason: 'Out of tolerance; shim at nearest support' };
      } else if (j.range >= readings.tol) {
        action = { type: 'shim', ctx, reason: 'Joist bows along its length; shim mid-span' };
      }
      if (action) out.push({ joist, ...action });
    });
    return out;
  }

  // ---------------------------------------------------------------------------
  // Band plan — figure out which sides need full or partial replacement.
  // Heuristic:
  //   - if 'major_rot' or 'missing' on intake -> full wrap
  //   - if 'partial_rot' or 'termite'         -> per-side sections
  //   - findings tagged 'band' -> add a section on the side with the lowest joist readings
  //   - findings tagged 'water' or 'crawlspace' water -> add sections on the long sides
  // ---------------------------------------------------------------------------
  function planBand(m, geometry, findings, readings) {
    const sections = [];
    const condition = m.bandCondition;
    const totalPerim = geometry.perimeterFt;
    const bandMaterial = bandMaterialLabel(m.bandSize);

    if (!totalPerim) return { sections, fullWrap: false, totalFt: 0, withWasteFt: 0, materialLabel: bandMaterial };

    if (condition === 'major_rot' || condition === 'missing') {
      return {
        sections: geometry.sides.map(side => ({
          side: side.id,
          startFt: 0,
          endFt: side.lengthFt,
          lengthFt: side.lengthFt,
          materialLabel: bandMaterial,
          reason: `Existing band ${condition.replace('_', ' ')}`
        })),
        fullWrap: true,
        totalFt: totalPerim,
        withWasteFt: totalPerim * 1.1,
        materialLabel: bandMaterial,
        wrapOrder: geometry.sides.map(s => s.id)
      };
    }

    // Partial: target the worst side. The "worst" side is the one whose joists
    // (or the joists nearest to it) have the most critical readings.
    if (condition === 'partial_rot' || condition === 'termite' || findings.some(f => f.tags.includes('band'))) {
      const worstSide = pickWorstSide(geometry, readings);
      const sect = {
        side: worstSide.id,
        startFt: Math.max(0, worstSide.lengthFt * 0.25),
        endFt: Math.min(worstSide.lengthFt, worstSide.lengthFt * 0.75),
        materialLabel: bandMaterial,
        reason: `Targeted ${condition.replace('_', ' ')} replacement on ${worstSide.id} side`
      };
      sect.lengthFt = sect.endFt - sect.startFt;
      sections.push(sect);
    }

    // Water findings -> add front + back sections (typical exposure)
    if (findings.some(f => f.tags.includes('water'))) {
      ['front', 'back'].forEach(sideId => {
        const side = geometry.sides.find(s => s.id === sideId);
        if (!side) return;
        if (!sections.some(x => x.side === sideId)) {
          sections.push({
            side: sideId,
            startFt: side.lengthFt * 0.1,
            endFt: side.lengthFt * 0.9,
            lengthFt: side.lengthFt * 0.8,
            materialLabel: bandMaterial,
            reason: `Water exposure on ${sideId} elevation`
          });
        }
      });
    }

    const totalFt = sections.reduce((a, s) => a + s.lengthFt, 0);
    return {
      sections,
      fullWrap: false,
      totalFt,
      withWasteFt: totalFt * 1.1,
      materialLabel: bandMaterial,
      wrapOrder: geometry.sides.map(s => s.id)
    };
  }

  function pickWorstSide(geometry, readings) {
    // Map each joist to a "nearest side" — first/last joists are nearest to the
    // perpendicular sides, mid joists are nearest to long sides.
    const counts = { front: 0, back: 0, left: 0, right: 0 };
    Object.entries(readings.perJoist).forEach(([idx, j]) => {
      const i = +idx;
      const absMin = Math.abs(j.min);
      if (absMin < readings.tol) return;
      if (i === 1) counts.left += absMin;
      else if (i === geometry.joistCount) counts.right += absMin;
      // also weight one of the long sides per station position
      (j.stations || []).forEach(s => {
        if (s.atFt < geometry.joistLengthFt * 0.25) counts.front += Math.abs(s.value);
        else if (s.atFt > geometry.joistLengthFt * 0.75) counts.back += Math.abs(s.value);
      });
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const worst = sorted[0][1] > 0 ? sorted[0][0] : 'front';
    return geometry.sides.find(s => s.id === worst) || geometry.sides[0];
  }

  // ---------------------------------------------------------------------------
  // Take-off — material list.
  // ---------------------------------------------------------------------------
  function computeTakeoff(geometry, pierPlan, beamPlan, bandPlan, joistActions, m) {
    const items = [];

    if (pierPlan.length) {
      items.push({
        item: `${FT.pierFootprint[m.pierType].label} piers`,
        qty: pierPlan.length,
        unit: 'ea',
        notes: 'Incl. cap blocks and shim packs'
      });
    }

    if (beamPlan.length) {
      const total = beamPlan.reduce((a, b) => a + b.lengthFt, 0);
      items.push({
        item: `${beamLabel(m.beamSize)} beams`,
        qty: total.toFixed(0),
        unit: 'lf',
        notes: `${beamPlan.length} runs`
      });
    }

    if (bandPlan.totalFt > 0) {
      items.push({
        item: `${bandMaterialLabel(m.bandSize)} band board`,
        qty: bandPlan.withWasteFt.toFixed(0),
        unit: 'lf',
        notes: `Includes 10% waste; ${bandPlan.fullWrap ? 'full wrap' : bandPlan.sections.length + ' sections'}`
      });
    }

    const sisterCount = joistActions.filter(a => a.type === 'sister').length;
    const replaceCount = joistActions.filter(a => a.type === 'replace').length;
    if (sisterCount || replaceCount) {
      const totalJoists = sisterCount + replaceCount;
      items.push({
        item: `${m.joistSize} ${speciesLabel(m.joistSpecies)} (joist sister/replace)`,
        qty: totalJoists,
        unit: 'ea',
        notes: `${sisterCount} sister, ${replaceCount} full replace`
      });
    }

    items.push({ item: 'Hardwood shim packs', qty: pierPlan.length * 2, unit: 'pk', notes: 'Treated hardwood, ~12 shims/pack' });
    items.push({ item: 'Construction adhesive (PL Premium)', qty: Math.ceil((sisterCount * 2 + bandPlan.totalFt / 8)), unit: 'tubes', notes: 'For sisters & band' });

    return items;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function clusterAdjacent(nums) {
    if (!nums.length) return [];
    const sorted = [...new Set(nums)].sort((a, b) => a - b);
    const groups = [[sorted[0]]];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === sorted[i - 1] + 1) groups[groups.length - 1].push(sorted[i]);
      else groups.push([sorted[i]]);
    }
    return groups;
  }

  function beamLabel(key) {
    return ({
      '2-2x8':  '(2) 2×8',
      '2-2x10': '(2) 2×10',
      '3-2x10': '(3) 2×10',
      '2-2x12': '(2) 2×12',
      '3-2x12': '(3) 2×12',
      '6x6':    '6×6 timber',
      '6x8':    '6×8 timber',
      'steel':  'W8×18 steel'
    })[key] || key;
  }

  function speciesLabel(key) {
    return ({
      'spf2': 'SPF #2',
      'syp2': 'SYP #2',
      'df2':  'DF #2',
      'hf2':  'Hem-Fir #2',
      'lvl':  'LVL'
    })[key] || key;
  }

  function bandMaterialLabel(key) {
    return ({
      '2x8':  'PT 2×8',
      '2x10': 'PT 2×10',
      '2x12': 'PT 2×12',
      'lvl':  'LVL rim'
    })[key] || key;
  }

  FT.analyzer = { run, beamLabel, speciesLabel, bandMaterialLabel };
})();
