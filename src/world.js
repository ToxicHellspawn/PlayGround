import * as THREE from '../vendor/three.module.js';
import { textures, makeTextTexture } from './textures.js';
import {
  buildBarrel, buildCrate, buildTorch, buildLamp, buildEnemy, buildPickup,
  buildExitBeacon, makeGlowSprite, standard, makeBlobShadow,
} from './models.js';

const MAP = `
####################################################
####################################################
####################################################
################################%%%%%%%%%%%%%%%%%%##
#############..........#....H###%..............t.%##
#############.t........#.....###%..c..........k..%##
#############..........#...1.###%......2.........%##
#############..........#.....###%...%.....%......%##
#############.XXXX.....D.....###%................%##
#############.XXXX.....D....................b..3.%##
#############.XXXX.....D.........................%##
#############..........#......................%..%##
#############.....2....#.....###%...%.....%......%##
#############..........#....1###%......b.....A...%##
#############..........#...t.###%Ht......1....1..%##
#############..........#.....###%................%##
##############################..%%%%%%%%%%%...%%%%##
##############################..##########%...%#####
##############################..##########%...%#####
##############################..#####%%%%%%...%%%%##
##############################..#####%...........%##
##############################..#####%t........2.%##
##############################..#####%..2........%##
##############################..#####%...........%##
#####################................%.H..b......%##
#####################t...............%...........%##
#####################...BB.....2.....%...........%##
#####################...B............%...~~~~~~..%##
#####################.....1..........%...~~~~~~..%##
#####################.b..............%.3.~~~~~~..%##
###............######................%...~~~~~~..%##
###t........g.t######.......B............~~~~~~b.%##
###............######....................~~~~~~..%##
###..............................................%##
###..S................1..........B...%...........%##
###.............................BB...%.1......3..%##
###............######..............b.%..........t%##
###.H......A..t######.H...........1t.%.........A.%##
###............######................%...........%##
#####################################%%%%%%%%%%%%%##
####################################################
####################################################
`.trim().split('\n');

const SOLID = new Set(['#', '%', 'B', 'D']);
const HELL = new Set(['%', '~']);
export const CELL = 2.5;
export const WALL_H = 4.2;

