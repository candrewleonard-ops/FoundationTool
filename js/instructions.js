// FoundationTool — instruction generator.
// Walks the analysis (pierPlan, beamPlan, bandPlan, joistActions, findings)
// and emits a numbered, sequenced list of step-by-step instructions.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  function generate() {
    const analysis = FT.state.getPath('analysis');
    if (!analysis) return [];
    const T = FT.instructionTemplates;
    const steps = [];

    // ============= Phase 0 — Safety & Decision Gates =============
    pushPhase(steps, '0', 'Safety & Decisions');
    const sev = analysis.summary;
    if (sev && sev.score > FT.severityThresholds.moderate.max) {
      steps.push({ phase: '0', lines: T.callEngineer() });
    }
    if (analysis.findings.some(f => f.tags.includes('water'))) {
      steps.push({ phase: '0', lines: T.fixDrainage() });
    }
    if (analysis.findings.some(f => f.tags.includes('moisture') || f.tags.includes('crawlspace'))) {
      steps.push({ phase: '0', lines: T.moistureControl() });
    }
    if (analysis.findings.some(f => f.tags.includes('roots'))) {
      steps.push({
        phase: '0',
        lines: T.rootBarrier({
          side: pickFindingSide(analysis),
          lengthFt: Math.max(analysis.geometry.L, analysis.geometry.W) * 0.8
        })
      });
    }

    // ============= Phase 1 — Band Board =============
    pushPhase(steps, '1', 'Band Board / Rim Joist');
    const band = analysis.bandPlan || {};
    if (band.fullWrap) {
      steps.push({
        phase: '1',
        lines: T.bandFullWrap({
          totalFt: band.totalFt,
          withWasteFt: band.withWasteFt,
          materialLabel: band.materialLabel,
          wrapOrder: band.wrapOrder
        })
      });
    } else if (band.sections && band.sections.length) {
      band.sections.forEach((sec, i) => {
        steps.push({
          phase: '1',
          lines: T.bandSection({
            side: sec.side,
            startFt: sec.startFt,
            endFt: sec.endFt,
            lengthFt: sec.lengthFt,
            materialLabel: sec.materialLabel
          }),
          tag: `Band §${i + 1} (${sec.side})`,
          reason: sec.reason
        });
      });
    } else {
      steps.push({
        phase: '1',
        lines: ['Existing band board is in serviceable condition; no replacement required at this time. Inspect for new rot annually.']
      });
    }

    // ============= Phase 2 — Beam Layout =============
    pushPhase(steps, '2', 'Beams');
    if (!analysis.beamPlan.length) {
      steps.push({
        phase: '2',
        lines: [`No intermediate beams required — joist span ${analysis.geometry.joistLengthFt.toFixed(1)} ft is within the maximum for ${FT.state.getPath('measure.joistSize')} at ${FT.state.getPath('measure.joistSpacing')}" O.C.`]
      });
    } else {
      analysis.beamPlan.forEach(beam => {
        // Determine which piers belong to this beam (for the install template)
        const beamPiers = analysis.pierPlan.filter(p => p.beamId === beam.id);
        const pierStations = beamPiers.map(p => `${p.alongBeamFt.toFixed(1)} ft`);
        const maxSpacing = beamPiers.length > 1
          ? (beam.lengthFt / (beamPiers.length - 1))
          : beam.lengthFt;
        steps.push({
          phase: '2',
          lines: T.installBeam({
            beamSizeLabel: beam.sizeLabel,
            runDirection: beam.runDirection,
            startJoist: beam.startJoist,
            endJoist: beam.endJoist,
            lengthFt: beam.lengthFt,
            spans: beam.spans,
            pierCount: beamPiers.length,
            maxSpacingFt: maxSpacing,
            pierStations
          }),
          tag: `Beam ${beam.id}`,
          reason: beam.reason
        });
      });
    }

    // ============= Phase 3 — Piers =============
    pushPhase(steps, '3', 'Piers');
    analysis.pierPlan.forEach(p => {
      steps.push({
        phase: '3',
        lines: T.addPier({
          joistNumber: p.joistNumber || '—',
          distanceFromEdge: p.distanceFromEdge,
          referenceEdge: p.referenceEdge,
          padW: p.padW,
          padH: p.padH,
          padDepth: p.padDepth,
          targetElevation: p.targetElevation,
          pierTypeLabel: p.pierTypeLabel,
          beamDirection: p.beamDirection,
          beamSpans: p.beamSpans,
          beamSizeLabel: p.beamSizeLabel || '',
          beamStartJoist: p.beamStartJoist || '',
          beamEndJoist: p.beamEndJoist || ''
        }),
        tag: `Pier ${p.id}`,
        reason: p.reason
      });
    });

    // ============= Phase 4 — Joist Work =============
    pushPhase(steps, '4', 'Joist Repair (sister / replace / shim)');
    if (!analysis.joistActions.length) {
      steps.push({
        phase: '4',
        lines: ['No joist repairs flagged from the readings. Re-check after band/beam/pier work — settlement may resolve some shim cases.']
      });
    } else {
      // Sequence: shims first (cheapest), then sisters, then replacements.
      const order = ['shim', 'sister', 'replace'];
      const sorted = [...analysis.joistActions].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.joist - b.joist);
      sorted.forEach(a => {
        let lines;
        if (a.type === 'shim') lines = T.shimJoist(a.ctx);
        else if (a.type === 'sister') lines = T.sisterJoist(a.ctx);
        else lines = T.replaceJoist(a.ctx);
        steps.push({
          phase: '4',
          lines,
          tag: `Joist #${a.joist} (${a.type})`,
          reason: a.reason
        });
      });
    }

    // ============= Phase 5 — Slab specific =============
    if (FT.state.getPath('intake.foundationType') === 'slab_on_grade' ||
        FT.state.getPath('intake.foundationType') === 'mixed') {
      pushPhase(steps, '5', 'Slab Stabilization');
      const slabPts = (analysis.readings && analysis.readings.slabPoints) || [];
      if (slabPts.length) {
        const lowest = slabPts.reduce((a, b) => Math.abs(b.value) > Math.abs(a.value) ? b : a, slabPts[0]);
        const side = pickClosestSide(lowest, analysis.geometry);
        const spacingFt = Math.max(5, +FT.state.getPath('measure.maxPierSpacing') || 6);
        const count = Math.max(3, Math.ceil(analysis.geometry.perimeterFt / 4 / spacingFt));
        steps.push({
          phase: '5',
          lines: T.slabUnderpin({
            count,
            side,
            spacingFt,
            lowestLabel: `(${lowest.xFt.toFixed(1)}, ${lowest.yFt.toFixed(1)})`,
            lowestReading: lowest.value,
            toleranceIn: analysis.readings.tol
          })
        });

        if (analysis.findings.some(f => f.tags.includes('slab') && f.tags.includes('crack'))) {
          steps.push({
            phase: '5',
            lines: T.slabInjection({
              zone: 'low quadrant of the slab',
              holeCount: Math.max(6, count * 2),
              gridFt: 4
            })
          });
        }
      } else {
        steps.push({
          phase: '5',
          lines: ['No slab grid readings recorded; collect a 4 ft grid of elevation readings before specifying slab work.']
        });
      }
    }

    // ============= Phase 6 — Verification =============
    pushPhase(steps, '6', 'Verification & Sign-Off');
    steps.push({
      phase: '6',
      lines: [
        'Re-shoot every recorded level point after all lifts are complete; record on the same benchmark.',
        `Confirm no point exceeds ${(+FT.state.getPath('levels.tolerance') || 0.75).toFixed(2)}" from benchmark.`,
        'Verify all hardware torque (lag bolts to 60 ft-lb, hanger nails 100%).',
        'Photograph all repaired sections from the same camera positions as the pre-repair photos.'
      ]
    });
    if (sev && sev.score > FT.severityThresholds.minor.max) {
      steps.push({
        phase: '6',
        lines: T.monitor()
      });
    }

    return steps;
  }

  function pushPhase(steps, num, title) {
    steps.push({ phase: num, header: true, title: `Phase ${num} — ${title}` });
  }

  function pickFindingSide(analysis) {
    // crude: return whichever side has the most external triggered tags.
    return 'front';
  }

  function pickClosestSide(pt, g) {
    const distances = {
      front: pt.yFt,
      back: g.W - pt.yFt,
      left: pt.xFt,
      right: g.L - pt.xFt
    };
    return Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0];
  }

  // ---------------------------------------------------------------------------
  // Render — also returns a plain-text version usable by the report module.
  // ---------------------------------------------------------------------------
  function render(host) {
    const steps = generate();
    host.innerHTML = '';
    if (!steps.length) {
      host.innerHTML = '<p class="muted">Complete the previous steps to generate instructions.</p>';
      return;
    }

    let n = 0;
    steps.forEach(s => {
      if (s.header) {
        const h = document.createElement('h3');
        h.className = 'phase-head';
        h.textContent = s.title;
        host.appendChild(h);
        return;
      }
      n++;
      const card = document.createElement('article');
      card.className = 'instr-card';
      const head = document.createElement('header');
      head.className = 'instr-head';
      head.innerHTML = `
        <span class="instr-num">${n}.</span>
        ${s.tag ? `<span class="instr-tag">${s.tag}</span>` : ''}
        ${s.reason ? `<span class="instr-reason">${escapeHtml(s.reason)}</span>` : ''}
      `;
      card.appendChild(head);
      const ul = document.createElement('ol');
      ul.className = 'instr-body';
      s.lines.forEach(l => {
        const li = document.createElement('li');
        li.innerHTML = escapeHtml(l);
        ul.appendChild(li);
      });
      card.appendChild(ul);
      host.appendChild(card);
    });
  }

  function asPlainText() {
    const steps = generate();
    const out = [];
    let n = 0;
    steps.forEach(s => {
      if (s.header) {
        out.push('');
        out.push(s.title.toUpperCase());
        out.push('-'.repeat(s.title.length));
        return;
      }
      n++;
      const head = `${n}. ${s.tag || ''}${s.reason ? ` — ${s.reason}` : ''}`;
      out.push(head);
      s.lines.forEach((l, i) => out.push(`   ${String.fromCharCode(97 + i)}) ${l}`));
    });
    return out.join('\n');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  FT.instructions = { generate, render, asPlainText };
})();
