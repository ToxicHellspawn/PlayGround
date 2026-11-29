// Scryfall-backed card database with a persistent cache and graceful offline fallbacks.

import { isLandCard, slug, sleep } from './util.js';

const CACHE_KEY = 'arcana.cards.v1';
const MAX_CACHE = 900;
const API = 'https://api.scryfall.com';

function nameKey(name) {
  return String(name || '')
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function printKey(set, number) {
  if (!set || !number) return '';
  return `${String(set).toLowerCase()}:${String(number).toLowerCase()}`;
}

function imageFrom(card) {
  const face = card.card_faces?.[0];
  return card.image_uris || face?.image_uris || {};
}

export function normalizeScryfall(card) {
  const face = card.card_faces?.[0] || {};
  const images = imageFrom(card);
  const oracle = card.oracle_text ?? face.oracle_text ?? '';
  const type = card.type_line ?? face.type_line ?? '';
  const colors = card.colors ?? face.colors ?? [];
  const identity = card.color_identity ?? colors;
  const keywords = [...new Set([...(card.keywords || []), ...(face.keywords || [])])];
  return {
    key: card.id || `card_${slug(card.name)}`,
    name: card.name || face.name || 'Unknown Card',
    set: card.set || '',
    set_name: card.set_name || '',
    collector_number: card.collector_number || '',
    rarity: card.rarity || '',
    mana_cost: card.mana_cost ?? face.mana_cost ?? '',
    cmc: Number(card.cmc) || 0,
    type_line: type,
    oracle_text: oracle,
    colors,
    color_identity: identity,
    power: card.power ?? face.power ?? null,
    toughness: card.toughness ?? face.toughness ?? null,
    loyalty: card.loyalty ?? face.loyalty ?? null,
    image_small: images.small || '',
    image_normal: images.normal || '',
    image_large: images.large || '',
    art_crop: card.art_crop || images.art_crop || '',
    produced_mana: card.produced_mana || [],
    keywords,
    layout: card.layout || 'normal',
    oracle_id: card.oracle_id || '',
    scryfall_uri: card.scryfall_uri || '',
  };
}

function inferProduced(card) {
  if (card.produced_mana?.length) return card.produced_mana;
  const type = String(card.type_line || '');
  const text = String(card.oracle_text || '');
  if (/plains/i.test(type)) return ['W'];
  if (/island/i.test(type)) return ['U'];
  if (/swamp/i.test(type)) return ['B'];
  if (/mountain/i.test(type)) return ['R'];
  if (/forest/i.test(type)) return ['G'];
  const adds = [...text.matchAll(/add\s+((?:\{[WUBRGC]\}\s*)+)/gi)];
  if (adds.length) {
    const colors = [];
    for (const add of adds) for (const m of add[1].matchAll(/\{([WUBRGC])\}/gi)) colors.push(m[1].toUpperCase());
    return [...new Set(colors)];
  }
  if (/add one mana of any color/i.test(text)) return ['W', 'U', 'B', 'R', 'G'];
  return [];
}

export class CardDB {
  constructor() {
    this.cards = new Map();
    this.byName = new Map();
    this.byPrint = new Map();
    this.networkBlocked = false;
    this.loaded = false;
  }

  load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : Object.values(parsed.cards || parsed || {});
      for (const card of list) if (card?.name) this.put(card, false);
    } catch {
      // A corrupt cache should never stop the table from starting.
    }
  }

  save() {
    try {
      const list = [...this.cards.values()];
      const trimmed = list.length > MAX_CACHE ? list.slice(list.length - MAX_CACHE) : list;
      localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
    } catch {
      // Storage can be full; in-memory data still works for this session.
    }
  }

  put(card, persist = true) {
    if (!card?.name) return card;
    const normalized = card.image_small !== undefined ? card : normalizeScryfall(card);
    normalized.produces = inferProduced(normalized);
    this.cards.set(normalized.key, normalized);
    this.byName.set(nameKey(normalized.name), normalized.key);
    const frontName = String(normalized.name).split('//')[0].trim();
    if (frontName) this.byName.set(nameKey(frontName), normalized.key);
    if (normalized.set && normalized.collector_number) {
      this.byPrint.set(printKey(normalized.set, normalized.collector_number), normalized.key);
    }
    if (persist) this.save();
    return normalized;
  }

  get(key) {
    return this.cards.get(key) || null;
  }

  find(entry) {
    if (!entry) return null;
    if (entry.cardKey) {
      const found = this.cards.get(entry.cardKey);
      if (found) return found;
    }
    if (entry.key) {
      const found = this.cards.get(entry.key);
      if (found) return found;
    }
    const print = this.byPrint.get(printKey(entry.set, entry.number));
    if (print) return this.cards.get(print);
    const byName = this.byName.get(nameKey(entry.name));
    if (byName) return this.cards.get(byName);
    return null;
  }

  fallback(entry = {}) {
    const name = entry.name || 'Unknown Card';
    const key = `fallback:${slug(name)}:${entry.set || ''}:${entry.number || ''}`;
    if (this.cards.has(key)) return this.cards.get(key);
    const isLand = /\b(plains|island|swamp|mountain|forest|land)\b/i.test(name);
    const card = {
      key,
      name,
      set: entry.set || '',
      set_name: '',
      collector_number: entry.number || '',
      rarity: '',
      mana_cost: '',
      cmc: 0,
      type_line: isLand ? 'Land' : 'Unknown',
      oracle_text: 'Card data was not available. Use the manual table controls to play this card.',
      colors: [],
      color_identity: [],
      power: null,
      toughness: null,
      loyalty: null,
      image_small: '',
      image_normal: '',
      image_large: '',
      art_crop: '',
      produced_mana: [],
      keywords: [],
      layout: 'normal',
      fallback: true,
    };
    card.produces = inferProduced(card);
    this.put(card, false);
    return card;
  }

  async fetchForEntries(entries, onProgress = () => {}) {
    const unique = new Map();
    for (const entry of entries) {
      const key = entry.set && entry.number ? printKey(entry.set, entry.number) : `name:${nameKey(entry.name)}`;
      if (!unique.has(key)) unique.set(key, entry);
    }
    const list = [...unique.values()];
    const total = list.length;
    let done = 0;
    const found = new Map();
    const missing = [];

    for (const entry of list) {
      const existing = this.find(entry);
      if (existing) {
        found.set(entry.name, existing);
        done += 1;
      }
    }
    onProgress(done, total, 'Checking cache');

    const remaining = list.filter((entry) => !found.has(entry.name));
    for (let offset = 0; offset < remaining.length && !this.networkBlocked; offset += 75) {
      const batch = remaining.slice(offset, offset + 75);
      const identifiers = batch.map((entry) => (entry.set && entry.number
        ? { set: entry.set.toLowerCase(), collector_number: String(entry.number) }
        : { name: entry.name }));
      try {
        const response = await fetch(`${API}/cards/collection`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ identifiers }),
        });
        if (!response.ok) {
          if ([400, 403, 429].includes(response.status)) this.networkBlocked = true;
          throw new Error(`Scryfall HTTP ${response.status}`);
        }
        const data = await response.json();
        for (const raw of data.data || []) this.put(normalizeScryfall(raw));
        for (const entry of batch) {
          const card = this.find(entry);
          if (card) found.set(entry.name, card);
          else missing.push(entry);
        }
      } catch (error) {
        this.networkBlocked = true;
        missing.push(...batch);
      }
      done = Math.min(total, found.size + missing.length);
      onProgress(done, total, 'Fetching card data');
      await sleep(120);
    }

    // A few precise name lookups rescue cards whose set/number was stale.
    const rescue = missing.filter((entry) => entry.name && !found.has(entry.name)).slice(0, 30);
    for (let i = 0; i < rescue.length && !this.networkBlocked; i += 1) {
      const entry = rescue[i];
      try {
        const response = await fetch(`${API}/cards/named?exact=${encodeURIComponent(entry.name)}`, {
          headers: { Accept: 'application/json' },
        });
        if (response.ok) {
          const raw = await response.json();
          const card = this.put(normalizeScryfall(raw));
          found.set(entry.name, card);
        } else if ([400, 403, 429].includes(response.status)) {
          this.networkBlocked = true;
        }
      } catch {
        this.networkBlocked = true;
      }
      done = Math.min(total, found.size);
      onProgress(done, total, 'Looking up names');
      await sleep(110);
    }

    for (const entry of list) {
      if (!found.has(entry.name)) found.set(entry.name, this.fallback(entry));
    }
    this.save();
    onProgress(total, total, this.networkBlocked ? 'Using cached / manual data' : 'Ready');
    return { cards: found, missing, blocked: this.networkBlocked };
  }

  preloadImages(cards, size = 'small', limit = 80) {
    const urls = [];
    for (const card of cards) {
      const url = size === 'normal' ? card.image_normal : card.image_small;
      if (url && !urls.includes(url)) urls.push(url);
      if (urls.length >= limit) break;
    }
    for (const url of urls) {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
    }
  }
}

export const carddb = new CardDB();
