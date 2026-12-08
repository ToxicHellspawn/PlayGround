import * as THREE from '../vendor/three.module.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, x: c.getContext('2d') };
}

function speckle(x, w, h, rand, colors, count, maxSize = 2) {
  for (let i = 0; i < count; i++) {
    x.fillStyle = colors[Math.floor(rand() * colors.length)];
    const s = 0.5 + rand() * maxSize;
    x.fillRect(rand() * w, rand() * h, s, s);
  }
}

function grime(x, w, h, rand, count = 24, alpha = 0.22) {
  for (let i = 0; i < count; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const pw = 2 + rand() * 10;
    const ph = 8 + rand() * 50;
    const g = x.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, `rgba(20,12,7,${alpha})`);
    g.addColorStop(1, 'rgba(20,12,7,0)');
    x.fillStyle = g;
    x.fillRect(px, py, pw, ph);
  }
}

function rivet(x, px, py, r = 3) {
  x.fillStyle = '#191713'; x.beginPath(); x.arc(px + 1, py + 1, r, 0, 7); x.fill();
  x.fillStyle = '#7a7061'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
  x.fillStyle = '#3b362d'; x.beginPath(); x.arc(px + 0.5, py + 0.5, r * 0.55, 0, 7); x.fill();
}

function makeCanvasTexture(w, h, draw, { repeat = null, srgb = true, nearest = true, aniso = 4 } = {}) {
  const { c, x } = canvas2d(w, h);
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (nearest) {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
  } else {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function drawTechWall(x, w, h) {
  const rand = mulberry32(9182);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#61594a'); g.addColorStop(0.55, '#4b453a'); g.addColorStop(1, '#37332b');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  speckle(x, w, h, rand, ['#6c6453', '#322f28', '#544d40', '#79705d'], 2200, 1.6);

  // inset panels
  const panels = [[6, 6, 56, 52], [66, 6, 56, 52], [6, 64, 116, 48]];
  for (const [px, py, pw, ph] of panels) {
    x.fillStyle = '#423d33'; x.fillRect(px, py, pw, ph);
    x.fillStyle = '#554e40'; x.fillRect(px + 3, py + 3, pw - 6, ph - 6);
    x.strokeStyle = 'rgba(12,10,8,0.7)'; x.lineWidth = 2;
    x.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    grime(x, pw, ph, rand, 5, 0.25);
    rivet(x, px + 5, py + 5); rivet(x, px + pw - 5, py + 5);
    rivet(x, px + 5, py + ph - 5); rivet(x, px + pw - 5, py + ph - 5);
  }

  // vent grille
  x.fillStyle = '#1e1c18'; x.fillRect(22, 18, 26, 26);
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i % 2 ? '#5c5546' : '#2c2923';
    x.fillRect(24, 20 + i * 4, 22, 2);
  }
  // worn stencil
  x.save(); x.globalAlpha = 0.5; x.fillStyle = '#b1a17e';
  x.font = 'bold 9px monospace'; x.fillText('UEC-09', 74, 31);
  x.font = '6px monospace'; x.fillStyle = '#8a7a5f'; x.fillText('BAY 03', 76, 41);
  x.restore();

  // hazard skirt along the wall base
  x.save();
  x.beginPath(); x.rect(0, 114, w, 14); x.clip();
  x.fillStyle = '#1e1b15'; x.fillRect(0, 114, w, 14);
  for (let i = -1; i < 12; i++) {
    x.fillStyle = i % 2 ? '#b48b2d' : '#2a2419';
    x.beginPath();
    x.moveTo(i * 12, 128); x.lineTo(i * 12 + 8, 114); x.lineTo(i * 12 + 18, 114); x.lineTo(i * 12 + 10, 128);
    x.closePath(); x.fill();
  }
  x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, 114, w, 2);
  x.restore();

  // scuffs and rust drips
  x.strokeStyle = 'rgba(160,140,100,0.08)'; x.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    x.beginPath(); x.moveTo(rand() * w, rand() * h); x.lineTo(rand() * w, rand() * h); x.stroke();
  }
  grime(x, w, h, rand, 22, 0.3);

  // vignette
  const v = x.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, 92);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.42)');
  x.fillStyle = v; x.fillRect(0, 0, w, h);
}

