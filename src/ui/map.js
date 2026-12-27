import { TRADE_ROUTES } from '../systems/archetypes.js';

let animPhase = 0;

export function drawLivingMap(canvas, snapshot, selectedRegionIdx = null, accentColor = '#6fc8b4') {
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

  animPhase = (animPhase + 0.018) % 1;

  // 1. Background subtle topographic grid
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0d1416';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(111, 200, 180, 0.045)';
  ctx.lineWidth = 1;
  const step = 36;
  for (let gx = 0; gx < w; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Stylized landmass silhouette polygon connecting regions
  const padX = 48;
  const padY = 34;
  const rx = r => padX + r.x * (w - padX * 2 - 70);
  const ry = r => padY + r.y * (h - padY * 2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.28);
  ctx.bezierCurveTo(w * 0.25, h * 0.08, w * 0.68, h * 0.06, w * 0.80, h * 0.22);
  ctx.bezierCurveTo(w * 0.86, h * 0.44, w * 0.85, h * 0.72, w * 0.74, h * 0.84);
  ctx.bezierCurveTo(w * 0.50, h * 0.94, w * 0.16, h * 0.89, w * 0.10, h * 0.68);
  ctx.closePath();
  ctx.fillStyle = 'rgba(26, 40, 43, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 175, 165, 0.22)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 2. Trade & Migration routes between regions
  let maxTrade = 1;
  for (const r of regions) {
    for (const v of r.tradeOut || []) if (v > maxTrade) maxTrade = v;
  }

  for (const [a, b] of TRADE_ROUTES) {
    const ra = regions[a];
    const rb = regions[b];
    if (!ra || !rb) continue;
    const x1 = rx(ra);
    const y1 = ry(ra);
    const x2 = rx(rb);
    const y2 = ry(rb);
    const tradeAB = (ra.tradeOut && ra.tradeOut[b]) || 0;
    const tradeBA = (rb.tradeOut && rb.tradeOut[a]) || 0;
    const totalTrade = tradeAB + tradeBA;
    const strength = Math.min(1, totalTrade / maxTrade);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = `rgba(125, 185, 178, ${0.12 + strength * 0.34})`;
    ctx.lineWidth = 1 + strength * 2.4;
    ctx.stroke();

    // Animated trade flow particles
    if (totalTrade > 10) {
      const forward = tradeAB >= tradeBA;
      const sx = forward ? x1 : x2;
      const sy = forward ? y1 : y2;
      const ex = forward ? x2 : x1;
      const ey = forward ? y2 : y1;
      const dots = Math.max(1, Math.min(3, Math.ceil(strength * 3)));
      for (let d = 0; d < dots; d += 1) {
        const t = (animPhase + d / dots) % 1;
        const px = sx + (ex - sx) * t;
        const py = sy + (ey - sy) * t;
        ctx.beginPath();
        ctx.fillStyle = accentColor;
        ctx.arc(px, py, 2.3 + strength * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Animated migration dot if citizens moved along this corridor
    const migAB = (ra.migrationOut && ra.migrationOut[b]) || 0;
    const migBA = (rb.migrationOut && rb.migrationOut[a]) || 0;
    if (migAB + migBA > 0) {
      const fwd = migAB >= migBA;
      const t = (animPhase * 1.4 + 0.3) % 1;
      const mx = (fwd ? x1 : x2) + ((fwd ? x2 : x1) - (fwd ? x1 : x2)) * t;
      const my = (fwd ? y1 : y2) + ((fwd ? y2 : y1) - (fwd ? y1 : y2)) * t;
      ctx.beginPath();
      ctx.fillStyle = '#7dd3fc';
      ctx.arc(mx, my, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. International Port / Rest of World connection (from region 3: Costa/Puerto)
  const portRegion = regions[3];
  const worldNodeX = w - 42;
  const worldNodeY = h * 0.66;
  if (portRegion) {
    const px = rx(portRegion);
    const py = ry(portRegion);
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.moveTo(px, py);
    ctx.lineTo(worldNodeX, worldNodeY);
    ctx.strokeStyle = ext.tradeBalance >= 0 ? 'rgba(111, 200, 180, 0.55)' : 'rgba(243, 160, 91, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving cargo particle
    const exporting = ext.exports >= ext.imports;
    const t = animPhase;
    const cx = (exporting ? px : worldNodeX) + ((exporting ? worldNodeX : px) - (exporting ? px : worldNodeX)) * t;
    const cy = (exporting ? py : worldNodeY) + ((exporting ? worldNodeY : py) - (exporting ? py : worldNodeY)) * t;
    ctx.beginPath();
    ctx.fillStyle = exporting ? '#6fc8b4' : '#f3a05b';
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Rest of World badge
    ctx.beginPath();
    ctx.arc(worldNodeX, worldNodeY, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#152024';
    ctx.fill();
    ctx.strokeStyle = 'rgba(155, 195, 210, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#c4d8d6';
    ctx.font = 'bold 9px "DM Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MUNDO', worldNodeX, worldNodeY - 2);
    ctx.fillStyle = '#7e9593';
    ctx.font = '8.5px "DM Mono", Consolas, monospace';
    ctx.fillText('FX ' + Number(ext.fxRate || 1).toFixed(2), worldNodeX, worldNodeY + 9);
  }

  // 4. Region urban nodes, stress halos, firms & labels
  const totalPop = Math.max(1, regions.reduce((s, r) => s + r.population, 0));
  const hitTargets = [];

  for (const r of regions) {
    const cx = rx(r);
    const cy = ry(r);
    const popShare = r.population / totalPop;
    const radius = 18 + popShare * 44;
    const isSelected = selectedRegionIdx === r.index;
    hitTargets.push({ index: r.index, cx, cy, radius: radius + 12 });

    // Stress halo (unrest, water stress, or housing crunch)
    const rentBurden = (r.rentPrice / Math.max(40, r.avgWage)) * 100;
    const danger = r.unrest > 35 || r.waterStress > 70 || rentBurden > 42 || r.bankruptcies > 0;
    if (danger) {
      const pulse = 0.5 + 0.5 * Math.sin(animPhase * Math.PI * 2);
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 6 + pulse * 5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(235, 108, 108, ${0.28 + pulse * 0.35})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Selected highlight ring
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Main region circle
    const grad = ctx.createRadialGradient(cx - radius * 0.25, cy - radius * 0.25, 3, cx, cy, radius);
    grad.addColorStop(0, r.color + 'cc');
    grad.addColorStop(1, r.color + '33');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = r.color;
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.stroke();

    // Small dots around perimeter representing active firms
    const firmDots = Math.min(14, r.activeFirms || 0);
    for (let f = 0; f < firmDots; f += 1) {
      const ang = (f / Math.max(1, firmDots)) * Math.PI * 2 - Math.PI / 2;
      const fx = cx + Math.cos(ang) * (radius - 5);
      const fy = cy + Math.sin(ang) * (radius - 5);
      ctx.beginPath();
      ctx.fillStyle = '#e8f3f0';
      ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Region name inside node & crisp dark pill below node (zero overlap with firm perimeter dots)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2faf8';
    ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(r.short, cx, cy + 3);

    const tagY = cy + radius + 15;
    const line1 = `${r.population} hog · ${r.activeFirms} emp`;
    const line2 = `Paro ${r.unemployment.toFixed(0)}% · Alq ${rentBurden.toFixed(0)}%`;
    ctx.fillStyle = 'rgba(13, 20, 22, 0.86)';
    ctx.fillRect(cx - 56, tagY - 10, 112, 26);
    ctx.strokeStyle = 'rgba(65, 92, 92, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 56, tagY - 10, 112, 26);
    ctx.fillStyle = '#d3e3df';
    ctx.font = '9px "DM Mono", Consolas, monospace';
    ctx.fillText(line1, cx, tagY);
    ctx.fillStyle = rentBurden > 40 ? '#f3a05b' : '#8aa29d';
    ctx.fillText(line2, cx, tagY + 11);
  }

  // Legend top-left
  ctx.textAlign = 'left';
  ctx.font = '9.5px "DM Mono", Consolas, monospace';
  ctx.fillStyle = '#7e938f';
  ctx.fillText('● Comercio   ● Migración   ○ Alerta local (clic en región para inspeccionar)', 12, 16);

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
