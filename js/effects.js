// A pragmatic oracle-text interpreter. It automates the common, unambiguous
// patterns and leaves genuinely modal / replacement-effect cards to the manual
// table controls, which are always available.

import { isInstantCard, isSorceryCard, numberFromWord, titleCase } from './util.js';

const KEYWORDS = [
  'flying', 'reach', 'trample', 'first strike', 'double strike', 'deathtouch',
  'lifelink', 'vigilance', 'haste', 'menace', 'defender', 'indestructible',
  'hexproof', 'shroud', 'flash', 'prowess', 'ward', 'protection', 'banding',
  'changeling', 'convoke', 'delve', 'cascade', 'exalted', 'fear', 'intimidate',
  'skulk', 'shadow', 'horsemanship', 'infect', 'wither', 'undying', 'persist',
  'trample', 'affinity', 'escape', 'flashback', 'kicker', 'cycling', 'crew',
  'annihilator', 'bushido', 'dredge', 'fading', 'vanishing', 'graft', 'modular',
  'provoke', 'rampage', 'riot', 'spectacle', 'surge', 'undaunted', 'unleash',
];

const COLOR_WORDS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: 'C' };
const KICKER_COST_RE = /\b(Multikicker|Kicker)\s*(?:—|–|-)?\s*((?:\{[^}]+\}\s*)+)/i;
const KICKER_CONDITION_RE = /\bif\s+(?:~|this spell|it)\s+was kicked(?:\s+(one|two|three|four|five|twice|thrice|\d+|x)(?:\s+times?)?)?\s*,?\s*/i;
const DAMAGE_INSTEAD_RE = /\bdeals?\s+(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x)\s+damage\b[^.;]*\binstead\b/i;

function cleanText(card) {
  let text = String(card.oracle_text || '');
  const names = [card.name, String(card.name || '').split('//')[0]].filter(Boolean);
  for (const name of names) {
    if (name.length < 3) continue;
    text = text.split(name).join('~');
  }
  return text.replace(/\r/g, '');
}

function detectKeywords(card, text) {
  const set = new Set((card.keywords || []).map((k) => k.toLowerCase()));
  for (const keyword of KEYWORDS) {
    const re = new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(text)) set.add(keyword);
  }
  return [...set];
}

