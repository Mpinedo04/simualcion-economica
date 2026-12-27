function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function fmt(value, digits = 1) {
  return Number.isFinite(Number(value))
    ? Number(value).toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—';
}

const OWNERSHIP_LABELS = {
  private: 'Privada',
  public: 'Pública',
  coop: 'Cooperativa',
  socialFund: 'Fondo social'
};

const HOUSING_LABELS = {
  owned: 'Propiedad',
  mortgage: 'Hipoteca',
  rent: 'Alquiler',
  public: 'Vivienda pública'
};

const STATUS_LABELS = {
  worker: 'Empleado',
  unemployed: 'Desempleado',
  retired: 'Jubilado',
  student: 'Estudiante'
};

export function renderChronicle(chronicle, filter = 'all') {
  const cats = ['all', 'Empresas', 'Banca', 'Vivienda', 'Social', 'Política', 'Recursos', 'Exterior', 'Gobernante'];
  const items = (chronicle || []).filter(item => filter === 'all' || item.category === filter);

  const pills = cats.map(c =>
    `<button class="chip-btn ${filter === c ? 'active' : ''}" data-news-filter="${c}">${c === 'all' ? 'Todos' : c}</button>`
  ).join('');

  const list = items.length
    ? items.slice(0, 22).map(ev => `
        <article class="news-item news-${esc(ev.severity || 'info')}">
          <div class="news-meta">
            <span class="news-date">Año ${ev.year} · T${ev.q}</span>
            <span class="news-cat">${esc(ev.category)}</span>
          </div>
          <strong>${esc(ev.title)}</strong>
          <p>${esc(ev.detail)}</p>
        </article>
      `).join('')
    : '<div class="empty-inline">Sin titulares en esta categoría todavía. Avanza la simulación para ver eventos emergentes.</div>';

  return `
    <div class="chip-row" style="margin-bottom:10px">${pills}</div>
    <div class="news-feed">${list}</div>
  `;
}

