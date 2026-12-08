import * as THREE from '../vendor/three.module.js';
import { textures } from './textures.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function standard(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.12,
    flatShading: opts.flatShading ?? true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

function box(w, h, d, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
}

function cyl(r1, r2, h, seg, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
}

function cone(r, h, seg, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
}

function sphere(r, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(4, seg / 2)), material);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  return m;
}

export function makeGlowSprite(color = 0xffffff, size = 1, opacity = 0.8) {
  const mat = new THREE.SpriteMaterial({
    map: textures.get('glow'), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  return s;
}

export function makeBlobShadow(size = 1.15, opacity = 0.5) {
  const mat = new THREE.MeshBasicMaterial({
    map: textures.get('glow'), color: 0x000000, transparent: true, opacity,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  m.renderOrder = 1;
  return m;
}

export function buildWeapon(type) {
  const g = new THREE.Group();
  const steel = standard(0x252523, { roughness: 0.5, metalness: 0.65 });
  const dark = standard(0x111110, { roughness: 0.7, metalness: 0.5 });
  const wood = standard(0x5c3a20, { roughness: 0.85, metalness: 0.05 });
  const brass = standard(0x9b7c3a, { roughness: 0.45, metalness: 0.7 });
  const accent = standard(0x7d2b1d, { roughness: 0.6, metalness: 0.45 });
  const muzzle = new THREE.Object3D();
  let spinner = null;
  if (type === 'pistol') {
    g.add(box(0.075, 0.08, 0.34, steel, 0, 0.02, -0.12));
    g.add(box(0.06, 0.065, 0.3, dark, 0, 0.07, -0.12));
    g.add(box(0.07, 0.17, 0.1, dark, 0, -0.11, 0.035, -0.22));
    g.add(box(0.078, 0.03, 0.09, brass, 0, 0.11, -0.02));
    g.add(box(0.035, 0.04, 0.035, steel, 0, 0.075, -0.3));
    muzzle.position.set(0, 0.075, -0.34);
  } else if (type === 'shotgun') {
    g.add(box(0.11, 0.14, 0.38, steel, 0, 0.02, -0.05));
    g.add(cyl(0.047, 0.052, 0.68, 8, dark, 0, 0.06, -0.48, Math.PI / 2));
    g.add(cyl(0.025, 0.025, 0.66, 6, brass, 0, -0.02, -0.46, Math.PI / 2));
    g.add(box(0.13, 0.09, 0.24, wood, 0, -0.07, -0.32));
    g.add(box(0.1, 0.16, 0.26, wood, 0, -0.04, 0.22, 0.12));
    g.add(box(0.105, 0.1, 0.2, dark, 0, 0.01, 0.12));
    g.add(box(0.15, 0.03, 0.08, accent, 0, 0.11, -0.12));
    g.add(box(0.035, 0.05, 0.08, brass, 0, 0.115, -0.24));
    muzzle.position.set(0, 0.06, -0.83);
  } else if (type === 'chaingun') {
    g.add(box(0.19, 0.19, 0.34, steel, 0, 0.01, -0.02));
    g.add(box(0.16, 0.12, 0.16, dark, 0, -0.1, 0.1));
    spinner = new THREE.Group();
    spinner.position.set(0, 0.03, -0.24);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      spinner.add(cyl(0.022, 0.022, 0.55, 6, i % 2 ? steel : brass, Math.cos(a) * 0.062, Math.sin(a) * 0.062, 0, Math.PI / 2));
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 6, 12), dark);
    ring.position.z = -0.44;
    spinner.add(ring);
    g.add(spinner);
    g.add(box(0.12, 0.12, 0.24, accent, 0, -0.04, 0.16));
    g.add(cyl(0.09, 0.09, 0.14, 8, dark, 0.14, 0, 0.04, 0, 0, Math.PI / 2));
    muzzle.position.set(0, 0.03, -0.55);
  }
  muzzle.name = 'muzzle';
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.spinner = spinner;
  return g;
}

export function buildMarine(weaponType = 'pistol') {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const suit = standard(0x3f4933, { roughness: 0.86, metalness: 0.1 });
  const suitDark = standard(0x272d20, { roughness: 0.9, metalness: 0.08 });
  const armor = standard(0x4e593d, { roughness: 0.6, metalness: 0.34 });
  const armorEdge = standard(0x7e8259, { roughness: 0.42, metalness: 0.6 });
  const rubber = standard(0x181916, { roughness: 0.92 });
  const skin = standard(0xa8755a, { roughness: 0.85 });
  const visor = standard(0x10251a, { emissive: 0x6bff98, emissiveIntensity: 1.35, roughness: 0.2, metalness: 0.6 });
  const packLight = standard(0x221b12, { emissive: 0xd7492b, emissiveIntensity: 0.8 });

  // hips / belt
  body.add(box(0.44, 0.2, 0.29, suitDark, 0, 0.95, 0));
  body.add(box(0.48, 0.07, 0.32, rubber, 0, 1.02, 0));
  body.add(box(0.1, 0.08, 0.05, armorEdge, 0.02, 1.02, -0.18));

  // legs
  const legs = {};
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.145, 0.93, 0);
    const upper = box(0.22, 0.45, 0.25, suit, 0, -0.2, 0);
    hip.add(upper);
    hip.add(box(0.24, 0.1, 0.27, armor, 0, -0.38, -0.01));
    const knee = new THREE.Group();
    knee.position.set(0, -0.41, 0);
    knee.add(box(0.185, 0.4, 0.21, suitDark, 0, -0.19, 0));
    knee.add(box(0.2, 0.17, 0.27, armor, 0, -0.33, -0.04));
    const boot = box(0.22, 0.16, 0.38, rubber, 0, -0.46, -0.07);
    knee.add(boot);
    hip.add(knee);
    body.add(hip);
    legs[side === -1 ? 'L' : 'R'] = { hip, knee };
  }

  // torso
  const torso = new THREE.Group();
  torso.position.set(0, 1.31, 0);
  const chest = box(0.59, 0.55, 0.35, suit, 0, 0, 0);
  torso.add(chest);
  torso.add(box(0.63, 0.3, 0.12, armor, 0, 0.08, -0.21));
  torso.add(box(0.3, 0.2, 0.06, armorEdge, 0, 0.15, -0.28));
  torso.add(box(0.12, 0.1, 0.04, standard(0x3d2a1e, { emissive: 0x5b2a13, emissiveIntensity: 0.4 }), 0, -0.04, -0.3));
  for (let i = 0; i < 3; i++) torso.add(box(0.07, 0.035, 0.04, rubber, -0.2 + i * 0.08, 0.2, -0.28));
  body.add(torso);

  // backpack: compact life-support unit with a pair of status lamps
  const pack = new THREE.Group();
  pack.position.set(0, 1.32, 0.24);
  pack.add(box(0.34, 0.4, 0.16, suitDark, 0, 0, 0));
  pack.add(box(0.24, 0.28, 0.06, standard(0x191c15), 0, 0.02, 0.11));
  pack.add(box(0.045, 0.1, 0.02, packLight, -0.075, 0.05, 0.142));
  pack.add(box(0.045, 0.1, 0.02, standard(0x1b2a1c, { emissive: 0x3f8f4b, emissiveIntensity: 0.8 }), 0.075, 0.05, 0.142));
  pack.add(cyl(0.035, 0.035, 0.2, 6, armorEdge, -0.1, -0.12, 0.1));
  pack.add(cyl(0.035, 0.035, 0.2, 6, armorEdge, 0.1, -0.12, 0.1));
  pack.add(cyl(0.01, 0.01, 0.3, 4, rubber, -0.12, 0.3, 0.04, 0.12, 0, 0.1));
  body.add(pack);

  // shoulders: angular pauldrons with small marker lamps
  for (const side of [-1, 1]) {
    const pad = new THREE.Group();
    pad.position.set(side * 0.36, 1.56, 0);
    pad.rotation.z = side * -0.18;
    pad.add(box(0.27, 0.18, 0.34, armor, 0, 0, 0));
    pad.add(box(0.29, 0.05, 0.36, armorEdge, 0, 0.1, 0));
    pad.add(box(0.055, 0.045, 0.055, packLight, side * 0.075, 0.08, -0.14));
    body.add(pad);
  }

  // head: low-poly assault helmet with a narrow face opening
  const head = new THREE.Group();
  head.position.set(0, 1.68, -0.01);
  const helmet = standard(0x374434, { roughness: 0.5, metalness: 0.42 });
  const helmetDark = standard(0x192018, { roughness: 0.62, metalness: 0.5 });
  head.add(cyl(0.11, 0.13, 0.12, 8, rubber, 0, -0.13, 0));
  head.add(sphere(0.2, helmet, 0, 0.06, 0, 1, 0.98, 1.08, 8));
  head.add(box(0.2, 0.05, 0.33, armorEdge, 0, 0.21, 0.01));
  head.add(box(0.06, 0.06, 0.28, armorEdge, 0, 0.24, 0));
  head.add(box(0.2, 0.14, 0.06, skin, 0, 0.03, -0.18));
  head.add(box(0.21, 0.075, 0.035, visor, 0, 0.06, -0.205));
  head.add(box(0.24, 0.1, 0.06, helmetDark, 0, -0.04, -0.17));
  head.add(box(0.1, 0.035, 0.03, rubber, 0, -0.08, -0.2));
  head.add(box(0.045, 0.12, 0.15, helmetDark, -0.18, 0.03, 0.01));
  head.add(box(0.045, 0.12, 0.15, helmetDark, 0.18, 0.03, 0.01));
  head.add(box(0.05, 0.05, 0.02, packLight, 0, 0.12, 0.18));
  head.add(cyl(0.012, 0.012, 0.28, 4, rubber, 0.16, 0.32, 0.05, 0.1, 0, -0.1));
  head.add(sphere(0.025, standard(0x7b1e11, { emissive: 0xd3381d, emissiveIntensity: 1.6 }), 0.19, 0.46, 0.07, 1, 1, 1, 5));
  body.add(head);

  // arms
  const arms = {};
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.38, 1.46, 0);
    shoulder.add(box(0.17, 0.4, 0.2, suit, 0, -0.19, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.39, 0);
    elbow.add(box(0.15, 0.33, 0.18, suitDark, 0, -0.16, 0));
    elbow.add(box(0.16, 0.08, 0.2, armor, 0, -0.3, 0));
    elbow.add(box(0.13, 0.13, 0.16, rubber, 0, -0.4, -0.02));
    shoulder.add(elbow);
    body.add(shoulder);
    arms[side === -1 ? 'L' : 'R'] = { shoulder, elbow };
  }

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.5, 1.26, -0.34);
  weaponMount.rotation.set(-0.04, -0.06, 0);
  const weapon = buildWeapon(weaponType);
  weaponMount.add(weapon);
  body.add(weaponMount);

  const flash = makeGlowSprite(0xffc46a, 0.9, 0.95);
  flash.visible = false;
  weaponMount.add(flash);

  const shadow = makeBlobShadow(1.3, 0.55);
  root.add(shadow);

  root.userData = {
    body, torso, head, legs, arms, weaponMount, weapon, flash, shadow,
    walkPhase: 0, aim: 0, recoil: 0, kick: 0, damage: 0, bob: 0,
  };
  root.traverse(o => { if (o.isMesh) { o.frustumCulled = true; } });
  return root;
}

