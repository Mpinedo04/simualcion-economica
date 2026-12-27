import { TRADE_ROUTES } from '../systems/archetypes.js';

let animPhase = 0;

export function drawLivingMap(canvas, snapshot, selectedRegionIdx = null, accentColor = '#34d399') {
  if (!canvas || !snapshot || !snapshot.regions) return;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 40 || bounds.height < 40) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  const w = bounds.width;
  const h = bounds.height;
  const regions = snapshot.regions;
  const ext = snapshot.external || { exports: 0, imports: 0, fxRate: 1, tradeBalance: 0 };

  animPhase = (animPhase + 0.012) % 1;

  // 1. Deep ocean radial backdrop
  const bg = ctx.createRadialGradient(w * 0.45, h * 0.48, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, '#0f1b2d');
  bg.addColorStop(1, '#070b12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle dot grid
  ctx.fillStyle = 'rgba(148, 163, 184, 0.09)';
  for (let gx = 24; gx < w; gx += 36) {
    for (let gy = 24; gy < h; gy += 36) {
      ctx.fillRect(gx, gy, 1.2, 1.2);
    }
  }

  const padX = 64;
  const padY = 48;
  const rx = r => padX + r.x * (w - padX * 2 - 78);
  const ry = r => padY + r.y * (h - padY * 2 - 18);

  // Stylized multi-layered territory landmass
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.30);
  ctx.bezierCurveTo(w * 0.24, h * 0.07, w * 0.66, h * 0.06, w * 0.79, h * 0.23);
  ctx.bezierCurveTo(w * 0.85, h * 0.45, w * 0.83, h * 0.72, w * 0.72, h * 0.85);
  ctx.bezierCurveTo(w * 0.48, h * 0.94, w * 0.16, h * 0.88, w * 0.10, h * 0.68);
  ctx.closePath();
  const landGrad = ctx.createLinearGradient(0, h * 0.1, w * 0.8, h * 0.9);
  landGrad.addColorStop(0, 'rgba(30, 46, 70, 0.52)');
  landGrad.addColorStop(1, 'rgba(17, 27, 44, 0.66)');
  ctx.fillStyle = landGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.20)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // 2. Curved glowing trade & migration corridors
  let maxTrade = 1;
  for (const r of regions) {
    for (const v of r.tradeOut || []) if (v > maxTrade) maxTrade = v;
  }

  for (const [a, b] of TRADE_ROUTES) {
    const ra = regions[a];
    const rb = regions[b];
    if (!ra || !rb) continue;
    const x1 = rx(ra), y1 = ry(ra);
    const x2 = rx(rb), y2 = ry(rb);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 - 16;

    const tradeAB = (ra.tradeOut && ra.tradeOut[b]) || 0;
    const tradeBA = (rb.tradeOut && rb.tradeOut[a]) || 0;
    const totalTrade = tradeAB + tradeBA;
    const strength = Math.min(1, totalTrade / maxTrade);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.strokeStyle = `rgba(148, 163, 184, ${0.12 + strength * 0.28})`;
    ctx.lineWidth = 1.2 + strength * 2.2;
    ctx.stroke();

    // Glowing trade particle along quadratic bezier
    if (totalTrade > 10) {
      const fwd = tradeAB >= tradeBA;
      const sx = fwd ? x1 : x2, sy = fwd ? y1 : y2;
      const ex = fwd ? x2 : x1, ey = fwd ? y2 : y1;
      const dots = Math.max(1, Math.min(3, Math.ceil(strength * 2.6)));
      for (let d = 0; d < dots; d += 1) {
        const t = (animPhase + d / dots) % 1;
        const u = 1 - t;
        const px = u * u * sx + 2 * u * t * mx + t * t * ex;
        const py = u * u * sy + 2 * u * t * my + t * t * ey;
        ctx.beginPath();
        ctx.fillStyle = accentColor;
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = 8;
        ctx.arc(px, py, 2.4 + strength * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    const migAB = (ra.migrationOut && ra.migrationOut[b]) || 0;
    const migBA = (rb.migrationOut && rb.migrationOut[a]) || 0;
    if (migAB + migBA > 0) {
      const fwd = migAB >= migBA;
      const sx = fwd ? x1 : x2, sy = fwd ? y1 : y2;
      const ex = fwd ? x2 : x1, ey = fwd ? y2 : y1;
      const t = (animPhase * 1.35 + 0.35) % 1;
      const u = 1 - t;
      const px = u * u * sx + 2 * u * t * mx + t * t * ex;
      const py = u * u * sy + 2 * u * t * my + t * t * ey;
      ctx.beginPath();
      ctx.fillStyle = '#38bdf8';
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Sea lane to Rest of World
  const portRegion = regions[3];
  const worldX = w - 48;
  const worldY = h * 0.64;
  if (portRegion) {
    const px = rx(portRegion), py = ry(portRegion);
    ctx.beginPath();
    ctx.setLineDash([5, 5]);
    ctx.moveTo(px, py);
    ctx.lineTo(worldX, worldY);
    ctx.strokeStyle = ext.tradeBalance >= 0 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.setLineDash([]);

    const exporting = ext.exports >= ext.imports;
    const t = animPhase;
    const cx = (exporting ? px : worldX) + ((exporting ? worldX : px) - (exporting ? px : worldX)) * t;
    const cy = (exporting ? py : worldY) + ((exporting ? worldY : py) - (exporting ? py : worldY)) * t;
    ctx.beginPath();
    ctx.fillStyle = exporting ? '#34d399' : '#fbbf24';
    ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(worldX, worldY, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#111a2b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EXTERIOR', worldX, worldY - 2);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.fillText('FX ' + Number(ext.fxRate || 1).toFixed(2), worldX, worldY + 11);
  }

  // 4. Region Nodes with crisp pills
  const totalPop = Math.max(1, regions.reduce((s, r) => s + r.population, 0));
  const hitTargets = [];

  for (const r of regions) {
    const cx = rx(r);
    const cy = ry(r);
    const popShare = r.population / totalPop;
    const radius = 20 + popShare * 42;
    const isSelected = selectedRegionIdx === r.index;
    hitTargets.push({ index: r.index, cx, cy, radius: radius + 14 });

    const rentBurden = (r.rentPrice / Math.max(40, r.avgWage)) * 100;
    const hasAlert = r.unrest > 35 || r.waterStress > 70 || rentBurden > 42 || r.bankruptcies > 0;
    if (hasAlert) {
      const pulse = 0.5 + 0.5 * Math.sin(animPhase * Math.PI * 2);
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 7 + pulse * 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.24 + pulse * 0.36})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    if (isSelected) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    // Soft glass node fill
    const grad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, 2, cx, cy, radius);
    grad.addColorStop(0, r.color + 'dd');
    grad.addColorStop(1, r.color + '30');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = r.color;
    ctx.lineWidth = isSelected ? 2.5 : 1.6;
    ctx.stroke();

    // Region name inside
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(r.short, cx, cy + 4);

    // Rounded glass badge below node
    const pillW = 128;
    const pillH = 30;
    const px = cx - pillW / 2;
    const py = cy + radius + 8;
    ctx.fillStyle = 'rgba(11, 17, 29, 0.88)';
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 8);
    ctx.fill();
    ctx.strokeStyle = isSelected ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`${r.population} hog · ${r.activeFirms} emp`, cx, py + 12);
    ctx.fillStyle = rentBurden > 40 ? '#fbbf24' : '#94a3b8';
    ctx.fillText(`Paro ${r.unemployment.toFixed(0)}% · Alq ${rentBurden.toFixed(0)}%`, cx, py + 24);
  }

  // Clean legend top-left
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(11, 17, 29, 0.78)';
  ctx.beginPath();
  ctx.roundRect(12, 10, 326, 26, 8);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('● Comercio   ● Migración   ○ Alerta   (clic en una región)', 22, 27);

  canvas._regionHitTargets = hitTargets;
}

export function hitTestRegion(canvas, clientX, clientY) {
  if (!canvas || !canvas._regionHitTargets) return null;
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  for (const t of canvas._regionHitTargets) {
    const dx = x - t.cx;
    const dy = y - t.cy;
    if (dx * dx + dy * dy <= t.radius * t.radius) return t.index;
  }
  return null;
}
