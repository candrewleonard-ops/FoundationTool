// FoundationTool — top-level controller. Wires nav, form binding, save/load,
// and the per-step renderers.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    // Load any saved state first so the form reflects it.
    FT.state.load();

    bindStepper();
    bindHeader();
    bindForm();
    bindNextPrev();
    bindLevelButtons();
    bindDrawingToggles();
    bindDrawingDownload();
    bindPrint();

    // Sync form -> screen for the current step (intake by default).
    syncFormFromState();
    goToStep(FT.state.getPath('ui.currentStep') || 'intake');

    // Live recalculations on every change.
    FT.state.subscribe(() => {
      FT.measurements.refresh();
    });
    FT.measurements.refresh();
  }

  // ---------------------------------------------------------------------------
  // Step nav
  // ---------------------------------------------------------------------------
  function bindStepper() {
    document.querySelectorAll('.stepper .step').forEach(btn => {
      btn.addEventListener('click', () => goToStep(btn.dataset.step));
    });
  }

  function bindNextPrev() {
    document.querySelectorAll('[data-next]').forEach(b => b.addEventListener('click', () => goToStep(b.dataset.next)));
    document.querySelectorAll('[data-prev]').forEach(b => b.addEventListener('click', () => goToStep(b.dataset.prev)));
  }

  function goToStep(step) {
    FT.state.setPath('ui.currentStep', step, { silent: true });
    document.querySelectorAll('.step-panel').forEach(p => {
      p.hidden = p.dataset.panel !== step;
    });
    document.querySelectorAll('.stepper .step').forEach(b => {
      b.classList.toggle('active', b.dataset.step === step);
    });
    // Per-step renderers
    switch (step) {
      case 'diagnostics':
        FT.diagnosticsModule.render(document.getElementById('diagnostics-host'));
        break;
      case 'measurements':
        FT.measurements.refresh();
        break;
      case 'levels':
        FT.levelsModule.build(document.getElementById('levels-host'));
        break;
      case 'analysis':
        FT.analyzer.run();
        FT.report.renderAnalysis(document.getElementById('analysis-host'));
        break;
      case 'drawing':
        FT.analyzer.run();
        FT.drawing.render(document.getElementById('drawing-host'));
        break;
      case 'instructions':
        FT.analyzer.run();
        FT.instructions.render(document.getElementById('instructions-host'));
        break;
      case 'report':
        FT.analyzer.run();
        FT.report.renderReport(document.getElementById('report-host'));
        break;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------------------------------------------------------------------------
  // Header buttons
  // ---------------------------------------------------------------------------
  function bindHeader() {
    document.getElementById('btn-save').addEventListener('click', () => {
      FT.state.save();
      const json = FT.state.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const name = (FT.state.getPath('intake.jobName') || 'foundation').replace(/[^a-z0-9-_]+/gi, '-');
      a.download = `${name}.foundationtool.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    document.getElementById('btn-load').addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.addEventListener('change', () => {
        const f = input.files && input.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          if (FT.state.importJSON(r.result)) {
            syncFormFromState();
            goToStep(FT.state.getPath('ui.currentStep') || 'intake');
          } else {
            alert('That file does not look like a FoundationTool save.');
          }
        };
        r.readAsText(f);
      });
      input.click();
    });

    document.getElementById('btn-reset').addEventListener('click', () => {
      if (!confirm('Reset all inputs? This cannot be undone.')) return;
      FT.state.reset();
      syncFormFromState();
      goToStep('intake');
    });

    document.getElementById('btn-export').addEventListener('click', () => goToStep('report'));
  }

  // ---------------------------------------------------------------------------
  // Form binding — every [data-field] input round-trips through state.
  // ---------------------------------------------------------------------------
  function bindForm() {
    document.querySelectorAll('[data-field]').forEach(el => {
      el.addEventListener('input', () => {
        const path = el.dataset.field;
        const v = el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value;
        FT.state.setPath(path, v, { silent: true });
        FT.measurements.refresh();
      });
      el.addEventListener('change', () => {
        const path = el.dataset.field;
        const v = el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value;
        FT.state.setPath(path, v);
        FT.measurements.refresh();
      });
    });
  }

  function syncFormFromState() {
    document.querySelectorAll('[data-field]').forEach(el => {
      const v = FT.state.getPath(el.dataset.field);
      if (v == null) return;
      el.value = v;
    });
    document.querySelectorAll('[data-toggle]').forEach(el => {
      const v = FT.state.getPath('ui.drawingToggles.' + el.dataset.toggle);
      el.checked = v !== false;
    });
  }

  // ---------------------------------------------------------------------------
  // Level controls
  // ---------------------------------------------------------------------------
  function bindLevelButtons() {
    document.getElementById('btn-build-grid').addEventListener('click', () => {
      FT.levelsModule.build(document.getElementById('levels-host'));
    });
    document.getElementById('btn-clear-readings').addEventListener('click', () => {
      if (!confirm('Clear all level readings?')) return;
      FT.levelsModule.clearReadings();
      FT.levelsModule.build(document.getElementById('levels-host'));
    });
  }

  // ---------------------------------------------------------------------------
  // Drawing toggles
  // ---------------------------------------------------------------------------
  function bindDrawingToggles() {
    document.querySelectorAll('[data-toggle]').forEach(el => {
      el.addEventListener('change', () => {
        FT.state.setPath('ui.drawingToggles.' + el.dataset.toggle, el.checked);
        if (FT.state.getPath('ui.currentStep') === 'drawing') {
          FT.drawing.render(document.getElementById('drawing-host'));
        }
      });
    });
  }

  function bindDrawingDownload() {
    document.getElementById('btn-download-svg').addEventListener('click', () => FT.drawing.download());
  }

  function bindPrint() {
    document.getElementById('btn-print').addEventListener('click', () => window.print());
  }

})();
