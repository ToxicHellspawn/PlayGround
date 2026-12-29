// ---------------------------------------------------------------------------
// LONGSHOT — procedural valley renderer. Canvas 2D, zero external assets.
// Scenes are drawn from real world coordinates (metres) so scope magnification
// and sway are true optical projections rather than a scaled background image.
// ---------------------------------------------------------------------------
import { OPTICS } from './data.js';
import { groundAt, windComponents } from './ballistics.js';
import { lighten, darken } from './rifleArt.js';

export const HIP_FOV_DEG = 54;
export const SCOPE_LENS_FOV_AT_1X = 30; // lens diameter shows 30°/zoom
const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

export function lensGeometry(W, H) {
  return { cx: W / 2, cy: H / 2, R: Math.min(W, H) * 0.438 };
}
export function scopeFocal(W, H, zoom) {
  const { R } = lensGeometry(W, H);
  return R / Math.tan((SCOPE_LENS_FOV_AT_1X / zoom / 2) * RAD);
}
export function scopeFovDeg(W, H, zoom) {
  const f = scopeFocal(W, H, zoom);
  return (2 * Math.atan((W / 2) / f)) / RAD;
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexToRgb(hex) {
  let h = String(hex || '#000').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
function rgbCss(r, g, b, a = 1) {
  return a >= 1 ? `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})` : `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}
export function mixColor(a, b, t, alpha = 1) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbCss(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, alpha);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function ridgeNoise(x) {
  // smooth ridged pseudo-noise in [0,1]
  const s = Math.sin(x) * 0.58 + Math.sin(x * 2.07 + 1.3) * 0.28 + Math.sin(x * 4.13 + 0.7) * 0.14;
  return 1 - Math.abs(s);
}
function fbmLow(x) {
  return Math.sin(x) * 0.5 + Math.sin(x * 2.11 + 1.7) * 0.28 + Math.sin(x * 4.27 + 0.4) * 0.14 + Math.sin(x * 8.3 + 2.1) * 0.08;
}

/** Deterministic target position at time t (targets patrol on a sine path). */
export function targetXAt(def, t) {
  if (!def.move) return def.x;
  const { amp, speed, phase } = def.move;
  return def.x + amp * Math.sin(phase + (speed / Math.max(0.2, amp)) * t);
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------
export class WorldScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.W = 1280; this.H = 720; this.dpr = 1;
    this.worlds = new Map();
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(320, Math.round(rect.width || window.innerWidth));
    const H = Math.max(240, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
  }

  ensureWorld(mission, theme) {
    const key = `${mission.id}:${theme.name}`;
    if (!this.worlds.has(key)) this.worlds.set(key, buildWorld(mission, theme));
    return this.worlds.get(key);
  }

  /**
   * rs: {
   *   mode: 'menu' | 'play', theme, mission, config, model, cam,
   *   targets, missionTime, animTime, windAt(z, missionTime),
   *   rangedTargetId, showLabels, particles, hip
   * }
   */
  render(rs) {
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const theme = rs.theme;
    const cam = rs.cam;
    const world = this.ensureWorld(rs.mission, theme);
    const lens = lensGeometry(W, H);

    if (cam.scope) {
      ctx.fillStyle = '#030505';
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.arc(lens.cx, lens.cy, lens.R, 0, TAU); ctx.clip();
      this.drawScene(rs, cam, world);
      this.drawLensGlow(rs, cam, lens);
      ctx.restore();
      this.drawScopeRing(rs, cam, lens);
      // reticle & particles clipped to lens
      ctx.save();
      ctx.beginPath(); ctx.arc(lens.cx, lens.cy, lens.R, 0, TAU); ctx.clip();
      this.drawParticles(rs);
      ctx.restore();
      this.drawReticle(rs, cam, lens);
      ctx.save();
      ctx.beginPath(); ctx.arc(lens.cx, lens.cy, lens.R, 0, TAU); ctx.clip();
      this.drawTargetLabels(rs, cam, true);
      ctx.restore();
      this.drawScopeHud(rs, cam, lens);
    } else {
      this.drawScene(rs, cam, world);
      if (rs.mode === 'play') {
        this.drawParticles(rs);
        this.drawTargetLabels(rs, cam, false);
        this.drawHipOverlay(rs, cam, lens);
      }
    }
    // film grain-ish vignette (cheap, deterministic)
    this.drawVignette(rs, lens, cam.scope);
  }

  // ------------------------------------------------------------------ scene
  drawScene(rs, cam, world) {
    const ctx = this.ctx, W = this.W, H = this.H, theme = rs.theme;
    const halfFov = Math.atan((W / 2) / cam.f) + 0.045;
    const yawL = cam.yaw - halfFov, yawR = cam.yaw + halfFov;

    // --- sky gradient in true elevation space
    const yTop = this.projAng(cam, cam.yaw, 22 * RAD).y;
    const yHor = this.projAng(cam, cam.yaw, 0).y;
    const sky = ctx.createLinearGradient(0, yTop, 0, Math.max(yHor, yTop + 10));
    sky.addColorStop(0, theme.sky[0]);
    sky.addColorStop(0.55, theme.sky[1]);
    sky.addColorStop(1, theme.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // --- sun glow + disc (true angular size)
    const sunAz = theme.sun.az * RAD, sunEl = theme.sun.el * RAD;
    const sp = this.projAng(cam, sunAz, sunEl);
    const sunRadPx = 0.0048 * cam.f;
    const glowRadPx = Math.max(sunRadPx * 12, 0.09 * cam.f);
    if (sp.x > -glowRadPx * 1.6 && sp.x < W + glowRadPx * 1.6 && sp.y > -glowRadPx * 1.6 && sp.y < H + glowRadPx * 1.6) {
      const g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowRadPx);
      g.addColorStop(0, theme.sun.glow);
      g.addColorStop(0.35, theme.sun.glow.replace(/[\d.]+\)$/, '0.12)'));
      g.addColorStop(1, 'rgba(255,200,150,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sp.x - glowRadPx, sp.y - glowRadPx, glowRadPx * 2, glowRadPx * 2);
      if (cam.f < 5000) {
        const cg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sunRadPx * 1.9);
        cg.addColorStop(0, '#fffdf2'); cg.addColorStop(0.55, theme.sun.color); cg.addColorStop(1, 'rgba(255,220,170,0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, sunRadPx * 1.9, 0, TAU); ctx.fill();
      }
    }

    // --- clouds (soft, slow)
    if (theme.cloudAmt > 0.05) this.drawClouds(rs, cam, world);

    // --- far mountains
    this.drawFarMountains(rs, cam, world, yawL, yawR);
    // --- mid foothills
    this.drawMidHills(rs, cam, world, yawL, yawR);

    // --- ground base
    const groundAngle = Math.atan(groundAt(3600) / 3600);
    const yGround = this.projAng(cam, cam.yaw, groundAngle).y;
    const gH = Math.max(40, H - yGround);
    const gg = ctx.createLinearGradient(0, yGround, 0, H);
    gg.addColorStop(0, mixColor(theme.groundFar, theme.haze, 0.5));
    gg.addColorStop(0.16, theme.groundFar);
    gg.addColorStop(0.52, theme.groundMid);
    gg.addColorStop(1, darken(theme.groundNear, 18));
    ctx.fillStyle = gg;
    ctx.fillRect(0, yGround - 1, W, H - yGround + 2);

    // --- fields & textures
    this.drawFields(rs, cam, world);

    // --- ground haze near far edge
    const hz = ctx.createLinearGradient(0, yGround, 0, yGround + gH * 0.22);
    hz.addColorStop(0, mixColor(theme.haze, theme.groundFar, 0.3, 0.88));
    hz.addColorStop(0.45, mixColor(theme.haze, theme.groundFar, 0.7, 0.35));
    hz.addColorStop(1, 'rgba(255,255,255,0)');
    void hz;

    // --- static world + targets, painter-sorted far → near
    this.drawWorldObjects(rs, cam, world);

    // --- warm light wash from the sun direction
    const wash = ctx.createLinearGradient(0, 0, W, H);
    const sunSide = theme.sun.az < 0 ? 0 : 1;
    wash.addColorStop(0, sunSide === 0 ? 'rgba(255,190,130,0.10)' : 'rgba(255,255,255,0)');
    wash.addColorStop(0.55, 'rgba(255,255,255,0)');
    wash.addColorStop(1, sunSide === 1 ? 'rgba(255,190,130,0.08)' : 'rgba(20,30,50,0.06)');
    ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);
  }

  drawClouds(rs, cam, world) {
    const ctx = this.ctx, theme = rs.theme;
    const t = rs.animTime || 0;
    for (const c of world.clouds) {
      const az = c.az + t * 0.0009 * (0.5 + c.el * 0.05);
      const el = c.el * RAD;
      const p = this.projAng(cam, az, el);
      const wPx = c.w * cam.f;
      const hPx = c.h * cam.f;
      if (p.x + wPx * 1.6 < 0 || p.x - wPx * 1.6 > this.W || p.y + hPx * 2 < 0 || p.y - hPx * 2 > this.H) continue;
      if (cam.f > 6000) continue;
      ctx.save();
      ctx.globalAlpha = c.opacity * theme.cloudAmt;
      // layered soft ellipses
      for (let layer = 0; layer < 3; layer++) {
        const scale = 1 - layer * 0.24;
        ctx.fillStyle = theme.cloud + (0.18 + layer * 0.14) + ')';
        for (const puff of c.puffs) {
          const px = p.x + puff.x * wPx * 1.45 * scale;
          const py = p.y + puff.y * hPx * 1.2 + layer * hPx * 0.12;
          const rx = puff.r * wPx * scale;
          const ry = rx * 0.42;
          ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, TAU); ctx.fill();
        }
      }
      // warm underside
      ctx.globalAlpha = c.opacity * 0.4 * theme.cloudAmt;
      ctx.fillStyle = mixColor(theme.sky[2], theme.sun.color, 0.45, 1);
      ctx.beginPath(); ctx.ellipse(p.x, p.y + hPx * 0.55, wPx * 0.68, hPx * 0.16, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  drawFarMountains(rs, cam, world, yawL, yawR) {
    const ctx = this.ctx, W = this.W, H = this.H, theme = rs.theme, seed = world.seed;
    const n = 230;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const az = lerp(yawL, yawR, i / n);
      const deg = az / RAD;
      const h = 1.45 + 3.35 * ridgeNoise(deg * 0.21 + seed * 0.00031)
        + 0.95 * ridgeNoise(deg * 0.57 + seed * 0.00077)
        + 0.28 * ridgeNoise(deg * 1.53 + seed * 0.0013);
      pts.push({ az, el: h * RAD, deg, h });
    }
    // base color gradient (haze at foot, rock at peaks)
    let minY = H, maxY = 0;
    const scr = pts.map((p) => { const q = this.projAng(cam, p.az, p.el); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); return { x: q.x, y: q.y, h: p.h, az: p.az }; });
    const grad = ctx.createLinearGradient(0, minY, 0, H * 0.75);
    grad.addColorStop(0, mixColor(theme.farRock, theme.farLight, 0.22));
    grad.addColorStop(0.35, theme.farRock);
    grad.addColorStop(0.72, mixColor(theme.farRock, theme.haze, 0.62));
    grad.addColorStop(1, mixColor(theme.haze, theme.farRock, 0.15));
    ctx.beginPath();
    ctx.moveTo(scr[0].x, H + 10);
    for (const p of scr) ctx.lineTo(p.x, p.y);
    ctx.lineTo(scr[n].x, H + 10); ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();
    // sun-facing warm facet on left-facing slopes
    ctx.save(); ctx.clip();
    for (let i = 1; i < n; i++) {
      const a = scr[i - 1], b = scr[i];
      if (b.h > a.h) {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x, a.y + 120); ctx.closePath();
        ctx.fillStyle = mixColor(theme.farLight, theme.sun.color, 0.34, 0.24); ctx.fill();
      }
    }
    ctx.restore();
    // snow caps above snow line
    if (theme.snowCap > 0.05) {
      const snowLine = theme.snowLine;
      // small snow jag offset per az for natural uneven snowline
      const step = 4;
      for (let i = 0; i < n; i += step) {
        const j = Math.min(n, i + step);
        const a = scr[i], b = scr[j];
        if (a.h <= snowLine && b.h <= snowLine) continue;
        ctx.beginPath();
        let started = false;
        for (let k = i; k <= j; k++) {
          const p = scr[k];
          if (p.h > snowLine || started) {
            const yy = p.y;
            if (!started) { ctx.moveTo(p.x, yy); started = true; } else ctx.lineTo(p.x, yy);
          } else { ctx.lineTo(p.x, this.projAng(cam, p.az, (snowLine + 0.08 * Math.sin(p.az * 60 + seed)) * RAD).y); }
        }
        for (let k = j; k >= i; k--) {
          const p = scr[k];
          const baseH = Math.min(p.h - 0.06, snowLine + 0.10 * Math.sin(p.az * 47 + seed * 0.2) + 0.05 * Math.sin(p.az * 113));
          const q = this.projAng(cam, p.az, baseH * RAD);
          ctx.lineTo(q.x, q.y);
        }
        ctx.closePath();
        const sg = ctx.createLinearGradient(0, minY, 0, this.projAng(cam, 0, snowLine * RAD).y);
        sg.addColorStop(0, mixColor(theme.snow, '#ffffff', 0.5, 0.95));
        sg.addColorStop(0.55, theme.snow);
        sg.addColorStop(1, mixColor(theme.snow, theme.farRock, 0.55, 0.82));
        ctx.fillStyle = sg; ctx.fill();
      }
      // sun-kissed snow facets
      ctx.save();
      for (let i = 2; i < n; i += 2) {
        const a = scr[i - 1], b = scr[i];
        if (b.h > snowLine + 0.25 && a.h < b.h) {
          ctx.beginPath(); ctx.moveTo(a.x, Math.max(a.y, this.projAng(cam, a.az, snowLine * RAD).y)); ctx.lineTo(b.x, Math.max(b.y, this.projAng(cam, b.az, snowLine * RAD).y)); ctx.lineTo(b.x, a.y + 40); ctx.closePath();
          ctx.fillStyle = mixColor(theme.sun.color, '#ffffff', 0.5, 0.28 * theme.snowCap); ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  drawMidHills(rs, cam, world, yawL, yawR) {
    const ctx = this.ctx, W = this.W, H = this.H, theme = rs.theme, seed = world.seed;
    const n = 200;
    const hAt = (az) => {
      const deg = az / RAD;
      return 0.86 + 1.05 * ridgeNoise(deg * 0.27 + seed * 0.00041 + 3.1)
        + 0.42 * ridgeNoise(deg * 0.71 + seed * 0.00091 + 1.7)
        + 0.14 * ridgeNoise(deg * 1.9 + 2.2);
    };
    const scr = [];
    for (let i = 0; i <= n; i++) {
      const az = lerp(yawL - 0.08, yawR + 0.08, i / n);
      const h = hAt(az);
      const q = this.projAng(cam, az, h * RAD);
      scr.push({ x: q.x, y: q.y, h, az });
    }
    const topY = Math.min(...scr.map((p) => p.y));
    const grad = ctx.createLinearGradient(0, topY, 0, H * 0.72);
    grad.addColorStop(0, mixColor(theme.midHill, theme.midLit, 0.38));
    grad.addColorStop(0.3, theme.midHill);
    grad.addColorStop(0.62, mixColor(theme.midHill, theme.haze, 0.5));
    grad.addColorStop(1, mixColor(theme.haze, theme.midHill, 0.12));
    ctx.beginPath();
    ctx.moveTo(scr[0].x - 5, H * 0.8);
    for (const p of scr) ctx.lineTo(p.x, p.y);
    ctx.lineTo(scr[n].x + 5, H * 0.8); ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();
    // sunlit patches and tree-line texture
    ctx.save(); ctx.clip();
    const treeSize = 0.00042 * cam.f + 0.6;
    for (let i = 3; i < n - 3; i += 2) {
      const p = scr[i], a = scr[i - 2];
      if (p.h > a.h) {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y + 1); ctx.lineTo(p.x + 10, a.y + 90); ctx.closePath();
        ctx.fillStyle = mixColor(theme.midLit, theme.sun.color, 0.25, 0.16); ctx.fill();
      }
      if (i % 3 === 0) {
        const th = treeSize * (0.55 + 0.5 * Math.abs(Math.sin(i * 7.13 + seed)));
        const tx = p.x + Math.sin(i * 3.7 + seed) * 5, ty = this.projAng(cam, p.az, hAt(p.az) * RAD).y;
        ctx.beginPath(); ctx.moveTo(tx, ty + 1); ctx.lineTo(tx + th * 0.34, ty + 1 + th * 1.6); ctx.lineTo(tx - th * 0.34, ty + 1 + th * 1.6); ctx.closePath();
        ctx.fillStyle = mixColor(theme.treeDark, theme.haze, 0.42, 0.55); ctx.fill();
      }
    }
    ctx.restore();
    // subtle sun rim along sun-facing ridge
    ctx.save(); ctx.strokeStyle = mixColor(theme.farLight, theme.sun.color, 0.4, 0.22); ctx.lineWidth = 1.2;
    ctx.beginPath(); for (let i = 0; i <= n; i++) { const p = scr[i]; if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); } ctx.stroke(); ctx.restore();
    void W;
  }

  // ------------------------------------------------------------ projections
  projAng(cam, az, el) {
    const ry = az - cam.yaw;
    const rp = el - cam.pitch;
    return { x: this.W / 2 + cam.f * Math.tan(ry), y: this.H / 2 - cam.f * Math.tan(rp), ry, rp };
  }
  proj(cam, x, y, z) {
    const dist = Math.hypot(x, z);
    const az = Math.atan2(x, z);
    const el = Math.atan2(y, dist);
    const ry = az - cam.yaw, rp = el - cam.pitch;
    const c = Math.cos(ry);
    return {
      x: this.W / 2 + cam.f * Math.tan(ry),
      y: this.H / 2 - cam.f * Math.tan(rp),
      ry, rp, z, yaw: ry,
      on: ry > -1.2 && ry < 1.2 && rp > -1.2 && rp < 1.2,
    };
  }

  // --------------------------------------------------------------- fields
  drawGroundPoly(cam, pts, fill, stroke = null) {
    const ctx = this.ctx;
    const scr = [];
    for (const [x, z] of pts) {
      const p = this.proj(cam, x, groundAt(z), z);
      if (!p.on || Math.abs(p.ry) > 1.02) return false;
      if (!isFinite(p.x) || !isFinite(p.y)) return false;
      scr.push(p);
    }
    ctx.beginPath();
    scr.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    return true;
  }

  drawFields(rs, cam, world) {
    const ctx = this.ctx, W = this.W, H = this.H, theme = rs.theme;
    const fields = world.fields;
    const hazeAt = (z) => clamp((z - 150) / 2600, 0, 0.55) * 0.72;

    for (const f of fields) {
      const avgZ = (f.z0 + f.z1) * 0.5;
      const h = hazeAt(avgZ);
      const fill = mixColor(f.color, theme.haze, h, f.alpha ?? 0.96);
      // quick offscreen test
      const a = this.proj(cam, (f.x0 + f.x1) / 2, groundAt((f.z0 + f.z1) / 2), (f.z0 + f.z1) / 2);
      if (!a.on || Math.abs(a.ry) > 1.0) continue;
      // biasing lane color with a gentle gradient along z: split into strips for close fields
      if (f.strips) {
        const count = f.strips;
        for (let i = 0; i < count; i++) {
          const z0 = lerp(f.z0, f.z1, i / count), z1 = lerp(f.z0, f.z1, (i + 1) / count + 0.004);
          const c = mixColor(f.color, theme.meadowLit, 0.12 + 0.25 * Math.sin(i * 1.7 + f.x0) ** 2, 0.9);
          this.drawGroundPoly(cam, [[f.x0, z0], [f.x1, z0], [f.x1, z1], [f.x0, z1]], mixColor(c, theme.haze, hazeAt((z0 + z1) / 2)));
        }
      } else {
        this.drawGroundPoly(cam, [[f.x0, f.z0], [f.x1, f.z0], [f.x1, f.z1], [f.x0, f.z1]], fill);
      }
      if (!f.rows) continue;
      // furrows
      const rowH = hazeAt(avgZ);
      ctx.save();
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? mixColor(f.rowA || theme.rowA, theme.haze, rowH * 0.5, f.rowAlpha ?? 0.55) : mixColor(f.rowB || theme.rowB, theme.haze, rowH * 0.5, f.rowAlpha ?? 0.55);
        ctx.lineWidth = clamp(f.rowWidth * cam.f / Math.max(200, avgZ), 0.6, 2.2);
        ctx.beginPath();
        if (f.rows === 'z') {
          let k = 0;
          for (let x = f.x0 + f.rowsStep * 0.5; x < f.x1; x += f.rowsStep, k++) {
            if (k % 2 !== pass) continue;
            const p = this.proj(cam, x, groundAt(f.z0), f.z0), q = this.proj(cam, x, groundAt(f.z1), f.z1);
            if (!p.on || !q.on) continue;
            if ((p.x < -60 && q.x < -60) || (p.x > W + 60 && q.x > W + 60)) continue;
            if ((p.y < -60 && q.y < -60) || (p.y > H + 60 && q.y > H + 60)) continue;
            ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
          }
        } else {
          let k = 0;
          for (let z = f.z0 + f.rowsStep * 0.5; z < f.z1; z += f.rowsStep, k++) {
            if (k % 2 !== pass) continue;
            const y = groundAt(z);
            const p = this.proj(cam, f.x0, y, z), q = this.proj(cam, f.x1, y, z);
            if (!p.on || !q.on) continue;
            if ((p.y < -60 && q.y < -60) || (p.y > H + 60 && q.y > H + 60)) continue;
            ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
          }
        }
        ctx.stroke();
      }
      ctx.restore();
      // hedgerow edge shadow
      if (f.edgeZ) {
        const p = this.proj(cam, f.x0, groundAt(f.edgeZ), f.edgeZ), q = this.proj(cam, f.x1, groundAt(f.edgeZ), f.edgeZ);
        const r = this.proj(cam, f.x0, groundAt(f.edgeZ + 5) - 1.2, f.edgeZ + 5), s = this.proj(cam, f.x1, groundAt(f.edgeZ + 5) - 1.2, f.edgeZ + 5);
        if (p.on && q.on && r.on && s.on) {
          ctx.strokeStyle = mixColor(theme.treeDark, theme.haze, 0.22, 0.4);
          ctx.lineWidth = clamp(3 * cam.f / f.edgeZ, 1, 9);
          ctx.beginPath(); ctx.moveTo(p.x, p.y - 1); ctx.lineTo(q.x, q.y - 1); ctx.stroke();
        }
      }
    }
    this.drawRoad(rs, cam);
  }

  drawRoad(rs, cam) {
    const ctx = this.ctx, theme = rs.theme;
    const roadX = (z) => -15.5 + 0.0035 * z + 3.4 * Math.sin(z * 0.0055 + 0.2);
    const step = 14, half = 1.9;
    let prev = null;
    for (let z = 16; z <= 1500; z += step) {
      const cx = roadX(z), cx2 = roadX(z + step);
      const aL = [cx - half, z], aR = [cx + half, z], bL = [cx2 - half, z + step], bR = [cx2 + half, z + step];
      const pA = this.proj(cam, aL[0], groundAt(z), z), pB = this.proj(cam, aR[0], groundAt(z), z);
      const pC = this.proj(cam, bR[0], groundAt(z + step), z + step), pD = this.proj(cam, bL[0], groundAt(z + step), z + step);
      if (pA.on && pB.on && pC.on && pD.on && Math.abs(pA.ry) < 0.9) {
        const hz = clamp((z - 100) / 2800, 0, 0.6);
        ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.lineTo(pC.x, pC.y); ctx.lineTo(pD.x, pD.y); ctx.closePath();
        ctx.fillStyle = mixColor(theme.road, theme.haze, hz * 0.55, 0.72); ctx.fill();
        // ruts
        const rutA = this.proj(cam, cx - 0.75, groundAt(z), z), rutB = this.proj(cam, cx2 - 0.75, groundAt(z + step), z + step);
        const rutC = this.proj(cam, cx + 0.75, groundAt(z), z), rutD = this.proj(cam, cx2 + 0.75, groundAt(z + step), z + step);
        if (rutA.on && rutB.on) {
          ctx.strokeStyle = mixColor(theme.roadDark, theme.haze, hz * 0.5, 0.42);
          ctx.lineWidth = clamp(0.38 * cam.f / z, 0.7, 3.4);
          ctx.beginPath(); ctx.moveTo(rutA.x, rutA.y); ctx.lineTo(rutB.x, rutB.y); ctx.moveTo(rutC.x, rutC.y); ctx.lineTo(rutD.x, rutD.y); ctx.stroke();
        }
      }
      prev = z;
    }
    void prev;
  }

  // -------------------------------------------------------- world objects
  drawWorldObjects(rs, cam, world) {
    const list = world.objects;
    const targets = rs.mode === 'play' ? (rs.targets || []).slice().sort((a, b) => b.z - a.z) : [];
    let ti = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      while (ti < targets.length && targets[ti].z > o.z) { this.drawTarget(rs, cam, targets[ti]); ti++; }
      this.drawObject(rs, cam, o);
    }
    while (ti < targets.length) { this.drawTarget(rs, cam, targets[ti]); ti++; }
  }

  drawObject(rs, cam, o) {
    switch (o.type) {
      case 'tree': this.drawTree(rs, cam, o); break;
      case 'bush': this.drawBush(rs, cam, o); break;
      case 'tuft': this.drawTuft(rs, cam, o); break;
      case 'rock': this.drawRock(rs, cam, o); break;
      case 'fence': this.drawFence(rs, cam, o); break;
      case 'flag': this.drawFlag(rs, cam, o); break;
      case 'marker': this.drawMarker(rs, cam, o); break;
      case 'barn': this.drawBarn(rs, cam, o); break;
      case 'silo': this.drawSilo(rs, cam, o); break;
      case 'house': this.drawHouse(rs, cam, o); break;
      case 'windmill': this.drawWindmill(rs, cam, o); break;
      case 'tower': this.drawWaterTower(rs, cam, o); break;
      case 'mast': this.drawMast(rs, cam, o); break;
      case 'bale': this.drawBale(rs, cam, o); break;
      case 'pole': this.drawPole(rs, cam, o); break;
      default: break;
    }
  }

  drawTree(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    if (p.x < -o.w * s * 1.4 - 80 || p.x > this.W + o.w * s * 1.4 + 80) return;
    if (p.y < -o.h * s - 100 || p.y > this.H + o.h * s * 0.4 + 100) return;
    if (o.h * s < 1.2) return;
    const hz = clamp((o.z - 200) / 2600, 0, 0.65) * 0.75;
    const dark = mixColor(theme.treeDark, theme.haze, hz);
    const lit = mixColor(theme.treeLit, theme.haze, hz);
    const warm = mixColor(theme.treeLit, mixColor(theme.sun.color, theme.midLit, 0.5), hz * 0.6 + 0.25);
    const trunkC = mixColor(theme.trunk, theme.haze, hz * 0.7);
    const sunLeft = theme.sun.az < 0;
    const baseY = p.y;
    // shadow at base (sun opposite side)
    const shDir = sunLeft ? 1 : -1;
    if (s > 1.5) {
      const sg = ctx.createRadialGradient(p.x + shDir * o.w * s * 0.4, baseY, 0, p.x + shDir * o.w * s * 0.4, baseY, o.w * s * 0.9);
      sg.addColorStop(0, 'rgba(0,0,0,0.34)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.translate(0, 0); ctx.scale(1, 0.24); ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(p.x + shDir * o.w * s * 0.4, baseY / 0.24, o.w * s * 0.9, 0, TAU); ctx.fill(); ctx.restore();
    }
    if (o.kind === 'conifer') {
      // trunk
      ctx.fillStyle = trunkC;
      const tw = Math.max(1, 0.22 * s);
      ctx.fillRect(p.x - tw / 2, baseY - o.h * 0.32 * s, tw, o.h * 0.32 * s);
      // tiers
      for (let i = 0; i < o.tiers; i++) {
        const t = i / (o.tiers - 1);
        const yTop = baseY - o.h * s * (1 - t * 0.74);
        const yBot = baseY - o.h * s * (0.16 + t * 0.67);
        const halfW = o.w * s * (0.16 + t * 0.4);
        const cx = p.x + (o.seed % 7 - 3) * 0.015 * s * (1 - t);
        ctx.beginPath();
        ctx.moveTo(cx + (o.seed % 5 - 2) * 0.03 * s, yTop);
        ctx.lineTo(cx + halfW, yBot);
        ctx.quadraticCurveTo(cx, yBot + halfW * 0.16, cx - halfW, yBot);
        ctx.closePath();
        ctx.fillStyle = mixColor(dark, theme.treeDark, 0.25 + t * 0.2);
        ctx.fill();
        // sunlit half
        ctx.beginPath();
        const lx = sunLeft ? -1 : 1;
        ctx.moveTo(cx, yTop + (yBot - yTop) * 0.08);
        ctx.lineTo(cx + lx * halfW * 0.96, yBot);
        ctx.quadraticCurveTo(cx + lx * halfW * 0.25, yBot + halfW * 0.08, cx, yBot + 1 * s);
        ctx.closePath();
        ctx.fillStyle = lit; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
      }
    } else if (o.kind === 'poplar') {
      ctx.fillStyle = trunkC; const tw = Math.max(1, 0.24 * s);
      ctx.fillRect(p.x - tw / 2, baseY - o.h * 0.35 * s, tw, o.h * 0.35 * s);
      // tall oval of clustered foliage
      const cx = p.x, cy = baseY - o.h * 0.62 * s, rx = o.w * 0.5 * s, ry = o.h * 0.4 * s;
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.fill();
      for (const b of o.blobs) {
        ctx.beginPath();
        ctx.ellipse(cx + b.dx * rx, cy + b.dy * ry, b.r * rx, b.r * ry * 1.25, 0, 0, TAU);
        ctx.fillStyle = b.shade > 0.5 ? lit : mixColor(dark, lit, 0.35 + b.shade * 0.3);
        ctx.globalAlpha = 0.8; ctx.fill(); ctx.globalAlpha = 1;
      }
      // sun side glow
      ctx.fillStyle = warm; ctx.globalAlpha = 0.32;
      ctx.beginPath(); ctx.ellipse(cx + (sunLeft ? -1 : 1) * rx * 0.3, cy - ry * 0.28, rx * 0.42, ry * 0.5, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    } else {
      // deciduous / oak
      const tw = Math.max(1, 0.32 * s + o.h * 0.02 * s);
      ctx.fillStyle = trunkC;
      ctx.beginPath();
      ctx.moveTo(p.x - tw * 0.65, baseY); ctx.lineTo(p.x - tw * 0.35, baseY - o.h * 0.44 * s);
      ctx.lineTo(p.x + tw * 0.35, baseY - o.h * 0.44 * s); ctx.lineTo(p.x + tw * 0.65, baseY);
      ctx.closePath(); ctx.fill();
      // limbs
      if (s > 2.5) {
        ctx.strokeStyle = trunkC; ctx.lineWidth = Math.max(0.8, tw * 0.3); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, baseY - o.h * 0.36 * s);
        ctx.lineTo(p.x + (sunLeft ? 1 : -1) * o.w * 0.22 * s, baseY - o.h * 0.56 * s);
        ctx.moveTo(p.x, baseY - o.h * 0.4 * s);
        ctx.lineTo(p.x + (sunLeft ? -1 : 1) * o.w * 0.18 * s, baseY - o.h * 0.58 * s);
        ctx.stroke();
      }
      const cx = p.x, cy = baseY - o.h * 0.67 * s, rx = o.w * 0.5 * s, ry = o.h * 0.35 * s;
      // base mass with several overlapping lobes
      for (let i = 0; i < o.lobes.length; i++) {
        const l = o.lobes[i];
        ctx.beginPath(); ctx.ellipse(cx + l.dx * rx, cy + l.dy * ry, l.r * rx, l.r * ry * 0.9, 0, 0, TAU);
        ctx.fillStyle = mixColor(dark, theme.treeDark, 0.15 + 0.2 * (i % 2)); ctx.fill();
      }
      for (const b of o.blobs) {
        ctx.beginPath(); ctx.ellipse(cx + b.dx * rx, cy + b.dy * ry, b.r * rx, b.r * ry, 0, 0, TAU);
        const col = b.shade > 0.62 ? warm : b.shade > 0.35 ? lit : mixColor(dark, lit, 0.42);
        ctx.fillStyle = col; ctx.globalAlpha = 0.74; ctx.fill(); ctx.globalAlpha = 1;
      }
      // sunlit crown highlight
      ctx.fillStyle = mixColor(warm, '#ffffff', 0.18, 0.36);
      ctx.beginPath(); ctx.ellipse(cx + (sunLeft ? -1 : 1) * rx * 0.32, cy - ry * 0.36, rx * 0.36, ry * 0.28, -0.2, 0, TAU); ctx.fill();
    }
  }

  drawBush(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    const hpx = o.size * s;
    if (p.x < -hpx * 2 - 30 || p.x > this.W + hpx * 2 + 30 || p.y < -hpx - 30 || p.y > this.H + hpx + 30) return;
    if (hpx < 0.7) return;
    const hz = clamp((o.z - 150) / 2600, 0, 0.6) * 0.75;
    const dark = mixColor(theme.treeDark, theme.haze, hz);
    const lit = mixColor(theme.treeLit, theme.haze, hz);
    const sunLeft = theme.sun.az < 0;
    // base shadow
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.beginPath(); ctx.ellipse(p.x + (sunLeft ? 1 : -1) * hpx * 0.25, p.y, hpx * 0.75, Math.max(1, hpx * 0.15), 0, 0, TAU); ctx.fill();
    for (const b of o.blobs) {
      ctx.beginPath();
      ctx.ellipse(p.x + b.dx * hpx, p.y - hpx * (0.36 + b.dy * 0.25), b.r * hpx, b.r * hpx * 0.72, 0, 0, TAU);
      ctx.fillStyle = b.shade > 0.55 ? lit : mixColor(dark, lit, b.shade * 0.7);
      ctx.fill();
    }
    ctx.fillStyle = mixColor(theme.treeLit, theme.haze, hz, 0.5);
    ctx.beginPath(); ctx.ellipse(p.x + (sunLeft ? -1 : 1) * hpx * 0.2, p.y - hpx * 0.62, hpx * 0.28, hpx * 0.18, 0, 0, TAU); ctx.fill();
  }

  drawTuft(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    const hpx = o.h * s;
    if (hpx < 1.1) return;
    if (p.x < -20 || p.x > this.W + 20 || p.y < -20 || p.y > this.H + 20) return;
    const hz = clamp((o.z - 100) / 2600, 0, 0.6) * 0.7;
    const col = mixColor(o.lit ? theme.meadowLit : darken(theme.meadow, 12), theme.haze, hz, 0.86);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(0.65, Math.min(3.2, 0.035 * s * o.h));
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const b of o.blades) {
      ctx.moveTo(p.x + b.ox * hpx, p.y);
      ctx.quadraticCurveTo(p.x + b.ox * hpx + b.cx * hpx, p.y - hpx * 0.55, p.x + b.ox * hpx + b.tx * hpx, p.y - hpx * b.ty);
    }
    ctx.stroke();
  }

  drawRock(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z, r = o.size * s;
    if (r < 0.8) return;
    if (p.x < -r * 2 - 30 || p.x > this.W + r * 2 + 30 || p.y < -r * 2 - 30 || p.y > this.H + r * 2 + 30) return;
    const hz = clamp((o.z - 100) / 2600, 0, 0.6) * 0.7;
    const rock = mixColor(theme.rock, theme.haze, hz);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(p.x + r * 0.25, p.y, r * 1.1, Math.max(0.7, r * 0.25), 0, 0, TAU); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.9, p.y);
    ctx.lineTo(p.x - r * 0.55, p.y - r * 0.62 * o.ratio);
    ctx.lineTo(p.x + r * 0.1, p.y - r * 0.82 * o.ratio);
    ctx.lineTo(p.x + r * 0.8, p.y - r * 0.4 * o.ratio);
    ctx.lineTo(p.x + r * 1.0, p.y);
    ctx.closePath(); ctx.fillStyle = rock; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.55, p.y - r * 0.62 * o.ratio); ctx.lineTo(p.x + r * 0.1, p.y - r * 0.82 * o.ratio);
    ctx.lineTo(p.x + r * 0.35, p.y - r * 0.45 * o.ratio); ctx.lineTo(p.x - r * 0.3, p.y - r * 0.35 * o.ratio); ctx.closePath();
    ctx.fillStyle = mixColor(theme.rock, theme.sun.color, 0.35, 0.55); ctx.fill();
  }

  drawFence(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const s = cam.f / o.z;
    if (o.z < 20) return;
    const yb1 = groundAt(o.z1), yb2 = groundAt(o.z2);
    const b1 = this.proj(cam, o.x1, yb1, o.z1), b2 = this.proj(cam, o.x2, yb2, o.z2);
    if (!b1.on || !b2.on) return;
    const t1 = this.proj(cam, o.x1, yb1 + o.h, o.z1), t2 = this.proj(cam, o.x2, yb2 + o.h, o.z2);
    const r1a = this.proj(cam, o.x1, yb1 + o.h * 0.8, o.z1), r2a = this.proj(cam, o.x2, yb2 + o.h * 0.8, o.z2);
    const r1b = this.proj(cam, o.x1, yb1 + o.h * 0.45, o.z1), r2b = this.proj(cam, o.x2, yb2 + o.h * 0.45, o.z2);
    if (Math.max(b1.x, b2.x) < -40 || Math.min(b1.x, b2.x) > this.W + 40) return;
    if (Math.min(b1.y, b2.y) > this.H + 40) return;
    const hz = clamp((o.z - 100) / 2400, 0, 0.65) * 0.7;
    const col = mixColor(mixColor(theme.trunk, '#8a7a64', 0.45), theme.haze, hz);
    ctx.strokeStyle = col; ctx.lineCap = 'round';
    const pw = clamp(0.1 * s, 1, 6);
    ctx.lineWidth = Math.max(0.9, pw * 0.62);
    ctx.beginPath(); ctx.moveTo(r1a.x, r1a.y); ctx.lineTo(r2a.x, r2a.y); ctx.moveTo(r1b.x, r1b.y); ctx.lineTo(r2b.x, r2b.y); ctx.stroke();
    ctx.lineWidth = pw;
    ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(t1.x, t1.y); ctx.moveTo(b2.x, b2.y); ctx.lineTo(t2.x, t2.y); ctx.stroke();
    // sunlit edge
    if (s > 2.1) {
      ctx.strokeStyle = mixColor(theme.sun.color, theme.haze, 0.5, 0.26); ctx.lineWidth = Math.max(0.6, pw * 0.27);
      const sx = theme.sun.az < 0 ? -pw * 0.28 : pw * 0.28;
      ctx.beginPath(); ctx.moveTo(b1.x + sx, b1.y); ctx.lineTo(t1.x + sx, t1.y); ctx.moveTo(b2.x + sx, b2.y); ctx.lineTo(t2.x + sx, t2.y); ctx.stroke();
    }
  }

  drawFlag(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const base = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!base.on) return;
    const s = cam.f / o.z;
    if (s < 0.25) return;
    if (base.x < -80 || base.x > this.W + 80) return;
    const poleH = o.poleH || 5.2;
    const top = this.proj(cam, o.x, groundAt(o.z) + poleH, o.z);
    if (top.y > this.H + 100 || base.y < -100) return;
    let wind = rs.windAt ? rs.windAt(o.z, rs.missionTime || 0) : { wx: 3, wz: 0, speedMph: 5, clock: 3 };
    const speed = Math.hypot(wind.wx, wind.wz);
    const ux = speed > 0.01 ? wind.wx / speed : 1, uz = speed > 0.01 ? wind.wz / speed : 0;
    const clothLen = 2.05;
    const droop = clamp(1.1 - wind.speedMph * 0.085, 0.12, 0.95);
    const tipW = this.proj(cam, o.x + ux * clothLen, groundAt(o.z) + poleH - droop, o.z + uz * clothLen);
    const time = rs.animTime || 0;
    const ppm = cam.f / o.z;
    // make head/tail winds readable: flags flutter sideways instead of shrinking to a point
    if (Math.abs(tipW.x - top.x) < 9 + ppm * 0.4) {
      const dir = ux >= 0 ? 1 : -1;
      const ext = 26 + wind.speedMph * 2.6 + Math.sin(time * 2 + o.z) * 4;
      tipW.x = top.x + dir * ext; tipW.y = top.y - 0.05 * ppm + ext * 0.12;
    }
    const hz = clamp((o.z - 100) / 2400, 0, 0.6) * 0.65;
    // pole
    ctx.strokeStyle = mixColor('#4a4f52', theme.haze, hz); ctx.lineWidth = Math.max(1, 0.075 * s); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y - 0.1 * ppm); ctx.stroke();
    ctx.fillStyle = mixColor('#9aa0a2', theme.haze, hz * 0.6);
    ctx.beginPath(); ctx.arc(top.x, top.y - 0.1 * ppm, Math.max(1.2, 0.09 * s), 0, TAU); ctx.fill();
    // cloth
    const dx = tipW.x - top.x, dy = tipW.y - top.y;
    const L = Math.hypot(dx, dy) || 1;
    const perpX = -dy / L, perpY = dx / L;
    const N = 12;
    const halfBase = 0.36 * ppm; // half flag height
    const flutter = (0.09 + Math.min(0.3, wind.speedMph * 0.025)) * ppm;
    const up = [], dn = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const wave = Math.sin(u * 7.4 - time * (5 + wind.speedMph * 0.35) + o.z * 0.02) * flutter * u
        + Math.sin(u * 3.1 - time * 2.3 + 1.1) * flutter * 0.45 * u;
      const cxp = lerp(top.x, tipW.x, u) + perpX * wave;
      const cyp = lerp(top.y + 0.03 * ppm, tipW.y, u) + perpY * wave + Math.sin(u * Math.PI) * 0.05 * ppm;
      const hh = halfBase * (1 - 0.14 * u);
      up.push([cxp + perpX * hh, cyp + perpY * hh]);
      dn.push([cxp - perpX * hh, cyp - perpY * hh]);
    }
    const orange = mixColor(o.color || '#ff6b2c', theme.haze, hz * 0.5);
    ctx.beginPath();
    ctx.moveTo(up[0][0], up[0][1]);
    for (let i = 1; i <= N; i++) ctx.lineTo(up[i][0], up[i][1]);
    for (let i = N; i >= 0; i--) ctx.lineTo(dn[i][0], dn[i][1]);
    ctx.closePath();
    ctx.fillStyle = orange; ctx.fill();
    // shade folds & stripe
    ctx.strokeStyle = 'rgba(80,25,0,0.25)'; ctx.lineWidth = Math.max(0.7, ppm * 0.03);
    for (let i = 2; i < N; i += 3) { ctx.beginPath(); ctx.moveTo(up[i][0], up[i][1]); ctx.lineTo(dn[i][0], dn[i][1]); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,232,190,0.35)'; ctx.lineWidth = Math.max(0.7, ppm * 0.035);
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const x = lerp(up[i][0], dn[i][0], 0.42), y = lerp(up[i][1], dn[i][1], 0.42);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // shirt (pole sleeve)
    ctx.fillStyle = mixColor('#2b2f32', theme.haze, hz);
    ctx.fillRect(top.x - Math.max(1, 0.06 * s), top.y - 0.02 * ppm, Math.max(2, 0.12 * s), 0.56 * ppm);
  }

  drawMarker(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const base = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!base.on) return;
    const s = cam.f / o.z;
    if (base.x < -60 || base.x > this.W + 60) return;
    if (s < 0.6) return;
    const top = this.proj(cam, o.x, groundAt(o.z) + 1.5, o.z);
    const hz = clamp((o.z - 100) / 2600, 0, 0.6) * 0.65;
    ctx.strokeStyle = mixColor('#4b4d4b', theme.haze, hz); ctx.lineWidth = Math.max(1, 0.07 * s);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const bw = 0.78 * s, bh = 0.46 * s;
    const bx = top.x - bw / 2, by = top.y - bh * 0.35;
    if (bw < 4) return;
    ctx.fillStyle = mixColor('#e9e1cf', theme.haze, hz * 0.55);
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = mixColor('#ff7a2f', theme.haze, hz * 0.4);
    ctx.fillRect(bx, by, bw, Math.max(1.3, bh * 0.18));
    ctx.strokeStyle = 'rgba(29,32,31,0.75)'; ctx.lineWidth = Math.max(0.7, 0.03 * s); ctx.strokeRect(bx, by, bw, bh);
    if (bh > 9) {
      ctx.fillStyle = mixColor('#1e2221', theme.haze, hz * 0.4);
      ctx.font = `700 ${Math.round(bh * 0.62)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${o.range}M`, top.x, by + bh * 0.62);
    }
  }

  // ------------------------------------------------------------- buildings
  drawBarn(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    if (p.x < -700 || p.x > this.W + 700 || s < 0.2) return;
    const hz = clamp((o.z - 150) / 2800, 0, 0.55) * 0.7;
    const wall = o.wall || '#8a3a2f', wallD = darken(wall, 26), wallL = lighten(wall, 16);
    const roof = '#464b4e', roofD = '#2d3235', roofL = '#6b7276';
    const w = 18, wh = 7.2, rh = 4.4;
    const sideDir = o.x < 0 ? 1 : -1, sideW = w * 0.055 * sideDir, sideH = w * 0.055 * 0.38;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    // ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(sideW * 1.2, 0.05, w * 0.62, 1.2, 0, 0, TAU); ctx.fill();
    // side wall
    ctx.fillStyle = mixColor(wallD, theme.haze, hz * 0.7);
    ctx.beginPath(); ctx.moveTo(sideDir * w / 2, 0); ctx.lineTo(sideDir * (w / 2 + sideW), -sideH); ctx.lineTo(sideDir * (w / 2 + sideW), -wh - sideH); ctx.lineTo(sideDir * w / 2, -wh); ctx.closePath(); ctx.fill();
    // front wall
    const wg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    wg.addColorStop(0, mixColor(wallL, theme.haze, hz * 0.65)); wg.addColorStop(0.55, mixColor(wall, theme.haze, hz * 0.65)); wg.addColorStop(1, mixColor(wallD, theme.haze, hz * 0.65));
    ctx.fillStyle = wg; ctx.fillRect(-w / 2, -wh, w, wh);
    // gable
    ctx.beginPath(); ctx.moveTo(-w / 2, -wh); ctx.lineTo(0, -wh - rh); ctx.lineTo(w / 2, -wh); ctx.closePath();
    ctx.fillStyle = mixColor(wall, theme.haze, hz * 0.65); ctx.fill();
    // roof planes (with overhang)
    ctx.beginPath(); ctx.moveTo(-w / 2 - 0.5, -wh + 0.15); ctx.lineTo(0, -wh - rh - 0.15); ctx.lineTo(w / 2 + 0.5, -wh + 0.15); ctx.lineTo(w / 2 + 0.2, -wh + 0.55); ctx.lineTo(0, -wh - rh + 0.42); ctx.lineTo(-w / 2 - 0.2, -wh + 0.55); ctx.closePath();
    ctx.fillStyle = mixColor(sideDir > 0 ? roofL : roof, theme.haze, hz * 0.6); ctx.fill();
    ctx.strokeStyle = mixColor(roofD, theme.haze, hz * 0.6); ctx.lineWidth = 0.16; ctx.stroke();
    // roof seams
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.07;
    for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * 2, -wh - 0.1); ctx.lineTo(i * 2.2, -wh - rh + 0.6); ctx.stroke(); }
    // white trim
    ctx.strokeStyle = mixColor('#e6ddcc', theme.haze, hz * 0.6); ctx.lineWidth = 0.22;
    ctx.beginPath(); ctx.moveTo(-w / 2, -wh); ctx.lineTo(0, -wh - rh); ctx.lineTo(w / 2, -wh); ctx.moveTo(-w / 2, -wh); ctx.lineTo(-w / 2, 0); ctx.moveTo(w / 2, -wh); ctx.lineTo(w / 2, 0); ctx.stroke();
    // doors
    const dw = 5.4, dh = 5.1, dx = -dw / 2, dy = -dh;
    ctx.fillStyle = mixColor(darken(wall, 34), theme.haze, hz * 0.55); ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeStyle = mixColor('#e6ddcc', theme.haze, hz * 0.6); ctx.lineWidth = 0.2; ctx.strokeRect(dx, dy, dw, dh);
    ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx + dw, 0); ctx.moveTo(dx + dw, dy); ctx.lineTo(dx, 0); ctx.moveTo(0, dy); ctx.lineTo(0, 0); ctx.stroke();
    // loft window
    ctx.fillStyle = mixColor('#1d1f20', theme.haze, hz * 0.4); ctx.fillRect(-0.85, -wh - rh * 0.56, 1.7, 1.5);
    ctx.strokeStyle = mixColor('#e6ddcc', theme.haze, hz * 0.6); ctx.lineWidth = 0.16; ctx.strokeRect(-0.85, -wh - rh * 0.56, 1.7, 1.5);
    // side windows
    ctx.fillStyle = mixColor('#1d1f20', theme.haze, hz * 0.4);
    ctx.fillRect(-w / 2 + 1.6, -4.8, 1.3, 1.8); ctx.fillRect(w / 2 - 2.9, -4.8, 1.3, 1.8);
    // batten hints
    ctx.strokeStyle = 'rgba(0,0,0,0.13)'; ctx.lineWidth = 0.06;
    for (let i = -8; i <= 8; i++) { if (Math.abs(i) * 1.05 < dw / 2 + 0.3) continue; ctx.beginPath(); ctx.moveTo(i * 1.05, -wh + 0.3); ctx.lineTo(i * 1.05, -0.2); ctx.stroke(); }
    ctx.restore();
  }

  drawSilo(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    const hz = clamp((o.z - 150) / 2800, 0, 0.55) * 0.7;
    const w = o.r * 2, h = o.h;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.beginPath(); ctx.ellipse(0.8, 0.1, w * 0.65, 0.9, 0, 0, TAU); ctx.fill();
    const sg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    sg.addColorStop(0, mixColor('#8f9799', theme.haze, hz * 0.65)); sg.addColorStop(0.35, mixColor('#c4c8c7', theme.haze, hz * 0.65)); sg.addColorStop(0.75, mixColor('#7e878a', theme.haze, hz * 0.65)); sg.addColorStop(1, mixColor('#596164', theme.haze, hz * 0.65));
    ctx.fillStyle = sg; ctx.fillRect(-w / 2, -h, w, h);
    ctx.beginPath(); ctx.ellipse(0, -h, w / 2, w * 0.22, 0, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(25,28,30,0.35)';
    for (let y = -h + 1.4; y < 0; y += 2.0) ctx.fillRect(-w / 2, y, w, 0.12);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(-w * 0.27, -h + 0.6, w * 0.11, h - 1.2);
    ctx.strokeStyle = 'rgba(25,28,30,0.4)'; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(0, 0); ctx.stroke();
    // ladder
    ctx.strokeStyle = 'rgba(35,38,40,0.6)'; ctx.lineWidth = 0.07;
    ctx.beginPath(); ctx.moveTo(-w * 0.36, -h + 0.6); ctx.lineTo(-w * 0.36, -0.4); ctx.moveTo(-w * 0.28, -h + 0.6); ctx.lineTo(-w * 0.28, -0.4); ctx.stroke();
    for (let y = -h + 1.2; y < 0; y += 0.75) { ctx.beginPath(); ctx.moveTo(-w * 0.36, y); ctx.lineTo(-w * 0.28, y); ctx.stroke(); }
    ctx.restore();
  }

  drawHouse(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    if (p.x < -500 || p.x > this.W + 500) return;
    const hz = clamp((o.z - 150) / 2800, 0, 0.55) * 0.7;
    const w = 14, wh = 5.8, rh = 3.4;
    const sideDir = o.x < 0 ? 1 : -1, sideW = w * 0.055 * sideDir, sideH = Math.abs(sideW) * 0.4;
    const wall = '#cfc3a8', wallD = '#9c8e75', roofC = '#4a4240', roofD = '#2f2a29';
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.23)'; ctx.beginPath(); ctx.ellipse(sideW * 1.2, 0.08, w * 0.64, 1.15, 0, 0, TAU); ctx.fill();
    // side wall
    ctx.fillStyle = mixColor(wallD, theme.haze, hz * 0.7);
    ctx.beginPath(); ctx.moveTo(sideDir * w / 2, 0); ctx.lineTo(sideDir * (w / 2 + sideW), -sideH); ctx.lineTo(sideDir * (w / 2 + sideW), -wh - sideH); ctx.lineTo(sideDir * w / 2, -wh); ctx.closePath(); ctx.fill();
    // front wall
    const wg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    wg.addColorStop(0, mixColor('#e0d5bd', theme.haze, hz * 0.65)); wg.addColorStop(1, mixColor(wall, theme.haze, hz * 0.65));
    ctx.fillStyle = wg; ctx.fillRect(-w / 2, -wh, w, wh);
    // roof
    const roofP = (a, b, c, d, col) => { ctx.fillStyle = mixColor(col, theme.haze, hz * 0.6); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill(); };
    roofP([-w / 2 - 0.9, -wh + 0.15], [0, -wh - rh], [0, -wh - rh + 0.5], [-w / 2 - 0.5, -wh + 0.7], '#5d5452');
    roofP([w / 2 + 0.9, -wh + 0.15], [0, -wh - rh], [0, -wh - rh + 0.5], [w / 2 + 0.5, -wh + 0.7], roofC);
    // gable triangle under roof
    ctx.fillStyle = mixColor(wall, theme.haze, hz * 0.65); ctx.beginPath(); ctx.moveTo(-w / 2, -wh); ctx.lineTo(0, -wh - rh + 0.35); ctx.lineTo(w / 2, -wh); ctx.closePath(); ctx.fill();
    // chimney
    ctx.fillStyle = mixColor('#7f6a5c', theme.haze, hz * 0.65); ctx.fillRect(w * 0.22, -wh - rh - 0.6, 1.1, 2.6);
    // porch roof
    roofP([-w / 2 - 0.3, -2.9], [w / 2 + 0.3, -2.9], [w / 2 + 0.5, -2.45], [-w / 2 - 0.5, -2.45], roofD);
    ctx.fillStyle = mixColor(wallD, theme.haze, hz * 0.65);
    ctx.fillRect(-w / 2 - 0.3, -2.5, 0.28, 2.5); ctx.fillRect(w / 2 + 0.08, -2.5, 0.28, 2.5); ctx.fillRect(-0.1, -2.5, 0.26, 2.5);
    // door
    ctx.fillStyle = mixColor('#3c2f29', theme.haze, hz * 0.5); ctx.fillRect(-0.75, -2.35, 1.5, 2.35);
    ctx.fillStyle = mixColor('#d9c48a', theme.haze, hz * 0.4); ctx.beginPath(); ctx.arc(0.48, -1.2, 0.08, 0, TAU); ctx.fill();
    // windows with warm light
    const win = (x, y, ww, hh) => {
      ctx.fillStyle = mixColor('#ffd89a', theme.haze, 0.28 + hz * 0.5); ctx.fillRect(x, y, ww, hh);
      ctx.strokeStyle = mixColor('#5c4b3e', theme.haze, hz * 0.5); ctx.lineWidth = 0.12; ctx.strokeRect(x, y, ww, hh);
      ctx.beginPath(); ctx.moveTo(x + ww / 2, y); ctx.lineTo(x + ww / 2, y + hh); ctx.moveTo(x, y + hh / 2); ctx.lineTo(x + ww, y + hh / 2); ctx.stroke();
    };
    win(-w / 2 + 1.0, -4.9, 1.5, 1.7); win(-w / 2 + 3.4, -4.9, 1.5, 1.7);
    win(w / 2 - 4.9, -4.9, 1.5, 1.7); win(w / 2 - 2.5, -4.9, 1.5, 1.7);
    win(-w / 2 + 1.1, -2.0, 1.6, 1.5); win(w / 2 - 2.7, -2.0, 1.6, 1.5);
    win(-0.55, -wh - rh * 0.58, 1.1, 1.0);
    ctx.restore();
  }

  drawWindmill(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    const hz = clamp((o.z - 150) / 2800, 0, 0.55) * 0.7;
    const wind = rs.windAt ? rs.windAt(o.z, rs.missionTime || 0) : { speedMph: 6 };
    const time = rs.animTime || 0;
    const spin = time * (0.55 + wind.speedMph * 0.15) + 1.2;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    const metal = mixColor('#4d5558', theme.haze, hz * 0.62);
    const metalL = mixColor('#9ea5a6', theme.haze, hz * 0.62);
    ctx.strokeStyle = metal; ctx.fillStyle = metal; ctx.lineCap = 'round';
    ctx.lineWidth = 0.16;
    const H = 14.5, baseHalf = 2.3, topHalf = 0.55;
    // legs
    ctx.beginPath();
    ctx.moveTo(-baseHalf, 0); ctx.lineTo(-topHalf, -H); ctx.moveTo(baseHalf, 0); ctx.lineTo(topHalf, -H);
    ctx.moveTo(-topHalf * 0.4, -H * 0.55); ctx.lineTo(topHalf * 0.4, -H * 0.55); ctx.stroke();
    ctx.lineWidth = 0.085;
    for (let i = 0; i < 5; i++) {
      const t0 = i / 5, t1 = (i + 1) / 5;
      const xa = lerp(baseHalf, topHalf, t0), xb = lerp(baseHalf, topHalf, t1);
      const ya = -H * t0, yb = -H * t1;
      ctx.beginPath(); ctx.moveTo(-xa, ya); ctx.lineTo(xb, yb); ctx.moveTo(xa, ya); ctx.lineTo(-xb, yb); ctx.stroke();
    }
    // platform
    ctx.lineWidth = 0.2; ctx.beginPath(); ctx.moveTo(-1.4, -H); ctx.lineTo(1.4, -H); ctx.stroke();
    // fan hub
    const hubY = -H - 0.9;
    ctx.strokeStyle = metalL; ctx.lineWidth = 0.1;
    // wheel
    ctx.beginPath(); ctx.arc(0, hubY, 2.85, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, hubY, 1.95, 0, TAU); ctx.stroke();
    const blades = 18;
    for (let i = 0; i < blades; i++) {
      const a = spin + (i / blades) * TAU;
      const c = Math.cos(a), sn = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(c * 0.45, hubY + sn * 0.45);
      ctx.lineTo(c * 2.78, hubY + sn * 2.78);
      ctx.lineWidth = 0.075; ctx.strokeStyle = mixColor('#c9cecd', theme.haze, 0.25 + hz * 0.6); ctx.stroke();
      // vane
      ctx.beginPath();
      const px = -sn, py = c;
      ctx.moveTo(c * 1.1 + px * 0.34, hubY + sn * 1.1 + py * 0.34);
      ctx.lineTo(c * 2.5 + px * 0.52, hubY + sn * 2.5 + py * 0.52);
      ctx.lineTo(c * 2.5 - px * 0.1, hubY + sn * 2.5 - py * 0.1);
      ctx.lineTo(c * 1.1 - px * 0.1, hubY + sn * 1.1 - py * 0.1);
      ctx.closePath(); ctx.fillStyle = mixColor('#b7bdbd', theme.haze, 0.25 + hz * 0.55); ctx.fill();
    }
    ctx.fillStyle = mixColor('#33393c', theme.haze, hz * 0.5);
    ctx.beginPath(); ctx.arc(0, hubY, 0.42, 0, TAU); ctx.fill();
    // tail vane (points downwind)
    const tdir = wind.wx >= 0 ? 1 : -1;
    ctx.strokeStyle = metal; ctx.lineWidth = 0.14;
    ctx.beginPath(); ctx.moveTo(0, hubY); ctx.lineTo(tdir * 3.6, hubY + 0.15); ctx.stroke();
    ctx.fillStyle = mixColor('#b85a38', theme.haze, 0.15 + hz * 0.55);
    ctx.beginPath(); ctx.moveTo(tdir * 3.4, hubY - 0.1); ctx.lineTo(tdir * 5.1, hubY - 0.85); ctx.lineTo(tdir * 5.0, hubY + 0.75); ctx.lineTo(tdir * 3.4, hubY + 0.25); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawWaterTower(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    const hz = clamp((o.z - 150) / 2800, 0, 0.55) * 0.7;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    const metal = mixColor('#4e575b', theme.haze, hz * 0.55);
    const lit = mixColor('#9aa4a6', theme.haze, hz * 0.55);
    ctx.strokeStyle = metal; ctx.lineCap = 'round'; ctx.lineWidth = 0.22;
    // legs
    ctx.beginPath();
    for (const sx of [-1, 1]) { ctx.moveTo(sx * 2.7, 0); ctx.lineTo(sx * 1.55, -10.8); }
    ctx.stroke();
    ctx.lineWidth = 0.1;
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      const w0 = lerp(2.7, 1.55, t0), w1 = lerp(2.7, 1.55, t1), y0 = -10.8 * t0, y1 = -10.8 * t1;
      ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(w1, y1); ctx.moveTo(w0, y0); ctx.lineTo(-w1, y1); ctx.moveTo(-w0, y0); ctx.lineTo(w0, y0); ctx.stroke();
    }
    // tank
    const tankW = 7.0, tankTop = -19.0, tankBot = -11.0;
    const tg = ctx.createLinearGradient(-tankW / 2, 0, tankW / 2, 0);
    tg.addColorStop(0, mixColor('#6e777a', theme.haze, hz * 0.6)); tg.addColorStop(0.3, mixColor('#c0c6c6', theme.haze, hz * 0.6)); tg.addColorStop(0.7, mixColor(darken(theme.midHill, 10), theme.haze, hz * 0.6)); tg.addColorStop(1, mixColor('#3d4447', theme.haze, hz * 0.6));
    ctx.fillStyle = tg; ctx.fillRect(-tankW / 2, tankTop, tankW, tankBot - tankTop);
    // cone roof
    ctx.beginPath(); ctx.moveTo(-tankW / 2 - 0.3, tankTop); ctx.lineTo(0, tankTop - 2.2); ctx.lineTo(tankW / 2 + 0.3, tankTop); ctx.closePath();
    ctx.fillStyle = mixColor('#565b5c', theme.haze, hz * 0.55); ctx.fill();
    ctx.strokeStyle = mixColor(lit, theme.haze, hz * 0.4, 0.5); ctx.lineWidth = 0.08;
    ctx.beginPath(); ctx.moveTo(-tankW / 2, tankTop + 0.2); ctx.lineTo(-tankW / 2, tankBot); ctx.stroke();
    // bands + name
    ctx.fillStyle = 'rgba(25,28,30,0.26)';
    ctx.fillRect(-tankW / 2, tankTop + 2.3, tankW, 0.14); ctx.fillRect(-tankW / 2, tankTop + 4.7, tankW, 0.14);
    ctx.fillStyle = mixColor('#e4ddd0', theme.haze, 0.3 + hz * 0.5, 0.7);
    ctx.font = '700 1.55px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.label || 'WINDMERE', 0, tankTop + 3.55);
    ctx.restore();
  }

  drawMast(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z;
    if (s < 0.2) return;
    const hz = clamp((o.z - 150) / 3000, 0, 0.55) * 0.7;
    const top = this.proj(cam, o.x, groundAt(o.z) + 30, o.z);
    const col = mixColor('#3c4346', theme.haze, hz * 0.62);
    ctx.save(); ctx.strokeStyle = col; ctx.lineCap = 'round';
    const baseL = this.proj(cam, o.x - 1.8, groundAt(o.z), o.z), baseR = this.proj(cam, o.x + 1.8, groundAt(o.z), o.z);
    const topL = this.proj(cam, o.x - 0.25, groundAt(o.z) + 30, o.z), topR = this.proj(cam, o.x + 0.25, groundAt(o.z) + 30, o.z);
    ctx.lineWidth = Math.max(1, 0.16 * s);
    ctx.beginPath(); ctx.moveTo(baseL.x, baseL.y); ctx.lineTo(topL.x, topL.y); ctx.moveTo(baseR.x, baseR.y); ctx.lineTo(topR.x, topR.y); ctx.stroke();
    ctx.lineWidth = Math.max(0.7, 0.06 * s);
    for (let i = 0; i < 9; i++) {
      const t0 = i / 9, t1 = (i + 1) / 9;
      const ya = lerp(baseL.y, topL.y, t0), yb = lerp(baseL.y, topL.y, t1);
      const xa = lerp(baseL.x, topL.x, t0), xb = lerp(topL.x, topR.x, t1) + 0, xc = lerp(baseR.x, topR.x, t0);
      const xd = lerp(topL.x, topR.x, 1 - t1) + lerp(baseL.x, baseR.x, 1 - t1) - topL.x;
      void xb; void xd;
      const lx0 = lerp(baseL.x, topL.x, t0), rx0 = lerp(baseR.x, topR.x, t0);
      const lx1 = lerp(baseL.x, topL.x, t1), rx1 = lerp(baseR.x, topR.x, t1);
      ctx.beginPath(); ctx.moveTo(lx0, ya); ctx.lineTo(rx1, yb); ctx.moveTo(rx0, ya); ctx.lineTo(lx1, yb); ctx.stroke(); void xa; void xc;
    }
    // red beacon
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin((rs.animTime || 0) * 2.2 + o.z));
    ctx.fillStyle = `rgba(255,80,60,${0.35 + 0.6 * pulse})`;
    ctx.beginPath(); ctx.arc(top.x, top.y, Math.max(1.5, 0.25 * s), 0, TAU); ctx.fill();
    ctx.restore();
  }

  drawBale(rs, cam, o) {
    const ctx = this.ctx, theme = rs.theme;
    const p = this.proj(cam, o.x, groundAt(o.z), o.z);
    if (!p.on) return;
    const s = cam.f / o.z, r = 0.78 * s;
    if (r < 0.7) return;
    if (p.x < -50 || p.x > this.W + 50) return;
    const hz = clamp((o.z - 150) / 2600, 0, 0.55) * 0.7;
    const c1 = mixColor(theme.fieldGold, theme.haze, hz * 0.7), c2 = mixColor(theme.fieldGold, '#3a2a18', 0.36);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(p.x + r * 0.5, p.y, r * 1.2, Math.max(0.6, r * 0.24), 0, 0, TAU); ctx.fill();
    ctx.fillStyle = mixColor(darken(theme.fieldGold, 28), theme.haze, hz * 0.7);
    ctx.beginPath(); ctx.ellipse(p.x + r * 0.38, p.y - r * 0.95, r * 0.42, r * 0.88, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.92, r * 0.94, 0, TAU); ctx.fill();
    ctx.strokeStyle = c2; ctx.lineWidth = Math.max(0.6, r * 0.06);
    for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.92, r * 0.94 * (i / 5), 0, TAU); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,235,180,0.25)'; ctx.beginPath(); ctx.arc(p.x - r * 0.28, p.y - r * 1.18, r * 0.26, 0, TAU); ctx.fill();
  }

  drawPole(rs, cam, o) { void rs; void cam; void o; }
}
