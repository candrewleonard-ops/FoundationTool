// FoundationTool — SVG renderer. Renders the analysis into a top-down plan
// view: house outline, band board, joists (numbered), beams, existing piers,
// recommended piers, elevation heatmap, and dimensions.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function render(host) {
    host.innerHTML = '';
    const analysis = FT.state.getPath('analysis');
    if (!analysis || !analysis.geometry || !analysis.geometry.L || !analysis.geometry.W) {
      host.innerHTML = '<p class="muted">Run the analysis on the previous step or enter measurements to generate the drawing.</p>';
      return;
    }
    const svg = buildSvg(analysis);
    host.appendChild(svg);
    host.appendChild(buildLegend());
  }

  function buildSvg(analysis) {
    const g = analysis.geometry;
    const toggles = FT.state.getPath('ui.drawingToggles') || {};
    const padding = 80;
    const scale = computeScale(g, 1000);
    const w = g.L * scale + padding * 2;
    const h = g.W * scale + padding * 2;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('xmlns', SVG_NS);
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('class', 'foundation-svg');

    // ----- defs (patterns, markers) -----
    const defs = el('defs');
    defs.innerHTML = `
      <pattern id="band-hatch" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="10" stroke="#b25b1a" stroke-width="2"/>
      </pattern>
      <pattern id="problem-hatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(-45)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="#c0392b" stroke-width="1.5"/>
      </pattern>
      <marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="#333"/>
      </marker>`;
    svg.appendChild(defs);

    const x0 = padding, y0 = padding;
    const sx = v => x0 + v * scale;
    const sy = v => y0 + v * scale;

    // ----- heatmap (slab points) -----
    if (toggles.showHeatmap) {
      drawHeatmap(svg, analysis, sx, sy, g, scale);
    }

    // ----- house outline -----
    const outline = el('rect');
    outline.setAttribute('x', sx(0));
    outline.setAttribute('y', sy(0));
    outline.setAttribute('width', g.L * scale);
    outline.setAttribute('height', g.W * scale);
    outline.setAttribute('fill', '#fcf9f3');
    outline.setAttribute('stroke', '#333');
    outline.setAttribute('stroke-width', 3);
    outline.setAttribute('rx', 4);
    svg.appendChild(outline);

    // ----- band board (thick perimeter ring) -----
    if (toggles.showBand) {
      const bandThk = 12; // px
      const band = el('rect');
      band.setAttribute('x', sx(0) - bandThk / 2);
      band.setAttribute('y', sy(0) - bandThk / 2);
      band.setAttribute('width', g.L * scale + bandThk);
      band.setAttribute('height', g.W * scale + bandThk);
      band.setAttribute('fill', 'none');
      band.setAttribute('stroke', '#b25b1a');
      band.setAttribute('stroke-width', bandThk);
      band.setAttribute('opacity', 0.35);
      svg.appendChild(band);

      // Mark band sections to replace
      if (analysis.bandPlan && analysis.bandPlan.sections) {
        analysis.bandPlan.sections.forEach(sec => {
          const path = bandSectionPath(sec, g, sx, sy, scale);
          if (path) {
            path.setAttribute('stroke', 'url(#band-hatch)');
            path.setAttribute('stroke-width', 14);
            path.setAttribute('fill', 'none');
            svg.appendChild(path);
          }
        });
      }
    }

    // ----- joists -----
    if (toggles.showJoists) {
      const isAlongLen = g.direction === 'along_length';
      g.joists.forEach(j => {
        const line = el('line');
        if (isAlongLen) {
          // joists run horizontally (parallel to length), offset along W
          line.setAttribute('x1', sx(0));
          line.setAttribute('y1', sy(j.offsetFt));
          line.setAttribute('x2', sx(g.L));
          line.setAttribute('y2', sy(j.offsetFt));
        } else {
          // joists run vertically (parallel to width), offset along L
          line.setAttribute('x1', sx(j.offsetFt));
          line.setAttribute('y1', sy(0));
          line.setAttribute('x2', sx(j.offsetFt));
          line.setAttribute('y2', sy(g.W));
        }
        // tint problem joists
        const isProblem = analysis.readings && analysis.readings.problemJoists.some(p => p.joist === j.index);
        const isCrit = analysis.readings && analysis.readings.criticalJoists.some(p => p.joist === j.index);
        line.setAttribute('stroke', isCrit ? '#c0392b' : (isProblem ? '#e67e22' : '#7c8a99'));
        line.setAttribute('stroke-width', isCrit ? 2 : (isProblem ? 1.5 : 1));
        line.setAttribute('opacity', isProblem ? 0.9 : 0.55);
        svg.appendChild(line);

        if (toggles.showJoistNumbers) {
          const t = el('text');
          if (isAlongLen) {
            t.setAttribute('x', sx(0) - 14);
            t.setAttribute('y', sy(j.offsetFt) + 4);
            t.setAttribute('text-anchor', 'end');
          } else {
            t.setAttribute('x', sx(j.offsetFt));
            t.setAttribute('y', sy(0) - 6);
            t.setAttribute('text-anchor', 'middle');
          }
          t.setAttribute('class', 'joist-label');
          t.textContent = j.index;
          svg.appendChild(t);
        }
      });
    }

    // ----- beams -----
    if (toggles.showBeams && analysis.beamPlan) {
      const isAlongLen = g.direction === 'along_length';
      analysis.beamPlan.forEach(beam => {
        const line = el('line');
        if (isAlongLen) {
          // joists are horizontal, beams run vertically across them
          line.setAttribute('x1', sx(beam.atFtAlongJoist));
          line.setAttribute('y1', sy(0));
          line.setAttribute('x2', sx(beam.atFtAlongJoist));
          line.setAttribute('y2', sy(g.W));
        } else {
          line.setAttribute('x1', sx(0));
          line.setAttribute('y1', sy(beam.atFtAlongJoist));
          line.setAttribute('x2', sx(g.L));
          line.setAttribute('y2', sy(beam.atFtAlongJoist));
        }
        line.setAttribute('stroke', '#1e3a5f');
        line.setAttribute('stroke-width', 6);
        line.setAttribute('opacity', 0.9);
        svg.appendChild(line);

        const t = el('text');
        if (isAlongLen) {
          t.setAttribute('x', sx(beam.atFtAlongJoist) + 8);
          t.setAttribute('y', sy(g.W) - 6);
        } else {
          t.setAttribute('x', sx(g.L) - 8);
          t.setAttribute('y', sy(beam.atFtAlongJoist) - 4);
          t.setAttribute('text-anchor', 'end');
        }
        t.setAttribute('class', 'beam-label');
        t.textContent = `${beam.id} • ${beam.sizeLabel}`;
        svg.appendChild(t);
      });
    }

    // ----- piers -----
    if (toggles.showRecommendedPiers && analysis.pierPlan) {
      analysis.pierPlan.forEach(p => {
        let x, y;
        if (p.beamId) {
          const beam = analysis.beamPlan.find(b => b.id === p.beamId);
          if (!beam) return;
          const isAlongLen = g.direction === 'along_length';
          if (isAlongLen) {
            x = sx(beam.atFtAlongJoist);
            y = sy(p.alongBeamFt);
          } else {
            x = sx(p.alongBeamFt);
            y = sy(beam.atFtAlongJoist);
          }
        } else if (p.side) {
          const side = g.sides.find(s => s.id === p.side);
          if (!side) return;
          const t = p.alongSideFt / side.lengthFt;
          x = sx(side.x1 + (side.x2 - side.x1) * t);
          y = sy(side.y1 + (side.y2 - side.y1) * t);
        } else {
          return;
        }
        const isLift = p.lowReading != null && Math.abs(p.lowReading) >= (analysis.readings.tol || 0);
        drawPier(svg, x, y, {
          fill: isLift ? '#c0392b' : '#27ae60',
          label: p.id,
          recommended: true
        });
      });
    }

    if (toggles.showExistingPiers) {
      const existingCount = +FT.state.getPath('measure.pierCount') || 0;
      // Distribute existing piers evenly under each beam line for visualization.
      if (existingCount && analysis.beamPlan && analysis.beamPlan.length) {
        const perBeam = Math.max(2, Math.floor(existingCount / analysis.beamPlan.length));
        analysis.beamPlan.forEach((beam, bi) => {
          for (let i = 0; i < perBeam; i++) {
            const t = (i + 1) / (perBeam + 1);
            const isAlongLen = g.direction === 'along_length';
            const x = isAlongLen ? sx(beam.atFtAlongJoist) : sx(g.L * t);
            const y = isAlongLen ? sy(g.W * t) : sy(beam.atFtAlongJoist);
            drawPier(svg, x - 14, y - 14, { fill: '#7c8a99', label: `E${bi + 1}.${i + 1}`, recommended: false });
          }
        });
      } else if (existingCount) {
        // sprinkle inside the perimeter
        for (let i = 0; i < existingCount; i++) {
          const t = (i + 1) / (existingCount + 1);
          drawPier(svg, sx(g.L * t), sy(g.W / 2), { fill: '#7c8a99', label: `E${i + 1}`, recommended: false });
        }
      }
    }

    // ----- dimensions -----
    if (toggles.showDims) {
      drawDimensions(svg, g, sx, sy, scale, padding);
    }

    // ----- cardinal labels -----
    drawCardinals(svg, g, sx, sy, scale);

    return svg;
  }

  function drawHeatmap(svg, analysis, sx, sy, g, scale) {
    const pts = (analysis.readings.slabPoints || []);
    if (!pts.length) return;
    pts.forEach(p => {
      const c = el('circle');
      c.setAttribute('cx', sx(p.xFt));
      c.setAttribute('cy', sy(p.yFt));
      c.setAttribute('r', Math.min(scale * 1.8, 28));
      const v = Math.abs(p.value);
      const tol = analysis.readings.tol || 0.75;
      const crit = analysis.readings.crit || 1.5;
      let color = '#27ae60';
      if (v >= crit) color = '#c0392b';
      else if (v >= tol) color = '#e67e22';
      c.setAttribute('fill', color);
      c.setAttribute('fill-opacity', 0.18);
      c.setAttribute('stroke', color);
      c.setAttribute('stroke-opacity', 0.5);
      svg.appendChild(c);

      const t = el('text');
      t.setAttribute('x', sx(p.xFt));
      t.setAttribute('y', sy(p.yFt) + 4);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('class', 'reading-label');
      t.textContent = p.value.toFixed(2);
      svg.appendChild(t);
    });
  }

  function drawPier(svg, x, y, opts) {
    const r = 14;
    const rect = el('rect');
    rect.setAttribute('x', x - r);
    rect.setAttribute('y', y - r);
    rect.setAttribute('width', r * 2);
    rect.setAttribute('height', r * 2);
    rect.setAttribute('fill', opts.fill);
    rect.setAttribute('stroke', '#333');
    rect.setAttribute('stroke-width', 1.5);
    rect.setAttribute('rx', 3);
    if (!opts.recommended) rect.setAttribute('stroke-dasharray', '4,3');
    svg.appendChild(rect);

    const t = el('text');
    t.setAttribute('x', x);
    t.setAttribute('y', y + 4);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('class', 'pier-label');
    t.textContent = opts.label;
    svg.appendChild(t);
  }

  function drawDimensions(svg, g, sx, sy, scale, padding) {
    // Bottom dimension
    const yDim = sy(g.W) + 40;
    drawDim(svg, sx(0), yDim, sx(g.L), yDim, `${g.L.toFixed(1)} ft`);
    // Right dimension
    const xDim = sx(g.L) + 40;
    drawDim(svg, xDim, sy(0), xDim, sy(g.W), `${g.W.toFixed(1)} ft`, true);
  }

  function drawDim(svg, x1, y1, x2, y2, label, vertical) {
    const line = el('line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    line.setAttribute('stroke', '#333');
    line.setAttribute('stroke-width', 1);
    line.setAttribute('marker-start', 'url(#arrow)');
    line.setAttribute('marker-end', 'url(#arrow)');
    svg.appendChild(line);
    const t = el('text');
    t.setAttribute('x', (x1 + x2) / 2);
    t.setAttribute('y', (y1 + y2) / 2);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('class', 'dim-label');
    if (vertical) t.setAttribute('transform', `rotate(-90 ${(x1 + x2) / 2} ${(y1 + y2) / 2})`);
    t.textContent = label;
    svg.appendChild(t);
  }

  function drawCardinals(svg, g, sx, sy, scale) {
    const labels = [
      { x: sx(g.L / 2), y: sy(0) - 30, text: 'FRONT' },
      { x: sx(g.L) + 60, y: sy(g.W / 2), text: 'RIGHT' },
      { x: sx(g.L / 2), y: sy(g.W) + 70, text: 'BACK' },
      { x: sx(0) - 60, y: sy(g.W / 2), text: 'LEFT' }
    ];
    labels.forEach(l => {
      const t = el('text');
      t.setAttribute('x', l.x);
      t.setAttribute('y', l.y);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('class', 'cardinal');
      t.textContent = l.text;
      svg.appendChild(t);
    });
  }

  function bandSectionPath(sec, g, sx, sy, scale) {
    const side = g.sides.find(s => s.id === sec.side);
    if (!side) return null;
    const tStart = sec.startFt / side.lengthFt;
    const tEnd = sec.endFt / side.lengthFt;
    const x1 = side.x1 + (side.x2 - side.x1) * tStart;
    const y1 = side.y1 + (side.y2 - side.y1) * tStart;
    const x2 = side.x1 + (side.x2 - side.x1) * tEnd;
    const y2 = side.y1 + (side.y2 - side.y1) * tEnd;
    const line = el('line');
    line.setAttribute('x1', sx(x1));
    line.setAttribute('y1', sy(y1));
    line.setAttribute('x2', sx(x2));
    line.setAttribute('y2', sy(y2));
    return line;
  }

  function buildLegend() {
    const wrap = document.createElement('div');
    wrap.className = 'drawing-legend';
    wrap.innerHTML = `
      <h4>Legend</h4>
      <ul>
        <li><span class="lg-swatch" style="background:#27ae60"></span>Recommended pier (layout)</li>
        <li><span class="lg-swatch" style="background:#c0392b"></span>Recommended pier (lift point)</li>
        <li><span class="lg-swatch" style="background:#7c8a99; border:1px dashed #333"></span>Existing pier</li>
        <li><span class="lg-line" style="background:#1e3a5f"></span>Recommended beam</li>
        <li><span class="lg-line" style="background:#7c8a99"></span>Floor joist</li>
        <li><span class="lg-line" style="background:#e67e22"></span>Joist out of tolerance</li>
        <li><span class="lg-line" style="background:#c0392b"></span>Joist critical</li>
        <li><span class="lg-swatch" style="background:repeating-linear-gradient(45deg,#b25b1a,#b25b1a 4px,#fcf9f3 4px,#fcf9f3 8px)"></span>Band board section to replace</li>
        <li><span class="lg-swatch" style="background:#b25b1a; opacity:0.35"></span>Existing band board (perimeter)</li>
      </ul>`;
    return wrap;
  }

  function computeScale(g, maxPx) {
    const maxDim = Math.max(g.L, g.W);
    return maxPx / maxDim;
  }

  function el(tag) { return document.createElementNS(SVG_NS, tag); }

  // Download current SVG
  function download() {
    const svg = document.querySelector('.foundation-svg');
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n` + xml], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const job = (FT.state.getPath('intake.jobName') || 'foundation').replace(/[^a-z0-9-_]+/gi, '-');
    a.download = `${job}-plan.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  FT.drawing = { render, download };
})();
