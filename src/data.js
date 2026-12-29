// ---------------------------------------------------------------------------
// LONGSHOT — game data: calibers, components, optics, missions and palettes
// All ballistic numbers are SI internally; source data uses common US units.
// ---------------------------------------------------------------------------

export const CALIBERS = [
  {
    id: '223', name: '.223 Remington', short: '.223 Rem', dia: 0.224,
    caseLen: 1.76, maxCoal: 2.26, capacityGr: 28.5,
    refWeight: 77, refCharge: 24.0, refMv: 2700, refBarrel: 24, refTwist: 8,
    maxCharge: 25.2, maxPressure: 55000,
    weight: { min: 35, max: 90, default: 77 },
    barrel: { min: 16, max: 28, default: 24 },
    twist: { min: 6.5, max: 14, default: 8 },
    boltMag: 5, semiMag: 10,
    blurb: 'High-velocity varmint round. Cheap to shoot, humbled by wind at distance.',
  },
  {
    id: '243', name: '.243 Winchester', short: '.243 Win', dia: 0.243,
    caseLen: 2.045, maxCoal: 2.71, capacityGr: 53,
    refWeight: 105, refCharge: 42.0, refMv: 3000, refBarrel: 26, refTwist: 8,
    maxCharge: 44.5, maxPressure: 60000,
    weight: { min: 55, max: 115, default: 105 },
    barrel: { min: 18, max: 30, default: 26 },
    twist: { min: 7, max: 14, default: 8 },
    boltMag: 5, semiMag: 10,
    blurb: 'Flat-shooting 6mm. Light recoil with enough legs for 1,000 m steel.',
  },
  {
    id: '65cm', name: '6.5 Creedmoor', short: '6.5 CM', dia: 0.264,
    caseLen: 1.92, maxCoal: 2.825, capacityGr: 52.5,
    refWeight: 140, refCharge: 41.5, refMv: 2700, refBarrel: 26, refTwist: 8,
    maxCharge: 43.5, maxPressure: 62000,
    weight: { min: 95, max: 156, default: 140 },
    barrel: { min: 16, max: 30, default: 26 },
    twist: { min: 7, max: 12, default: 8 },
    boltMag: 5, semiMag: 10,
    blurb: 'The long-range all-rounder. Slippery high-BC bullets and modest recoil.',
  },
  {
    id: '308', name: '.308 Winchester', short: '.308 Win', dia: 0.308,
    caseLen: 2.015, maxCoal: 2.80, capacityGr: 56,
    refWeight: 175, refCharge: 43.5, refMv: 2600, refBarrel: 24, refTwist: 10,
    maxCharge: 45.2, maxPressure: 62000,
    weight: { min: 110, max: 220, default: 175 },
    barrel: { min: 14, max: 30, default: 24 },
    twist: { min: 8, max: 14, default: 10 },
    boltMag: 5, semiMag: 10,
    blurb: 'The benchmark. Forgiving, efficient and still competitive past 800 m.',
  },
  {
    id: '300wm', name: '.300 Winchester Magnum', short: '.300 WM', dia: 0.308,
    caseLen: 2.62, maxCoal: 3.34, capacityGr: 87,
    refWeight: 208, refCharge: 74.0, refMv: 2900, refBarrel: 26, refTwist: 10,
    maxCharge: 78.0, maxPressure: 65000,
    weight: { min: 150, max: 230, default: 208 },
    barrel: { min: 20, max: 30, default: 26 },
    twist: { min: 8, max: 13, default: 10 },
    boltMag: 4, semiMag: 8,
    blurb: 'Belted magnum horsepower. Flat trajectory, sharp recoil, serious reach.',
  },
  {
    id: '338lm', name: '.338 Lapua Magnum', short: '.338 LM', dia: 0.338,
    caseLen: 2.70, maxCoal: 3.68, capacityGr: 108,
    refWeight: 285, refCharge: 88.5, refMv: 2750, refBarrel: 27, refTwist: 9.5,
    maxCharge: 93.0, maxPressure: 65000,
    weight: { min: 225, max: 300, default: 285 },
    barrel: { min: 22, max: 32, default: 27 },
    twist: { min: 8, max: 12, default: 9.5 },
    boltMag: 4, semiMag: 8,
    blurb: 'ELR hammer. Heavy high-BC projectiles carry energy beyond a mile.',
  },
  {
    id: '50bmg', name: '.50 BMG', short: '.50 BMG', dia: 0.510,
    caseLen: 3.91, maxCoal: 5.45, capacityGr: 293,
    refWeight: 750, refCharge: 225, refMv: 2750, refBarrel: 29, refTwist: 15,
    maxCharge: 240, maxPressure: 54000,
    weight: { min: 647, max: 800, default: 750 },
    barrel: { min: 26, max: 36, default: 29 },
    twist: { min: 10, max: 18, default: 15 },
    boltMag: 5, semiMag: 10,
    blurb: 'Anti-materiel sledgehammer. Absurd energy, expensive recoil, huge splash.',
  },
];

