// FoundationTool — state store. Single global state, dotted-path setters,
// subscribers, and localStorage persistence.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});
  const STORAGE_KEY = 'foundationtool.v1';

  const defaultState = () => ({
    intake: {
      jobName: '',
      address: '',
      inspector: '',
      date: '',
      yearBuilt: '',
      foundationType: 'pier_and_beam',
      stories: '1',
      exterior: 'brick',
      soil: 'clay',
      climate: 'hot_humid'
    },
    diagnostics: {
      // id -> { answer: 'yes'|'no'|null, note: '' }
    },
    measure: {
      length: '',
      width: '',
      shape: 'rectangle',
      areaSqft: '',
      joistDirection: 'along_width',
      joistSize: '2x10',
      joistSpacing: '16',
      joistSpecies: 'spf2',
      joistLength: '',
      joistCount: '',
      beamCount: 0,
      beamSize: '3-2x12',
      pierCount: 0,
      pierType: 'concrete_block',
      maxBeamSpan: 8,
      maxPierSpacing: 8,
      bandSize: '2x10',
      bandCondition: 'good'
    },
    levels: {
      mode: 'joist',
      benchmark: 'highest',
      tolerance: 0.75,
      critical: 1.5,
      joistReadings: {},   // joistIndex -> { stations: [{ atFt, value }] }
      slabGrid: {          // grid of readings for slab mode
        cols: 0,
        rows: 0,
        cells: []          // flat array [{row,col,xFt,yFt,value}]
      }
    },
    ui: {
      currentStep: 'intake',
      drawingToggles: {
        showJoists: true,
        showJoistNumbers: true,
        showBeams: true,
        showExistingPiers: true,
        showRecommendedPiers: true,
        showBand: true,
        showHeatmap: true,
        showDims: true
      }
    },
    analysis: null,         // populated by analyzer
    lastUpdated: null
  });

  let state = defaultState();
  const subs = new Set();

  function getByPath(obj, path) {
    return path.split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), obj);
  }

  function setByPath(obj, path, value) {
    const keys = path.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (cur[keys[i]] == null || typeof cur[keys[i]] !== 'object') {
        cur[keys[i]] = {};
      }
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
  }

  FT.state = {
    get() { return state; },

    get raw() { return state; },

    getPath(path) { return getByPath(state, path); },

    setPath(path, value, options = {}) {
      setByPath(state, path, value);
      state.lastUpdated = Date.now();
      if (!options.silent) FT.state.emit({ path, value });
      if (!options.skipSave) FT.state.save();
    },

    merge(partial) {
      Object.assign(state, partial);
      state.lastUpdated = Date.now();
      FT.state.emit({ path: '*', value: null });
      FT.state.save();
    },

    replace(newState) {
      state = newState;
      FT.state.emit({ path: '*', value: null });
      FT.state.save();
    },

    reset() {
      state = defaultState();
      FT.state.save();
      FT.state.emit({ path: '*', value: null });
    },

    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },

    emit(evt) {
      subs.forEach(fn => {
        try { fn(evt, state); } catch (e) { console.error('subscriber', e); }
      });
    },

    save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        console.warn('localStorage save failed', e);
      }
    },

    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        // shallow-merge into defaults so new fields don't disappear
        const base = defaultState();
        state = Object.assign(base, parsed);
        // make sure nested objects exist
        ['intake', 'diagnostics', 'measure', 'levels', 'ui'].forEach(k => {
          if (typeof state[k] !== 'object' || state[k] == null) state[k] = base[k];
        });
        FT.state.emit({ path: '*', value: null });
        return true;
      } catch (e) {
        console.warn('localStorage load failed', e);
        return false;
      }
    },

    exportJSON() {
      return JSON.stringify(state, null, 2);
    },

    importJSON(json) {
      try {
        const parsed = JSON.parse(json);
        FT.state.replace(Object.assign(defaultState(), parsed));
        return true;
      } catch (e) {
        return false;
      }
    }
  };

  // Helpers that other modules use a lot.
  FT.fmt = {
    ft(n) {
      if (n == null || isNaN(n)) return '—';
      return `${(+n).toFixed(1)} ft`;
    },
    in(n) {
      if (n == null || isNaN(n)) return '—';
      return `${(+n).toFixed(2)}"`;
    },
    intOrDash(n) {
      if (n == null || isNaN(n)) return '—';
      return String(Math.round(+n));
    }
  };

})();