export function renderInspector(snapshot, inspection, tab = 'regions', regionFilter = null) {
  if (!snapshot || !inspection) {
    return '<div class="empty-inline">Cargando datos vivos de los agentes...</div>';
  }

  const tabs = [
    ['regions', '5 Regiones'],
    ['firms', `Empresas (${inspection.totals.aliveFirms})`],
    ['households', `Hogares (${inspection.totals.totalHouseholds})`],
    ['banks', 'Banca, Exterior y Demografía']
  ].map(([id, label]) =>
    `<button class="chip-btn ${tab === id ? 'active' : ''}" data-inspector-tab="${id}">${label}</button>`
  ).join('');

  const filterBadge = regionFilter !== null && snapshot.regions[regionFilter]
    ? `<span class="filter-pill">Región: ${esc(snapshot.regions[regionFilter].short)} <button data-clear-region>×</button></span>`
    : '';

  let body = '';

  if (tab === 'regions') {
    body = `
      <div class="data-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Región</th>
              <th class="numeric">Hogares</th>
              <th class="numeric">Empresas</th>
              <th class="numeric">Paro</th>
              <th class="numeric">Salario medio</th>
              <th class="numeric">Alquiler</th>
              <th class="numeric">Vivienda púb.</th>
              <th class="numeric">Estrés agua</th>
              <th class="numeric">Malestar</th>
            </tr>
          </thead>
          <tbody>
            ${snapshot.regions.map(r => {
              const pubShare = r.housingStock > 0 ? (r.publicHousingStock / r.housingStock) * 100 : 0;
              const selected = regionFilter === r.index ? 'row-selected' : '';
              return `
                <tr class="${selected}" data-select-region="${r.index}" style="cursor:pointer">
                  <td><span class="system-name-cell"><i class="system-swatch" style="background:${r.color}"></i>${esc(r.name)}</span></td>
                  <td class="numeric">${r.population}</td>
                  <td class="numeric">${r.activeFirms}</td>
                  <td class="numeric">${fmt(r.unemployment, 1)}%</td>
                  <td class="numeric">${fmt(r.avgWage, 0)}</td>
                  <td class="numeric">${fmt(r.rentPrice, 0)} (${fmt((r.rentPrice / Math.max(40, r.avgWage)) * 100, 0)}%)</td>
                  <td class="numeric">${fmt(pubShare, 0)}%</td>
                  <td class="numeric">${fmt(r.waterStress, 0)}%</td>
                  <td class="numeric">${fmt(r.unrest, 0)}%</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'firms') {
    const firms = (inspection.firms || []).filter(f => regionFilter === null || f.regionIndex === regionFilter);
    body = `
      <div class="data-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Empresa</th>
              <th>Sector</th>
              <th>Región</th>
              <th>Propiedad</th>
              <th class="numeric">Plantilla</th>
              <th class="numeric">Auto.</th>
              <th class="numeric">Precio</th>
              <th class="numeric">Beneficio</th>
              <th class="numeric">Deuda</th>
            </tr>
          </thead>
          <tbody>
            ${firms.slice(0, 32).map(f => `
              <tr>
                <td><strong>${esc(f.name)}</strong> ${f.striking ? '<span class="mini-badge danger">HUELGA</span>' : ''}</td>
                <td><span class="sector-dot" style="background:${f.sectorColor}"></span>${esc(f.sector)}</td>
                <td>${esc(f.region)}</td>
                <td>${esc(OWNERSHIP_LABELS[f.ownership] || f.ownership)}</td>
                <td class="numeric">${f.workers}/${f.targetWorkers}</td>
                <td class="numeric">${fmt(f.automation, 0)}%</td>
                <td class="numeric">${fmt(f.price, 1)}</td>
                <td class="numeric ${f.lastProfit < 0 ? 'neg' : 'pos'}">${fmt(f.lastProfit, 0)}</td>
                <td class="numeric">${fmt(f.loanDebt, 0)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (tab === 'households') {
    const hh = (inspection.households || []).filter(h => regionFilter === null || h.regionIndex === regionFilter);
    body = `
      <div class="data-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Hogar</th>
              <th>Región</th>
              <th class="numeric">Edad</th>
              <th>Situación</th>
              <th>Vivienda</th>
              <th class="numeric">Ingreso</th>
              <th class="numeric">Ahorro</th>
              <th class="numeric">Deuda</th>
              <th class="numeric">Bienestar</th>
            </tr>
          </thead>
          <tbody>
            ${hh.slice(0, 36).map(h => `
              <tr>
                <td>#${h.id} ${h.striking ? '<span class="mini-badge danger">H</span>' : ''}</td>
                <td>${esc(h.region)}</td>
                <td class="numeric">${h.age}</td>
                <td><span class="status-pill status-${h.status}">${esc(STATUS_LABELS[h.status] || h.status)}</span></td>
                <td>${esc(HOUSING_LABELS[h.housingType] || h.housingType)}</td>
                <td class="numeric">${fmt(h.grossIncome, 0)}</td>
                <td class="numeric">${fmt(h.cash, 0)}</td>
                <td class="numeric">${fmt(h.debt, 0)}</td>
                <td class="numeric">${fmt(h.satisfaction, 0)}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else {
    const ext = snapshot.external || {};
    body = `
      <div class="bank-demo-grid">
        <div>
          <h3 class="sub-heading">Sistema Bancario</h3>
          <div class="bank-list">
            ${(inspection.banks || []).map(b => `
              <div class="bank-card ${b.stressed ? 'stressed' : ''}">
                <div class="bank-head"><strong>${esc(b.name)}</strong><span class="mini-badge ${b.stressed ? 'danger' : 'ok'}">${b.stressed ? 'ESTRÉS' : 'SOLVENTE'}</span></div>
                <div class="bank-stats">
                  <span>Capital: <b>${fmt(b.equity, 0)}</b></span>
                  <span>Ratio solv.: <b>${fmt(b.reserveRatio * 100, 1)}%</b></span>
                  <span>Morosidad: <b>${fmt(b.npl * 100, 2)}%</b></span>
                  <span>Préstamos: <b>${fmt(b.corporateLoans + b.mortgages, 0)}</b></span>
                </div>
              </div>
            `).join('')}
          </div>
          <h3 class="sub-heading" style="margin-top:14px">Sector Exterior y Divisa</h3>
          <div class="mini-config">
            <div class="mini-cell"><small>Tipo de cambio</small><strong>${fmt(ext.fxRate, 2)}</strong></div>
            <div class="mini-cell"><small>Balanza comercial</small><strong class="${(ext.tradeBalance || 0) < 0 ? 'neg' : 'pos'}">${fmt(ext.tradeBalance, 0)}</strong></div>
            <div class="mini-cell"><small>Export. / Import.</small><strong>${fmt(ext.exports, 0)} / ${fmt(ext.imports, 0)}</strong></div>
            <div class="mini-cell"><small>Reservas FX</small><strong>${fmt(ext.fxReserves, 0)}</strong></div>
          </div>
        </div>
        <div>
          <h3 class="sub-heading">Pirámide Poblacional Viva</h3>
          <div class="pyramid-wrap"><canvas data-pyramid="true" aria-label="Pirámide poblacional"></canvas></div>
          <div class="mini-config" style="margin-top:10px">
            <div class="mini-cell"><small>Nacimientos acum.</small><strong>${inspection.totals.births}</strong></div>
            <div class="mini-cell"><small>Fallecimientos acum.</small><strong>${inspection.totals.deaths}</strong></div>
            <div class="mini-cell"><small>Startups creadas</small><strong>${inspection.totals.startups}</strong></div>
            <div class="mini-cell"><small>Quiebras totales</small><strong>${inspection.totals.bankruptcies}</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="inspector-bar">
      <div class="chip-row">${tabs}</div>
      ${filterBadge}
    </div>
    ${body}
  `;
}