function drawHellWall(x, w, h) {
  const rand = mulberry32(7713);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#53251c'); g.addColorStop(0.5, '#3b1813'); g.addColorStop(1, '#25100d');
  x.fillStyle = g; x.fillRect(0, 0, w, h);

  // organic rock plates
  for (let i = 0; i < 34; i++) {
    const cx = rand() * w, cy = rand() * h;
    const r = 8 + rand() * 27;
    x.beginPath();
    const n = 5 + Math.floor(rand() * 4);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const rr = r * (0.55 + rand() * 0.5);
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      if (j === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath();
    x.fillStyle = rand() < 0.5 ? 'rgba(96,38,27,0.5)' : 'rgba(30,13,10,0.45)';
    x.fill();
    x.strokeStyle = rand() < 0.35 ? 'rgba(150,72,46,0.2)' : 'rgba(12,5,4,0.55)';
    x.lineWidth = 1.5; x.stroke();
  }

  // cracks
  for (let i = 0; i < 8; i++) {
    let px = rand() * w, py = 0;
    x.strokeStyle = 'rgba(8,4,3,0.85)'; x.lineWidth = 1 + rand() * 2;
    x.beginPath(); x.moveTo(px, py);
    while (py < h) { px += (rand() - 0.5) * 18; py += 8 + rand() * 12; x.lineTo(px, py); }
    x.stroke();
  }

  // bone veins
  for (let i = 0; i < 5; i++) {
    let px = rand() * w, py = rand() * h;
    x.strokeStyle = 'rgba(190,171,132,0.28)'; x.lineWidth = 1.4;
    x.beginPath(); x.moveTo(px, py);
    for (let j = 0; j < 7; j++) {
      px += (rand() - 0.5) * 16; py += (rand() - 0.5) * 16; x.lineTo(px, py);
    }
    x.stroke();
  }

  // buried skull relief
  x.save(); x.translate(84, 70); x.globalAlpha = 0.48;
  x.fillStyle = '#b8a37b';
  x.beginPath(); x.ellipse(0, 0, 17, 19, 0, 0, 7); x.fill();
  x.fillStyle = '#2a1611';
  x.beginPath(); x.ellipse(-7, -3, 4.5, 5.5, 0.2, 0, 7); x.fill();
  x.beginPath(); x.ellipse(7, -3, 4.5, 5.5, -0.2, 0, 7); x.fill();
  x.fillRect(-4, 11, 8, 5);
  x.fillStyle = '#1a0c09';
  x.beginPath(); x.moveTo(-2, 4); x.lineTo(2, 4); x.lineTo(0, 9); x.fill();
  x.restore();

  // ember flecks
  for (let i = 0; i < 50; i++) {
    x.fillStyle = rand() < 0.5 ? 'rgba(232,94,32,0.55)' : 'rgba(120,40,18,0.5)';
    const s = rand() * 2 + 0.5;
    x.fillRect(rand() * w, rand() * h, s, s);
  }

  const v = x.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 88);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
  x.fillStyle = v; x.fillRect(0, 0, w, h);
}