export const BULLETS = [
  {
    id: 'hpbt', name: 'HPBT Match', short: 'HPBT', eff: 0.95, lenOffset: 0.00, tip: 0,
    precision: 1.00, terminal: 'match', color: '#b98a54',
    blurb: 'Open-tip match bullet. Consistent, tolerant of seating depth.',
  },
  {
    id: 'vld', name: 'VLD Target', short: 'VLD', eff: 1.03, lenOffset: 0.10, tip: 0,
    precision: 1.02, terminal: 'match', color: '#c69a5d',
    blurb: 'Very low drag secant ogive. Best BC, fussy about seating depth.',
  },
  {
    id: 'eld', name: 'Polymer Tip Match', short: 'ELD-M', eff: 1.035, lenOffset: 0.16, tip: 0.16,
    precision: 1.03, terminal: 'expanding', color: '#d14f3c',
    blurb: 'Ballistic-tip match bullet. High BC with violent expansion on game.',
  },
  {
    id: 'fmj', name: 'FMJ / Ball', short: 'FMJ', eff: 0.76, lenOffset: -0.14, tip: 0,
    precision: 0.90, terminal: 'ball', color: '#b07b4b',
    blurb: 'Full metal jacket. Cheap, dependable, draggy and a poor expander.',
  },
  {
    id: 'sp', name: 'Soft Point', short: 'SP', eff: 0.79, lenOffset: -0.05, tip: 0,
    precision: 0.93, terminal: 'expanding', color: '#a86a3d',
    blurb: 'Exposed lead tip. Expands hard, sheds velocity quickly.',
  },
  {
    id: 'rn', name: 'Round Nose Subsonic', short: 'RN Sub', eff: 0.52, lenOffset: -0.26, tip: 0,
    precision: 0.86, terminal: 'expanding', color: '#9c7448',
    blurb: 'Blunt subsonic bullet. Tiny drag box; stability stays high.',
  },
  {
    id: 'solid', name: 'CNC Solid', short: 'Solid', eff: 1.04, lenOffset: 0.12, tip: 0.10,
    precision: 1.04, terminal: 'solid', color: '#c9a15e',
    blurb: 'Lathe-turned copper alloy. Superb BC and straight-line penetration.',
  },
  {
    id: 'ap', name: 'AP / Tungsten Core', short: 'AP', eff: 0.82, lenOffset: 0.05, tip: 0.05,
    precision: 0.88, terminal: 'ap', color: '#3b3f45',
    blurb: 'Hardened penetrator. Longer for its weight, tough on barrels and BC.',
  },
];

export const DRAG_MODELS = [
  { id: 'G7', name: 'G7', blurb: 'Boat-tail / spitzer. Correct choice for modern match bullets.' },
  { id: 'G1', name: 'G1', blurb: 'Legacy flat-base standard. BC looks ~2× larger; drag curve differs.' },
];

export const ACTIONS = [
  { id: 'bolt', name: 'Bolt Action', weight: 0.78, precision: 1.00, cycle: 1.15, recoil: 1.00, blurb: 'Stiff, accurate, slow follow-up.' },
  { id: 'semi', name: 'Semi-Auto', weight: 1.10, precision: 1.16, cycle: 0.38, recoil: 0.90, blurb: 'Fast follow-up. Slightly less precise, heavier.' },
];

