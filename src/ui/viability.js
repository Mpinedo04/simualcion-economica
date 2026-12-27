import { VIABILITY_REGIMES, diagnoseWorldViability } from '../core/viability.js';
import { getArchetype } from '../systems/archetypes.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function fmt(v, d = 1) {
  return Number.isFinite(Number(v))
    ? Number(v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';
}

const PILLAR_META = [
  { key: 'fiscal', label: 'Fiscal', hint: 'Deuda pública e impagos' },
  { key: 'financial', label: 'Financiera', hint: 'Banca, precios y divisa' },
  { key: 'social', label: 'Social', hint: 'Bienestar, empleo y vivienda' },
  { key: 'ecological', label: 'Ecológica', hint: 'Recursos y transición limpia' },
  { key: 'productive', label: 'Productiva', hint: 'PIB real, empresas e I+D' }
];

const CRISIS_LABELS = {
  energy: 'Shock energético',
  financial: 'Crisis financiera',
  climate: 'Sequía extrema',
  technology: 'Salto disruptivo IA',
  pandemic: 'Emergencia sanitaria',
  institutional: 'Crisis institucional'
};

function statusTone(status) {
  if (status === 'viable') {
    return {
      shortWord: 'Viable',
      fg: '#6ee7b7',
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.36)',
      bar: '#34d399',
      badgeClass: 'mood-great'
    };
  }
  if (status === 'tense') {
    return {
      shortWord: 'Tenso',
      fg: '#7dd3fc',
      bg: 'rgba(56, 189, 248, 0.13)',
      border: 'rgba(56, 189, 248, 0.34)',
      bar: '#38bdf8',
      badgeClass: 'mood-ok'
    };
  }
  if (status === 'fragile') {
    return {
      shortWord: 'Frágil',
      fg: '#fcd34d',
      bg: 'rgba(251, 191, 36, 0.14)',
      border: 'rgba(251, 191, 36, 0.36)',
      bar: '#fbbf24',
      badgeClass: 'mood-warn'
    };
  }
  return {
    shortWord: 'Colapso',
    fg: '#fda4af',
    bg: 'rgba(251, 113, 133, 0.16)',
    border: 'rgba(251, 113, 133, 0.40)',
    bar: '#fb7185',
    badgeClass: 'mood-bad'
  };
}

function scoreColor(val) {
  const n = Number(val) || 0;
  if (n >= 72) return '#34d399';
  if (n >= 54) return '#38bdf8';
  if (n >= 38) return '#fbbf24';
  return '#fb7185';
}