export function setMarineWeapon(marine, type) {
  const u = marine.userData;
  if (u.weapon) u.weaponMount.remove(u.weapon);
  u.weapon = buildWeapon(type);
  u.weaponMount.add(u.weapon);
  // keep the flash last so it renders over the gun
  u.weaponMount.remove(u.flash);
  u.weaponMount.add(u.flash);
}

export function animateMarine(marine, dt, speed, aiming, pitch, firing) {
  const u = marine.userData;
  const moving = Math.min(1, speed / 5.5);
  u.walkPhase += dt * (4 + speed * 1.15);
  const swing = Math.sin(u.walkPhase) * 0.62 * moving;
  const swing2 = Math.sin(u.walkPhase + Math.PI) * 0.62 * moving;
  u.legs.L.hip.rotation.x = swing;
  u.legs.R.hip.rotation.x = swing2;
  u.legs.L.knee.rotation.x = Math.max(0, -Math.sin(u.walkPhase)) * 0.9 * moving;
  u.legs.R.knee.rotation.x = Math.max(0, -Math.sin(u.walkPhase + Math.PI)) * 0.9 * moving;
  u.body.position.y = Math.abs(Math.sin(u.walkPhase)) * 0.06 * moving + Math.sin(performance.now() * 0.0017) * 0.008;
  u.torso.rotation.x = -pitch * 0.12 + (aiming ? 0.03 : 0);
  u.head.rotation.x = -pitch * 0.25;
  u.head.rotation.y = Math.sin(performance.now() * 0.00037) * 0.09;

  const aimArm = 1.2 + pitch * 0.35;
  u.arms.R.shoulder.rotation.x = aimArm;
  u.arms.R.shoulder.rotation.z = -0.18;
  u.arms.R.elbow.rotation.x = -0.35;
  u.arms.L.shoulder.rotation.x = 0.9 + pitch * 0.25;
  u.arms.L.shoulder.rotation.z = 0.5;
  u.arms.L.elbow.rotation.x = -0.55;
  if (u.kick > 0) u.arms.R.shoulder.rotation.x = aimArm - 0.45;

  u.recoil = Math.max(0, u.recoil - dt * 8.5);
  u.weaponMount.position.z = -0.3 + u.recoil * 0.16;
  u.weaponMount.rotation.x = u.recoil * 0.28;
  u.weaponMount.position.y = 1.24 + Math.sin(u.walkPhase * 2) * 0.012 * moving - pitch * 0.06;
  u.kick = Math.max(0, u.kick - dt * 3);
  if (u.weapon.userData.spinner && firing) u.weapon.userData.spinner.rotation.z += dt * 34;
  u.flash.visible = false;
}

