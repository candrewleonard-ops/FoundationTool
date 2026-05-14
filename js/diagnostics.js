// FoundationTool — diagnostic questionnaire renderer + scorer.

(function () {
  'use strict';

  const FT = window.FT || (window.FT = {});

  function renderDiagnostics(host) {
    const s = FT.state.getPath('diagnostics') || {};
    const summary = computeSummary();

    const summaryHtml = `
      <div class="diag-summary card ${summary.cls}">
        <div class="diag-summary-main">
          <h3>${summary.label}</h3>
          <p>Score: <strong>${summary.score}</strong> / ${summary.max} &mdash; ${summary.yesCount} yes, ${summary.noCount} no, ${summary.unanswered} unanswered.</p>
        </div>
        <div class="diag-summary-tags">
          ${Object.entries(summary.tagCounts).map(([t, c]) => `<span class="tag">${t} &times; ${c}</span>`).join('')}
        </div>
      </div>`;

    const groupHtml = FT.diagnosticGroups.map(group => {
      const qs = FT.diagnostics.filter(q => q.group === group);
      const rows = qs.map(q => {
        const cur = s[q.id] || { answer: null, note: '' };
        return `
          <div class="diag-row" data-qid="${q.id}">
            <div class="diag-text">
              <span class="sev-pip sev-${q.severity}" title="${q.severity} severity"></span>
              ${q.text}
            </div>
            <div class="diag-controls">
              <label class="seg"><input type="radio" name="d_${q.id}" value="yes"${cur.answer === 'yes' ? ' checked' : ''}/><span>Yes</span></label>
              <label class="seg"><input type="radio" name="d_${q.id}" value="no"${cur.answer === 'no' ? ' checked' : ''}/><span>No</span></label>
              <label class="seg"><input type="radio" name="d_${q.id}" value="na"${cur.answer === 'na' ? ' checked' : ''}/><span>N/A</span></label>
              <input type="text" class="diag-note" placeholder="Notes…" value="${escapeAttr(cur.note || '')}"/>
            </div>
          </div>`;
      }).join('');
      return `<fieldset class="card diag-group"><legend>${group}</legend>${rows}</fieldset>`;
    }).join('');

    host.innerHTML = summaryHtml + groupHtml;
    bindDiagnostics(host);
  }

  function bindDiagnostics(host) {
    host.querySelectorAll('.diag-row').forEach(row => {
      const qid = row.dataset.qid;
      row.querySelectorAll('input[type=radio]').forEach(r => {
        r.addEventListener('change', () => {
          const cur = FT.state.getPath('diagnostics.' + qid) || { answer: null, note: '' };
          cur.answer = r.value;
          FT.state.setPath('diagnostics.' + qid, cur);
          // refresh the summary card without rebuilding the whole panel
          const summary = computeSummary();
          const card = host.querySelector('.diag-summary');
          if (card) card.outerHTML = `
            <div class="diag-summary card ${summary.cls}">
              <div class="diag-summary-main">
                <h3>${summary.label}</h3>
                <p>Score: <strong>${summary.score}</strong> / ${summary.max} &mdash; ${summary.yesCount} yes, ${summary.noCount} no, ${summary.unanswered} unanswered.</p>
              </div>
              <div class="diag-summary-tags">
                ${Object.entries(summary.tagCounts).map(([t, c]) => `<span class="tag">${t} &times; ${c}</span>`).join('')}
              </div>
            </div>`;
        });
      });
      const note = row.querySelector('.diag-note');
      note.addEventListener('input', () => {
        const cur = FT.state.getPath('diagnostics.' + qid) || { answer: null, note: '' };
        cur.note = note.value;
        FT.state.setPath('diagnostics.' + qid, cur, { silent: true });
      });
    });
  }

  function computeSummary() {
    const answers = FT.state.getPath('diagnostics') || {};
    let score = 0, max = 0, yesCount = 0, noCount = 0, unanswered = 0;
    const tagCounts = {};
    FT.diagnostics.forEach(q => {
      max += q.weight;
      const a = (answers[q.id] || {}).answer;
      // For "invert" questions (yes = good, no = bad), bad answer is 'no'
      const triggers = q.invert ? a === 'no' : a === 'yes';
      if (triggers) {
        score += q.weight;
        q.tags.forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
      }
      if (a === 'yes') yesCount++;
      else if (a === 'no') noCount++;
      else if (a !== 'na') unanswered++;
    });
    let band = FT.severityThresholds.major;
    if (score <= FT.severityThresholds.minor.max) band = FT.severityThresholds.minor;
    else if (score <= FT.severityThresholds.moderate.max) band = FT.severityThresholds.moderate;
    return {
      score, max, yesCount, noCount, unanswered,
      label: band.label, cls: band.class,
      tagCounts
    };
  }

  // Helper: extract the "triggered" findings as plain objects for the analyzer.
  function getTriggeredFindings() {
    const answers = FT.state.getPath('diagnostics') || {};
    return FT.diagnostics.filter(q => {
      const a = (answers[q.id] || {}).answer;
      return q.invert ? a === 'no' : a === 'yes';
    }).map(q => ({
      id: q.id, group: q.group, text: q.text,
      severity: q.severity, tags: q.tags,
      note: (answers[q.id] || {}).note || ''
    }));
  }

  function escapeAttr(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  FT.diagnosticsModule = {
    render: renderDiagnostics,
    computeSummary,
    getTriggeredFindings
  };
})();
