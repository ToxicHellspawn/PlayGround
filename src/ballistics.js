// ---------------------------------------------------------------------------
// LONGSHOT — external & internal ballistics core (pure JS, no DOM)
// 3-DOF point-mass trajectory integrated with RK4, Mach-dependent G1/G7 drag,
// wind shear, air density from temperature/pressure/humidity/altitude.
// ---------------------------------------------------------------------------
import {
  CALIBERS, BULLETS, OPTICS, CHASSIS, MUZZLES, BIPODS, TRIGGERS, ACTIONS,
} from './data.js';

export const G0 = 9.80665;
export const GRAIN_KG = 0.00006479891;
export const MPS_TO_FPS = 3.280839895;
export const J_TO_FTLB = 0.7375621493;
export const MOA_RAD = 0.0002908882;
export const MPH_TO_MPS = 0.44704;
export const SIGHT_HEIGHT_M = 0.048;

// Standard drag models expressed as drag coefficient vs Mach number.
// G7: 7.5° boat-tail, 10-caliber ogive (representative curve)
const G7_TABLE = [
  [0.00, 0.1198], [0.50, 0.1197], [0.70, 0.1204], [0.80, 0.1234], [0.85, 0.1282],
  [0.90, 0.1355], [0.95, 0.1480], [1.00, 0.1780], [1.05, 0.2240], [1.10, 0.2700],
  [1.15, 0.3050], [1.20, 0.3280], [1.25, 0.3400], [1.30, 0.3430], [1.35, 0.3390],
  [1.40, 0.3320], [1.50, 0.3140], [1.60, 0.2950], [1.80, 0.2640], [2.00, 0.2380],
  [2.20, 0.2180], [2.50, 0.1970], [3.00, 0.1740], [3.50, 0.1600], [4.00, 0.1510],
  [5.00, 0.1430],
];

// G1: flat-base, 2-caliber ogive (representative curve; deliberately different
// transonic behaviour from G7 so choosing the wrong model matters)
const G1_TABLE = [
  [0.00, 0.1650], [0.50, 0.1600], [0.70, 0.1700], [0.80, 0.1850], [0.85, 0.1960],
  [0.90, 0.2120], [0.93, 0.2320], [0.95, 0.2560], [0.98, 0.3050], [1.00, 0.3600],
  [1.03, 0.4280], [1.06, 0.4880], [1.10, 0.5400], [1.15, 0.5740], [1.20, 0.5880],
  [1.25, 0.5910], [1.30, 0.5850], [1.35, 0.5740], [1.40, 0.5600], [1.50, 0.5320],
  [1.60, 0.5060], [1.80, 0.4640], [2.00, 0.4280], [2.20, 0.3980], [2.50, 0.3610],
  [3.00, 0.3250], [3.50, 0.2990], [4.00, 0.2800], [5.00, 0.2510],
];

export const G1_TO_G7_BC = 1.95;

export function dragCd(mach, model = 'G7') {
  const tab = model === 'G1' ? G1_TABLE : G7_TABLE;
  const m = Math.max(0, mach);
  if (m <= tab[0][0]) return tab[0][1];
  const last = tab[tab.length - 1];
  if (m >= last[0]) return last[1];
  // binary search
  let lo = 0, hi = tab.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tab[mid][0] <= m) lo = mid; else hi = mid;
  }
  const a = tab[lo], b = tab[hi];
  const f = (m - a[0]) / (b[0] - a[0]);
  return a[1] + (b[1] - a[1]) * f;
}

export function airProps(env) {
  const T = env.tempC + 273.15;
  const p = env.pressureHpa;
  const rh = Math.max(0, Math.min(1, (env.humidity ?? 50) / 100));
  // saturation vapour pressure (hPa, Tetens)
  const es = 6.112 * Math.exp((17.67 * env.tempC) / (env.tempC + 243.5));
  const pv = rh * es;
  const pd = p - pv;
  // dry air + water vapour densities (kg/m^3), p in Pa
  const rho = (pd * 100) / (287.058 * T) + (pv * 100) / (461.495 * T);
  const sos = Math.sqrt(1.4 * 287.058 * T);
  // density altitude approximation (ISA troposphere)
  const p0 = 1013.25;
  const da = 44330 * (1 - Math.pow((p / p0), 0.1903));
  return { rho, sos, densityAltitude: da, tempK: T, vapourHpa: pv };
}

