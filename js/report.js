// FoundationTool — Analysis panel renderer + Final Report assembly.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  // ---------------------------------------------------------------------------
  // Analysis panel — shows the planner output (piers, beams, band, joists, takeoff)
  // ---------------------------------------------------------------------------
  function renderAnalysis(host) {
    const a = FT.state.getPath('analysis');
    if (!a) {
      host.innerHTML = '<p class="muted">Click "Run analysis" to compute the plan.</p>';
      return;
    }

    host.innerHTML = `
      <div class="card">
        <h3>Plan Summary</h3>
        <div class="info-grid">
          <div><strong>${a.pierPlan.length}</strong><span>Recommended piers</span></div>
          <div><strong>${a.beamPlan.length}</strong><span>New beams</span></div>
          <div><strong>${a.bandPlan.fullWrap ? 'Full wrap' : a.bandPlan.sections.length}</strong><span>Band ${a.bandPlan.fullWrap ? '' : 'sections'}</span></div>
          <div><strong>${a.joistActions.length}</strong><span>Joist actions</span></div>
          <div><strong>${a.findings.length}</strong><span>Triggered findings</span></div>
          <div><strong>${(a.geometry.perimeterFt || 0).toFixed(0)} ft</strong><span>Perimeter</span></div>
        </div>
      </div>

      <div class="card">
        <h3>Triggered Findings</h3>
        ${a.findings.length === 0
          ? '<p class="muted">None — no diagnostic items triggered.</p>'
          : `<ul class="findings-list">${a.findings.map(f => `
              <li class="sev-${f.severity}">
                <span class="sev-tag">${f.severity}</span>
                <span class="finding-text">${f.text}</span>
                ${f.note ? `<span class="finding-note">${escapeHtml(f.note)}</span>` : ''}
              </li>`).join('')}
            </ul>`}
      </div>

      <div class="grid two-col">
        <div class="card">
          <h3>Pier Plan</h3>
          ${a.pierPlan.length === 0 ? '<p class="muted">No piers required.</p>' : pierTable(a.pierPlan)}
        </div>

        <div class="card">
          <h3>Beam Plan</h3>
          ${a.beamPlan.length === 0 ? '<p class="muted">No new beams.</p>' : beamTable(a.beamPlan)}
        </div>
      </div>

      <div class="grid two-col">
        <div class="card">
          <h3>Band Board Plan</h3>
          ${bandSummary(a.bandPlan)}
        </div>

        <div class="card">
          <h3>Joist Actions</h3>
          ${a.joistActions.length === 0 ? '<p class="muted">No per-joist actions.</p>' : joistTable(a.joistActions)}
        </div>
      </div>

      <div class="card">
        <h3>Material Take-off</h3>
        ${takeoffTable(a.takeoff)}
      </div>
    `;
  }

  function pierTable(piers) {
    return `<table class="data-table">
      <thead><tr><th>ID</th><th>Beam</th><th>Joist</th><th>Distance</th><th>Pad</th><th>Reason</th></tr></thead>
      <tbody>${piers.map(p => `
        <tr>
          <td>${p.id}</td>
          <td>${p.beamId || (p.side ? p.side : '—')}</td>
          <td>${p.joistNumber ?? '—'}</td>
          <td>${(p.alongBeamFt ?? p.alongSideFt ?? 0).toFixed(1)} ft</td>
          <td>${p.padW}×${p.padH}"</td>
          <td>${escapeHtml(p.reason)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
  }

  function beamTable(beams) {
    return `<table class="data-table">
      <thead><tr><th>ID</th><th>Size</th><th>Length</th><th>Joists</th><th>At</th><th>Reason</th></tr></thead>
      <tbody>${beams.map(b => `
        <tr>
          <td>${b.id}</td>
          <td>${b.sizeLabel}</td>
          <td>${b.lengthFt.toFixed(1)} ft</td>
          <td>${b.startJoist}–${b.endJoist} (${b.spans} sp)</td>
          <td>${b.atFtAlongJoist.toFixed(1)} ft</td>
          <td>${escapeHtml(b.reason)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
  }

  function bandSummary(plan) {
    if (plan.fullWrap) {
      return `<p><strong>Full perimeter replacement.</strong></p>
        <p>Total length: ${plan.totalFt.toFixed(1)} ft &middot; With 10% waste: ${plan.withWasteFt.toFixed(1)} ft.</p>
        <p>Material: ${plan.materialLabel}.</p>
        <p>Wrap order: ${plan.wrapOrder.join(' → ')}.</p>`;
    }
    if (!plan.sections.length) return '<p class="muted">Existing band serviceable; no replacement specified.</p>';
    return `<table class="data-table">
      <thead><tr><th>Side</th><th>From</th><th>To</th><th>Length</th><th>Material</th><th>Reason</th></tr></thead>
      <tbody>${plan.sections.map(s => `
        <tr>
          <td>${s.side}</td>
          <td>${s.startFt.toFixed(1)} ft</td>
          <td>${s.endFt.toFixed(1)} ft</td>
          <td>${s.lengthFt.toFixed(1)} ft</td>
          <td>${s.materialLabel}</td>
          <td>${escapeHtml(s.reason)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <p>Total replacement: ${plan.totalFt.toFixed(1)} ft &middot; With 10% waste: ${plan.withWasteFt.toFixed(1)} ft.</p>`;
  }

  function joistTable(actions) {
    return `<table class="data-table">
      <thead><tr><th>Joist</th><th>Action</th><th>Reading</th><th>Reason</th></tr></thead>
      <tbody>${actions.map(a => `
        <tr class="joist-${a.type}">
          <td>#${a.joist}</td>
          <td>${a.type}</td>
          <td>${(a.ctx.reading || 0).toFixed(2)}"</td>
          <td>${escapeHtml(a.reason)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
  }

  function takeoffTable(items) {
    return `<table class="data-table">
      <thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Notes</th></tr></thead>
      <tbody>${items.map(i => `
        <tr>
          <td>${i.item}</td>
          <td>${i.qty}</td>
          <td>${i.unit}</td>
          <td>${escapeHtml(i.notes || '')}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
  }

  // ---------------------------------------------------------------------------
  // Final Report — print-friendly summary.
  // ---------------------------------------------------------------------------
  function renderReport(host) {
    const a = FT.state.getPath('analysis');
    const intake = FT.state.getPath('intake');
    const measure = FT.state.getPath('measure');
    const lev = FT.state.getPath('levels');

    if (!a) {
      host.innerHTML = '<p class="muted">Run the analysis first.</p>';
      return;
    }

    const dateStr = intake.date || new Date().toISOString().slice(0, 10);

    host.innerHTML = `
      <article class="report">
        <header class="report-header">
          <h1>Foundation Report</h1>
          <h2>${escapeHtml(intake.jobName || '(unnamed project)')}</h2>
          <p>${escapeHtml(intake.address || '')}</p>
          <p>Inspector: ${escapeHtml(intake.inspector || '—')} &middot; Date: ${escapeHtml(dateStr)}</p>
        </header>

        <section>
          <h3>Executive Summary</h3>
          <p>Severity score <strong>${a.summary.score}</strong> / ${a.summary.max} — <strong>${a.summary.label}</strong>.</p>
          <p>${a.findings.length} diagnostic findings triggered. Plan calls for ${a.pierPlan.length} pier(s), ${a.beamPlan.length} new beam(s), ${a.bandPlan.fullWrap ? 'a full band board wrap' : a.bandPlan.sections.length + ' band section(s)'}, and ${a.joistActions.length} joist action(s).</p>
        </section>

        <section>
          <h3>Property</h3>
          <table class="data-table">
            <tbody>
              <tr><th>Foundation type</th><td>${labelize(intake.foundationType)}</td></tr>
              <tr><th>Stories</th><td>${intake.stories}</td></tr>
              <tr><th>Year built</th><td>${intake.yearBuilt || '—'}</td></tr>
              <tr><th>Exterior</th><td>${labelize(intake.exterior)}</td></tr>
              <tr><th>Soil</th><td>${labelize(intake.soil)} (~${FT.soilBearing[intake.soil] || '—'} psf bearing)</td></tr>
              <tr><th>Climate</th><td>${labelize(intake.climate)}</td></tr>
            </tbody>
          </table>
        </section>

        <section>
          <h3>Measurements</h3>
          <table class="data-table">
            <tbody>
              <tr><th>Footprint</th><td>${(+measure.length || 0).toFixed(1)} ft × ${(+measure.width || 0).toFixed(1)} ft (${(a.geometry.areaSqft || 0).toFixed(0)} sqft)</td></tr>
              <tr><th>Joists</th><td>${a.geometry.joistCount} joists @ ${measure.joistSpacing}" O.C. (${measure.joistSize} ${FT.analyzer.speciesLabel(measure.joistSpecies)})</td></tr>
              <tr><th>Joist span</th><td>${a.geometry.joistLengthFt.toFixed(1)} ft</td></tr>
              <tr><th>Beam size (existing)</th><td>${FT.analyzer.beamLabel(measure.beamSize)}</td></tr>
              <tr><th>Existing piers</th><td>${measure.pierCount || 0} × ${FT.pierFootprint[measure.pierType].label}</td></tr>
              <tr><th>Band board (existing)</th><td>${FT.analyzer.bandMaterialLabel(measure.bandSize)} — ${labelize(measure.bandCondition)}</td></tr>
              <tr><th>Perimeter</th><td>${(a.geometry.perimeterFt || 0).toFixed(1)} ft</td></tr>
            </tbody>
          </table>
        </section>

        <section>
          <h3>Diagnostic Findings</h3>
          ${a.findings.length === 0 ? '<p>No diagnostic items triggered.</p>' :
            `<ul>${a.findings.map(f => `<li><strong>[${f.severity.toUpperCase()}]</strong> ${escapeHtml(f.text)}${f.note ? ` — <em>${escapeHtml(f.note)}</em>` : ''}</li>`).join('')}</ul>`}
        </section>

        <section>
          <h3>Plan Drawing</h3>
          <div class="report-drawing">${getDrawingSvgString()}</div>
        </section>

        <section>
          <h3>Step-by-Step Instructions</h3>
          <pre class="instr-pre">${escapeHtml(FT.instructions.asPlainText())}</pre>
        </section>

        <section>
          <h3>Material Take-off</h3>
          ${takeoffTable(a.takeoff)}
        </section>

        <footer class="report-foot">
          <small>Generated by FoundationTool. Not a substitute for a stamped engineering report.</small>
        </footer>
      </article>
    `;
  }

  function getDrawingSvgString() {
    // Re-render the SVG inline into a temp holder, then grab the markup.
    const tmp = document.createElement('div');
    FT.drawing.render(tmp);
    const svg = tmp.querySelector('svg');
    return svg ? svg.outerHTML : '';
  }

  function labelize(v) {
    if (v == null) return '—';
    return String(v).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  FT.report = { renderAnalysis, renderReport };
})();
