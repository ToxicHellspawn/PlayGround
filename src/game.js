import * as THREE from '../vendor/three.module.js';
import { CELL, WALL_H, World } from './world.js';
import {
  buildMarine, setMarineWeapon, animateMarine, triggerMarineMuzzle,
  buildEnemy, animateEnemy, flashMaterials, restoreMaterials, buildPickup,
  makeGlowSprite, makeBlobShadow,
} from './models.js';
import { AudioEngine } from './audio.js';
import { HUD } from './hud.js';
import { Effects } from './effects.js';
import { textures } from './textures.js';
import { GamepadInput, PAD } from './gamepad.js';

const WEAPONS = [
  { id: 'pistol', name: 'PISTOL', ammo: 'bullets', ammoType: 'BULLETS', damage: 13, pellets: 1, spread: 0.012, rate: 0.255, range: 75, sound: 'pistol', shake: 0.42 },
  { id: 'shotgun', name: 'SHOTGUN', ammo: 'shells', ammoType: 'SHELLS', damage: 9, pellets: 9, spread: 0.105, rate: 0.82, range: 46, sound: 'shotgun', shake: 1.15 },
  { id: 'chaingun', name: 'CHAINGUN', ammo: 'bullets', ammoType: 'BULLETS', damage: 7, pellets: 1, spread: 0.042, rate: 0.085, range: 70, sound: 'chaingun', shake: 0.28 },
];

const ENEMY_DEFS = {
  zombie: { hp: 42, speed: 2.55, radius: 0.42, hitW: 0.9, hitH: 1.95, hitD: 0.75, name: 'FORMER MARINE', preferred: 8.5, attackRange: 15, detect: 15 },
  imp: { hp: 68, speed: 3.25, radius: 0.45, hitW: 1.0, hitH: 1.95, hitD: 0.95, name: 'IMP', preferred: 7.2, attackRange: 12, detect: 16 },
  pinky: { hp: 150, speed: 5.0, radius: 0.72, hitW: 1.6, hitH: 1.45, hitD: 1.9, name: 'PINKY', preferred: 1.2, attackRange: 3.0, detect: 14 },
};