export function triggerMarineMuzzle(marine) {
  const u = marine.userData;
  u.recoil = 1;
  u.flash.visible = true;
  const m = u.weapon.userData.muzzle;
  u.flash.position.copy(m.position);
  u.flash.position.z -= 0.06;
  u.flash.material.rotation = Math.random() * 3;
  const s = 0.65 + Math.random() * 0.5;
  u.flash.scale.set(s, s, 1);
}

function materialSet(group, baseEmissive = 0x000000) {
  const mats = new Set();
  group.traverse(o => {
    if (o.isMesh && o.material && !o.userData.noFlash) {
      if (o.material.emissive) {
        o.material.userData = o.material.userData || {};
        o.material.userData.baseEmissive = o.material.emissive.getHex();
        o.material.userData.baseIntensity = o.material.emissiveIntensity;
      }
      mats.add(o.material);
    }
  });
  return mats;
}

export function flashMaterials(mats, color = 0xff3b1e, intensity = 2.2) {
  for (const m of mats) {
    if (!m.emissive) continue;
    m.emissive.setHex(color);
    m.emissiveIntensity = intensity;
  }
}

export function restoreMaterials(mats) {
  for (const m of mats) {
    if (!m.emissive || !m.userData) continue;
    m.emissive.setHex(m.userData.baseEmissive ?? 0x000000);
    m.emissiveIntensity = m.userData.baseIntensity ?? 1;
  }
}

