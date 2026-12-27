import { GOVERNOR_CATALOG } from '../core/politics.js';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function renderGovernorPanel(snapshot, systemMeta) {
  if (!snapshot || !systemMeta) return '';
  const active = Boolean(snapshot.governedByUser);
  const dir = snapshot.activeDirectives || {};
  const groups = ['Fiscalidad', 'Banca y Moneda', 'Vivienda y Social', 'Innovación y Verde', 'Exterior'];

  const statusPills = `
    <div class="gov-status-row">
      <span>Impuestos: <b>${dir.taxDelta >= 0 ? '+' : ''}${Math.round((dir.taxDelta || 0) * 100)} pp</b></span>
      <span>Sesgo tipos: <b>${dir.rateDelta >= 0 ? '+' : ''}${((dir.rateDelta || 0) * 100).toFixed(1)}%</b></span>
      <span>Aranceles: <b>${dir.tariffDelta >= 0 ? '+' : ''}${Math.round((dir.tariffDelta || 0) * 100)} pp</b></span>
      <span>Tope esenciales: <b>${dir.priceCapEssential ? 'ACTIVO' : 'NO'}</b></span>
      <span>Escudo social: <b>${dir.emergencyAidQuarters || 0} trim.</b></span>
    </div>
  `;

  const actionGroups = groups.map(group => {
    const actions = GOVERNOR_CATALOG.filter(a => a.group === group);
    return `
      <div class="gov-group">
        <h4>${group}</h4>
        <div class="gov-btn-grid">
          ${actions.map(a => `
            <button class="gov-action-btn" data-governor-action="${a.id}" data-system-id="${systemMeta.id}" title="${esc(a.desc)}" ${active ? '' : 'disabled'}>
              <strong>${esc(a.label)}</strong>
              <small>${esc(a.desc)}</small>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  const log = (snapshot.governorActions || []).length
    ? `<div class="gov-log"><h4>Decretos recientes</h4>${snapshot.governorActions.slice(0, 5).map(a => `<div><span>T${a.quarter}</span> ${esc(a.title)}</div>`).join('')}</div>`
    : '';

  return `
    <div class="card card-pad governor-panel ${active ? 'governor-active' : ''}">
      <div class="governor-head">
        <div>
          <span class="eyebrow">INTERVENCIÓN EN VIVO · ${esc(systemMeta.short)}</span>
          <h2>Modo Gobernante ${active ? '<span class="mini-badge warn">INTERVENIDO</span>' : '<span class="mini-badge">PILOTO AUTOMÁTICO</span>'}</h2>
          <p class="field-hint" style="margin:4px 0 0">Actívalo en cualquier momento para tomar decisiones reales sobre <strong>${esc(systemMeta.name)}</strong> mientras los otros 5 sistemas siguen evolucionando solos.</p>
        </div>
        <label class="gov-switch">
          <input type="checkbox" data-toggle-governor="${systemMeta.id}" ${active ? 'checked' : ''}>
          <span>${active ? 'Tomando decisiones' : 'Activar Modo Gobernante'}</span>
        </label>
      </div>
      ${statusPills}
      <div class="gov-groups-wrap">${actionGroups}</div>
      ${log}
    </div>
  `;
}