export const CHASSIS = [
  { id: 'carbon', name: 'Carbon Vertex', weight: 1.05, sway: 0.92, precision: 0.94, blurb: 'Skeletonised carbon. Light to carry, lively on the bags.', color2: '#222725' },
  { id: 'alloy', name: 'Alloy Ridge', weight: 1.55, sway: 0.80, precision: 1.00, blurb: 'Machined 6061 chassis with full-length ARCA rail.' },
  { id: 'magnesium', name: 'Magnesium ELR', weight: 1.88, sway: 0.71, precision: 1.04, blurb: 'Heavy bench-style chassis. Sits rock steady.', color2: '#2a2e30' },
  { id: 'walnut', name: 'Walnut Classic', weight: 1.30, sway: 0.98, precision: 0.97, blurb: 'Hand-checkered walnut. Beautiful, honest, a touch light in the rear.', wood: true },
];

export const MUZZLES = [
  { id: 'none', name: 'Threaded Cap', weight: 0.04, recoil: 1.00, mv: 1.000, noise: 1.00, len: 0.5, blurb: 'Nothing but bare crown and threads.' },
  { id: 'brake', name: 'Titan Brake', weight: 0.15, recoil: 0.64, mv: 1.000, noise: 1.16, len: 2.6, blurb: 'Three-port brake. Cuts felt recoil, adds blast.' },
  { id: 'suppressor', name: 'Eclipse Suppressor', weight: 0.48, recoil: 0.78, mv: 1.003, noise: 0.42, len: 5.8, blurb: 'Tames report and recoil. Adds a hair of velocity.' },
  { id: 'compact', name: 'Stubby Brake', weight: 0.10, recoil: 0.80, mv: 1.000, noise: 1.10, len: 1.6, blurb: 'Short two-chamber brake. Light and loud.' },
];

export const BIPODS = [
  { id: 'none', name: 'No Bipod', weight: 0.0, sway: 1.30, blurb: 'Free-recoil off the pack. Hard to hold steady.' },
  { id: 'carbon', name: 'Carbon Bipod', weight: 0.34, sway: 0.80, blurb: 'Light, quick to deploy, good on the mat.' },
  { id: 'heavy', name: 'Heavy LR Bipod', weight: 0.78, sway: 0.66, blurb: 'Wide stance, spiked feet. Maximum stability.' },
];

export const TRIGGERS = [
  { id: 'factory', name: 'Factory', pull: 3.5, precision: 0.99, sway: 1.00, blurb: '3.5 lb pull. Safe and predictable.' },
  { id: 'match', name: 'Match', pull: 2.0, precision: 0.95, sway: 0.98, blurb: '2.0 lb single stage. Crisp break.' },
  { id: 'elite', name: 'Elite Bench', pull: 1.0, precision: 0.91, sway: 0.96, blurb: '1.0 lb jewel-like break. No slack.' },
];

export const OPTICS = [
  {
    id: 'meridian', name: 'Meridian 3–15×44', short: 'Meridian 3–15×44', minZoom: 3, maxZoom: 15,
    weight: 0.62, precision: 0.96, reticle: 'milhash', ffp: true, tube: 30,
    blurb: 'Hunting-long-range crossover. Light with a clean mil-hash reticle.',
  },
  {
    id: 'helix', name: 'Helix 5–25×50 FFP', short: 'Helix 5–25×50', minZoom: 5, maxZoom: 25,
    weight: 0.74, precision: 0.93, reticle: 'tree', ffp: true, tube: 34,
    blurb: 'First-focal-plane Christmas tree. The do-everything precision optic.',
  },
  {
    id: 'sentinel', name: 'Sentinel 6–36×56 FFP', short: 'Sentinel 6–36×56', minZoom: 6, maxZoom: 36,
    weight: 1.00, precision: 0.97, reticle: 'tree', ffp: true, tube: 34,
    blurb: 'Big glass for tiny targets. Heavy, brilliant in low light.',
  },
  {
    id: 'classic', name: 'Classic 4–12×40 SFP', short: 'Classic 4–12×40', minZoom: 4, maxZoom: 12,
    weight: 0.44, precision: 1.03, reticle: 'duplex', ffp: false, tube: 25,
    blurb: 'Second-plane duplex. Reticle subtensions true at 12×. Featherweight.',
  },
  {
    id: 'recon', name: 'Recon 1–6×24 LPVO', short: 'Recon 1–6×24', minZoom: 1, maxZoom: 6,
    weight: 0.38, precision: 1.12, reticle: 'circle', ffp: true, tube: 30,
    blurb: 'Low-power variable with illuminated circle-dot. Not built for 1,000 m.',
  },
];

