// FoundationTool — level reading grid renderer. Two modes:
//   joist: one row per joist, multiple stations along each joist
//   slab:  cols x rows grid across the slab
// Both feed into the analyzer.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  function build(host) {
    const lev = FT.state.getPath('levels');
    const m = FT.state.getPath('measure');
    const d = FT.measurements.derive();

    host.innerHTML = '';

    if (lev.mode === 'joist' || lev.mode === 'both') {
      host.appendChild(buildJoistGrid(d, m, lev));
    }
    if (lev.mode === 'slab' || lev.mode === 'both') {
      host.appendChild(buildSlabGrid(d, m, lev));
    }

    refreshStats();
  }

  function buildJoistGrid(d, m, lev) {
    const wrap = el('section', 'card');
    wrap.innerHTML = `<legend>Per-Joist Readings</legend>`;
    const n = d.joistCount;
    const length = d.joistLengthFt;
    if (!n || !length) {
      wrap.innerHTML += `<p class="muted">Enter house dimensions and joist info on the Measurements step to build the grid.</p>`;
      return wrap;
    }

    // Default stations: every 4 ft along the joist plus the two ends.
    const stationFts = [];
    stationFts.push(0);
    for (let x = 4; x < length; x += 4) stationFts.push(+x.toFixed(1));
    if (stationFts[stationFts.length - 1] < length - 0.01) stationFts.push(+length.toFixed(1));

    const table = el('table', 'levels-table');
    table.innerHTML = `<thead><tr><th>Joist #</th>${stationFts.map(s => `<th>${s.toFixed(1)} ft</th>`).join('')}<th>Min</th><th>Max</th></tr></thead>`;
    const tb = el('tbody');
    for (let i = 1; i <= n; i++) {
      const row = el('tr');
      row.dataset.joist = i;
      row.innerHTML = `<th>#${i}</th>` + stationFts.map(s => {
        const v = readJoistAt(i, s);
        return `<td><input type="number" step="0.125" data-joist="${i}" data-station="${s}" value="${v == null ? '' : v}" /></td>`;
      }).join('') + `<td class="cell-min">—</td><td class="cell-max">—</td>`;
      tb.appendChild(row);
    }
    table.appendChild(tb);
    wrap.appendChild(table);

    wrap.addEventListener('input', evt => {
      const t = evt.target;
      if (t.matches('input[data-joist]')) {
        const ji = +t.dataset.joist;
        const station = +t.dataset.station;
        writeJoistAt(ji, station, t.value === '' ? null : +t.value);
        updateRowMinMax(t.closest('tr'));
        refreshStats();
      }
    });

    // initialize min/max
    tb.querySelectorAll('tr').forEach(updateRowMinMax);
    return wrap;
  }

  function updateRowMinMax(tr) {
    if (!tr) return;
    const cellMin = tr.querySelector('.cell-min');
    const cellMax = tr.querySelector('.cell-max');
    if (!cellMin || !cellMax) return; // header rows / non-joist rows
    const vals = [...tr.querySelectorAll('input[data-joist]')]
      .map(i => i.value === '' ? null : +i.value)
      .filter(v => v != null && isFinite(v));
    const lev = FT.state.getPath('levels');
    const tol = +lev.tolerance || 0.75;
    const crit = +lev.critical || 1.5;
    if (!vals.length) {
      cellMin.textContent = '—';
      cellMax.textContent = '—';
      return;
    }
    const mn = Math.min(...vals);
    const mx = Math.max(...vals);
    cellMin.textContent = mn.toFixed(2);
    cellMax.textContent = mx.toFixed(2);
    const range = mx - mn;
    cellMin.className = 'cell-min cell-' + bucket(range, tol, crit);
    cellMax.className = 'cell-max cell-' + bucket(range, tol, crit);
  }

  function bucket(v, tol, crit) {
    if (v >= crit) return 'crit';
    if (v >= tol) return 'warn';
    return 'ok';
  }

  function buildSlabGrid(d, m, lev) {
    const wrap = el('section', 'card');
    wrap.innerHTML = `<legend>Slab Grid Readings</legend>`;
    const L = +m.length || 0;
    const W = +m.width || 0;
    if (!L || !W) {
      wrap.innerHTML += `<p class="muted">Enter house dimensions on the Measurements step to build the grid.</p>`;
      return wrap;
    }
    // Default 4 ft grid spacing
    const cols = Math.max(2, Math.ceil(L / 4) + 1);
    const rows = Math.max(2, Math.ceil(W / 4) + 1);
    const cells = (lev.slabGrid && lev.slabGrid.cells && lev.slabGrid.cols === cols && lev.slabGrid.rows === rows)
      ? lev.slabGrid.cells
      : initSlabGrid(cols, rows, L, W);
    FT.state.setPath('levels.slabGrid', { cols, rows, cells }, { silent: true });

    const table = el('table', 'levels-table');
    let head = '<thead><tr><th></th>';
    for (let c = 0; c < cols; c++) head += `<th>${(c / (cols - 1) * L).toFixed(1)} ft</th>`;
    head += '</tr></thead>';
    table.innerHTML = head;
    const tb = el('tbody');
    for (let r = 0; r < rows; r++) {
      const tr = el('tr');
      tr.innerHTML = `<th>${(r / (rows - 1) * W).toFixed(1)} ft</th>`;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const v = cells[idx] ? cells[idx].value : null;
        tr.innerHTML += `<td><input type="number" step="0.125" data-slabidx="${idx}" value="${v == null ? '' : v}" /></td>`;
      }
      tb.appendChild(tr);
    }
    table.appendChild(tb);
    wrap.appendChild(table);

    wrap.addEventListener('input', evt => {
      const t = evt.target;
      if (t.matches('input[data-slabidx]')) {
        const idx = +t.dataset.slabidx;
        const grid = FT.state.getPath('levels.slabGrid');
        if (!grid.cells[idx]) return;
        grid.cells[idx].value = t.value === '' ? null : +t.value;
        FT.state.setPath('levels.slabGrid', grid, { silent: true });
        refreshStats();
      }
    });

    return wrap;
  }

  function initSlabGrid(cols, rows, L, W) {
    const out = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        out.push({
          row: r, col: c,
          xFt: +(c / (cols - 1) * L).toFixed(2),
          yFt: +(r / (rows - 1) * W).toFixed(2),
          value: null
        });
      }
    }
    return out;
  }

  function readJoistAt(joist, stationFt) {
    const all = FT.state.getPath('levels.joistReadings') || {};
    const arr = all[joist] && all[joist].stations;
    if (!arr) return null;
    const hit = arr.find(s => Math.abs(s.atFt - stationFt) < 0.01);
    return hit ? hit.value : null;
  }

  function writeJoistAt(joist, stationFt, value) {
    const all = FT.state.getPath('levels.joistReadings') || {};
    if (!all[joist]) all[joist] = { stations: [] };
    const arr = all[joist].stations;
    const idx = arr.findIndex(s => Math.abs(s.atFt - stationFt) < 0.01);
    if (value == null) {
      if (idx >= 0) arr.splice(idx, 1);
    } else {
      if (idx >= 0) arr[idx].value = value;
      else arr.push({ atFt: stationFt, value });
    }
    FT.state.setPath('levels.joistReadings', all);
  }

  function clearReadings() {
    FT.state.setPath('levels.joistReadings', {});
    const sg = FT.state.getPath('levels.slabGrid') || {};
    if (sg.cells) sg.cells.forEach(c => c.value = null);
    FT.state.setPath('levels.slabGrid', sg);
  }

  // ---------------------------------------------------------------------------
  // Aggregate stats — feeds the header tiles + the analyzer.
  // ---------------------------------------------------------------------------
  function collectAll() {
    const lev = FT.state.getPath('levels');
    const out = [];
    if (lev.joistReadings) {
      Object.entries(lev.joistReadings).forEach(([j, obj]) => {
        (obj.stations || []).forEach(s => {
          if (s.value != null) out.push({ kind: 'joist', joist: +j, atFt: s.atFt, value: s.value });
        });
      });
    }
    if (lev.slabGrid && lev.slabGrid.cells) {
      lev.slabGrid.cells.forEach(c => {
        if (c.value != null) out.push({ kind: 'slab', xFt: c.xFt, yFt: c.yFt, value: c.value });
      });
    }
    return out;
  }

  function refreshStats() {
    const lev = FT.state.getPath('levels');
    const tol = +lev.tolerance || 0.75;
    const crit = +lev.critical || 1.5;
    const all = collectAll();
    const elH = document.getElementById('stat-high');
    const elL = document.getElementById('stat-low');
    const elD = document.getElementById('stat-defl');
    const elO = document.getElementById('stat-oot');
    const elC = document.getElementById('stat-crit');
    if (!elH) return;
    if (!all.length) {
      [elH, elL, elD, elO, elC].forEach(e => e.textContent = '—');
      return;
    }
    const vals = all.map(r => r.value);
    const hi = Math.max(...vals);
    const lo = Math.min(...vals);
    // Benchmark adjustment: shift so highest = 0 (default).
    const benchmark = lev.benchmark;
    let shift = 0;
    if (benchmark === 'highest') shift = -hi;
    const adj = vals.map(v => v + shift);
    const adjHi = Math.max(...adj);
    const adjLo = Math.min(...adj);
    const defl = adjHi - adjLo;
    const oot = adj.filter(v => Math.abs(v) >= tol).length;
    const critCount = adj.filter(v => Math.abs(v) >= crit).length;
    elH.textContent = `${adjHi.toFixed(2)}"`;
    elL.textContent = `${adjLo.toFixed(2)}"`;
    elD.textContent = `${defl.toFixed(2)}"`;
    elO.textContent = `${oot}`;
    elC.textContent = `${critCount}`;
  }

  function el(tag, cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  FT.levelsModule = { build, refreshStats, collectAll, clearReadings };
})();