const isSpace = ch => ch !== '#' && ch !== '%' && ch !== 'B' && ch !== 'D';
const isHellCell = (x, y) => (x >= 32 && y <= 16) || (x >= 37 && y >= 19);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.map = MAP.map(r => r.replace(/\r/g, ''));
    this.h = this.map.length;
    this.w = this.map[0].length;
    for (const row of this.map) if (row.length !== this.w) throw new Error('Map rows must be equal length');
    this.gateOpen = false;
    this.gateOpening = 0;
    this.gateCells = [];
    this.barrels = [];
    this.torches = [];
    this.lamps = [];
    this.interactables = [];
    this.pickupSpawns = [];
    this.enemySpawns = [];
    this.playerSpawn = null;
    this.exitCells = new Set();
    this.exitCenter = new THREE.Vector3();
    this.lights = [];
    this.dynamic = [];
    this.ray = new THREE.Raycaster();
    this._cell = new THREE.Vector3();
    this.build();
  }

  idx(x, y) { return y * this.w + x; }

  cellChar(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return '#';
    return this.map[y][x];
  }

  setCell(x, y, ch) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const row = this.map[y].split('');
    row[x] = ch;
    this.map[y] = row.join('');
  }

  isSolidCell(x, y) {
    const ch = this.cellChar(x, y);
    if (ch === 'D') return !this.gateOpen;
    return SOLID.has(ch);
  }

  isSolid(wx, wz, pad = 0) {
    const minX = Math.floor((wx - pad) / CELL), maxX = Math.floor((wx + pad) / CELL);
    const minY = Math.floor((wz - pad) / CELL), maxY = Math.floor((wz + pad) / CELL);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      if (this.isSolidCell(x, y)) return true;
    }
    return false;
  }

  // circle vs grid rects, blocks with a little padding
  isBlocked(wx, wz, radius) {
    const minX = Math.floor((wx - radius) / CELL), maxX = Math.floor((wx + radius) / CELL);
    const minY = Math.floor((wz - radius) / CELL), maxY = Math.floor((wz + radius) / CELL);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!this.isSolidCell(x, y)) continue;
        const rx = x * CELL, rz = y * CELL;
        const cx = Math.max(rx, Math.min(wx, rx + CELL));
        const cz = Math.max(rz, Math.min(wz, rz + CELL));
        const dx = wx - cx, dz = wz - cz;
        if (dx * dx + dz * dz < radius * radius) return true;
      }
    }
    return false;
  }

  cellAt(wx, wz) {
    return { x: Math.floor(wx / CELL), y: Math.floor(wz / CELL) };
  }

  cellCenter(x, y) {
    return new THREE.Vector3((x + 0.5) * CELL, 0, (y + 0.5) * CELL);
  }

  isAcid(wx, wz) {
    const { x, y } = this.cellAt(wx, wz);
    return this.cellChar(x, y) === '~';
  }

  isExit(wx, wz) {
    const { x, y } = this.cellAt(wx, wz);
    return this.exitCells.has(`${x},${y}`) || this.cellChar(x, y) === 'X';
  }

  lineOfSight(ax, az, bx, bz, pad = 0.12) {
    const dx = bx - ax, dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const steps = Math.ceil(dist / 0.28);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isSolid(ax + dx * t, az + dz * t, pad)) return false;
    }
    return true;
  }

  rayWall(ox, oz, dx, dz, maxDist = 80) {
    let dist = 0;
    const step = 0.09;
    while (dist < maxDist) {
      dist += step;
      if (this.isSolid(ox + dx * dist, oz + dz * dist, 0.02)) {
        return Math.max(0, dist - step);
      }
    }
    return maxDist;
  }

  findPath(from, to, maxNodes = 2400) {
    if (from.x === to.x && from.y === to.y) return [];
    if (!this.walkableCell(to.x, to.y)) return [];
    const W = this.w;
    const start = this.idx(from.x, from.y);
    const goal = this.idx(to.x, to.y);
    const came = new Int32Array(this.w * this.h).fill(-1);
    const seen = new Uint8Array(this.w * this.h);
    const qx = new Int16Array(maxNodes), qy = new Int16Array(maxNodes);
    let head = 0, tail = 0;
    qx[tail] = from.x; qy[tail] = from.y; tail++;
    seen[start] = 1;
    let found = false;
    while (head < tail && head < maxNodes) {
      const cx = qx[head], cy = qy[head]; head++;
      if (cx === to.x && cy === to.y) { found = true; break; }
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const ni = this.idx(nx, ny);
        if (seen[ni]) continue;
        if (!this.walkableCell(nx, ny)) continue;
        seen[ni] = 1;
        came[ni] = this.idx(cx, cy);
        qx[tail] = nx; qy[tail] = ny; tail++;
        if (tail >= maxNodes) break;
      }
    }
    if (!found) return [];
    const path = [];
    let cur = goal;
    while (cur !== start && cur !== -1 && path.length < 64) {
      path.push({ x: cur % W, y: Math.floor(cur / W) });
      cur = came[cur];
    }
    path.reverse();
    return path;
  }

  walkableCell(x, y) {
    return !this.isSolidCell(x, y);
  }

  build() {
    const scene = this.scene;
    this.wallTechData = [];
    this.wallHellData = [];

    const floorTech = [];
    const floorHell = [];
    const ceilTech = [];
    const acidCells = [];
    const exitCells = [];
    const crateCells = [];
    const torchCells = [];
    const barrelCells = [];

    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const ch = this.cellChar(x, y);
        if (ch === 'S' && !this.playerSpawn) {
          this.playerSpawn = this.cellCenter(x, y);
        }
        if (ch === '1') this.enemySpawns.push({ type: 'zombie', x, y });
        else if (ch === '2') this.enemySpawns.push({ type: 'imp', x, y });
        else if (ch === '3') this.enemySpawns.push({ type: 'pinky', x, y });
        else if (ch === 'H') this.pickupSpawns.push({ type: 'health', x, y });
        else if (ch === 'A') this.pickupSpawns.push({ type: 'armor', x, y });
        else if (ch === 'g') this.pickupSpawns.push({ type: 'shotgun', x, y });
        else if (ch === 'c') this.pickupSpawns.push({ type: 'chaingun', x, y });
        else if (ch === 'k') this.pickupSpawns.push({ type: 'key', x, y });
        else if (ch === 'b') barrelCells.push({ x, y });
        else if (ch === 't') torchCells.push({ x, y });
        else if (ch === 'X') { this.exitCells.add(`${x},${y}`); exitCells.push({ x, y }); }
        else if (ch === 'D') this.gateCells.push({ x, y });
        else if (ch === 'B') crateCells.push({ x, y });

        const walkable = isSpace(ch);
        if (ch === '#') {
          if (this.adjacentWalkable(x, y)) this.wallTechData.push({ x, y });
        } else if (ch === '%') {
          if (this.adjacentWalkable(x, y)) this.wallHellData.push({ x, y });
        } else if (walkable) {
          const hell = isHellCell(x, y);
          if (ch === '~') acidCells.push({ x, y, hell: true });
          else if (ch === 'X') { /* exit pad drawn separately */ }
          else (hell ? floorHell : floorTech).push({ x, y });
          if (!this.openAir(x, y)) ceilTech.push({ x, y, hell });
        }
        if (ch === 'B' || ch === 'D') {
          const hell = isHellCell(x, y);
          (hell ? floorHell : floorTech).push({ x, y });
          if (!this.openAir(x, y)) ceilTech.push({ x, y, hell });
        }
      }
    }
    if (!this.playerSpawn) this.playerSpawn = this.cellCenter(5, 34);

    this.buildInstancedBoxes(this.wallTechData, 'wallTech');
    this.buildInstancedBoxes(this.wallHellData, 'wallHell');
    this.buildFloors(floorTech, 'floorTech', false);
    this.buildFloors(floorHell, 'floorHell', false);
    this.buildCeilings(ceilTech);
    this.buildAcid(acidCells);
    this.buildExitPad(exitCells);
    this.buildCrates(crateCells);
    this.buildTorches(torchCells);
    this.buildBarrels(barrelCells);
    this.buildGate();
    this.buildLights();
    this.buildDetails();
    this.buildSky();
  }

  openAir(x, y) {
    return x >= 37 && x <= 49 && y >= 19 && y <= 38;
  }

  adjacentWalkable(x, y) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (isSpace(this.cellChar(x + dx, y + dy))) return true;
    }
    return false;
  }

  buildInstancedBoxes(cells, texName) {
    if (!cells.length) return;
    const geo = new THREE.BoxGeometry(CELL, WALL_H, CELL);
    const mat = standard(0xffffff, { roughness: 0.88, metalness: 0.18 });
    mat.map = textures.get(texName);
    const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    const color = new THREE.Color();
    let i = 0;
    for (const { x, y } of cells) {
      pos.set((x + 0.5) * CELL, WALL_H / 2, (y + 0.5) * CELL);
      const rot = (Math.floor(Math.random() * 4) * Math.PI) / 2;
      q.setFromEuler(new THREE.Euler(0, rot, 0));
      m.compose(pos, q, s);
      mesh.setMatrixAt(i, m);
      const t = 0.86 + Math.random() * 0.22;
      color.setRGB(t, t * (0.94 + Math.random() * 0.07), t * (0.88 + Math.random() * 0.08));
      mesh.setColorAt(i, color);
      i++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    if (texName === 'wallTech') this.wallMesh = mesh; else this.wallHellMesh = mesh;
  }

  buildFloors(cells, texName, isAcid) {
    if (!cells.length) return;
    const geo = new THREE.PlaneGeometry(CELL, CELL);
    const mat = standard(0xffffff, { roughness: 0.9, metalness: 0.15 });
    mat.map = textures.get(texName);
    const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const s = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    const color = new THREE.Color();
    cells.forEach(({ x, y }, i) => {
      pos.set((x + 0.5) * CELL, 0, (y + 0.5) * CELL);
      m.compose(pos, q, s);
      mesh.setMatrixAt(i, m);
      const t = 0.84 + Math.random() * 0.24;
      color.setRGB(t, t, t * (0.92 + Math.random() * 0.08));
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    if (texName === 'floorTech') this.floorTechMesh = mesh;
  }

  buildCeilings(cells) {
    if (!cells.length) return;
    const geo = new THREE.PlaneGeometry(CELL, CELL);
    const mat = standard(0xffffff, { roughness: 0.95, metalness: 0.1 });
    mat.map = textures.get('ceil');
    const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    const s = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    cells.forEach(({ x, y }, i) => {
      pos.set((x + 0.5) * CELL, WALL_H, (y + 0.5) * CELL);
      m.compose(pos, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  buildAcid(cells) {
    if (!cells.length) return;
    const tex = textures.get('acid');
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    const geo = new THREE.PlaneGeometry(CELL, CELL);
    const mat = standard(0xffffff, { roughness: 0.35, metalness: 0.05, emissive: 0x2e7a12, emissiveIntensity: 0.6 });
    mat.map = tex;
    mat.emissiveMap = tex;
    const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const s = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    cells.forEach(({ x, y }, i) => {
      pos.set((x + 0.5) * CELL, 0.055, (y + 0.5) * CELL);
      m.compose(pos, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.acidMaterial = mat;
    this.acidTexture = tex;
    // a few glow sprites over the pool
    for (let i = 0; i < cells.length; i += 3) {
      const { x, y } = cells[i];
      const s = makeGlowSprite(0x76ff3e, 2.5 + Math.random() * 1.5, 0.16);
      s.position.set((x + 0.5) * CELL, 0.5, (y + 0.5) * CELL);
      this.scene.add(s);
    }
  }

  buildExitPad(cells) {
    if (!cells.length) return;
    const tex = textures.get('exitPad');
    const geo = new THREE.PlaneGeometry(CELL, CELL);
    const mat = standard(0xffffff, { roughness: 0.4, metalness: 0.3, emissive: 0x2f8c46, emissiveIntensity: 0.65 });
    mat.map = tex;
    mat.emissiveMap = tex;
    const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const s = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    cells.forEach(({ x, y }, i) => {
      pos.set((x + 0.5) * CELL, 0.03, (y + 0.5) * CELL);
      m.compose(pos, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.exitCenter.set(16 * CELL, 0, 9.5 * CELL);
    this.exitBeacons = [];
    for (const [x, y] of [[14.4, 8.4], [17.6, 10.6], [14.4, 10.6]]) {
      const beacon = buildExitBeacon();
      beacon.position.set(x * CELL, 0, y * CELL);
      beacon.scale.setScalar(0.85);
      this.scene.add(beacon);
      this.exitBeacons.push(beacon);
    }
  }

  buildCrates(cells) {
    for (const { x, y } of cells) {
      const crate = buildCrate();
      crate.position.set((x + 0.5) * CELL, 0, (y + 0.5) * CELL);
      crate.rotation.y = (Math.floor(Math.random() * 4) * Math.PI) / 2;
      crate.scale.setScalar(0.93 + Math.random() * 0.05);
      this.scene.add(crate);
    }
  }

  buildTorches(cells) {
    for (const { x, y } of cells) {
      const torch = buildTorch();
      let bx = x, by = y, best = 99;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (this.isSolidCell(x + dx, y + dy)) { bx = x + dx; by = y + dy; best = 1; break; }
      }
      let px = (x + 0.5) * CELL, pz = (y + 0.5) * CELL;
      if (best === 1) {
        px += (bx - x) * (CELL * 0.32);
        pz += (by - y) * (CELL * 0.32);
      }
      torch.position.set(px, 0, pz);
      torch.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(torch);
      this.torches.push({ group: torch, seeds: Math.random() * 10 });
    }
  }

  buildBarrels(cells) {
    for (const { x, y } of cells) {
      const barrel = buildBarrel();
      barrel.position.set((x + 0.5) * CELL, 0, (y + 0.5) * CELL);
      barrel.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(barrel);
      this.barrels.push({ group: barrel, x, y, alive: true, radius: 0.46, pos: barrel.position.clone().add(new THREE.Vector3(0, 0.6, 0)) });
    }
  }

  buildGate() {
    if (!this.gateCells.length) return;
    const minY = Math.min(...this.gateCells.map(c => c.y));
    const maxY = Math.max(...this.gateCells.map(c => c.y));
    const x = this.gateCells[0].x;
    const zMin = minY * CELL, zMax = (maxY + 1) * CELL;
    const cz = (zMin + zMax) / 2;
    const width = (zMax - zMin) / 2 - 0.05;
    const gate = new THREE.Group();
    gate.position.set((x + 0.5) * CELL, 0, cz);
    const mat = standard(0xffffff, { roughness: 0.62, metalness: 0.35 });
    mat.map = textures.get('door');
    const edge = standard(0x1c1b18, { roughness: 0.5, metalness: 0.7 });
    const glow = standard(0x170d0b, { emissive: 0xff3722, emissiveIntensity: 1.8, roughness: 0.4 });
    const panels = [];
    for (const side of [-1, 1]) {
      const panel = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, WALL_H - 0.08, width), mat);
      mesh.position.y = WALL_H / 2;
      panel.add(mesh);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, width + 0.08), edge);
      trim.position.y = WALL_H - 0.1;
      panel.add(trim);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, width * 0.8), glow);
      strip.position.set(-0.03, 2.2, 0);
      panel.add(strip);
      panel.position.z = side * width / 2;
      gate.add(panel);
      panels.push(panel);
    }
    // frame
    for (const z of [zMin + 0.25, zMax - 0.25]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.7, WALL_H, 0.4), edge);
      col.position.set(0, WALL_H / 2, z - cz);
      gate.add(col);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, zMax - zMin), edge);
    top.position.set(0, WALL_H - 0.18, 0);
    gate.add(top);
    // warning sign above the gate, facing east
    const signMat = new THREE.MeshBasicMaterial({ map: makeTextTexture('EXIT  //  SEALED', { width: 512, height: 96, bg: 'rgba(10,8,7,0.92)', color: '#ff7a5a', font: 'bold 36px monospace', border: '#8c2c1f' }), transparent: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 0.72), signMat);
    sign.position.set(0.36, WALL_H - 0.62, 0);
    sign.rotation.y = Math.PI / 2;
    gate.add(sign);
    this.scene.add(gate);
    this.gate = { group: gate, panels, x, cz, width, sign, signMat, promptRadius: 4.2 };
  }

  buildLights() {
    const add = (x, y, z, color, intensity, distance, flicker = 0) => {
      const l = new THREE.PointLight(color, intensity, distance, 1.6);
      l.position.set(x * CELL, y, z * CELL);
      this.scene.add(l);
      this.lights.push({ light: l, flicker, seed: Math.random() * 100 });
      return l;
    };
    add(9, 3.5, 34, 0xffb15e, 42, 16, 0.04);
    add(28, 3.6, 30, 0xffd39a, 55, 19, 0.02);
    add(33, 3.6, 36, 0xd9c18a, 35, 15, 0.05);
    add(43, 3.5, 24.5, 0xff7a3d, 60, 20, 0.12);
    add(43, 3.5, 35, 0xff6b2a, 48, 18, 0.1);
    add(40, 3.5, 9, 0xff5a35, 52, 19, 0.12);
    add(20, 3.3, 9.5, 0x89ffae, 34, 15, 0.03);
    add(45, 3.2, 6.5, 0xff4730, 26, 12, 0.16);
    // broad cool fill from above so geometry reads in software rendering
    const fill = new THREE.HemisphereLight(0x645848, 0x180d09, 1.16);
    this.scene.add(fill);
    const amb = new THREE.AmbientLight(0x46362a, 1.24);
    this.scene.add(amb);
  }

  buildDetails() {
    // ceiling lamps in a few spots
    const lampSpots = [[9, 34], [26, 31], [34, 28], [36, 25], [22, 11], [27, 7], [38, 11], [46, 6], [24, 37]];
    for (const [x, y] of lampSpots) {
      if (this.isSolidCell(x, y) || this.openAir(x, y)) continue;
      const lamp = buildLamp();
      lamp.position.set((x + 0.5) * CELL, WALL_H - 0.12, (y + 0.5) * CELL);
      this.scene.add(lamp);
      this.lamps.push(lamp);
    }
    // pipes and cables in the hangar / control room
    const pipeMat = standard(0x3b3a32, { roughness: 0.55, metalness: 0.65 });
    const pipeSpots = [
      [21.5, 3.35, 27, 12.5, 0], [21.5, 3.15, 31, 12.5, 0],
      [33.5, 3.4, 23.8, 14, 0], [38.4, 3.25, 24, 18, 1],
      [37.5, 3.45, 22, 12, 0],
    ];
    for (const [x, y, z, len, axis] of pipeSpots) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, len, 8), pipeMat);
      pipe.position.set(x, y, z);
      if (axis === 0) pipe.rotation.z = Math.PI / 2;
      else pipe.rotation.x = Math.PI / 2;
      this.scene.add(pipe);
    }
    // cables
    const cableMat = standard(0x121210, { roughness: 0.9 });
    for (let i = 0; i < 5; i++) {
      const x0 = 21.5 + Math.random() * 11;
      const z0 = 25 + Math.random() * 12;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x0, 3.9, z0),
        new THREE.Vector3(x0 + 0.8, 3.52 + Math.random() * 0.2, z0 + 1.4),
        new THREE.Vector3(x0 + 0.2, 3.85, z0 + 2.8),
      ]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.025, 4, false), cableMat);
      this.scene.add(tube);
    }
    // wall signs
    const signData = [
      { text: 'HANGAR 09', x: 20.03, y: 2.9, z: 28.5, ry: Math.PI / 2, w: 4.4, h: 0.9 },
      { text: 'SECTOR CONTROL', x: 33.03, y: 2.9, z: 10.5, ry: Math.PI / 2, w: 5.2, h: 0.9 },
      { text: 'DOCKING BAY 03', x: 14.97, y: 2.9, z: 34.5, ry: -Math.PI / 2, w: 5.0, h: 0.9 },
      { text: 'BIOHAZARD', x: 48.97, y: 2.6, z: 29.5, ry: -Math.PI / 2, w: 3.8, h: 0.8 },
    ];
    for (const s of signData) {
      const tex = makeTextTexture(s.text, { width: 512, height: 96, bg: 'rgba(9,8,6,0.9)', color: '#cfb877', font: 'bold 38px monospace', border: '#51462c' });
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
      plane.position.set(s.x * CELL, s.y, s.z * CELL);
      plane.rotation.y = s.ry;
      this.scene.add(plane);
    }
    // small hazard lights along courtyard walls
    for (const [x, y] of [[38.2, 21], [38.2, 26], [38.2, 36], [47.8, 22], [47.8, 34]]) {
      const s = makeGlowSprite(0xff3b22, 1.1, 0.5);
      s.position.set(x * CELL, 2.4, y * CELL);
      this.scene.add(s);
    }
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(140, 24, 12);
    const mat = new THREE.MeshBasicMaterial({ map: textures.get('sky'), side: THREE.BackSide, fog: false, depthWrite: false });
    const sky = new THREE.Mesh(geo, mat);
    sky.position.set(26 * CELL, 0, 28 * CELL);
    sky.renderOrder = -10;
    this.scene.add(sky);
    this.sky = sky;

    // distant smoke/ember haze in the open court
    for (let i = 0; i < 7; i++) {
      const s = makeGlowSprite(i % 2 ? 0x7e1a0d : 0x2a0c08, 18 + Math.random() * 18, 0.09);
      s.position.set((38 + Math.random() * 10) * CELL, 4 + Math.random() * 7, (20 + Math.random() * 18) * CELL);
      this.scene.add(s);
    }
  }

  openGate() {
    if (this.gateOpen || !this.gate) return false;
    this.gateOpen = true;
    if (this.gate.signMat) {
      this.gate.signMat.map = makeTextTexture('EXIT  //  UNSEALED', { width: 512, height: 96, bg: 'rgba(8,12,9,0.92)', color: '#82ff9d', font: 'bold 42px monospace', border: '#2f8c46' });
      this.gate.signMat.needsUpdate = true;
    }
    return true;
  }

  closeGate() {
    if (!this.gate) return;
    this.gateOpen = false;
    this.gateOpening = 0;
    this.gate.panels[0].position.z = -this.gate.width / 2;
    this.gate.panels[1].position.z = this.gate.width / 2;
    if (this.gate.signMat) {
      this.gate.signMat.map = makeTextTexture('EXIT  //  SEALED', { width: 512, height: 96, bg: 'rgba(10,8,7,0.92)', color: '#ff7a5a', font: 'bold 42px monospace', border: '#8c2c1f' });
      this.gate.signMat.needsUpdate = true;
    }
  }

  update(dt, t, playerPos) {
    if (this.acidTexture) {
      this.acidTexture.offset.x = Math.sin(t * 0.08) * 0.3 + t * 0.012;
      this.acidTexture.offset.y = Math.cos(t * 0.06) * 0.2 + t * 0.006;
    }
    for (const l of this.lights) {
      if (!l.flicker) continue;
      const n = Math.sin(t * 9.3 + l.seed) * 0.5 + Math.sin(t * 23.7 + l.seed * 2) * 0.5;
      l.light.intensity = (1 + n * l.flicker) * (l.light.userData.base || (l.light.userData.base = l.light.intensity));
    }
    for (const torch of this.torches) {
      const f = torch.group.userData.flames;
      if (!f) continue;
      const n = Math.sin(t * 11 + torch.seeds) * 0.5 + Math.sin(t * 27 + torch.seeds * 2) * 0.5;
      f[0].scale.set(1 + n * 0.12, 1 + n * 0.2, 1 + n * 0.12);
      f[1].scale.set(1 - n * 0.08, 1 + n * 0.15, 1 - n * 0.08);
      f[2].material.opacity = 0.5 + n * 0.14;
      f[0].rotation.y += dt * 1.2;
    }
    if (this.gate && this.gateOpen) {
      this.gateOpening = Math.min(1, this.gateOpening + dt * 0.72);
      const slide = this.gateOpening * (this.gate.width + 0.4);
      this.gate.panels[0].position.z = -(this.gate.width / 2 + slide);
      this.gate.panels[1].position.z = (this.gate.width / 2 + slide);
    }
    if (this.exitBeacons) {
      for (const b of this.exitBeacons) {
        b.rotation.y += dt * 0.55;
        if (b.userData.glow) b.userData.glow.material.opacity = 0.42 + Math.sin(t * 2.4) * 0.1;
      }
    }
    if (this.sky && playerPos) {
      this.sky.position.x = playerPos.x;
      this.sky.position.z = playerPos.z;
    }
  }

  zoneAtCell(x, y) {
    if (y <= 15 && x <= 31) return { id: 'exit', name: 'EXTRACTION CORRIDOR', subtitle: 'E1M1 // SECTOR 09' };
    if (y <= 16 && x >= 32) return { id: 'control', name: 'SECTOR CONTROL', subtitle: 'RED CLEARANCE REQUIRED' };
    if (x >= 37 && y >= 19) return { id: 'court', name: 'THE BLOOD COURT', subtitle: 'OPEN SKY // HOSTILES' };
    if (x >= 21 && y >= 16) return { id: 'hangar', name: 'HANGAR 09', subtitle: 'UEC OUTPOST 9' };
    return { id: 'start', name: 'DOCKING BAY 03', subtitle: 'UEC OUTPOST 9' };
  }
}

export { MAP, SOLID, HELL };