function drawTechFloor(x, w, h) {
  const rand = mulberry32(4412);
  x.fillStyle = '#37352e'; x.fillRect(0, 0, w, h);
  speckle(x, w, h, rand, ['#46433a', '#2a2822', '#575247', '#24221d'], 1800, 1.5);
  const t = 64;
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    x.fillStyle = (tx + ty) % 2 ? '#403d34' : '#3a382f';
    x.fillRect(tx * t + 2, ty * t + 2, t - 4, t - 4);
    x.strokeStyle = 'rgba(8,7,6,0.85)'; x.lineWidth = 2;
    x.strokeRect(tx * t + 1, ty * t + 1, t - 2, t - 2);
    x.strokeStyle = 'rgba(120,112,90,0.12)'; x.lineWidth = 1;
    x.strokeRect(tx * t + 4, ty * t + 4, t - 8, t - 8);
    for (let i = 0; i < 4; i++) {
      x.fillStyle = 'rgba(10,9,7,0.8)';
      x.fillRect(tx * t + 8 + i * 14, ty * t + 33, 7, 2);
    }
    rivet(x, tx * t + 8, ty * t + 8, 2.5);
    rivet(x, tx * t + t - 8, ty * t + t - 8, 2.5);
    grime(x, w, h, rand, 6, 0.3);
  }
  // blood / oil
  for (let i = 0; i < 4; i++) {
    x.fillStyle = i < 2 ? 'rgba(20,10,6,0.4)' : 'rgba(83,20,14,0.32)';
    x.beginPath(); x.ellipse(rand() * w, rand() * h, 4 + rand() * 13, 3 + rand() * 8, rand() * 3, 0, 7); x.fill();
  }
  const v = x.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, 92);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.3)');
  x.fillStyle = v; x.fillRect(0, 0, w, h);
}

function drawHellFloor(x, w, h) {
  const rand = mulberry32(8008);
  x.fillStyle = '#3b241d'; x.fillRect(0, 0, w, h);
  speckle(x, w, h, rand, ['#4a2c22', '#2a1712', '#563329', '#1d0f0c'], 2500, 2);
  // flagstones
  const pts = [0, 43, 84, 128];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    x.fillStyle = rand() < 0.5 ? 'rgba(90,51,38,0.5)' : 'rgba(52,29,22,0.55)';
    const px = pts[i] + 2 + rand() * 4, py = pts[j] + 2 + rand() * 4;
    x.fillRect(px, py, pts[i + 1] - pts[i] - 7, pts[j + 1] - pts[j] - 7);
    x.strokeStyle = 'rgba(11,5,4,0.7)'; x.lineWidth = 2;
    x.strokeRect(px, py, pts[i + 1] - pts[i] - 7, pts[j + 1] - pts[j] - 7);
  }
  // blood pools
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i < 3 ? 'rgba(111,17,12,0.5)' : 'rgba(62,10,8,0.55)';
    x.beginPath(); x.ellipse(rand() * w, rand() * h, 5 + rand() * 19, 3 + rand() * 10, rand() * 3, 0, 7); x.fill();
  }
  // cracks
  for (let i = 0; i < 7; i++) {
    let px = rand() * w, py = rand() * h;
    x.strokeStyle = 'rgba(8,4,3,0.75)'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(px, py);
    for (let j = 0; j < 5; j++) { px += (rand() - 0.5) * 25; py += (rand() - 0.5) * 25; x.lineTo(px, py); }
    x.stroke();
  }
  const v = x.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, 94);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
  x.fillStyle = v; x.fillRect(0, 0, w, h);
}

function drawCeiling(x, w, h) {
  const rand = mulberry32(1234);
  x.fillStyle = '#1f1d19'; x.fillRect(0, 0, w, h);
  speckle(x, w, h, rand, ['#2a2823', '#171613', '#343029'], 1200, 1.5);
  for (let i = 1; i < 4; i++) {
    x.strokeStyle = 'rgba(5,4,3,0.8)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, h); x.stroke();
    x.beginPath(); x.moveTo(0, i * 32); x.lineTo(w, i * 32); x.stroke();
  }
  x.fillStyle = 'rgba(80,74,60,0.18)'; x.fillRect(18, 18, 28, 28);
  grime(x, w, h, rand, 10, 0.35);
}