export function buildEnemy(type) {
  if (type === 'imp') return buildImp();
  if (type === 'zombie') return buildZombie();
  if (type === 'pinky') return buildPinky();
  throw new Error('unknown enemy ' + type);
}

function buildImp() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = standard(0x7c3b2a, { roughness: 0.9, metalness: 0.02 });
  const skinDark = standard(0x56261c, { roughness: 0.94 });
  const skinLite = standard(0x9c5234, { roughness: 0.88 });
  const bone = standard(0xbba071, { roughness: 0.72 });
  const eye = standard(0x1a0d08, { emissive: 0xffb327, emissiveIntensity: 2.6 });
  const mouth = standard(0x24100c, { roughness: 1 });
  const spikes = standard(0x3a1a14, { roughness: 0.9 });

  body.add(box(0.58, 0.62, 0.36, skin, 0, 1.08, 0, 0.08));
  body.add(box(0.46, 0.26, 0.3, skinLite, 0, 1.27, -0.05));
  body.add(sphere(0.33, skinDark, 0, 1.23, 0.18, 1.1, 0.8, 0.9));
  body.add(box(0.32, 0.24, 0.22, skinLite, 0, 0.92, -0.1));
  // ribs
  for (let i = 0; i < 3; i++) {
    body.add(box(0.44 - i * 0.05, 0.035, 0.03, bone, 0, 1.19 - i * 0.1, -0.19));
  }
  // spikes on back
  for (let i = 0; i < 4; i++) body.add(cone(0.055, 0.2, 4, spikes, 0, 1.35 - i * 0.1, 0.36, 1.4));

  const head = new THREE.Group();
  head.position.set(0, 1.52, -0.09);
  head.add(box(0.32, 0.28, 0.3, skin, 0, 0, 0));
  head.add(box(0.24, 0.15, 0.22, skinLite, 0, -0.08, -0.2));
  head.add(box(0.17, 0.09, 0.16, mouth, 0, -0.13, -0.27));
  for (let i = 0; i < 4; i++) head.add(cone(0.018, 0.06, 4, bone, -0.06 + i * 0.04, -0.11, -0.34, Math.PI));
  head.add(box(0.07, 0.035, 0.02, eye, -0.08, 0.04, -0.158));
  head.add(box(0.07, 0.035, 0.02, eye, 0.08, 0.04, -0.158));
  // horns
  head.add(cone(0.07, 0.36, 5, bone, -0.15, 0.22, 0.02, 0.15, 0, 0.55));
  head.add(cone(0.07, 0.36, 5, bone, 0.15, 0.22, 0.02, 0.15, 0, -0.55));
  body.add(head);

  const arms = {};
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.35, 1.3, 0);
    shoulder.add(box(0.18, 0.42, 0.2, skin, 0, -0.2, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.4, 0);
    elbow.add(box(0.16, 0.38, 0.18, skinDark, 0, -0.18, 0));
    elbow.add(box(0.18, 0.12, 0.2, skinLite, 0, -0.37, 0));
    for (let i = 0; i < 3; i++) elbow.add(cone(0.016, 0.14, 4, bone, -0.06 + i * 0.06, -0.48, -0.02, 0.15));
    shoulder.add(elbow);
    body.add(shoulder);
    arms[side === -1 ? 'L' : 'R'] = { shoulder, elbow };
  }

  const legs = {};
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.18, 0.83, 0);
    hip.add(box(0.24, 0.36, 0.28, skin, 0, -0.16, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.32, 0);
    knee.add(box(0.18, 0.35, 0.2, skinDark, 0, -0.17, 0.03));
    knee.add(box(0.24, 0.12, 0.36, skinLite, 0, -0.34, -0.09));
    for (let i = 0; i < 2; i++) knee.add(cone(0.02, 0.09, 4, bone, -0.05 + i * 0.1, -0.38, -0.28, Math.PI / 2));
    hip.add(knee);
    body.add(hip);
    legs[side === -1 ? 'L' : 'R'] = { hip, knee };
  }

  const fireOrigin = new THREE.Object3D();
  fireOrigin.position.set(0, 1.15, -0.45);
  body.add(fireOrigin);
  root.add(makeBlobShadow(1.35, 0.52));
  root.userData = { body, parts: { head, arms, legs }, mats: materialSet(root), fireOrigin, baseY: 0 };
  return root;
}

