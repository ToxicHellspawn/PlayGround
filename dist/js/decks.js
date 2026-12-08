// ManaBox / plain-text / CSV deck importing plus the built-in demo decks.

import { DEMO_CARD_DATA } from './demo-cards.js';
import { isCreatureCard, isLandCard, manaValue, slug, uniqueBy } from './util.js';

export const DEMO_DECKS = [
  {
    id: 'crimson-rush',
    name: 'Crimson Rush',
    subtitle: 'Mono-red aggro',
    colors: ['R'],
    commander: [{ count: 1, name: 'Krenko, Mob Boss' }],
    entries: [
      { count: 15, name: 'Mountain' },
      { count: 4, name: 'Raging Goblin' },
      { count: 4, name: 'Goblin Piker' },
      { count: 4, name: 'Monastery Swiftspear' },
      { count: 4, name: 'Lightning Bolt' },
      { count: 4, name: 'Shock' },
      { count: 2, name: 'Volcanic Hammer' },
      { count: 2, name: 'Incinerate' },
      { count: 1, name: 'Lava Axe' },
    ],
  },
  {
    id: 'verdant-pact',
    name: 'Verdant Pact',
    subtitle: 'Mono-green stompy',
    colors: ['G'],
    commander: [{ count: 1, name: 'Goreclaw, Terror of Qal Sisma' }],
    entries: [
      { count: 15, name: 'Forest' },
      { count: 4, name: 'Llanowar Elves' },
      { count: 4, name: 'Grizzly Bears' },
      { count: 4, name: 'Centaur Courser' },
      { count: 3, name: 'Craw Wurm' },
      { count: 4, name: 'Giant Growth' },
      { count: 3, name: 'Prey Upon' },
      { count: 3, name: 'Rampant Growth' },
    ],
  },
  {
    id: 'tidebound-court',
    name: 'Tidebound Court',
    subtitle: 'Mono-blue tempo',
    colors: ['U'],
    commander: [{ count: 1, name: 'Talrand, Sky Summoner' }],
    entries: [
      { count: 15, name: 'Island' },
      { count: 4, name: 'Cloudkin Seer' },
      { count: 4, name: 'Wind Drake' },
      { count: 2, name: 'Air Elemental' },
      { count: 4, name: 'Counterspell' },
      { count: 4, name: 'Opt' },
      { count: 4, name: 'Unsummon' },
      { count: 2, name: 'Divination' },
      { count: 1, name: 'Essence Scatter' },
    ],
  },
  {
    id: 'radiant-choir',
    name: 'Radiant Choir',
    subtitle: 'Mono-white lifegain',
    colors: ['W'],
    commander: [{ count: 1, name: 'Lyra Dawnbringer' }],
    entries: [
      { count: 14, name: 'Plains' },
      { count: 4, name: 'Soul Warden' },
      { count: 4, name: 'Elite Vanguard' },
      { count: 3, name: 'Pegasus Charger' },
      { count: 2, name: 'Serra Angel' },
      { count: 4, name: "Chaplain's Blessing" },
      { count: 3, name: 'Divine Verdict' },
      { count: 3, name: "Ajani's Pridemate" },
      { count: 3, name: 'Angel of Mercy' },
    ],
  },
];

export const DEMO_DECK_MAP = new Map(DEMO_DECKS.map((deck) => [deck.id, deck]));

export function getDemoDeck(id) {
  const deck = DEMO_DECK_MAP.get(id) || DEMO_DECKS[0];
  return {
    id: deck.id,
    name: deck.name,
    subtitle: deck.subtitle,
    colors: deck.colors,
    entries: deck.entries.map((entry) => ({ ...entry, category: 'main' })),
    commander: (deck.commander || []).map((entry) => ({ ...entry, category: 'commander' })),
    sideboard: [],
    source: 'demo',
  };
}

export function registerDemoCards(carddb) {
  for (const card of Object.values(DEMO_CARD_DATA)) carddb.put(card);
}

export function cardForEntry(entry, carddb) {
  const found = carddb.find(entry);
  if (found) return found;
  return carddb.fallback(entry);
}