function drawAcid(x, w, h) {
  const rand = mulberry32(6060);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5ec927'); g.addColorStop(0.5, '#2f8c1d'); g.addColorStop(1, '#64d42d');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 28; i++) {
    x.strokeStyle = rand() < 0.5 ? 'rgba(170,255,86,0.35)' : 'rgba(18,77,11,0.45)';
    x.lineWidth = 1 + rand() * 3;
    x.beginPath();
    let px = rand() * w, py = rand() * h;
    x.moveTo(px, py);
    for (let j = 0; j < 4; j++) { px += (rand() - 0.5) * 34; py += (rand() - 0.5) * 34; x.lineTo(px, py); }
    x.stroke();
  }
  for (let i = 0; i < 34; i++) {
    x.fillStyle = rand() < 0.4 ? 'rgba(210,255,150,0.7)' : 'rgba(20,70,8,0.5)';
    x.beginPath(); x.arc(rand() * w, rand() * h, 1 + rand() * 4, 0, 7); x.fill();
  }
}

function drawCrate(x, w, h) {
  const rand = mulberry32(3303);
  x.fillStyle = '#4a4c38'; x.fillRect(0, 0, w, h);
  speckle(x, w, h, rand, ['#5a5c44', '#393b2b', '#66684c'], 900, 1.5);
  x.strokeStyle = '#22231a'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8);
  x.strokeStyle = '#73755a'; x.lineWidth = 2; x.strokeRect(10, 10, w - 20, h - 20);
  x.strokeStyle = '#303224'; x.lineWidth = 7;
  x.beginPath(); x.moveTo(12, 12); x.lineTo(w - 12, h - 12); x.moveTo(w - 12, 12); x.lineTo(12, h - 12); x.stroke();
  x.fillStyle = 'rgba(190,170,110,0.5)'; x.font = 'bold 11px monospace'; x.fillText('UEC-7', 42, 62);
  x.fillStyle = 'rgba(20,20,14,0.6)'; x.fillRect(34, 72, 44, 12);
  x.fillStyle = 'rgba(180,150,80,0.6)'; x.font = '7px monospace'; x.fillText('MUNITIONS', 37, 81);
  for (let i = 0; i < 4; i++) rivet(x, 12 + (i % 2) * (w - 24), 12 + Math.floor(i / 2) * (h - 24), 3);
  grime(x, w, h, rand, 8, 0.3);
}

function drawBarrel(x, w, h) {
  const rand = mulberry32(9211);
  const g = x.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#2e3b22'); g.addColorStop(0.35, '#52633a'); g.addColorStop(0.7, '#3e4c2e'); g.addColorStop(1, '#232c1a');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = '#171b12'; x.fillRect(0, 0, w, 5); x.fillRect(0, h - 5, w, 5);
  x.fillStyle = '#708052'; x.fillRect(0, 9, w, 3); x.fillRect(0, h - 12, w, 3);
  x.strokeStyle = 'rgba(10,12,8,0.55)'; x.lineWidth = 2;
  x.beginPath(); x.arc(w / 2, h / 2, 15, 0, 7); x.stroke();
  x.fillStyle = '#c7a63a';
  x.beginPath();
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const r = i % 2 ? 4 : 12; x.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
  x.closePath(); x.fill();
  x.fillStyle = 'rgba(220,200,120,0.65)'; x.font = 'bold 5px monospace'; x.fillText('FLAMMABLE', 15, h - 17);
  for (let i = 0; i < 20; i++) { x.fillStyle = 'rgba(86,44,20,0.35)'; x.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 4 + rand() * 14); }
  grime(x, w, h, rand, 10, 0.35);
}