function buildZombie() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const armor = standard(0x55584b, { roughness: 0.76, metalness: 0.3 });
  const armorDark = standard(0x35382f, { roughness: 0.85, metalness: 0.24 });
  const cloth = standard(0x6a664c, { roughness: 0.95 });
  const skin = standard(0x94705a, { roughness: 0.9 });
  const visor = standard(0x18100d, { emissive: 0xff4d21, emissiveIntensity: 2.2 });
  const steel = standard(0x242421, { roughness: 0.5, metalness: 0.65 });
  const blood = standard(0x5c1710, { roughness: 0.7 });

  body.add(box(0.22, 0.17, 0.28, armorDark, 0, 0.96, 0));
  body.add(box(0.52, 0.54, 0.3, armor, 0, 1.31, 0));
  body.add(box(0.54, 0.23, 0.09, armorDark, 0, 1.36, -0.19));
  body.add(box(0.22, 0.19, 0.04, blood, -0.1, 1.22, -0.21));
  body.add(box(0.4, 0.26, 0.18, armorDark, 0, 1.31, 0.23));
  for (let i = 0; i < 3; i++) body.add(box(0.08, 0.045, 0.03, standard(0x7e3e26, { emissive: 0x6d2c13, emissiveIntensity: 0.5 }), -0.12 + i * 0.12, 1.15, -0.18));

  const head = new THREE.Group();
  head.position.set(0, 1.7, -0.02);
  head.add(box(0.28, 0.29, 0.29, skin, 0, 0, 0));
  head.add(box(0.32, 0.18, 0.32, armor, 0, 0.17, 0));
  head.add(box(0.34, 0.05, 0.34, armorDark, 0, 0.09, 0));
  head.add(box(0.24, 0.06, 0.03, visor, 0, 0.02, -0.16));
  head.add(box(0.09, 0.11, 0.03, standard(0x29201a), 0, -0.12, -0.16));
  body.add(head);

  const arms = {};
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.35, 1.49, 0);
    shoulder.add(box(0.18, 0.37, 0.2, armor, 0, -0.17, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.35, 0);
    elbow.add(box(0.16, 0.34, 0.18, cloth, 0, -0.16, 0));
    elbow.add(box(0.17, 0.11, 0.19, armorDark, 0, -0.3, 0));
    shoulder.add(elbow);
    body.add(shoulder);
    arms[side === -1 ? 'L' : 'R'] = { shoulder, elbow };
  }

  const legs = {};
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.14, 0.9, 0);
    hip.add(box(0.2, 0.45, 0.23, cloth, 0, -0.2, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    knee.add(box(0.18, 0.4, 0.21, armorDark, 0, -0.19, 0));
    knee.add(box(0.21, 0.13, 0.34, steel, 0, -0.41, -0.06));
    hip.add(knee);
    body.add(hip);
    legs[side === -1 ? 'L' : 'R'] = { hip, knee };
  }

  const rifle = new THREE.Group();
  rifle.position.set(0.18, 1.24, -0.36);
  rifle.add(box(0.07, 0.11, 0.44, steel, 0, 0, -0.06));
  rifle.add(box(0.05, 0.05, 0.34, standard(0x111110), 0, 0.035, -0.4));
  rifle.add(box(0.06, 0.14, 0.08, standard(0x302c22), 0, -0.1, 0.1));
  rifle.add(box(0.04, 0.1, 0.06, standard(0x171716), 0, -0.08, -0.12));
  body.add(rifle);
  const gunMuzzle = new THREE.Object3D();
  gunMuzzle.position.set(0.18, 1.24, -0.6);
  body.add(gunMuzzle);

  const armsR = arms.R;
  armsR.shoulder.rotation.x = 1.25;
  armsR.shoulder.rotation.z = -0.35;
  armsR.elbow.rotation.x = -0.55;
  arms.L.shoulder.rotation.x = 0.95;
  arms.L.shoulder.rotation.z = 0.55;
  arms.L.elbow.rotation.x = -0.6;

  root.add(makeBlobShadow(1.2, 0.5));
  root.userData = { body, parts: { head, arms, legs, rifle }, mats: materialSet(root), fireOrigin: gunMuzzle, baseY: 0 };
  return root;
}

