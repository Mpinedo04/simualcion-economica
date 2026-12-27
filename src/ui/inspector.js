function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmt(v, d = 1) {
  return Number.isFinite(Number(v))
    ? Number(v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';
}

const OWNERSHIP_LABELS = { private: 'Privada', public: 'Pública', coop: 'Cooperativa', socialFund: 'Fondo social' };
const HOUSING_LABELS = { owned: 'Casa propia', mortgage: 'Con hipoteca', rent: 'De alquiler', public: 'Vivienda pública' };
const STATUS_LABELS = { worker: 'Trabajando', unemployed: 'En paro', retired: 'Jubilado/a', student: 'Estudiando' };

export function renderChronicle(chronicle, filter = 'all') {
  const cats = [
    ['all', 'Todo'],
    ['Empresas', 'Empresas'],
    ['Vivienda', 'Vivienda'],
    ['Social', 'Social'],
    ['Banca', 'Banca'],
    ['Política', 'Política'],
    ['Gobernante', 'Tus decisiones']
  ];
  const items = (chronicle || []).filter(item => filter === 'all' || item.category === filter);

  const pills = cats.map(([id, lbl]) =>
    `<button class="chip-btn ${filter === id ? 'active' : ''}" data-news-filter="${id}">${lbl}</button>`
  ).join('');

  const list = items.length
    ? items.slice(0, 20).map(ev => `
        <article class="news-item news-${esc(ev.severity || 'info')}">
          <div class="news-meta">
            <span>Año ${ev.year} · Trim. ${ev.q}</span>
            <span>${esc(ev.category)}</span>
          </div>
          <strong>${esc(ev.title)}</strong>
          <p>${esc(ev.detail)}</p>
        </article>
      `).join('')
    : '<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:13.5px">Aún no hay noticias en esta categoría. Pulsa <strong>Simular</strong> para ver qué sucede en la sociedad.</div>';

  return `
    <div class="chip-row">${pills}</div>
    <div class="news-feed">${list}</div>
  `;
}

export function renderInspector(snapshot, inspection, tab = 'regions', regionFilter = null) {
  if (!snapshot || !inspection) {
    return '<div style="padding:24px;text-align:center;color:var(--text-muted)">Cargando datos de los agentes...</div>';
  }

  const tabs = [
    ['regions', '5 Regiones'],
    ['households', `Familias (${inspection.totals.totalHouseholds})`],
    ['firms', `Empresas (${inspection.totals.aliveFirms})`],
    ['banks', 'Bancos, Exterior y Edades']
  ].map(([id, label]) =>
    `<button class="chip-btn ${tab === id ? 'active' : ''}" data-inspector-tab="${id}">${label}</button>`
  ).join('');

  const filterBadge = regionFilter !== null && snapshot.regions[regionFilter]
    ? `<button class="chip-btn active" data-clear-region>Filtrando: ${esc(snapshot.regions[regionFilter].short)} ×</button>`
    : '';

  let body = '';

  if (tab === 'regions') {
    body = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Región</th>
              <th class="num">Familias</th>
              <th class="num">Empresas</th>
              <th class="num">Paro</th>
              <th class="num">Salario medio</th>
              <th class="num">Alquiler (% salario)</th>
              <th class="num">Vivienda pública</th>
              <th class="num">Agua restante</th>
            </tr>
          </thead>
          <tbody>
            ${snapshot.regions.map(r => {
              const pubShare = r.housingStock > 0 ? (r.publicHousingStock / r.housingStock) * 100 : 0;
              const rentPct = (r.rentPrice / Math.max(40, r.avgWage)) * 100;
              const waterLeft = Math.max(0, 100 - r.waterStress);
              return `
                <tr data-select-region="${r.index}" style="cursor:pointer">
                  <td><span class="swatch" style="background:${r.color}"></span><strong>${esc(r.name)}</strong></td>
                  <td class="num">${r.population}</td>
                  <td class="num">${r.activeFirms}</td>
                  <td class="num ${r.unemployment > 12 ? 'neg' : ''}">${fmt(r.unemployment, 1)}%</td>
                  <td class="num">${fmt(r.avgWage, 0)}</td>
                  <td class="num ${rentPct > 38 ? 'neg' : ''}">${fmt(rentPct, 0)}%</td>
                  <td class="num">${fmt(pubShare, 0)}%</td>
                  <td class="num ${waterLeft < 35 ? 'neg' : 'pos'}">${fmt(waterLeft, 0)}%</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'households') {
    const hh = (inspection.households || []).filter(h => regionFilter === null || h.regionIndex === regionFilter);
    body = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Familia</th>
              <th>Región</th>
              <th class="num">Edad</th>
              <th>Situación</th>
              <th>Vivienda</th>
              <th class="num">Ingreso</th>
              <th class="num">Ahorros</th>
              <th class="num">Bienestar</th>
            </tr>
          </thead>
          <tbody>
            ${hh.slice(0, 32).map(h => `
              <tr>
                <td><strong>#${h.id}</strong></td>
                <td>${esc(h.region)}</td>
                <td class="num">${h.age} años</td>
                <td><span class="status-tag ${h.status}">${esc(STATUS_LABELS[h.status] || h.status)}</span></td>
                <td>${esc(HOUSING_LABELS[h.housingType] || h.housingType)}</td>
                <td class="num">${fmt(h.grossIncome, 0)}</td>
                <td class="num">${fmt(h.cash, 0)}</td>
                <td class="num ${h.satisfaction < 45 ? 'neg' : h.satisfaction > 70 ? 'pos' : ''}">${fmt(h.satisfaction, 0)}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'firms') {
    const firms = (inspection.firms || []).filter(f => regionFilter === null || f.regionIndex === regionFilter);
    body = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Empresa</th>
              <th>Sector</th>
              <th>Región</th>
              <th>Tipo</th>
              <th class="num">Empleados</th>
              <th class="num">Automatización</th>
              <th class="num">Resultado</th>
            </tr>
          </thead>
          <tbody>
            ${firms.slice(0, 30).map(f => `
              <tr>
                <td><strong>${esc(f.name)}</strong> ${f.striking ? '<span class="status-tag unemployed">Huelga</span>' : ''}</td>
                <td><span class="swatch" style="background:${f.sectorColor}"></span>${esc(f.sector)}</td>
                <td>${esc(f.region)}</td>
                <td>${esc(OWNERSHIP_LABELS[f.ownership] || f.ownership)}</td>
                <td class="num">${f.workers} / ${f.targetWorkers}</td>
                <td class="num">${fmt(f.automation, 0)}%</td>
                <td class="num ${f.lastProfit < 0 ? 'neg' : 'pos'}">${f.lastProfit >= 0 ? '+' : ''}${fmt(f.lastProfit, 0)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else {
    const ext = snapshot.external || {};
    body = `
      <div class="bank-grid">
        <div>
          <h3 style="margin:0 0 10px;font-size:14px;color:var(--text-secondary)">Salud de los Bancos</h3>
          ${(inspection.banks || []).map(b => `
            <div class="bank-box ${b.stressed ? 'stressed' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <strong>${esc(b.name)}</strong>
                <span class="status-tag ${b.stressed ? 'unemployed' : 'worker'}">${b.stressed ? 'En riesgo' : 'Sano'}</span>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:var(--text-secondary)">
                <span>Solvencia: <b style="color:var(--text)">${fmt(b.reserveRatio * 100, 1)}%</b></span>
                <span>Impagos: <b style="color:var(--text)">${fmt(b.npl * 100, 1)}%</b></span>
                <span>Créditos: <b style="color:var(--text)">${fmt(b.corporateLoans + b.mortgages, 0)}</b></span>
              </div>
            </div>
          `).join('')}
          <h3 style="margin:16px 0 10px;font-size:14px;color:var(--text-secondary)">Comercio con el Exterior</h3>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="bank-box" style="margin:0"><small style="color:var(--text-muted);display:block">Valor de la moneda</small><strong style="font-size:18px">${fmt(ext.fxRate, 2)}</strong></div>
            <div class="bank-box" style="margin:0"><small style="color:var(--text-muted);display:block">Saldo comercial</small><strong style="font-size:18px" class="${(ext.tradeBalance || 0) < 0 ? 'neg' : 'pos'}">${(ext.tradeBalance || 0) >= 0 ? '+' : ''}${fmt(ext.tradeBalance, 0)}</strong></div>
          </div>
        </div>
        <div>
          <h3 style="margin:0 0 10px;font-size:14px;color:var(--text-secondary)">Pirámide de Edades de la Población</h3>
          <div class="pyramid-box"><canvas data-pyramid="true" aria-label="Pirámide poblacional"></canvas></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
            <div class="bank-box" style="margin:0"><small style="color:var(--text-muted);display:block">Nacimientos / Fallecimientos</small><strong>${inspection.totals.births} / ${inspection.totals.deaths}</strong></div>
            <div class="bank-box" style="margin:0"><small style="color:var(--text-muted);display:block">Empresas creadas / Quebradas</small><strong>${inspection.totals.startups} / ${inspection.totals.bankruptcies}</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      <div class="chip-row" style="margin:0">${tabs}</div>
      ${filterBadge}
    </div>
    ${body}
  `;
}