export function expandDeckEntries(entries) {
  const expanded = [];
  for (const entry of entries || []) {
    const count = Math.max(1, Number(entry.count) || 1);
    for (let i = 0; i < count; i += 1) expanded.push({ ...entry, count: 1 });
  }
  return expanded;
}

export function deckCardList(deck, carddb) {
  return expandDeckEntries(deck.entries).map((entry) => ({
    ...entry,
    card: cardForEntry(entry, carddb),
  }));
}

export function commanderCardList(deck, carddb) {
  return expandDeckEntries(deck.commander || []).map((entry) => ({
    ...entry,
    card: cardForEntry(entry, carddb),
  }));
}

export function canBeCommander(card) {
  if (!card) return false;
  const type = String(card.type_line || '');
  const oracle = String(card.oracle_text || '');
  return (/legendary/i.test(type) && /creature/i.test(type)) || /can be your commander/i.test(oracle);
}

export function mainDeckCount(deck) {
  return (Array.isArray(deck?.entries) ? deck.entries : [])
    .reduce((total, entry) => total + Math.max(1, Number(entry?.count) || 1), 0);
}

// Older or badly parsed lists sometimes put the whole deck in the command zone.
// Keep the first commander there and move the rest back into the library.
function repairDeckZones(deck) {
  const entries = Array.isArray(deck.entries) ? deck.entries : [];
  const commander = Array.isArray(deck.commander) ? deck.commander : [];
  if (!entries.length && commander.length > 1) {
    const [lead, ...rest] = commander;
    return { ...deck, entries: rest, commander: [lead] };
  }
  return { ...deck, entries, commander };
}

// Every deck plays as a commander deck. If the list did not name a commander,
// promote the best legendary creature (or the biggest creature as a house rule).
export function withAutoCommander(deck, carddb) {
  if (!deck) return deck;
  deck = repairDeckZones(deck);
  if (deck.commander.length) return deck;
  const entries = (deck.entries || []).filter((entry) => Number(entry.count) > 0);
  if (!entries.length) return deck;
  let best = null;
  for (const entry of entries) {
    const card = entry.card || carddb?.find(entry);
    if (!card) continue;
    const legendary = canBeCommander(card) ? 1 : 0;
    if (!legendary && !/\bcreature\b/i.test(String(card.type_line || ''))) continue;
    const mana = Number(card.cmc) || manaValue(card.mana_cost) || 0;
    if (!best || legendary > best.legendary || (legendary === best.legendary && mana > best.mana)) {
      best = { entry, legendary, mana };
    }
  }
  if (!best) return deck;
  const commander = { ...best.entry, count: 1, category: 'commander', autoCommander: true };
  const remaining = [];
  for (const entry of entries) {
    if (entry === best.entry) {
      const count = Math.max(1, Number(entry.count) || 1);
      if (count > 1) remaining.push({ ...entry, count: count - 1 });
    } else {
      remaining.push(entry);
    }
  }
  return { ...deck, entries: remaining, commander: [commander], autoCommander: true };
}