export const FINISHES = [
  { id: 'od', name: 'Olive Drab', main: '#4f5b3e', dark: '#303827', accent: '#ff7a2f', swatch: '#5c6848', wood: false },
  { id: 'graphite', name: 'Graphite', main: '#343a3f', dark: '#1c2023', accent: '#ff7a2f', swatch: '#3d444a', wood: false },
  { id: 'tan', name: 'Coyote Tan', main: '#8b7b62', dark: '#554a3b', accent: '#23272a', swatch: '#a39173', wood: false },
  { id: 'steel', name: 'Raw Steel', main: '#858c8e', dark: '#4d5456', accent: '#ff7a2f', swatch: '#9aa1a2', wood: false },
  { id: 'arctic', name: 'Arctic Camo', main: '#c9cdc9', dark: '#7d8b8d', accent: '#2f3c42', swatch: '#d8dcd8', wood: false, camo: true },
  { id: 'oxblood', name: 'Oxblood', main: '#6d2b28', dark: '#3e1918', accent: '#d6b28a', swatch: '#813a34', wood: false },
  { id: 'walnut', name: 'Oil Walnut', main: '#6f4528', dark: '#3e2616', accent: '#d7b486', swatch: '#7e5130', wood: true },
];

export const PRESETS = [
  {
    id: 'windrider', name: 'Windrider 6.5', note: 'Balanced 6.5 CM precision rig',
    config: {
      name: 'MK VII · WINDRIDER', caliberId: '65cm', action: 'bolt', barrel: 26, twist: 8,
      chassis: 'carbon', muzzle: 'brake', bipod: 'carbon', trigger: 'match', optic: 'helix', finish: 'od',
      zero: 300, bulletType: 'eld', weightGr: 140, chargeGr: 41.5, jumpIn: 0.030, dragModel: 'G7',
    },
  },
  {
    id: 'mile', name: 'Mile Marker .338', note: 'Heavy ELR .338 Lapua Magnum',
    config: {
      name: 'M1 · MILE MARKER', caliberId: '338lm', action: 'bolt', barrel: 29, twist: 9.5,
      chassis: 'magnesium', muzzle: 'brake', bipod: 'heavy', trigger: 'elite', optic: 'sentinel', finish: 'tan',
      zero: 300, bulletType: 'solid', weightGr: 285, chargeGr: 90.0, jumpIn: 0.025, dragModel: 'G7',
    },
  },
  {
    id: 'hunter', name: 'Timber .308', note: 'Classic walnut hunting rifle',
    config: {
      name: 'MODEL 70 · TIMBER', caliberId: '308', action: 'bolt', barrel: 22, twist: 10,
      chassis: 'walnut', muzzle: 'none', bipod: 'none', trigger: 'factory', optic: 'classic', finish: 'walnut',
      zero: 200, bulletType: 'sp', weightGr: 165, chargeGr: 43.0, jumpIn: 0.040, dragModel: 'G7',
    },
  },
  {
    id: 'scout', name: 'Coyote .223', note: 'Light, fast, flat-shooting .223',
    config: {
      name: 'AR-15 · COYOTE', caliberId: '223', action: 'semi', barrel: 20, twist: 8,
      chassis: 'carbon', muzzle: 'compact', bipod: 'carbon', trigger: 'match', optic: 'meridian', finish: 'graphite',
      zero: 200, bulletType: 'vld', weightGr: 77, chargeGr: 24.2, jumpIn: 0.020, dragModel: 'G7',
    },
  },
];

// ---------------------------------------------------------------------------
// Environments & themes
// ---------------------------------------------------------------------------

