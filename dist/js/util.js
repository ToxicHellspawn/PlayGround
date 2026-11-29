// Small shared helpers for Arcana Table.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let uidCounter = 0;
export function uid(prefix = 'id') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function shuffle(array) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function debounce(fn, wait = 180) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  wrapped.flush = (...args) => {
    clearTimeout(timer);
    fn(...args);
  };
  return wrapped;
}

export function raf(fn) {
  let queued = false;
  let lastArgs = [];
  return (...args) => {
    lastArgs = args;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn(...lastArgs);
    });
  };
}

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  twenty: 20, x: 'X',
};

export function numberFromWord(value, fallback = 1) {
  if (value == null) return fallback;
  const key = String(value).trim().toLowerCase();
  if (key in NUMBER_WORDS) return NUMBER_WORDS[key];
  const parsed = Number.parseInt(key, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function titleCase(value) {
  return String(value || '').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function slug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'card';
}

export function plural(n, singular, pluralWord = `${singular}s`) {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

export function sum(array, fn = (x) => x) {
  return array.reduce((total, item) => total + (Number(fn(item)) || 0), 0);
}

export function sortBy(array, fn) {
  return [...array].sort((a, b) => {
    const av = fn(a);
    const bv = fn(b);
    if (av < bv) return -1;
    if (av > bv) return 1;
    return 0;
  });
}

export function uniqueBy(array, fn) {
  const seen = new Set();
  return array.filter((item) => {
    const key = fn(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function groupBy(array, fn) {
  const map = new Map();
  for (const item of array) {
    const key = fn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

export function formatTime(timestamp = Date.now()) {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function download(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseManaCost(cost) {
  if (!cost) return [];
  const matches = String(cost).toUpperCase().match(/\{[^}]+\}/g);
  return matches ? matches.map((m) => m.slice(1, -1)) : [];
}

export function manaValue(cost) {
  return parseManaCost(cost).reduce((total, symbol) => {
    if (/^\d+$/.test(symbol)) return total + Number(symbol);
    if (symbol === 'X') return total;
    return total + 1;
  }, 0);
}

const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };
export const colorName = (color) => COLOR_NAMES[color] || color;

export function colorClass(color) {
  return `mana-${String(color).toLowerCase()}`;
}

export function renderMana(cost, extraClass = '') {
  const symbols = parseManaCost(cost);
  if (!symbols.length) return '';
  return `<span class="mana-cost ${extraClass}">${symbols.map((symbol) => {
    const hybrid = symbol.split('/');
    const cls = hybrid.map((part) => `ms-${part.toLowerCase()}`).join(' ');
    return `<span class="ms ${cls}" title="${esc(symbol)}">${hybrid.map((part) => esc(part === 'T' ? 'T' : part)).join('/')}</span>`;
  }).join('')}</span>`;
}

export function manaPip(color, size = '') {
  return `<span class="ms ms-${String(color).toLowerCase()} ${size}" title="${esc(colorName(color))}">${esc(color)}</span>`;
}

export function cardType(card) {
  return String(card?.type_line || card?.type || '');
}

export function isLandCard(card) {
  return /\bland\b/i.test(cardType(card));
}

export function isCreatureCard(card) {
  return /\bcreature\b/i.test(cardType(card));
}

export function isInstantCard(card) {
  return /\binstant\b/i.test(cardType(card));
}

export function isSorceryCard(card) {
  return /\bsorcery\b/i.test(cardType(card));
}

export function isPermanentCard(card) {
  return /\b(creature|artifact|enchantment|planeswalker|battle|land)\b/i.test(cardType(card)) && !isInstantCard(card) && !isSorceryCard(card);
}

export function cardColorIdentity(card) {
  const identity = card?.color_identity?.length ? card.color_identity : card?.colors || [];
  if (identity.length) return identity;
  const type = cardType(card);
  if (/plains/i.test(type)) return ['W'];
  if (/island/i.test(type)) return ['U'];
  if (/swamp/i.test(type)) return ['B'];
  if (/mountain/i.test(type)) return ['R'];
  if (/forest/i.test(type)) return ['G'];
  return ['C'];
}

export function colorGradient(colors) {
  const list = colors?.length ? colors : ['C'];
  const map = {
    W: '#e8dcc0', U: '#5b8fd6', B: '#3a3342', R: '#d95a4f', G: '#5fa97a', C: '#8b8b96',
  };
  if (list.length === 1) {
    const c = map[list[0]] || map.C;
    return `linear-gradient(150deg, ${c}55, #0d0e14 70%)`;
  }
  const stops = list.map((c, i) => `${map[c] || map.C}66 ${Math.round((i / Math.max(1, list.length - 1)) * 100)}%`);
  return `linear-gradient(140deg, ${stops.join(', ')}, #0d0e14 100%)`;
}

export function signed(n) {
  return n > 0 ? `+${n}` : `${n}`;
}

export function parsePower(value) {
  if (value == null) return 0;
  if (typeof value === 'number') return value;
  if (/^\d+$/.test(String(value))) return Number(value);
  return 0;
}

export function hashString(value) {
  let hash = 0;
  for (let i = 0; i < String(value).length; i += 1) {
    hash = (hash * 31 + String(value).charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function pickRandom(array) {
  return array[Math.floor(Math.random() * array.length)];
}

export function safeJsonParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function isEditableTarget(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
