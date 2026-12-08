const $ = sel => document.querySelector(sel);

export class HUD {
  constructor() {
    this.root = $('#hud');
    this.healthVal = $('#healthVal');
    this.armorVal = $('#armorVal');
    this.healthBar = $('#healthBar');
    this.armorBar = $('#armorBar');
    this.healthCell = $('.health-cell');
    this.ammoVal = $('#ammoVal');
    this.ammoType = $('#ammoType');
    this.weaponName = $('#weaponName');
    this.killCount = $('#killCount');
    this.killTotal = $('#killTotal');
    this.objectiveText = $('#objectiveText');
    this.objectiveSub = $('#objectiveSub');
    this.objectivePanel = $('.objective-panel');
    this.locationTag = $('#locationTag');
    this.locationName = $('#locationName');
    this.locationIndex = $('#locationIndex');
    this.toastStack = $('#toastStack');
    this.interactPrompt = $('#interactPrompt');
    this.interactText = $('#interactText');
    this.mouseHint = $('#mouseHint');
    this.crosshair = $('#crosshair');
    this.hitmarkerEl = $('#hitmarker');
    this.damageFlash = $('#damageFlash');
    this.pickupFlash = $('#pickupFlash');
    this.lightningFlash = $('#lightningFlash');
    this.keyIndicator = $('#keyIndicator');
    this.face = $('#faceCanvas');
    this.faceCtx = this.face.getContext('2d');
    this.faceCtx.imageSmoothingEnabled = false;
    this.portraitFlash = $('#portraitFlash');
    this.muteBtn = $('#muteBtn');
    this.weaponSlots = [...document.querySelectorAll('.weapon-slot')];
    this.weapons = [];
    this.onWeaponSelect = null;
    this.onMute = null;
    this.last = {};
    this.faceTimer = 0;
    this.blinkTimer = 0;
    this.look = 0;
    this.locationTimer = 0;
    this.hurtFace = 0;
    this.deadFace = false;
    this.firing = false;
    this.t = 0;

    this.weaponSlots.forEach(btn => {
      btn.addEventListener('click', () => {
        const n = Number(btn.dataset.weapon);
        if (this.onWeaponSelect) this.onWeaponSelect(n);
        btn.blur();
      });
    });
    this.muteBtn.addEventListener('click', () => {
      if (this.onMute) this.onMute();
    });
  }

  setVisible(v) {
    this.root.classList.toggle('hidden', !v);
  }

  setMouseHint(v) {
    this.mouseHint.classList.toggle('hidden', !v);
  }

  setCrosshair(hot, hide) {
    this.crosshair.classList.toggle('hot', !!hot);
    this.crosshair.classList.toggle('hide', !!hide);
  }

  setPlayer(health, armor, maxHealth = 100) {
    const h = Math.max(0, Math.ceil(health));
    const a = Math.max(0, Math.ceil(armor));
    if (this.last.health !== h) {
      this.healthVal.textContent = h;
      this.healthBar.style.width = `${Math.min(100, h / maxHealth * 100)}%`;
      this.healthCell.classList.toggle('low', h <= 30);
      this.last.health = h;
    }
    if (this.last.armor !== a) {
      this.armorVal.textContent = a;
      this.armorBar.style.width = `${Math.min(100, a)}%`;
      this.last.armor = a;
    }
  }

  setWeapons(weaponDefs, current, unlocked) {
    this.weapons = weaponDefs;
    this.weaponSlots.forEach((btn, i) => {
      const def = weaponDefs[i];
      if (!def) return;
      btn.classList.toggle('selected', i + 1 === current);
      btn.classList.toggle('locked', !unlocked.includes(i + 1));
      const name = btn.querySelector('.slot-name');
      if (name) name.textContent = def.name;
    });
    const def = weaponDefs[current - 1];
    if (!def) return;
    this.weaponName.textContent = def.name;
    const ammo = def.ammo;
    if (this.last.ammo !== ammo) {
      this.ammoVal.textContent = ammo === Infinity ? '∞' : ammo;
      this.last.ammo = ammo;
    }
    this.ammoType.textContent = def.ammoType || '';
  }