function renderPillarMiniGrid(pillars, compact = true) {
  const gap = compact ? '8px' : '10px';
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:${gap}">
      ${PILLAR_META.map(p => {
        const val = Math.round(Number(pillars?.[p.key] ?? 0));
        const col = scoreColor(val);
        return `
          <div title="${esc(p.hint)}" style="padding:${compact ? '8px 9px' : '10px 11px'};border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06)">
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:4px;margin-bottom:5px">
              <span style="font-size:${compact ? '11px' : '11.5px'};color:var(--text-secondary);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.label}</span>
              <strong style="font:700 ${compact ? '12px' : '12.5px'} var(--mono);color:${col}">${val}</strong>
            </div>
            <div style="height:5px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden">
              <div style="width:${Math.max(0, Math.min(100, val))}%;height:100%;border-radius:inherit;background:${col};transition:width .25s ease"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function renderLiveViabilityCard(row, history, systemMeta) {
  const diag = diagnoseWorldViability(row, history || [], systemMeta || null);
  const tone = statusTone(diag.status);
  const sysColor = systemMeta?.color || 'var(--accent)';
  const sysName = systemMeta?.name || 'Sistema actual';
  const topStrength = diag.strengths[0] || 'Equilibrio operativo estable.';
  const topBottleneck = diag.bottlenecks[0] || 'Sin cuellos de botella críticos detectados.';

  return `
    <section class="card" style="padding:18px 20px;margin-bottom:18px;border-color:${tone.border};background:linear-gradient(160deg, rgba(20,28,44,0.9), rgba(11,17,28,0.94))">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <span style="width:10px;height:10px;border-radius:50%;background:${esc(sysColor)};box-shadow:0 0 10px ${esc(sysColor)};flex:0 0 auto"></span>
          <div>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted)">Diagnóstico de viabilidad en vivo</div>
            <strong style="font-size:15.5px;letter-spacing:-.015em;color:var(--text)">${esc(sysName)}</strong>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="mood-badge ${tone.badgeClass}" style="font-size:12px;padding:5px 12px">${esc(diag.label)}</span>
          <div style="display:inline-flex;align-items:baseline;gap:3px;padding:4px 11px;border-radius:10px;background:${tone.bg};border:1px solid ${tone.border}">
            <strong style="font:800 19px var(--mono);color:${tone.fg};line-height:1">${diag.score}</strong>
            <span style="font:600 11px var(--mono);color:var(--text-muted)">/100</span>
          </div>
        </div>
      </div>

      <div style="margin-bottom:14px">
        ${renderPillarMiniGrid(diag.pillars, true)}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px;margin-bottom:12px">
        <div style="padding:10px 12px;border-radius:11px;background:rgba(52,211,153,0.07);border:1px solid rgba(52,211,153,0.22)">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6ee7b7;margin-bottom:3px">✓ Principal fortaleza</div>
          <div style="font-size:12.8px;color:#dbe7f5;line-height:1.42">${esc(topStrength)}</div>
        </div>
        <div style="padding:10px 12px;border-radius:11px;background:${diag.status === 'viable' ? 'rgba(56,189,248,0.07)' : 'rgba(251,191,36,0.08)'};border:1px solid ${diag.status === 'viable' ? 'rgba(56,189,248,0.22)' : 'rgba(251,191,36,0.28)'}">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:${diag.status === 'viable' ? '#7dd3fc' : '#fcd34d'};margin-bottom:3px">▲ Principal cuello de botella</div>
          <div style="font-size:12.8px;color:#dbe7f5;line-height:1.42">${esc(topBottleneck)}</div>
        </div>
      </div>

      <div style="padding:10px 13px;border-radius:11px;background:rgba(255,255,255,0.03);border:1px solid var(--border);font-size:12.5px;color:var(--text-secondary);line-height:1.45">
        <strong style="color:var(--text)">Condición clave para ser viable:</strong> ${esc(diag.conditionsForSuccess)}
      </div>
    </section>
  `;
}

function pickDefaultCellKey(matrixResult, selectedCellKey) {
  if (!matrixResult || !matrixResult.cells) return null;
  if (selectedCellKey && matrixResult.cells[selectedCellKey]) return selectedCellKey;

  const regimes = matrixResult.regimes || [];
  const systems = matrixResult.systems || [];
  if (!regimes.length || !systems.length) return null;

  // Pick the cell with the most revealing contrast (widest spread across systems in a stress regime)
  let bestContrastKey = `${regimes[0].id}::${systems[0].id}`;
  let bestSpread = -1;

  for (const r of regimes) {
    const scores = systems
      .map(s => ({ key: `${r.id}::${s.id}`, score: matrixResult.cells[`${r.id}::${s.id}`]?.diagnosis?.score ?? 50 }))
      .sort((a, b) => b.score - a.score);
    if (scores.length >= 2) {
      const spread = scores[0].score - scores[scores.length - 1].score;
      if (spread > bestSpread) {
        bestSpread = spread;
        // Highlight the top performer in the most polarizing stress regime
        bestContrastKey = scores[0].key;
      }
    }
  }
  return matrixResult.cells[bestContrastKey] ? bestContrastKey : `${regimes[0].id}::${systems[0].id}`;
}

function renderRegimeOverrideChips(regime) {
  const chips = [];
  const arch = getArchetype(regime.archetypeId);
  if (arch) chips.push(arch.short);
  const ov = regime.initialOverrides || {};
  if (ov.medianAge) chips.push(`Edad mediana ${ov.medianAge}`);
  if (ov.fertilityRate) chips.push(`Natalidad ${fmt(ov.fertilityRate, 2)}`);
  if (ov.publicDebtToGdp) chips.push(`Deuda inicial ${Math.round(ov.publicDebtToGdp * 100)}%`);
  if (ov.inequalitySkew) chips.push(`Alta desigualdad`);
  if (ov.initialAutomation) chips.push(`IA inicial ${Math.round(ov.initialAutomation * 100)}%`);
  if (ov.waterMultiplier) chips.push(`Agua ${Math.round(ov.waterMultiplier * 100)}%`);
  if (ov.fuelMultiplier) chips.push(`Combustible ${Math.round(ov.fuelMultiplier * 100)}%`);
  if (ov.institutionalTrust) chips.push(`Confianza ${Math.round(ov.institutionalTrust * 100)}%`);
  if (regime.crisis && regime.crisis.type) {
    const cName = CRISIS_LABELS[regime.crisis.type] || regime.crisis.type;
    chips.push(`${cName} (Año ${regime.crisis.year})`);
  }
  return chips.map(ch =>
    `<span style="padding:3px 9px;border-radius:999px;background:rgba(255,255,255,0.06);border:1px solid var(--border);font:500 11px var(--mono);color:#cbd5e1">${esc(ch)}</span>`
  ).join('');
}

export function renderViabilityLab(matrixResult, running = false, progress = null, selectedCellKey = null) {
  const completed = Number(progress?.completed) || 0;
  const total = Number(progress?.total) || (VIABILITY_REGIMES.length * 6);
  const pct = Number.isFinite(Number(progress?.pct))
    ? Number(progress.pct)
    : (total > 0 ? Math.round((completed / total) * 100) : 0);
  const statusText = progress && progress.regime && progress.system
    ? `Evaluando ${progress.regime} · ${progress.system}...`
    : 'Simulando los 6 sistemas en los 8 escenarios de estrés...';

  const headerHtml = `
    <div class="view-header" style="margin-bottom:20px">
      <div>
        <span class="eyebrow">Laboratorio de Viabilidad</span>
        <h1>¿En qué condiciones prospera o falla cada sistema?</h1>
        <p>Compara los 6 sistemas económicos bajo 8 escenarios reales de estrés (demográfico, climático, deuda, IA, desigualdad y confianza) con sociedades iniciales idénticas y eventos pareados.</p>
      </div>
      <div class="header-controls">
        <button class="btn btn-primary" data-action="run-viability" ${running ? 'disabled' : ''}>
          ${running ? '⏳ Analizando viabilidad...' : '▶ Analizar viabilidad (6 sistemas × 8 escenarios)'}
        </button>
      </div>
    </div>
  `;

  const progressHtml = running ? `
    <div class="card card-body" style="margin-bottom:20px;border-color:rgba(56,189,248,0.35)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <strong id="viability-status" style="font-size:13.5px;color:#dbeafe">${esc(statusText)}</strong>
        <span id="viability-numbers" style="font:600 12.5px var(--mono);color:var(--accent)">${completed} / ${total} (${pct}%)</span>
      </div>
      <div class="progress-bar" style="margin:10px 0 4px">
        <div id="viability-fill" class="progress-fill" style="width:${pct}%"></div>
      </div>
      <div style="font-size:12px;color:var(--text-muted)">Ejecución determinista pareada (15 años por celda) · sin bloquear la interfaz</div>
    </div>
  ` : '';

  if (!matrixResult || !matrixResult.cells) {
    return `
      ${headerHtml}
      ${progressHtml}
      <div class="card card-body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px">
          <div>
            <h2 style="margin:0 0 4px;font-size:17px">Los 8 escenarios de prueba</h2>
            <p style="margin:0;font-size:13px;color:var(--text-secondary)">Pulsa el botón superior para generar la matriz completa de 48 simulaciones, o carga directamente cualquier escenario en los 6 mundos en vivo.</p>
          </div>
          <span style="font:600 12px var(--mono);color:var(--text-muted)">8 condiciones × 6 sistemas = 48 pruebas</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px">
          ${VIABILITY_REGIMES.map(r => `
            <div style="padding:15px 16px;border-radius:14px;background:rgba(255,255,255,0.025);border:1px solid var(--border);display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;align-items:center;gap:9px">
                <span style="width:32px;height:32px;border-radius:9px;display:grid;place-items:center;background:rgba(56,189,248,0.10);border:1px solid rgba(56,189,248,0.22);font-size:15px">${esc(r.icon)}</span>
                <strong style="font-size:14.5px;color:var(--text);line-height:1.25">${esc(r.name)}</strong>
              </div>
              <p style="margin:0;font-size:12.5px;color:var(--text-secondary);line-height:1.45;flex:1">${esc(r.summary)}</p>
              <div style="display:flex;flex-wrap:wrap;gap:5px">${renderRegimeOverrideChips(r)}</div>
              <div style="padding-top:4px">
                <button class="btn btn-secondary btn-sm" data-load-regime="${esc(r.id)}" style="width:100%">
                  Probar este escenario en vivo →
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  const systems = matrixResult.systems || [];
  const regimes = matrixResult.regimes || VIABILITY_REGIMES;
  const bestByRegime = matrixResult.bestByRegime || {};
  const averagesMap = Array.isArray(matrixResult.systemAverages)
    ? Object.fromEntries(matrixResult.systemAverages.map(a => [a.systemId || a.id, a]))
    : (matrixResult.systemAverages || {});

  // Summary bar: average viability per system across all 8 stress regimes
  const sortedSystems = [...systems].sort((a, b) => (averagesMap[b.id]?.avgScore || 0) - (averagesMap[a.id]?.avgScore || 0));
  const summaryCardsHtml = sortedSystems.map((sys, idx) => {
    const avg = averagesMap[sys.id] || { avgScore: 0, status: 'fragile', label: 'Frágil', viableCount: 0, totalRegimes: regimes.length };
    const tone = statusTone(avg.status);
    return `
      <div style="padding:13px 15px;border-radius:14px;background:var(--surface);border:1px solid ${idx === 0 ? 'rgba(52,211,153,0.38)' : 'var(--border)'};display:flex;flex-direction:column;gap:7px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div style="display:flex;align-items:center;gap:7px;min-width:0">
            <span style="width:9px;height:9px;border-radius:50%;background:${esc(sys.color)};flex:0 0 auto"></span>
            <strong style="font-size:13px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(sys.name)}</strong>
          </div>
          <strong style="font:800 18px var(--mono);color:${tone.fg}">${avg.avgScore}</strong>
        </div>
        <div style="height:5px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden">
          <div style="width:${Math.max(0, Math.min(100, avg.avgScore))}%;height:100%;border-radius:inherit;background:${tone.bar}"></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-muted)">
          <span style="color:${tone.fg};font-weight:600">${esc(tone.shortWord)}</span>
          <span style="font-family:var(--mono)">${avg.viableCount}/${avg.totalRegimes || regimes.length} viables</span>
        </div>
      </div>
    `;
  }).join('');

  const activeKey = pickDefaultCellKey(matrixResult, selectedCellKey);
  const activeCell = activeKey ? matrixResult.cells[activeKey] : null;
  const activeRegime = activeCell ? (regimes.find(r => r.id === activeCell.regimeId) || regimes[0]) : regimes[0];
  const activeSystem = activeCell ? (systems.find(s => s.id === activeCell.systemId) || systems[0]) : systems[0];

  // Heatmap table rows
  const heatmapRowsHtml = regimes.map(regime => {
    const rowBest = bestByRegime[regime.id];
    const cellsHtml = systems.map(sys => {
      const key = `${regime.id}::${sys.id}`;
      const cell = matrixResult.cells[key];
      const diag = cell?.diagnosis || { score: 0, status: 'failing', label: 'Sin datos' };
      const tone = statusTone(diag.status);
      const isSelected = key === activeKey;
      const isRowBest = rowBest && rowBest.systemId === sys.id;
      return `
        <td style="padding:6px;text-align:center">
          <button
            type="button"
            data-viability-cell="${esc(key)}"
            title="${esc(`${regime.name} · ${sys.name}: ${diag.score}/100 (${diag.label})`)}"
            style="width:100%;min-width:66px;padding:8px 5px;border-radius:11px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;background:${tone.bg};border:${isSelected ? '2px solid #ffffff' : `1px solid ${tone.border}`};box-shadow:${isSelected ? `0 0 0 3px ${tone.bg}, 0 6px 18px rgba(0,0,0,0.38)` : 'none'};transform:${isSelected ? 'scale(1.03)' : 'none'};transition:all .14s ease"
          >
            <div style="display:flex;align-items:center;gap:4px">
              <strong style="font:800 16px var(--mono);color:${tone.fg};line-height:1">${diag.score}</strong>
              ${isRowBest ? `<span title="Mejor sistema en este escenario" style="font-size:11px;color:#fde68a">★</span>` : ''}
            </div>
            <span style="font-size:10.5px;font-weight:700;color:${tone.fg};opacity:0.92;letter-spacing:.02em">${esc(tone.shortWord)}</span>
          </button>
        </td>
      `;
    }).join('');

    return `
      <tr>
        <td style="padding:9px 10px;min-width:162px;max-width:205px;white-space:normal">
          <div style="display:flex;align-items:center;gap:9px">
            <span style="font-size:16px;flex:0 0 auto">${esc(regime.icon)}</span>
            <div>
              <strong style="display:block;font-size:13px;color:var(--text);line-height:1.25">${esc(regime.name)}</strong>
              <small style="display:block;font-size:11px;color:var(--text-muted);line-height:1.3;margin-top:2px">${esc(regime.short)}</small>
            </div>
          </div>
        </td>
        ${cellsHtml}
      </tr>
    `;
  }).join('');

  // Causal Inspector panel for selected cell
  let inspectorHtml = '';
  if (activeCell && activeRegime && activeSystem) {
    const diag = activeCell.diagnosis;
    const tone = statusTone(diag.status);
    const fin = activeCell.final || {};
    const best = bestByRegime[activeRegime.id];
    const verdictIntro = diag.status === 'viable'
      ? `${activeSystem.name} supera las tensiones de «${activeRegime.name}» manteniendo equilibrados sus 5 pilares.`
      : diag.status === 'tense'
        ? `${activeSystem.name} sigue siendo operable en «${activeRegime.name}», pero arrastra presiones que exigen ajustes.`
        : diag.status === 'fragile'
          ? `${activeSystem.name} muestra vulnerabilidad estructural ante «${activeRegime.name}»: uno o más pilares caen en zona de riesgo.`
          : `${activeSystem.name} entra en riesgo de colapso bajo «${activeRegime.name}» al romperse un pilar crítico del equilibrio económico.`;

    const comparisonNote = best && best.systemId !== activeSystem.id
      ? `Mejor desempeño en este escenario: ${best.systemName} (${best.score}/100).`
      : `★ Es el sistema con mayor viabilidad en este escenario.`;

    inspectorHtml = `
      <aside class="card" style="padding:20px 22px;border-color:${tone.border};background:linear-gradient(170deg, rgba(19,27,43,0.92), rgba(11,17,28,0.96))">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px">
          <div>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted);margin-bottom:4px">
              Inspector causal · Celda seleccionada
            </div>
            <h2 style="margin:0 0 4px;font-size:18px;font-weight:800;letter-spacing:-.02em;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span>${esc(activeRegime.icon)} ${esc(activeRegime.name)}</span>
              <span style="color:var(--text-muted);font-weight:500">×</span>
              <span style="color:${esc(activeSystem.color)}">${esc(activeSystem.name)}</span>
            </h2>
            <p style="margin:0;font-size:12.8px;color:var(--text-secondary);line-height:1.45">${esc(activeRegime.summary)}</p>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
            <span class="mood-badge ${tone.badgeClass}" style="font-size:12px;padding:5px 12px">${esc(diag.label)}</span>
            <div style="display:inline-flex;align-items:baseline;gap:3px;padding:4px 12px;border-radius:10px;background:${tone.bg};border:1px solid ${tone.border}">
              <strong style="font:800 22px var(--mono);color:${tone.fg};line-height:1">${diag.score}</strong>
              <span style="font:600 11.5px var(--mono);color:var(--text-muted)">/100</span>
            </div>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">
          ${renderRegimeOverrideChips(activeRegime)}
        </div>

        <div style="margin-bottom:16px">
          <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:8px">Los 5 pilares de viabilidad</div>
          ${renderPillarMiniGrid(diag.pillars, false)}
        </div>

        <div style="padding:12px 14px;border-radius:12px;background:rgba(255,255,255,0.035);border:1px solid var(--border);margin-bottom:14px">
          <div style="font-size:13px;color:var(--text);font-weight:600;margin-bottom:4px">${esc(verdictIntro)}</div>
          <div style="font-size:12px;color:var(--text-secondary)">${esc(comparisonNote)}</div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:14px">
          <div style="padding:13px 14px;border-radius:12px;background:rgba(52,211,153,0.06);border:1px solid rgba(52,211,153,0.22)">
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6ee7b7;margin-bottom:8px">✓ Fortalezas observadas</div>
            <ul style="margin:0;padding-left:17px;display:flex;flex-direction:column;gap:6px;font-size:12.6px;color:#dbe7f5;line-height:1.42">
              ${(diag.strengths || []).map(s => `<li>${esc(s)}</li>`).join('')}
            </ul>
          </div>
          <div style="padding:13px 14px;border-radius:12px;background:rgba(251,113,133,0.06);border:1px solid rgba(251,113,133,0.24)">
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#fda4af;margin-bottom:8px">▲ Cuellos de botella causales</div>
            <ul style="margin:0;padding-left:17px;display:flex;flex-direction:column;gap:6px;font-size:12.6px;color:#ffe4e6;line-height:1.42">
              ${(diag.bottlenecks || []).map(b => `<li>${esc(b)}</li>`).join('')}
            </ul>
          </div>
        </div>

        <div style="padding:11px 14px;border-radius:12px;background:rgba(56,189,248,0.07);border:1px solid rgba(56,189,248,0.24);margin-bottom:14px;font-size:12.6px;color:#dbeafe;line-height:1.45">
          <strong>Qué necesita este sistema para sostenerse:</strong> ${esc(diag.conditionsForSuccess)}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:8px;margin-bottom:16px">
          <div class="econ-cell"><small>Bienestar</small><strong>${fmt(fin.wellbeing, 0)}/100</strong></div>
          <div class="econ-cell"><small>PIB real/pers.</small><strong>${fmt(fin.realGdp, 0)}</strong></div>
          <div class="econ-cell"><small>Empleo</small><strong>${fmt(fin.employment, 1)}%</strong></div>
          <div class="econ-cell"><small>Deuda / PIB</small><strong class="${(fin.debtRatio || 0) > 120 ? 'neg' : ''}">${fmt(fin.debtRatio, 0)}%</strong></div>
          <div class="econ-cell"><small>Inflación</small><strong>${fmt(fin.inflation, 1)}%</strong></div>
          <div class="econ-cell"><small>Morosidad</small><strong class="${(fin.bankNplRatio || 0) > 8 ? 'neg' : ''}">${fmt(fin.bankNplRatio, 1)}%</strong></div>
          <div class="econ-cell"><small>Gini ingresos</small><strong>${fmt(fin.giniIncome, 2)}</strong></div>
          <div class="econ-cell"><small>Reservas</small><strong class="${(fin.resources || 100) < 55 ? 'neg' : 'pos'}">${fmt(fin.resources, 0)}%</strong></div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <span style="font-size:12px;color:var(--text-muted)">Horizonte evaluado: ${matrixResult.years || 15} años · pulsa cualquier otra celda para comparar causas.</span>
          <button class="btn btn-primary" data-load-regime="${esc(activeRegime.id)}">
            Probar este escenario en los 6 mundos en vivo →
          </button>
        </div>
      </aside>
    `;
  }

  return `
    ${headerHtml}
    ${progressHtml}

    <div style="margin-bottom:18px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap">
        <span style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted)">Viabilidad media en los ${regimes.length} escenarios de estrés</span>
        <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--text-secondary)">
          <span><b style="color:#6ee7b7">●</b> 72–100 Viable</span>
          <span><b style="color:#7dd3fc">●</b> 54–71 Tenso</span>
          <span><b style="color:#fcd34d">●</b> 38–53 Frágil</span>
          <span><b style="color:#fda4af">●</b> 0–37 Colapso</span>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px">
        ${summaryCardsHtml}
      </div>
    </div>

    <div class="two-col" style="align-items:start">
      <div class="card" style="overflow:hidden">
        <div class="card-head" style="padding-bottom:10px">
          <div>
            <h2>Mapa de Calor de Viabilidad (${regimes.length} condiciones × ${systems.length} sistemas)</h2>
            <p>Haz clic en cualquier celda para inspeccionar los 5 pilares y las causas exactas de éxito o fallo. ★ marca el líder de cada fila.</p>
          </div>
        </div>
        <div class="table-wrap" style="padding:0 12px 14px">
          <table>
            <thead>
              <tr>
                <th>Escenario socioeconómico</th>
                ${systems.map(sys => `
                  <th style="text-align:center;padding:10px 6px">
                    <span class="swatch" style="background:${esc(sys.color)};margin-right:5px"></span>${esc(sys.short)}
                  </th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${heatmapRowsHtml}
            </tbody>
          </table>
        </div>
      </div>

      ${inspectorHtml}
    </div>
  `;
}