function buildPinky() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const flesh = standard(0xa4545d, { roughness: 0.8, metalness: 0.03 });
  const fleshLite = standard(0xc2767b, { roughness: 0.75 });
  const fleshDark = standard(0x6b2c34, { roughness: 0.9 });
  const mouth = standard(0x2b0c10, { roughness: 1 });
  const teeth = standard(0xd9c797, { roughness: 0.62 });
  const horn = standard(0x39201c, { roughness: 0.8 });
  const eye = standard(0x180a08, { emissive: 0xff7a24, emissiveIntensity: 2.5 });

  body.add(box(1.15, 0.62, 1.3, flesh, 0, 0.82, 0.12));
  body.add(sphere(0.52, fleshDark, 0, 0.85, 0.45, 1.15, 0.95, 1.0));
  body.add(box(0.95, 0.25, 0.5, fleshLite, 0, 1.03, -0.2, -0.12));
  body.add(cyl(0.36, 0.42, 0.38, 8, flesh, 0, 1.08, -0.5, Math.PI / 2));

  const head = new THREE.Group();
  head.position.set(0, 1.02, -0.85);
  head.add(box(0.78, 0.6, 0.66, flesh, 0, 0, 0));
  head.add(box(0.68, 0.24, 0.5, fleshLite, 0, 0.26, -0.05));
  head.add(box(0.58, 0.17, 0.46, mouth, 0, -0.16, -0.22));
  head.add(box(0.82, 0.16, 0.15, fleshDark, 0, -0.28, -0.34));
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.2, -0.12);
  jaw.add(box(0.7, 0.14, 0.5, fleshDark, 0, -0.08, -0.14));
  jaw.add(box(0.56, 0.08, 0.36, mouth, 0, 0.0, -0.18));
  for (let i = 0; i < 6; i++) {
    jaw.add(cone(0.025, 0.1, 4, teeth, -0.24 + i * 0.095, 0.06, -0.34, Math.PI));
  }
  head.add(jaw);
  for (let i = 0; i < 5; i++) {
    head.add(cone(0.03, 0.09, 4, teeth, -0.22 + i * 0.11, -0.08, -0.36, Math.PI));
  }
  head.add(box(0.12, 0.05, 0.03, eye, -0.2, 0.1, -0.335));
  head.add(box(0.12, 0.05, 0.03, eye, 0.2, 0.1, -0.335));
  head.add(cone(0.11, 0.34, 5, horn, -0.3, 0.34, 0.12, 0.1, 0, 0.7));
  head.add(cone(0.11, 0.34, 5, horn, 0.3, 0.34, 0.12, 0.1, 0, -0.7));
  body.add(head);

  const legs = {};
  const legPositions = [[-0.42, -0.34, 'FL'], [0.42, -0.34, 'FR'], [-0.42, 0.52, 'BL'], [0.42, 0.52, 'BR']];
  for (const [x, z, key] of legPositions) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.74, z);
    hip.add(box(0.24, 0.5, 0.28, flesh, 0, -0.22, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.45, 0);
    knee.add(box(0.2, 0.28, 0.24, fleshDark, 0, -0.12, 0.02));
    knee.add(box(0.26, 0.12, 0.34, fleshLite, 0, -0.26, -0.05));
    hip.add(knee);
    body.add(hip);
    legs[key] = hip;
  }

  const fireOrigin = new THREE.Object3D();
  fireOrigin.position.set(0, 0.95, -1.3);
  body.add(fireOrigin);
  root.add(makeBlobShadow(1.9, 0.55));
  root.userData = { body, parts: { head, jaw, legs }, mats: materialSet(root), fireOrigin, baseY: 0 };
  return root;
}

export function animateEnemy(enemy, dt, t, moving, attacking) {
  const root = enemy.root;
  const u = root.userData;
  const parts = u.parts;
  if (!enemy.dead) {
    const spd = enemy.type === 'pinky' ? 7 : 5;
    enemy.animPhase = (enemy.animPhase || 0) + dt * spd * (moving ? 1 : 0.25);
    const s = Math.sin(enemy.animPhase);
    root.position.y = enemy.baseY + Math.abs(Math.sin(enemy.animPhase)) * 0.045 * (moving ? 1 : 0.25);
    if (enemy.type === 'imp') {
      parts.legs.L.hip.rotation.x = s * 0.55;
      parts.legs.R.hip.rotation.x = -s * 0.55;
      parts.legs.L.knee.rotation.x = Math.max(0, -s) * 0.8;
      parts.legs.R.knee.rotation.x = Math.max(0, s) * 0.8;
      const swing = attacking ? -1.7 : 0.2;
      parts.arms.R.shoulder.rotation.x = attacking ? swing : 0.3 + s * 0.3;
      parts.arms.L.shoulder.rotation.x = attacking ? -1.15 : 0.25 - s * 0.3;
      parts.arms.R.shoulder.rotation.z = -0.3;
      parts.arms.L.shoulder.rotation.z = 0.3;
      parts.head.rotation.x = attacking ? -0.28 : Math.sin(t * 0.9) * 0.05;
      u.body.rotation.x = 0.07 + (moving ? Math.abs(s) * 0.04 : 0);
    } else if (enemy.type === 'zombie') {
      parts.legs.L.hip.rotation.x = s * 0.48;
      parts.legs.R.hip.rotation.x = -s * 0.48;
      parts.legs.L.knee.rotation.x = Math.max(0, -s) * 0.7;
      parts.legs.R.knee.rotation.x = Math.max(0, s) * 0.7;
      parts.arms.L.shoulder.rotation.x = 0.95 + s * 0.06;
      parts.arms.R.shoulder.rotation.x = 1.25 + (attacking ? -0.2 : s * 0.05);
      parts.head.rotation.y = Math.sin(t * 0.7) * 0.08;
      u.body.rotation.x = 0.03;
    } else if (enemy.type === 'pinky') {
      const fast = moving ? 1 : 0.25;
      parts.legs.FL.rotation.x = s * 0.7 * fast;
      parts.legs.BR.rotation.x = s * 0.7 * fast;
      parts.legs.FR.rotation.x = -s * 0.7 * fast;
      parts.legs.BL.rotation.x = -s * 0.7 * fast;
      const open = attacking ? 1 : 0.25 + Math.sin(t * 2.1) * 0.12;
      parts.jaw.rotation.x = open * 0.55;
      parts.head.rotation.x = -0.06 + (attacking ? 0.15 : 0);
      u.body.rotation.x = 0.04 + Math.abs(s) * 0.05 * fast;
    }
  }
}