export function groundAt(z) {
  // The valley climbs gently away from the hide; a subtle roll keeps it organic.
  return -6.0 + 0.021 * z + 0.22 * Math.sin(z * 0.011 + 0.6);
}

export function windComponents(speedMps, clock) {
  const a = (clock / 12) * Math.PI * 2;
  // 3 o'clock blows left→right (+x), 12 o'clock is a headwind (−z).
  return { wx: Math.sin(a) * speedMps, wz: -Math.cos(a) * speedMps };
}

export function fmtClock(clock) {
  let c = ((clock % 12) + 12) % 12;
  if (c < 0.08) c = 12;
  const h = Math.floor(c);
  const mins = Math.round((c - h) * 60);
  if (h === 0) return `12:${String(mins).padStart(2, '0')}`;
  if (mins === 0) return `${h}`;
  return `${h}:${String(mins).padStart(2, '0')}`;
}

const byId = (arr, id) => arr.find((x) => x.id === id) || arr[0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function getCaliber(id) { return byId(CALIBERS, id); }

export function sanitizeConfig(cfg) {
  const out = { ...cfg };
  const cal = getCaliber(out.caliberId);
  out.caliberId = cal.id;
  out.action = ACTIONS.some((a) => a.id === out.action) ? out.action : 'bolt';
  out.barrel = clamp(Number(out.barrel) || cal.barrel.default, cal.barrel.min, cal.barrel.max);
  out.twist = clamp(Number(out.twist) || cal.twist.default, cal.twist.min, cal.twist.max);
  out.chassis = CHASSIS.some((c) => c.id === out.chassis) ? out.chassis : 'alloy';
  out.muzzle = MUZZLES.some((m) => m.id === out.muzzle) ? out.muzzle : 'brake';
  out.bipod = BIPODS.some((b) => b.id === out.bipod) ? out.bipod : 'carbon';
  out.trigger = TRIGGERS.some((t) => t.id === out.trigger) ? out.trigger : 'match';
  out.optic = OPTICS.some((o) => o.id === out.optic) ? out.optic : 'helix';
  out.finish = out.finish || 'od';
  out.zero = clamp(Number(out.zero) || 300, 100, 1000);
  out.bulletType = BULLETS.some((b) => b.id === out.bulletType) ? out.bulletType : 'eld';
  out.weightGr = clamp(Number(out.weightGr) || cal.weight.default, cal.weight.min, cal.weight.max);
  const qMin = cal.refCharge * 0.72;
  const qMax = cal.maxCharge * 1.04;
  out.chargeGr = clamp(Number(out.chargeGr) || cal.refCharge, qMin, qMax);
  out.jumpIn = clamp(Number(out.jumpIn) || 0.03, 0.005, 0.15);
  out.dragModel = out.dragModel === 'G1' ? 'G1' : 'G7';
  out.name = String(out.name || 'MK VII · WINDRIDER').slice(0, 26);
  // keep zero on clean 25 m steps
  out.zero = Math.round(out.zero / 25) * 25;
  return out;
}

export function pressureLimits(cal) {
  return { min: cal.refCharge * 0.72, max: cal.maxCharge, absMax: cal.maxCharge * 1.04 };
}

// ---------------------------------------------------------------------------
// Internal ballistics + rifle model
// ---------------------------------------------------------------------------
export function resolveModel(config, env) {
  const c = sanitizeConfig(config);
  const cal = getCaliber(c.caliberId);
  const bullet = byId(BULLETS, c.bulletType);
  const optic = byId(OPTICS, c.optic);
  const chassis = byId(CHASSIS, c.chassis);
  const muzzle = byId(MUZZLES, c.muzzle);
  const bipod = byId(BIPODS, c.bipod);
  const trigger = byId(TRIGGERS, c.trigger);
  const action = byId(ACTIONS, c.action);
  const air = airProps(env);

  // --- Bullet geometry from sectional density & ogive class -------------
  const sd = c.weightGr / (7000 * cal.dia * cal.dia); // lb / in^2
  const sd3 = c.weightGr / (cal.dia ** 3) / 1000; // ~5–8 for useful bullets
  const lenCal = Math.max(2.0, 1.10 + 0.49 * sd3 + bullet.lenOffset); // calibers
  const bulletLen = lenCal * cal.dia;
  const metalLenCal = Math.max(1.6, lenCal - bullet.tip);
  const bulletMassKg = c.weightGr * GRAIN_KG;
  const area = Math.PI * (cal.dia * 0.0254) ** 2 / 4;

  // --- Muzzle velocity (calibrated empirical internal-ballistics model) -
  const dL = c.barrel - cal.refBarrel;
  const barrelFactor = 1 + 0.0075 * dL - 0.00028 * dL * Math.abs(dL);
  const chargeFactor = Math.pow(c.chargeGr / cal.refCharge, 0.62);
  const weightFactor = Math.pow(cal.refWeight / c.weightGr, 0.30);
  const tempFactor = 1 + 0.00072 * (env.tempC - 15);
  const jumpVelocityFactor = 1 - 1.3 * (c.jumpIn - 0.03);
  const actionMv = action.id === 'semi' ? 0.996 : 1.0;
  const v0Fps = cal.refMv * barrelFactor * chargeFactor * weightFactor * tempFactor
    * jumpVelocityFactor * muzzle.mv * actionMv;
  const v0 = v0Fps / MPS_TO_FPS;

  // --- Chamber pressure -------------------------------------------------
  const pAtRef = cal.maxPressure * Math.pow(cal.refCharge / cal.maxCharge, 2.3);
  const tempPressure = 1 + 0.0009 * (env.tempC - 15);
  const seatPressure = 1 + 0.55 * (c.jumpIn - 0.03) * 10; // deeper seat, smaller volume
  const pressurePsi = pAtRef * Math.pow(c.chargeGr / cal.refCharge, 2.3)
    * Math.pow(c.weightGr / cal.refWeight, 0.55) * tempPressure * seatPressure;
  const pressurePct = pressurePsi / cal.maxPressure;
  const overPressure = pressurePct > 1.0001;

  // --- Ballistic coefficient --------------------------------------------
  const eff = bullet.eff * (0.70 + 0.045 * sd3);
  const bc7 = sd * eff;
  const bc1 = bc7 * G1_TO_G7_BC;
  const activeBc = c.dragModel === 'G1' ? bc1 : bc7;

  // --- Gyroscopic stability (Miller twist rule, velocity & altitude corr.)
  const tCal = c.twist / cal.dia; // twist in calibers / turn
  const l = metalLenCal;
  let stability = (30 * c.weightGr) / (cal.dia ** 3 * l * (1 + l * l) * tCal * tCal);
  stability *= Math.pow(v0Fps / 2800, 1 / 3);
  stability *= Math.exp(3.158e-5 * env.altitudeM * 3.28084);
  const stabilityLabel = stability >= 1.5 ? 'STABLE' : stability >= 1.2 ? 'MARGINAL' : stability >= 1.0 ? 'UNSTABLE' : 'KEYHOLE RISK';

  // --- Precision estimate (MOA) ----------------------------------------
  const idealJump = bullet.id === 'vld' ? 0.015 : bullet.id === 'eld' ? 0.025 : bullet.id === 'solid' ? 0.02
    : (bullet.id === 'fmj' || bullet.id === 'ap') ? 0.045 : 0.035;
  const jumpTol = bullet.id === 'vld' ? 0.014 : bullet.id === 'solid' ? 0.025 : 0.035;
  const jumpErr = Math.min(3, Math.abs(c.jumpIn - idealJump) / jumpTol);
  let moa = 0.42 * action.precision * chassis.precision * trigger.precision * optic.precision * bullet.precision;
  moa *= 1 + Math.pow(jumpErr, 1.5) * (bullet.id === 'vld' ? 0.32 : 0.17);
  if (stability < 1.5) moa += (1.5 - stability) * 1.5;
  if (stability < 1.0) moa += 2.2; // tumbling / keyholing
  const nodeErr = Math.max(0, Math.abs(pressurePct - 0.90) - 0.055);
  moa += nodeErr * 5.0;
  if (overPressure) moa *= 1.3;
  moa += Math.max(0, c.barrel - 24) * 0.011;
  if (c.barrel < 18) moa += (18 - c.barrel) * 0.03;
  // very heavy bullets in very fast twists lose a little precision; modest effect
  if (stability > 3.6) moa += (stability - 3.6) * 0.05;
  moa = Math.max(0.18, moa);
  const dispersionRad = moa * MOA_RAD * 0.38;

  // --- Rifle mass & recoil ---------------------------------------------
  const barrelKg = 0.85 + Math.pow(c.barrel / 24, 1.65) * 0.95 + Math.pow(cal.dia / 0.308, 2) * 0.36;
  const rifleMass = action.weight + chassis.weight + barrelKg + optic.weight + muzzle.weight
    + bipod.weight + 0.24; // bolt, magazine, trigger group, sling studs
  const chargeKg = c.chargeGr * GRAIN_KG;
  const momentum = bulletMassKg * v0 + chargeKg * v0 * 1.55;
  const recoilVelocity = momentum / rifleMass;
  const recoilJ = 0.5 * rifleMass * recoilVelocity * recoilVelocity;
  const feltRecoilJ = recoilJ * muzzle.recoil * action.recoil;

  // --- Sway (mrad, 1-sigma-ish amplitude units) --------------------------
  const bipodFactor = bipod.sway * (c.bipod === 'none' ? 1 : Math.pow(5.9 / rifleMass, 0.55));
  const swayMrad = clamp(0.46 * chassis.sway * bipodFactor * trigger.sway * (6.2 / rifleMass) ** 0.35, 0.2, 2.4);

  const model = {
    config: c, env, cal, bullet, optic, chassis, muzzle, bipod, trigger, action, air,
    sd, sd3, bulletLen, metalLenCal, lenCal, area, bulletMassKg,
    v0, v0Fps, barrelFactor, chargeFactor, weightFactor,
    pressurePsi, pressurePct, overPressure, maxCharge: cal.maxCharge, maxPressure: cal.maxPressure,
    bc7, bc1, activeBc, dragModel: c.dragModel,
    stability, stabilityLabel, moa, dispersionRad,
    rifleMass, recoilVelocity, recoilJ, feltRecoilJ,
    swayMrad, sightHeight: SIGHT_HEIGHT_M,
    muzzleEnergyJ: 0.5 * bulletMassKg * v0 * v0,
    supersonicRange: 0, energy1000Range: 0,
  };
  model.zeroAngle = computeZeroAngle(model, env, c.zero);
  const stats = computeRangeStats(model, env);
  model.supersonicRange = stats.supersonicRange;
  model.energy1000Range = stats.energy1000Range;
  model.transonicRange = stats.transonicRange;
  return model;
}

// ---------------------------------------------------------------------------
// Trajectory integrator
// ---------------------------------------------------------------------------
function derivatives(vx, vy, vz, wx, wz, model, kFactor) {
  const rx = vx - wx, ry = vy, rz = vz - wz;
  const vr = Math.hypot(rx, ry, rz);
  const mach = vr / model.air.sos;
  const cd = dragCd(mach, model.dragModel);
  const k = kFactor * cd * vr;
  return [-k * rx, -G0 - k * ry, -k * rz];
}

/**
 * Run a full trajectory from the muzzle.
 * elevation: extra angle above zeroed line of sight (radians, turret/LOS)
 * azimuth:   horizontal angle (radians) relative to target line
 * windFn:    optional (t, z) => { wx, wz } in m/s (air velocity)
 */
export function runTrajectory(model, env, opts = {}) {
  const {
    elevation = 0, azimuth = 0, windFn = null, dt = 0.0005, sampleEvery = 4,
    maxRange = 2800, maxTime = 9, startT = 0, startY = -model.sightHeight,
    groundStop = false, samples: wantSamples = true,
  } = opts;
  const pitch0 = elevation + model.zeroAngle;
  const cp = Math.cos(pitch0), sp = Math.sin(pitch0);
  let x = 0, y = startY, z = 0;
  let vx = model.v0 * cp * Math.sin(azimuth);
  let vy = model.v0 * sp;
  let vz = model.v0 * cp * Math.cos(azimuth);
  const rho = env ? airProps(env).rho : model.air.rho;
  const kBase = 0.5 * rho * model.area / model.bulletMassKg;
  // k = 0.5*rho*A/m * Cd * |vrel|; derivatives() computes kFactor * cd * vr
  const samples = [];
  const pushSample = (t) => {
    if (!wantSamples) return;
    const v = Math.hypot(vx, vy, vz);
    samples.push({
      t, x, y, z, vx, vy, vz, v, energy: 0.5 * model.bulletMassKg * v * v,
      mach: v / model.air.sos,
    });
  };
  pushSample(startT);
  let t = startT;
  let steps = 0;
  let hitGround = false;
  while (t - startT < maxTime && z < maxRange) {
    let w = windFn ? windFn(t, z) : null;
    if (!w) w = { wx: 0, wz: 0 };
    const k1 = derivatives(vx, vy, vz, w.wx, w.wz, model, kBase);
    // midpoint approximations with updated positions
    const h = dt;
    const vx2 = vx + 0.5 * h * k1[0], vy2 = vy + 0.5 * h * k1[1], vz2 = vz + 0.5 * h * k1[2];
    const z2 = z + 0.5 * h * vz, x2 = x + 0.5 * h * vx, y2 = y + 0.5 * h * vy;
    let w2 = windFn ? windFn(t + 0.5 * h, z2) : null;
    if (!w2) w2 = w;
    const k2 = derivatives(vx2, vy2, vz2, w2.wx, w2.wz, model, kBase);
    const vx3 = vx + 0.5 * h * k2[0], vy3 = vy + 0.5 * h * k2[1], vz3 = vz + 0.5 * h * k2[2];
    let w3 = windFn ? windFn(t + 0.5 * h, z + 0.5 * h * vz2) : null;
    if (!w3) w3 = w2;
    const k3 = derivatives(vx3, vy3, vz3, w3.wx, w3.wz, model, kBase);
    const vx4 = vx + h * k3[0], vy4 = vy + h * k3[1], vz4 = vz + h * k3[2];
    let w4 = windFn ? windFn(t + h, z + h * vz3) : null;
    if (!w4) w4 = w3;
    const k4 = derivatives(vx4, vy4, vz4, w4.wx, w4.wz, model, kBase);

    const pvx = vx, pvy = vy, pvz = vz, pz = z, px = x, py = y;
    x += (h / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
    y += (h / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
    z += (h / 6) * (vz + 2 * vz2 + 2 * vz3 + vz4);
    vx += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    vy += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    vz += (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
    t += h;
    steps++;
    if (groundStop && z > 3 && y < groundAt(z)) {
      hitGround = true;
      if (wantSamples) pushSample(t);
      break;
    }
    if (steps % sampleEvery === 0) pushSample(t);
    if (pvz > 0 && z > maxRange) break;
    if (pz > 0 && z <= pz) break;
    void px; void py; void pvx; void pvy; void pvz;
  }
  return { samples, hitGround, duration: t - startT };
}

/** Interpolate trajectory sample at a given horizontal range z. */
export function interpAtZ(samples, zTarget) {
  if (!samples.length) return null;
  if (zTarget <= samples[0].z) return samples[0];
  let lo = 0, hi = samples.length - 1;
  if (samples[hi].z < zTarget) return samples[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].z <= zTarget) lo = mid; else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const f = (zTarget - a.z) / Math.max(1e-9, b.z - a.z);
  const v = a.v + (b.v - a.v) * f;
  return {
    t: a.t + (b.t - a.t) * f,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    z: zTarget,
    vx: a.vx + (b.vx - a.vx) * f,
    vy: a.vy + (b.vy - a.vy) * f,
    vz: a.vz + (b.vz - a.vz) * f,
    v,
    energy: a.energy + (b.energy - a.energy) * f,
    mach: v / (a.mach ? (v / a.mach) : 1),
  };
}

// ---------------------------------------------------------------------------
// Zeroing
// ---------------------------------------------------------------------------
export function computeZeroAngle(model, env, zeroMeters) {
  if (zeroMeters <= 0) return 0;
  // Temporarily zero the reference so `elevation` below is the absolute bore angle.
  const savedZero = model.zeroAngle || 0;
  model.zeroAngle = 0;
  const evalY = (angle) => {
    const tr = runTrajectory(model, env, {
      elevation: angle, azimuth: 0, windFn: null, dt: 0.0006, sampleEvery: 12,
      maxRange: zeroMeters + 1.5, maxTime: 6, samples: true,
    });
    const p = interpAtZ(tr.samples, zeroMeters);
    return p ? p.y : 0;
  };
  let lo = -0.005, hi = 0.065;
  let fLo = evalY(lo);
  let fHi = evalY(hi);
  let result;
  if (fLo > 0) result = lo;
  else if (fHi < 0) result = hi;
  else {
    for (let i = 0; i < 26; i++) {
      const mid = 0.5 * (lo + hi);
      const fMid = evalY(mid);
      if (fMid < 0) { lo = mid; fLo = fMid; } else { hi = mid; fHi = fMid; }
      if (Math.abs(hi - lo) < 2e-9) break;
    }
    result = 0.5 * (lo + hi);
  }
  model.zeroAngle = savedZero;
  void fLo; void fHi;
  return result;
}

// ---------------------------------------------------------------------------
// Range card / dope
// ---------------------------------------------------------------------------
export function computeRangeStats(model, env) {
  const tr = runTrajectory(model, env, {
    elevation: 0, azimuth: 0, windFn: null, dt: 0.0009, sampleEvery: 8,
    maxRange: 3200, maxTime: 8,
  });
  let supersonicRange = 0, transonicRange = 0, energy1000Range = 0;
  for (let i = 1; i < tr.samples.length; i++) {
    const a = tr.samples[i - 1], b = tr.samples[i];
    if (!supersonicRange && a.mach >= 1 && b.mach < 1) {
      const f = (1 - a.mach) / Math.min(-1e-9, b.mach - a.mach);
      supersonicRange = a.z + (b.z - a.z) * f;
    }
    if (!transonicRange && a.mach >= 1.2 && b.mach < 1.2) {
      const f = (1.2 - a.mach) / Math.min(-1e-9, b.mach - a.mach);
      transonicRange = a.z + (b.z - a.z) * f;
    }
    if (!energy1000Range && a.energy >= 1000 && b.energy < 1000) {
      const f = (a.energy - 1000) / Math.max(1e-9, a.energy - b.energy);
      energy1000Range = a.z + (b.z - a.z) * f;
    }
  }
  if (!supersonicRange && tr.samples.length) {
    const last = tr.samples[tr.samples.length - 1];
    if (last.mach >= 1) supersonicRange = last.z;
  }
  if (!energy1000Range && tr.samples.length) {
    const last = tr.samples[tr.samples.length - 1];
    if (last.energy >= 1000) energy1000Range = last.z;
  }
  return { supersonicRange, transonicRange, energy1000Range };
}

export function makeConstWindFn(wx, wz) {
  return () => ({ wx, wz });
}

/**
 * Dope table. windFn optional (t,z)=> {wx,wz} for current conditions.
 * correctionMrad = turret windage needed (+ = right / into a left-blowing wind correction)
 */
export function computeDope(model, env, windFn = null, maxRange = 1600, step = 100) {
  const calm = runTrajectory(model, env, {
    elevation: 0, azimuth: 0, windFn: null, dt: 0.0008, sampleEvery: 8, maxRange: maxRange + 40, maxTime: 8,
  });
  const windy = windFn ? runTrajectory(model, env, {
    elevation: 0, azimuth: 0, windFn, dt: 0.0008, sampleEvery: 8, maxRange: maxRange + 40, maxTime: 8,
  }) : null;
  const rows = [];
  for (let r = step; r <= maxRange; r += step) {
    const a = interpAtZ(calm.samples, r);
    if (!a) break;
    const b = windy ? interpAtZ(windy.samples, r) : null;
    const driftM = b ? b.x - a.x : 0;
    const elevationMrad = (-a.y / r) * 1000;
    const windCorrectionMrad = (-driftM / r) * 1000;
    rows.push({
      range: r,
      dropCm: -a.y * 100,
      elevationMrad,
      elevationClicks: Math.round(elevationMrad * 10),
      driftM,
      driftCm: driftM * 100,
      windCorrectionMrad,
      windClicks: Math.round(windCorrectionMrad * 10),
      windageCm: -driftM * 100,
      velocity: a.v,
      velocityFps: a.v * MPS_TO_FPS,
      energy: a.energy,
      energyFtLb: a.energy * J_TO_FTLB,
      mach: a.mach,
      tof: a.t,
      supersonic: a.mach >= 1.0,
    });
  }
  return { rows, calm, windy };
}

// 10 mph full-value wind stats used in the armory
export function computeWindBench(model, env, rangeM = 1000) {
  const calm = runTrajectory(model, env, { elevation: 0, azimuth: 0, windFn: null, dt: 0.001, sampleEvery: 10, maxRange: rangeM + 50, maxTime: 8 });
  const windy = runTrajectory(model, env, {
    elevation: 0, azimuth: 0, windFn: makeConstWindFn(10 * MPH_TO_MPS, 0), dt: 0.001, sampleEvery: 10, maxRange: rangeM + 50, maxTime: 8,
  });
  const a = interpAtZ(calm.samples, rangeM);
  const b = interpAtZ(windy.samples, rangeM);
  const out = { range: rangeM, dropM: a ? -a.y : 0, driftM: a && b ? b.x - a.x : 0, tof: a ? a.t : 0, velocity: a ? a.v : 0, energy: a ? a.energy : 0 };
  return out;
}

/**
 * Plan the actual shot at trigger pull. Returns samples (for real-time
 * playback), predicted impact event and the firing solution at target range.
 */
export function planShot(model, env, shot) {
  const { aimYaw, aimPitch, elevationMrad = 0, windageMrad = 0, dispersion = null, windFn, t0 = 0 } = shot;
  const dispYaw = dispersion ? dispersion.yaw : 0;
  const dispPitch = dispersion ? dispersion.pitch : 0;
  const elevation = aimPitch + elevationMrad * 0.001 + dispPitch;
  const azimuth = aimYaw + windageMrad * 0.001 + dispYaw;
  return runTrajectory(model, env, {
    elevation, azimuth, windFn, dt: 0.0005, sampleEvery: 4, maxRange: 3000, maxTime: 9,
    samples: true, startT: t0,
  });
}

/** Box–Muller normal random. */
export function gaussian() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Per-shot angular dispersion from the rifle's precision cone. */
export function shotDispersion(model, rng = Math.random) {
  // Box–Muller with injectable rng
  const u = Math.max(1e-9, rng()), v = rng();
  const r = Math.sqrt(-2 * Math.log(u));
  const yaw = r * Math.cos(2 * Math.PI * v) * model.dispersionRad;
  const pitch = r * Math.sin(2 * Math.PI * v) * model.dispersionRad;
  return { yaw, pitch };
}

/** Side-profile curve points for the shot-analysis sparkline. */
export function buildDropProfile(samples, maxRange) {
  const pts = [];
  const step = Math.max(1, Math.floor(samples.length / 90));
  for (let i = 0; i < samples.length; i += step) {
    const p = samples[i];
    pts.push([p.z / maxRange, -p.y]);
  }
  const last = samples[samples.length - 1];
  if (last) pts.push([last.z / maxRange, -last.y]);
  return pts;
}

export { clamp };