export function deckStats(deck, carddb) {
  const entries = [...(deck.entries || []), ...(deck.commander || [])];
  let total = 0;
  let lands = 0;
  let creatures = 0;
  let spells = 0;
  let mana = 0;
  let known = 0;
  const colors = new Set();
  for (const entry of entries) {
    const count = Number(entry.count) || 1;
    total += count;
    const card = carddb?.find(entry);
    if (card) {
      known += count;
      if (isLandCard(card)) lands += count;
      else if (isCreatureCard(card)) creatures += count;
      else spells += count;
      mana += (card.cmc || manaValue(card.mana_cost)) * count;
      for (const c of card.color_identity || []) colors.add(c);
    } else {
      const name = String(entry.name || '');
      if (/\b(plains|island|swamp|mountain|forest|land)\b/i.test(name)) lands += count;
      else spells += count;
      if (/plains/i.test(name)) colors.add('W');
      if (/island/i.test(name)) colors.add('U');
      if (/swamp/i.test(name)) colors.add('B');
      if (/mountain/i.test(name)) colors.add('R');
      if (/forest/i.test(name)) colors.add('G');
    }
  }
  return {
    total,
    lands,
    creatures,
    spells,
    known,
    colors: [...colors],
    avgMana: total ? Math.round((mana / Math.max(1, total - lands)) * 10) / 10 : 0,
    commander: (deck.commander || []).length > 0,
    commanderName: (deck.commander || [])[0]?.name || '',
    autoCommander: Boolean(deck.autoCommander),
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
}

function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseCsvDeck(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;
  const headers = rows[0].map(normalizeHeader);
  const find = (...names) => headers.findIndex((h) => names.includes(h));
  const nameIndex = find('name', 'card name', 'card');
  const quantityIndex = find('quantity', 'count', 'qty', 'amount');
  if (nameIndex < 0) return null;
  const setIndex = find('set code', 'set', 'edition code');
  const numberIndex = find('collector number', 'number', 'collector no', 'card number');
  const foilIndex = find('foil', 'finish', 'printing');
  const boardIndex = find('board', 'category', 'section', 'zone');
  const entries = [];
  const commander = [];
  const sideboard = [];
  for (const row of rows.slice(1)) {
    const name = String(row[nameIndex] || '').trim();
    if (!name) continue;
    const count = quantityIndex >= 0 ? Math.max(1, Number.parseInt(row[quantityIndex], 10) || 1) : 1;
    const set = setIndex >= 0 ? String(row[setIndex] || '').trim().toLowerCase() : '';
    const number = numberIndex >= 0 ? String(row[numberIndex] || '').trim() : '';
    const foilText = foilIndex >= 0 ? String(row[foilIndex] || '').toLowerCase() : '';
    const board = boardIndex >= 0 ? String(row[boardIndex] || '').toLowerCase() : '';
    const entry = { count, name, set, number, foil: /foil|etched|true|yes/.test(foilText), category: 'main' };
    if (/commander/.test(board)) {
      entry.category = 'commander';
      commander.push(entry);
    } else if (/side|maybe|companion/.test(board)) {
      entry.category = 'sideboard';
      sideboard.push(entry);
    } else {
      entries.push(entry);
    }
  }
  return { entries, commander, sideboard };
}

const SECTION_RE = /^(?:\/\/\s*)?(commander|commanders|deck|mainboard|main deck|sideboard|side board|maybeboard|maybe board|companion|tokens?|about|description|creatures?|instants?|sorcer(?:y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|lands?|spells?|permanents?|other)\s*(?:\(\d+\))?\s*:?\s*$/i;

export function parseManaBox(text, fallbackName = 'Imported Deck') {
  const raw = String(text || '').replace(/^\uFEFF/, '');
  if (!raw.trim()) return { ok: false, error: 'Paste a deck list or choose a file first.', entries: [], commander: [], sideboard: [] };

  const firstLine = raw.split(/\r?\n/).find((line) => line.trim()) || '';
  const csv = /name\s*,\s*(?:set|quantity|count)/i.test(firstLine) || /quantity\s*,\s*name/i.test(firstLine)
    ? parseCsvDeck(raw)
    : null;
  if (csv && csv.entries.length + csv.commander.length > 0) {
    return finalizeDeck(csv.entries, csv.commander, csv.sideboard, fallbackName);
  }

  const entries = [];
  const commander = [];
  const sideboard = [];
  const errors = [];
  let section = 'main';
  let deckName = '';
  const lines = raw.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const original = lines[i].trim();
    if (!original) continue;
    if (/^(deck name|name)\s*:/i.test(original) && !/^\d/.test(original)) {
      deckName = original.replace(/^(deck name|name)\s*:\s*/i, '').trim();
      continue;
    }
    if (/^(#|\/\/)/.test(original)) {
      const label = original.replace(/^(\/\/|#)\s*/, '').trim();
      if (/^commander/i.test(label)) section = 'commander';
      else if (/^side|^maybe|^companion/i.test(label)) section = 'sideboard';
      else if (/^(tokens?|about|description|notes?)/i.test(label)) { /* non-card notes */ }
      else section = 'main';
      continue;
    }
    const sectionMatch = original.match(SECTION_RE);
    if (sectionMatch) {
      const label = sectionMatch[1].toLowerCase();
      if (label.startsWith('commander')) section = 'commander';
      else if (label.startsWith('side') || label.startsWith('maybe') || label.startsWith('companion')) section = 'sideboard';
      else if (label === 'deck' || label.startsWith('main')) section = 'main';
      continue;
    }

    // ManaBox: 1 Sol Ring (LTC) 289   /   1x Sol Ring (LTC) 289 *F*
    const match = original.match(
      /^\s*(\d+)\s*[xX]?\s+(.+?)(?:\s+[\(\[]([A-Za-z0-9]{2,8})[\)\]]\s+([A-Za-z0-9\-★]+))?\s*(?:\*[Ff]\*|\[foil\]|\(foil\)|foil)?\s*$/,
    );
    if (!match) {
      // Also accept a bare card name (quantity 1).
      if (/^[A-Za-zÀ-ÿ0-9'’,.\-:!?+ ]{2,}$/.test(original) && !/[{}]/.test(original)) {
        const entry = { count: 1, name: original, set: '', number: '', foil: false, category: section };
        (section === 'commander' ? commander : section === 'sideboard' ? sideboard : entries).push(entry);
      } else {
        errors.push(`Line ${i + 1}: could not read “${original}”`);
      }
      continue;
    }
    const entry = {
      count: Math.max(1, Number.parseInt(match[1], 10) || 1),
      name: match[2].trim().replace(/\s+\*[Ff]\*$/, ''),
      set: (match[3] || '').toLowerCase(),
      number: match[4] || '',
      foil: /\*[Ff]\*|\[foil\]|\(foil\)|foil/i.test(original),
      category: section,
    };
    if (!entry.name) {
      errors.push(`Line ${i + 1}: missing card name`);
      continue;
    }
    if (section === 'commander') commander.push(entry);
    else if (section === 'sideboard') sideboard.push(entry);
    else entries.push(entry);
  }

  const result = finalizeDeck(entries, commander, sideboard, deckName || fallbackName);
  result.errors = [...errors, ...result.errors];
  return result;
}

function finalizeDeck(entries, commander, sideboard, name) {
  const all = [...entries, ...commander];
  const errors = [];
  if (!all.length) errors.push('No cards found. ManaBox lines look like “1 Sol Ring (LTC) 289”.');
  const total = all.reduce((n, entry) => n + entry.count, 0);
  if (total > 0 && total < 40) errors.push(`Only ${total} cards — you can still play, but 40+ is recommended.`);
  const colors = new Set();
  for (const entry of all) {
    const n = String(entry.name);
    if (/plains/i.test(n)) colors.add('W');
    if (/island/i.test(n)) colors.add('U');
    if (/swamp/i.test(n)) colors.add('B');
    if (/mountain/i.test(n)) colors.add('R');
    if (/forest/i.test(n)) colors.add('G');
  }
  return {
    ok: total > 0,
    error: total > 0 ? '' : errors[0],
    errors,
    name: name || 'Imported Deck',
    entries,
    commander,
    sideboard,
    total,
    colors: [...colors],
    source: 'import',
  };
}

export function normalizeImportedDeck(parsed, name) {
  return {
    id: `deck_${slug(name)}_${Date.now().toString(36)}`,
    name: name || parsed.name || 'Imported Deck',
    subtitle: `${parsed.total || 0} cards`,
    colors: parsed.colors || [],
    entries: parsed.entries || [],
    commander: parsed.commander || [],
    sideboard: parsed.sideboard || [],
    source: 'import',
    importedAt: Date.now(),
  };
}

export function deckColorLabel(colors) {
  if (!colors?.length) return 'Colorless';
  const names = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  return colors.map((c) => names[c] || c).join(' / ');
}

export function demoEntriesByDeck() {
  return Object.fromEntries(DEMO_DECKS.map((deck) => [deck.id, deck]));
}

export function uniqueDeckEntries(entries) {
  return uniqueBy(entries, (entry) => `${entry.name}|${entry.set}|${entry.number}`);
}
