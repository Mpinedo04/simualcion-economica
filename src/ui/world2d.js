import { TRADE_ROUTES, REGIONS } from '../systems/archetypes.js';
import { SECTORS } from '../systems/catalog.js';

const PALETTE = {
  obsidian: '#080c13',
  surface: '#0f1726',
  emerald: '#34d399',
  sky: '#38bdf8',
  amber: '#fbbf24',
  rose: '#fb7185',
  violet: '#a78bfa',
  text: '#f3f6fb',
  textSec: '#9aa7bd',
  textMuted: '#6b7a94'
};

const FONT_UI = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono", Consolas, monospace';

const INDUSTRIAL_SECTORS = new Set([0, 1, 2, 3, 5]);

const OWNERSHIP_LABELS = {
  private: 'Privada',
  public: 'Pública',
  coop: 'Cooperativa',
  socialFund: 'Fondo social'
};

const HOUSING_LABELS = {
  owned: 'Casa propia',
  mortgage: 'Con hipoteca',
  rent: 'De alquiler',
  public: 'Vivienda pública'
};

const STATUS_LABELS = {
  worker: 'Trabajando',
  unemployed: 'En paro',
  retired: 'Jubilado/a',
  student: 'Estudiando'
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function fmt(v, d = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function getTimeSec() {
  return (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
}

function getRegionIdx(entity) {
  if (!entity) return 0;
  if (typeof entity.regionIndex === 'number') return entity.regionIndex;
  if (typeof entity.region === 'number') return entity.region;
  return 0;
}

function getSmogLevel(visualScene) {
  const raw = Number(visualScene?.smogLevel);
  if (Number.isFinite(raw)) return clamp(raw > 1 ? raw / 100 : raw, 0, 1);
  return 0.12;
}

function getCleanShare(visualScene) {
  const raw = Number(visualScene?.cleanShare ?? visualScene?.row?.cleanShare);
  if (!Number.isFinite(raw)) return 0.28;
  return clamp(raw > 1.0001 ? raw / 100 : raw, 0, 1);
}

function getLegitimacyPct(visualScene) {
  const raw = Number(visualScene?.legitimacy ?? visualScene?.row?.legitimacy);
  if (!Number.isFinite(raw)) return 62;
  return clamp(raw <= 1 ? raw * 100 : raw, 0, 100);
}

function getSectorMeta(sectorIndex) {
  return SECTORS[sectorIndex] || SECTORS[0] || { short: 'Sector', name: 'Sector', color: PALETTE.sky };
}

function getFirmProfit(firm) {
  return Number(firm?.lastProfit ?? firm?.profit ?? 0);
}

function getFirmDebt(firm) {
  return Number(firm?.loanDebt ?? firm?.debt ?? 0);
}

function getFirmAutomation(firm) {
  const v = Number(firm?.automation ?? 0);
  return Number.isFinite(v) ? v : 0;
}

function getCitizenSatisfaction(citizen) {
  const v = Number(citizen?.satisfaction ?? 50);
  return Number.isFinite(v) ? clamp(v, 0, 100) : 50;
}

function getCitizenColor(citizen) {
  if (citizen.striking || citizen.status === 'unemployed') return PALETTE.rose;
  if (citizen.status === 'student') return PALETTE.sky;
  if (citizen.status === 'retired') return PALETTE.violet;
  return getCitizenSatisfaction(citizen) >= 55 ? PALETTE.emerald : PALETTE.amber;
}

function formatQuarterLabel(q) {
  const n = Math.max(0, Math.round(Number(q) || 0));
  if (n === 0) return 'Inicio';
  const year = Math.floor((n - 1) / 4) + 1;
  const qInYear = ((n - 1) % 4) + 1;
  return `A${year}·T${qInYear}`;
}

function formatFirmAge(createdQuarter, currentQuarter) {
  const diff = Math.max(0, Math.round((Number(currentQuarter) || 0) - (Number(createdQuarter) || 0)));
  const years = Math.floor(diff / 4);
  const quarters = diff % 4;
  if (years === 0) return `${quarters || 1} trim.`;
  if (quarters === 0) return `${years} ${years === 1 ? 'año' : 'años'}`;
  return `${years}a ${quarters}t`;
}

function setupCanvas(canvas) {
  if (!canvas) return null;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 40 || bounds.height < 40) return null;
  const ratio = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const targetW = Math.round(bounds.width * ratio);
  const targetH = Math.round(bounds.height * ratio);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, w: bounds.width, h: bounds.height };
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let cut = str.length;
  while (cut > 1 && ctx.measureText(str.slice(0, cut) + '…').width > maxWidth) {
    cut -= 1;
  }
  return str.slice(0, cut) + '…';
}

function compactFirmShortName(name) {
  const clean = String(name || 'Empresa')
    .replace(/\s+(Coop\.|Pública|Social)/g, '')
    .trim();
  return clean;
}

// =========================================================================
// 1. COUNTRY 2D VIEW
// =========================================================================
export function drawCountry2D(canvas, visualScene, selectedRegionIdx = null, accentColor = PALETTE.emerald) {
  if (!canvas || !visualScene || !Array.isArray(visualScene.regions) || !visualScene.regions.length) return;
  const view = setupCanvas(canvas);
  if (!view) return;
  const { ctx, w, h } = view;

  const t = getTimeSec();
  const animPhase = (t * 0.22) % 1;
  const regions = visualScene.regions;
  const ext = visualScene.external || { exports: 0, imports: 0, fxRate: 1, tradeBalance: 0 };
  const smogLevel = getSmogLevel(visualScene);
  const cleanShare = getCleanShare(visualScene);

  // 1. Deep obsidian ocean backdrop
  const bg = ctx.createRadialGradient(w * 0.44, h * 0.48, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  bg.addColorStop(0, '#101d31');
  bg.addColorStop(0.65, '#0a101b');
  bg.addColorStop(1, PALETTE.obsidian);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle nautical coordinate dot matrix
  ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
  for (let gx = 24; gx < w; gx += 34) {
    for (let gy = 24; gy < h; gy += 34) {
      ctx.fillRect(gx, gy, 1.2, 1.2);
    }
  }

  const padX = Math.max(54, w * 0.08);
  const padY = Math.max(46, h * 0.11);
  const rx = r => padX + (r.x ?? 0.5) * (w - padX * 2 - 84);
  const ry = r => padY + (r.y ?? 0.5) * (h - padY * 2 - 20);

  // 2. Stylized multi-layered territory landmass
  const drawLandPath = (scaleX = 1, scaleY = 1, offX = 0, offY = 0) => {
    const cx = w * 0.45 + offX;
    const cy = h * 0.49 + offY;
    const pt = (nx, ny) => [cx + (nx * w - cx) * scaleX, cy + (ny * h - cy) * scaleY];
    const [m0, m1] = pt(0.08, 0.30);
    const [c1a, c1b] = pt(0.22, 0.06);
    const [c1c, c1d] = pt(0.66, 0.05);
    const [p1x, p1y] = pt(0.79, 0.22);
    const [c2a, c2b] = pt(0.86, 0.44);
    const [c2c, c2d] = pt(0.83, 0.73);
    const [p2x, p2y] = pt(0.72, 0.86);
    const [c3a, c3b] = pt(0.49, 0.95);
    const [c3c, c3d] = pt(0.16, 0.89);
    const [p3x, p3y] = pt(0.09, 0.69);
    ctx.beginPath();
    ctx.moveTo(m0, m1);
    ctx.bezierCurveTo(c1a, c1b, c1c, c1d, p1x, p1y);
    ctx.bezierCurveTo(c2a, c2b, c2c, c2d, p2x, p2y);
    ctx.bezierCurveTo(c3a, c3b, c3c, c3d, p3x, p3y);
    ctx.closePath();
  };

  // Outer coastal shelf halo
  ctx.save();
  drawLandPath(1.06, 1.06, 0, 0);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Primary landmass
  drawLandPath(1.0, 1.0, 0, 0);
  const landGrad = ctx.createLinearGradient(w * 0.08, h * 0.08, w * 0.80, h * 0.90);
  landGrad.addColorStop(0, 'rgba(28, 44, 68, 0.62)');
  landGrad.addColorStop(0.55, 'rgba(18, 29, 47, 0.72)');
  landGrad.addColorStop(1, 'rgba(13, 21, 35, 0.78)');
  ctx.fillStyle = landGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner elevation plateau contour
  drawLandPath(0.76, 0.72, -w * 0.01, -h * 0.01);
  ctx.fillStyle = 'rgba(52, 211, 153, 0.03)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // 3. Curved glowing trade & migration corridors
  let maxTrade = 1;
  for (const r of regions) {
    for (const v of r.tradeOut || []) {
      if (v > maxTrade) maxTrade = v;
    }
  }

  for (const [a, b] of TRADE_ROUTES) {
    const ra = regions[a];
    const rb = regions[b];
    if (!ra || !rb) continue;
    const x1 = rx(ra);
    const y1 = ry(ra);
    const x2 = rx(rb);
    const y2 = ry(rb);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 - 18;

    const tradeAB = (ra.tradeOut && ra.tradeOut[b]) || 0;
    const tradeBA = (rb.tradeOut && rb.tradeOut[a]) || 0;
    const totalTrade = tradeAB + tradeBA;
    const strength = clamp(totalTrade / maxTrade, 0, 1);

    // Base corridor
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.strokeStyle = `rgba(148, 163, 184, ${0.11 + strength * 0.28})`;
    ctx.lineWidth = 1.2 + strength * 2.4;
    ctx.stroke();

    // Soft accent glow overlay for active corridors
    if (strength > 0.2) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.strokeStyle = accentColor + '28';
      ctx.lineWidth = 3 + strength * 3;
      ctx.stroke();
    }

    // Animated trade particles
    if (totalTrade > 5) {
      const fwd = tradeAB >= tradeBA;
      const sx = fwd ? x1 : x2;
      const sy = fwd ? y1 : y2;
      const ex = fwd ? x2 : x1;
      const ey = fwd ? y2 : y1;
      const dots = Math.max(1, Math.min(3, Math.ceil(strength * 2.8)));
      for (let d = 0; d < dots; d += 1) {
        const p = (animPhase + d / dots) % 1;
        const u = 1 - p;
        const px = u * u * sx + 2 * u * p * mx + p * p * ex;
        const py = u * u * sy + 2 * u * p * my + p * p * ey;
        ctx.beginPath();
        ctx.fillStyle = accentColor;
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = 9;
        ctx.arc(px, py, 2.3 + strength * 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // Animated migration particles
    const migAB = (ra.migrationOut && ra.migrationOut[b]) || 0;
    const migBA = (rb.migrationOut && rb.migrationOut[a]) || 0;
    if (migAB + migBA > 0) {
      const fwd = migAB >= migBA;
      const sx = fwd ? x1 : x2;
      const sy = fwd ? y1 : y2;
      const ex = fwd ? x2 : x1;
      const ey = fwd ? y2 : y1;
      const p = (animPhase * 1.45 + 0.37) % 1;
      const u = 1 - p;
      const px = u * u * sx + 2 * u * p * mx + p * p * ex;
      const py = u * u * sy + 2 * u * p * my + p * p * ey;
      ctx.beginPath();
      ctx.fillStyle = PALETTE.sky;
      ctx.shadowColor = PALETTE.sky;
      ctx.shadowBlur = 7;
      ctx.arc(px, py, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  // 4. Offshore Rest-of-World Port ("Puerto Exterior")
  const portRegion = regions[3] || regions[regions.length - 1];
  const worldX = w - 52;
  const worldY = h * 0.62;
  if (portRegion) {
    const px = rx(portRegion);
    const py = ry(portRegion);
    const cpx = (px + worldX) * 0.5;
    const cpy = (py + worldY) * 0.5 - 14;
    const surplus = (ext.tradeBalance || 0) >= 0;

    ctx.beginPath();
    ctx.setLineDash([5, 5]);
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(cpx, cpy, worldX, worldY);
    ctx.strokeStyle = surplus ? 'rgba(52, 211, 153, 0.58)' : 'rgba(251, 191, 36, 0.58)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving maritime vessel dot
    const exporting = (ext.exports || 0) >= (ext.imports || 0);
    const sx = exporting ? px : worldX;
    const sy = exporting ? py : worldY;
    const ex = exporting ? worldX : px;
    const ey = exporting ? worldY : py;
    const p = animPhase;
    const u = 1 - p;
    const bx = u * u * sx + 2 * u * p * cpx + p * p * ex;
    const by = u * u * sy + 2 * u * p * cpy + p * p * ey;
    ctx.beginPath();
    ctx.fillStyle = exporting ? PALETTE.emerald : PALETTE.amber;
    ctx.shadowColor = exporting ? PALETTE.emerald : PALETTE.amber;
    ctx.shadowBlur = 8;
    ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Offshore terminal ring
    ctx.beginPath();
    ctx.arc(worldX, worldY, 27, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(13, 21, 36, 0.92)';
    ctx.fill();
    ctx.strokeStyle = surplus ? 'rgba(52, 211, 153, 0.55)' : 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 9px ${FONT_UI}`;
    ctx.fillText('EXTERIOR', worldX, worldY - 5);
    ctx.fillStyle = PALETTE.sky;
    ctx.font = `600 9.5px ${FONT_MONO}`;
    ctx.fillText('FX ' + Number(ext.fxRate || 1).toFixed(2), worldX, worldY + 7);
    ctx.fillStyle = surplus ? PALETTE.emerald : PALETTE.amber;
    ctx.font = `600 8.5px ${FONT_MONO}`;
    ctx.fillText(surplus ? '▲ Superávit' : '▼ Déficit', worldX, worldY + 18);
  }

  // 5. City Nodes with perimeter active firm ticks, pulsing stress rings & stat pills
  const totalPop = Math.max(1, regions.reduce((s, r) => s + (r.population || 0), 0));
  const hitTargets = [];

  for (const r of regions) {
    const cx = rx(r);
    const cy = ry(r);
    const popShare = (r.population || 0) / totalPop;
    const radius = 21 + popShare * 40;
    const isSelected = selectedRegionIdx === r.index;
    hitTargets.push({ type: 'region', index: r.index, cx, cy, r: radius + 16 });

    const rentBurden = ((r.rentPrice || 0) / Math.max(40, r.avgWage || 100)) * 100;
    const unrest = Number(r.unrest || 0);
    const waterStress = Number(r.waterStress || 0);
    const hasStress = unrest > 35 || waterStress > 70 || rentBurden > 42 || (r.bankruptcies || 0) > 0;

    // Pulsing red stress ring
    if (hasStress) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.4 + r.index);
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 9 + pulse * 7, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.22 + pulse * 0.40})`;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius + 14 + pulse * 9, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.08 + pulse * 0.16})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Perimeter indicators for active firms
    const activeFirms = Math.max(0, Math.round(r.activeFirms || 0));
    const pips = Math.min(24, activeFirms);
    if (pips > 0) {
      const ringR = radius + 5;
      for (let i = 0; i < pips; i += 1) {
        const ang = -Math.PI / 2 + (i / pips) * Math.PI * 2;
        const px = cx + Math.cos(ang) * ringR;
        const py = cy + Math.sin(ang) * ringR;
        ctx.beginPath();
        ctx.fillStyle = isSelected ? '#ffffff' : (r.color || accentColor);
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Selection glow ring
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Glass city node body
    const baseColor = r.color || PALETTE.sky;
    const grad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, 2, cx, cy, radius);
    grad.addColorStop(0, baseColor + 'e6');
    grad.addColorStop(0.75, baseColor + '52');
    grad.addColorStop(1, 'rgba(8, 12, 19, 0.85)');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#ffffff' : baseColor;
    ctx.lineWidth = isSelected ? 2.4 : 1.7;
    ctx.stroke();

    // Subtle mini-skyline silhouette inside upper half of node
    ctx.fillStyle = 'rgba(243, 246, 251, 0.25)';
    const skyY = cy - 5;
    ctx.fillRect(cx - 11, skyY - 6, 4, 6);
    ctx.fillRect(cx - 6, skyY - 10, 5, 10);
    ctx.fillRect(cx, skyY - 12, 5, 12);
    ctx.fillRect(cx + 6, skyY - 7, 4, 7);

    // City short label
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 11.5px ${FONT_UI}`;
    ctx.fillText(r.short || r.name, cx, cy + 9);

    // Clean rounded stat pill below node
    const pillW = 136;
    const pillH = 32;
    const px = clamp(cx - pillW / 2, 8, w - pillW - 8);
    const py = clamp(cy + radius + 10, 44, h - pillH - 8);

    ctx.fillStyle = 'rgba(8, 12, 19, 0.90)';
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 9);
    ctx.fill();
    ctx.strokeStyle = isSelected
      ? 'rgba(255, 255, 255, 0.55)'
      : hasStress
        ? 'rgba(251, 113, 133, 0.42)'
        : 'rgba(255, 255, 255, 0.13)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillText(`${r.population || 0} hab · ${activeFirms} emp`, px + pillW / 2, py + 13);

    const unemp = Number(r.unemployment || 0);
    ctx.fillStyle = rentBurden > 42 || unemp > 14 ? PALETTE.rose : rentBurden > 34 ? PALETTE.amber : PALETTE.textSec;
    ctx.fillText(`Paro ${unemp.toFixed(0)}% · Alq ${rentBurden.toFixed(0)}%`, px + pillW / 2, py + 25);
  }

  // 6. Atmospheric smog tint proportional to visualScene.smogLevel
  if (smogLevel > 0.04) {
    const smogGrad = ctx.createRadialGradient(w * 0.45, h * 0.45, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    smogGrad.addColorStop(0, `rgba(146, 108, 62, ${(smogLevel * 0.24).toFixed(3)})`);
    smogGrad.addColorStop(1, `rgba(74, 58, 42, ${(smogLevel * 0.18).toFixed(3)})`);
    ctx.fillStyle = smogGrad;
    ctx.fillRect(0, 0, w, h);

    if (smogLevel > 0.25) {
      ctx.save();
      for (let i = 0; i < 4; i += 1) {
        const driftX = ((t * (10 + i * 3) + i * 210) % (w + 220)) - 110;
        const driftY = h * (0.20 + i * 0.18);
        const wisp = ctx.createRadialGradient(driftX, driftY, 10, driftX, driftY, 110);
        wisp.addColorStop(0, `rgba(168, 132, 86, ${(smogLevel * 0.12).toFixed(3)})`);
        wisp.addColorStop(1, 'rgba(168, 132, 86, 0)');
        ctx.fillStyle = wisp;
        ctx.fillRect(driftX - 110, driftY - 110, 220, 220);
      }
      ctx.restore();
    }
  }

  // 7. Top HUD: Legend (left) & Atmosphere pill (right)
  ctx.textAlign = 'left';
  const legW = Math.min(390, w - 180);
  ctx.fillStyle = 'rgba(8, 12, 19, 0.84)';
  ctx.beginPath();
  ctx.roundRect(12, 10, legW, 26, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let lx = 22;
  const drawLegDot = (color, label) => {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(lx, 23, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 10.5px ${FONT_UI}`;
    ctx.fillText(label, lx + 7, 26.5);
    lx += ctx.measureText(label).width + 20;
  };
  drawLegDot(accentColor, 'Comercio');
  drawLegDot(PALETTE.sky, 'Migración');
  drawLegDot(PALETTE.rose, 'Estrés');
  if (lx + 90 < legW) {
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = `500 10.5px ${FONT_UI}`;
    ctx.fillText('· Clic en ciudad', lx - 4, 26.5);
  }

  // Air / Clean Energy status pill top-right
  const airLabel = smogLevel > 0.55 ? 'Smog alto' : smogLevel > 0.30 ? 'Bruma' : 'Aire limpio';
  const airColor = smogLevel > 0.55 ? PALETTE.rose : smogLevel > 0.30 ? PALETTE.amber : PALETTE.emerald;
  const airText = `${airLabel} · ${Math.round(cleanShare * 100)}% limpia`;
  ctx.font = `600 10.5px ${FONT_MONO}`;
  const airW = ctx.measureText(airText).width + 26;
  const airX = w - airW - 12;
  ctx.fillStyle = 'rgba(8, 12, 19, 0.84)';
  ctx.beginPath();
  ctx.roundRect(airX, 10, airW, 26, 8);
  ctx.fill();
  ctx.strokeStyle = airColor + '55';
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = airColor;
  ctx.arc(airX + 11, 23, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dbe4f3';
  ctx.fillText(airText, airX + 19, 26.5);

  canvas._hitTargets = hitTargets;
}

// =========================================================================
// 2. MICRO 2D LIVING CITY VIEW
// =========================================================================
export function drawCity2D(canvas, visualScene, regionIndex = 0, selectedEntity = null, accentColor = PALETTE.emerald) {
  if (!canvas || !visualScene || !Array.isArray(visualScene.regions)) return;
  const view = setupCanvas(canvas);
  if (!view) return;
  const { ctx, w, h } = view;

  const region = visualScene.regions[regionIndex] || visualScene.regions[0];
  if (!region) return;

  const t = getTimeSec();
  const smogLevel = getSmogLevel(visualScene);
  const cleanShare = getCleanShare(visualScene);
  const waterStress = clamp(Number(region.waterStress || 0), 0, 100);
  const unrest = clamp(Number(region.unrest || 0), 0, 100);
  const rentBurden = ((region.rentPrice || 0) / Math.max(40, region.avgWage || 100)) * 100;
  const ecoHealth = clamp(cleanShare * 0.55 + (1 - waterStress / 100) * 0.45, 0.08, 1);
  const legitimacyPct = getLegitimacyPct(visualScene);

  // 1. Urban obsidian backdrop & subtle blueprint grid
  ctx.fillStyle = PALETTE.obsidian;
  ctx.fillRect(0, 0, w, h);

  const bgGrad = ctx.createRadialGradient(w * 0.48, h * 0.50, 20, w * 0.48, h * 0.50, Math.max(w, h) * 0.68);
  bgGrad.addColorStop(0, '#101929');
  bgGrad.addColorStop(1, PALETTE.obsidian);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 20; gx < w; gx += 28) {
    ctx.moveTo(gx, 38);
    ctx.lineTo(gx, h - 32);
  }
  for (let gy = 44; gy < h - 32; gy += 28) {
    ctx.moveTo(10, gy);
    ctx.lineTo(w - 10, gy);
  }
  ctx.stroke();

  // Layout bounds
  const padX = 14;
  const topY = 42;
  const botY = h - 34;
  const areaW = w - padX * 2;
  const areaH = Math.max(120, botY - topY);

  const cx = padX + areaW * 0.47;
  const cy = topY + areaH * 0.50;
  const civicR = clamp(Math.min(areaW, areaH) * 0.13, 38, 56);

  // District rectangles (guaranteed non-overlapping with civic roundabout & roads)
  const leftEdge = padX;
  const leftEnd = cx - civicR - 18;
  const rightStart = cx + civicR + 18;
  const rightEnd = padX + areaW;

  const resBox = {
    x: leftEdge,
    y: topY,
    w: Math.max(100, leftEnd - leftEdge),
    h: Math.max(80, cy - topY - 14)
  };
  const indBox = {
    x: leftEdge,
    y: cy + 14,
    w: Math.max(100, leftEnd - leftEdge),
    h: Math.max(80, botY - (cy + 14))
  };
  const techBox = {
    x: rightStart,
    y: topY,
    w: Math.max(120, rightEnd - rightStart),
    h: Math.max(140, botY - topY)
  };

  // 2. Urban Road Grid (avenues + central roundabout ring)
  ctx.save();
  ctx.strokeStyle = '#152033';
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Horizontal main avenue
  ctx.moveTo(padX, cy);
  ctx.lineTo(w - padX, cy);
  // Vertical main avenue
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx, botY);
  ctx.stroke();

  // Road shoulders
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(padX + 4, cy);
  ctx.lineTo(cx - civicR - 8, cy);
  ctx.moveTo(cx + civicR + 8, cy);
  ctx.lineTo(w - padX - 4, cy);
  ctx.moveTo(cx, topY + 4);
  ctx.lineTo(cx, cy - civicR - 8);
  ctx.moveTo(cx, cy + civicR + 8);
  ctx.lineTo(cx, botY - 4);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Green Parks (size & vibrancy scale with cleanShare and 1 - waterStress/100)
  const parkFill = ecoHealth > 0.55
    ? `rgba(16, 185, 129, ${(0.12 + ecoHealth * 0.18).toFixed(3)})`
    : ecoHealth > 0.30
      ? `rgba(132, 168, 88, ${(0.10 + ecoHealth * 0.15).toFixed(3)})`
      : 'rgba(148, 118, 66, 0.13)';
  const parkStroke = ecoHealth > 0.55
    ? 'rgba(52, 211, 153, 0.36)'
    : ecoHealth > 0.30
      ? 'rgba(163, 198, 108, 0.30)'
      : 'rgba(217, 169, 98, 0.25)';
  const canopyColor = ecoHealth > 0.55 ? PALETTE.emerald : ecoHealth > 0.30 ? '#84cc16' : '#a18652';

  const parkPockets = [
    { x: cx - civicR * 0.92, y: topY + 26, rx: 14 + ecoHealth * 14, ry: 10 + ecoHealth * 9 },
    { x: cx + civicR * 0.92, y: topY + 26, rx: 14 + ecoHealth * 14, ry: 10 + ecoHealth * 9 },
    { x: cx - civicR * 0.92, y: botY - 26, rx: 14 + ecoHealth * 14, ry: 10 + ecoHealth * 9 },
    { x: cx + civicR * 0.92, y: botY - 26, rx: 14 + ecoHealth * 14, ry: 10 + ecoHealth * 9 }
  ];

  for (const pk of parkPockets) {
    // Keep parks safely inside the central corridor
    const clampedRx = Math.min(pk.rx, Math.max(10, civicR * 0.52));
    const clampedRy = Math.min(pk.ry, 18);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(pk.x, pk.y, clampedRx, clampedRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = parkFill;
    ctx.fill();
    ctx.strokeStyle = parkStroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mini tree canopies
    const treeCount = Math.max(2, Math.round(2 + ecoHealth * 4));
    for (let k = 0; k < treeCount; k += 1) {
      const ang = (k / treeCount) * Math.PI * 2 + 0.4;
      const tx = pk.x + Math.cos(ang) * clampedRx * 0.52;
      const ty = pk.y + Math.sin(ang) * clampedRy * 0.48;
      ctx.beginPath();
      ctx.fillStyle = canopyColor + '99';
      ctx.arc(tx, ty, 2.2 + ecoHealth * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. District Plates & Architectural Zones
  const drawDistrictPlate = (box, title, borderTint, badgeText = null, badgeColor = null) => {
    ctx.save();
    ctx.fillStyle = 'rgba(13, 21, 35, 0.72)';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 12);
    ctx.fill();
    ctx.strokeStyle = borderTint;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Header strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.beginPath();
    ctx.roundRect(box.x + 1, box.y + 1, box.w - 2, 22, [11, 11, 0, 0]);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.textSec;
    ctx.font = `700 9.5px ${FONT_UI}`;
    ctx.fillText(title, box.x + 10, box.y + 15);

    if (badgeText) {
      ctx.font = `600 9.5px ${FONT_MONO}`;
      const bw = ctx.measureText(badgeText).width + 12;
      const bx = box.x + box.w - bw - 7;
      const by = box.y + 4;
      ctx.fillStyle = (badgeColor || PALETTE.sky) + '22';
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 15, 6);
      ctx.fill();
      ctx.strokeStyle = (badgeColor || PALETTE.sky) + '66';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = badgeColor || PALETTE.sky;
      ctx.textAlign = 'center';
      ctx.fillText(badgeText, bx + bw / 2, by + 10.5);
    }
    ctx.restore();
  };

  const rentColor = rentBurden > 42 ? PALETTE.rose : rentBurden > 32 ? PALETTE.amber : PALETTE.emerald;
  drawDistrictPlate(
    resBox,
    'ZONA RESIDENCIAL',
    'rgba(56, 189, 248, 0.22)',
    `Alq ${rentBurden.toFixed(0)}%`,
    rentColor
  );
  drawDistrictPlate(
    indBox,
    'POLÍGONO INDUSTRIAL Y ENERGÍA',
    'rgba(251, 191, 36, 0.22)'
  );
  drawDistrictPlate(
    techBox,
    'DISTRITO TECH Y SERVICIOS',
    'rgba(167, 139, 250, 0.24)'
  );

  // 4a. Residential Housing Clusters (Public vs Private stock)
  const housingStock = Math.max(1, Number(region.housingStock || 100));
  const publicShare = clamp(Number(region.publicHousingStock || 0) / housingStock, 0, 1);
  const resPadX = 10;
  const resPadTop = 28;
  const resInnerW = resBox.w - resPadX * 2;
  const resInnerH = resBox.h - resPadTop - 10;
  const hCols = resInnerW > 220 ? 5 : 4;
  const hRows = resInnerH > 110 ? 3 : 2;
  const totalBlocks = hCols * hRows;
  const publicBlocks = Math.round(totalBlocks * publicShare);
  const blockGap = 7;
  const blockW = (resInnerW - blockGap * (hCols - 1)) / hCols;
  const blockH = (resInnerH - blockGap * (hRows - 1)) / hRows;

  for (let i = 0; i < totalBlocks; i += 1) {
    const col = i % hCols;
    const row = Math.floor(i / hCols);
    const bx = resBox.x + resPadX + col * (blockW + blockGap);
    const by = resBox.y + resPadTop + row * (blockH + blockGap);
    const isPublic = i < publicBlocks;

    ctx.save();
    ctx.fillStyle = isPublic ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.11)';
    ctx.beginPath();
    ctx.roundRect(bx, by, blockW, blockH, 5);
    ctx.fill();
    ctx.strokeStyle = isPublic ? 'rgba(56, 189, 248, 0.45)' : 'rgba(203, 213, 225, 0.20)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Subtle roof bar & lit windows
    ctx.fillStyle = isPublic ? 'rgba(52, 211, 153, 0.45)' : 'rgba(251, 191, 36, 0.28)';
    ctx.fillRect(bx + 3, by + 3, Math.max(6, blockW - 6), 3);

    const winCols = Math.max(2, Math.floor((blockW - 8) / 8));
    const winRows = Math.max(1, Math.floor((blockH - 12) / 8));
    for (let wr = 0; wr < winRows; wr += 1) {
      for (let wc = 0; wc < winCols; wc += 1) {
        const lit = ((i * 7 + wr * 5 + wc * 3) % 3) !== 0;
        ctx.fillStyle = lit
          ? (isPublic ? 'rgba(125, 211, 252, 0.42)' : 'rgba(253, 224, 71, 0.34)')
          : 'rgba(15, 23, 42, 0.55)';
        ctx.fillRect(bx + 5 + wc * 8, by + 9 + wr * 8, 4, 4);
      }
    }
    ctx.restore();
  }

  // Public housing micro-caption at bottom-left of residential box
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = `500 8.5px ${FONT_MONO}`;
  ctx.fillText(`Vivienda pública ${Math.round(publicShare * 100)}%`, resBox.x + 10, resBox.y + resBox.h - 4);

  // 4b. Central Civic & Financial Roundabout
  ctx.save();
  // Outer asphalt roundabout ring
  ctx.beginPath();
  ctx.arc(cx, cy, civicR + 10, 0, Math.PI * 2);
  ctx.fillStyle = '#152033';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Inner civic plaza
  const plazaGrad = ctx.createRadialGradient(cx, cy - 6, 4, cx, cy, civicR);
  plazaGrad.addColorStop(0, '#17253d');
  plazaGrad.addColorStop(1, '#0c1422');
  ctx.beginPath();
  ctx.arc(cx, cy, civicR, 0, Math.PI * 2);
  ctx.fillStyle = plazaGrad;
  ctx.fill();

  // Civic legitimacy ring track
  const legR = civicR - 4;
  ctx.beginPath();
  ctx.arc(cx, cy, legR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Legitimacy progress arc
  const legColor = legitimacyPct >= 60 ? PALETTE.emerald : legitimacyPct >= 38 ? PALETTE.amber : PALETTE.rose;
  ctx.beginPath();
  ctx.arc(cx, cy, legR, -Math.PI / 2, -Math.PI / 2 + (legitimacyPct / 100) * Math.PI * 2);
  ctx.strokeStyle = legColor;
  ctx.shadowColor = legColor;
  ctx.shadowBlur = 8;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Unrest pulse around civic center if high
  if (unrest > 35) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    ctx.beginPath();
    ctx.arc(cx, cy, civicR + 13 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(251, 113, 133, ${(0.25 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Central civic dome icon + legitimacy value
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 9px ${FONT_UI}`;
  ctx.fillText('CÍVICO', cx, cy - 11);
  ctx.fillStyle = legColor;
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillText(`${Math.round(legitimacyPct)}%`, cx, cy + 4);

  // Bank Health Indicator inside lower half of civic circle
  const banks = Array.isArray(visualScene.banks) ? visualScene.banks : [];
  const stressedCount = banks.length
    ? banks.filter(b => b.stressed).length
    : Number(visualScene.banksStressed ?? visualScene.row?.banksStressed ?? 0);
  const bankColor = stressedCount >= 2 ? PALETTE.rose : stressedCount === 1 ? PALETTE.amber : PALETTE.emerald;
  ctx.fillStyle = bankColor;
  ctx.font = `600 8px ${FONT_MONO}`;
  ctx.fillText(stressedCount > 0 ? `Banca ⚠${stressedCount}` : 'Banca OK', cx, cy + 16);

  // 3 mini bank health bars
  const barCount = Math.max(3, banks.length);
  const barTotalW = barCount * 8 - 2;
  for (let bi = 0; bi < barCount; bi += 1) {
    const b = banks[bi];
    const bStressed = b ? Boolean(b.stressed) : bi < stressedCount;
    ctx.fillStyle = bStressed ? PALETTE.rose : PALETTE.emerald;
    ctx.fillRect(cx - barTotalW / 2 + bi * 8, cy + 20, 6, 3.5);
  }

  // Label beneath roundabout
  ctx.fillStyle = PALETTE.textSec;
  ctx.font = `700 8.5px ${FONT_UI}`;
  ctx.fillText('CENTRO FINANCIERO', cx, cy + civicR + 21);
  ctx.restore();

  // 5. Real Firm Buildings — deterministic non-overlapping district grid layout
  const allFirms = Array.isArray(visualScene.firms) ? visualScene.firms : [];
  const regionFirms = allFirms.filter(f => getRegionIdx(f) === regionIndex);

  const indFirms = regionFirms
    .filter(f => INDUSTRIAL_SECTORS.has(Number(f.sectorIndex)))
    .sort((a, b) => (a.sectorIndex - b.sectorIndex) || (a.id - b.id));
  const techFirms = regionFirms
    .filter(f => !INDUSTRIAL_SECTORS.has(Number(f.sectorIndex)))
    .sort((a, b) => (a.sectorIndex - b.sectorIndex) || (a.id - b.id));

  const firmPosMap = new Map();
  const firmHitTargets = [];

  const layoutDistrictFirms = (firmsList, box) => {
    const n = firmsList.length;
    if (n === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = `500 10.5px ${FONT_UI}`;
      ctx.fillText('Sin empresas activas en este distrito', box.x + box.w / 2, box.y + box.h / 2 + 6);
      return;
    }

    const padInnerX = 9;
    const padInnerTop = 27;
    const padInnerBot = 8;
    const usableW = Math.max(40, box.w - padInnerX * 2);
    const usableH = Math.max(40, box.h - padInnerTop - padInnerBot);

    // Choose grid columns to fit all buildings without overlap
    const aspect = usableW / Math.max(1, usableH);
    let cols = Math.max(1, Math.round(Math.sqrt(n * aspect * 0.72)));
    let rows = Math.ceil(n / cols);
    while (cols > 1 && usableW / cols < 54 && rows * 34 < usableH) {
      cols -= 1;
      rows = Math.ceil(n / cols);
    }
    while (rows > 1 && usableH / rows < 30 && (cols + 1) * 52 <= usableW) {
      cols += 1;
      rows = Math.ceil(n / cols);
    }

    const cellW = usableW / cols;
    const cellH = usableH / rows;
    const gap = Math.min(7, Math.max(3, Math.min(cellW, cellH) * 0.10));
    const bw = clamp(cellW - gap, 38, 108);
    const bh = clamp(cellH - gap, 26, 52);

    const gridW = cols * cellW;
    const gridH = rows * cellH;
    const startX = box.x + padInnerX + (usableW - gridW) / 2;
    const startY = box.y + padInnerTop + (usableH - gridH) / 2;

    for (let i = 0; i < n; i += 1) {
      const f = firmsList[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const spareX = Math.max(0, (cellW - bw - gap) * 0.35);
      const spareY = Math.max(0, (cellH - bh - gap) * 0.35);
      const jitterX = Math.cos(Number(f.slotAngle || i)) * Math.min(2.5, spareX);
      const jitterY = Math.sin(Number(f.slotAngle || i)) * Math.min(2.0, spareY);

      const fx = startX + col * cellW + (cellW - bw) / 2 + jitterX;
      const fy = startY + row * cellH + (cellH - bh) / 2 + jitterY;
      const fcx = fx + bw / 2;
      const fcy = fy + bh / 2;

      firmPosMap.set(f.id, { x: fx, y: fy, w: bw, h: bh, cx: fcx, cy: fcy, firm: f });
      firmHitTargets.push({ type: 'firm', id: f.id, x: fx, y: fy, w: bw, h: bh, cx: fcx, cy: fcy });

      drawFirmBuilding(ctx, f, fx, fy, bw, bh, t, selectedEntity?.type === 'firm' && selectedEntity.id === f.id, accentColor);
    }
  };

  layoutDistrictFirms(indFirms, indBox);
  layoutDistrictFirms(techFirms, techBox);

  // 6. Real Animated Citizens (up to ~180 agents)
  const allCitizens = Array.isArray(visualScene.citizens) ? visualScene.citizens : [];
  const regionCitizensAll = allCitizens.filter(c => getRegionIdx(c) === regionIndex);

  // Deterministic cap at ~180 while guaranteeing selected citizen or employees of selected firm are included
  let renderedCitizens = regionCitizensAll;
  if (regionCitizensAll.length > 180) {
    const selectedSet = new Set();
    const picked = [];
    for (const c of regionCitizensAll) {
      const mustKeep =
        (selectedEntity?.type === 'citizen' && c.id === selectedEntity.id) ||
        (selectedEntity?.type === 'firm' && c.employerId === selectedEntity.id);
      if (mustKeep) {
        selectedSet.add(c.id);
        picked.push(c);
      }
    }
    const stride = regionCitizensAll.length / 180;
    for (let idx = 0; picked.length < 180 && idx < regionCitizensAll.length; idx += stride) {
      const c = regionCitizensAll[Math.floor(idx)];
      if (c && !selectedSet.has(c.id)) {
        selectedSet.add(c.id);
        picked.push(c);
      }
    }
    renderedCitizens = picked;
  }

  const citizenHitTargets = [];
  const citizenPositions = new Map();

  // Compute home position inside residential zone from homeAngle & homeRadius
  const resCenterX = resBox.x + resBox.w * 0.5;
  const resCenterY = resBox.y + 26 + (resBox.h - 32) * 0.5;
  const resRx = Math.max(18, resBox.w * 0.42);
  const resRy = Math.max(16, (resBox.h - 38) * 0.40);

  const getCitizenHome = c => {
    const ang = Number(c.homeAngle ?? ((c.id * 2.39996) % (Math.PI * 2)));
    const rad = clamp(Number(c.homeRadius ?? 0.65), 0.15, 0.96);
    return {
      x: clamp(resCenterX + Math.cos(ang) * resRx * rad, resBox.x + 8, resBox.x + resBox.w - 8),
      y: clamp(resCenterY + Math.sin(ang) * resRy * rad, resBox.y + 26, resBox.y + resBox.h - 8)
    };
  };

  // Compute animated positions first so selection lines can draw beneath dots
  for (const c of renderedCitizens) {
    const home = getCitizenHome(c);
    const empPos = c.employerId != null ? firmPosMap.get(c.employerId) : null;
    let px = home.x;
    let py = home.y;
    let workPt = null;
    let midPt = null;

    if (c.status === 'worker' && empPos && empPos.firm.alive) {
      const offsetSeed = ((c.id * 17) % 11) - 5;
      workPt = {
        x: clamp(empPos.cx + offsetSeed * 2.2, empPos.x + 5, empPos.x + empPos.w - 5),
        y: empPos.y + empPos.h - 2
      };
      // Waypoint along central road intersection so commute flows naturally along avenues
      const isRightDistrict = empPos.cx > cx;
      midPt = isRightDistrict
        ? { x: cx + (c.id % 2 === 0 ? 6 : -6), y: cy + ((c.id % 5) - 2) * 2.5 }
        : { x: (home.x + workPt.x) * 0.5, y: cy + ((c.id % 5) - 2) * 2.5 };

      // Smooth ping-pong commute with gentle pauses at home and workplace
      const cycle = ((t * 0.16 + ((c.id * 0.1371) % 1)) % 1);
      let s;
      if (cycle < 0.14) s = 0;
      else if (cycle < 0.50) {
        const u = (cycle - 0.14) / 0.36;
        s = u * u * (3 - 2 * u);
      } else if (cycle < 0.64) s = 1;
      else {
        const u = (cycle - 0.64) / 0.36;
        s = 1 - u * u * (3 - 2 * u);
      }

      const inv = 1 - s;
      px = inv * inv * home.x + 2 * inv * s * midPt.x + s * s * workPt.x;
      py = inv * inv * home.y + 2 * inv * s * midPt.y + s * s * workPt.y;
    } else if (c.status === 'student') {
      // Stroll between residential zone and park/civic promenade
      const targetX = cx - civicR * 0.85 + Math.cos(c.id) * 14;
      const targetY = topY + 28 + Math.sin(c.id) * 10;
      const s = 0.5 + 0.5 * Math.sin(t * 0.55 + c.id * 0.7);
      px = home.x + (targetX - home.x) * s;
      py = home.y + (targetY - home.y) * s;
    } else if (c.status === 'retired') {
      // Calm stroll around residential neighborhood / parks
      const strollAngle = t * 0.45 + c.id * 1.1;
      px = clamp(home.x + Math.cos(strollAngle) * 11, resBox.x + 8, resBox.x + resBox.w - 8);
      py = clamp(home.y + Math.sin(strollAngle) * 8, resBox.y + 26, resBox.y + resBox.h - 8);
    } else {
      // Unemployed or striking: gather/pace near civic plaza edge or residential border
      const plazaAng = (c.id * 0.618 * Math.PI * 2) + t * (c.striking ? 0.55 : 0.22);
      const orbitR = civicR + 12 + (c.id % 4) * 3;
      const gatherX = cx + Math.cos(plazaAng) * orbitR;
      const gatherY = cy + Math.sin(plazaAng) * orbitR;
      const blend = c.striking ? 0.92 : 0.55 + 0.25 * Math.sin(t * 0.4 + c.id);
      px = home.x + (gatherX - home.x) * blend;
      py = home.y + (gatherY - home.y) * blend;
    }

    citizenPositions.set(c.id, { citizen: c, x: px, y: py, home, workPt, midPt });
    citizenHitTargets.push({ type: 'citizen', id: c.id, cx: px, cy: py, r: 9 });
  }

  // 7. Selection Overlays (Commute Line for Citizen / Employee Highlights for Firm)
  if (selectedEntity?.type === 'citizen') {
    const sel = citizenPositions.get(selectedEntity.id);
    if (sel) {
      // Draw luminous dashed commute line if employed at a building in this city
      if (sel.workPt && sel.midPt) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sel.home.x, sel.home.y);
        ctx.quadraticCurveTo(sel.midPt.x, sel.midPt.y, sel.workPt.x, sel.workPt.y);
        ctx.strokeStyle = PALETTE.sky;
        ctx.shadowColor = PALETTE.sky;
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -t * 28;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;

        // Home pin
        ctx.beginPath();
        ctx.fillStyle = PALETTE.sky;
        ctx.arc(sel.home.x, sel.home.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Highlight employer building softly
        const empPos = firmPosMap.get(sel.citizen.employerId);
        if (empPos) {
          ctx.strokeStyle = PALETTE.sky;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(empPos.x - 3, empPos.y - 3, empPos.w + 6, empPos.h + 6, 8);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  } else if (selectedEntity?.type === 'firm') {
    const selFirmPos = firmPosMap.get(selectedEntity.id);
    if (selFirmPos) {
      // Subtle luminous tethers to all employed citizens in this city
      ctx.save();
      for (const pos of citizenPositions.values()) {
        if (pos.citizen.employerId === selectedEntity.id) {
          ctx.beginPath();
          ctx.moveTo(selFirmPos.cx, selFirmPos.cy);
          ctx.lineTo(pos.x, pos.y);
          ctx.strokeStyle = accentColor + '55';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 4]);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 8. Draw Citizens Dots
  for (const pos of citizenPositions.values()) {
    const { citizen: c, x, y } = pos;
    const color = getCitizenColor(c);
    const isSelCitizen = selectedEntity?.type === 'citizen' && selectedEntity.id === c.id;
    const isEmpOfSelFirm = selectedEntity?.type === 'firm' && c.employerId === selectedEntity.id;

    if (isEmpOfSelFirm) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5 + c.id);
      ctx.beginPath();
      ctx.arc(x, y, 6.5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(x, y, isSelCitizen ? 4.8 : isEmpOfSelFirm ? 4.0 : 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isSelCitizen ? '#ffffff' : 'rgba(8, 12, 19, 0.85)';
    ctx.lineWidth = isSelCitizen ? 1.8 : 1;
    ctx.stroke();

    if (isSelCitizen) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 9 + pulse * 4, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = PALETTE.sky;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Floating ID pill
      const tag = `#${c.id}`;
      ctx.font = `700 9.5px ${FONT_MONO}`;
      const tw = ctx.measureText(tag).width + 10;
      const tx = clamp(x - tw / 2, 6, w - tw - 6);
      const ty = Math.max(topY + 4, y - 24);
      ctx.fillStyle = 'rgba(8, 12, 19, 0.92)';
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, 15, 5);
      ctx.fill();
      ctx.strokeStyle = PALETTE.sky;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(tag, tx + tw / 2, ty + 10.5);
      ctx.restore();
    }
  }

  // 9. Subtle Smog Haze if smogLevel > 0.35
  if (smogLevel > 0.35) {
    const intensity = clamp((smogLevel - 0.35) / 0.65, 0, 1);
    const haze = ctx.createLinearGradient(0, topY, w, botY);
    haze.addColorStop(0, `rgba(148, 108, 60, ${(intensity * 0.22).toFixed(3)})`);
    haze.addColorStop(0.5, `rgba(116, 86, 52, ${(intensity * 0.14).toFixed(3)})`);
    haze.addColorStop(1, `rgba(148, 108, 60, ${(intensity * 0.24).toFixed(3)})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, topY, w, botY - topY);
  }

  // 10. Top City HUD Bar
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 19, 0.88)';
  ctx.fillRect(0, 0, w, 36);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(0, 36);
  ctx.lineTo(w, 36);
  ctx.stroke();

  // Region dot + title
  ctx.beginPath();
  ctx.fillStyle = region.color || accentColor;
  ctx.arc(18, 18, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 13px ${FONT_UI}`;
  ctx.fillText(region.name || region.short || `Ciudad #${regionIndex + 1}`, 30, 22);

  // Right-side compact metrics
  const waterLeft = Math.round(100 - waterStress);
  const hudItems = [
    { label: `${region.population || 0} hab`, color: PALETTE.text },
    { label: `${regionFirms.filter(f => f.alive !== false).length} emp`, color: PALETTE.textSec },
    { label: `Paro ${Number(region.unemployment || 0).toFixed(0)}%`, color: (region.unemployment || 0) > 12 ? PALETTE.rose : PALETTE.emerald },
    { label: `Agua ${waterLeft}%`, color: waterLeft < 35 ? PALETTE.rose : PALETTE.sky }
  ];
  if (smogLevel > 0.35) {
    hudItems.push({ label: 'Smog', color: PALETTE.amber });
  }

  ctx.font = `600 10.5px ${FONT_MONO}`;
  let hx = w - 14;
  for (let i = hudItems.length - 1; i >= 0; i -= 1) {
    const item = hudItems[i];
    const iw = ctx.measureText(item.label).width + 14;
    if (hx - iw < 200) break;
    hx -= iw;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.beginPath();
    ctx.roundRect(hx, 8, iw, 20, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = item.color;
    ctx.textAlign = 'center';
    ctx.fillText(item.label, hx + iw / 2, 21.5);
    hx -= 6;
  }
  ctx.restore();

  // 11. Clean Bottom Legend Bar
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 19, 0.90)';
  ctx.fillRect(0, h - 28, w, 28);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(0, h - 28);
  ctx.lineTo(w, h - 28);
  ctx.stroke();

  const legendEntries = [
    [PALETTE.emerald, 'Activo'],
    [PALETTE.amber, 'Estresado'],
    [PALETTE.rose, 'Paro/Huelga'],
    [PALETTE.sky, 'Estudiante'],
    [PALETTE.violet, 'Jubilado']
  ];
  let bx = 14;
  ctx.textAlign = 'left';
  for (const [color, lbl] of legendEntries) {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(bx + 3, h - 14, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 10px ${FONT_UI}`;
    ctx.fillText(lbl, bx + 10, h - 10.5);
    bx += ctx.measureText(lbl).width + 22;
  }

  // Right-aligned interactive hint
  const hint = 'Clic en cualquier persona o empresa para ver su historia';
  ctx.font = `500 10px ${FONT_UI}`;
  if (w - bx > ctx.measureText(hint).width + 20) {
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(hint, w - 14, h - 10.5);
  }
  ctx.restore();

  // Populate hit targets: CITIZENS FIRST for precision, then FIRMS!
  canvas._hitTargets = [...citizenHitTargets, ...firmHitTargets];
}

function drawFirmBuilding(ctx, firm, x, y, w, h, t, isSelected, accentColor) {
  const sector = getSectorMeta(firm.sectorIndex);
  const sectorColor = firm.sectorColor || sector.color || PALETTE.sky;
  const alive = firm.alive !== false;
  const profit = getFirmProfit(firm);
  const striking = Boolean(firm.striking);
  const losing = alive && (striking || profit < 0);
  const auto = getFirmAutomation(firm);

  ctx.save();

  if (!alive) {
    // Collapsed rubble outline for recent bankruptcy
    ctx.fillStyle = 'rgba(34, 17, 24, 0.58)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Subtle rubble fracture lines
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 6, y + h - 5);
    ctx.lineTo(x + w * 0.42, y + h * 0.45);
    ctx.lineTo(x + w * 0.72, y + h - 4);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fda4af';
    ctx.font = `600 8.5px ${FONT_UI}`;
    ctx.fillText(truncateText(ctx, compactFirmShortName(firm.name), w - 10), x + 5, y + 12);
    ctx.fillStyle = 'rgba(251, 113, 133, 0.85)';
    ctx.font = `700 8px ${FONT_MONO}`;
    ctx.fillText('QUIEBRA', x + 5, y + h - 6);

    if (isSelected) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - 2, y - 2, w + 4, h + 4, 7);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Architectural building shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 3, w, h, 6);
  ctx.fill();

  // Building card body
  const cardGrad = ctx.createLinearGradient(x, y, x, y + h);
  cardGrad.addColorStop(0, '#162135');
  cardGrad.addColorStop(1, '#0d1422');
  ctx.fillStyle = cardGrad;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();

  // Sector color top header bar
  ctx.fillStyle = sectorColor;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 5, [6, 6, 0, 0]);
  ctx.fill();

  // Border (pulsing red when striking or losing money)
  if (losing) {
    const pulse = 0.5 + 0.5 * Math.sin(t * (striking ? 7 : 4));
    ctx.strokeStyle = `rgba(251, 113, 133, ${(0.45 + pulse * 0.55).toFixed(3)})`;
    ctx.lineWidth = striking ? 2.0 : 1.5;
  } else {
    ctx.strokeStyle = sectorColor + '55';
    ctx.lineWidth = 1;
  }
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.stroke();

  // Selection glow around building
  if (isSelected) {
    ctx.strokeStyle = '#ffffff';
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x - 2.5, y - 2.5, w + 5, h + 5, 8);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Compact firm short name
  const hasRobot = auto >= 25;
  const labelMaxW = w - (hasRobot ? 18 : 10);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 ${w < 64 ? 8.5 : 9.5}px ${FONT_UI}`;
  ctx.fillText(truncateText(ctx, compactFirmShortName(firm.name), labelMaxW), x + 5, y + 16);

  // Cyan robot dot when automation >= 25
  if (hasRobot) {
    const rx = x + w - 7.5;
    const ry = y + 12.5;
    ctx.beginPath();
    ctx.fillStyle = PALETTE.sky;
    ctx.shadowColor = PALETTE.sky;
    ctx.shadowBlur = 6;
    ctx.arc(rx, ry, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.fillStyle = '#ffffff';
    ctx.arc(rx, ry, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional middle status line if card is tall enough
  const workers = Math.max(0, Math.round(firm.workers || 0));
  const target = Math.max(1, Math.round(firm.targetWorkers || workers || 1));
  const fillRatio = clamp(workers / target, 0, 1);

  if (h >= 38) {
    ctx.fillStyle = striking ? PALETTE.rose : PALETTE.textMuted;
    ctx.font = `500 8px ${FONT_MONO}`;
    const midText = striking ? 'HUELGA' : `${workers}/${target} · ${sector.short}`;
    ctx.fillText(truncateText(ctx, midText, w - 10), x + 5, y + 26.5);
  }

  // Worker fill bar near bottom
  const barX = x + 5;
  const barY = y + h - 7.5;
  const barW = Math.max(10, w - 10);
  const barH = 3.5;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 2);
  ctx.fill();

  const fillColor = striking
    ? PALETTE.rose
    : fillRatio < 0.5
      ? PALETTE.amber
      : PALETTE.emerald;
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.roundRect(barX, barY, Math.max(2, barW * fillRatio), barH, 2);
  ctx.fill();

  ctx.restore();
}

// =========================================================================
// 3. HIT TEST 2D
// =========================================================================
export function hitTest2D(canvas, clientX, clientY) {
  if (!canvas || !Array.isArray(canvas._hitTargets) || !canvas._hitTargets.length) return null;
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;

  // Check citizens first and pick the closest one within hit radius for crisp precision
  let bestCitizen = null;
  let bestDistSq = Infinity;

  for (const target of canvas._hitTargets) {
    if (target.type === 'citizen') {
      const dx = x - target.cx;
      const dy = y - target.cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= target.r * target.r && d2 < bestDistSq) {
        bestDistSq = d2;
        bestCitizen = target;
      }
    }
  }
  if (bestCitizen) return { type: 'citizen', id: bestCitizen.id };

  // Next check firms (rectangular bounds) and regions (circular bounds)
  for (const target of canvas._hitTargets) {
    if (target.type === 'firm') {
      if (x >= target.x - 2 && x <= target.x + target.w + 2 && y >= target.y - 2 && y <= target.y + target.h + 2) {
        return { type: 'firm', id: target.id };
      }
    } else if (target.type === 'region') {
      const dx = x - target.cx;
      const dy = y - target.cy;
      if (dx * dx + dy * dy <= target.r * target.r) {
        return { type: 'region', index: target.index };
      }
    }
  }

  return null;
}

// =========================================================================
// 4. ENTITY INSPECTOR CARD HTML
// =========================================================================
function buildRevenueSparklineSvg(history, strokeColor = PALETTE.emerald) {
  const vals = Array.isArray(history) ? history.map(Number).filter(Number.isFinite) : [];
  if (vals.length < 2) {
    return `
      <div style="padding:10px 12px;border-radius:10px;background:rgba(8,12,19,0.65);border:1px solid var(--border);font-size:12px;color:var(--text-muted);text-align:center">
        Historial de ingresos acumulándose (${vals.length} trim.)
      </div>
    `;
  }

  const W = 280;
  const H = 56;
  const padX = 6;
  const padY = 8;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1e-6, max - min);

  const pts = vals.map((v, i) => {
    const px = padX + (i / (vals.length - 1)) * (W - padX * 2);
    const py = padY + (1 - (v - min) / span) * (H - padY * 2);
    return [px, py];
  });

  const lineStr = pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const areaStr = `${pts[0][0].toFixed(1)},${H - 2} ${lineStr} ${pts[pts.length - 1][0].toFixed(1)},${H - 2}`;
  const last = pts[pts.length - 1];
  const lastVal = vals[vals.length - 1];
  const firstVal = vals[0];
  const deltaPct = firstVal > 0 ? ((lastVal - firstVal) / firstVal) * 100 : 0;
  const trendColor = deltaPct >= 0 ? PALETTE.emerald : PALETTE.rose;

  return `
    <div style="padding:10px 12px;border-radius:12px;background:rgba(8,12,19,0.70);border:1px solid var(--border)">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted)">Ingresos recientes</span>
        <span style="font:600 11.5px var(--mono);color:${trendColor}">${fmt(lastVal, 0)} (${deltaPct >= 0 ? '+' : ''}${fmt(deltaPct, 0)}%)</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="display:block;overflow:visible" aria-label="Evolución de ingresos">
        <polygon points="${areaStr}" fill="${strokeColor}" fill-opacity="0.14"></polygon>
        <polyline points="${lineStr}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>
        <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.4" fill="${strokeColor}" stroke="#080c13" stroke-width="1.4"></circle>
      </svg>
    </div>
  `;
}

export function renderEntityCard(visualScene, selectedEntity) {
  if (!visualScene) {
    return `
      <div class="card">
        <div class="card-body" style="text-align:center;color:var(--text-muted);font-size:13.5px">
          Cargando escena viva de la ciudad...
        </div>
      </div>
    `;
  }

  const regions = visualScene.regions || [];
  const firms = visualScene.firms || [];
  const citizens = visualScene.citizens || [];

  // ---- CITIZEN BIOGRAPHY CARD ----
  if (selectedEntity?.type === 'citizen') {
    const citizen = citizens.find(c => c.id === selectedEntity.id);
    if (citizen) {
      const regIdx = getRegionIdx(citizen);
      const region = regions[regIdx] || REGIONS[regIdx] || { short: 'Ciudad', name: 'Ciudad', color: PALETTE.sky };
      const sat = getCitizenSatisfaction(citizen);
      const satColor = sat >= 60 ? PALETTE.emerald : sat >= 40 ? PALETTE.amber : PALETTE.rose;
      const statusLabel = STATUS_LABELS[citizen.status] || citizen.status || 'Activo';
      const housingLabel = HOUSING_LABELS[citizen.housingType] || citizen.housingType || 'Alquiler';
      const employer = citizen.employerId != null ? firms.find(f => f.id === citizen.employerId) : null;
      const empSector = employer ? getSectorMeta(employer.sectorIndex) : null;
      const bio = Array.isArray(citizen.biography) ? citizen.biography : [];

      const employerHtml = employer
        ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.24);margin-bottom:14px">
            <div style="min-width:0">
              <small style="display:block;font-size:11px;color:var(--text-muted)">Empresa empleadora</small>
              <strong style="display:flex;align-items:center;gap:6px;font-size:13.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                <span class="swatch" style="background:${esc(employer.sectorColor || empSector.color)};margin-right:0"></span>
                ${esc(employer.name)}
              </strong>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-inspect-firm="${employer.id}">Ver empresa →</button>
          </div>
        `
        : `
          <div style="padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid var(--border);margin-bottom:14px;font-size:12.5px;color:var(--text-secondary)">
            ${citizen.status === 'student'
              ? 'Actualmente cursando formación académica.'
              : citizen.status === 'retired'
                ? 'En etapa de jubilación percibiendo pensión.'
                : 'Sin empleador activo en este trimestre.'}
          </div>
        `;

      const timelineHtml = bio.length
        ? bio.slice(-14).map(ev => {
            const qVal = typeof ev === 'object' ? (ev.q ?? ev.quarter ?? 0) : 0;
            const text = typeof ev === 'object' ? (ev.text ?? ev.detail ?? '') : String(ev);
            return `
              <div style="position:relative;padding-left:16px;padding-bottom:10px;border-left:1.5px solid rgba(56,189,248,0.28)">
                <span style="position:absolute;left:-4.5px;top:4px;width:7px;height:7px;border-radius:50%;background:${PALETTE.sky};box-shadow:0 0 8px ${PALETTE.sky}"></span>
                <div style="font:600 10.5px var(--mono);color:var(--text-muted);margin-bottom:2px">${esc(formatQuarterLabel(qVal))}</div>
                <div style="font-size:12.5px;color:#d5dfee;line-height:1.4">${esc(text)}</div>
              </div>
            `;
          }).join('')
        : '<div style="font-size:12.5px;color:var(--text-muted)">Sin hitos registrados aún. Avanza la simulación para seguir su historia.</div>';

      return `
        <div class="card">
          <div class="card-head" style="padding-bottom:10px">
            <div>
              <span class="eyebrow" style="margin-bottom:4px;color:${PALETTE.sky}">Biografía Viva del Ciudadano</span>
              <h2 style="margin:0;font-size:18px">Ciudadano #${esc(citizen.id)}</h2>
              <p style="margin-top:3px">${esc(citizen.age)} años · <span class="swatch" style="background:${esc(region.color || PALETTE.sky)};margin-right:5px"></span>${esc(region.name || region.short)}</p>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px">
              <span class="status-tag ${esc(citizen.status)}">${esc(statusLabel)}</span>
              ${citizen.striking ? '<span class="status-tag unemployed">En huelga</span>' : ''}
            </div>
          </div>

          <div class="card-body" style="padding-top:6px">
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px">
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Vivienda</small>
                <strong style="font-size:13px;color:var(--text)">${esc(housingLabel)}</strong>
              </div>
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Salario / Ingreso</small>
                <strong style="font:600 13px var(--mono);color:var(--text)">${fmt(citizen.wage || citizen.grossIncome || 0, 0)} cr.</strong>
              </div>
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Liquidez (Ahorros)</small>
                <strong style="font:600 13px var(--mono);color:${PALETTE.emerald}">${fmt(citizen.cash || 0, 0)} cr.</strong>
              </div>
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Deuda</small>
                <strong style="font:600 13px var(--mono);color:${(citizen.debt || 0) > 0 ? PALETTE.amber : 'var(--text-secondary)'}">${fmt(citizen.debt || 0, 0)} cr.</strong>
              </div>
            </div>

            <div style="margin-bottom:14px">
              <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:5px">
                <span style="font-size:12px;color:var(--text-secondary);font-weight:600">Satisfacción vital</span>
                <span style="font:700 12.5px var(--mono);color:${satColor}">${fmt(sat, 0)}%</span>
              </div>
              <div class="pillar-bar" style="height:7px">
                <div class="pillar-fill" style="width:${sat.toFixed(1)}%;background:${satColor}"></div>
              </div>
            </div>

            ${employerHtml}

            <div>
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:10px">Cronología vital</div>
              <div style="max-height:210px;overflow-y:auto;padding-left:6px;padding-right:4px">
                ${timelineHtml}
              </div>
            </div>
          </div>
        </div>
      `;
    }
  }

  // ---- FIRM EVOLUTION CARD ----
  if (selectedEntity?.type === 'firm') {
    const firm = firms.find(f => f.id === selectedEntity.id);
    if (firm) {
      const regIdx = getRegionIdx(firm);
      const region = regions[regIdx] || REGIONS[regIdx] || { short: 'Ciudad', name: 'Ciudad', color: PALETTE.sky };
      const sector = getSectorMeta(firm.sectorIndex);
      const sectorColor = firm.sectorColor || sector.color || PALETTE.sky;
      const alive = firm.alive !== false;
      const profit = getFirmProfit(firm);
      const debt = getFirmDebt(firm);
      const auto = getFirmAutomation(firm);
      const ownerLabel = OWNERSHIP_LABELS[firm.ownership] || firm.ownership || 'Privada';
      const ageLabel = formatFirmAge(firm.createdQuarter || 0, visualScene.quarter || 0);

      let statusText = 'Activa';
      let statusCls = 'worker';
      if (!alive) {
        statusText = 'Quebrada';
        statusCls = 'unemployed';
      } else if (firm.striking) {
        statusText = 'En huelga';
        statusCls = 'unemployed';
      } else if (profit < 0) {
        statusText = 'En pérdidas';
        statusCls = 'retired';
      }

      const employees = citizens.filter(c => c.employerId === firm.id);
      const employeesHtml = employees.length
        ? employees.slice(0, 5).map(c => {
            const dotColor = getCitizenColor(c);
            return `
              <button type="button" data-inspect-citizen="${c.id}" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:rgba(255,255,255,0.03);cursor:pointer;text-align:left;transition:background .14s">
                <span style="display:flex;align-items:center;gap:8px;min-width:0">
                  <span style="width:8px;height:8px;border-radius:50%;background:${dotColor};flex:0 0 auto"></span>
                  <strong style="font-size:12.5px;color:var(--text)">Ciudadano #${c.id}</strong>
                  <small style="font-size:11.5px;color:var(--text-muted)">${c.age}a · ${fmt(c.wage || 0, 0)} cr.</small>
                </span>
                <span style="font-size:11.5px;font-weight:600;color:${PALETTE.sky}">Historia →</span>
              </button>
            `;
          }).join('')
        : '<div style="font-size:12.5px;color:var(--text-muted);padding:8px 0">Sin empleados registrados en la muestra actual.</div>';

      return `
        <div class="card">
          <div class="card-head" style="padding-bottom:10px">
            <div style="min-width:0">
              <span class="eyebrow" style="margin-bottom:4px;color:${sectorColor}">Evolución de Empresa</span>
              <h2 style="margin:0;font-size:17.5px;display:flex;align-items:center;gap:8px">
                <span class="swatch" style="background:${esc(sectorColor)};margin-right:0;flex:0 0 auto"></span>
                <span>${esc(firm.name)}</span>
              </h2>
              <p style="margin-top:3px">${esc(sector.name || sector.short)} · ${esc(ownerLabel)} · ${esc(region.short)} · ${esc(ageLabel)}</p>
            </div>
            <span class="status-tag ${statusCls}" style="flex:0 0 auto">${esc(statusText)}</span>
          </div>

          <div class="card-body" style="padding-top:6px">
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px">
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Plantilla</small>
                <strong style="font:600 13px var(--mono);color:var(--text)">${fmt(firm.workers || 0, 0)} / ${fmt(firm.targetWorkers || 0, 0)}</strong>
              </div>
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Automatización</small>
                <strong style="font:600 13px var(--mono);color:${auto >= 25 ? PALETTE.sky : 'var(--text)'}">${fmt(auto, 0)}%${auto >= 25 ? ' ● IA' : ''}</strong>
              </div>
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Beneficio trim.</small>
                <strong style="font:600 13px var(--mono);color:${profit >= 0 ? PALETTE.emerald : PALETTE.rose}">${profit >= 0 ? '+' : ''}${fmt(profit, 0)} cr.</strong>
              </div>
              <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
                <small style="display:block;font-size:11px;color:var(--text-muted)">Caja / Deuda</small>
                <strong style="font:600 12.5px var(--mono);color:var(--text)">${fmt(firm.cash || 0, 0)} / <span style="color:${debt > (firm.cash || 0) ? PALETTE.amber : 'var(--text-secondary)'}">${fmt(debt, 0)}</span></strong>
              </div>
            </div>

            <div style="margin-bottom:14px">
              ${buildRevenueSparklineSvg(firm.revenueHistory, alive ? sectorColor : PALETTE.rose)}
            </div>

            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted)">Equipo empleado (${employees.length})</span>
                ${employees.length > 5 ? `<span style="font:500 11px var(--mono);color:var(--text-muted)">Mostrando 5</span>` : ''}
              </div>
              <div style="display:flex;flex-direction:column;gap:6px">
                ${employeesHtml}
              </div>
            </div>
          </div>
        </div>
      `;
    }
  }

  // ---- REGION SUMMARY / DEFAULT PROMPT ----
  const targetIdx = selectedEntity?.type === 'region' && typeof selectedEntity.index === 'number'
    ? selectedEntity.index
    : 0;
  const region = regions[targetIdx] || regions[0];
  if (!region) {
    return `
      <div class="card">
        <div class="card-body" style="color:var(--text-secondary);font-size:13.5px">
          Haz clic en cualquier edificio o ciudadano del mapa para inspeccionar su evolución e historia en vivo.
        </div>
      </div>
    `;
  }

  const rentBurden = ((region.rentPrice || 0) / Math.max(40, region.avgWage || 100)) * 100;
  const pubShare = region.housingStock > 0 ? (region.publicHousingStock / region.housingStock) * 100 : 0;
  const waterLeft = Math.max(0, 100 - Number(region.waterStress || 0));

  return `
    <div class="card">
      <div class="card-head" style="padding-bottom:8px">
        <div>
          <span class="eyebrow" style="margin-bottom:4px;color:${esc(region.color || PALETTE.emerald)}">Pulso Urbano</span>
          <h2 style="margin:0;font-size:18px;display:flex;align-items:center;gap:8px">
            <span class="swatch" style="background:${esc(region.color || PALETTE.emerald)};margin-right:0"></span>
            ${esc(region.name || region.short)}
          </h2>
        </div>
      </div>
      <div class="card-body" style="padding-top:6px">
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:14px">
          <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
            <small style="display:block;font-size:11px;color:var(--text-muted)">Habitantes / Empresas</small>
            <strong style="font:600 13px var(--mono)">${fmt(region.population, 0)} · ${fmt(region.activeFirms, 0)}</strong>
          </div>
          <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
            <small style="display:block;font-size:11px;color:var(--text-muted)">Desempleo</small>
            <strong style="font:600 13px var(--mono);color:${(region.unemployment || 0) > 12 ? PALETTE.rose : PALETTE.emerald}">${fmt(region.unemployment, 1)}%</strong>
          </div>
          <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
            <small style="display:block;font-size:11px;color:var(--text-muted)">Esfuerzo alquiler</small>
            <strong style="font:600 13px var(--mono);color:${rentBurden > 42 ? PALETTE.rose : rentBurden > 32 ? PALETTE.amber : PALETTE.emerald}">${fmt(rentBurden, 0)}% salario</strong>
          </div>
          <div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
            <small style="display:block;font-size:11px;color:var(--text-muted)">Vivienda púb. / Agua</small>
            <strong style="font:600 13px var(--mono)">${fmt(pubShare, 0)}% · ${fmt(waterLeft, 0)}%</strong>
          </div>
        </div>
        <div style="padding:12px 14px;border-radius:12px;background:rgba(52,211,153,0.07);border:1px dashed rgba(52,211,153,0.32);font-size:13px;color:#cbd5e1;line-height:1.45">
          Haz clic en cualquier <strong style="color:#fff">edificio</strong> o <strong style="color:#fff">ciudadano</strong> dentro de la ciudad para inspeccionar su biografía viva, trayecto diario y evolución financiera.
        </div>
      </div>
    </div>
  `;
}