export const THEMES = {
  dawn: {
    name: 'Dawn', sky: ['#1b2f4b', '#587896', '#e6b58f'], haze: '#e3b696',
    sun: { az: -7.5, el: 1.86, size: 16, color: '#ffd7a0', glow: 'rgba(255,188,120,0.34)' },
    cloud: 'rgba(255,213,184,', cloudAmt: 0.52,
    farRock: '#6c7b91', farLight: '#c9a998', snow: '#efe6dc', snowLine: 2.28,
    midHill: '#4e5d60', midLit: '#7f7e6e',
    groundFar: '#b18f6f', groundMid: '#75694b', groundNear: '#3e3f2d',
    meadow: '#6f6946', meadowLit: '#958a5c',
    fieldGold: '#a3834f', fieldGreen: '#596b47', fieldPlow: '#5a4a3a', fieldFar: '#746f4e',
    rowA: 'rgba(45,42,26,0.22)', rowB: 'rgba(255,214,148,0.12)',
    treeDark: '#283329', treeLit: '#5c5a34', trunk: '#372b20', rock: '#7f776a',
    road: '#9a8167', roadDark: '#665340', flag: '#ff6b2c', snowCap: 0.92,
    grain: 0.05, vignette: 0.42, menuPitch: 2.15,
  },
  clear: {
    name: 'High Pressure', sky: ['#1c4c82', '#4e88ba', '#c6d9de'], haze: '#cdd8d3',
    sun: { az: 9.5, el: 5.4, size: 15, color: '#fff8e8', glow: 'rgba(255,244,214,0.27)' },
    cloud: 'rgba(255,255,255,', cloudAmt: 0.85,
    farRock: '#60738c', farLight: '#a9b4c1', snow: '#f5f3ee', snowLine: 2.34,
    midHill: '#485f58', midLit: '#8b9472',
    groundFar: '#b0ad8d', groundMid: '#787c4e', groundNear: '#445031',
    meadow: '#78804e', meadowLit: '#a2a060',
    fieldGold: '#b69d58', fieldGreen: '#5a7c44', fieldPlow: '#6d5b44', fieldFar: '#7e8256',
    rowA: 'rgba(40,48,25,0.20)', rowB: 'rgba(255,248,200,0.12)',
    treeDark: '#243b2b', treeLit: '#5d7a3d', trunk: '#3d2f21', rock: '#8e8a7d',
    road: '#b29a78', roadDark: '#79654c', flag: '#ff7226', snowCap: 0.86,
    grain: 0.045, vignette: 0.40, menuPitch: 2.1,
  },
  golden: {
    name: 'Golden Hour', sky: ['#27425f', '#7b8fa3', '#f2c696'], haze: '#e7c59f',
    sun: { az: 6.8, el: 2.6, size: 17, color: '#ffe0a9', glow: 'rgba(255,196,128,0.38)' },
    cloud: 'rgba(255,222,190,', cloudAmt: 0.62,
    farRock: '#6e7688', farLight: '#d6ad8e', snow: '#f1e4d6', snowLine: 2.22,
    midHill: '#4c5854', midLit: '#92835c',
    groundFar: '#bf9b77', groundMid: '#8a754c', groundNear: '#4f462e',
    meadow: '#8b7747', meadowLit: '#b89b5b',
    fieldGold: '#b78d4b', fieldGreen: '#626b42', fieldPlow: '#5d4635', fieldFar: '#85754d',
    rowA: 'rgba(52,40,22,0.22)', rowB: 'rgba(255,220,150,0.14)',
    treeDark: '#2b3528', treeLit: '#776b37', trunk: '#3d2d1f', rock: '#8e7d69',
    road: '#b2926b', roadDark: '#755b42', flag: '#ff6326', snowCap: 0.94,
    grain: 0.055, vignette: 0.43, menuPitch: 2.18,
  },
  alpine: {
    name: 'Alpine Overcast', sky: ['#3d566a', '#7f99aa', '#d2d9d8'], haze: '#c8d3d6',
    sun: { az: -4.0, el: 4.2, size: 10, color: '#f4f1e4', glow: 'rgba(235,240,238,0.22)' },
    cloud: 'rgba(236,241,242,', cloudAmt: 1.0,
    farRock: '#60728a', farLight: '#b6c2ce', snow: '#f1f4f4', snowLine: 1.98,
    midHill: '#465b5c', midLit: '#80918a',
    groundFar: '#a9adb0', groundMid: '#69705d', groundNear: '#3c4438',
    meadow: '#6f775f', meadowLit: '#9aa083',
    fieldGold: '#9f9665', fieldGreen: '#5d7056', fieldPlow: '#635a4d', fieldFar: '#888b77',
    rowA: 'rgba(32,42,34,0.20)', rowB: 'rgba(238,244,238,0.16)',
    treeDark: '#243632', treeLit: '#526b5d', trunk: '#3a3028', rock: '#7e8789',
    road: '#a6a092', roadDark: '#68645b', flag: '#ff7a2f', snowCap: 1.0,
    grain: 0.06, vignette: 0.44, menuPitch: 2.35,
  },
  mesa: {
    name: 'Desert Dusk', sky: ['#251f42', '#7a4d6f', '#f2a270'], haze: '#e8a27f',
    sun: { az: -8.5, el: 2.25, size: 20, color: '#ffd095', glow: 'rgba(255,150,96,0.42)' },
    cloud: 'rgba(255,186,155,', cloudAmt: 0.5,
    farRock: '#6f5d75', farLight: '#d79b82', snow: '#f3d6c2', snowLine: 9.0,
    midHill: '#5a4147', midLit: '#9b6552',
    groundFar: '#b5775f', groundMid: '#87563f', groundNear: '#4a3329',
    meadow: '#8f6344', meadowLit: '#bf8757',
    fieldGold: '#b0804e', fieldGreen: '#6f6d48', fieldPlow: '#5d4139', fieldFar: '#8c6750',
    rowA: 'rgba(50,30,25,0.24)', rowB: 'rgba(255,190,140,0.14)',
    treeDark: '#332c30', treeLit: '#77584a', trunk: '#3a2a25', rock: '#9a6f62',
    road: '#b3866c', roadDark: '#755142', flag: '#ff8a35', snowCap: 0.0,
    grain: 0.06, vignette: 0.46, menuPitch: 2.2,
  },
};