export function buildBarrel() {
  const g = new THREE.Group();
  const mat = standard(0xffffff, { roughness: 0.8, metalness: 0.35 });
  mat.map = textures.get('barrel');
  const body = cyl(0.42, 0.42, 1.12, 10, mat, 0, 0.56, 0);
  g.add(body);
  const rim = standard(0x22281c, { roughness: 0.65, metalness: 0.45 });
  g.add(cyl(0.44, 0.44, 0.08, 10, rim, 0, 1.12, 0));
  g.add(cyl(0.43, 0.43, 0.06, 10, rim, 0, 0.04, 0));
  g.add(cyl(0.32, 0.32, 0.03, 10, standard(0x7a7f5a, { emissive: 0x2f3d1c, emissiveIntensity: 0.4 }), 0, 1.17, 0));
  g.add(makeBlobShadow(1.1, 0.45));
  g.userData.kind = 'barrel';
  return g;
}

export function buildCrate() {
  const g = new THREE.Group();
  const mat = standard(0xffffff, { roughness: 0.8, metalness: 0.25 });
  mat.map = textures.get('crate');
  const b = box(2.12, 2.12, 2.12, mat, 0, 1.06, 0);
  g.add(b);
  const edge = standard(0x2d2f23, { roughness: 0.6, metalness: 0.4 });
  g.add(box(2.2, 0.12, 2.2, edge, 0, 0.06, 0));
  g.add(box(2.2, 0.12, 2.2, edge, 0, 2.06, 0));
  g.add(makeBlobShadow(2.5, 0.55));
  return g;
}

export function buildTorch() {
  const g = new THREE.Group();
  const metal = standard(0x2a2823, { roughness: 0.6, metalness: 0.55 });
  g.add(cyl(0.22, 0.3, 0.16, 6, metal, 0, 0.08, 0));
  g.add(cyl(0.055, 0.07, 1.2, 6, metal, 0, 0.72, 0));
  g.add(cyl(0.16, 0.1, 0.28, 6, metal, 0, 1.28, 0));
  const ember = standard(0x2a1108, { emissive: 0xff6b1c, emissiveIntensity: 2.6, roughness: 0.5 });
  const flame1 = cone(0.17, 0.55, 6, ember, 0, 1.64, 0);
  const flame2 = cone(0.1, 0.42, 5, standard(0x341006, { emissive: 0xffd24a, emissiveIntensity: 2.1 }), 0, 1.78, 0);
  const glow = makeGlowSprite(0xff7a1a, 2.4, 0.65);
  glow.position.set(0, 1.72, 0);
  g.add(flame1, flame2, glow);
  g.add(makeBlobShadow(0.9, 0.4));
  g.userData.flames = [flame1, flame2, glow];
  g.userData.kind = 'torch';
  return g;
}

export function buildLamp() {
  const g = new THREE.Group();
  const metal = standard(0x2e2f2a, { roughness: 0.6, metalness: 0.5 });
  g.add(box(0.7, 0.14, 1.6, metal, 0, -0.02, 0));
  const panel = standard(0x1d1d18, { emissive: 0xe8d8a2, emissiveIntensity: 2.2 });
  g.add(box(0.52, 0.04, 1.3, panel, 0, -0.1, 0));
  return g;
}

function pickupGlow(color, size = 0.9) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.4, 0.52, 20),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);
  const s = makeGlowSprite(color, size, 0.4);
  s.position.y = 0.35;
  g.add(s);
  return g;
}