const AMMO_ITEMS = [
  { type: 'bullets', x: 17, y: 34 }, { type: 'bullets', x: 25, y: 33 }, { type: 'bullets', x: 34, y: 33 },
  { type: 'bullets', x: 39, y: 33 }, { type: 'bullets', x: 46, y: 24 }, { type: 'bullets', x: 36, y: 14 },
  { type: 'bullets', x: 24, y: 10 }, { type: 'bullets', x: 15, y: 13 }, { type: 'bullets', x: 30, y: 20 },
  { type: 'shells', x: 13, y: 33 }, { type: 'shells', x: 23, y: 32 }, { type: 'shells', x: 35, y: 32 },
  { type: 'shells', x: 40, y: 36 }, { type: 'shells', x: 45, y: 20 }, { type: 'shells', x: 37, y: 9 },
  { type: 'shells', x: 26, y: 14 },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
};
const easeOut = t => 1 - Math.pow(1 - t, 3);
const formatTime = seconds => {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export class Game {
  constructor() {
    this.canvas = document.querySelector('#scene');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.setClearColor(0x060403, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060403);
    this.scene.fog = new THREE.FogExp2(0x0a0604, 0.0155);

    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.08, 190);
    this.camera.rotation.order = 'YXZ';
    // Shoulder lamp: a warm, wide spotlight that keeps dark corridors readable
    // and makes the marine's silhouette stand out from the background.
    this.scene.add(this.camera);
    this.headlamp = new THREE.SpotLight(0xffd7a0, 46, 30, Math.PI / 4.6, 0.72, 1.25);
    this.headlamp.position.set(0, -0.08, 0.25);
    this.headlamp.target.position.set(0, -0.55, -10);
    this.camera.add(this.headlamp);
    this.camera.add(this.headlamp.target);

    this.hud = new HUD();
    this.gamepad = new GamepadInput();
    this.usingGamepad = false;
    this.gamepad.onConnect = pad => this.onGamepadConnected(pad);
    this.gamepad.onDisconnect = () => this.onGamepadDisconnected();
    this.audio = new AudioEngine();
    this.world = new World(this.scene);
    this.effects = new Effects(this.scene, this.renderer.getPixelRatio());
    this.hitboxMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

    this.player = {
      pos: this.world.playerSpawn.clone(),
      yaw: -Math.PI / 2,
      pitch: -0.035,
      vel: new THREE.Vector3(),
      vy: 0,
      grounded: true,
      health: 100,
      armor: 0,
      radius: 0.42,
    };
    this.marine = buildMarine('pistol');
    this.marine.position.copy(this.player.pos);
    this.marine.rotation.y = this.player.yaw;
    this.scene.add(this.marine);

    this.state = 'boot';
    this.time = 0;
    this.elapsed = 0;
    this.clock = new THREE.Clock();
    this.keys = Object.create(null);
    this.firing = false;
    this.mouseLookDrag = false;
    this.lastMouse = { x: 0, y: 0 };
    this.joystick = { x: 0, y: 0, id: null };
    this.touchLook = { id: null, x: 0, y: 0 };
    this.isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    if (this.isTouch) document.body.classList.add('touch');

    this.fireCooldown = 0;
    this.switchTimer = 0;
    this.meleeCooldown = 0;
    this.cameraKick = 0;
    this.shake = 0;
    this.aimCheckTimer = 0;
    this.aimHot = false;
    this.zoneTimer = 0;
    this.zone = null;
    this.lastZone = null;
    this.stepTimer = 0;
    this.acidTimer = 0;
    this.lightningTimer = 12 + Math.random() * 8;
    this.mouseHintTimer = 0;
    this.hadPointerLock = false;
    this.deathT = 0;
    this.deathShown = false;
    this.nextLightning = 20 + Math.random() * 20;

    this.enemies = [];
    this.items = [];
    this.hitboxes = [];
    this.projectiles = [];
    this.chainQueue = [];
    this.pickupsTaken = 0;
    this.barrelsAlive = 0;

    this.currentWeapon = 1;
    this.unlocked = new Set([1]);
    this.ammo = { bullets: 90, shells: 12 };
    this.hasKey = false;
    this.kills = 0;
    this.totalEnemies = 0;
    this.secrets = 0;
    this.secretsTotal = 2;
    this.deathCause = 'UNKNOWN';

    this.initialItems = [
      ...this.world.pickupSpawns,
      ...AMMO_ITEMS,
    ];

    this.bindUI();
    this.bindInput();
    this.createAmbient();
    this.spawnEnemies();
    this.spawnItems();
    this.refreshObjective();
    this.updateHudStatic();
    this.updatePadNote(false);
    this.hud.setVisible(false);
    this.hud.setKey(false);
    this.hud.setCrosshair(false, true);
    this.startBoot();

    this.attractAngle = 0;
    window.addEventListener('resize', () => this.onResize());
    this.onResize();
    window.__HELLSECTOR = this;
    requestAnimationFrame(() => this.loop());
  }

  bindUI() {
    this.screens = {
      boot: document.querySelector('#boot'),
      start: document.querySelector('#startScreen'),
      pause: document.querySelector('#pauseScreen'),
      death: document.querySelector('#deathScreen'),
      win: document.querySelector('#winScreen'),
    };
    document.querySelector('#startBtn').addEventListener('click', () => this.startGame());
    document.querySelector('#pauseBtn').addEventListener('click', () => {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    });
    document.querySelector('#resumeBtn').addEventListener('click', () => this.resume());
    document.querySelector('#restartBtn').addEventListener('click', () => this.startGame());
    document.querySelector('#quitBtn').addEventListener('click', () => this.quitToTitle());
    document.querySelector('#deathRestart').addEventListener('click', () => this.startGame());
    document.querySelector('#deathQuit').addEventListener('click', () => this.quitToTitle());
    document.querySelector('#winRestart').addEventListener('click', () => this.startGame());
    this.hud.onWeaponSelect = n => { if (this.state === 'playing') this.selectWeapon(n); };
    this.hud.onMute = () => this.toggleMute();
    this.hud.setWeapons(this.weaponHudDefs(), this.currentWeapon, [...this.unlocked]);
  }

  startBoot() {
    const bar = document.querySelector('#bootBar');
    const log = document.querySelector('#bootLog');
    bar.style.width = '12%';
    log.textContent = 'LINKING TO UEC OUTPOST 9...';
    setTimeout(() => { bar.style.width = '46%'; log.textContent = 'MAPPING SECTOR 09...'; }, 160);
    setTimeout(() => { bar.style.width = '82%'; log.textContent = 'DEMON SIGNATURES DETECTED...'; }, 340);
    setTimeout(() => {
      bar.style.width = '100%';
      log.textContent = 'LINK ESTABLISHED. WELCOME BACK, RANGER.';
      setTimeout(() => {
        this.screens.boot.classList.add('hidden');
        this.screens.start.classList.remove('hidden');
        this.state = 'title';
        requestAnimationFrame(() => this.screens.start.classList.add('ready'));
      }, 380);
    }, 660);
  }

  createAmbient() {
    const count = 360;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (2 + Math.random() * 48) * CELL;
      pos[i * 3 + 1] = 0.3 + Math.random() * 3.7;
      pos[i * 3 + 2] = (2 + Math.random() * 38) * CELL;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xb9a07a, size: 0.075, map: textures.get('glow'), transparent: true,
      opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    // embers drifting through the open courtyard
    this.emberCount = 110;
    this.emberPos = new Float32Array(this.emberCount * 3);
    this.emberSeed = new Float32Array(this.emberCount);
    for (let i = 0; i < this.emberCount; i++) {
      this.emberPos[i * 3] = (37.5 + Math.random() * 11) * CELL;
      this.emberPos[i * 3 + 1] = 0.4 + Math.random() * 7.5;
      this.emberPos[i * 3 + 2] = (19.5 + Math.random() * 18.5) * CELL;
      this.emberSeed[i] = Math.random() * 100;
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    const em = new THREE.PointsMaterial({
      color: 0xff6d2a, size: 0.1, map: textures.get('glow'), transparent: true,
      opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.embers = new THREE.Points(eg, em);
    this.embers.frustumCulled = false;
    this.scene.add(this.embers);
  }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.pixelRatio = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = h > w * 1.15 ? 74 : w < 700 ? 68 : 64;
    this.camera.updateProjectionMatrix();
    this.effects.setPixelRatio(this.pixelRatio);
  }

  weaponHudDefs() {
    return WEAPONS.map(def => ({
      name: def.name,
      ammo: this.ammo[def.ammo],
      ammoType: def.ammoType,
    }));
  }

  updateHudStatic() {
    this.hud.setPlayer(this.player.health, this.player.armor);
    this.hud.setWeapons(this.weaponHudDefs(), this.currentWeapon, [...this.unlocked]);
    this.hud.setKills(this.kills, this.totalEnemies);
    this.hud.setKey(this.hasKey);
  }

  resetLevel() {
    for (const e of this.enemies) {
      if (e.root) this.scene.remove(e.root);
    }
    this.enemies = [];
    this.hitboxes = [];
    for (const item of this.items) {
      if (item.group) this.scene.remove(item.group);
    }
    this.items = [];
    for (const p of this.projectiles) this.scene.remove(p.group);
    this.projectiles = [];
    this.chainQueue = [];
    this.effects.clear();

    this.world.closeGate();
    for (const b of this.world.barrels) {
      b.alive = true;
      b.group.visible = true;
    }

    this.player.pos.copy(this.world.playerSpawn);
    this.player.pos.y = 0;
    this.player.vel.set(0, 0, 0);
    this.player.vy = 0;
    this.player.grounded = true;
    this.player.health = 100;
    this.player.armor = 0;
    this.player.yaw = -Math.PI / 2;
    this.player.pitch = -0.035;
    this.player.invuln = 0;

    this.marine.visible = true;
    this.marine.position.copy(this.player.pos);
    this.marine.rotation.set(0, this.player.yaw, 0);
    this.marine.userData.shadow.position.y = 0.025;
    this.marine.userData.flash.visible = false;

    this.currentWeapon = 1;
    this.unlocked = new Set([1]);
    this.ammo = { bullets: 90, shells: 12 };
    this.setWeaponModel('pistol');
    this.hasKey = false;
    this.kills = 0;
    this.secrets = 0;
    this.elapsed = 0;
    this.deathT = 0;
    this.deathShown = false;
    this.fireCooldown = 0;
    this.switchTimer = 0;
    this.meleeCooldown = 0;
    this.cameraKick = 0;
    this.shake = 0;
    this.acidTimer = 0;
    this.nextLightning = 20 + Math.random() * 20;
    this.aimHot = false;
    this.hud.setDead(false);
    this.hud.setKey(false);
    this.hud.setCrosshair(false, false);
    this.hud.setMouseHint(false);
    this.spawnEnemies();
    this.spawnItems();
    this.refreshObjective();
    this.updateHudStatic();
  }

  spawnEnemies() {
    this.totalEnemies = this.world.enemySpawns.length;
    this.kills = 0;
    for (const spawn of this.world.enemySpawns) {
      const def = ENEMY_DEFS[spawn.type];
      const root = buildEnemy(spawn.type);
      const center = this.world.cellCenter(spawn.x, spawn.y);
      root.position.set(center.x, 0, center.z);
      root.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(root);
      const enemy = {
        type: spawn.type,
        def,
        root,
        hp: def.hp,
        maxHp: def.hp,
        cell: { x: spawn.x, y: spawn.y },
        alerted: false,
        state: 'idle',
        windup: 0,
        pending: null,
        cooldown: 0.4 + Math.random() * 0.8,
        path: [],
        pathTimer: 0,
        animPhase: Math.random() * 10,
        baseY: 0,
        mats: root.userData.mats,
        flash: 0,
        dead: false,
        removed: false,
        deadTimer: 0,
        fallDir: Math.random() < 0.5 ? -1 : 1,
        seed: Math.random() * 100,
        hitPoint: new THREE.Vector3(),
      };
      const hitbox = new THREE.Mesh(new THREE.BoxGeometry(def.hitW, def.hitH, def.hitD), this.hitboxMat);
      hitbox.position.y = def.hitH / 2 + 0.05;
      hitbox.userData.enemy = enemy;
      root.add(hitbox);
      enemy.hitbox = hitbox;
      this.hitboxes.push(hitbox);
      this.enemies.push(enemy);
    }
    this.hud.setKills(this.kills, this.totalEnemies);
  }

  spawnItems() {
    for (const def of this.initialItems) this.createItem(def);
    this.secretsTotal = this.items.filter(i => i.secret).length;
  }

  createItem(def) {
    const group = buildPickup(def.type);
    const center = this.world.cellCenter(def.x, def.y);
    group.position.set(center.x, 0, center.z);
    group.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(group);
    const secret = def.secret ?? (def.type === 'armor' && ((def.x === 11 && def.y === 37) || (def.x === 47 && def.y === 37)));
    const item = {
      type: def.type,
      x: def.x, y: def.y,
      group,
      inner: group.userData.inner,
      alive: true,
      seed: Math.random() * 12,
      baseY: 0,
      secret,
      dynamic: !!def.dynamic,
      amount: def.amount,
    };
    this.items.push(item);
    return item;
  }

  spawnDrop(type, pos) {
    const { x, y } = this.world.cellAt(pos.x, pos.z);
    if (this.world.isSolidCell(x, y)) return;
    const item = this.createItem({ type, x, y, dynamic: true });
    item.group.position.x += (Math.random() - 0.5) * 0.8;
    item.group.position.z += (Math.random() - 0.5) * 0.8;
  }

  setWeaponModel(id) {
    setMarineWeapon(this.marine, id);
  }

  bindInput() {
    const blocking = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
    window.addEventListener('keydown', e => {
      if (blocking.has(e.code)) e.preventDefault();
      this.keys[e.code] = true;
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
        return;
      }
      if (this.state === 'title' && (e.code === 'Enter' || e.code === 'Space')) { this.startGame(); return; }
      if (this.state !== 'playing') return;
      if (e.code === 'KeyM') this.toggleMute();
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyV' || e.code === 'KeyF') this.melee();
      if (e.code === 'Digit1') this.selectWeapon(1);
      if (e.code === 'Digit2') this.selectWeapon(2);
      if (e.code === 'Digit3') this.selectWeapon(3);
      if (e.code === 'KeyQ') this.cycleWeapon();
      if (e.code === 'Space') this.jumpRequested = true;
      if (e.code === 'Tab') this.hud.toast('AUTOMAP OFFLINE // NAVIGATE BY SIGHT', '', 1.4);
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => {
      this.keys = Object.create(null);
      this.firing = false;
      this.joystick.x = 0; this.joystick.y = 0;
    });

    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('mousedown', e => {
      this.usingGamepad = false;
      if (this.state !== 'playing') return;
      if (e.button === 0) {
        if (!this.isTouch && !document.pointerLockElement) this.requestLock();
        this.firing = true;
        this.tryFire();
      } else if (e.button === 2) {
        this.mouseLookDrag = true;
        this.lastMouse.x = e.clientX;
        this.lastMouse.y = e.clientY;
      }
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 0) this.firing = false;
      if (e.button === 2) this.mouseLookDrag = false;
    });
    window.addEventListener('mousemove', e => {
      if (this.state !== 'playing') return;
      if (document.pointerLockElement === this.canvas) {
        this.usingGamepad = false;
        this.look(e.movementX, e.movementY, 0.00225);
      } else if (this.mouseLookDrag) {
        this.usingGamepad = false;
        this.look(e.clientX - this.lastMouse.x, e.clientY - this.lastMouse.y, 0.0036);
        this.lastMouse.x = e.clientX;
        this.lastMouse.y = e.clientY;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === this.canvas) {
        this.hadPointerLock = true;
        this.hud.setMouseHint(false);
      } else if (this.state === 'playing' && this.hadPointerLock) {
        this.hadPointerLock = false;
        this.pause();
      }
    });
    document.addEventListener('pointerlockerror', () => {
      this.hud.setMouseHint(true);
    });

    const joy = document.querySelector('#joystick');
    const knob = document.querySelector('#joystickKnob');
    const moveJoy = e => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      let dx = (e.clientX - cx) / (rect.width * 0.42);
      let dy = (e.clientY - cy) / (rect.height * 0.42);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      this.joystick.x = dx;
      this.joystick.y = dy;
      knob.style.transform = `translate(calc(-50% + ${dx * 32}px), calc(-50% + ${dy * 32}px))`;
    };
    joy.addEventListener('pointerdown', e => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.joystick.id = e.pointerId;
      try { joy.setPointerCapture(e.pointerId); } catch { /* synthetic or stale pointer */ }
      moveJoy(e);
    });
    joy.addEventListener('pointermove', e => {
      if (this.joystick.id === e.pointerId) moveJoy(e);
    });
    const endJoy = e => {
      if (this.joystick.id !== e.pointerId) return;
      this.joystick.id = null; this.joystick.x = 0; this.joystick.y = 0;
      knob.style.transform = 'translate(-50%,-50%)';
    };
    joy.addEventListener('pointerup', endJoy);
    joy.addEventListener('pointercancel', endJoy);

    const lookZone = document.querySelector('#lookZone');
    lookZone.addEventListener('pointerdown', e => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.touchLook.id = e.pointerId;
      this.touchLook.x = e.clientX;
      this.touchLook.y = e.clientY;
      try { lookZone.setPointerCapture(e.pointerId); } catch { /* synthetic or stale pointer */ }
    });
    lookZone.addEventListener('pointermove', e => {
      if (this.touchLook.id !== e.pointerId) return;
      const dx = e.clientX - this.touchLook.x;
      const dy = e.clientY - this.touchLook.y;
      this.touchLook.x = e.clientX;
      this.touchLook.y = e.clientY;
      this.look(dx, dy, 0.0042);
    });
    const endLook = e => { if (this.touchLook.id === e.pointerId) this.touchLook.id = null; };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);

    const fireBtn = document.querySelector('#btnFire');
    fireBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (this.state !== 'playing') return;
      this.firing = true;
      this.tryFire();
    });
    const stopFire = e => { e.preventDefault(); this.firing = false; };
    fireBtn.addEventListener('pointerup', stopFire);
    fireBtn.addEventListener('pointercancel', stopFire);
    fireBtn.addEventListener('pointerleave', () => { this.firing = false; });
    document.querySelector('#btnJump').addEventListener('pointerdown', e => { e.preventDefault(); if (this.state === 'playing') this.jumpRequested = true; });
    document.querySelector('#btnMelee').addEventListener('pointerdown', e => { e.preventDefault(); if (this.state === 'playing') this.melee(); });
    document.querySelector('#btnSwitch').addEventListener('pointerdown', e => { e.preventDefault(); if (this.state === 'playing') this.cycleWeapon(); });

    const touchStart = () => {
      this.usingGamepad = false;
      if (this.isTouch) document.body.classList.add('touch');
    };
    window.addEventListener('touchstart', touchStart, { passive: true });
  }

  onGamepadConnected(pad) {
    this.updatePadNote(true, pad);
    document.body.classList.add('pad-connected');
    if (this.state === 'playing' || this.state === 'paused') {
      this.hud.toast('CONTROLLER LINKED // RT FIRE', 'good', 2.4);
    }
    // A pad can connect while the mouse hint is visible; controller users do
    // not need pointer lock, so clear the prompt as soon as they touch it.
    if (this.usingGamepad) this.hud.setMouseHint(false);
  }

  onGamepadDisconnected() {
    this.updatePadNote(false);
    document.body.classList.remove('pad-connected');
    if (this.state === 'playing' || this.state === 'paused') {
      this.hud.toast('CONTROLLER DISCONNECTED', 'bad', 2);
    }
  }

  updatePadNote(connected, pad = null) {
    const el = document.querySelector('#padNote');
    if (!el) return;
    el.classList.toggle('linked', !!connected);
    if (connected) {
      const name = String(pad?.id || 'CONTROLLER').replace(/\s*\(.*$/, '').trim().toUpperCase();
      el.textContent = `GAMEPAD // ${name.slice(0, 30)} LINKED`;
    } else {
      el.textContent = 'GAMEPAD // A START · RT FIRE · X USE · START PAUSE';
    }
  }

  useGamepadInput() {
    if (this.usingGamepad) return;
    this.usingGamepad = true;
    this.hud.setMouseHint(false);
    // Gamepad presses are a valid user gesture in most browsers; use the first
    // one to unlock/start Web Audio without asking for an extra click.
    this.audio.init();
    if (this.audio.ctx && this.audio.ctx.state === 'suspended') this.audio.ctx.resume();
  }

  updateGamepad(dt) {
    const pad = this.gamepad;
    pad.poll();
    if (!pad.connected) return;
    if (pad.activity) this.useGamepadInput();

    if (this.state === 'title') {
      if (pad.justPressed(PAD.A) || pad.justPressed(PAD.MENU)) this.startGame(true);
      return;
    }

    if (this.state === 'paused') {
      if (pad.justPressed(PAD.A) || pad.justPressed(PAD.MENU) || pad.justPressed(PAD.B)) this.resume(true);
      else if (pad.justPressed(PAD.X)) this.startGame(true);
      else if (pad.justPressed(PAD.Y)) this.quitToTitle();
      return;
    }

    if (this.state === 'dead' || this.state === 'won') {
      if (pad.justPressed(PAD.A) || pad.justPressed(PAD.MENU)) this.startGame(true);
      else if (pad.justPressed(PAD.B) || pad.justPressed(PAD.VIEW)) this.quitToTitle();
      return;
    }

    if (this.state !== 'playing') return;

    if (pad.justPressed(PAD.MENU) || pad.justPressed(PAD.VIEW)) {
      this.pause();
      return;
    }

    if (pad.justPressed(PAD.A)) this.jumpRequested = true;
    if (pad.justPressed(PAD.B)) this.melee();
    if (pad.justPressed(PAD.X)) this.interact();
    if (pad.justPressed(PAD.Y) || pad.justPressed(PAD.RB) || pad.justPressed(PAD.RIGHT)) this.cycleWeapon(1);
    if (pad.justPressed(PAD.LB) || pad.justPressed(PAD.LEFT)) this.cycleWeapon(-1);

    const aimScale = pad.aim ? 0.52 : 1;
    if (Math.abs(pad.lookX) > 0.001 || Math.abs(pad.lookY) > 0.001) {
      this.player.yaw -= pad.lookX * 2.75 * aimScale * dt;
      this.player.pitch = clamp(this.player.pitch - pad.lookY * 1.9 * aimScale * dt, -0.9, 0.72);
    }
  }

  look(dx, dy, sens) {
    this.player.yaw -= dx * sens;
    this.player.pitch = clamp(this.player.pitch - dy * sens, -0.9, 0.72);
  }

  requestLock() {
    if (this.isTouch) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => this.hud.setMouseHint(true));
    } catch {
      this.hud.setMouseHint(true);
    }
  }

  startGame(fromGamepad = false) {
    this.usingGamepad = fromGamepad;
    this.audio.init();
    if (this.audio.ctx && this.audio.ctx.state === 'suspended') this.audio.ctx.resume();
    this.hideScreens();
    this.resetLevel();
    this.state = 'playing';
    document.body.classList.add('in-play');
    this.hud.setVisible(true);
    this.hud.setCrosshair(false, false);
    this.hud.setDead(false);
    this.hud.setMouseHint(false);
    this.hud.setMuted(this.audio.muted);
    const cell = this.world.cellAt(this.player.pos.x, this.player.pos.z);
    this.zone = this.world.zoneAtCell(cell.x, cell.y);
    this.lastZone = this.zone.id;
    this.hud.showLocation(this.zone);
    this.hud.toast('E1M1 // THE DESCENT', 'gold', 3);
    if (fromGamepad) this.hud.toast('PAD: RT FIRE // A JUMP // X USE // START PAUSE', 'good', 3.4);
    this.mouseHintTimer = fromGamepad ? 0 : 1.4;
    this.attractAngle = 0;
    if (!this.isTouch && !fromGamepad) {
      setTimeout(() => { if (this.state === 'playing' && !document.pointerLockElement) this.hud.setMouseHint(true); }, 1100);
      this.requestLock();
    }
    this.clock.getDelta();
  }

  hideScreens() {
    for (const s of Object.values(this.screens)) s.classList.add('hidden');
    this.screens.start.classList.remove('ready');
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    document.body.classList.remove('in-play');
    this.firing = false;
    this.joystick.x = 0; this.joystick.y = 0;
    document.querySelector('#pauseHealth').textContent = Math.max(0, Math.ceil(this.player.health));
    document.querySelector('#pauseKills').textContent = `${this.kills}/${this.totalEnemies}`;
    document.querySelector('#pauseTime').textContent = formatTime(this.elapsed);
    this.screens.pause.classList.remove('hidden');
    this.hud.hideInteract();
    this.hud.setMouseHint(false);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  resume(fromGamepad = false) {
    if (this.state !== 'paused') return;
    this.usingGamepad = fromGamepad;
    this.screens.pause.classList.add('hidden');
    this.state = 'playing';
    document.body.classList.add('in-play');
    this.audio.init();
    if (!fromGamepad) this.requestLock();
    this.clock.getDelta();
  }

  quitToTitle() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.hadPointerLock = false;
    this.resetLevel();
    this.state = 'title';
    document.body.classList.remove('in-play');
    this.hud.setVisible(false);
    this.hud.setCrosshair(false, true);
    this.hud.setMouseHint(false);
    this.hideScreens();
    this.screens.start.classList.remove('hidden');
    requestAnimationFrame(() => this.screens.start.classList.add('ready'));
    this.attractAngle = 0;
  }

  toggleMute() {
    this.audio.init();
    const muted = this.audio.toggleMuted();
    this.hud.setMuted(muted);
    this.hud.toast(muted ? 'AUDIO MUTED' : 'AUDIO ONLINE', muted ? 'bad' : 'good', 1.2);
  }

  selectWeapon(n) {
    if (this.state !== 'playing') return;
    if (n < 1 || n > WEAPONS.length) return;
    if (!this.unlocked.has(n)) {
      this.hud.toast(`${WEAPONS[n - 1].name} NOT ACQUIRED`, 'bad', 1.3);
      return;
    }
    if (this.currentWeapon === n) return;
    this.currentWeapon = n;
    this.setWeaponModel(WEAPONS[n - 1].id);
    this.switchTimer = 0.24;
    this.hud.setWeapons(this.weaponHudDefs(), this.currentWeapon, [...this.unlocked]);
    this.player.pitch = this.player.pitch;
    this.audio.tone(220, 260, 0.06, 0.05, 'square');
  }

  cycleWeapon(dir = 1) {
    const available = [...this.unlocked].sort((a, b) => a - b);
    if (!available.length) return;
    const idx = available.indexOf(this.currentWeapon);
    const next = (idx + dir + available.length) % available.length;
    this.selectWeapon(available[next]);
  }

  die(cause) {
    if (this.state !== 'playing') return;
    this.deathCause = cause || 'UNKNOWN';
    this.state = 'dead';
    document.body.classList.remove('in-play');
    this.deathT = 0;
    this.deathShown = false;
    this.player.health = 0;
    this.firing = false;
    this.marine.userData.flash.visible = false;
    this.hud.setPlayer(0, this.player.armor);
    this.hud.setDead(true);
    this.hud.setCrosshair(false, true);
    this.hud.hideInteract();
    this.hud.flashDamage(30);
    this.audio.death();
    this.shake = Math.max(this.shake, 1.5);
    this.effects.bloodBurst(new THREE.Vector3(this.player.pos.x, 1.1, this.player.pos.z), null, 28, 4);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    setTimeout(() => {
      if (this.state !== 'dead') return;
      this.deathShown = true;
      document.querySelector('#deathKills').textContent = `${this.kills}/${this.totalEnemies}`;
      document.querySelector('#deathTime').textContent = formatTime(this.elapsed);
      document.querySelector('#deathCause').textContent = this.deathCause;
      const messages = [
        'The outpost claims another marine.',
        'UEC command will not be sending a rescue team.',
        'You made the demons work for it. Barely.',
      ];
      document.querySelector('#deathMessage').textContent = messages[Math.floor(Math.random() * messages.length)];
      this.screens.death.classList.remove('hidden');
    }, 1250);
  }

  win() {
    if (this.state !== 'playing') return;
    this.state = 'won';
    document.body.classList.remove('in-play');
    this.firing = false;
    this.hud.setCrosshair(false, true);
    this.hud.hideInteract();
    this.hud.setObjective('SECTOR CLEARED', 'EXTRACTION CONFIRMED', true);
    this.audio.victory();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    setTimeout(() => {
      if (this.state !== 'won') return;
      const ratio = this.totalEnemies ? this.kills / this.totalEnemies : 1;
      let rank = 'D';
      if (ratio >= 0.92 && this.elapsed < 8 * 60) rank = 'S';
      else if (ratio >= 0.78) rank = 'A';
      else if (ratio >= 0.55) rank = 'B';
      else if (ratio >= 0.3) rank = 'C';
      document.querySelector('#winRank').textContent = rank;
      document.querySelector('#winKills').textContent = `${this.kills}/${this.totalEnemies}`;
      document.querySelector('#winTime').textContent = formatTime(this.elapsed);
      document.querySelector('#winSecrets').textContent = `${this.secrets}/${this.secretsTotal}`;
      this.screens.win.classList.remove('hidden');
    }, 1200);
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    this.updateGamepad(dt);

    if (this.state === 'playing') {
      this.elapsed += dt;
      this.updatePlayer(dt);
      this.updateCamera(dt);
      this.scene.updateMatrixWorld();
      this.updateCombat(dt);
      this.updateEnemies(dt);
      this.updateProjectiles(dt);
      this.updateItems(dt);
      this.updateInteractions(dt);
      this.updateChain(dt);
      this.updateAimCheck(dt);
      this.updateHud(dt);
      this.updateLightning(dt);
      this.updateFootsteps(dt);
      this.updateZone(dt);
      this.effects.update(dt);
      this.world.update(dt, this.time, this.player.pos);
      this.updateAmbient(dt);
    } else if (this.state === 'dead') {
      this.deathT += dt;
      this.updateDeath(dt);
      this.updateCameraDead(dt);
      this.updateEnemies(dt);
      this.updateProjectiles(dt);
      this.effects.update(dt);
      this.world.update(dt, this.time, this.player.pos);
      this.updateAmbient(dt);
      this.hud.update(dt, this.player, 0);
    } else if (this.state === 'won') {
      this.updateAfterWin(dt);
      this.updateCameraWin(dt);
      this.effects.update(dt);
      this.world.update(dt, this.time, this.player.pos);
      this.updateAmbient(dt);
    } else if (this.state === 'title' || this.state === 'boot') {
      this.updateAttract(dt);
      this.world.update(dt, this.time, this.player.pos);
      this.updateAmbient(dt);
      this.effects.update(dt);
    } else if (this.state === 'paused') {
      // hold simulation; keep the scene stable behind the pause card
      this.world.update(0, this.time, this.player.pos);
    }

    this.renderer.render(this.scene, this.camera);
  }

  updateAmbient(dt) {
    if (!this.embers) return;
    const arr = this.embers.geometry.attributes.position.array;
    for (let i = 0; i < this.emberCount; i++) {
      const seed = this.emberSeed[i];
      const idx = i * 3;
      arr[idx + 1] += dt * (0.28 + (seed % 1) * 0.5);
      arr[idx] += Math.sin(this.time * 0.7 + seed) * dt * 0.22;
      arr[idx + 2] += Math.cos(this.time * 0.53 + seed) * dt * 0.18;
      if (arr[idx + 1] > 8.4) {
        arr[idx + 1] = 0.4;
        arr[idx] = (37.5 + Math.random() * 11) * CELL;
        arr[idx + 2] = (19.5 + Math.random() * 18.5) * CELL;
      }
    }
    this.embers.geometry.attributes.position.needsUpdate = true;
  }

  updatePlayer(dt) {
    const p = this.player;
    if (p.invuln > 0) p.invuln -= dt;
    let f = 0, s = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) f += 1;
    if (this.keys.KeyS || this.keys.ArrowDown) f -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) s += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) s -= 1;
    f -= this.joystick.y * 0.95;
    s += this.joystick.x;
    f += this.gamepad.moveY;
    s += this.gamepad.moveX;
    const len = Math.hypot(f, s);
    if (len > 1) { f /= len; s /= len; }
    const inAcid = this.world.isAcid(p.pos.x, p.pos.z);
    const sprint = this.keys.ShiftLeft || this.keys.ShiftRight || this.gamepad.sprint;
    const speed = (sprint ? 8.1 : 5.8) * (inAcid ? 0.62 : 1);
    const forward = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const wish = new THREE.Vector3().addScaledVector(forward, f).addScaledVector(right, s);
    if (wish.lengthSq() > 1) wish.normalize();
    wish.multiplyScalar(speed);
    const accel = p.grounded ? 13 : 4.5;
    const k = 1 - Math.exp(-dt * accel);
    p.vel.x += (wish.x - p.vel.x) * k;
    p.vel.z += (wish.z - p.vel.z) * k;

    const nx = p.pos.x + p.vel.x * dt;
    if (!this.world.isBlocked(nx, p.pos.z, p.radius)) p.pos.x = nx;
    else p.vel.x = 0;
    const nz = p.pos.z + p.vel.z * dt;
    if (!this.world.isBlocked(p.pos.x, nz, p.radius)) p.pos.z = nz;
    else p.vel.z = 0;

    if (this.jumpRequested) {
      this.jumpRequested = false;
      if (p.grounded) {
        p.vy = 5.2;
        p.grounded = false;
        this.audio.tone(150, 90, 0.08, 0.06, 'triangle');
      }
    }
    p.vy -= 17.5 * dt;
    p.pos.y += p.vy * dt;
    if (p.pos.y <= 0) { p.pos.y = 0; p.vy = 0; p.grounded = true; }

    this.marine.position.copy(p.pos);
    this.marine.rotation.y = p.yaw;
    const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
    const shooting = this.firing || this.gamepad.fire;
    animateMarine(this.marine, dt, horizSpeed, shooting || this.fireCooldown > 0, p.pitch, shooting);
    this.marine.userData.shadow.position.y = -p.pos.y + 0.03;
    this.marine.visible = true;

    // acid burns through the boots
    if (inAcid && p.grounded) {
      this.acidTimer -= dt;
      if (this.acidTimer <= 0) {
        this.acidTimer = 0.55;
        this.damagePlayer(8, 'TOXIC SLUDGE', null, true);
        this.effects.acidSplash(new THREE.Vector3(p.pos.x + (Math.random() - 0.5), 0.1, p.pos.z + (Math.random() - 0.5)));
      }
    } else {
      this.acidTimer = Math.min(this.acidTimer, 0.18);
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.switchTimer = Math.max(0, this.switchTimer - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.cameraKick = Math.max(0, this.cameraKick - dt * 7.5);
    this.shake = Math.max(0, this.shake - dt * 2.8);
  }

  updateCamera(dt) {
    const p = this.player;
    const pitch = p.pitch + this.cameraKick * 0.018;
    const forward = new THREE.Vector3(
      -Math.sin(p.yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(p.yaw) * Math.cos(pitch)
    );
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const bob = Math.abs(Math.sin(this.marine.userData.walkPhase)) * 0.035 * Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 6);
    const anchor = new THREE.Vector3(p.pos.x, p.pos.y + 1.5 + bob, p.pos.z);
    const pivot = anchor.clone().addScaledVector(right, 0.78);
    const dist = 4.75 + this.cameraKick * 0.12;
    const desired = pivot.clone().addScaledVector(forward, -dist).add(new THREE.Vector3(0, 0.34, 0));
    let safe = desired;
    const steps = 22;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const test = pivot.clone().lerp(desired, t);
      if (test.y < 0.34 || test.y > WALL_H - 0.12 || this.world.isSolid(test.x, test.z, 0.16)) {
        const tt = Math.max(0.12, (i - 1.6) / steps);
        safe = pivot.clone().lerp(desired, tt);
        break;
      }
    }
    if (safe.y < 0.34) safe.y = 0.34;
    const follow = 1 - Math.exp(-dt * (this.state === 'playing' ? 17 : 10));
    this.camera.position.lerp(safe, follow);
    if (this.world.isSolid(this.camera.position.x, this.camera.position.z, 0.1)) this.camera.position.copy(safe);
    // Converge the camera on the marine's forward line so the reticle and the
    // character's aim stay aligned even with the over-the-shoulder offset.
    const lookTarget = anchor.clone().addScaledVector(forward, 24);
    this.camera.lookAt(lookTarget);
    const viewDir = new THREE.Vector3();
    this.camera.getWorldDirection(viewDir);
    this.aimForward = viewDir;
    if (this.shake > 0.001) {
      const sh = this.shake * 0.1;
      this.camera.position.x += (Math.random() - 0.5) * sh;
      this.camera.position.y += (Math.random() - 0.5) * sh;
      this.camera.position.z += (Math.random() - 0.5) * sh;
      this.camera.rotation.z += (Math.random() - 0.5) * this.shake * 0.018;
    }
    const targetFov = (window.innerHeight > window.innerWidth * 1.15 ? 74 : window.innerWidth < 700 ? 68 : 64) +
      (this.keys.ShiftLeft || this.gamepad.sprint ? 2.5 : 0) - (this.gamepad.aim ? 4.5 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
    this.camera.updateProjectionMatrix();
    const close = this.camera.position.distanceTo(pivot) < 1.05;
    const wu = this.marine.userData;
    wu.head.visible = !close;
    wu.torso.visible = !close;
  }

  updateAimCheck(dt) {
    this.aimCheckTimer -= dt;
    if (this.aimCheckTimer > 0) return;
    this.aimCheckTimer = 0.075;
    if (!this.aimForward) return;
    const origin = this.camera.position;
    const dir = this.aimForward;
    const horiz = Math.hypot(dir.x, dir.z);
    let wallDist = 80;
    if (horiz > 0.001) wallDist = this.world.rayWall(origin.x, origin.z, dir.x / horiz, dir.z / horiz, 80) / horiz;
    if (dir.y > 0.01) wallDist = Math.min(wallDist, (WALL_H - 0.1 - origin.y) / dir.y);
    if (dir.y < -0.01) wallDist = Math.min(wallDist, (0.02 - origin.y) / dir.y);
    this.raycaster = this.raycaster || new THREE.Raycaster();
    this.raycaster.set(origin, dir);
    this.raycaster.far = Math.min(80, wallDist);
    const hits = this.raycaster.intersectObjects(this.hitboxes.filter(h => h.visible), false);
    let hot = false;
    if (hits.length) hot = true;
    if (!hot) {
      for (const b of this.world.barrels) {
        if (!b.alive) continue;
        const t = b.pos.clone().sub(origin).dot(dir);
        if (t > 0 && t < wallDist && b.pos.clone().sub(origin).addScaledVector(dir, -t).length() < 0.55) { hot = true; break; }
      }
    }
    if (hot !== this.aimHot) {
      this.aimHot = hot;
      this.hud.setCrosshair(hot, false);
    }
  }

  updateCombat(dt) {
    if ((this.firing || this.gamepad.fire) && this.state === 'playing' && this.fireCooldown <= 0 && this.switchTimer <= 0) {
      this.tryFire();
    }
  }

  tryFire() {
    if (this.state !== 'playing' || this.switchTimer > 0) return;
    const def = WEAPONS[this.currentWeapon - 1];
    if (this.ammo[def.ammo] <= 0) {
      this.emptyClick();
      return;
    }
    if (this.fireCooldown > 0) return;
    this.ammo[def.ammo]--;
    this.fireCooldown = def.rate;
    this.cameraKick = 1;
    this.shake = Math.max(this.shake, def.shake);
    triggerMarineMuzzle(this.marine);
    this.audio.shoot(def.sound);
    this.gamepad.rumble(def.id === 'shotgun' ? 0.55 : def.id === 'chaingun' ? 0.2 : 0.3, def.id === 'shotgun' ? 110 : 45);
    this.marine.updateMatrixWorld(true);
    const muzzleObj = this.marine.userData.weapon.userData.muzzle;
    const muzzle = new THREE.Vector3();
    muzzleObj.getWorldPosition(muzzle);
    const origin = this.camera.position.clone();
    const baseDir = this.getAimDirection(def);
    this.effects.muzzle(muzzle, baseDir);
    this.alertEnemies(this.player.pos, 18);
    for (let i = 0; i < def.pellets; i++) {
      const dir = this.addSpread(baseDir, def.spread);
      this.castShot(origin, dir, def.range, def.damage, muzzle, 'player');
    }
    this.hud.setWeapons(this.weaponHudDefs(), this.currentWeapon, [...this.unlocked]);
    if (this.ammo[def.ammo] <= 0) {
      const other = def.ammo === 'shells' ? 1 : 3;
      if (this.unlocked.has(1) && this.ammo.bullets > 0 && this.currentWeapon !== 1) {
        setTimeout(() => { if (this.state === 'playing' && this.ammo[def.ammo] <= 0) this.selectWeapon(1); }, 280);
      } else if (this.unlocked.has(other) && this.ammo[WEAPONS[other - 1].ammo] > 0) {
        setTimeout(() => { if (this.state === 'playing' && this.ammo[def.ammo] <= 0) this.selectWeapon(other); }, 280);
      }
    }
  }

  getAimDirection(def) {
    const dir = this.aimForward ? this.aimForward.clone() : new THREE.Vector3();
    if (dir.lengthSq() < 0.1) this.camera.getWorldDirection(dir);
    // gentle stickiness on touch, nearly invisible on desktop
    const strength = this.isTouch ? 0.55 : 0.14;
    let best = null;
    let bestDot = Math.cos((this.isTouch ? 7.5 : 3.2) * Math.PI / 180);
    for (const e of this.enemies) {
      if (e.dead || e.removed) continue;
      const chest = new THREE.Vector3(e.root.position.x, e.root.position.y + e.def.hitH * 0.55, e.root.position.z).sub(this.camera.position);
      const dist = chest.length();
      if (dist < 0.5 || dist > def.range) continue;
      const dot = chest.normalize().dot(dir);
      if (dot > bestDot) { bestDot = dot; best = e; }
    }
    if (best) {
      const to = new THREE.Vector3(best.root.position.x, best.root.position.y + best.def.hitH * 0.55, best.root.position.z)
        .sub(this.camera.position).normalize();
      dir.lerp(to, strength).normalize();
    }
    return dir;
  }

  addSpread(dir, spread) {
    if (spread <= 0) return dir.clone();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const a = (Math.random() - 0.5) * 2 * spread;
    const b = (Math.random() - 0.5) * 2 * spread;
    return dir.clone().addScaledVector(right, a).addScaledVector(up, b).normalize();
  }

  castShot(origin, dir, range, damage, muzzle, source) {
    const horiz = Math.hypot(dir.x, dir.z);
    let wallDist = range;
    if (horiz > 0.001) wallDist = Math.min(range, this.world.rayWall(origin.x, origin.z, dir.x / horiz, dir.z / horiz, range) / horiz);
    if (dir.y > 0.01) wallDist = Math.min(wallDist, (WALL_H - 0.1 - origin.y) / dir.y);
    if (dir.y < -0.01) wallDist = Math.min(wallDist, (0.02 - origin.y) / dir.y);
    wallDist = Math.max(0.2, wallDist);
    this.raycaster = this.raycaster || new THREE.Raycaster();
    this.raycaster.set(origin, dir);
    this.raycaster.far = wallDist;
    const hits = this.raycaster.intersectObjects(this.hitboxes.filter(h => h.visible), false);
    let bestDist = wallDist;
    let hitEnemy = null;
    let hitPoint = origin.clone().addScaledVector(dir, wallDist);
    if (hits.length && hits[0].distance < bestDist) {
      bestDist = hits[0].distance;
      hitEnemy = hits[0].object.userData.enemy;
      hitPoint = hits[0].point.clone();
    }
    let barrelHit = null;
    let barrelDist = bestDist;
    for (const b of this.world.barrels) {
      if (!b.alive) continue;
      const t = b.pos.clone().sub(origin).dot(dir);
      if (t <= 0.2 || t >= barrelDist) continue;
      const perp = b.pos.clone().sub(origin).addScaledVector(dir, -t).length();
      if (perp < 0.62) { barrelDist = t; barrelHit = b; }
    }
    let end;
    if (barrelHit) {
      hitEnemy = null;
      end = origin.clone().addScaledVector(dir, barrelDist);
      this.explodeBarrel(barrelHit);
    } else if (hitEnemy) {
      end = hitPoint;
      this.damageEnemy(hitEnemy, damage, dir, hitPoint);
    } else {
      end = hitPoint;
      if (wallDist < range - 0.1) {
        const normal = new THREE.Vector3(-dir.x, 0, -dir.z).normalize();
        this.effects.impact(end, normal);
        this.audio.impact();
      }
    }
    if (muzzle) {
      const color = source === 'enemy' ? 0xff5a3a : 0xffd49a;
      this.effects.tracers.add(muzzle, end, color, 0.07, 0.8);
    }
    return end;
  }

  emptyClick() {
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.35;
    this.audio.empty();
    this.hud.toast('OUT OF AMMO // SWITCH WEAPONS', 'bad', 1.1);
  }

  melee() {
    if (this.meleeCooldown > 0 || this.state !== 'playing') return;
    this.meleeCooldown = 0.55;
    this.gamepad.rumble(0.5, 90);
    this.marine.userData.kick = 1;
    this.cameraKick = 0.55;
    this.shake = Math.max(this.shake, 0.22);
    this.audio.tone(130, 70, 0.14, 0.2, 'triangle');
    this.audio.noise(0.16, 0.14, 'bandpass', 500, 1);
    const forward = this.aimForward ? this.aimForward.clone() : new THREE.Vector3();
    let hit = false;
    for (const e of this.enemies) {
      if (e.dead || e.removed) continue;
      const dx = e.root.position.x - this.player.pos.x;
      const dz = e.root.position.z - this.player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 3.4) continue;
      const dot = (dx * forward.x + dz * forward.z) / Math.max(0.001, d);
      if (dot < 0.3) continue;
      hit = true;
      const point = new THREE.Vector3(e.root.position.x, e.root.position.y + 1.0, e.root.position.z);
      this.damageEnemy(e, 36, forward, point);
      this.shake = Math.max(this.shake, 0.45);
    }
    this.hud.toast(hit ? 'BRUTAL' : '', hit ? 'bad' : '', 0.6);
  }

  interact() {
    if (this.state !== 'playing') return;
    const gate = this.world.gate;
    if (!gate) return;
    const d = Math.hypot(this.player.pos.x - (gate.x + 0.5) * CELL, this.player.pos.z - gate.cz);
    if (d < 5.4 && !this.world.gateOpen) {
      if (!this.hasKey) {
        this.audio.empty();
        this.hud.toast('BULKHEAD SEALED // RED KEYCARD REQUIRED', 'bad', 2.4);
      } else {
        this.openExitGate();
      }
    }
  }

  openExitGate() {
    if (this.world.openGate()) {
      this.audio.door();
      this.hud.toast('EXIT BULKHEAD UNSEALED', 'good', 2.8);
      this.hud.setObjective('REACH THE EXTRACTION PAD', 'BULKHEAD OPEN // GET TO THE GREEN PAD');
      this.shake = Math.max(this.shake, 0.35);
      const gate = this.world.gate;
      if (gate) this.effects.impact(new THREE.Vector3((gate.x + 0.5) * CELL, 2.2, gate.cz), new THREE.Vector3(-1, 0, 0), 0x9ddcff);
    }
  }

  updateInteractions(dt) {
    const gate = this.world.gate;
    if (!gate) return;
    const gx = (gate.x + 0.5) * CELL;
    const d = Math.hypot(this.player.pos.x - gx, this.player.pos.z - gate.cz);
    if (d < 4.6 && !this.world.gateOpen) {
      if (this.hasKey) this.hud.showInteract(this.isTouch ? 'APPROACH TO UNSEAL' : 'OPEN EXIT BULKHEAD');
      else this.hud.showInteract('RED KEYCARD REQUIRED');
      if (this.hasKey && d < 2.8) this.openExitGate();
    } else {
      this.hud.hideInteract();
    }
    if (this.hasKey && this.world.isExit(this.player.pos.x, this.player.pos.z)) {
      this.win();
    }
  }

  damagePlayer(amount, cause, source, raw = false) {
    if (this.state !== 'playing') return;
    if (!raw && this.player.invuln > 0) return;
    if (!raw) this.player.invuln = 0.22;
    let dmg = amount;
    if (this.player.armor > 0) {
      const absorbed = Math.min(this.player.armor, dmg * 0.48);
      this.player.armor -= absorbed;
      dmg -= absorbed;
    }
    this.player.health -= dmg;
    this.hud.flashDamage(dmg);
    this.hud.setPlayer(this.player.health, this.player.armor);
    this.audio.hurt();
    this.gamepad.rumble(clamp(dmg / 22, 0.3, 0.9), 150);
    this.shake = Math.max(this.shake, clamp(dmg / 18, 0.35, 1.3));
    if (dmg > 4) {
      this.effects.bloodBurst(new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.1, this.player.pos.z), null, 6, 1.5);
    }
    if (this.player.health <= 0) {
      this.die(cause);
    }
  }

  updateItems(dt) {
    const t = this.time;
    for (const item of this.items) {
      if (!item.alive) continue;
      item.inner.rotation.y += dt * 1.35;
      item.group.position.y = 0.06 + Math.sin(t * 2.2 + item.seed) * 0.07;
      if (item.type === 'key') item.inner.position.y = 0.1 + Math.sin(t * 2.8 + item.seed) * 0.09;
      const dx = this.player.pos.x - item.group.position.x;
      const dz = this.player.pos.z - item.group.position.z;
      if (dx * dx + dz * dz < 1.65 && this.player.pos.y < 1.6) this.pickUp(item);
    }
  }

  pickUp(item) {
    let took = false;
    let msg = '';
    let type = '';
    let flash = 'green';
    switch (item.type) {
      case 'health':
        if (this.player.health < 100) {
          this.player.health = Math.min(100, this.player.health + 25);
          msg = 'STIMPACK +25 HEALTH'; type = 'good'; took = true;
        }
        break;
      case 'armor':
        if (this.player.armor < 100) {
          this.player.armor = Math.min(100, this.player.armor + 50);
          msg = 'ARMOR VEST +50 ARMOR'; type = 'good'; took = true;
          if (item.secret) {
            this.secrets++;
            this.hud.toast('SECRET FOUND // ARMOR CACHE', 'gold', 2.8);
            this.audio.keycard();
          }
        }
        break;
      case 'bullets':
        if (this.ammo.bullets < 300) {
          this.ammo.bullets = Math.min(300, this.ammo.bullets + (item.amount || 30));
          msg = 'BULLETS +30'; type = 'gold'; took = true;
        }
        break;
      case 'shells':
        if (this.ammo.shells < 60) {
          this.ammo.shells = Math.min(60, this.ammo.shells + (item.amount || 8));
          msg = 'SHELLS +8'; type = 'gold'; took = true;
        }
        break;
      case 'shotgun':
        this.unlocked.add(2);
        this.ammo.shells = Math.min(60, this.ammo.shells + 8);
        msg = 'SHOTGUN ACQUIRED // SHELLS +8'; type = 'gold'; took = true;
        this.selectWeapon(2);
        this.audio.pickup('weapon');
        flash = 'orange';
        break;
      case 'chaingun':
        this.unlocked.add(3);
        this.ammo.bullets = Math.min(300, this.ammo.bullets + 60);
        msg = 'CHAINGUN ACQUIRED // BULLETS +60'; type = 'gold'; took = true;
        this.selectWeapon(3);
        this.audio.pickup('weapon');
        flash = 'orange';
        break;
      case 'key':
        this.hasKey = true;
        msg = 'RED KEYCARD ACQUIRED'; type = 'gold'; took = true;
        this.hud.setKey(true);
        this.audio.keycard();
        this.hud.flashPickup('red');
        this.refreshObjective();
        this.hud.toast('THE EXIT BULKHEAD CAN NOW BE OPENED', 'gold', 3.2);
        this.shake = Math.max(this.shake, 0.3);
        break;
      default:
        break;
    }
    if (!took) return;
    item.alive = false;
    this.scene.remove(item.group);
    this.pickupsTaken++;
    if (msg) this.hud.toast(msg, type, item.type === 'key' ? 3.6 : 1.8);
    if (item.type !== 'key') this.hud.flashPickup(flash);
    if (item.type !== 'key' && item.type !== 'shotgun' && item.type !== 'chaingun') this.audio.pickup(item.type === 'armor' || item.type === 'health' ? 'health' : 'ammo');
    this.hud.setPlayer(this.player.health, this.player.armor);
    this.hud.setWeapons(this.weaponHudDefs(), this.currentWeapon, [...this.unlocked]);
    if (this.secretsTotal < 1) this.secretsTotal = 2;
  }

  updateEnemies(dt) {
    if (this.state === 'paused') return;
    const player = this.player;
    const activePlayer = this.state === 'playing';
    for (const e of this.enemies) {
      if (e.removed) continue;
      if (e.dead) {
        e.deadTimer += dt;
        const fall = Math.min(1, e.deadTimer / 0.55);
        e.root.rotation.x = -easeOut(fall) * Math.PI * 0.47;
        e.root.rotation.z = easeOut(fall) * 0.22 * e.fallDir;
        if (e.deadTimer > 3.6) e.root.position.y = -Math.min(0.7, (e.deadTimer - 3.6) * 0.55);
        if (e.deadTimer > 6.5) {
          this.scene.remove(e.root);
          e.removed = true;
        }
        continue;
      }
      if (e.flash > 0) {
        e.flash -= dt;
        if (e.flash <= 0) restoreMaterials(e.mats);
      }
      if (!activePlayer) {
        animateEnemy(e, dt, this.time, false, false);
        continue;
      }
      e.cooldown = Math.max(0, e.cooldown - dt);
      const ex = e.root.position.x, ez = e.root.position.z;
      const dx = player.pos.x - ex, dz = player.pos.z - ez;
      const dist = Math.hypot(dx, dz);
      const los = dist < 24 && this.world.lineOfSight(ex, ez, player.pos.x, player.pos.z, 0.1);
      if (!e.alerted) {
        if ((dist < e.def.detect && los) || dist < 4.2) {
          e.alerted = true;
          if (dist < 16) this.audio.enemyPain(e.type, this.panFor(ex, ez));
        } else {
          animateEnemy(e, dt, this.time, false, false);
          e.root.rotation.y += Math.sin(this.time * 0.4 + e.seed) * dt * 0.12;
          continue;
        }
      }
      // face the marine
      const wantYaw = Math.atan2(-dx, -dz);
      e.root.rotation.y = lerpAngle(e.root.rotation.y, wantYaw, Math.min(1, dt * 7));

      if (e.windup > 0) {
        e.windup -= dt;
        if (e.windup <= 0) {
          this.executeEnemyAttack(e, dist, los);
        }
        animateEnemy(e, dt, this.time, false, true);
        continue;
      }

      let attackStarted = false;
      if (e.cooldown <= 0 && los && dist < e.def.attackRange) {
        if (e.type === 'pinky') {
          if (dist < 3.2) this.beginEnemyAttack(e, 'melee', 0.28);
          attackStarted = e.windup > 0;
        } else if (dist > 1.1) {
          this.beginEnemyAttack(e, e.type === 'zombie' ? 'shoot' : 'fireball', e.type === 'zombie' ? 0.34 : 0.52);
          attackStarted = true;
        }
      }
      if (attackStarted) {
        animateEnemy(e, dt, this.time, false, true);
        continue;
      }

      // movement
      let mvx = 0, mvz = 0;
      if (los && dist < e.def.attackRange + 4) {
        if (dist > e.def.preferred) { mvx = dx / Math.max(0.01, dist); mvz = dz / Math.max(0.01, dist); }
        else if (dist < e.def.preferred * 0.6 && e.type !== 'pinky') { mvx = -dx / Math.max(0.01, dist); mvz = -dz / Math.max(0.01, dist); }
        else if (e.type !== 'pinky') {
          const side = Math.sin(this.time * 0.8 + e.seed) > 0 ? 1 : -1;
          mvx = -dz / Math.max(0.01, dist) * side * 0.55;
          mvz = dx / Math.max(0.01, dist) * side * 0.55;
        }
        if (e.type === 'pinky' && dist > 1.4) { mvx = dx / Math.max(0.01, dist); mvz = dz / Math.max(0.01, dist); }
      } else {
        e.pathTimer -= dt;
        if (e.pathTimer <= 0 || !e.path.length) {
          const from = this.world.cellAt(ex, ez);
          const to = this.world.cellAt(player.pos.x, player.pos.z);
          e.path = this.world.findPath(from, to);
          e.pathTimer = 0.7 + Math.random() * 0.55;
        }
        while (e.path.length) {
          const wp = this.world.cellCenter(e.path[0].x, e.path[0].y);
          const wdx = wp.x - ex, wdz = wp.z - ez;
          if (Math.hypot(wdx, wdz) < 0.62) { e.path.shift(); continue; }
          mvx = wdx / Math.max(0.01, Math.hypot(wdx, wdz));
          mvz = wdz / Math.max(0.01, Math.hypot(wdx, wdz));
          break;
        }
        if (!e.path.length && los) {
          const dd = Math.max(0.01, dist);
          mvx = dx / dd; mvz = dz / dd;
        }
      }
      // separation
      let sepx = 0, sepz = 0;
      for (const other of this.enemies) {
        if (other === e || other.dead || other.removed) continue;
        const ox = ex - other.root.position.x, oz = ez - other.root.position.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.01 && od < 1.35) { sepx += ox / od * (1.35 - od); sepz += oz / od * (1.35 - od); }
      }
      mvx += sepx * 0.7; mvz += sepz * 0.7;
      const mlen = Math.hypot(mvx, mvz);
      let moving = false;
      if (mlen > 0.05) {
        mvx /= mlen; mvz /= mlen;
        const spd = e.def.speed * (e.type === 'pinky' ? (dist < 9 ? 1.08 : 0.9) : 1);
        const nx = ex + mvx * spd * dt;
        if (!this.world.isBlocked(nx, ez, e.def.radius)) e.root.position.x = nx;
        else { e.pathTimer = 0; e.path = []; }
        const nz = ez + mvz * spd * dt;
        if (!this.world.isBlocked(e.root.position.x, nz, e.def.radius)) e.root.position.z = nz;
        else { e.pathTimer = 0; e.path = []; }
        if (e.state !== 'attack') e.root.rotation.y = lerpAngle(e.root.rotation.y, Math.atan2(-mvx, -mvz), Math.min(1, dt * 7));
        moving = true;
      }
      e.state = moving ? 'chase' : 'idle';
      animateEnemy(e, dt, this.time, moving, false);
      // keep enemies out of the player's body
      const pdx = e.root.position.x - player.pos.x, pdz = e.root.position.z - player.pos.z;
      const pd = Math.hypot(pdx, pdz);
      if (pd < e.def.radius + 0.42 && pd > 0.001) {
        const push = (e.def.radius + 0.42 - pd) * 0.5;
        const nx = e.root.position.x + pdx / pd * push;
        const nz = e.root.position.z + pdz / pd * push;
        if (!this.world.isBlocked(nx, nz, e.def.radius * 0.8)) { e.root.position.x = nx; e.root.position.z = nz; }
      }
    }
  }

  beginEnemyAttack(e, pending, windup) {
    e.pending = pending;
    e.windup = windup;
    e.state = 'attack';
    this.audio.enemyAttack(e.type, this.panFor(e.root.position.x, e.root.position.z));
    if (e.type === 'imp') {
      const s = makeGlowSprite(0xff5a1e, 1.2, 0.8);
      s.position.set(0, 1.2, -0.4);
      e.root.add(s);
      setTimeout(() => { e.root.remove(s); }, 500);
    }
  }

  executeEnemyAttack(e, dist, los) {
    const type = e.pending;
    e.pending = null;
    e.windup = 0;
    e.cooldown = e.type === 'zombie' ? 1.35 + Math.random() * 0.8 : e.type === 'imp' ? 1.55 + Math.random() * 0.8 : 1.0 + Math.random() * 0.5;
    if (type === 'shoot') {
      this.enemyShoot(e);
    } else if (type === 'fireball') {
      this.enemyFireball(e);
    } else if (type === 'melee') {
      const d = Math.hypot(this.player.pos.x - e.root.position.x, this.player.pos.z - e.root.position.z);
      if (d < 3.4) {
        this.damagePlayer(17 + Math.random() * 6, 'PINKY MAULING');
        this.shake = Math.max(this.shake, 0.9);
        const dir = new THREE.Vector3(this.player.pos.x - e.root.position.x, 0.9, this.player.pos.z - e.root.position.z).normalize();
        this.effects.bloodBurst(new THREE.Vector3(this.player.pos.x, 1.0, this.player.pos.z), dir, 10, 3);
        this.audio.enemyPain('pinky');
      }
      e.root.position.x += Math.sin(e.root.rotation.y) * 0.2;
      e.root.position.z += Math.cos(e.root.rotation.y) * 0.2;
    }
  }

  enemyShoot(e) {
    const muzzle = new THREE.Vector3();
    e.root.userData.fireOrigin.getWorldPosition(muzzle);
    const target = new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.1, this.player.pos.z);
    const dir = target.clone().sub(muzzle).normalize();
    dir.x += (Math.random() - 0.5) * 0.07;
    dir.y += (Math.random() - 0.5) * 0.05;
    dir.z += (Math.random() - 0.5) * 0.07;
    dir.normalize();
    const dist = muzzle.distanceTo(target);
    const miss = Math.random() > clamp(0.9 - dist * 0.016, 0.42, 0.9);
    const los = this.world.lineOfSight(muzzle.x, muzzle.z, target.x, target.z, 0.1);
    const horiz = Math.hypot(dir.x, dir.z);
    let wallDist = this.world.rayWall(muzzle.x, muzzle.z, dir.x / Math.max(0.001, horiz), dir.z / Math.max(0.001, horiz), 40) / Math.max(0.001, horiz);
    const end = muzzle.clone().addScaledVector(dir, Math.min(dist + 1.5, wallDist));
    this.effects.tracers.add(muzzle, end, 0xff4a33, 0.1, 0.9);
    this.effects.flash(muzzle, 0xff9a55, 22, 0.07, 5);
    this.effects.sparks.spawn(muzzle, dir.clone().multiplyScalar(4), new THREE.Color(0xffb26a), 0.22, 0.1, 2, 2);
    this.audio.shoot('pistol');
    if (!miss && los && wallDist >= target.distanceTo(muzzle) - 0.3) {
      this.damagePlayer(5 + Math.random() * 4, 'FORMER MARINE GUNFIRE');
      this.effects.bloodBurst(new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.15, this.player.pos.z), dir, 4, 2);
    } else if (wallDist < dist) {
      this.effects.impact(end, dir.clone().negate());
    }
  }

  enemyFireball(e) {
    const origin = new THREE.Vector3();
    e.root.userData.fireOrigin.getWorldPosition(origin);
    const target = new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.1, this.player.pos.z);
    const vel = target.sub(origin).normalize().multiplyScalar(11.2);
    vel.x += (Math.random() - 0.5) * 0.7;
    vel.z += (Math.random() - 0.5) * 0.7;
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd36a }));
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4b12, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const glow = makeGlowSprite(0xff6a24, 1.8, 0.85);
    group.add(core, shell, glow);
    group.position.copy(origin);
    this.scene.add(group);
    this.projectiles.push({ group, vel, life: 5, damage: 22, radius: 0.3, type: 'fireball' });
    this.audio.fireball();
    this.effects.fireballTrail(origin, 0xff6a22);
  }

  damageEnemy(enemy, amount, dir, point) {
    if (enemy.dead || enemy.removed) return;
    enemy.hp -= amount;
    enemy.alerted = true;
    enemy.flash = 0.085;
    flashMaterials(enemy.mats, 0xff5a36, 2.4);
    this.effects.bloodBurst(point, dir, enemy.hp <= 0 ? 22 : 7, enemy.hp <= 0 ? 5 : 2.5);
    this.audio.bloodHit();
    this.hud.hitmarker();
    this.audio.hitmarker();
    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    } else if (Math.random() < 0.28) {
      enemy.windup = 0; enemy.pending = null;
      enemy.cooldown = Math.max(enemy.cooldown, 0.38);
      this.audio.enemyPain(enemy.type, this.panFor(enemy.root.position.x, enemy.root.position.z));
    }
  }

  killEnemy(enemy) {
    if (enemy.dead) return;
    enemy.dead = true;
    enemy.hitbox.visible = false;
    enemy.deadTimer = 0;
    this.kills++;
    this.hud.setKills(this.kills, this.totalEnemies);
    this.refreshObjective();
    this.audio.enemyPain(enemy.type);
    this.audio.impact();
    const pos = new THREE.Vector3(enemy.root.position.x, 0.8, enemy.root.position.z);
    this.effects.bloodBurst(new THREE.Vector3(enemy.root.position.x, 1.0, enemy.root.position.z), null, 22, 4.5);
    this.effects.decals.add(enemy.root.position, enemy.type === 'pinky' ? 2.3 : 1.55);
    if (Math.random() < 0.42) {
      const type = enemy.type === 'zombie' ? (Math.random() < 0.5 ? 'bullets' : 'shells') : (Math.random() < 0.55 ? 'shells' : 'bullets');
      this.spawnDrop(type, enemy.root.position);
    }
    if (this.kills >= this.totalEnemies) {
      this.hud.toast('SECTOR PACIFIED // FIND THE KEYCARD', 'good', 3);
    }
    if (enemy.type === 'pinky') this.shake = Math.max(this.shake, 0.5);
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const prev = p.group.position.clone();
      p.group.position.addScaledVector(p.vel, dt);
      p.group.rotation.y += dt * 6;
      if (Math.random() < 0.6) this.effects.fireballTrail(p.group.position, 0xff6a22);
      let hit = false;
      if (p.group.position.y < 0.18 || p.group.position.y > WALL_H - 0.1) hit = true;
      if (!hit && this.world.isSolid(p.group.position.x, p.group.position.z, 0.08)) hit = true;
      const dx = p.group.position.x - this.player.pos.x;
      const dz = p.group.position.z - this.player.pos.z;
      const dy = p.group.position.y - (this.player.pos.y + 1.05);
      if (!hit && this.state === 'playing' && dx * dx + dz * dz + dy * dy < 0.6) {
        hit = true;
        this.damagePlayer(p.damage, 'IMP FIREBALL');
        this.effects.bloodBurst(new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.0, this.player.pos.z), p.vel.clone().normalize(), 8, 2.5);
      }
      if (hit || p.life <= 0) {
        this.effects.explosion(p.group.position);
        this.effects.fireballTrail(p.group.position, 0xff8a32);
        this.audio.impact();
        this.scene.remove(p.group);
        p.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        this.projectiles.splice(i, 1);
      }
    }
  }

  updateChain(dt) {
    for (let i = this.chainQueue.length - 1; i >= 0; i--) {
      this.chainQueue[i].delay -= dt;
      if (this.chainQueue[i].delay <= 0) {
        const b = this.chainQueue[i].barrel;
        this.chainQueue.splice(i, 1);
        this.explodeBarrel(b);
      }
    }
  }

  explodeBarrel(barrel) {
    if (!barrel.alive) return;
    barrel.alive = false;
    barrel.group.visible = false;
    const pos = barrel.pos.clone();
    this.effects.explosion(pos);
    this.audio.explosion();
    this.shake = Math.max(this.shake, 1.5);
    for (const e of this.enemies) {
      if (e.dead || e.removed) continue;
      const d = Math.hypot(e.root.position.x - pos.x, e.root.position.z - pos.z);
      if (d < 6.4) {
        const dmg = 105 * (1 - d / 6.4);
        const point = new THREE.Vector3(e.root.position.x, e.root.position.y + 1.0, e.root.position.z);
        this.damageEnemy(e, dmg, pos.clone().sub(e.root.position).normalize(), point);
      }
    }
    const pd = Math.hypot(this.player.pos.x - pos.x, this.player.pos.z - pos.z);
    if (pd < 5.6 && pd > 0.01) {
      this.damagePlayer(58 * (1 - pd / 5.6), 'BARREL BLAST');
      const dir = new THREE.Vector3(this.player.pos.x - pos.x, 1, this.player.pos.z - pos.z).normalize();
      this.effects.bloodBurst(new THREE.Vector3(this.player.pos.x, 1, this.player.pos.z), dir, 8, 3);
    }
    for (const other of this.world.barrels) {
      if (!other.alive || other === barrel) continue;
      const d = Math.hypot(other.pos.x - pos.x, other.pos.z - pos.z);
      if (d < 4.2) this.chainQueue.push({ barrel: other, delay: 0.1 + Math.random() * 0.12 });
    }
  }

  alertEnemies(pos, radius) {
    for (const e of this.enemies) {
      if (e.dead || e.removed) continue;
      const d = Math.hypot(e.root.position.x - pos.x, e.root.position.z - pos.z);
      if (d < radius && (d < 8 || this.world.lineOfSight(e.root.position.x, e.root.position.z, pos.x, pos.z))) e.alerted = true;
    }
  }

  panFor(x, z) {
    const dx = x - this.player.pos.x, dz = z - this.player.pos.z;
    const forward = this.aimForward || new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    const right = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    const d = Math.max(0.01, Math.hypot(dx, dz));
    return clamp((dx * right.x + dz * right.z) / d, -1, 1) * 0.8;
  }

  updateDeath(dt) {
    const t = Math.min(1, this.deathT / 0.8);
    this.marine.rotation.z = -easeOut(t) * Math.PI * 0.47;
    this.marine.rotation.x = easeOut(t) * 0.18;
    this.marine.position.y = 0;
    this.marine.userData.shadow.position.y = 0.03;
  }

  updateCameraDead(dt) {
    const target = new THREE.Vector3(this.player.pos.x, 0.8, this.player.pos.z);
    const orbit = this.time * 0.25;
    const desired = new THREE.Vector3(
      this.player.pos.x + Math.cos(orbit) * 3.4,
      2.1,
      this.player.pos.z + Math.sin(orbit) * 3.4
    );
    this.camera.position.lerp(desired, 1 - Math.exp(-dt * 1.8));
    this.camera.lookAt(target);
  }

  updateAfterWin(dt) {
    this.elapsed += 0;
    // let corpses settle and torches keep burning; no AI pressure after the win
    for (const e of this.enemies) {
      if (!e.dead && !e.removed) animateEnemy(e, dt, this.time, false, false);
    }
    this.updateProjectiles(dt);
    this.hud.update(dt, this.player, Math.sin(this.time) * 0.4);
  }

  updateCameraWin(dt) {
    const target = new THREE.Vector3(this.player.pos.x, 1.1, this.player.pos.z);
    const orbit = this.time * 0.18;
    const desired = new THREE.Vector3(
      this.player.pos.x + Math.cos(orbit) * 4.2,
      2.6,
      this.player.pos.z + Math.sin(orbit) * 4.2
    );
    this.camera.position.lerp(desired, 1 - Math.exp(-dt * 1.5));
    this.camera.lookAt(target);
  }

  updateAttract(dt) {
    this.attractAngle += dt * 0.075;
    const t = this.attractAngle;
    const cx = (43 + Math.cos(t) * 3.9) * CELL;
    const cz = (29 + Math.sin(t * 0.93) * 6.2) * CELL;
    this.camera.position.set(cx, 4.9 + Math.sin(t * 1.7) * 0.3, cz);
    this.camera.lookAt(
      (43 + Math.sin(t * 0.7) * 2.1) * CELL,
      1.3,
      (28 + Math.cos(t * 1.06) * 2.4) * CELL
    );
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    for (const e of this.enemies) {
      if (!e.dead && !e.removed) animateEnemy(e, dt, this.time, false, false);
    }
    this.hud.setCrosshair(false, true);
    this.marine.visible = false;
  }

  updateLightning(dt) {
    const cell = this.world.cellAt(this.player.pos.x, this.player.pos.z);
    if (cell.x >= 37 && cell.y >= 19) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.nextLightning = 18 + Math.random() * 24;
        this.hud.flashLightning();
        this.audio.lightning();
        this.effects.flash(new THREE.Vector3((42 + Math.random() * 6) * CELL, 8, (22 + Math.random() * 12) * CELL), 0x9db8ff, 220, 0.25, 28);
      }
    }
  }

  updateFootsteps(dt) {
    const speed = Math.hypot(this.player.vel.x, this.player.vel.z);
    if (speed > 1.2 && this.player.grounded) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = this.keys.ShiftLeft || this.keys.ShiftRight || this.gamepad.sprint ? 0.31 : 0.42;
        this.audio.step(this.panFor(this.player.pos.x, this.player.pos.z));
        if (Math.random() < 0.45) this.effects.spawnDust(new THREE.Vector3(this.player.pos.x, 0.05, this.player.pos.z), 0x8b7b60);
      }
    } else {
      this.stepTimer = Math.min(this.stepTimer, 0.1);
    }
  }

  updateZone(dt) {
    this.zoneTimer -= dt;
    if (this.zoneTimer > 0) return;
    this.zoneTimer = 0.3;
    const cell = this.world.cellAt(this.player.pos.x, this.player.pos.z);
    const zone = this.world.zoneAtCell(cell.x, cell.y);
    if (zone.id !== this.lastZone) {
      this.lastZone = zone.id;
      this.zone = zone;
      this.hud.showLocation(zone);
      if (zone.id === 'court') this.hud.toast('OPEN AIR // THE BLOOD COURT', 'bad', 2.2);
      if (zone.id === 'control') this.hud.toast('SECTOR CONTROL // RED CLEARANCE', 'gold', 2.2);
    }
  }

  updateHud(dt) {
    this.hud.setPlayer(this.player.health, this.player.armor);
    this.hud.setWeapons(this.weaponHudDefs(), this.currentWeapon, [...this.unlocked]);
    this.hud.setKills(this.kills, this.totalEnemies);
    this.hud.setKey(this.hasKey);
    this.hud.update(dt, this.player, Math.sin(this.time * 0.37) * 0.5);
  }

  refreshObjective() {
    if (this.hasKey) {
      this.hud.setObjective(
        this.world.gateOpen ? 'REACH THE EXTRACTION PAD' : 'OPEN THE EXIT BULKHEAD',
        this.world.gateOpen ? 'BULKHEAD OPEN // FOLLOW THE GREEN LIGHT' : 'RETURN TO THE EXIT CORRIDOR AND PRESS E',
        false
      );
    } else {
      const remaining = Math.max(0, this.totalEnemies - this.kills);
      this.hud.setObjective(
        'FIND THE RED KEYCARD',
        remaining > 0 ? `${String(remaining).padStart(2, '0')} HOSTILES REMAIN // EXIT SEALED` : 'SECTOR PACIFIED // SEARCH SECTOR CONTROL',
        false
      );
    }
  }

}