function parseTargetPhrase(phrase) {
  const p = String(phrase || '').toLowerCase();
  if (/creature or player|player or creature/.test(p)) return 'any';
  if (/creature or planeswalker/.test(p)) return 'creatureOrPlaneswalker';
  if (/creature you control/.test(p)) return 'creatureYouControl';
  if (/creature an opponent controls|creature you don't control|creature you do not control/.test(p)) return 'creatureOpponent';
  if (/attacking creature/.test(p)) return 'attacking';
  if (/blocking creature/.test(p)) return 'blocking';
  if (/flying creature/.test(p)) return 'flyingCreature';
  if (/target player/.test(p)) return 'player';
  if (/target opponent/.test(p)) return 'opponent';
  if (/planeswalker/.test(p)) return 'planeswalker';
  if (/nonland permanent/.test(p)) return 'nonland';
  if (/artifact/.test(p)) return 'artifact';
  if (/enchantment/.test(p)) return 'enchantment';
  if (/land/.test(p)) return 'land';
  if (/permanent/.test(p)) return 'permanent';
  if (/creature/.test(p)) return 'creature';
  return 'any';
}

function scopeFromTarget(target) {
  switch (target) {
    case 'eachOpponent': return 'eachOpponent';
    case 'eachPlayer': return 'eachPlayer';
    case 'eachCreature': return 'eachCreature';
    case 'eachOpponentCreature': return 'eachOpponentCreature';
    case 'allCreatures': return 'allCreatures';
    default: return '';
  }
}

function whoFromContext(text, index) {
  const pre = text.slice(Math.max(0, index - 48), index).toLowerCase();
  if (/each opponent\s*$/.test(pre)) return 'eachOpponent';
  if (/each player\s*$/.test(pre)) return 'eachPlayer';
  if (/target player\s*$/.test(pre) || /that player\s*$/.test(pre)) return 'targetPlayer';
  if (/target opponent\s*$/.test(pre)) return 'targetOpponent';
  if (/defending player\s*$/.test(pre)) return 'defendingPlayer';
  return 'you';
}

function parseToken(text, match, fullText) {
  const n = numberFromWord(match[1], 1);
  const power = Number(match[2]);
  const toughness = Number(match[3]);
  let typePhrase = match[4] || '';
  const after = fullText.slice(match.index, match.index + match[0].length + 70);
  const colors = [];
  for (const [word, color] of Object.entries(COLOR_WORDS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(typePhrase)) colors.push(color);
  }
  const artifact = /artifact/i.test(typePhrase);
  const keywords = KEYWORDS.filter((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(after));
  const cleaned = typePhrase
    .replace(/\b(white|blue|black|red|green|colorless|artifact|creature)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const name = titleCase(cleaned || 'Token');
  return {
    k: 'token',
    n,
    power,
    toughness,
    colors: colors.length ? colors : ['C'],
    types: cleaned || 'Token',
    name,
    artifact,
    keywords,
    text: match[0],
  };
}

function parseEffectText(text, { sourceIsSpell = false } = {}) {
  const effects = [];
  const notes = [];
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { effects, notes };

  const add = (effect, match, index = match?.index ?? 0) => {
    effects.push({ ...effect, index, text: effect.text || match?.[0] || '' });
  };

  // Modal spells are intentionally handed to the manual controls.
  if (/\bchoose one\b|\bchoose two\b|\bchoose one or both\b/i.test(clean)) {
    notes.push('Modal spell — choose a mode manually.');
    return { effects: [{ k: 'manual', text: clean, index: 0 }], notes };
  }

  // Draw cards.
  for (const m of clean.matchAll(/\bdraw (a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x) cards?\b/gi)) {
    const who = whoFromContext(clean, m.index);
    add({ k: 'draw', n: numberFromWord(m[1], 1), who, text: m[0] }, m);
  }

  // Gain life.
  for (const m of clean.matchAll(/\b(you|target player|target opponent|each player|each opponent) gains? (a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x) life\b/gi)) {
    const who = /^you$/i.test(m[1]) ? 'you' : /target player/i.test(m[1]) ? 'targetPlayer' : /target opponent/i.test(m[1]) ? 'targetOpponent' : /each player/i.test(m[1]) ? 'eachPlayer' : 'eachOpponent';
    add({ k: 'gainLife', n: numberFromWord(m[2], 1), who, text: m[0] }, m);
  }

  // Lose life.
  for (const m of clean.matchAll(/\b(you|target player|target opponent|each player|each opponent) loses? (a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x) life\b/gi)) {
    const who = /^you$/i.test(m[1]) ? 'you' : /target player/i.test(m[1]) ? 'targetPlayer' : /target opponent/i.test(m[1]) ? 'targetOpponent' : /each player/i.test(m[1]) ? 'eachPlayer' : 'eachOpponent';
    add({ k: 'loseLife', n: numberFromWord(m[2], 1), who, text: m[0] }, m);
  }

  // Damage.
  for (const m of clean.matchAll(/\b(?:deals?|deal) (a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x) damage to ([^.;]+)/gi)) {
    let targetPhrase = m[2];
    targetPhrase = targetPhrase.split(/\s+and\s+(?=\d)/i)[0];
    const target = parseTargetPhrase(targetPhrase);
    const scope = scopeFromTarget(target);
    add({
      k: 'damage',
      n: numberFromWord(m[1], 1),
      target: scope ? '' : target,
      scope,
      text: m[0],
    }, m);
  }
  // "N damage to any target" (damage source omitted in some oracle text).
  for (const m of clean.matchAll(/\b(\d+|x) damage to (any target|target creature|target player|target opponent|each opponent|each creature)\b/gi)) {
    if (effects.some((e) => e.k === 'damage' && e.index === m.index)) continue;
    const pre = clean.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
    if (/deals?\s*$/.test(pre)) continue;
    const target = parseTargetPhrase(m[2]);
    const scope = scopeFromTarget(target);
    add({ k: 'damage', n: numberFromWord(m[1], 1), target: scope ? '' : target, scope, text: m[0] }, m);
  }

  // Destroy.
  for (const m of clean.matchAll(/\bdestroy target ([a-z0-9 ,'\-]+?)(?=[.;]|$)/gi)) {
    add({ k: 'destroy', target: parseTargetPhrase(m[1]), text: m[0] }, m);
  }

  // Exile.
  for (const m of clean.matchAll(/\bexile target ([a-z0-9 ,'\-]+?)(?=[.;]|$)/gi)) {
    add({ k: 'exile', target: parseTargetPhrase(m[1]), text: m[0] }, m);
  }

  // Counter.
  for (const m of clean.matchAll(/\bcounter target ([a-z0-9 ,'\-]+?)(?=[.;]|$)/gi)) {
    add({ k: 'counter', target: 'spell', filter: m[1].toLowerCase(), text: m[0] }, m);
  }

  // Bounce.
  for (const m of clean.matchAll(/\breturn target ([a-z0-9 ,'\-]+?) to (?:its|their) owner'?s hand/gi)) {
    add({ k: 'bounce', target: parseTargetPhrase(m[1]), text: m[0] }, m);
  }

  // Pump.
  for (const m of clean.matchAll(/\btarget creature(?: you control)? gets? ([+-]\d+)\/([+-]\d+)(?: until end of turn)?/gi)) {
    add({
      k: 'pump',
      power: Number(m[1]),
      toughness: Number(m[2]),
      target: /you control/i.test(m[0]) ? 'creatureYouControl' : 'creature',
      duration: 'turn',
      text: m[0],
    }, m);
  }
  for (const m of clean.matchAll(/\b~ gets? ([+-]\d+)\/([+-]\d+)(?: until end of turn)?/gi)) {
    add({ k: 'pump', power: Number(m[1]), toughness: Number(m[2]), target: 'self', duration: 'turn', text: m[0] }, m);
  }
  for (const m of clean.matchAll(/\bcreatures you control get ([+-]\d+)\/([+-]\d+)(?: until end of turn)?/gi)) {
    add({ k: 'pumpAll', power: Number(m[1]), toughness: Number(m[2]), scope: 'you', duration: 'turn', text: m[0] }, m);
  }

  // +1/+1 and -1/-1 counters.
  for (const m of clean.matchAll(/\bput (a|an|one|two|three|four|five|\d+) ([+-]\d\/[+-]\d) counters? on (target creature(?: you control)?|~|each creature you control)/gi)) {
    const target = /^~$/.test(m[3]) ? 'self' : /each creature/i.test(m[3]) ? 'allYourCreatures' : /you control/i.test(m[3]) ? 'creatureYouControl' : 'creature';
    add({ k: 'counter', counter: m[2], n: numberFromWord(m[1], 1), target, text: m[0] }, m);
  }

  // Tokens.
  for (const m of clean.matchAll(/\bcreate (a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x) (\d+)\/(\d+) ([^.]*?) creature tokens?/gi)) {
    add(parseToken(clean, m, clean), m);
  }
  if (/\bcreate (a|an|one|two|three|four|\d+) Treasure tokens?/i.test(clean)) {
    const m = clean.match(/\bcreate (a|an|one|two|three|four|\d+) Treasure tokens?/i);
    add({
      k: 'token',
      n: numberFromWord(m[1], 1),
      power: 0,
      toughness: 0,
      colors: ['C'],
      types: 'Artifact — Treasure',
      name: 'Treasure',
      artifact: true,
      special: 'treasure',
      keywords: [],
      text: m[0],
    }, m);
  }

  // Discard.
  for (const m of clean.matchAll(/\b(target player|target opponent|each opponent|each player|you) discards? (a card|their hand|two cards|three cards|\d+ cards)/gi)) {
    const who = /^you$/i.test(m[1]) ? 'you' : /target player/i.test(m[1]) ? 'targetPlayer' : /target opponent/i.test(m[1]) ? 'targetOpponent' : /each player/i.test(m[1]) ? 'eachPlayer' : 'eachOpponent';
    const count = /hand/i.test(m[2]) ? 'hand' : numberFromWord(m[2].split(' ')[0], 1);
    add({ k: 'discard', n: count, who, text: m[0] }, m);
  }

  // Bare "discard a card" (usually after a comma).
  for (const m of clean.matchAll(/\bdiscard (a card|your hand|two cards|three cards|\d+ cards)\b/gi)) {
    if (effects.some((e) => e.k === 'discard' && Math.abs((e.index || 0) - m.index) < 3)) continue;
    const count = /hand/i.test(m[1]) ? 'hand' : numberFromWord(m[1].split(' ')[0], 1);
    add({ k: 'discard', n: count, who: 'you', text: m[0] }, m);
  }

  // Mill.
  for (const m of clean.matchAll(/\b(target player|each opponent|each player|you) mills? (\d+|x) cards?/gi)) {
    const who = /^you$/i.test(m[1]) ? 'you' : /target player/i.test(m[1]) ? 'targetPlayer' : /each player/i.test(m[1]) ? 'eachPlayer' : 'eachOpponent';
    add({ k: 'mill', n: numberFromWord(m[2], 1), who, text: m[0] }, m);
  }

  // Scry / surveil.
  for (const m of clean.matchAll(/\bscry (\d+|x)\b/gi)) add({ k: 'scry', n: numberFromWord(m[1], 1), text: m[0] }, m);
  for (const m of clean.matchAll(/\bsurveil (\d+|x)\b/gi)) add({ k: 'surveil', n: numberFromWord(m[1], 1), text: m[0] }, m);

  // Tap / untap.
  for (const m of clean.matchAll(/\b(tap|untap) target ([a-z ]+?)(?=[.;]|$)/gi)) {
    add({ k: m[1].toLowerCase(), target: parseTargetPhrase(m[2]), text: m[0] }, m);
  }

  // Mana production.
  for (const m of clean.matchAll(/\badd ((?:\{[^}]+\})+)/gi)) {
    const colors = [...m[1].matchAll(/\{([^}]+)\}/g)].map((x) => x[1].toUpperCase());
    add({ k: 'addMana', colors, text: m[0] }, m);
  }
  if (/\badd one mana of any color\b/i.test(clean)) {
    const m = clean.match(/\badd one mana of any color\b/i);
    add({ k: 'addMana', colors: ['W', 'U', 'B', 'R', 'G'], any: true, text: m[0] }, m);
  }

  // Tutor.
  for (const m of clean.matchAll(/\bsearch your library for (?:up to (\d+|two|three|four) )?(a|an)? ?(basic land|land|creature|artifact|enchantment|instant|sorcery|permanent|card)(?: card)?/gi)) {
    const n = m[1] ? numberFromWord(m[1], 1) : 1;
    const type = /^card$/i.test(m[3]) ? 'any' : m[3].toLowerCase();
    const after = clean.slice(m.index, m.index + 180);
    const destination = /onto the battlefield/i.test(after) ? 'battlefield' : 'hand';
    add({ k: 'tutor', n, type, destination, text: m[0] }, m);
  }

  // Fight.
  for (const m of clean.matchAll(/\btarget creature you control fights target creature you don'?t control/gi)) {
    add({ k: 'fight', targets: ['creatureYouControl', 'creatureOpponent'], text: m[0] }, m);
  }

  // Keyword grants.
  for (const m of clean.matchAll(/\btarget creature(?: you control)? gains? ([a-z ,]+?) until end of turn/gi)) {
    const kws = KEYWORDS.filter((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(m[1]));
    if (kws.length) add({ k: 'keyword', keywords: kws, target: /you control/i.test(m[0]) ? 'creatureYouControl' : 'creature', duration: 'turn', text: m[0] }, m);
  }

  // Combat restrictions.
  for (const m of clean.matchAll(/\btarget creature can'?t (block|attack)(?: this turn)?/gi)) {
    add({ k: m[1].toLowerCase() === 'block' ? 'cantBlock' : 'cantAttack', target: 'creature', duration: 'turn', text: m[0] }, m);
  }

  // Graveyard recursion.
  for (const m of clean.matchAll(/\breturn target ([a-z ]+?) card from your graveyard to (your hand|the battlefield)/gi)) {
    add({ k: 'raise', fromGraveyard: parseTargetPhrase(m[1]), destination: /battlefield/i.test(m[2]) ? 'battlefield' : 'hand', text: m[0] }, m);
  }

  // Put on top of library.
  for (const m of clean.matchAll(/\bput target ([a-z ]+?) on top of (?:its|their) owner'?s library/gi)) {
    add({ k: 'topLibrary', target: parseTargetPhrase(m[1]), text: m[0] }, m);
  }

  // Prevent damage (simple shield).
  for (const m of clean.matchAll(/\bprevent the next (\d+) damage\b/gi)) {
    add({ k: 'prevent', n: Number(m[1]), text: m[0] }, m);
  }

  // Unmatched meaningful text becomes a manual note.
  const known = effects.length > 0;
  if (!known && clean.length > 3) {
    notes.push(clean);
    effects.push({ k: 'manual', text: clean, index: 0 });
  } else if (effects.length === 0 && !sourceIsSpell) {
    // Pure keyword/reminder lines are not manual.
  }

  effects.sort((a, b) => a.index - b.index);
  // Deduplicate overlapping matches of the same kind.
  const seen = new Set();
  const deduped = [];
  for (const effect of effects) {
    const key = `${effect.k}|${effect.index}|${effect.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(effect);
  }
  return { effects: deduped, notes };
}

function parseTrigger(paragraph, rules) {
  const match = paragraph.match(/^(when|whenever|at the beginning of)\b(.*?),\s*(.+)$/is);
  if (!match) return false;
  const clause = match[2].toLowerCase();
  const rawEffectText = match[3].trim();
  const kickedOnly = /^if\s+(?:~|it|this creature|this permanent)\s+was kicked/i.test(rawEffectText);
  const perKick = /\bfor each time (?:~|it|this creature|this permanent) was kicked\b/i.test(rawEffectText);
  const effectText = rawEffectText.replace(/^if [^,]+,\s*/i, '');
  const parsed = parseEffectText(effectText, { sourceIsSpell: false });
  const effects = perKick ? parsed.effects.map((effect) => ({ ...effect, perKick: true })) : parsed.effects;
  const notes = parsed.notes;
  if (notes.length) rules.manualNotes.push(...notes);
  const types = [];
  if (/\benters\b/.test(clause)) {
    if (/\b(?:a|another|each) creature enters\b/.test(clause)) types.push('creatureETB');
    else types.push('etb');
  }
  if (/\b(?:a|another) creature (?:you control )?dies\b/.test(clause)) types.push('creatureDies');
  if (/\bdies\b|put into a graveyard/.test(clause)) types.push('dies');
  if (/\battacks\b/.test(clause)) types.push('attack');
  if (/\bblocks\b/.test(clause)) types.push('block');
  if (/deals combat damage to a player/.test(clause)) types.push('combatDamage');
  if (/deals combat damage to a creature/.test(clause)) types.push('combatDamageCreature');
  if (/\bupkeep\b/.test(clause)) types.push(/each upkeep/.test(clause) ? 'eachUpkeep' : 'upkeep');
  if (/\bend step\b/.test(clause)) types.push('endStep');
  if (/\bbeginning of combat\b/.test(clause)) types.push('beginCombat');
  if (/you cast a (?:noncreature )?spell/.test(clause)) types.push(/noncreature/.test(clause) ? 'castNoncreature' : 'cast');
  if (/an opponent casts a spell/.test(clause)) types.push('opponentCast');
  if (/you gain life/.test(clause)) types.push('lifegain');
  if (/you draw a card/.test(clause)) types.push('draw');
  if (/an opponent draws a card/.test(clause)) types.push('opponentDraw');
  if (/\ba land enters\b/.test(clause)) types.push('landEnter');
  if (/becomes tapped/.test(clause)) types.push('tapped');
  if (/is dealt damage/.test(clause)) types.push('damaged');
  if (/leaves the battlefield/.test(clause)) types.push('leaves');
  if (/you sacrifice/.test(clause)) types.push('sacrifice');
  if (!types.length) {
    types.push('other');
    rules.manualNotes.push(`Trigger: ${clause}`);
  }
  for (const type of types) {
    if (!rules.triggers[type]) rules.triggers[type] = [];
    rules.triggers[type].push({
      effects,
      text: paragraph,
      clause,
      kickedOnly,
      perKick,
      controllerOnly: !/each|an opponent|a creature|a land/.test(clause),
    });
  }
  return true;
}

function parseStatics(paragraph, rules, card) {
  const text = paragraph.trim();
  const lower = text.toLowerCase();
  let matched = false;

  const anthem = lower.match(/other creatures you control get \+(\d+)\/\+(\d+)/);
  if (anthem) {
    rules.statics.anthem.push({ n: Number(anthem[1]), t: Number(anthem[2]), scope: 'other', text });
    matched = true;
  }
  const anthemAll = lower.match(/creatures you control get \+(\d+)\/\+(\d+)/);
  if (anthemAll && !/other creatures/.test(lower)) {
    rules.statics.anthem.push({ n: Number(anthemAll[1]), t: Number(anthemAll[2]), scope: 'all', text });
    matched = true;
  }
  const debuff = lower.match(/creatures your opponents control get -(\d+)\/-(\d+)/);
  if (debuff) {
    rules.statics.opponentDebuff.push({ n: Number(debuff[1]), t: Number(debuff[2]), text });
    matched = true;
  }
  const equip = lower.match(/equipped creature gets \+(\d+)\/\+(\d+)/);
  if (equip) {
    rules.statics.equipBonus = { n: Number(equip[1]), t: Number(equip[2]), text };
    rules.isEquipment = true;
    matched = true;
  }
  const aura = lower.match(/enchanted creature gets \+(\d+)\/\+(\d+)/);
  if (aura) {
    rules.statics.auraBonus = { n: Number(aura[1]), t: Number(aura[2]), text };
    rules.isAura = true;
    matched = true;
  }
  const keywordGrant = lower.match(/creatures you control have ([a-z ,]+?)(?:\.|$)/);
  if (keywordGrant) {
    const kws = KEYWORDS.filter((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(keywordGrant[1]));
    if (kws.length) {
      rules.statics.keywordGrants.push({ keywords: kws, scope: 'you', text });
      matched = true;
    }
  }
  if (/you may play an additional land/.test(lower)) {
    rules.statics.extraLand += 1;
    matched = true;
  }
  const reduction = lower.match(/spells you cast cost \{(\d+)\} less/);
  if (reduction) {
    rules.statics.costReduction += Number(reduction[1]);
    matched = true;
  }
  if (/you have no maximum hand size/.test(lower)) {
    rules.statics.noMaxHand = true;
    matched = true;
  }
  if (/~ can'?t block/.test(lower)) {
    rules.statics.cantBlock = true;
    matched = true;
  }
  if (/~ can'?t attack/.test(lower)) {
    rules.statics.cantAttack = true;
    matched = true;
  }
  if (/~ doesn'?t untap during your untap step/.test(lower)) {
    rules.statics.doesntUntap = true;
    matched = true;
  }
  if (/~ can block any number of creatures/.test(lower)) {
    rules.statics.canBlockAny = true;
    matched = true;
  }
  if (/~ can'?t be blocked/.test(lower)) {
    rules.statics.unblockable = true;
    matched = true;
  }
  if (/~ can'?t be countered/.test(lower)) {
    rules.statics.uncounterable = true;
    matched = true;
  }
  if (/enchant creature/.test(lower)) {
    rules.isAura = true;
    matched = true;
  }
  if (/equip \{/.test(lower)) {
    rules.isEquipment = true;
    matched = true;
  }
  if (rules.statics.anthem.length || rules.statics.opponentDebuff.length) matched = true;
  if (matched) return true;
  return false;
}

function parseActivated(paragraph, rules) {
  const text = paragraph.trim();
  let m = text.match(/^\{([^}]+)\}(?:,\s*\{T\})?:\s*(.+)$/i);
  if (m) {
    const cost = m[1].toUpperCase();
    const tap = /\{T\}/i.test(text);
    const { effects, notes } = parseEffectText(m[2], { sourceIsSpell: false });
    if (notes.length) rules.manualNotes.push(...notes);
    rules.activated.push({
      cost: { tap, mana: cost === 'T' ? '' : cost },
      effects,
      text,
    });
    return true;
  }
  m = text.match(/^\{T\}(?:,\s*\{([^}]+)\})?:\s*(.+)$/i);
  if (m) {
    const { effects, notes } = parseEffectText(m[2], { sourceIsSpell: false });
    if (notes.length) rules.manualNotes.push(...notes);
    rules.activated.push({ cost: { tap: true, mana: m[1]?.toUpperCase() || '' }, effects, text });
    return true;
  }
  m = text.match(/^([^:]{2,60}):\s*(.+)$/);
  if (m && /\{T\}|sacrifice|discard|pay \d+ life/i.test(m[1])) {
    const { effects, notes } = parseEffectText(m[2], { sourceIsSpell: false });
    if (notes.length) rules.manualNotes.push(...notes);
    rules.activated.push({
      cost: {
        tap: /\{T\}/i.test(m[1]),
        sacrifice: /sacrifice ~/i.test(m[1]),
        discard: /discard a card/i.test(m[1]),
        life: (m[1].match(/pay (\d+) life/i) || [])[1] ? Number(m[1].match(/pay (\d+) life/i)[1]) : 0,
      },
      effects,
      text,
    });
    return true;
  }
  const equip = text.match(/^Equip \{([^}]+)\}/i);
  if (equip) {
    rules.isEquipment = true;
    rules.equipCost = equip[1].toUpperCase();
    return true;
  }
  return false;
}

function parseKicker(text) {
  const match = String(text || '').match(KICKER_COST_RE);
  if (!match) return null;
  return {
    type: /^multi/i.test(match[1]) ? 'multi' : 'single',
    cost: match[2].replace(/\s+/g, ''),
    text: match[0].trim(),
  };
}

function counterTypeLabel(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (value.includes('+1/+1')) return '+1/+1';
  if (value.includes('-1/-1')) return '-1/-1';
  if (value.includes('loyalty')) return 'loyalty';
  if (value.includes('charge')) return 'charge';
  return value.replace(/\s+/g, ' ');
}

function parseKickerCounters(text) {
  const source = '(?:~|this creature|this permanent|this artifact|it)';
  const kicked = '(?:~|it|this creature|this permanent|this artifact|this spell)';
  const amount = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
  const perKick = text.match(new RegExp(`${source} enters(?: the battlefield)? with ${amount} ([^.,]+?) counters? on it for each time ${kicked} was kicked`, 'i'));
  if (perKick) return { amount: numberFromWord(perKick[1], 1), type: counterTypeLabel(perKick[2]), perKick: true };
  const single = text.match(new RegExp(`${source} enters(?: the battlefield)? with ${amount} ([^.,]+?) counters? on it if ${kicked} was kicked`, 'i'))
    || text.match(new RegExp(`if ${kicked} was kicked,? ${source} enters(?: the battlefield)? with ${amount} ([^.,]+?) counters? on it`, 'i'));
  if (single) return { amount: numberFromWord(single[1], 1), type: counterTypeLabel(single[2]), perKick: false };
  return null;
}

function splitKickedText(paragraph) {
  const match = String(paragraph || '').match(KICKER_CONDITION_RE);
  if (!match) return null;
  const countWord = match[1];
  const count = /^twice$/i.test(countWord || '') ? 2
    : /^thrice$/i.test(countWord || '') ? 3
      : countWord ? numberFromWord(countWord, 1) : 1;
  return {
    base: paragraph.slice(0, match.index).trim(),
    kicked: paragraph.slice(match.index + match[0].length).trim(),
    minKicks: typeof count === 'number' ? Math.max(1, count) : 1,
  };
}

function markKickedEffects(effects, { minKicks = 1, instead = false, perKick = false } = {}) {
  return (effects || []).map((effect) => ({
    ...effect,
    kickedOnly: true,
    minKicks,
    instead,
    perKick,
  }));
}

export function analyzeCard(card) {
  if (card.__rules) return card.__rules;
  const text = cleanText(card);
  const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const rules = {
    name: card.name,
    text,
    keywords: detectKeywords(card, text),
    triggers: {},
    statics: {
      anthem: [],
      opponentDebuff: [],
      keywordGrants: [],
      extraLand: 0,
      costReduction: 0,
      equipBonus: null,
      auraBonus: null,
      noMaxHand: false,
      cantBlock: false,
      cantAttack: false,
      doesntUntap: false,
      canBlockAny: false,
      unblockable: false,
      uncounterable: false,
    },
    activated: [],
    spell: [],
    kickedSpell: [],
    kicker: parseKicker(text),
    kickerCounters: parseKickerCounters(text),
    entersTapped: /~ enters the battlefield tapped/i.test(text),
    entersCounters: 0,
    isAura: false,
    isEquipment: false,
    equipCost: '',
    manualNotes: [],
    manual: false,
  };

  const counters = !rules.kickerCounters && text.match(/~ enters the battlefield with (.+?) \+1\/\+1 counters?/i);
  if (counters) rules.entersCounters = numberFromWord(counters[1].split(' ')[0], 1);

  const isSpell = isInstantCard(card) || isSorceryCard(card);
  for (const paragraph of paragraphs) {
    if (/^\s*(?:multi)?kicker\b/i.test(paragraph)) continue;
    if (rules.kickerCounters && /counters? on it/i.test(paragraph) && /kicked/i.test(paragraph)) continue;
    if (/^(when|whenever|at the beginning of)\b/i.test(paragraph)) {
      parseTrigger(paragraph, rules);
      continue;
    }
    if (parseActivated(paragraph, rules)) continue;
    if (!isSpell && parseStatics(paragraph, rules, card)) continue;
    if (isSpell) {
      const perKick = /\bfor each time (?:~|it|this spell) was kicked\b/i.test(paragraph);
      const split = perKick ? null : splitKickedText(paragraph);
      if (perKick) {
        const { effects, notes } = parseEffectText(paragraph, { sourceIsSpell: true });
        rules.kickedSpell.push(...markKickedEffects(effects, { minKicks: 1, perKick: true }));
        if (notes.length) rules.manualNotes.push(...notes);
      } else if (split) {
        if (split.base) {
          const { effects, notes } = parseEffectText(split.base, { sourceIsSpell: true });
          rules.spell.push(...effects);
          if (notes.length) rules.manualNotes.push(...notes);
        }
        if (split.kicked) {
          const instead = /\binstead\b/i.test(split.kicked);
          const { effects, notes } = parseEffectText(split.kicked, { sourceIsSpell: true });
          rules.kickedSpell.push(...markKickedEffects(effects, { minKicks: split.minKicks, instead }));
          if (notes.length && !DAMAGE_INSTEAD_RE.test(split.kicked)) rules.manualNotes.push(...notes);
        }
      } else {
        const { effects, notes } = parseEffectText(paragraph, { sourceIsSpell: true });
        rules.spell.push(...effects);
        if (notes.length) rules.manualNotes.push(...notes);
      }
    } else if (/^(flying|reach|trample|first strike|double strike|deathtouch|lifelink|vigilance|haste|menace|defender|indestructible|hexproof|shroud|flash|prowess|ward|protection)\b/i.test(paragraph)) {
      // Pure keyword line, already captured.
    } else if (paragraph.length > 2) {
      rules.manualNotes.push(paragraph);
    }
  }

  rules.spell.sort((a, b) => (a.index || 0) - (b.index || 0));
  rules.kickedSpell.sort((a, b) => (a.index || 0) - (b.index || 0));
  rules.manual = rules.manualNotes.length > 0 || Object.values(rules.triggers).some((list) => list.some((trigger) => trigger.effects.some((e) => e.k === 'manual'))) || rules.spell.some((e) => e.k === 'manual') || rules.kickedSpell.some((e) => e.k === 'manual' && !DAMAGE_INSTEAD_RE.test(e.text || ''));
  Object.defineProperty(card, '__rules', { value: rules, enumerable: false, configurable: true });
  return rules;
}

export function targetSpecFor(type) {
  switch (type) {
    case 'any': return { type: 'any', label: 'any target' };
    case 'creature': return { type: 'creature', label: 'target creature' };
    case 'creatureYouControl': return { type: 'creature', controller: 'you', label: 'target creature you control' };
    case 'creatureOpponent': return { type: 'creature', controller: 'opponent', label: "target creature you don't control" };
    case 'attacking': return { type: 'creature', filter: 'attacking', label: 'target attacking creature' };
    case 'blocking': return { type: 'creature', filter: 'blocking', label: 'target blocking creature' };
    case 'flyingCreature': return { type: 'creature', filter: 'flying', label: 'target creature with flying' };
    case 'planeswalker': return { type: 'permanent', filter: 'planeswalker', label: 'target planeswalker' };
    case 'player': return { type: 'player', label: 'target player' };
    case 'opponent': return { type: 'opponent', label: 'target opponent' };
    case 'permanent': return { type: 'permanent', label: 'target permanent' };
    case 'nonland': return { type: 'permanent', filter: 'nonland', label: 'target nonland permanent' };
    case 'artifact': return { type: 'permanent', filter: 'artifact', label: 'target artifact' };
    case 'enchantment': return { type: 'permanent', filter: 'enchantment', label: 'target enchantment' };
    case 'land': return { type: 'permanent', filter: 'land', label: 'target land' };
    case 'spell': return { type: 'spell', label: 'target spell' };
    default: return { type: 'any', label: 'target' };
  }
}

export function requirementsFor(effects) {
  const reqs = [];
  for (const effect of effects || []) {
    if (effect.k === 'fight' && effect.targets) {
      for (const type of effect.targets) reqs.push(targetSpecFor(type));
      continue;
    }
    if (effect.target && !['self', 'allYourCreatures'].includes(effect.target)) reqs.push(targetSpecFor(effect.target));
    else if (effect.who === 'targetPlayer') reqs.push(targetSpecFor('player'));
    else if (effect.who === 'targetOpponent') reqs.push(targetSpecFor('opponent'));
  }
  return reqs;
}

export function effectLabel(effect) {
  switch (effect.k) {
    case 'draw': return `draw ${effect.n} card${effect.n === 1 ? '' : 's'}`;
    case 'gainLife': return `gain ${effect.n} life`;
    case 'loseLife': return `lose ${effect.n} life`;
    case 'damage': return `${effect.n} damage`;
    case 'destroy': return 'destroy';
    case 'exile': return 'exile';
    case 'counter': return effect.counter ? 'counters' : 'counter spell';
    case 'bounce': return 'return to hand';
    case 'pump': return `${effect.power >= 0 ? '+' : ''}${effect.power}/${effect.toughness >= 0 ? '+' : ''}${effect.toughness}`;
    case 'pumpAll': return `team ${effect.power >= 0 ? '+' : ''}${effect.power}/${effect.toughness >= 0 ? '+' : ''}${effect.toughness}`;
    case 'token': return `create ${effect.n} token${effect.n === 1 ? '' : 's'}`;
    case 'discard': return 'discard';
    case 'mill': return `mill ${effect.n}`;
    case 'scry': return `scry ${effect.n}`;
    case 'surveil': return `surveil ${effect.n}`;
    case 'tap': return 'tap';
    case 'untap': return 'untap';
    case 'addMana': return 'add mana';
    case 'tutor': return `search for ${effect.type}`;
    case 'fight': return 'fight';
    case 'keyword': return `grant ${effect.keywords?.join(', ')}`;
    case 'cantBlock': return "can't block";
    case 'cantAttack': return "can't attack";
    case 'raise': return 'return from graveyard';
    case 'topLibrary': return 'put on top of library';
    case 'prevent': return `prevent ${effect.n} damage`;
    case 'manual': return 'manual';
    default: return effect.k;
  }
}

export function summarizeEffects(effects) {
  return (effects || []).filter((e) => e.k !== 'manual').map(effectLabel).join(' · ');
}

function scaleKickedEffect(effect, kicks) {
  if (!effect?.perKick || kicks <= 1) return effect;
  const scaled = { ...effect };
  if (typeof scaled.n === 'number') scaled.n *= kicks;
  return scaled;
}

export function effectsForCast(rules, kicks = 0) {
  const base = rules?.spell || [];
  let effects = base.map((effect) => ({ ...effect }));
  if (kicks <= 0) return effects;
  for (const raw of rules?.kickedSpell || []) {
    if ((raw.minKicks || 1) > kicks) continue;
    const effect = scaleKickedEffect(raw, kicks);
    if (effect.k === 'manual' && effects.some((existing) => existing.k === 'damage')) {
      // "…deals 4 damage instead." inherits the base spell's target.
      const damageInstead = String(effect.text || '').match(DAMAGE_INSTEAD_RE);
      if (damageInstead) {
        const n = numberFromWord(damageInstead[1], 1);
        effects = effects.map((existing) => (existing.k === 'damage' ? { ...existing, n } : existing));
        continue;
      }
    }
    if (effect.instead && effects.some((existing) => existing.k === effect.k)) {
      effects = effects.filter((existing) => existing.k !== effect.k);
    }
    effects.push(effect);
  }
  return effects;
}