// ---------------------------------------------------------------------------
// Missions / contracts
// ---------------------------------------------------------------------------

export const MISSIONS = [
  {
    id: 'cold-bore', code: 'OP-01', name: 'Cold Bore', location: 'Windmere Valley · 06:14',
    difficulty: 'STANDARD', theme: 'dawn', zoom: 10, timeLimit: 180, ammo: 7,
    tagline: 'Three hostiles. One valley. A gentle crosswind to wake the barrel.',
    brief: 'A raider overwatch team is dug in along the old valley road. Intel has marked three firing positions between 340 m and 620 m. The wind is light and left-to-right; verify it on the range flags before you break the trigger.',
    intel: ['3 hostiles', '340–620 m', '4 mph crosswind'],
    env: { tempC: 12, pressureHpa: 1014, humidity: 58, altitudeM: 480 },
    wind: { baseMph: 4.2, gustMph: 1.4, clock: 9, shiftClock: 0.35, shear: 0.25, timeRate: 0.55 },
    targets: [
      { x: -2.8, z: 340, move: null },
      { x: 2.4, z: 470, move: null },
      { x: -3.6, z: 615, move: null },
    ],
  },
  {
    id: 'crosswind', code: 'OP-02', name: 'Crosswind', location: "Cooper's Draw · 13:40",
    difficulty: 'MODERATE', theme: 'clear', zoom: 11, timeLimit: 180, ammo: 8,
    tagline: 'A full-value gale pushes across the draw. Read the flags or eat dirt.',
    brief: 'Four hostiles are crossing the open pasture in Cooper\'s Draw. A steady right-to-left wind is running the length of the draw with stronger gusts rolling off the ridge. One target is patrolling on foot — lead him.',
    intel: ['4 hostiles', '430–820 m', '8 mph crosswind'],
    env: { tempC: 23, pressureHpa: 1007, humidity: 42, altitudeM: 610 },
    wind: { baseMph: 8.4, gustMph: 3.2, clock: 3, shiftClock: 0.7, shear: 0.42, timeRate: 0.85 },
    targets: [
      { x: 3.2, z: 430, move: null },
      { x: -4.8, z: 585, move: null },
      { x: 6.0, z: 700, move: { amp: 6.5, speed: 1.15, phase: 0.8 } },
      { x: 1.5, z: 820, move: null },
    ],
  },
  {
    id: 'long-walk', code: 'OP-03', name: 'The Long Walk', location: 'Ashfall Basin · 18:25',
    difficulty: 'HARD', theme: 'golden', zoom: 12, timeLimit: 210, ammo: 9,
    tagline: 'Five targets out to 1,080 m in a shifting, shearing evening breeze.',
    brief: 'A supply column has stopped at the Ashfall farmstead. Five hostiles are holding the lane from the near fence to the far treeline. The evening breeze is fishtailing down the basin and shearing hard with distance — watch the flags at each hundred.',
    intel: ['5 hostiles', '610–1,080 m', '6 mph shifting'],
    env: { tempC: 17, pressureHpa: 1004, humidity: 50, altitudeM: 720 },
    wind: { baseMph: 6.2, gustMph: 2.4, clock: 7, shiftClock: 2.5, shear: 0.9, timeRate: 0.95 },
    targets: [
      { x: -2.5, z: 620, move: null },
      { x: 3.8, z: 760, move: null },
      { x: -5.5, z: 880, move: { amp: 7.0, speed: 1.0, phase: 2.1 } },
      { x: 2.0, z: 980, move: null },
      { x: 5.8, z: 1080, move: null },
    ],
  },
  {
    id: 'thin-air', code: 'OP-04', name: 'Thin Air', location: 'Cathedral Peaks · 09:05',
    difficulty: 'EXPERT', theme: 'alpine', zoom: 14, timeLimit: 210, ammo: 9,
    tagline: 'High altitude, thin cold air and a headwind pouring down the cirque.',
    brief: 'At 2,650 m the air is thin and cold: the bullet flies faster and drops less than your range card at sea level predicts. Four hostiles hold the moraine between 880 m and 1,280 m. A gusty headwind is pouring down the valley.',
    intel: ['5 hostiles', '880–1,280 m', '7.5 mph head/cross'],
    env: { tempC: 1, pressureHpa: 872, humidity: 46, altitudeM: 2650 },
    wind: { baseMph: 7.6, gustMph: 3.0, clock: 1, shiftClock: 0.9, shear: -0.25, timeRate: 1.0 },
    targets: [
      { x: 3.4, z: 880, move: null },
      { x: -4.2, z: 1010, move: null },
      { x: -8.4, z: 1090, move: { amp: 6.0, speed: 0.9, phase: 4.0 } },
      { x: 2.6, z: 1180, move: null },
      { x: -1.8, z: 1280, move: null },
    ],
  },
  {
    id: 'the-mile', code: 'OP-05', name: 'The Mile', location: 'No Man\'s Mesa · 19:32',
    difficulty: 'ELITE', theme: 'mesa', zoom: 16, timeLimit: 240, ammo: 11,
    tagline: 'Four targets beyond 1.2 km in the last light of a desert dusk.',
    brief: 'This is the shot they write about. Four hostiles are dug in on the mesa from 1,240 m to 1,600 m — a full mile. The air is hot and dry, the light is failing, and a shifty crosswind tumbles off the rim. Bring enough cartridge, enough magnification and a very steady heart.',
    intel: ['4 hostiles', '1,240–1,600 m', '5.5 mph shifting'],
    env: { tempC: 29, pressureHpa: 1002, humidity: 18, altitudeM: 1350 },
    wind: { baseMph: 5.6, gustMph: 2.7, clock: 4.2, shiftClock: 1.6, shear: 0.7, timeRate: 1.05 },
    targets: [
      { x: -6.0, z: 1240, move: { amp: 8.0, speed: 0.85, phase: 1.0 } },
      { x: 4.5, z: 1410, move: null },
      { x: -2.5, z: 1510, move: null },
      { x: 7.5, z: 1600, move: null },
    ],
  },
];

export const DEFAULT_CONFIG = { ...PRESETS[0].config };

export const DIFF_COLORS = {
  STANDARD: '#9ed48a', MODERATE: '#f0c56a', HARD: '#ff9b54', EXPERT: '#ff7a5c', ELITE: '#ff5b4d',
};