  setKills(kills, total) {
    if (this.last.kills !== kills) {
      this.killCount.textContent = String(kills).padStart(2, '0');
      this.last.kills = kills;
    }
    if (this.last.total !== total) {
      this.killTotal.textContent = String(total).padStart(2, '0');
      this.last.total = total;
    }
  }

  setObjective(title, sub = '', done = false) {
    if (this.last.objective !== title) {
      this.objectiveText.textContent = title;
      this.last.objective = title;
    }
    this.objectiveSub.textContent = sub;
    this.objectivePanel.classList.toggle('done', done);
  }

  setKey(hasKey) {
    this.keyIndicator.classList.toggle('unlocked', !!hasKey);
    this.keyIndicator.classList.toggle('locked', !hasKey);
  }

  showLocation(zone) {
    this.locationName.textContent = zone.name;
    this.locationIndex.textContent = 'E1M1';
    this.locationTag.classList.add('show');
    this.locationTimer = 3.6;
  }

  toast(text, type = '', duration = 2.6) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = text;
    this.toastStack.appendChild(el);
    while (this.toastStack.children.length > 3) this.toastStack.firstChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
    }, duration * 1000);
  }

  showInteract(text) {
    if (this.last.interact !== text) {
      this.interactText.textContent = text;
      this.last.interact = text;
    }
    this.interactPrompt.classList.remove('hidden');
  }

  hideInteract() {
    this.interactPrompt.classList.add('hidden');
    this.last.interact = null;
  }

  hitmarker() {
    this.hitmarkerEl.classList.remove('show');
    void this.hitmarkerEl.offsetWidth;
    this.hitmarkerEl.classList.add('show');
  }

  flashDamage(amount = 1) {
    this.damageFlash.style.opacity = String(Math.min(0.9, 0.22 + amount * 0.04));
    this.portraitFlash.style.opacity = '0.5';
    this.hurtFace = 0.22;
    setTimeout(() => { this.damageFlash.style.opacity = '0'; this.portraitFlash.style.opacity = '0'; }, 110);
  }

  flashPickup(color = 'green') {
    this.pickupFlash.style.background = color === 'red'
      ? 'radial-gradient(ellipse at center, rgba(255,60,30,0) 40%, rgba(255,60,30,0.24) 100%)'
      : 'radial-gradient(ellipse at center, rgba(60,255,120,0) 40%, rgba(60,255,120,0.24) 100%)';
    this.pickupFlash.style.opacity = '1';
    setTimeout(() => { this.pickupFlash.style.opacity = '0'; }, 130);
  }

  flashLightning() {
    this.lightningFlash.style.opacity = '1';
    setTimeout(() => { this.lightningFlash.style.opacity = '0'; }, 90);
    setTimeout(() => { this.lightningFlash.style.opacity = '0.55'; }, 150);
    setTimeout(() => { this.lightningFlash.style.opacity = '0'; }, 240);
  }

  setMuted(muted) {
    this.muteBtn.classList.toggle('muted', muted);
  }

  setFiring(v) {
    this.firing = v;
  }

  update(dt, player, look) {
    this.t += dt;
    this.look = look || 0;
    if (this.locationTimer > 0) {
      this.locationTimer -= dt;
      if (this.locationTimer <= 0) this.locationTag.classList.remove('show');
    }
    this.hurtFace = Math.max(0, this.hurtFace - dt);
    this.faceTimer += dt;
    if (this.faceTimer > 0.075) {
      this.faceTimer = 0;
      this.drawFace(player);
    }
  }

  setDead(dead) { this.deadFace = dead; }

  drawFace(player) {
    const x = this.faceCtx;
    const health = player ? player.health : 100;
    const armor = player ? player.armor : 0;
    const dead = this.deadFace || health <= 0;
    const hurt = this.hurtFace > 0;
    const low = health <= 30;
    const mid = health <= 60;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, 96, 104);
    x.save();
    x.scale(2, 2);
    // background
    const bg = x.createLinearGradient(0, 0, 0, 52);
    bg.addColorStop(0, '#1b2118');
    bg.addColorStop(0.55, '#10130e');
    bg.addColorStop(1, '#080a07');
    x.fillStyle = bg; x.fillRect(0, 0, 48, 52);
    x.strokeStyle = 'rgba(120,140,100,0.08)'; x.lineWidth = 1;
    for (let i = 0; i < 3; i++) x.strokeRect(7 + i * 4, 7 + i * 3, 34 - i * 8, 38 - i * 6);

    const skin = dead ? '#8b735f' : low ? '#b47c5e' : mid ? '#bd8866' : '#c7936d';
    const skinDark = dead ? '#65503f' : low ? '#84543d' : '#9a674e';
    const skinLite = dead ? '#9d8065' : '#d6a37d';
    const hair = '#3b2a1d';
    const hairLite = '#58402c';

    // shoulders / armor
    x.fillStyle = '#2e3628'; x.fillRect(3, 43, 42, 9);
    x.fillStyle = '#49523a'; x.fillRect(6, 43, 11, 6); x.fillRect(31, 43, 11, 6);
    x.fillStyle = '#171a13'; x.fillRect(18, 44, 12, 8);
    x.fillStyle = '#707a58'; x.fillRect(20, 45, 8, 1);
    // neck
    x.fillStyle = skinDark; x.fillRect(18, 37, 12, 8);
    x.fillStyle = skin; x.fillRect(19, 37, 10, 5);
    // ears
    x.fillStyle = skinDark; x.fillRect(10, 24, 4, 8); x.fillRect(34, 24, 4, 8);
    x.fillStyle = '#6f4635'; x.fillRect(11, 27, 2, 3); x.fillRect(35, 27, 2, 3);
    // face
    x.fillStyle = skin;
    x.fillRect(14, 12, 20, 26);
    x.fillRect(13, 16, 22, 18);
    x.fillRect(16, 38, 16, 5);
    x.fillRect(17, 42, 14, 2);
    x.fillStyle = skinLite; x.fillRect(16, 14, 6, 10); x.fillRect(16, 24, 3, 7);
    x.fillStyle = skinDark; x.fillRect(30, 14, 3, 20); x.fillRect(20, 35, 10, 3);

    // hair
    x.fillStyle = hair;
    x.fillRect(14, 8, 20, 6);
    x.fillRect(12, 11, 4, 11);
    x.fillRect(32, 11, 4, 11);
    x.fillRect(13, 8, 5, 3);
    x.fillStyle = hairLite; x.fillRect(18, 8, 8, 2); x.fillRect(17, 10, 5, 1);
    x.fillStyle = '#24180f'; x.fillRect(16, 13, 3, 2); x.fillRect(30, 13, 3, 2);
    // stubble
    x.fillStyle = 'rgba(58,38,26,0.55)';
    for (let i = 0; i < 12; i++) {
      const px = 17 + (i * 7) % 15;
      const py = 38 + (i * 3) % 5;
      x.fillRect(px, py, 1, 1);
    }

    // brows
    x.fillStyle = hair;
    if (dead) {
      x.fillRect(15, 18, 7, 2); x.fillRect(27, 18, 7, 2);
    } else if (low) {
      x.fillRect(15, 19, 7, 2); x.fillRect(18, 17, 4, 2);
      x.fillRect(27, 17, 7, 2); x.fillRect(27, 19, 4, 2);
    } else if (mid) {
      x.fillRect(15, 17, 7, 2); x.fillRect(18, 19, 4, 1);
      x.fillRect(27, 19, 7, 1); x.fillRect(27, 17, 4, 2);
    } else {
      x.fillRect(15, 18, 7, 2); x.fillRect(27, 18, 7, 2);
    }

    // eyes
    const blink = (Math.sin(this.t * 0.9) > 0.995) ? 1 : 0;
    const lookX = Math.round(Math.sin(this.t * 0.55) * 1.2 + (this.look || 0) * 2.2);
    for (const ex of [15, 27]) {
      if (dead) {
        x.strokeStyle = '#1b1512'; x.lineWidth = 1;
        x.beginPath(); x.moveTo(ex, 21); x.lineTo(ex + 6, 25); x.moveTo(ex + 6, 21); x.lineTo(ex, 25); x.stroke();
        x.fillStyle = 'rgba(110,14,9,0.65)'; x.fillRect(ex, 25, 7, 1);
      } else if (blink) {
        x.fillStyle = skinDark; x.fillRect(ex, 23, 7, 1);
      } else {
        x.fillStyle = '#e7ddc6'; x.fillRect(ex, 21, 7, 3);
        x.fillStyle = '#6e9a61'; x.fillRect(ex + 2 + lookX, 21, 3, 3);
        x.fillStyle = '#11140e'; x.fillRect(ex + 3 + lookX, 21, 1, 2);
        x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(ex + 1, 21, 1, 1);
      }
    }
    // nose
    x.fillStyle = skinDark; x.fillRect(23, 24, 2, 7); x.fillRect(22, 30, 5, 2);
    x.fillStyle = '#4e2c20'; x.fillRect(21, 31, 2, 1); x.fillRect(26, 31, 2, 1);
    // mouth
    if (dead) {
      x.fillStyle = '#2a0d0a'; x.fillRect(19, 34, 11, 3);
      x.fillStyle = '#130707'; x.fillRect(21, 35, 7, 1);
      x.fillStyle = 'rgba(120,12,8,0.5)'; x.fillRect(23, 38, 3, 4);
    } else if (low) {
      x.fillStyle = '#341814'; x.fillRect(19, 33, 11, 3);
      x.fillStyle = '#d9cbb1'; x.fillRect(20, 34, 9, 1);
      x.fillStyle = '#6b3a2b'; x.fillRect(19, 36, 11, 1);
    } else if (mid) {
      x.fillStyle = '#4a2a22'; x.fillRect(20, 34, 9, 2);
      x.fillStyle = skinDark; x.fillRect(20, 36, 9, 1);
    } else {
      x.fillStyle = '#4a2a22'; x.fillRect(20, 34, 9, 1);
      x.fillStyle = skinDark; x.fillRect(21, 35, 7, 1);
    }
    // scar
    x.fillStyle = '#8d5b48'; x.fillRect(15, 15, 1, 5); x.fillRect(16, 20, 2, 1);
    // blood and grime
    if (low || dead) {
      x.fillStyle = 'rgba(120,14,10,0.8)';
      x.fillRect(17, 13, 2, 5); x.fillRect(18, 18, 1, 2);
      x.fillRect(29, 24, 2, 6); x.fillRect(30, 30, 1, 3);
      x.fillRect(20, 37, 2, 3);
      x.fillStyle = 'rgba(70,8,6,0.55)'; x.fillRect(33, 20, 2, 4);
      x.fillStyle = 'rgba(92,30,16,0.5)'; x.fillRect(12, 32, 2, 8);
    } else if (mid) {
      x.fillStyle = 'rgba(110,20,12,0.45)'; x.fillRect(18, 13, 1, 4); x.fillRect(29, 33, 1, 4);
    }
    // sweat
    if (mid || low) {
      x.fillStyle = 'rgba(190,225,220,0.45)'; x.fillRect(13, 17, 1, 2); x.fillRect(33, 28, 1, 2);
    }
    // headset
    x.fillStyle = '#1b1d18'; x.fillRect(10, 23, 3, 7);
    x.fillStyle = '#4a4f3e'; x.fillRect(10, 24, 2, 4);
    x.fillStyle = '#20231c'; x.fillRect(12, 29, 4, 2); x.fillRect(16, 30, 3, 1);
    x.fillStyle = '#6b3a2d'; x.fillRect(17, 31, 2, 1);
    // armor collar
    x.fillStyle = '#5d6749'; x.fillRect(14, 46, 3, 6); x.fillRect(31, 46, 3, 6);
    x.fillStyle = '#87906d'; x.fillRect(15, 47, 1, 3); x.fillRect(32, 47, 1, 3);
    // damage overlay
    if (hurt) {
      x.fillStyle = 'rgba(255,60,20,0.26)'; x.fillRect(0, 0, 48, 52);
    }
    // little status line
    x.fillStyle = 'rgba(120,150,90,0.28)'; x.fillRect(4, 2, 40, 1);
    x.fillStyle = dead ? '#8d1b12' : low ? '#c55a2e' : '#6e8a52';
    x.fillRect(4, 2, dead ? 40 : armor > 0 ? 22 : 12, 1);
    x.restore();
  }
}