function drawDoor(x, w, h) {
  const rand = mulberry32(5511);
  x.fillStyle = '#2a2925'; x.fillRect(0, 0, w, h);
  // two leaves
  for (let s = 0; s < 2; s++) {
    const ox = s * 64;
    const g = x.createLinearGradient(ox, 0, ox + 64, 0);
    g.addColorStop(0, '#4b4a42'); g.addColorStop(0.5, '#625f52'); g.addColorStop(1, '#3a3933');
    x.fillStyle = g; x.fillRect(ox + 2, 4, 60, h - 8);
    x.strokeStyle = '#191815'; x.lineWidth = 3; x.strokeRect(ox + 4, 6, 56, h - 12);
    for (let i = 0; i < 5; i++) {
      x.fillStyle = i % 2 ? 'rgba(160,110,24,0.9)' : 'rgba(25,24,20,0.95)';
      x.beginPath();
      x.moveTo(ox + 10 + i * 11, h - 8); x.lineTo(ox + 18 + i * 11, 22);
      x.lineTo(ox + 25 + i * 11, 22); x.lineTo(ox + 17 + i * 11, h - 8); x.fill();
    }
    x.fillStyle = '#b33a26'; x.fillRect(ox + 8, h / 2 - 3, 48, 5);
    x.fillStyle = 'rgba(255,120,70,0.55)'; x.fillRect(ox + 8, h / 2 - 2, 48, 1);
    x.save(); x.translate(ox + 32, 40); x.rotate(-Math.PI / 2);
    x.fillStyle = 'rgba(200,182,140,0.55)'; x.font = 'bold 8px monospace'; x.textAlign = 'center'; x.fillText('BULKHEAD 09', 0, 0);
    x.restore();
    for (let i = 0; i < 6; i++) rivet(x, ox + 8 + (i % 2) * 48, 12 + Math.floor(i / 2) * 40, 2.5);
    grime(x, 64, h, rand, 8, 0.3);
  }
  x.fillStyle = '#141310'; x.fillRect(62, 0, 4, h);
  x.fillStyle = '#77705d'; x.fillRect(62, 0, 1, h);
}

function drawExitPad(x, w, h) {
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#111a13'); g.addColorStop(1, '#07110a');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#43e36b'; x.lineWidth = 3; x.strokeRect(5, 5, w - 10, h - 10);
  x.strokeStyle = 'rgba(80,255,130,0.35)'; x.lineWidth = 1; x.strokeRect(10, 10, w - 20, h - 20);
  x.fillStyle = 'rgba(48,226,100,0.65)';
  for (let i = 0; i < 5; i++) {
    const y = 26 + i * 15;
    x.beginPath(); x.moveTo(24, y); x.lineTo(52, y); x.lineTo(64, y + 8); x.lineTo(52, y + 16); x.lineTo(24, y + 16); x.closePath(); x.fill();
  }
  x.save(); x.translate(88, 64); x.rotate(-Math.PI / 2);
  x.fillStyle = 'rgba(140,255,170,0.9)'; x.font = 'bold 16px monospace'; x.textAlign = 'center'; x.fillText('EXIT', 0, 0);
  x.restore();
}

function drawGlow(x, w, h) {
  const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
}

function drawBlood(x, w, h) {
  const rand = mulberry32(1502);
  x.clearRect(0, 0, w, h);
  for (let i = 0; i < 22; i++) {
    const px = w / 2 + (rand() - 0.5) * 28, py = h / 2 + (rand() - 0.5) * 28;
    x.fillStyle = `rgba(${90 + rand() * 40 | 0},${8 + rand() * 12 | 0},${6 + rand() * 8 | 0},${0.6 + rand() * 0.35})`;
    x.beginPath(); x.ellipse(px, py, 1 + rand() * 9, 1 + rand() * 7, rand() * 3, 0, 7); x.fill();
  }
  x.fillStyle = 'rgba(110,10,7,0.8)';
  x.beginPath(); x.ellipse(w / 2, h / 2, 12, 9, 0.4, 0, 7); x.fill();
}