export function buildPickup(type) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  g.add(inner);
  let ringColor = 0xffd36a;
  if (type === 'health' || type === 'medkit') {
    ringColor = 0x4dff78;
    const boxMat = standard(0xe7e1cf, { roughness: 0.6 });
    inner.add(box(0.5, 0.3, 0.36, boxMat, 0, 0.22, 0));
    inner.add(box(0.28, 0.08, 0.02, standard(0x4dff78, { emissive: 0x2aff62, emissiveIntensity: 1.4 }), 0, 0.25, -0.19));
    inner.add(box(0.08, 0.2, 0.02, standard(0x4dff78, { emissive: 0x2aff62, emissiveIntensity: 1.4 }), 0, 0.25, -0.19));
    if (type === 'medkit') inner.add(box(0.2, 0.04, 0.2, standard(0x9fd8a7), 0, 0.39, 0));
  } else if (type === 'armor') {
    ringColor = 0x5f9fff;
    const vest = standard(0x38625f, { roughness: 0.6, metalness: 0.4 });
    inner.add(box(0.46, 0.42, 0.26, vest, 0, 0.32, 0));
    inner.add(box(0.52, 0.16, 0.3, standard(0x579a91), 0, 0.48, 0));
    inner.add(box(0.2, 0.1, 0.02, standard(0x6fded0, { emissive: 0x3fe0ce, emissiveIntensity: 0.9 }), 0, 0.36, -0.14));
  } else if (type === 'bullets') {
    ringColor = 0xffc857;
    const boxMat = standard(0x4e4632, { roughness: 0.8, metalness: 0.3 });
    inner.add(box(0.42, 0.22, 0.3, boxMat, 0, 0.17, 0));
    for (let i = 0; i < 4; i++) inner.add(box(0.035, 0.16, 0.035, standard(0xb8933f, { roughness: 0.4, metalness: 0.8 }), -0.12 + i * 0.08, 0.34, -0.08));
    inner.add(box(0.24, 0.05, 0.02, standard(0xf0c45a, { emissive: 0x8f5a16, emissiveIntensity: 0.5 }), 0, 0.2, -0.16));
  } else if (type === 'shells') {
    ringColor = 0xff8d4a;
    const boxMat = standard(0x5a3a26, { roughness: 0.85 });
    inner.add(box(0.42, 0.2, 0.3, boxMat, 0, 0.16, 0));
    for (let i = 0; i < 3; i++) inner.add(cyl(0.045, 0.045, 0.22, 6, standard(0xa72c1d, { roughness: 0.6 }), -0.12 + i * 0.12, 0.33, 0, 0, 0, 0));
    inner.add(box(0.24, 0.05, 0.02, standard(0xd88b48, { emissive: 0x6d3b12, emissiveIntensity: 0.4 }), 0, 0.19, -0.16));
  } else if (type === 'shotgun' || type === 'chaingun') {
    ringColor = type === 'shotgun' ? 0x9fe0ff : 0xffd76a;
    const w = buildWeapon(type);
    w.scale.setScalar(1.15);
    w.rotation.z = 0.15;
    w.position.y = 0.58;
    inner.add(w);
    inner.add(makeGlowSprite(ringColor, 1.4, 0.4));
  } else if (type === 'key') {
    ringColor = 0xff2f2f;
    const card = new THREE.Group();
    card.position.y = 0.55;
    card.add(box(0.36, 0.24, 0.035, standard(0x7c1111, { emissive: 0xd41b1b, emissiveIntensity: 1.6, roughness: 0.4 }), 0, 0, 0));
    card.add(box(0.16, 0.05, 0.045, standard(0xffd9a0, { emissive: 0xff6a4a, emissiveIntensity: 1.2 }), -0.05, 0.03, 0.01));
    inner.add(card);
    inner.add(makeGlowSprite(0xff3a26, 1.6, 0.7));
  } else if (type === 'cells') {
    ringColor = 0x8a6dff;
    inner.add(box(0.4, 0.36, 0.3, standard(0x2d2a3d), 0, 0.25, 0));
    inner.add(box(0.25, 0.18, 0.03, standard(0x6b4dff, { emissive: 0x6d45ff, emissiveIntensity: 1.6 }), 0, 0.27, -0.16));
  } else {
    inner.add(box(0.3, 0.3, 0.3, standard(0xff00ff), 0, 0.2, 0));
  }
  g.add(pickupGlow(ringColor));
  g.userData.inner = inner;
  g.userData.type = type;
  return g;
}

export function buildExitBeacon() {
  const g = new THREE.Group();
  const metal = standard(0x1d241e, { roughness: 0.6, metalness: 0.5 });
  g.add(cyl(0.5, 0.6, 0.12, 8, metal, 0, 0.06, 0));
  g.add(cyl(0.16, 0.2, 1.3, 6, metal, 0, 0.7, 0));
  const light = standard(0x0e2415, { emissive: 0x3dff73, emissiveIntensity: 2.3 });
  g.add(box(0.42, 0.42, 0.42, light, 0, 1.45, 0, 0, Math.PI / 4, 0));
  const glow = makeGlowSprite(0x47ff7c, 2.4, 0.55);
  glow.position.y = 1.45;
  g.add(glow);
  g.add(makeBlobShadow(1.2, 0.4));
  g.userData.glow = glow;
  return g;
}
