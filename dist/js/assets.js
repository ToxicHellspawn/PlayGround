// Playmat and sleeve artwork: built-in themes plus uploads stored in IndexedDB.

const DB_NAME = 'arcana-table';
const DB_VERSION = 1;

const memory = {
  assets: new Map(),
  saves: new Map(),
  decks: new Map(),
};

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('decks')) db.createObjectStore('decks', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

async function idbGet(store, key) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return memory[store]?.get(key) || null;
  }
}

async function idbAll(store) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [...(memory[store]?.values() || [])];
  }
}

async function idbPut(store, value) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memory[store]?.set(value.id || value.key, value);
  }
  return value;
}

async function idbDelete(store, key) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memory[store]?.delete(key);
  }
}

export const DEFAULT_MATS = [
  {
    id: 'mat-obsidian',
    kind: 'mat',
    name: 'Obsidian Sanctum',
    accent: '#d9b56d',
    background: 'radial-gradient(circle at 50% 38%, rgba(212,175,106,.20), transparent 35%), radial-gradient(circle at 18% 82%, rgba(37,104,112,.30), transparent 42%), radial-gradient(circle at 84% 16%, rgba(108,58,126,.24), transparent 38%), linear-gradient(145deg,#0a0d12 0%,#111a20 45%,#080a0e 100%)',
  },
  {
    id: 'mat-ember',
    kind: 'mat',
    name: 'Ember Forge',
    accent: '#e29b5c',
    background: 'radial-gradient(circle at 50% 42%, rgba(214,86,48,.30), transparent 38%), radial-gradient(circle at 12% 18%, rgba(230,157,72,.18), transparent 30%), radial-gradient(circle at 82% 78%, rgba(94,30,24,.55), transparent 45%), linear-gradient(140deg,#160b09 0%,#2a100c 48%,#0c0807 100%)',
  },
  {
    id: 'mat-grove',
    kind: 'mat',
    name: 'Verdant Grove',
    accent: '#8fce9e',
    background: 'radial-gradient(circle at 46% 44%, rgba(88,166,107,.28), transparent 40%), radial-gradient(circle at 84% 16%, rgba(38,93,72,.42), transparent 42%), radial-gradient(circle at 12% 84%, rgba(120,96,36,.18), transparent 38%), linear-gradient(150deg,#08110d 0%,#10231a 52%,#070b09 100%)',
  },
  {
    id: 'mat-tide',
    kind: 'mat',
    name: 'Astral Tide',
    accent: '#84b9e8',
    background: 'radial-gradient(circle at 52% 40%, rgba(71,132,196,.32), transparent 40%), radial-gradient(circle at 16% 16%, rgba(74,188,214,.20), transparent 32%), radial-gradient(circle at 84% 80%, rgba(38,50,120,.48), transparent 44%), linear-gradient(145deg,#070c15 0%,#0d1a2c 50%,#060910 100%)',
  },
  {
    id: 'mat-ivory',
    kind: 'mat',
    name: 'Ivory Cathedral',
    accent: '#d8c28c',
    background: 'radial-gradient(circle at 50% 36%, rgba(241,224,177,.30), transparent 40%), radial-gradient(circle at 10% 88%, rgba(149,119,72,.22), transparent 36%), radial-gradient(circle at 88% 12%, rgba(184,156,102,.22), transparent 34%), linear-gradient(145deg,#17140f 0%,#2b2419 48%,#0d0b08 100%)',
  },
  {
    id: 'mat-blood',
    kind: 'mat',
    name: 'Blood Moon',
    accent: '#e07b7b',
    background: 'radial-gradient(circle at 50% 36%, rgba(178,42,66,.32), transparent 38%), radial-gradient(circle at 84% 80%, rgba(94,30,80,.42), transparent 40%), radial-gradient(circle at 14% 14%, rgba(212,108,74,.16), transparent 32%), linear-gradient(150deg,#10070c 0%,#26101c 50%,#08060a 100%)',
  },
];