function drawSky(x, w, h) {
  const rand = mulberry32(7090);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#05040a');
  g.addColorStop(0.42, '#140a14');
  g.addColorStop(0.68, '#3c100e');
  g.addColorStop(0.84, '#702011');
  g.addColorStop(1, '#220907');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  // stars
  for (let i = 0; i < 160; i++) {
    x.fillStyle = `rgba(255,${180 + rand() * 60 | 0},${150 + rand() * 50 | 0},${0.15 + rand() * 0.55})`;
    x.fillRect(rand() * w, rand() * h * 0.55, rand() < 0.9 ? 1 : 2, 1);
  }
  // churning clouds
  for (let i = 0; i < 120; i++) {
    const px = rand() * w, py = 70 + rand() * (h * 0.65);
    const rx = 20 + rand() * 90, ry = 5 + rand() * 18;
    const a = 0.05 + rand() * 0.2;
    x.fillStyle = rand() < 0.6 ? `rgba(38,8,10,${a})` : `rgba(120,33,18,${a * 0.8})`;
    x.beginPath(); x.ellipse(px, py, rx, ry, 0, 0, 7); x.fill();
  }
  // distant ridge
  x.fillStyle = '#0c0606';
  x.beginPath(); x.moveTo(0, h * 0.82);
  for (let px = 0; px <= w; px += 16) x.lineTo(px, h * 0.82 - rand() * 38);
  x.lineTo(w, h); x.lineTo(0, h); x.fill();
  // burning horizon glow
  const hg = x.createLinearGradient(0, h * 0.72, 0, h);
  hg.addColorStop(0, 'rgba(220,80,20,0)'); hg.addColorStop(0.6, 'rgba(220,80,20,0.2)'); hg.addColorStop(1, 'rgba(120,20,6,0)');
  x.fillStyle = hg; x.fillRect(0, h * 0.7, w, h * 0.3);
}

export function makeTextTexture(text, {
  width = 256, height = 64, bg = 'rgba(12,10,8,0.9)', color = '#e2cf9a',
  font = 'bold 30px monospace', border = null, letterSpacing = 0,
} = {}) {
  return makeCanvasTexture(width, height, (x, w, h) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    if (border) { x.strokeStyle = border; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4); }
    x.fillStyle = color; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
    const t = letterSpacing ? text.split('').join(String.fromCharCode(8202).repeat(letterSpacing)) : text;
    x.fillText(t, w / 2, h / 2 + 2);
  }, { srgb: true, nearest: false });
}

export class TextureFactory {
  constructor() {
    this.tex = {};
  }

  get(name) {
    if (this.tex[name]) return this.tex[name];
    const t = this.build(name);
    this.tex[name] = t;
    return t;
  }

  build(name) {
    switch (name) {
      case 'wallTech': return makeCanvasTexture(128, 128, drawTechWall, { repeat: [1, 1] });
      case 'wallHell': return makeCanvasTexture(128, 128, drawHellWall, { repeat: [1, 1] });
      case 'floorTech': return makeCanvasTexture(128, 128, drawTechFloor);
      case 'floorHell': return makeCanvasTexture(128, 128, drawHellFloor);
      case 'ceil': return makeCanvasTexture(128, 128, drawCeiling);
      case 'acid': return makeCanvasTexture(128, 128, drawAcid, { repeat: [1, 1] });
      case 'crate': return makeCanvasTexture(128, 128, drawCrate);
      case 'barrel': return makeCanvasTexture(64, 64, drawBarrel);
      case 'door': return makeCanvasTexture(128, 256, drawDoor, { repeat: [1, 1] });
      case 'exitPad': return makeCanvasTexture(128, 128, drawExitPad, { repeat: [1, 1] });
      case 'glow': return makeCanvasTexture(64, 64, drawGlow, { nearest: false });
      case 'blood': return makeCanvasTexture(64, 64, drawBlood, { nearest: false });
      case 'sky': return makeCanvasTexture(1024, 512, drawSky, { nearest: false, aniso: 1 });
      default: throw new Error('Unknown texture ' + name);
    }
  }
}

export const textures = new TextureFactory();
