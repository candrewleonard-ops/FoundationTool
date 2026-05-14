// FoundationTool — reference data, question bank, instruction templates.
// Everything constant lives here. Plain script; attaches to window.FT.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  // ---------------------------------------------------------------------------
  // Joist span guidance (live floor, 40 psf live + 10 psf dead, conservative).
  // Values are *clear span* in feet. Used for sanity-checking layouts and
  // recommending intermediate beams when joists are over-spanned.
  // ---------------------------------------------------------------------------
  FT.joistSpanTable = {
    // size: { spacing_inches: max_clear_span_ft }
    '2x6':  { 12: 10.75,  16: 9.75,  '19.2': 9.0,  24: 8.5 },
    '2x8':  { 12: 14.16,  16: 12.83, '19.2': 12.0, 24: 11.0 },
    '2x10': { 12: 18.0,   16: 16.5,  '19.2': 15.5, 24: 13.5 },
    '2x12': { 12: 21.5,   16: 19.5,  '19.2': 18.0, 24: 15.83 }
  };

  // Beam max span between piers — very rough rule-of-thumb (single floor load).
  // Treat results as suggestions; a stamped design is always required.
  FT.beamSpanTable = {
    '2-2x8':  6,
    '2-2x10': 7,
    '3-2x10': 8,
    '2-2x12': 8,
    '3-2x12': 9,
    '6x6':    8,
    '6x8':    10,
    'steel':  12
  };

  FT.pierFootprint = {
    concrete_block:  { w: 16, h: 16, label: 'CMU 16x16' },
    poured_concrete: { w: 18, h: 18, label: 'Poured 18x18' },
    precast:         { w: 14, h: 14, label: 'Precast pad' },
    helical:         { w: 12, h: 12, label: 'Helical pile' },
    brick:           { w: 16, h: 16, label: 'Brick pier' },
    wood:            { w: 8,  h: 8,  label: 'Wood post' }
  };

  // Soil bearing pressures (psf) — rough.
  FT.soilBearing = {
    clay:   1500,
    sandy:  2000,
    loam:   1800,
    rocky:  4000,
    fill:   1000
  };

  // ---------------------------------------------------------------------------
  // Diagnostic question bank.
  // Each question has: id, group, text, weight, severityOnYes, tags, notes
  // ---------------------------------------------------------------------------
  FT.diagnostics = [
    // --- Exterior signs ----------------------------------------------------
    { id: 'ext_crack_brick',    group: 'Exterior',    text: 'Stair-step cracks in brick or stone veneer?', severity: 'high',   weight: 3, tags: ['settlement', 'differential'] },
    { id: 'ext_crack_mortar',   group: 'Exterior',    text: 'Horizontal mortar cracks longer than 12"?',   severity: 'medium', weight: 2, tags: ['settlement', 'lateral'] },
    { id: 'ext_gap_window',     group: 'Exterior',    text: 'Visible gaps around window/door frames on exterior?', severity: 'medium', weight: 2, tags: ['movement'] },
    { id: 'ext_lean',           group: 'Exterior',    text: 'House visibly leaning in one direction?',     severity: 'high',   weight: 4, tags: ['settlement', 'lean'] },
    { id: 'ext_chimney_pull',   group: 'Exterior',    text: 'Chimney pulling away from house?',            severity: 'high',   weight: 3, tags: ['settlement', 'chimney'] },
    { id: 'ext_grade_negative', group: 'Exterior',    text: 'Ground slopes toward foundation (negative drainage)?', severity: 'medium', weight: 2, tags: ['drainage'] },
    { id: 'ext_gutter_bad',     group: 'Exterior',    text: 'Gutters missing, clogged, or dumping at foundation?',  severity: 'medium', weight: 2, tags: ['drainage'] },
    { id: 'ext_trees_close',    group: 'Exterior',    text: 'Mature trees within 15 ft of the foundation?', severity: 'medium', weight: 2, tags: ['roots'] },
    { id: 'ext_plumbing_leak',  group: 'Exterior',    text: 'Visible plumbing leaks or wet zones at perimeter?', severity: 'medium', weight: 2, tags: ['water', 'plumbing'] },

    // --- Interior signs ----------------------------------------------------
    { id: 'int_floor_slope',    group: 'Interior',    text: 'Floors feel sloped or bouncy when walking?',  severity: 'high',   weight: 3, tags: ['settlement', 'joists'] },
    { id: 'int_doors_stick',    group: 'Interior',    text: 'Interior doors stick or won\'t latch?',        severity: 'medium', weight: 2, tags: ['movement'] },
    { id: 'int_drywall_crack',  group: 'Interior',    text: 'Drywall cracks above doorways or at corners?', severity: 'medium', weight: 2, tags: ['movement'] },
    { id: 'int_tile_crack',     group: 'Interior',    text: 'Cracked floor tiles or grout lines?',         severity: 'medium', weight: 2, tags: ['slab', 'movement'] },
    { id: 'int_separation_top', group: 'Interior',    text: 'Gaps between crown molding and ceiling?',     severity: 'medium', weight: 2, tags: ['movement'] },
    { id: 'int_separation_bot', group: 'Interior',    text: 'Gaps between baseboard and floor?',           severity: 'medium', weight: 2, tags: ['movement'] },
    { id: 'int_cabinet_gap',    group: 'Interior',    text: 'Kitchen/bath cabinets separating from wall?', severity: 'medium', weight: 2, tags: ['movement'] },

    // --- Crawl / sub-floor (pier & beam) -----------------------------------
    { id: 'crawl_access',       group: 'Crawlspace',  text: 'Crawlspace accessible for full inspection?',  severity: 'low',    weight: 1, tags: ['access'], invert: true },
    { id: 'crawl_standing_h2o', group: 'Crawlspace',  text: 'Standing water or moist soil in crawlspace?', severity: 'high',   weight: 3, tags: ['water', 'crawlspace'] },
    { id: 'crawl_vapor',        group: 'Crawlspace',  text: 'Vapor barrier present and intact?',           severity: 'low',    weight: 1, tags: ['moisture'], invert: true },
    { id: 'crawl_vent',         group: 'Crawlspace',  text: 'Crawlspace vents present and unblocked?',     severity: 'low',    weight: 1, tags: ['ventilation'], invert: true },
    { id: 'crawl_wood_rot',     group: 'Crawlspace',  text: 'Visible wood rot on joists, beams, or band?', severity: 'high',   weight: 3, tags: ['rot', 'replace'] },
    { id: 'crawl_termite',      group: 'Crawlspace',  text: 'Termite damage or active termites?',          severity: 'high',   weight: 3, tags: ['pest', 'replace'] },
    { id: 'crawl_fungus',       group: 'Crawlspace',  text: 'Fungal growth on structural wood?',           severity: 'high',   weight: 3, tags: ['rot', 'moisture'] },
    { id: 'crawl_pier_crack',   group: 'Crawlspace',  text: 'Existing piers cracked, leaning, or crumbling?', severity: 'high', weight: 3, tags: ['piers'] },
    { id: 'crawl_pier_short',   group: 'Crawlspace',  text: 'Piers not making contact with beam (shims missing/loose)?', severity: 'high', weight: 3, tags: ['piers', 'shim'] },
    { id: 'crawl_beam_sag',     group: 'Crawlspace',  text: 'Beams visibly sagging between piers?',        severity: 'high',   weight: 3, tags: ['beam', 'sag'] },
    { id: 'crawl_band_rot',     group: 'Crawlspace',  text: 'Band board (rim joist) rot at any section?',  severity: 'high',   weight: 3, tags: ['band', 'replace'] },
    { id: 'crawl_sister',       group: 'Crawlspace',  text: 'Any joists already sistered or repaired?',    severity: 'low',    weight: 1, tags: ['history'] },
    { id: 'crawl_sag_visible',  group: 'Crawlspace',  text: 'Visible joist sag &gt; 1/2" between supports?', severity: 'high', weight: 3, tags: ['joist', 'sag'] },

    // --- Slab specific -----------------------------------------------------
    { id: 'slab_crack_hairline', group: 'Slab',       text: 'Hairline cracks in slab visible from inside?', severity: 'low',   weight: 1, tags: ['slab'] },
    { id: 'slab_crack_wide',     group: 'Slab',       text: 'Slab crack wider than 1/8" anywhere?',         severity: 'high',  weight: 3, tags: ['slab', 'crack'] },
    { id: 'slab_offset',         group: 'Slab',       text: 'Vertical offset across a slab crack?',         severity: 'high',  weight: 3, tags: ['slab', 'heave'] },
    { id: 'slab_efflorescence',  group: 'Slab',       text: 'White efflorescence (mineral deposit) on slab?', severity: 'medium', weight: 2, tags: ['moisture'] },
    { id: 'slab_post_tension',   group: 'Slab',       text: 'Post-tensioned slab? (look for stamps / cable ends)', severity: 'low', weight: 1, tags: ['slab', 'pt'] },

    // --- History / context -------------------------------------------------
    { id: 'hist_prior_repair',  group: 'History',     text: 'Any prior foundation repair on this property?', severity: 'low',  weight: 1, tags: ['history'] },
    { id: 'hist_drought',       group: 'History',     text: 'Region experiencing extended drought conditions?', severity: 'medium', weight: 2, tags: ['soil', 'shrinkage'] },
    { id: 'hist_recent_flood',  group: 'History',     text: 'Recent flooding or major rain events?',         severity: 'medium', weight: 2, tags: ['water'] },
    { id: 'hist_addition',      group: 'History',     text: 'House has additions on separate foundation?',   severity: 'medium', weight: 2, tags: ['differential'] },
    { id: 'hist_unpermitted',   group: 'History',     text: 'Any unpermitted structural work suspected?',    severity: 'medium', weight: 2, tags: ['history'] }
  ];

  // Group order for rendering
  FT.diagnosticGroups = ['Exterior', 'Interior', 'Crawlspace', 'Slab', 'History'];

  // ---------------------------------------------------------------------------
  // Instruction templates. Each template is a function (ctx) => string[].
  // Templates are picked based on findings. Substitution is dynamic
  // (joist count, joist numbers, dimensions). The goal is that the user
  // never has to write "place a pier under joist 4" themselves — the
  // template fills in the joist number, side, distance, and material.
  // ---------------------------------------------------------------------------
  FT.instructionTemplates = {

    // ---- Pier placement ----
    addPier: (ctx) => {
      const lines = [];
      const dir = ctx.beamDirection === 'across_joists' ? 'across the joists' : 'parallel to the joists';
      lines.push(
        `Set a new ${ctx.pierTypeLabel} pier under joist ${ctx.joistNumber} ` +
        `at ${ctx.distanceFromEdge.toFixed(1)} ft from the ${ctx.referenceEdge} wall.`
      );
      lines.push(
        `Pad footprint: ${ctx.padW}"×${ctx.padH}" on ${ctx.padDepth}" compacted ` +
        `base. Dry-fit and shim with treated hardwood shims to bring the joist to ` +
        `${ctx.targetElevation.toFixed(2)}" relative to benchmark.`
      );
      if (ctx.beamSpans > 1) {
        lines.push(
          `This pier supports a ${ctx.beamSizeLabel} beam spanning joist ` +
          `${ctx.beamStartJoist} through joist ${ctx.beamEndJoist} (${ctx.beamSpans} joists total) ` +
          `running ${dir}.`
        );
      } else {
        lines.push(`Bear the joist directly on the pier through the cap block; no beam needed at this location.`);
      }
      return lines;
    },

    // ---- Beam install ----
    installBeam: (ctx) => ([
      `Install a ${ctx.beamSizeLabel} beam ${ctx.runDirection} from joist ` +
      `${ctx.startJoist} to joist ${ctx.endJoist} (${ctx.lengthFt.toFixed(1)} ft, ` +
      `${ctx.spans} joists).`,
      `Support the beam on ${ctx.pierCount} new piers spaced no more than ` +
      `${ctx.maxSpacingFt.toFixed(1)} ft on-center. Pier locations: ${ctx.pierStations.join(', ')}.`,
      `Fasten the beam to each joist with a Simpson LSSU or equivalent hanger; ` +
      `do not nail toe-style only.`
    ]),

    // ---- Joist work ----
    sisterJoist: (ctx) => ([
      `Sister joist ${ctx.joistNumber} with a full-length ${ctx.joistSize} ` +
      `${ctx.species} of equal or longer length.`,
      `Apply construction adhesive to mating face; fasten with 16d nails at ` +
      `12" O.C. in three rows, or 1/2" thru-bolts at 16" O.C. with washers.`,
      `Bear the sister on the same supports as the original joist (band on ` +
      `${ctx.bearingEnd1}, beam/pier on ${ctx.bearingEnd2}).`
    ]),

    replaceJoist: (ctx) => ([
      `Fully replace joist ${ctx.joistNumber}. Temporary-shore the floor on ` +
      `each side before removing.`,
      `Cut and remove the original; install a new ${ctx.joistSize} ` +
      `${ctx.species} of matching length (${ctx.lengthFt.toFixed(1)} ft).`,
      `Hang each end with a Simpson LUS${ctx.hangerSize} hanger; nail off ` +
      `100% of holes with 1.5" Simpson SD screws or 10d common nails.`
    ]),

    shimJoist: (ctx) => ([
      `Shim joist ${ctx.joistNumber} at the pier ${ctx.pierLabel}. Reading is ` +
      `${ctx.reading.toFixed(2)}" — bring up ${ctx.shimAmount.toFixed(2)}".`,
      `Use stacked treated hardwood shims; do not exceed 1" of shim stack ` +
      `before adding a new shim block. Re-check level after 24 hours.`
    ]),

    // ---- Band board (this is the request the user specifically called out) -
    bandSection: (ctx) => ([
      `Replace band board section on the ${ctx.side} wall from ${ctx.startFt.toFixed(1)} ft ` +
      `to ${ctx.endFt.toFixed(1)} ft (${ctx.lengthFt.toFixed(1)} ft total).`,
      `Use ${ctx.materialLabel}. Scarf-joint to existing material with a 12" ` +
      `lap if more material adjoins; otherwise butt to corner and tie with a ` +
      `corner block.`,
      `Re-nail each joist tail to the new band with (3) 16d nails plus a ` +
      `joist-hanger tie if the band is the bearing point.`
    ]),

    bandFullWrap: (ctx) => ([
      `Replace the entire band board (full perimeter wrap).`,
      `Total length needed: ${ctx.totalFt.toFixed(1)} ft (${ctx.withWasteFt.toFixed(1)} ft with 10% waste).`,
      `Material: ${ctx.materialLabel}. Order in the longest stock lengths available.`,
      `Wrap order: ${ctx.wrapOrder.join(' → ')}. Corner laps every 90°; ` +
      `do not butt-joint at corners.`
    ]),

    // ---- Slab specific ----
    slabUnderpin: (ctx) => ([
      `Install ${ctx.count} push piers (or helical piers) on the ${ctx.side} ` +
      `side of the slab, spaced ${ctx.spacingFt.toFixed(1)} ft on-center.`,
      `Lift sequence: start at the lowest reading (${ctx.lowestLabel}, ` +
      `${ctx.lowestReading.toFixed(2)}") and lift in 1/8" increments, ` +
      `rotating around the lift points. Stop when the slab is within ` +
      `${ctx.toleranceIn.toFixed(2)}" of benchmark or when interior cracks ` +
      `begin to telegraph.`
    ]),

    slabInjection: (ctx) => ([
      `Polyurethane foam injection along the ${ctx.zone} of the slab.`,
      `Drill ${ctx.holeCount} injection ports on a grid of ${ctx.gridFt.toFixed(1)} ft. ` +
      `Inject in passes, monitoring lift with a laser level. Do not exceed ` +
      `1/4" lift per pass.`
    ]),

    // ---- Drainage / preventative ----
    fixDrainage: () => ([
      `Regrade soil to slope away from the foundation at minimum 6" of fall in the first 10 ft.`,
      `Repair or extend gutters and downspouts. Discharge a minimum of 6 ft from foundation.`,
      `Consider a French drain if seasonal water is recurring within 5 ft of the perimeter.`
    ]),

    rootBarrier: (ctx) => ([
      `Install a vertical root barrier along the ${ctx.side} side, ` +
      `min 36" deep, between the tree(s) and the foundation.`,
      `Trench length: approx ${ctx.lengthFt.toFixed(1)} ft.`
    ]),

    moistureControl: () => ([
      `Install a 6-mil minimum vapor barrier across 100% of the crawlspace floor.`,
      `Overlap seams 12" and seal with tape; turn up 6" at piers and walls.`,
      `Add a crawlspace dehumidifier if relative humidity is sustaining above 60%.`
    ]),

    // ---- Catch-alls ----
    monitor: () => ([
      `Install crack monitors on the (3) widest cracks. Photograph and date ` +
      `monthly for at least 6 months before any further structural decisions.`
    ]),

    callEngineer: () => ([
      `Findings include multiple high-severity items. STOP work and engage a ` +
      `licensed structural / foundation engineer for a stamped report before ` +
      `proceeding with any lift, pier install, or band replacement.`
    ])
  };

  // Severity score thresholds for overall assessment.
  FT.severityThresholds = {
    minor:    { max: 6,  label: 'Minor / Monitor', class: 'sev-low' },
    moderate: { max: 14, label: 'Moderate / Plan Repair', class: 'sev-med' },
    major:    { max: 999, label: 'Major / Engage Engineer', class: 'sev-high' }
  };

  // Side labels for a rectangular footprint, in wrap order.
  FT.sides = ['front', 'right', 'back', 'left'];

})();
