import { GOVERNOR_CATALOG } from '../core/politics.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function renderGovernorPanel(snapshot, systemMeta) {
  if (!snapshot || !systemMeta) return '';
  const active = Boolean(snapshot.governedByUser);
  const dir = snapshot.activeDirectives || {};
  const groups = [
    ['Vivienda y Social', 'Protección a las familias'],
    ['Fiscalidad', 'Impuestos y recaudación'],
    ['Banca y Moneda', 'Crédito, tipos y bancos'],
    ['Innovación y Verde', 'Futuro, formación y energía'],
    ['Exterior', 'Comercio con otros países']
  ];

  const pills = `
    <div class="gov-summary-pills">
      <span class="gov-pill">Impuestos: <b>${dir.taxDelta >= 0 ? '+' : ''}${Math.round((dir.taxDelta || 0) * 100)} pp</b></span>
      <span class="gov-pill">Tipos de interés: <b>${dir.rateDelta >= 0 ? '+' : ''}${((dir.rateDelta || 0) * 100).toFixed(1)}%</b></span>
      <span class="gov-pill">Aranceles: <b>${dir.tariffDelta >= 0 ? '+' : ''}${Math.round((dir.tariffDelta || 0) * 100)} pp</b></span>
      <span class="gov-pill">Tope a básicos: <b>${dir.priceCapEssential ? 'Activado' : 'No'}</b></span>
      <span class="gov-pill">Escudo social: <b>${dir.emergencyAidQuarters || 0} trim.</b></span>
    </div>
  `;

  const cards = groups.map(([groupKey, friendlyTitle]) => {
    const actions = GOVERNOR_CATALOG.filter(a => a.group === groupKey);
    return `
      <div class="gov-card">
        <h3>${friendlyTitle}</h3>
        <div class="gov-actions-col">
          ${actions.map(a => `
            <button class="gov-btn" data-governor-action="${a.id}" data-system-id="${systemMeta.id}" ${active ? '' : 'disabled'}>
              <strong>${esc(a.label)}</strong>
              <small>${esc(a.desc)}</small>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  const log = (snapshot.governorActions || []).length
    ? `
      <div class="card card-body" style="margin-top:16px">
        <h3 style="margin:0 0 10px;font-size:14px;color:var(--text-secondary)">Historial de tus decisiones en ${esc(systemMeta.name)}</h3>
        <div style="display:flex;flex-direction:column;gap:7px;font-size:13px;color:var(--text-secondary)">
          ${snapshot.governorActions.slice(0, 6).map(a => `<div><span style="font-family:var(--mono);color:var(--accent);margin-right:8px">T${a.quarter}</span>${esc(a.title)}</div>`).join('')}
        </div>
      </div>
    `
    : '';

  return `
    <div class="gov-hero ${active ? '' : 'inactive'}">
      <div>
        <span class="eyebrow" style="color:${active ? 'var(--amber)' : 'var(--text-muted)'}">${active ? '★ Estás al mando' : 'Piloto automático activo'}</span>
        <h2>${active ? `Gobernando ${esc(systemMeta.name)}` : `¿Quieres tomar las riendas de ${esc(systemMeta.name)}?`}</h2>
        <p>${active
          ? 'Tus decisiones se aplican al instante mientras los otros 5 sistemas siguen solos. Observa si logras mejorar el bienestar o evitar crisis.'
          : 'Activa el Modo Gobernante para probar tus propias medidas económicas (vivienda, impuestos, tipos, ayudas o energía limpia) en cualquier momento.'
        }</p>
      </div>
      <label class="toggle-switch">
        <input type="checkbox" data-toggle-governor="${systemMeta.id}" ${active ? 'checked' : ''}>
        <span>${active ? 'Modo Gobernante activo' : 'Tomar el mando'}</span>
      </label>
    </div>
    ${pills}
    <div class="gov-grid">${cards}</div>
    ${log}
  `;
}
