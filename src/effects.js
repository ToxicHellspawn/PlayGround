import * as THREE from '../vendor/three.module.js';
import { textures } from './textures.js';

const particleVert = `
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (255.0 / max(1.0, -mv.z)) * uPixelRatio;
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  vAlpha = aAlpha;
}`;

const particleFrag = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float d = length(p);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.12, d) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}`;

class ParticlePool {
  constructor(scene, max, blending, pixelRatio) {
    this.max = max;
    this.count = 0;
    this.cursor = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grow = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 500);
    const mat = new THREE.ShaderMaterial({
      vertexShader: particleVert, fragmentShader: particleFrag,
      uniforms: { uPixelRatio: { value: pixelRatio } },
      transparent: true, depthWrite: false, blending,
    });
    this.geo = geo;
    this.mat = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
    this.scene = scene;
  }

  spawn(p, v, color, size, life, gravity = 0, drag = 0.4, grow = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.size[i] = size; this.alpha[i] = 1;
    this.life[i] = life; this.maxLife[i] = life;
    this.gravity[i] = gravity; this.drag[i] = drag; this.grow[i] = grow;
  }

  update(dt) {
    if (!this.count) return;
    let active = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      active++;
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = t * t;
      this.size[i] += this.grow[i] * dt;
      const drag = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - this.gravity[i] * dt;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02) {
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] *= -0.18;
        this.vel[i * 3] *= 0.7; this.vel[i * 3 + 2] *= 0.7;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0); this.alpha.fill(0); this.size.fill(0);
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }
}

class DecalPool {
  constructor(scene, max = 34) {
    this.scene = scene;
    this.items = [];
    this.pool = [];
    const map = textures.get('blood');
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      this.pool.push(mesh);
    }
    this.cursor = 0;
  }
  add(pos, size = 1.5, life = 28) {
    const mesh = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    mesh.visible = true;
    mesh.position.set(pos.x, 0.035, pos.z);
    mesh.rotation.z = Math.random() * Math.PI * 2;
    const s = size * (0.8 + Math.random() * 0.5);
    mesh.scale.set(s, s, 1);
    mesh.material.opacity = 0.72;
    this.items = this.items.filter(i => i.mesh !== mesh);
    this.items.push({ mesh, life, maxLife: life });
  }
  update(dt) {
    for (const it of this.items) {
      it.life -= dt;
      if (it.life <= 1.5) it.mesh.material.opacity = Math.max(0, it.life / 1.5) * 0.72;
      if (it.life <= 0) { it.mesh.visible = false; }
    }
    this.items = this.items.filter(it => it.life > 0);
  }
  clear() {
    for (const mesh of this.pool) { mesh.visible = false; mesh.material.opacity = 0; }
    this.items = [];
  }
}

class TracerPool {
  constructor(scene, max = 28) {
    this.items = [];
    this.pool = [];
    for (let i = 0; i < max; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xffd699, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.pool.push(line);
    }
    this.cursor = 0;
  }
  add(from, to, color = 0xffd699, life = 0.09, opacity = 0.9) {
    const line = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    const arr = line.geometry.attributes.position.array;
    arr[0] = from.x; arr[1] = from.y; arr[2] = from.z;
    arr[3] = to.x; arr[4] = to.y; arr[5] = to.z;
    line.geometry.attributes.position.needsUpdate = true;
    line.material.color.setHex(color);
    line.material.opacity = opacity;
    line.visible = true;
    this.items = this.items.filter(i => i.line !== line);
    this.items.push({ line, life, maxLife: life, base: opacity });
  }
  update(dt) {
    for (const it of this.items) {
      it.life -= dt;
      if (it.life <= 0) { it.line.visible = false; }
      else it.line.material.opacity = (it.life / it.maxLife) * it.base;
    }
    this.items = this.items.filter(it => it.life > 0);
  }
  clear() {
    for (const line of this.pool) { line.visible = false; line.material.opacity = 0; }
    this.items = [];
  }
}

export class Effects {
  constructor(scene, pixelRatio = 1) {
    this.scene = scene;
    this.pixelRatio = pixelRatio;
    this.sparks = new ParticlePool(scene, 420, THREE.AdditiveBlending, pixelRatio);
    this.blood = new ParticlePool(scene, 300, THREE.NormalBlending, pixelRatio);
    this.smoke = new ParticlePool(scene, 160, THREE.NormalBlending, pixelRatio);
    this.decals = new DecalPool(scene);
    this.tracers = new TracerPool(scene);
    this.lights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 11, 1.8);
      scene.add(l);
      this.lights.push({ light: l, life: 0, maxLife: 1, base: 0 });
    }
    this.lightCursor = 0;
    this._v = new THREE.Vector3();
  }

  flash(pos, color = 0xffb060, intensity = 80, life = 0.16, distance = 10) {
    const l = this.lights[this.lightCursor];
    this.lightCursor = (this.lightCursor + 1) % this.lights.length;
    l.light.position.copy(pos);
    l.light.color.setHex(color);
    l.light.distance = distance;
    l.light.intensity = intensity;
    l.life = life; l.maxLife = life; l.base = intensity;
  }

  muzzle(pos, dir) {
    const c = new THREE.Color();
    for (let i = 0; i < 7; i++) {
      const spread = 0.22;
      this._v.set(dir.x + (Math.random() - 0.5) * spread, dir.y + (Math.random() - 0.5) * spread + 0.03, dir.z + (Math.random() - 0.5) * spread);
      c.setHSL(0.08 + Math.random() * 0.04, 1, 0.6 + Math.random() * 0.25);
      this.sparks.spawn(pos, this._v.multiplyScalar(6 + Math.random() * 5), c, 0.34 + Math.random() * 0.2, 0.09 + Math.random() * 0.06, 3, 3.2);
    }
    this.flash(pos, 0xffa64c, 55, 0.09, 9);
  }

  impact(pos, normal, color = 0xffcf8a) {
    const c = new THREE.Color(color);
    for (let i = 0; i < 9; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5);
      if (normal) v.add(normal.clone().multiplyScalar(3));
      const cc = c.clone().offsetHSL((Math.random() - 0.5) * 0.05, 0, (Math.random() - 0.5) * 0.2);
      this.sparks.spawn(pos, v, cc, 0.18 + Math.random() * 0.14, 0.16 + Math.random() * 0.2, 10, 1.5);
    }
    for (let i = 0; i < 3; i++) {
      this.smoke.spawn(pos, new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8), new THREE.Color(0x2a2722), 0.5, 0.4 + Math.random() * 0.3, -0.2, 1.6, 0.5);
    }
  }

  bloodBurst(pos, dir, amount = 12, force = 3) {
    const c = new THREE.Color();
    for (let i = 0; i < amount; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2)
        .multiplyScalar(force * (0.4 + Math.random()));
      if (dir) v.addScaledVector(dir, force * (0.7 + Math.random()));
      c.setHSL(0.99 + Math.random() * 0.02, 0.85, 0.13 + Math.random() * 0.1);
      this.blood.spawn(pos, v, c, 0.16 + Math.random() * 0.22, 0.35 + Math.random() * 0.65, 16, 0.4);
    }
    for (let i = 0; i < 4; i++) {
      const cc = c.clone().setHSL(0.0, 0.6, 0.12 + Math.random() * 0.08);
      this.blood.spawn(pos, new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 1.4, (Math.random() - 0.5) * 1.2), cc, 0.42 + Math.random() * 0.28, 0.25 + Math.random() * 0.25, 6, 1.4);
    }
  }

  fireballTrail(pos, color = 0xff6a22) {
    const c = new THREE.Color(color);
    for (let i = 0; i < 2; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.3) * 0.9, (Math.random() - 0.5) * 0.9);
      this.sparks.spawn(pos, v, c, 0.24 + Math.random() * 0.28, 0.22 + Math.random() * 0.2, -0.3, 1.2, 0.25);
    }
    for (let i = 0; i < 1; i++) {
      this.smoke.spawn(pos, new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5), new THREE.Color(0x2d1410), 0.36, 0.4, -0.4, 1.2, 0.4);
    }
  }

  explosion(pos) {
    this.flash(pos, 0xff7a24, 180, 0.42, 16);
    const c = new THREE.Color();
    for (let i = 0; i < 42; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4 + 0.2, (Math.random() - 0.5) * 2).normalize().multiplyScalar(3 + Math.random() * 9);
      c.setHSL(0.04 + Math.random() * 0.09, 1, 0.45 + Math.random() * 0.35);
      this.sparks.spawn(pos, v, c, 0.4 + Math.random() * 0.5, 0.3 + Math.random() * 0.55, 6, 1.2);
    }
    for (let i = 0; i < 24; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3.4, (Math.random() - 0.5) * 4);
      const cc = new THREE.Color().setHSL(0.06, 0.4, 0.08 + Math.random() * 0.14);
      this.smoke.spawn(pos, v, cc, 0.8 + Math.random() * 1.4, 0.6 + Math.random() * 1.2, -0.4, 0.8, 1.6);
    }
    for (let i = 0; i < 16; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7);
      this.blood.spawn(pos, v, new THREE.Color(0x1b0906), 0.2 + Math.random() * 0.3, 0.5 + Math.random() * 0.6, 14, 0.3);
    }
  }

  acidSplash(pos) {
    const c = new THREE.Color(0x7dff3a);
    for (let i = 0; i < 8; i++) {
      this.sparks.spawn(pos, new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4), c, 0.22 + Math.random() * 0.2, 0.3 + Math.random() * 0.2, 12, 1);
    }
  }

  spawnDust(pos, color = 0x9a8669) {
    const c = new THREE.Color(color);
    this.smoke.spawn(pos, new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.2 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5), c, 0.3 + Math.random() * 0.3, 0.6 + Math.random() * 0.5, -0.1, 0.8, 0.4);
  }

  update(dt) {
    this.sparks.update(dt);
    this.blood.update(dt);
    this.smoke.update(dt);
    this.decals.update(dt);
    this.tracers.update(dt);
    for (const l of this.lights) {
      if (l.life <= 0) { l.light.intensity = 0; continue; }
      l.life -= dt;
      l.light.intensity = Math.max(0, l.life / l.maxLife) * l.base;
    }
  }

  setPixelRatio(r) {
    this.pixelRatio = r;
    this.sparks.mat.uniforms.uPixelRatio.value = r;
    this.blood.mat.uniforms.uPixelRatio.value = r;
    this.smoke.mat.uniforms.uPixelRatio.value = r;
  }

  clear() {
    this.sparks.clear(); this.blood.clear(); this.smoke.clear();
    this.decals.clear(); this.tracers.clear();
    for (const l of this.lights) { l.life = 0; l.light.intensity = 0; }
  }
}
