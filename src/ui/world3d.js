import { REGIONS, TRADE_ROUTES } from '../systems/archetypes.js';

const WORLD_W = 440;
const WORLD_D = 320;
const SLAB_HALF_X = 252;
const SLAB_HALF_Z = 192;
const SLAB_THICKNESS = 18;
const LAND_HEIGHT = 3.2;
const PLATFORM_TOP = 6.2;

const DEFAULT_YAW = 0.62;
const DEFAULT_PITCH = 0.62;
const DEFAULT_ZOOM = 1.0;
const MIN_PITCH = 0.22;
const MAX_PITCH = 1.32;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.2;

const LIGHT_DIR = normalize3(0.54, 0.78, 0.32);

const LANDMASS_POLY = [
  [-210, -76],
  [-168, -128],
  [-82, -148],
  [26, -146],
  [126, -130],
  [184, -84],
  [192, -10],
  [184, 72],
  [148, 126],
  [54, 148],
  [-68, 146],
  [-158, 124],
  [-198, 66],
  [-212, -8]
];

const OFFSHORE_POS = { x: 222, y: 0, z: 98 };

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalize3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

function hashId(val) {
  const s = String(val ?? 0);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function parseHexColor(hex, fallback = { r: 120, g: 166, b: 219 }) {
  if (typeof hex !== 'string') return fallback;
  const cleaned = hex.trim();
  if (!cleaned.startsWith('#')) return fallback;
  const body = cleaned.slice(1);
  if (body.length === 3) {
    const r = parseInt(body[0] + body[0], 16);
    const g = parseInt(body[1] + body[1], 16);
    const b = parseInt(body[2] + body[2], 16);
    return Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? { r, g, b } : fallback;
  }
  if (body.length >= 6) {
    const r = parseInt(body.slice(0, 2), 16);
    const g = parseInt(body.slice(2, 4), 16);
    const b = parseInt(body.slice(4, 6), 16);
    return Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? { r, g, b } : fallback;
  }
  return fallback;
}

function mixRgb(a, b, t) {
  const k = clamp(t, 0, 1);
  return {
    r: Math.round(lerp(a.r, b.r, k)),
    g: Math.round(lerp(a.g, b.g, k)),
    b: Math.round(lerp(a.b, b.b, k))
  };
}

function rgbStr(c, alpha = 1) {
  if (alpha >= 0.999) return `rgb(${c.r}, ${c.g}, ${c.b})`;
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha.toFixed(3)})`;
}

function shadeRgb(c, factor, alpha = 1) {
  const r = clamp(Math.round(c.r * factor), 0, 255);
  const g = clamp(Math.round(c.g * factor), 0, 255);
  const b = clamp(Math.round(c.b * factor), 0, 255);
  return alpha >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function regionToWorld(r, fallbackIndex = 0) {
  const def = REGIONS[r?.index ?? fallbackIndex] || REGIONS[0];
  const nx = Number.isFinite(r?.x) ? r.x : def.x;
  const ny = Number.isFinite(r?.y) ? r.y : def.y;
  return {
    x: (nx - 0.5) * WORLD_W,
    z: (ny - 0.5) * WORLD_D
  };
}

function buildStars() {
  const stars = [];
  for (let i = 0; i < 88; i += 1) {
    const a = hashId(`star-x-${i}`);
    const b = hashId(`star-y-${i}`);
    const c = hashId(`star-r-${i}`);
    stars.push({
      u: a,
      v: b * 0.62,
      size: 0.7 + c * 1.4,
      twinkleOffset: hashId(`star-t-${i}`) * Math.PI * 2,
      alpha: 0.25 + c * 0.55
    });
  }
  return stars;
}

function makeDefaultRegions() {
  return REGIONS.map(r => ({
    index: r.index,
    id: r.id,
    name: r.name,
    short: r.short,
    x: r.x,
    y: r.y,
    isPort: r.isPort,
    color: r.color,
    population: Math.round(r.popShare * 220),
    housingStock: Math.round(r.popShare * 220),
    publicHousingStock: Math.round(r.popShare * 40),
    rentPrice: 40,
    avgWage: 140,
    unemployment: 5,
    unrest: 8,
    waterStress: 18,
    activeFirms: 0,
    bankruptcies: 0,
    tradeOut: [0, 0, 0, 0, 0],
    migrationOut: [0, 0, 0, 0, 0]
  }));
}

export function create3DController(canvas, callbacks = {}) {
  if (!canvas) {
    return {
      setScene() {},
      focusCity() {},
      resetCamera() {},
      setZoom() {},
      rotateBy() {},
      destroy() {}
    };
  }

  const ctx = canvas.getContext('2d');
  const stars = buildStars();
  const firmHeightCache = new Map();

  let scene = null;
  let systemMeta = null;
  let selectedEntity = null;
  let hoveredEntity = null;

  // Camera state with smooth lerp targets
  const cam = {
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    zoom: DEFAULT_ZOOM,
    tx: 0,
    ty: 6,
    tz: 0,
    targetYaw: DEFAULT_YAW,
    targetPitch: DEFAULT_PITCH,
    targetZoom: DEFAULT_ZOOM,
    goalX: 0,
    goalY: 6,
    goalZ: 0
  };

  let viewW = 1;
  let viewH = 1;
  let dpr = 1;
  let rafId = null;
  let destroyed = false;
  let lastTs = performance.now();
  let elapsed = 0;

  // Pickable hit structures rebuilt every frame
  let firmHitList = [];
  let citizenHitList = [];
  let regionHitList = [];

  // Pointer & touch interaction state
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragTravel = 0;
  let pointerDownTime = 0;
  let hoverX = -9999;
  let hoverY = -9999;
  let isPointerInside = false;

  // Multi-touch pinch state
  let activeTouches = new Map();
  let lastPinchDist = 0;

  function resizeCanvasIfNeeded() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(0, Math.floor(rect.width));
    const h = Math.max(0, Math.floor(rect.height));
    if (w < 20 || h < 20) {
      viewW = w;
      viewH = h;
      return false;
    }
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(w * nextDpr);
    const targetH = Math.round(h * nextDpr);
    if (canvas.width !== targetW || canvas.height !== targetH || viewW !== w || viewH !== h || dpr !== nextDpr) {
      canvas.width = targetW;
      canvas.height = targetH;
      viewW = w;
      viewH = h;
      dpr = nextDpr;
    }
    return true;
  }

  function buildCameraBasis() {
    const cosP = Math.cos(cam.pitch);
    const sinP = Math.sin(cam.pitch);
    const sinY = Math.sin(cam.yaw);
    const cosY = Math.cos(cam.yaw);

    const aspect = viewW / Math.max(1, viewH);
    const baseDist = aspect < 1.15 ? 610 : 540;
    const dist = baseDist / cam.zoom;
    const focal = Math.min(viewW, viewH) * 0.94;

    const posX = cam.tx + dist * cosP * sinY;
    const posY = cam.ty + dist * sinP;
    const posZ = cam.tz + dist * cosP * cosY;

    // Forward (from camera to target)
    const fx = -cosP * sinY;
    const fy = -sinP;
    const fz = -cosP * cosY;

    // Right
    const rx = cosY;
    const rz = -sinY;

    // Camera Up = R x F
    const ux = -sinP * sinY;
    const uy = cosP;
    const uz = -sinP * cosY;

    const cx0 = viewW * 0.5;
    const cy0 = viewH * 0.53;

    function project(wx, wy, wz) {
      const dx = wx - posX;
      const dy = wy - posY;
      const dz = wz - posZ;
      const cz = dx * fx + dy * fy + dz * fz;
      if (cz < 16) return null;
      const cx = dx * rx + dz * rz;
      const cy = dx * ux + dy * uy + dz * uz;
      const scale = focal / cz;
      return {
        x: cx0 + cx * scale,
        y: cy0 - cy * scale,
        z: cz,
        scale
      };
    }

    return { posX, posY, posZ, fx, fy, fz, rx, rz, ux, uy, uz, dist, focal, project };
  }

  function drawBackdrop(smog, clean) {
    const cleanTop = { r: 6, g: 11, b: 25 };
    const cleanMid = { r: 12, g: 24, b: 48 };
    const cleanBot = { r: 7, g: 13, b: 24 };

    const smogTop = { r: 24, g: 18, b: 14 };
    const smogMid = { r: 64, g: 41, b: 24 };
    const smogBot = { r: 22, g: 16, b: 13 };

    const topCol = mixRgb(cleanTop, smogTop, smog * 0.92);
    const midCol = mixRgb(cleanMid, smogMid, smog * 0.88);
    const botCol = mixRgb(cleanBot, smogBot, smog * 0.85);

    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, rgbStr(topCol));
    sky.addColorStop(0.56, rgbStr(midCol));
    sky.addColorStop(1, rgbStr(botCol));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle aurora / clean horizon radiance
    if (clean > 0.15 && smog < 0.75) {
      const auraStrength = clamp((clean - 0.1) * (1 - smog) * 0.24, 0, 0.24);
      const aura = ctx.createRadialGradient(
        viewW * 0.52,
        viewH * 0.34,
        10,
        viewW * 0.52,
        viewH * 0.34,
        Math.max(viewW, viewH) * 0.6
      );
      aura.addColorStop(0, `rgba(52, 211, 153, ${auraStrength.toFixed(3)})`);
      aura.addColorStop(0.45, `rgba(56, 189, 248, ${(auraStrength * 0.6).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(8, 12, 24, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // Starfield visible when atmosphere is clean
    const starVisibility = clamp(1 - smog * 1.35, 0, 1);
    if (starVisibility > 0.03) {
      const parallaxX = ((cam.yaw / (Math.PI * 2)) % 1 + 1) % 1;
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        const sx = ((s.u - parallaxX * 0.45 + 1) % 1) * viewW;
        const sy = s.v * viewH;
        const twinkle = 0.65 + 0.35 * Math.sin(elapsed * 1.9 + s.twinkleOffset);
        const a = s.alpha * starVisibility * twinkle;
        ctx.fillStyle = `rgba(226, 238, 255, ${a.toFixed(3)})`;
        ctx.fillRect(sx, sy, s.size, s.size);
      }
    }

    // Industrial smog dome glow near horizon when smog is elevated
    if (smog > 0.18) {
      const domeA = clamp((smog - 0.18) * 0.42, 0, 0.36);
      const dome = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.48,
        viewH * 0.05,
        viewW * 0.5,
        viewH * 0.52,
        Math.max(viewW, viewH) * 0.65
      );
      dome.addColorStop(0, `rgba(217, 119, 46, ${(domeA * 0.72).toFixed(3)})`);
      dome.addColorStop(0.55, `rgba(146, 78, 32, ${(domeA * 0.48).toFixed(3)})`);
      dome.addColorStop(1, 'rgba(38, 24, 16, 0)');
      ctx.fillStyle = dome;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  function drawPolygon(points, fill, stroke, lineWidth = 1) {
    if (!points || points.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawTerrainSlab(basis, smog) {
    const { project, posX, posZ } = basis;
    const cornersTop = [
      { x: -SLAB_HALF_X, z: -SLAB_HALF_Z },
      { x: SLAB_HALF_X, z: -SLAB_HALF_Z },
      { x: SLAB_HALF_X, z: SLAB_HALF_Z },
      { x: -SLAB_HALF_X, z: SLAB_HALF_Z }
    ];

    const pTop = cornersTop.map(c => project(c.x, 0, c.z));
    const pBot = cornersTop.map(c => project(c.x, -SLAB_THICKNESS, c.z));
    if (pTop.some(p => !p) || pBot.some(p => !p)) return;

    // Ambient soft drop-shadow beneath floating diorama slab
    const pShadow = cornersTop.map(c => project(c.x * 1.04, -SLAB_THICKNESS - 14, c.z * 1.04));
    if (!pShadow.some(p => !p)) {
      drawPolygon(pShadow, 'rgba(2, 6, 14, 0.48)', null);
    }

    // Visible slab cliff walls (outward normals)
    const wallNormals = [
      { x: 0, z: -1 },
      { x: 1, z: 0 },
      { x: 0, z: 1 },
      { x: -1, z: 0 }
    ];
    for (let i = 0; i < 4; i += 1) {
      const next = (i + 1) % 4;
      const midX = (cornersTop[i].x + cornersTop[next].x) * 0.5;
      const midZ = (cornersTop[i].z + cornersTop[next].z) * 0.5;
      const n = wallNormals[i];
      const dotView = n.x * (posX - midX) + n.z * (posZ - midZ);
      if (dotView > 0) {
        const sun = clamp(n.x * LIGHT_DIR.x + n.z * LIGHT_DIR.z, -1, 1);
        const lum = 0.55 + (sun + 1) * 0.22;
        const baseWall = mixRgb({ r: 12, g: 22, b: 39 }, { r: 24, g: 20, b: 18 }, smog * 0.5);
        drawPolygon(
          [pTop[i], pTop[next], pBot[next], pBot[i]],
          shadeRgb(baseWall, lum),
          'rgba(56, 189, 248, 0.16)',
          1
        );
      }
    }

    // Ocean deck surface
    const oceanBase = mixRgb({ r: 11, g: 22, b: 40 }, { r: 24, g: 22, b: 22 }, smog * 0.45);
    drawPolygon(pTop, rgbStr(oceanBase, 0.96), 'rgba(125, 211, 252, 0.26)', 1.25);

    // Subtle perspective coordinate grid across ocean slab
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.085)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (let gx = -200; gx <= 200; gx += 40) {
      const a = project(gx, 0.15, -SLAB_HALF_Z);
      const b = project(gx, 0.15, SLAB_HALF_Z);
      if (a && b) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    for (let gz = -160; gz <= 160; gz += 40) {
      const a = project(-SLAB_HALF_X, 0.15, gz);
      const b = project(SLAB_HALF_X, 0.15, gz);
      if (a && b) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();

    // Stylized archipelago landmass extruded slightly above ocean
    const landBot = LANDMASS_POLY.map(([lx, lz]) => project(lx, 0.2, lz));
    const landTop = LANDMASS_POLY.map(([lx, lz]) => project(lx, LAND_HEIGHT, lz));
    if (!landBot.some(p => !p) && !landTop.some(p => !p)) {
      const nCount = LANDMASS_POLY.length;
      for (let i = 0; i < nCount; i += 1) {
        const next = (i + 1) % nCount;
        const [x1, z1] = LANDMASS_POLY[i];
        const [x2, z2] = LANDMASS_POLY[next];
        // Edge tangent (dx, dz); polygon is clockwise in XZ? Check outward normal via centroid (0,0)
        const ex = x2 - x1;
        const ez = z2 - z1;
        let nx = ez;
        let nz = -ex;
        const midX = (x1 + x2) * 0.5;
        const midZ = (z1 + z2) * 0.5;
        if (nx * midX + nz * midZ < 0) {
          nx = -nx;
          nz = -nz;
        }
        const nLen = Math.hypot(nx, nz) || 1;
        nx /= nLen;
        nz /= nLen;
        if (nx * (posX - midX) + nz * (posZ - midZ) > 0) {
          const sun = clamp(nx * LIGHT_DIR.x + nz * LIGHT_DIR.z, -1, 1);
          const wallC = mixRgb({ r: 22, g: 37, b: 58 }, { r: 39, g: 32, b: 27 }, smog * 0.5);
          drawPolygon(
            [landTop[i], landTop[next], landBot[next], landBot[i]],
            shadeRgb(wallC, 0.72 + sun * 0.22),
            null
          );
        }
      }
      const landCol = mixRgb({ r: 22, g: 36, b: 56 }, { r: 42, g: 34, b: 28 }, smog * 0.52);
      drawPolygon(landTop, rgbStr(landCol, 0.94), 'rgba(125, 211, 252, 0.24)', 1.2);
    }
  }

  function drawCityPlatform(basis, city, isSelected) {
    const { project, posX, posZ } = basis;
    const { wx, wz, radius, region } = city;
    const sides = 14;
    const topPts = [];
    const botPts = [];
    const colRgb = parseHexColor(region.color, { r: 120, g: 166, b: 219 });

    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2;
      const cx = wx + Math.cos(a) * radius;
      const cz = wz + Math.sin(a) * radius;
      const pt = project(cx, PLATFORM_TOP, cz);
      const pb = project(cx, LAND_HEIGHT, cz);
      if (!pt || !pb) return null;
      topPts.push(pt);
      botPts.push(pb);
    }

    // Platform side bevel
    for (let i = 0; i < sides; i += 1) {
      const next = (i + 1) % sides;
      const aMid = ((i + 0.5) / sides) * Math.PI * 2;
      const nx = Math.cos(aMid);
      const nz = Math.sin(aMid);
      const midX = wx + nx * radius;
      const midZ = wz + nz * radius;
      if (nx * (posX - midX) + nz * (posZ - midZ) > 0) {
        const sun = clamp(nx * LIGHT_DIR.x + nz * LIGHT_DIR.z, -1, 1);
        const rimRgb = mixRgb({ r: 24, g: 36, b: 54 }, colRgb, 0.28);
        drawPolygon(
          [topPts[i], topPts[next], botPts[next], botPts[i]],
          shadeRgb(rimRgb, 0.62 + sun * 0.25),
          null
        );
      }
    }

    // Platform top deck
    const deckRgb = mixRgb({ r: 17, g: 27, b: 43 }, colRgb, isSelected ? 0.22 : 0.11);
    drawPolygon(
      topPts,
      rgbStr(deckRgb, 0.95),
      isSelected ? '#ffffff' : rgbStr(colRgb, 0.55),
      isSelected ? 2.2 : 1.2
    );

    // Inner urban district rings (business core + residential boulevard)
    const ringRadii = [radius * 0.34, radius * 0.66];
    ctx.strokeStyle = rgbStr(colRgb, 0.22);
    ctx.lineWidth = 0.9;
    for (let rIdx = 0; rIdx < ringRadii.length; rIdx += 1) {
      const rr = ringRadii[rIdx];
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 20; i += 1) {
        const a = (i / 20) * Math.PI * 2;
        const p = project(wx + Math.cos(a) * rr, PLATFORM_TOP + 0.15, wz + Math.sin(a) * rr);
        if (!p) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.stroke();
    }

    // Subtle radial avenues
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const p1 = project(wx + Math.cos(a) * (radius * 0.18), PLATFORM_TOP + 0.15, wz + Math.sin(a) * (radius * 0.18));
      const p2 = project(wx + Math.cos(a) * (radius * 0.95), PLATFORM_TOP + 0.15, wz + Math.sin(a) * (radius * 0.95));
      if (p1 && p2) {
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
      }
    }
    ctx.stroke();

    // Harbor piers for Costa/Puerto
    if (region.isPort) {
      const dirX = OFFSHORE_POS.x - wx;
      const dirZ = OFFSHORE_POS.z - wz;
      const baseAngle = Math.atan2(dirZ, dirX);
      for (let k = -1; k <= 1; k += 1) {
        const a = baseAngle + k * 0.24;
        const pStart = project(wx + Math.cos(a) * (radius * 0.92), PLATFORM_TOP - 1.2, wz + Math.sin(a) * (radius * 0.92));
        const pEnd = project(wx + Math.cos(a) * (radius + 11), PLATFORM_TOP - 1.8, wz + Math.sin(a) * (radius + 11));
        if (pStart && pEnd) {
          ctx.strokeStyle = 'rgba(230, 148, 99, 0.55)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(pEnd.x, pEnd.y);
          ctx.stroke();
        }
      }
    }

    // Alert pulse ring (unrest / water stress / rent burden / bankruptcies)
    const rentBurden = (Number(region.rentPrice || 0) / Math.max(40, Number(region.avgWage || 100))) * 100;
    const hasAlert = (region.unrest || 0) > 35 || (region.waterStress || 0) > 70 || rentBurden > 42 || (region.bankruptcies || 0) > 0;
    if (hasAlert) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8 + region.index);
      const alertR = radius + 2.5 + pulse * 5.5;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 24; i += 1) {
        const a = (i / 24) * Math.PI * 2;
        const p = project(wx + Math.cos(a) * alertR, PLATFORM_TOP + 0.4, wz + Math.sin(a) * alertR);
        if (!p) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.strokeStyle = `rgba(251, 113, 133, ${(0.24 + pulse * 0.42).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Selection glowing beacon ring
    if (isSelected) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.5);
      const selR = radius + 4 + pulse * 3;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        const p = project(wx + Math.cos(a) * selR, PLATFORM_TOP + 0.8, wz + Math.sin(a) * selR);
        if (!p) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.55 + pulse * 0.35).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    const centerProj = project(wx, PLATFORM_TOP, wz);
    return { topPts, centerProj };
  }

  function buildPrismGeometry(basis, wx, wz, y0, height, hw, hd, angle) {
    const { project, posX, posY, posZ } = basis;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const local = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd]
    ];

    const worldPts = local.map(([lx, lz]) => ({
      x: wx + lx * cosA - lz * sinA,
      z: wz + lx * sinA + lz * cosA
    }));

    const y1 = y0 + height;
    const bot = worldPts.map(p => project(p.x, y0, p.z));
    const top = worldPts.map(p => project(p.x, y1, p.z));
    if (bot.some(p => !p) || top.some(p => !p)) return null;

    const visibleSides = [];
    for (let i = 0; i < 4; i += 1) {
      const next = (i + 1) % 4;
      const p1 = worldPts[i];
      const p2 = worldPts[next];
      const ex = p2.x - p1.x;
      const ez = p2.z - p1.z;
      const midX = (p1.x + p2.x) * 0.5;
      const midZ = (p1.z + p2.z) * 0.5;
      let nx = ez;
      let nz = -ex;
      if (nx * (midX - wx) + nz * (midZ - wz) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const len = Math.hypot(nx, nz) || 1;
      nx /= len;
      nz /= len;
      if (nx * (posX - midX) + nz * (posZ - midZ) > 0) {
        const sun = clamp(nx * LIGHT_DIR.x + nz * LIGHT_DIR.z, -1, 1);
        visibleSides.push({
          idx: i,
          next,
          quad: [top[i], top[next], bot[next], bot[i]],
          sun
        });
      }
    }

    const centerProj = project(wx, y0 + height * 0.5, wz);
    const roofCenter = project(wx, y1, wz);
    if (!centerProj || !roofCenter) return null;

    return {
      bot,
      top,
      visibleSides,
      showTop: posY > y1 - 2,
      centerProj,
      roofCenter,
      depth: centerProj.z
    };
  }

  function drawFirmPrism(basis, item) {
    const { firm, geom, isSelected, isHovered } = item;
    const { project } = basis;
    const alive = firm.alive !== false;
    const baseRgb = alive
      ? parseHexColor(firm.sectorColor, { r: 120, g: 166, b: 219 })
      : { r: 45, g: 51, b: 64 };

    const profit = Number(firm.profit ?? 0);
    const automation = Number(firm.automation ?? 0);
    const striking = Boolean(firm.striking);
    const alarmed = alive && (striking || profit < 0);

    // Pulsing base aura for alarm or selection
    if (alarmed || isSelected || isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * (striking ? 7.5 : 4.2) + hashId(firm.id) * 6.28);
      const auraR = Math.max(item.hw, item.hd) * (isSelected ? 2.25 : 1.75) + pulse * 1.8;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const p = project(item.wx + Math.cos(a) * auraR, PLATFORM_TOP + 0.35, item.wz + Math.sin(a) * auraR);
        if (!p) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      if (isSelected) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.72 + pulse * 0.25).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (isHovered) {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (alarmed) {
        ctx.strokeStyle = striking
          ? `rgba(244, 63, 94, ${(0.42 + pulse * 0.5).toFixed(3)})`
          : `rgba(251, 113, 133, ${(0.28 + pulse * 0.36).toFixed(3)})`;
        ctx.lineWidth = striking ? 2.1 : 1.5;
        ctx.stroke();
      }
    }

    // Side faces (shaded by directional light)
    const hitFaces = [];
    for (let s = 0; s < geom.visibleSides.length; s += 1) {
      const side = geom.visibleSides[s];
      hitFaces.push(side.quad);
      const shadeFactor = alive
        ? (0.56 + (side.sun + 1) * 0.26)
        : (0.48 + (side.sun + 1) * 0.14);
      const edgeStroke = isSelected
        ? 'rgba(255, 255, 255, 0.72)'
        : alive
          ? shadeRgb(baseRgb, 0.36, 0.65)
          : 'rgba(15, 23, 42, 0.75)';
      drawPolygon(side.quad, shadeRgb(baseRgb, shadeFactor), edgeStroke, isSelected ? 1.25 : 0.75);

      // Architectural window floor strips on taller alive towers
      if (alive && item.height >= 16 && geom.centerProj.scale > 0.72) {
        const floors = Math.min(7, Math.floor(item.height / 6.5));
        const q = side.quad;
        ctx.strokeStyle = alarmed
          ? 'rgba(254, 205, 211, 0.30)'
          : 'rgba(241, 245, 249, 0.22)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        for (let f = 1; f <= floors; f += 1) {
          const t = f / (floors + 1);
          const lx1 = lerp(q[0].x, q[3].x, t);
          const ly1 = lerp(q[0].y, q[3].y, t);
          const lx2 = lerp(q[1].x, q[2].x, t);
          const ly2 = lerp(q[1].y, q[2].y, t);
          ctx.moveTo(lerp(lx1, lx2, 0.14), lerp(ly1, ly2, 0.14));
          ctx.lineTo(lerp(lx1, lx2, 0.86), lerp(ly1, ly2, 0.86));
        }
        ctx.stroke();
      }
    }

    // Roof cap
    if (geom.showTop) {
      hitFaces.push(geom.top);
      let roofFill = alive ? shadeRgb(baseRgb, 1.18) : 'rgb(34, 39, 50)';
      let roofStroke = isSelected
        ? '#ffffff'
        : alive
          ? shadeRgb(baseRgb, 1.38, 0.85)
          : 'rgba(100, 116, 139, 0.35)';

      if (alive && profit > 0) {
        const glowRoof = mixRgb(baseRgb, { r: 236, g: 253, b: 245 }, 0.34);
        roofFill = rgbStr(glowRoof);
        roofStroke = isSelected ? '#ffffff' : 'rgba(236, 253, 245, 0.85)';
      } else if (alarmed) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * (striking ? 8 : 4.5));
        const warnRoof = mixRgb(baseRgb, { r: 251, g: 113, b: 133 }, 0.35 + pulse * 0.32);
        roofFill = rgbStr(warnRoof);
        roofStroke = isSelected ? '#ffffff' : 'rgba(251, 113, 133, 0.92)';
      }

      drawPolygon(geom.top, roofFill, roofStroke, isSelected ? 1.6 : 0.95);

      // Collapsed rubble scar for bankrupt firms
      if (!alive) {
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(geom.top[0].x, geom.top[0].y);
        ctx.lineTo(geom.top[2].x, geom.top[2].y);
        ctx.stroke();
      }
    }

    // Cyan automation spire / beacon when automation >= 28
    if (alive && automation >= 28) {
      const spireH = 7 + clamp((automation - 28) / 72, 0, 1) * 7.5;
      const tip = project(item.wx, PLATFORM_TOP + item.height + spireH, item.wz);
      if (tip) {
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
        ctx.lineWidth = Math.max(1, geom.roofCenter.scale * 1.15);
        ctx.beginPath();
        ctx.moveTo(geom.roofCenter.x, geom.roofCenter.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();

        const pulse = 0.65 + 0.35 * Math.sin(elapsed * 5.2 + hashId(firm.id) * 9);
        const orbR = Math.max(2.1, tip.scale * 2.2);
        ctx.fillStyle = `rgba(34, 211, 238, ${(0.24 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, orbR * 2.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#67e8f9';
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, orbR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Selected firm floating vertical diamond indicator
    if (isSelected) {
      const markerY = PLATFORM_TOP + item.height + (alive && automation >= 28 ? 20 : 12) + Math.sin(elapsed * 4.5) * 2;
      const mp = project(item.wx, markerY, item.wz);
      if (mp) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(mp.x, mp.y - 6);
        ctx.lineTo(mp.x + 4.5, mp.y);
        ctx.lineTo(mp.x, mp.y + 6);
        ctx.lineTo(mp.x - 4.5, mp.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Store tight screen-space bounds + polygons for exact 3D click picking
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 4; i += 1) {
      const pt = geom.top[i];
      const pb = geom.bot[i];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
      if (pb.x < minX) minX = pb.x;
      if (pb.x > maxX) maxX = pb.x;
      if (pb.y < minY) minY = pb.y;
      if (pb.y > maxY) maxY = pb.y;
    }

    firmHitList.push({
      id: firm.id,
      firm,
      depth: geom.depth,
      minX: minX - 3,
      maxX: maxX + 3,
      minY: minY - 4,
      maxY: maxY + 3,
      faces: hitFaces,
      cx: geom.roofCenter.x,
      cy: geom.roofCenter.y
    });
  }

  function drawHousingPrism(item) {
    const { geom, isPublic } = item;
    // Public/cooperative housing = emerald-teal; private/mortgaged = warm slate/amber
    const baseRgb = isPublic
      ? { r: 45, g: 204, b: 176 }
      : { r: 158, g: 138, b: 112 };

    for (let s = 0; s < geom.visibleSides.length; s += 1) {
      const side = geom.visibleSides[s];
      const shade = 0.52 + (side.sun + 1) * 0.22;
      drawPolygon(side.quad, shadeRgb(baseRgb, shade), shadeRgb(baseRgb, 0.34, 0.48), 0.65);
    }

    if (geom.showTop) {
      const topRgb = isPublic
        ? { r: 94, g: 234, b: 212 }
        : { r: 216, g: 180, b: 124 };
      drawPolygon(geom.top, rgbStr(topRgb, 0.92), shadeRgb(topRgb, 0.72, 0.55), 0.65);
    }
  }

  function getCitizenColor(citizen) {
    if (citizen.striking || citizen.status === 'unemployed') return '#fb7185';
    if (citizen.status === 'student') return '#38bdf8';
    if (citizen.status === 'retired') return '#a78bfa';
    const rawSat = Number(citizen.satisfaction ?? 0.65);
    const sat = rawSat > 1.5 ? rawSat / 100 : rawSat;
    return sat < 0.48 ? '#fbbf24' : '#34d399';
  }

  function drawCitizenDot(item) {
    const { proj, trailPts, color, isSelected, isHovered, citizen } = item;
    const coreR = clamp(proj.scale * (isSelected ? 2.7 : 1.75), isSelected ? 3.2 : 1.8, isSelected ? 6.2 : 4.2);

    // Soft motion light trail
    if (trailPts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(trailPts[0].x, trailPts[0].y);
      for (let i = 1; i < trailPts.length; i += 1) {
        ctx.lineTo(trailPts[i].x, trailPts[i].y);
      }
      ctx.strokeStyle = color;
      ctx.globalAlpha = isSelected ? 0.85 : 0.42;
      ctx.lineWidth = Math.max(1, coreR * 0.95);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Fast radial halo (no shadowBlur cost)
    ctx.fillStyle = color;
    ctx.globalAlpha = isSelected ? 0.35 : 0.22;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, coreR * 2.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, coreR, 0, Math.PI * 2);
    ctx.fill();

    // Bright specular center
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, Math.max(0.8, coreR * 0.42), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (isSelected || isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);
      ctx.strokeStyle = isSelected ? '#ffffff' : 'rgba(241, 245, 249, 0.78)';
      ctx.lineWidth = isSelected ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, coreR + 4.5 + (isSelected ? pulse * 2.5 : 0), 0, Math.PI * 2);
      ctx.stroke();
    }

    citizenHitList.push({
      id: citizen.id,
      citizen,
      x: proj.x,
      y: proj.y,
      radius: Math.max(6.5, coreR * 2.3),
      depth: proj.z
    });
  }

  function drawOffshoreWaterAndPrism(basis, external) {
    const { project } = basis;
    const { x: ox, z: oz } = OFFSHORE_POS;
    const tradeBal = Number(external?.tradeBalance ?? 0);
    const accent = tradeBal >= 0 ? '#34d399' : '#fbbf24';
    const accentRgb = parseHexColor(accent, { r: 52, g: 211, b: 153 });

    // Concentric animated water ripple rings
    const pulse = (elapsed * 0.55) % 1;
    const ringRadii = [12, 16 + pulse * 10];
    for (let rIdx = 0; rIdx < ringRadii.length; rIdx += 1) {
      const rr = ringRadii[rIdx];
      const alpha = rIdx === 0 ? 0.35 : (1 - pulse) * 0.38;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 20; i += 1) {
        const a = (i / 20) * Math.PI * 2;
        const p = project(ox + Math.cos(a) * rr, 0.5, oz + Math.sin(a) * rr);
        if (!p) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.strokeStyle = rgbStr(accentRgb, alpha);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Offshore buoy prism
    const geom = buildPrismGeometry(basis, ox, oz, 0.5, 16, 6.2, 6.2, elapsed * 0.4);
    if (geom) {
      for (let s = 0; s < geom.visibleSides.length; s += 1) {
        const side = geom.visibleSides[s];
        const shade = 0.55 + (side.sun + 1) * 0.24;
        drawPolygon(side.quad, shadeRgb({ r: 28, g: 46, b: 74 }, shade), rgbStr(accentRgb, 0.55), 0.9);
      }
      if (geom.showTop) {
        drawPolygon(geom.top, rgbStr(accentRgb, 0.85), '#ffffff', 1);
      }

      // Beacon spire
      const tip = project(ox, 27, oz);
      if (tip) {
        ctx.strokeStyle = rgbStr(accentRgb, 0.85);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(geom.roofCenter.x, geom.roofCenter.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();

        ctx.fillStyle = rgbStr(accentRgb, 0.25);
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 7.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawOffshoreBadge(basis, external) {
    const { project } = basis;
    const { x: ox, z: oz } = OFFSHORE_POS;
    const tradeBal = Number(external?.tradeBalance ?? 0);
    const accent = tradeBal >= 0 ? '#34d399' : '#fbbf24';
    const accentRgb = parseHexColor(accent, { r: 52, g: 211, b: 153 });

    // Floating glass badge: EXTERIOR · FX
    const labelAnchor = project(ox, 35, oz);
    if (labelAnchor) {
      const fxText = Number(external?.fxRate ?? 1).toFixed(2);
      const label = `EXTERIOR · FX ${fxText}`;
      ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
      const tw = ctx.measureText(label).width;
      const bw = tw + 18;
      const bh = 22;
      const bx = labelAnchor.x - bw * 0.5;
      const by = labelAnchor.y - bh * 0.5;

      roundRectPath(ctx, bx, by, bw, bh, 7);
      ctx.fillStyle = 'rgba(10, 16, 28, 0.86)';
      ctx.fill();
      ctx.strokeStyle = rgbStr(accentRgb, 0.55);
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, labelAnchor.x, labelAnchor.y + 0.5);
    }
  }

  function draw3DParabolicArc(basis, p0, p1, apexY, color, width, alpha, dashed, packetDir, packetCount, phaseSpeed) {
    const { project } = basis;
    const mx = (p0.x + p1.x) * 0.5;
    const mz = (p0.z + p1.z) * 0.5;
    const steps = 22;

    ctx.save();
    if (dashed) ctx.setLineDash([5, 5]);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const u = 1 - t;
      const wx = u * u * p0.x + 2 * u * t * mx + t * t * p1.x;
      const wy = u * u * p0.y + 2 * u * t * apexY + t * t * p1.y;
      const wz = u * u * p0.z + 2 * u * t * mz + t * t * p1.z;
      const proj = project(wx, wy, wz);
      if (!proj) continue;
      if (!started) {
        ctx.moveTo(proj.x, proj.y);
        started = true;
      } else {
        ctx.lineTo(proj.x, proj.y);
      }
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();

    // Animated glowing packets along the 3D bezier arc
    if (packetCount > 0) {
      for (let d = 0; d < packetCount; d += 1) {
        const rawT = (elapsed * phaseSpeed + d / packetCount) % 1;
        const t = packetDir >= 0 ? rawT : (1 - rawT);
        const u = 1 - t;
        const wx = u * u * p0.x + 2 * u * t * mx + t * t * p1.x;
        const wy = u * u * p0.y + 2 * u * t * apexY + t * t * p1.y;
        const wz = u * u * p0.z + 2 * u * t * mz + t * t * p1.z;
        const proj = project(wx, wy, wz);
        if (!proj) continue;
        const r = clamp(proj.scale * 2.4, 2.0, 4.6);

        ctx.fillStyle = color;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.96;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawTradeAndMigrationArcs(basis, cities, cityByIndex, external) {
    const accentColor = systemMeta?.color || '#34d399';

    let maxTrade = 1;
    for (let i = 0; i < cities.length; i += 1) {
      const outs = cities[i].region.tradeOut || [];
      for (let j = 0; j < outs.length; j += 1) {
        if (outs[j] > maxTrade) maxTrade = outs[j];
      }
    }

    for (let i = 0; i < TRADE_ROUTES.length; i += 1) {
      const [aIdx, bIdx] = TRADE_ROUTES[i];
      const ca = cityByIndex.get(aIdx) || cities[aIdx];
      const cb = cityByIndex.get(bIdx) || cities[bIdx];
      if (!ca || !cb) continue;

      const tradeAB = Number(ca.region.tradeOut?.[bIdx] || 0);
      const tradeBA = Number(cb.region.tradeOut?.[aIdx] || 0);
      const totalTrade = tradeAB + tradeBA;
      const strength = clamp(totalTrade / maxTrade, 0, 1);

      const p0 = { x: ca.wx, y: PLATFORM_TOP + 3, z: ca.wz };
      const p1 = { x: cb.wx, y: PLATFORM_TOP + 3, z: cb.wz };
      const dist = Math.hypot(cb.wx - ca.wx, cb.wz - ca.wz);
      const tradeApex = PLATFORM_TOP + 22 + dist * 0.16 + strength * 26;

      draw3DParabolicArc(
        basis,
        p0,
        p1,
        tradeApex,
        accentColor,
        1.0 + strength * 1.9,
        0.14 + strength * 0.34,
        false,
        tradeAB >= tradeBA ? 1 : -1,
        totalTrade > 8 ? Math.max(1, Math.min(3, Math.ceil(strength * 2.5))) : 0,
        0.24 + strength * 0.12
      );

      // Migration arc (sky blue)
      const migAB = Number(ca.region.migrationOut?.[bIdx] || 0);
      const migBA = Number(cb.region.migrationOut?.[aIdx] || 0);
      const totalMig = migAB + migBA;
      if (totalMig > 0) {
        const migStrength = clamp(totalMig / 8, 0.2, 1);
        const migApex = tradeApex + 16 + migStrength * 14;
        draw3DParabolicArc(
          basis,
          p0,
          p1,
          migApex,
          '#38bdf8',
          1.25 + migStrength * 0.9,
          0.32 + migStrength * 0.35,
          false,
          migAB >= migBA ? 1 : -1,
          Math.min(2, Math.max(1, Math.ceil(migStrength * 2))),
          0.32
        );
      }
    }

    // Sea lane from Region 3 (Costa/Puerto) to Offshore Exterior beacon
    const portCity = cityByIndex.get(3) || cities.find(c => c.region.isPort) || cities[3];
    if (portCity) {
      const tradeBal = Number(external?.tradeBalance ?? 0);
      const exp = Number(external?.exports ?? 0);
      const imp = Number(external?.imports ?? 0);
      const seaColor = tradeBal >= 0 ? '#34d399' : '#fbbf24';
      draw3DParabolicArc(
        basis,
        { x: portCity.wx, y: PLATFORM_TOP + 2, z: portCity.wz },
        { x: OFFSHORE_POS.x, y: 12, z: OFFSHORE_POS.z },
        46,
        seaColor,
        1.75,
        0.52,
        true,
        exp >= imp ? 1 : -1,
        2,
        0.26
      );
    }
  }

  function drawCityNameplates(basis, cities) {
    const { project, posX, posZ } = basis;
    const plates = [];

    for (let i = 0; i < cities.length; i += 1) {
      const city = cities[i];
      const { region, wx, wz, radius } = city;
      // Anchor at camera-facing front rim of city platform so skyscrapers never cover it
      const vx = posX - wx;
      const vz = posZ - wz;
      const vLen = Math.hypot(vx, vz) || 1;
      const ax = wx + (vx / vLen) * (radius + 6);
      const az = wz + (vz / vLen) * (radius + 6);
      const anchor = project(ax, PLATFORM_TOP + 1, az);
      if (!anchor) continue;
      plates.push({ city, anchor, depth: anchor.z });
    }

    // Sort back-to-front so nearer city plates appear cleanly on top
    plates.sort((a, b) => b.depth - a.depth);

    for (let i = 0; i < plates.length; i += 1) {
      const { city, anchor } = plates[i];
      const r = city.region;
      const isSelected = selectedEntity?.type === 'region' && selectedEntity.index === r.index;
      const isHovered = hoveredEntity?.type === 'region' && hoveredEntity.index === r.index;

      const title = r.short || r.name || `Región ${r.index + 1}`;
      const pop = Math.round(Number(r.population || 0));
      const firms = Math.round(Number(r.activeFirms || 0));
      const unemp = Number(r.unemployment || 0).toFixed(0);
      const sub = `${pop} hab · ${firms} emp · ${unemp}%`;

      ctx.font = '700 11.5px "Plus Jakarta Sans", -apple-system, sans-serif';
      const titleW = ctx.measureText(title).width;
      ctx.font = '600 9.5px "JetBrains Mono", Consolas, monospace';
      const subW = ctx.measureText(sub).width;

      const pillW = Math.max(titleW + 26, subW + 18, 104);
      const pillH = 34;
      const px = anchor.x - pillW * 0.5;
      const py = anchor.y + 4;

      roundRectPath(ctx, px, py, pillW, pillH, 9);
      ctx.fillStyle = isSelected ? 'rgba(18, 29, 49, 0.94)' : 'rgba(10, 16, 28, 0.84)';
      ctx.fill();
      ctx.strokeStyle = isSelected
        ? 'rgba(255, 255, 255, 0.72)'
        : isHovered
          ? 'rgba(255, 255, 255, 0.36)'
          : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.stroke();

      // City color dot
      ctx.fillStyle = r.color || '#78a6db';
      ctx.beginPath();
      ctx.arc(px + 11, py + 11.5, 3.3, 0, Math.PI * 2);
      ctx.fill();

      // Title
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11.5px "Plus Jakarta Sans", -apple-system, sans-serif';
      ctx.fillText(title, px + 19, py + 11.5);

      // Sub stats
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 9.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(sub, px + 10, py + 25);

      // Register plate rect as region hit target too
      regionHitList.push({
        index: r.index,
        plateRect: { x: px, y: py, w: pillW, h: pillH },
        depth: anchor.z
      });
    }
  }

  function drawHudOverlays() {
    // Bottom-left camera hint pill
    const hint = 'Arrastra para rotar 360° · Rueda para zoom · Clic en edificio o ciudad';
    ctx.font = '500 11px "Plus Jakarta Sans", -apple-system, sans-serif';
    const hw = ctx.measureText(hint).width + 22;
    const hh = 26;
    const hx = 14;
    const hy = viewH - hh - 12;

    roundRectPath(ctx, hx, hy, hw, hh, 8);
    ctx.fillStyle = 'rgba(9, 14, 24, 0.76)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#9aa7bd';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(hint, hx + 11, hy + hh * 0.5 + 0.5);

    // Subtle hover tooltip for firms or citizens
    if (isPointerInside && !isDragging && hoveredEntity && (hoveredEntity.type === 'firm' || hoveredEntity.type === 'citizen')) {
      let line1 = '';
      let line2 = '';
      let dotCol = '#34d399';
      if (hoveredEntity.type === 'firm' && hoveredEntity.data) {
        const f = hoveredEntity.data;
        dotCol = f.alive === false ? '#64748b' : (f.sectorColor || '#78a6db');
        line1 = f.name || `Empresa #${f.id}`;
        line2 = f.alive === false
          ? 'En quiebra reciente'
          : `${f.sector || 'Sector'} · ${Math.round(f.workers || 0)} empl · Auto ${Math.round(f.automation || 0)}%`;
      } else if (hoveredEntity.type === 'citizen' && hoveredEntity.data) {
        const c = hoveredEntity.data;
        dotCol = getCitizenColor(c);
        const statusLabel = c.striking
          ? 'En huelga'
          : c.status === 'employed'
            ? 'Empleado'
            : c.status === 'unemployed'
              ? 'Desempleado'
              : c.status === 'student'
                ? 'Estudiante'
                : c.status === 'retired'
                  ? 'Jubilado'
                  : (c.status || 'Ciudadano');
        const satRaw = Number(c.satisfaction ?? 0.6);
        const satPct = Math.round(satRaw > 1.5 ? satRaw : satRaw * 100);
        line1 = `Ciudadano #${c.id} · ${Math.round(c.age || 0)} años`;
        line2 = `${statusLabel} · Bienestar ${satPct}%`;
      }

      if (line1) {
        ctx.font = '700 11px "Plus Jakarta Sans", -apple-system, sans-serif';
        const w1 = ctx.measureText(line1).width;
        ctx.font = '600 9.5px "JetBrains Mono", Consolas, monospace';
        const w2 = ctx.measureText(line2).width;
        const tw = Math.max(w1 + 22, w2 + 16, 120);
        const th = 36;
        const tx = clamp(hoverX + 14, 10, viewW - tw - 10);
        const ty = clamp(hoverY - th - 12, 10, viewH - th - 10);

        roundRectPath(ctx, tx, ty, tw, th, 8);
        ctx.fillStyle = 'rgba(11, 17, 29, 0.92)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = dotCol;
        ctx.beginPath();
        ctx.arc(tx + 10, ty + 12, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 11px "Plus Jakarta Sans", -apple-system, sans-serif';
        ctx.fillText(line1, tx + 18, ty + 12);

        ctx.fillStyle = '#9aa7bd';
        ctx.font = '600 9.5px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(line2, tx + 10, ty + 26);
      }
    }
  }

  function getRegionsList() {
    if (Array.isArray(scene?.regions) && scene.regions.length > 0) {
      return scene.regions;
    }
    return makeDefaultRegions();
  }

  function renderFrame(dt) {
    if (!resizeCanvasIfNeeded()) return;

    // Smoothly lerp camera parameters
    const ease = 1 - Math.exp(-dt * 8.5);
    cam.yaw = lerp(cam.yaw, cam.targetYaw, ease);
    cam.pitch = lerp(cam.pitch, cam.targetPitch, ease);
    cam.zoom = lerp(cam.zoom, cam.targetZoom, ease);
    cam.tx = lerp(cam.tx, cam.goalX, ease);
    cam.ty = lerp(cam.ty, cam.goalY, ease);
    cam.tz = lerp(cam.tz, cam.goalZ, ease);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const smog = clamp(Number(scene?.smogLevel ?? 0.14), 0, 1);
    const rawClean = Number(scene?.cleanShare ?? 0.3);
    const clean = clamp(rawClean > 1.5 ? rawClean / 100 : rawClean, 0, 1);

    drawBackdrop(smog, clean);

    const basis = buildCameraBasis();
    drawTerrainSlab(basis, smog);

    // Prepare cities
    const rawRegions = getRegionsList();
    const totalPop = Math.max(1, rawRegions.reduce((s, r) => s + Number(r.population || 0), 0));
    const cities = rawRegions.map((r, idx) => {
      const pos = regionToWorld(r, idx);
      const popShare = Number(r.population || 0) / totalPop;
      const radius = 38 + popShare * 26;
      return {
        index: r.index ?? idx,
        region: r,
        wx: pos.x,
        wz: pos.z,
        radius
      };
    });
    const cityByIndex = new Map();
    for (let i = 0; i < cities.length; i += 1) {
      cityByIndex.set(cities[i].index, cities[i]);
    }

    // Reset per-frame picking tables
    firmHitList = [];
    citizenHitList = [];
    regionHitList = [];

    // Draw city platforms (sorted back-to-front so rim bevels overlap cleanly)
    const cityDrawOrder = cities
      .map(c => {
        const p = basis.project(c.wx, PLATFORM_TOP, c.wz);
        return { city: c, depth: p ? p.z : 9999 };
      })
      .sort((a, b) => b.depth - a.depth);

    for (let i = 0; i < cityDrawOrder.length; i += 1) {
      const c = cityDrawOrder[i].city;
      const isSelected = selectedEntity?.type === 'region' && selectedEntity.index === c.index;
      const geom = drawCityPlatform(basis, c, isSelected);
      if (geom) {
        regionHitList.push({
          index: c.index,
          poly: geom.topPts,
          depth: cityDrawOrder[i].depth
        });
      }
    }

    // Build all Z-sorted 3D renderables: firms, residential blocks, citizens
    const renderables = [];
    const firmPosMap = new Map();
    const heightEase = 1 - Math.exp(-dt * 6.0);

    // 1) Real Firm Buildings
    const firms = Array.isArray(scene?.firms) ? scene.firms : [];
    for (let i = 0; i < firms.length; i += 1) {
      const f = firms[i];
      const rIdx = Number.isInteger(f.regionIndex) ? f.regionIndex : (Number.isInteger(f.region) ? f.region : 0);
      const city = cityByIndex.get(rIdx) || cities[rIdx] || cities[0];
      if (!city) continue;

      const angle = Number.isFinite(f.slotAngle) ? f.slotAngle : (hashId(`fa-${f.id}`) * Math.PI * 2);
      const rawRad = Number.isFinite(f.slotRadius) ? f.slotRadius : 0.5;
      const normRad = rawRad > 1.5 ? clamp(rawRad / 50, 0.16, 0.92) : clamp(rawRad, 0.16, 0.92);
      const distFromCenter = 6 + normRad * (city.radius * 0.56);

      const wx = city.wx + Math.cos(angle) * distFromCenter;
      const wz = city.wz + Math.sin(angle) * distFromCenter;
      firmPosMap.set(f.id, { wx, wz, regionIndex: city.index });

      const alive = f.alive !== false;
      const cap = Math.max(0, Number(f.capacity || 0));
      const rev = Math.max(0, Number(f.revenue || 0));
      const workers = Math.max(0, Number(f.workers || 0));

      const targetH = alive
        ? clamp(9.5 + Math.log1p(cap * 0.55 + rev * 0.018) * 6.4, 10, 56)
        : 2.6 + hashId(`rb-${f.id}`) * 1.4;

      const prevH = firmHeightCache.has(f.id) ? firmHeightCache.get(f.id) : targetH;
      const smoothH = lerp(prevH, targetH, heightEase);
      firmHeightCache.set(f.id, smoothH);

      const foot = alive ? clamp(2.5 + Math.sqrt(workers + 2) * 0.44, 2.6, 5.1) : 3.2;
      const hw = foot;
      const hd = foot * (0.85 + hashId(`fd-${f.id}`) * 0.3);

      const geom = buildPrismGeometry(basis, wx, wz, PLATFORM_TOP, smoothH, hw, hd, angle);
      if (!geom) continue;

      renderables.push({
        kind: 'firm',
        depth: geom.depth,
        firm: f,
        wx,
        wz,
        hw,
        hd,
        height: smoothH,
        geom,
        isSelected: selectedEntity?.type === 'firm' && selectedEntity.id === f.id,
        isHovered: hoveredEntity?.type === 'firm' && hoveredEntity.id === f.id
      });
    }

    // 2) Residential Housing Blocks per city
    for (let cIdx = 0; cIdx < cities.length; cIdx += 1) {
      const city = cities[cIdx];
      const r = city.region;
      const totalHousing = Math.max(0, Number(r.housingStock || 0));
      if (totalHousing <= 0) continue;
      const publicHousing = clamp(Number(r.publicHousingStock || 0), 0, totalHousing);
      const publicShare = publicHousing / totalHousing;

      const blockCount = clamp(Math.round(7 + Math.sqrt(totalHousing) * 0.78), 7, 20);
      const publicBlocks = Math.round(blockCount * publicShare);
      const densityScale = clamp(totalHousing / Math.max(1, blockCount * 16), 0.55, 1.85);

      for (let b = 0; b < blockCount; b += 1) {
        const frac = b / blockCount;
        const angle = frac * Math.PI * 2 + cIdx * 0.47;
        const ringStagger = (b % 2 === 0 ? 0.78 : 0.88);
        const rad = city.radius * ringStagger;
        const wx = city.wx + Math.cos(angle) * rad;
        const wz = city.wz + Math.sin(angle) * rad;

        // Deterministic sector grouping for public/cooperative vs private blocks
        const isPublic = b < publicBlocks;
        const jitter = hashId(`hb-${cIdx}-${b}`);
        const height = clamp((4.8 + jitter * 3.6) * densityScale, 4.2, 13.5);
        const hw = 2.5 + jitter * 0.9;
        const hd = 1.9 + (1 - jitter) * 0.7;

        const geom = buildPrismGeometry(basis, wx, wz, PLATFORM_TOP, height, hw, hd, angle + Math.PI * 0.5);
        if (!geom) continue;

        renderables.push({
          kind: 'housing',
          depth: geom.depth,
          isPublic,
          geom
        });
      }
    }

    // 3) Real Animated Citizens
    const citizens = Array.isArray(scene?.citizens) ? scene.citizens : [];
    let selectedCitizenLink = null;
    for (let i = 0; i < citizens.length; i += 1) {
      const c = citizens[i];
      const rIdx = Number.isInteger(c.regionIndex) ? c.regionIndex : (Number.isInteger(c.region) ? c.region : 0);
      const city = cityByIndex.get(rIdx) || cities[rIdx] || cities[0];
      if (!city) continue;

      const hAngle = Number.isFinite(c.homeAngle) ? c.homeAngle : hashId(`ca-${c.id}`) * Math.PI * 2;
      const rawHR = Number.isFinite(c.homeRadius) ? c.homeRadius : 0.7;
      const normHR = rawHR > 1.5 ? clamp(rawHR / 50, 0.25, 0.95) : clamp(rawHR, 0.25, 0.95);
      const homeR = city.radius * (0.58 + normHR * 0.34);
      const hx = city.wx + Math.cos(hAngle) * homeR;
      const hz = city.wz + Math.sin(hAngle) * homeR;

      const seed = hashId(`cp-${c.id}`);
      const speed = 0.55 + seed * 0.55;
      const phase = seed * Math.PI * 2;
      const empPos = c.employerId != null ? firmPosMap.get(c.employerId) : null;

      let wx;
      let wy = PLATFORM_TOP + 1.1;
      let wz;
      const trailWorld = [];

      if (empPos) {
        const sameCity = empPos.regionIndex === city.index;
        const sampleAt = (timeVal) => {
          const t = 0.5 - 0.5 * Math.cos(timeVal * speed + phase);
          const u = 1 - t;
          // Gentle curved commute detour
          const perpX = -(empPos.wz - hz);
          const perpZ = empPos.wx - hx;
          const bend = (seed - 0.5) * 0.26;
          const mx = (hx + empPos.wx) * 0.5 + perpX * bend;
          const mz = (hz + empPos.wz) * 0.5 + perpZ * bend;
          return {
            x: u * u * hx + 2 * u * t * mx + t * t * empPos.wx,
            y: sameCity ? PLATFORM_TOP + 1.15 : PLATFORM_TOP + 1.15 + Math.sin(t * Math.PI) * 14,
            z: u * u * hz + 2 * u * t * mz + t * t * empPos.wz
          };
        };
        const cur = sampleAt(elapsed);
        wx = cur.x;
        wy = cur.y;
        wz = cur.z;
        trailWorld.push(sampleAt(elapsed - 0.16), sampleAt(elapsed - 0.08), cur);
      } else {
        // Local neighborhood stroll for students / retired / unemployed
        const loopR = 4.2 + seed * 4.5;
        const sampleLocal = (timeVal) => {
          const a = timeVal * speed * 0.85 + phase;
          return {
            x: hx + Math.cos(a) * loopR,
            y: PLATFORM_TOP + 1.1,
            z: hz + Math.sin(a) * loopR
          };
        };
        const cur = sampleLocal(elapsed);
        wx = cur.x;
        wy = cur.y;
        wz = cur.z;
        trailWorld.push(sampleLocal(elapsed - 0.22), sampleLocal(elapsed - 0.11), cur);
      }

      const proj = basis.project(wx, wy, wz);
      if (!proj) continue;

      const trailPts = [];
      for (let k = 0; k < trailWorld.length; k += 1) {
        const tp = basis.project(trailWorld[k].x, trailWorld[k].y, trailWorld[k].z);
        if (tp) trailPts.push(tp);
      }

      const isSelCitizen = selectedEntity?.type === 'citizen' && selectedEntity.id === c.id;
      if (isSelCitizen && empPos) {
        selectedCitizenLink = {
          from: { x: wx, y: wy, z: wz },
          to: { x: empPos.wx, y: PLATFORM_TOP + 12, z: empPos.wz },
          color: getCitizenColor(c)
        };
      }

      renderables.push({
        kind: 'citizen',
        depth: proj.z,
        citizen: c,
        proj,
        trailPts,
        color: getCitizenColor(c),
        isSelected: isSelCitizen,
        isHovered: hoveredEntity?.type === 'citizen' && hoveredEntity.id === c.id
      });
    }

    // Include offshore beacon prism in Z-sorted renderables for true 360° occlusion
    const offshoreProj = basis.project(OFFSHORE_POS.x, 8, OFFSHORE_POS.z);
    if (offshoreProj) {
      renderables.push({
        kind: 'offshore',
        depth: offshoreProj.z
      });
    }

    // Painter's algorithm Z-sort (back-to-front)
    renderables.sort((a, b) => b.depth - a.depth);

    for (let i = 0; i < renderables.length; i += 1) {
      const item = renderables[i];
      if (item.kind === 'housing') {
        drawHousingPrism(item);
      } else if (item.kind === 'firm') {
        drawFirmPrism(basis, item);
      } else if (item.kind === 'citizen') {
        drawCitizenDot(item);
      } else if (item.kind === 'offshore') {
        drawOffshoreWaterAndPrism(basis, scene?.external);
      }
    }

    // Selected citizen -> employer commute highlight beam
    if (selectedCitizenLink) {
      draw3DParabolicArc(
        basis,
        selectedCitizenLink.from,
        selectedCitizenLink.to,
        PLATFORM_TOP + 24,
        selectedCitizenLink.color,
        1.6,
        0.82,
        true,
        1,
        1,
        0.55
      );
    }

    // 4) Elevated 3D Parabolic Trade & Migration Arcs + Offshore Badge
    drawTradeAndMigrationArcs(basis, cities, cityByIndex, scene?.external);
    drawOffshoreBadge(basis, scene?.external);

    // 5) Floating City Nameplates
    drawCityNameplates(basis, cities);

    // 6) Bottom-left hint & subtle hover tooltip
    drawHudOverlays();

    ctx.restore();
  }

  function pickEntityAt(sx, sy) {
    // 1) Check firms front-to-back using exact face polygon hit testing
    let bestFirm = null;
    for (let i = 0; i < firmHitList.length; i += 1) {
      const f = firmHitList[i];
      if (sx < f.minX || sx > f.maxX || sy < f.minY || sy > f.maxY) continue;
      let hit = false;
      for (let p = 0; p < f.faces.length; p += 1) {
        if (pointInPoly(sx, sy, f.faces[p])) {
          hit = true;
          break;
        }
      }
      if (!hit && Math.hypot(sx - f.cx, sy - f.cy) <= 6) hit = true;
      if (hit && (!bestFirm || f.depth < bestFirm.depth)) {
        bestFirm = f;
      }
    }

    // 2) Check citizens (if closer to camera than bestFirm, or no firm hit)
    let bestCitizen = null;
    let bestCitizenDist = Infinity;
    for (let i = 0; i < citizenHitList.length; i += 1) {
      const c = citizenHitList[i];
      const d = Math.hypot(sx - c.x, sy - c.y);
      if (d <= c.radius) {
        if (!bestCitizen || c.depth < bestCitizen.depth - 8 || (Math.abs(c.depth - bestCitizen.depth) <= 8 && d < bestCitizenDist)) {
          bestCitizen = c;
          bestCitizenDist = d;
        }
      }
    }

    if (bestCitizen && (!bestFirm || bestCitizen.depth < bestFirm.depth - 4)) {
      return { type: 'citizen', id: bestCitizen.id, data: bestCitizen.citizen };
    }
    if (bestFirm) {
      return { type: 'firm', id: bestFirm.id, data: bestFirm.firm };
    }
    if (bestCitizen) {
      return { type: 'citizen', id: bestCitizen.id, data: bestCitizen.citizen };
    }

    // 3) Check city nameplates first, then city platforms
    let bestRegion = null;
    for (let i = 0; i < regionHitList.length; i += 1) {
      const r = regionHitList[i];
      if (r.plateRect) {
        const pr = r.plateRect;
        if (sx >= pr.x && sx <= pr.x + pr.w && sy >= pr.y && sy <= pr.y + pr.h) {
          if (!bestRegion || r.depth < bestRegion.depth) bestRegion = r;
        }
      }
    }
    if (bestRegion) {
      return { type: 'region', index: bestRegion.index };
    }

    for (let i = 0; i < regionHitList.length; i += 1) {
      const r = regionHitList[i];
      if (r.poly && pointInPoly(sx, sy, r.poly)) {
        if (!bestRegion || r.depth < bestRegion.depth) bestRegion = r;
      }
    }
    if (bestRegion) {
      return { type: 'region', index: bestRegion.index };
    }

    return null;
  }

  function updateCursor() {
    if (isDragging) {
      canvas.style.cursor = 'grabbing';
    } else if (hoveredEntity) {
      canvas.style.cursor = 'pointer';
    } else {
      canvas.style.cursor = 'grab';
    }
  }

  function getLocalCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }

  // Mouse handlers
  function onMouseDown(e) {
    if (e.button !== 0) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragTravel = 0;
    pointerDownTime = performance.now();
    updateCursor();
  }

  function onMouseMove(e) {
    const pt = getLocalCoords(e.clientX, e.clientY);
    hoverX = pt.x;
    hoverY = pt.y;

    if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      dragTravel += Math.hypot(dx, dy);

      cam.targetYaw -= dx * 0.0068;
      cam.targetPitch = clamp(cam.targetPitch + dy * 0.0056, MIN_PITCH, MAX_PITCH);
      return;
    }

    if (isPointerInside) {
      hoveredEntity = pickEntityAt(pt.x, pt.y);
      updateCursor();
    }
  }

  function onMouseUp(e) {
    if (!isDragging) return;
    isDragging = false;
    const elapsedDown = performance.now() - pointerDownTime;
    const totalDisp = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);

    if (dragTravel < 7 && totalDisp < 7 && elapsedDown < 500) {
      const pt = getLocalCoords(e.clientX, e.clientY);
      const hit = pickEntityAt(pt.x, pt.y);
      if (typeof callbacks.onSelectEntity === 'function') {
        if (!hit) {
          callbacks.onSelectEntity(null);
        } else if (hit.type === 'firm') {
          callbacks.onSelectEntity({ type: 'firm', id: hit.id });
        } else if (hit.type === 'citizen') {
          callbacks.onSelectEntity({ type: 'citizen', id: hit.id });
        } else if (hit.type === 'region') {
          callbacks.onSelectEntity({ type: 'region', index: hit.index });
        }
      }
    }
    updateCursor();
  }

  function onMouseEnter() {
    isPointerInside = true;
    updateCursor();
  }

  function onMouseLeave() {
    isPointerInside = false;
    hoveredEntity = null;
    if (!isDragging) canvas.style.cursor = 'default';
  }

  function onWheel(e) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.11 : 0.90;
    cam.targetZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
  }

  // Touch handlers (1-finger orbit & tap pick, 2-finger pinch zoom)
  function onTouchStart(e) {
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    if (activeTouches.size === 1) {
      const t = e.touches[0];
      isDragging = true;
      dragStartX = t.clientX;
      dragStartY = t.clientY;
      lastPointerX = t.clientX;
      lastPointerY = t.clientY;
      dragTravel = 0;
      pointerDownTime = performance.now();
    } else if (activeTouches.size >= 2) {
      isDragging = false;
      const pts = Array.from(activeTouches.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  }

  function onTouchMove(e) {
    if (activeTouches.size > 0) e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    if (activeTouches.size === 1 && isDragging) {
      const t = e.touches[0];
      const dx = t.clientX - lastPointerX;
      const dy = t.clientY - lastPointerY;
      lastPointerX = t.clientX;
      lastPointerY = t.clientY;
      dragTravel += Math.hypot(dx, dy);

      cam.targetYaw -= dx * 0.0072;
      cam.targetPitch = clamp(cam.targetPitch + dy * 0.0058, MIN_PITCH, MAX_PITCH);
    } else if (activeTouches.size >= 2) {
      const pts = Array.from(activeTouches.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist > 10 && dist > 10) {
        const factor = dist / lastPinchDist;
        cam.targetZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
      }
      lastPinchDist = dist;
    }
  }

  function onTouchEnd(e) {
    const wasSingle = activeTouches.size === 1 && isDragging;
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      if (wasSingle && dragTravel < 10 && (performance.now() - pointerDownTime) < 480) {
        const pt = getLocalCoords(t.clientX, t.clientY);
        const hit = pickEntityAt(pt.x, pt.y);
        if (typeof callbacks.onSelectEntity === 'function') {
          if (!hit) callbacks.onSelectEntity(null);
          else if (hit.type === 'firm') callbacks.onSelectEntity({ type: 'firm', id: hit.id });
          else if (hit.type === 'citizen') callbacks.onSelectEntity({ type: 'citizen', id: hit.id });
          else if (hit.type === 'region') callbacks.onSelectEntity({ type: 'region', index: hit.index });
        }
      }
      activeTouches.delete(t.identifier);
    }
    if (activeTouches.size === 0) {
      isDragging = false;
      lastPinchDist = 0;
    }
  }

  function onWindowResize() {
    resizeCanvasIfNeeded();
  }

  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mouseenter', onMouseEnter);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd);
  canvas.addEventListener('touchcancel', onTouchEnd);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('resize', onWindowResize);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      resizeCanvasIfNeeded();
    });
    resizeObserver.observe(canvas);
  }

  function tick(ts) {
    if (destroyed) return;
    const dt = clamp((ts - lastTs) / 1000, 0.001, 0.05);
    lastTs = ts;
    elapsed += dt;
    renderFrame(dt);
    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return {
    setScene(visualScene, nextSystemMeta, nextSelectedEntity) {
      scene = visualScene || null;
      if (nextSystemMeta !== undefined) systemMeta = nextSystemMeta;
      if (nextSelectedEntity !== undefined) selectedEntity = nextSelectedEntity;
    },

    focusCity(regionIndex) {
      if (regionIndex === null || regionIndex === undefined) {
        cam.goalX = 0;
        cam.goalY = 6;
        cam.goalZ = 0;
        cam.targetZoom = DEFAULT_ZOOM;
        return;
      }
      const regions = getRegionsList();
      const targetRegion = regions.find(r => r.index === regionIndex) || regions[regionIndex] || REGIONS[regionIndex];
      if (!targetRegion) return;
      const pos = regionToWorld(targetRegion, regionIndex);
      cam.goalX = pos.x;
      cam.goalY = 10;
      cam.goalZ = pos.z;
      cam.targetZoom = clamp(Math.max(cam.targetZoom, 1.85), MIN_ZOOM, 2.35);
    },

    resetCamera() {
      cam.targetYaw = DEFAULT_YAW;
      cam.targetPitch = DEFAULT_PITCH;
      cam.targetZoom = DEFAULT_ZOOM;
      cam.goalX = 0;
      cam.goalY = 6;
      cam.goalZ = 0;
    },

    setZoom(factor) {
      if (!Number.isFinite(factor) || factor <= 0) return;
      cam.targetZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    },

    rotateBy(dYaw, dPitch) {
      if (Number.isFinite(dYaw)) cam.targetYaw += dYaw;
      if (Number.isFinite(dPitch)) cam.targetPitch = clamp(cam.targetPitch + dPitch, MIN_PITCH, MAX_PITCH);
    },

    destroy() {
      destroyed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('mouseenter', onMouseEnter);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('resize', onWindowResize);
      firmHeightCache.clear();
    }
  };
}