export const DEFAULT_SLEEVES = [
  { id: 'sleeve-midnight', kind: 'sleeve', name: 'Midnight Gold', accent: '#d9b56d', background: 'linear-gradient(145deg,#191a20,#08090c 55%,#23201a)', pattern: 'repeating-linear-gradient(115deg, rgba(217,181,109,.12) 0 1px, transparent 1px 7px)' },
  { id: 'sleeve-crimson', kind: 'sleeve', name: 'Crimson Sigil', accent: '#e2776b', background: 'linear-gradient(145deg,#3a1416,#13090b 58%,#2a0d10)', pattern: 'radial-gradient(circle at 50% 30%, rgba(226,119,107,.22), transparent 46%)' },
  { id: 'sleeve-azure', kind: 'sleeve', name: 'Azure Rune', accent: '#7fb7e8', background: 'linear-gradient(145deg,#10243a,#08101c 58%,#0d1b2c)', pattern: 'radial-gradient(circle at 50% 30%, rgba(127,183,232,.22), transparent 46%)' },
  { id: 'sleeve-verdant', kind: 'sleeve', name: 'Verdant Leaf', accent: '#83c99a', background: 'linear-gradient(145deg,#11281a,#08110c 58%,#0d2115)', pattern: 'radial-gradient(circle at 50% 30%, rgba(131,201,154,.20), transparent 46%)' },
  { id: 'sleeve-ivory', kind: 'sleeve', name: 'Ivory Oracle', accent: '#d8c9a2', background: 'linear-gradient(145deg,#2e2a20,#15130f 58%,#262116)', pattern: 'radial-gradient(circle at 50% 30%, rgba(216,201,162,.18), transparent 46%)' },
  { id: 'sleeve-amethyst', kind: 'sleeve', name: 'Amethyst Void', accent: '#b795e8', background: 'linear-gradient(145deg,#271a3a,#100b18 58%,#1d1230)', pattern: 'radial-gradient(circle at 50% 30%, rgba(183,149,232,.22), transparent 46%)' },
  { id: 'sleeve-dragon', kind: 'sleeve', name: 'Dragon Scale', accent: '#b7c987', background: 'repeating-linear-gradient(135deg,#1b261a 0 8px,#131c13 8px 16px), linear-gradient(#1b261a,#0b100b)', pattern: 'radial-gradient(circle at 50% 28%, rgba(183,201,135,.16), transparent 50%)' },
  { id: 'sleeve-sun', kind: 'sleeve', name: 'Sunforged', accent: '#e5b96e', background: 'linear-gradient(145deg,#3a2811,#1a1108 58%,#2c1e0c)', pattern: 'radial-gradient(circle at 50% 30%, rgba(229,185,110,.24), transparent 46%)' },
];

export const MATS = [...DEFAULT_MATS];
export const SLEEVES = [...DEFAULT_SLEEVES];
export const ASSETS = new Map();

export async function loadAssets() {
  const list = await idbAll('assets');
  for (const asset of list) {
    ASSETS.set(asset.id, asset);
    const bucket = asset.kind === 'mat' ? MATS : SLEEVES;
    const existing = bucket.findIndex((item) => item.id === asset.id);
    const entry = { ...asset, background: `url("${asset.dataUrl}") center/cover`, uploaded: true };
    if (existing >= 0) bucket[existing] = entry;
    else bucket.push(entry);
  }
  return list;
}

export function matById(id) {
  return MATS.find((mat) => mat.id === id) || MATS[0];
}

export function sleeveById(id) {
  return SLEEVES.find((sleeve) => sleeve.id === id) || SLEEVES[0];
}

export function matBackground(id) {
  return matById(id).background;
}

export function sleeveBackground(id) {
  return sleeveById(id).background;
}

export function sleeveAccent(id) {
  return sleeveById(id).accent || '#d9b56d';
}

export function matName(id) {
  return matById(id).name;
}

export function sleeveName(id) {
  return sleeveById(id).name;
}

export async function compressImageFile(file, maxSize = 1500, quality = 0.84) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return dataUrl;
  }
}

export async function saveUploadedAsset(file, kind) {
  const dataUrl = await compressImageFile(file, kind === 'mat' ? 1700 : 1000, 0.84);
  const id = `asset_${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const asset = {
    id,
    kind,
    name: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || (kind === 'mat' ? 'Uploaded Playmat' : 'Uploaded Sleeves'),
    dataUrl,
    createdAt: Date.now(),
  };
  await idbPut('assets', asset);
  ASSETS.set(id, asset);
  const bucket = kind === 'mat' ? MATS : SLEEVES;
  bucket.push({ ...asset, background: `url("${asset.dataUrl}") center/cover`, uploaded: true });
  return asset;
}

export async function saveGameState(state, slot = 'current') {
  return idbPut('saves', { key: slot, state, savedAt: Date.now() });
}

export async function loadGameState(slot = 'current') {
  const row = await idbGet('saves', slot);
  return row?.state || null;
}

export async function clearGameState(slot = 'current') {
  return idbDelete('saves', slot);
}

export async function saveDeckToStore(deck) {
  return idbPut('decks', deck);
}

export async function listStoredDecks() {
  return idbAll('decks');
}

export async function deleteStoredDeck(id) {
  return idbDelete('decks', id);
}
