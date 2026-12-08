// The rules engine: turn structure, mana, stack, combat, and common card effects.

import { analyzeCard, effectsForCast, requirementsFor } from './effects.js';
import { commanderCardList, deckCardList, getDemoDeck, withAutoCommander } from './decks.js';
import {
  cardType, isCreatureCard, isInstantCard, isLandCard, isPermanentCard, isSorceryCard,
  manaValue, numberFromWord, parseManaCost, parsePower, shuffle, uid,
} from './util.js';

export const PHASES = ['untap', 'upkeep', 'draw', 'main1', 'combat', 'main2', 'end'];
export const PHASE_LABELS = {
  untap: 'Untap', upkeep: 'Upkeep', draw: 'Draw', main1: 'Main 1',
  combat: 'Combat', main2: 'Main 2', end: 'End',
};
export const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];

const CARD_COLORS = ['W', 'U', 'B', 'R', 'G'];

function emptyManaPool() {
  return { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
}

function emptyCost() {
  return { generic: 0, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0, hybrid: [], phyrexian: [] };
}

function parseCost(manaCost) {
  const cost = emptyCost();
  for (const symbol of parseManaCost(manaCost)) {
    if (/^\d+$/.test(symbol)) cost.generic += Number(symbol);
    else if (symbol === 'X') cost.X += 1;
    else if (symbol.includes('/')) {
      const parts = symbol.split('/').map((s) => s.toUpperCase());
      if (parts.includes('P')) cost.phyrexian.push(parts.filter((p) => p !== 'P'));
      else cost.hybrid.push(parts);
    } else if (CARD_COLORS.includes(symbol)) cost[symbol] += 1;
    else cost.generic += 1; // snow, colorless, and unusual symbols
  }
  return cost;
}

function costHasValue(cost) {
  return cost.generic > 0 || cost.X > 0 || cost.hybrid.length > 0 || cost.phyrexian.length > 0 || CARD_COLORS.some((c) => cost[c] > 0);
}

function addCost(target, extra, times = 1) {
  if (!target || !extra) return target;
  const repeats = Math.max(0, Number(times) || 0);
  for (let i = 0; i < repeats; i += 1) {
    target.generic += extra.generic || 0;
    target.X += extra.X || 0;
    target.C += extra.C || 0;
    for (const color of CARD_COLORS) target[color] += extra[color] || 0;
    target.hybrid.push(...(extra.hybrid || []));
    target.phyrexian.push(...(extra.phyrexian || []));
  }
  return target;
}

function cardIdentity(card) {
  return card.color_identity?.length ? card.color_identity : card.colors || [];
}

function parsePermanentType(card) {
  return /creature|artifact|enchantment|planeswalker|battle|land/i.test(cardType(card));
}

export class Game {
  constructor(state, { onChange, interact } = {}) {
    this.state = state;
    this.onChange = onChange || (() => {});
    this.interact = interact || {};
    this.revision = 0;
  }

  static fromState(state, options = {}) {
    return new Game(state, options);
  }

  notify() {
    this.revision += 1;
    this.onChange(this.state, this.revision);
  }

  log(text, { type = 'info', player = null } = {}) {
    const entry = {
      id: uid('log'),
      turn: this.state.turn,
      round: this.state.round,
      phase: this.state.phase,
      text,
      type,
      player,
      time: Date.now(),
    };
    this.state.log.unshift(entry);
    if (this.state.log.length > 260) this.state.log.length = 260;
    return entry;
  }

  player(pid = this.state.active) {
    return this.state.players[pid];
  }

  activePlayer() {
    return this.state.players[this.state.active];
  }

  inst(uidValue) {
    return this.state.instances[uidValue] || null;
  }

  card(uidValue) {
    const inst = this.inst(uidValue);
    return inst ? this.state.cards[inst.cardKey] : null;
  }

  rules(uidValue) {
    const card = this.card(uidValue);
    return card ? analyzeCard(card) : null;
  }

  controllerOf(uidValue) {
    return this.inst(uidValue)?.controller ?? null;
  }

  zoneOf(uidValue) {
    if (!uidValue) return null;
    if (this.state.stack.some((item) => item.uid === uidValue)) return { pid: this.inst(uidValue)?.controller, zone: 'stack' };
    for (const player of this.state.players) {
      for (const zone of ['library', 'hand', 'battlefield', 'graveyard', 'exile', 'command', 'sideboard']) {
        if (player[zone]?.includes(uidValue)) return { pid: player.id, zone };
      }
    }
    return null;
  }

  cardsIn(pid, zone) {
    return (this.state.players[pid]?.[zone] || []).map((id) => this.inst(id)).filter(Boolean);
  }

  battlefield(pid = null) {
    if (pid == null) return this.state.players.flatMap((p) => p.battlefield.map((id) => this.inst(id))).filter(Boolean);
    return this.cardsIn(pid, 'battlefield');
  }

  hand(pid) {
    return this.cardsIn(pid, 'hand');
  }

  library(pid) {
    return this.cardsIn(pid, 'library');
  }

  allCards() {
    return Object.values(this.state.instances);
  }

  addCardData(card) {
    if (!card?.key) return;
    if (!this.state.cards[card.key]) this.state.cards[card.key] = card;
  }

  createInstance(pid, card, zone = 'library', opts = {}) {
    this.addCardData(card);
    const id = opts.uid || uid('c');
    const instance = {
      uid: id,
      cardKey: card.key,
      owner: pid,
      controller: pid,
      zone,
      tapped: Boolean(opts.tapped),
      faceDown: Boolean(opts.faceDown),
      flipped: false,
      counters: {},
      damage: 0,
      deathtouchMarked: false,
      tempPump: { p: 0, t: 0 },
      tempKeywords: [],
      tempFlags: {},
      enteredTurn: opts.enteredTurn ?? 0,
      isToken: Boolean(opts.isToken),
      token: opts.token || null,
      attachedTo: null,
      attachments: [],
      commander: Boolean(opts.commander),
      kicked: 0,
      xValue: 0,
      revealed: Boolean(opts.revealed),
      prevent: 0,
    };
    this.state.instances[id] = instance;
    if (!this.state.players[pid][zone]) this.state.players[pid][zone] = [];
    this.state.players[pid][zone].push(id);
    return instance;
  }

  removeFromZone(uidValue) {
    const loc = this.zoneOf(uidValue);
    if (!loc) return;
    if (loc.zone === 'stack') {
      this.state.stack = this.state.stack.filter((item) => item.uid !== uidValue);
      return;
    }
    const zone = this.state.players[loc.pid][loc.zone];
    const index = zone.indexOf(uidValue);
    if (index >= 0) zone.splice(index, 1);
  }

  moveCard(uidValue, zone, { pid = null, index = null, tapped = null, faceDown = null, silent = false } = {}) {
    const inst = this.inst(uidValue);
    if (!inst) return null;
    const from = this.zoneOf(uidValue);
    if (from?.zone === 'battlefield') this.detachAll(inst);
    this.removeFromZone(uidValue);
    const targetPid = pid ?? inst.controller;
    inst.zone = zone;
    inst.controller = targetPid;
    if (tapped != null) inst.tapped = tapped;
    if (faceDown != null) inst.faceDown = faceDown;
    if (!this.state.players[targetPid][zone]) this.state.players[targetPid][zone] = [];
    const target = this.state.players[targetPid][zone];
    if (index == null) target.push(uidValue);
    else target.splice(Math.max(0, Math.min(index, target.length)), 0, uidValue);
    if (zone === 'battlefield') {
      inst.enteredTurn = this.state.turn;
      inst.damage = 0;
      inst.deathtouchMarked = false;
      inst.tempPump = { p: 0, t: 0 };
      inst.tempKeywords = [];
      inst.tempFlags = {};
    }
    if (zone === 'graveyard' || zone === 'exile' || zone === 'hand' || zone === 'library') {
      inst.tapped = false;
      inst.damage = 0;
      inst.deathtouchMarked = false;
      inst.attachedTo = null;
      inst.attachments = [];
    }
    if (!silent) this.notify();
    return inst;
  }

  putOnTop(uidValue, pid = null) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    this.moveCard(uidValue, 'library', { pid: pid ?? inst.owner, index: 0, silent: true });
  }

  putOnBottom(uidValue, pid = null) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    this.moveCard(uidValue, 'library', { pid: pid ?? inst.owner, silent: true });
  }

  drawCards(pid, n = 1, { reason = 'draw', eliminate = true } = {}) {
    const player = this.state.players[pid];
    const drawn = [];
    for (let i = 0; i < n; i += 1) {
      if (!player.library.length) {
        // Nobody can lose from an empty library before the game has started;
        // opening hands and mulligans are dealt from whatever the deck has.
        if (eliminate && this.state.started) this.lose(pid, 'tried to draw from an empty library');
        break;
      }
      const id = player.library.shift();
      const inst = this.inst(id);
      inst.zone = 'hand';
      player.hand.push(id);
      drawn.push(inst);
    }
    if (drawn.length) this.log(`${player.name} drew ${drawn.length} card${drawn.length === 1 ? '' : 's'} (${reason}).`, { player: pid });
    this.fireDrawTriggers(pid, drawn.length);
    return drawn;
  }

  millCards(pid, n = 1) {
    const player = this.state.players[pid];
    const milled = [];
    for (let i = 0; i < n; i += 1) {
      if (!player.library.length) break;
      const id = player.library.shift();
      const inst = this.inst(id);
      inst.zone = 'graveyard';
      player.graveyard.push(id);
      milled.push(inst);
    }
    if (milled.length) this.log(`${player.name} milled ${milled.length} card${milled.length === 1 ? '' : 's'}.`, { player: pid });
    return milled;
  }

  async discardCards(pid, count, { prompt = 'Discard a card' } = {}) {
    const player = this.state.players[pid];
    const hand = this.hand(pid);
    if (!hand.length) return [];
    const amount = count === 'hand' ? hand.length : Math.min(Number(count) || 1, hand.length);
    let chosen = [];
    if (this.interact.chooseCards) {
      chosen = await this.interact.chooseCards({
        cards: hand,
        min: amount,
        max: amount,
        title: prompt,
        prompt: `${player.name}: choose ${amount} card${amount === 1 ? '' : 's'} to discard.`,
        controller: pid,
      });
    }
    if (!chosen?.length) chosen = hand.slice(0, amount).map((inst) => inst.uid);
    for (const id of chosen) this.moveCard(id, 'graveyard', { silent: true });
    this.log(`${player.name} discarded ${chosen.length} card${chosen.length === 1 ? '' : 's'}.`, { player: pid });
    this.notify();
    return chosen;
  }

  addMana(pid, colors = []) {
    const pool = this.state.players[pid].manaPool;
    for (const color of colors) {
      if (pool[color] != null) pool[color] += 1;
    }
    this.notify();
  }

  clearMana(pid = null) {
    if (pid == null) for (const player of this.state.players) player.manaPool = emptyManaPool();
    else this.state.players[pid].manaPool = emptyManaPool();
  }

  produceColors(inst) {
    if (!inst) return [];
    const card = this.card(inst.uid);
    if (!card) return [];
    if (inst.token?.special === 'treasure') return ['W', 'U', 'B', 'R', 'G'];
    if (card.produces?.length) return card.produces;
    if (isLandCard(card)) {
      const type = cardType(card);
      if (/plains/i.test(type)) return ['W'];
      if (/island/i.test(type)) return ['U'];
      if (/swamp/i.test(type)) return ['B'];
      if (/mountain/i.test(type)) return ['R'];
      if (/forest/i.test(type)) return ['G'];
      const adds = [...String(card.oracle_text || '').matchAll(/add\s+\{([WUBRGC])\}/gi)].map((m) => m[1].toUpperCase());
      if (adds.length) return [...new Set(adds)];
    }
    return [];
  }

  canTapForMana(inst) {
    if (!inst || inst.tapped) return false;
    if (inst.zone !== 'battlefield') return false;
    const card = this.card(inst.uid);
    if (!card) return false;
    if (isLandCard(card)) return this.produceColors(inst).length > 0;
    if (inst.token?.special === 'treasure') return true;
    const rules = analyzeCard(card);
    if (rules.activated.some((ability) => ability.cost?.tap && ability.effects.some((effect) => effect.k === 'addMana'))) {
      if (isCreatureCard(card) && this.isSummoningSick(inst)) return false;
      return true;
    }
    return false;
  }

  tapForMana(uidValue, color = null) {
    const inst = this.inst(uidValue);
    if (!this.canTapForMana(inst)) return null;
    const colors = this.produceColors(inst);
    const chosen = color && colors.includes(color) ? color : colors[0];
    if (!chosen) return null;
    inst.tapped = true;
    this.addMana(inst.controller, [chosen]);
    this.log(`${this.state.players[inst.controller].name} tapped ${this.card(uidValue).name} for ${chosen} mana.`, { player: inst.controller });
    this.fireTappedTriggers(uidValue);
    this.notify();
    return chosen;
  }

  untapPermanent(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    inst.tapped = false;
    this.notify();
  }

  untapAll(pid) {
    for (const inst of this.battlefield(pid)) {
      const rules = analyzeCard(this.card(inst.uid));
      if (rules.statics.doesntUntap) continue;
      inst.tapped = false;
    }
  }

  maxLands(pid) {
    let max = 1;
    for (const inst of this.battlefield(pid)) {
      const rules = analyzeCard(this.card(inst.uid));
      max += rules.statics.extraLand || 0;
    }
    return max;
  }

  costFor(inst, kickerCount = 0) {
    const card = this.card(inst.uid);
    const cost = parseCost(card?.mana_cost || '');
    const player = this.state.players[inst.controller];
    let reduction = 0;
    for (const permanent of this.battlefield(inst.controller)) {
      reduction += analyzeCard(this.card(permanent.uid)).statics.costReduction || 0;
    }
    cost.generic = Math.max(0, cost.generic - reduction);
    if (inst.commander && inst.zone === 'command') {
      cost.generic += player.commanderTax?.[card.key] || 0;
    }
    const kicker = analyzeCard(card).kicker;
    if (kicker && kickerCount > 0) addCost(cost, parseCost(kicker.cost), kickerCount);
    return cost;
  }

  costDisplay(inst, kickerCount = 0) {
    const card = this.card(inst.uid);
    let raw = card?.mana_cost || '';
    if (inst.commander && inst.zone === 'command') {
      const tax = this.state.players[inst.controller].commanderTax?.[card.key] || 0;
      if (tax) raw = `{${tax}}${raw}`;
    }
    const kicker = analyzeCard(card).kicker;
    if (kicker && kickerCount > 0) raw += kicker.cost.repeat(kickerCount);
    return raw;
  }

  manaSources(pid) {
    return this.battlefield(pid).filter((inst) => this.canTapForMana(inst));
  }

  findPayment(pid, cost, xValue = 0) {
    const player = this.state.players[pid];
    const pool = { ...player.manaPool };
    const need = {
      W: cost.W, U: cost.U, B: cost.B, R: cost.R, G: cost.G, C: cost.C,
      generic: cost.generic + (cost.X ? xValue : 0),
    };
    const sources = this.state.settings?.autoTap === false ? [] : this.manaSources(pid);
    const used = new Set();
    const plan = [];
    const takeSource = (colorsWanted) => {
      for (const source of sources) {
        if (used.has(source.uid)) continue;
        const colors = this.produceColors(source);
        const match = colors.find((c) => colorsWanted.includes(c));
        if (match) {
          used.add(source.uid);
          plan.push({ uid: source.uid, color: match });
          pool[match] = (pool[match] || 0) + 1;
          return true;
        }
      }
      return false;
    };
    const spend = (color, amount) => {
      for (let i = 0; i < amount; i += 1) {
        if (pool[color] > 0) pool[color] -= 1;
        else if (!takeSource([color])) return false;
        else pool[color] -= 1;
      }
      return true;
    };

    // Hybrid symbols: pick whichever half is easiest.
    for (const hybrid of cost.hybrid) {
      const choices = hybrid.filter((c) => CARD_COLORS.includes(c));
      let paid = false;
      for (const choice of choices) {
        if (pool[choice] > 0) {
          pool[choice] -= 1;
          paid = true;
          break;
        }
      }
      if (!paid) {
        for (const choice of choices) {
          if (takeSource([choice])) {
            pool[choice] -= 1;
            paid = true;
            break;
          }
        }
      }
      if (!paid) return null;
    }

    // Phyrexian: pay the colored mana if possible, otherwise 2 life.
    let phyrexianLife = 0;
    for (const symbols of cost.phyrexian) {
      const choice = symbols.find((c) => CARD_COLORS.includes(c));
      if (!choice) continue;
      if (pool[choice] > 0) pool[choice] -= 1;
      else if (takeSource([choice])) pool[choice] -= 1;
      else phyrexianLife += 2;
    }

    for (const color of CARD_COLORS) {
      if (!spend(color, need[color])) return null;
    }
    if (need.C > 0) {
      // Colorless requirements can be paid with any mana in this friendly engine.
      for (let i = 0; i < need.C; i += 1) {
        const available = CARD_COLORS.concat('C').find((c) => pool[c] > 0);
        if (available) pool[available] -= 1;
        else if (!takeSource(['W', 'U', 'B', 'R', 'G', 'C'])) return null;
        else {
          const added = Object.keys(pool).find((c) => pool[c] > 0 && plan.some((p) => p.uid && p.color === c));
          if (added) pool[added] -= 1;
        }
      }
    }
    for (let i = 0; i < need.generic; i += 1) {
      const available = ['C', ...CARD_COLORS].find((c) => pool[c] > 0);
      if (available) {
        pool[available] -= 1;
        continue;
      }
      const source = sources.find((s) => !used.has(s.uid));
      if (!source) return null;
      const colors = this.produceColors(source);
      const color = colors[0] || 'C';
      used.add(source.uid);
      plan.push({ uid: source.uid, color });
      pool[color] = (pool[color] || 0) + 1;
      pool[color] -= 1;
    }
    if (phyrexianLife >= this.state.players[pid].life && this.state.players[pid].life > 0) return null;
    return { plan, phyrexianLife, remainingPool: pool };
  }

  payCost(pid, payment) {
    const player = this.state.players[pid];
    for (const { uid: sourceId, color } of payment.plan) {
      const inst = this.inst(sourceId);
      if (!inst) continue;
      inst.tapped = true;
      if (player.manaPool[color] != null) player.manaPool[color] += 1;
      this.fireTappedTriggers(sourceId);
    }
    if (payment.phyrexianLife) this.adjustLife(pid, -payment.phyrexianLife);
    if (payment.remainingPool) player.manaPool = { ...emptyManaPool(), ...payment.remainingPool };
    for (const color of COLORS) player.manaPool[color] = Math.max(0, player.manaPool[color]);
  }

  async cast(uidValue, { x = null, targets = null, kickerCount = 0, kicked = false } = {}) {
    const inst = this.inst(uidValue);
    if (!inst) return { ok: false, reason: 'Card not found.' };
    const card = this.card(uidValue);
    const player = this.state.players[inst.controller];
    if (!card || isLandCard(card)) return { ok: false, reason: 'Lands are played, not cast.' };
    if (!['hand', 'command'].includes(inst.zone)) return { ok: false, reason: 'That card is not in hand.' };
    const isInstant = isInstantCard(card);
    const rules = analyzeCard(card);
    const hasFlash = rules.keywords.includes('flash');
    const active = this.state.active;
    const timingOk = isInstant || hasFlash || (inst.controller === active && ['main1', 'main2'].includes(this.state.phase) && this.state.stack.length === 0);
    if (!timingOk) return { ok: false, reason: 'You cannot cast that right now.' };

    const kicker = rules.kicker;
    let kicks = kicker ? Math.max(0, Math.floor(Number(kickerCount) || (kicked ? 1 : 0))) : 0;
    if (kicker && kicker.type === 'single') kicks = Math.min(1, kicks);
    if (kicker && kicker.type === 'multi') kicks = Math.min(20, kicks);

    const cost = this.costFor(inst, kicks);
    let xValue = x;
    if (cost.X > 0 && xValue == null) {
      xValue = await this.interact.chooseNumber?.({
        title: `Cast ${card.name}`,
        prompt: 'Choose a value for X.',
        min: 0,
        max: 20,
        value: 0,
      });
      if (xValue == null) return { ok: false, cancelled: true };
    }
    xValue = Number(xValue) || 0;

    const effects = effectsForCast(rules, kicks);
    const reqs = requirementsFor(effects);
    let chosenTargets = targets;
    if (reqs.length && !chosenTargets) {
      chosenTargets = await this.interact.chooseTargets?.(reqs, {
        controller: inst.controller,
        sourceUid: uidValue,
        sourceName: card.name,
        title: `Cast ${card.name}`,
      });
      if (!chosenTargets) return { ok: false, cancelled: true };
    }

    const payment = this.findPayment(inst.controller, cost, xValue);
    if (!payment) {
      return { ok: false, reason: 'Not enough mana. Tap lands manually or enable auto-tap.' };
    }
    payment.cost = cost;
    this.payCost(inst.controller, payment);

    this.removeFromZone(uidValue);
    inst.zone = 'stack';
    inst.controller = inst.controller;
    inst.tapped = false;
    inst.kicked = kicks;
    const item = {
      id: uid('stack'),
      kind: 'spell',
      uid: uidValue,
      controller: inst.controller,
      cardKey: card.key,
      name: card.name,
      effects,
      targets: chosenTargets || [],
      x: xValue,
      cost,
      kicked: kicks,
      text: card.oracle_text || '',
      countered: false,
      isCommander: Boolean(inst.commander),
    };
    this.state.stack.push(item);
    if (inst.commander) {
      player.commanderTax[card.key] = (player.commanderTax[card.key] || 0) + 2;
      inst.commander = true;
    }
    const kickNote = kicks > 1 ? ` (kicked ${kicks} times)` : kicks === 1 ? ' (kicked)' : '';
    this.log(`${player.name} cast ${card.name}${xValue ? ` (X=${xValue})` : ''}${kickNote}.`, { player: inst.controller, type: 'cast' });
    await this.fireCastTriggers(inst.controller, card, isInstant);
    this.notify();
    return { ok: true, stack: item };
  }

  async playLand(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst) return { ok: false, reason: 'Card not found.' };
    const card = this.card(uidValue);
    if (!isLandCard(card)) return { ok: false, reason: 'That is not a land.' };
    const pid = inst.controller;
    if (pid !== this.state.active) return { ok: false, reason: 'Only the active player may play a land.' };
    if (!['main1', 'main2'].includes(this.state.phase)) return { ok: false, reason: 'Lands are played during your main phase.' };
    if (this.state.stack.length) return { ok: false, reason: 'Resolve the stack first.' };
    const player = this.state.players[pid];
    if (player.landsPlayed >= this.maxLands(pid)) return { ok: false, reason: 'You have already played a land this turn.' };
    if (inst.zone !== 'hand') return { ok: false, reason: 'That land is not in your hand.' };
    const rules = analyzeCard(card);
    this.removeFromZone(uidValue);
    inst.zone = 'battlefield';
    player.battlefield.push(uidValue);
    inst.enteredTurn = this.state.turn;
    inst.tapped = rules.entersTapped;
    player.landsPlayed += 1;
    this.log(`${player.name} played ${card.name}${inst.tapped ? ' (tapped)' : ''}.`, { player: pid, type: 'land' });
    await this.fireLandEnter(uidValue);
    this.notify();
    return { ok: true };
  }

  async resolveTop() {
    const item = this.state.stack[this.state.stack.length - 1];
    if (!item) return { ok: false, reason: 'The stack is empty.' };
    if (item.kind === 'spell') {
      const inst = this.inst(item.uid);
      const card = this.card(item.uid);
      if (!inst || !card) {
        this.state.stack.pop();
        this.notify();
        return { ok: false, reason: 'That spell no longer exists.' };
      }
      if (item.countered) {
        this.state.stack.pop();
        this.moveCard(item.uid, 'graveyard', { silent: true });
        this.log(`${item.name} was countered.`, { type: 'counter' });
        this.notify();
        return { ok: true, countered: true };
      }
      const reqs = requirementsFor(item.effects);
      if (reqs.length && (!item.targets || item.targets.length < reqs.length)) {
        const targets = await this.interact.chooseTargets?.(reqs, {
          controller: item.controller,
          sourceUid: item.uid,
          sourceName: item.name,
          title: `Resolve ${item.name}`,
        });
        if (!targets) {
          this.state.stack.pop();
          this.moveCard(item.uid, 'graveyard', { silent: true });
          this.log(`${item.name} fizzled.`, { type: 'counter' });
          this.notify();
          return { ok: true, fizzled: true };
        }
        item.targets = targets;
      }
      this.state.stack.pop();
      await this.applyEffects(item.controller, item.uid, item.effects, item.targets, item.x, item.name);
      const isPermanent = parsePermanentType(card);
      if (isPermanent) {
        const rules = analyzeCard(card);
        if (rules.isAura) {
          const target = item.targets?.[0];
          if (target?.kind === 'card' && this.inst(target.uid)) {
            this.moveCard(item.uid, 'battlefield', { silent: true });
            const aura = this.inst(item.uid);
            aura.kicked = item.kicked || 0;
            aura.attachedTo = target.uid;
            this.inst(target.uid).attachments.push(item.uid);
          } else {
            this.moveCard(item.uid, 'graveyard', { silent: true });
          }
        } else {
          this.moveCard(item.uid, 'battlefield', { silent: true });
          const permanent = this.inst(item.uid);
          permanent.kicked = item.kicked || 0;
          if (rules.entersTapped) permanent.tapped = true;
          if (rules.entersCounters) this.addCounters(item.uid, '+1/+1', rules.entersCounters, { silent: true });
          if (rules.kickerCounters && item.kicked > 0) {
            const spec = rules.kickerCounters;
            const amount = spec.perKick ? spec.amount * item.kicked : spec.amount;
            if (amount > 0) this.addCounters(item.uid, spec.type, amount, { silent: true });
          }
        }
        this.log(`${item.name} entered the battlefield.`, { player: item.controller, type: 'permanent' });
        await this.fireEnterEvents(item.uid);
      } else {
        this.moveCard(item.uid, 'graveyard', { silent: true });
        this.log(`${item.name} resolved.`, { player: item.controller, type: 'spell' });
      }
      this.checkWin();
      this.notify();
      return { ok: true };
    }

    if (item.kind === 'trigger') {
      const reqs = requirementsFor(item.effects);
      if (reqs.length && (!item.targets || item.targets.length < reqs.length)) {
        const targets = await this.interact.chooseTargets?.(reqs, {
          controller: item.controller,
          sourceUid: item.sourceUid,
          sourceName: item.name,
          title: `Resolve ${item.name}`,
        });
        if (!targets) {
          this.state.stack.pop();
          this.log(`${item.name} trigger fizzled.`, { type: 'trigger' });
          this.notify();
          return { ok: true, fizzled: true };
        }
        item.targets = targets;
      }
      this.state.stack.pop();
      await this.applyEffects(item.controller, item.sourceUid, item.effects, item.targets, item.x || 0, item.name);
      this.log(`${item.name} trigger resolved.`, { player: item.controller, type: 'trigger' });
      this.checkWin();
      this.notify();
      return { ok: true };
    }
    return { ok: false, reason: 'Unknown stack item.' };
  }

  async resolveAll() {
    let guard = 0;
    while (this.state.stack.length && guard < 40) {
      guard += 1;
      const result = await this.resolveTop();
      if (result.cancelled) break;
    }
    this.notify();
  }

  async triggerToStack(controller, sourceUid, effects, name, text = '') {
    if (!effects?.length) return;
    if (effects.every((effect) => effect.k === 'manual')) {
      this.log(`Manual trigger: ${name} — ${text || effects[0].text}`, { player: controller, type: 'manual' });
      return;
    }
    const reqs = requirementsFor(effects);
    if (reqs.length) {
      this.state.stack.push({
        id: uid('trigger'),
        kind: 'trigger',
        controller,
        sourceUid,
        name,
        effects,
        targets: [],
        text,
        x: 0,
      });
      this.log(`${name} triggered (choose targets on resolution).`, { player: controller, type: 'trigger' });
      this.notify();
    } else {
      await this.applyEffects(controller, sourceUid, effects, [], 0, name);
      this.log(`${name} triggered.`, { player: controller, type: 'trigger' });
      this.notify();
    }
  }

  async fireEnterEvents(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    const card = this.card(uidValue);
    const rules = analyzeCard(card);
    if (rules.triggers.etb?.length) {
      for (const trigger of rules.triggers.etb) {
        if (trigger.kickedOnly && !(inst.kicked > 0)) continue;
        if (trigger.perKick && !(inst.kicked > 0)) continue;
        const effects = trigger.perKick
          ? trigger.effects.map((effect) => (typeof effect.n === 'number' ? { ...effect, n: effect.n * inst.kicked } : effect))
          : trigger.effects;
        await this.triggerToStack(inst.controller, uidValue, effects, `${card.name} — enters`, trigger.text);
      }
    }
    if (isCreatureCard(card)) {
      await this.fireCreatureEntered(uidValue, inst.controller);
    }
    if (isLandCard(card)) {
      await this.fireLandEnter(uidValue);
    }
  }

  async fireCreatureEntered(uidValue, enteringController) {
    for (const permanent of this.battlefield()) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.creatureETB || []) {
        if (permanent.uid === uidValue && /\banother creature\b/i.test(trigger.clause || '')) continue;
        await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — creature enters`, trigger.text);
      }
    }
  }

  async fireLandEnter(uidValue) {
    const inst = this.inst(uidValue);
    for (const permanent of this.battlefield()) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.landEnter || []) {
        await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — land enters`, trigger.text);
      }
    }
  }

  async fireCastTriggers(pid, castCard, isInstant) {
    for (const permanent of this.battlefield()) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.cast || []) {
        await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — spell cast`, trigger.text);
      }
      if (!isInstant) {
        for (const trigger of rules.triggers.castNoncreature || []) {
          await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — noncreature spell`, trigger.text);
        }
      }
    }
    // Prowess is common enough to handle directly.
    for (const creature of this.battlefield(pid)) {
      const card = this.card(creature.uid);
      if (analyzeCard(card).keywords.includes('prowess') && !isCreatureCard(castCard)) {
        creature.tempPump.p += 1;
        creature.tempPump.t += 1;
        this.log(`${card.name} prowess triggers.`, { player: pid, type: 'trigger' });
      }
    }
    for (const permanent of this.battlefield()) {
      if (permanent.controller === pid) continue;
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.opponentCast || []) {
        await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — opponent cast`, trigger.text);
      }
    }
  }

  fireDrawTriggers(pid, amount) {
    if (!amount) return;
    for (const permanent of this.battlefield()) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      if (permanent.controller === pid) {
        for (const trigger of rules.triggers.draw || []) this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — draw`, trigger.text);
      } else {
        for (const trigger of rules.triggers.opponentDraw || []) this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — opponent draw`, trigger.text);
      }
    }
  }

  fireLifegainTriggers(pid) {
    for (const permanent of this.battlefield(pid)) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.lifegain || []) this.triggerToStack(pid, permanent.uid, trigger.effects, `${card.name} — life gained`, trigger.text);
    }
  }

  fireTappedTriggers(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    const card = this.card(uidValue);
    const rules = analyzeCard(card);
    for (const trigger of rules.triggers.tapped || []) this.triggerToStack(inst.controller, uidValue, trigger.effects, `${card.name} — tapped`, trigger.text);
  }

  async fireUpkeepTriggers(pid) {
    for (const permanent of this.battlefield(pid)) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.upkeep || []) {
        await this.triggerToStack(pid, permanent.uid, trigger.effects, `${card.name} — upkeep`, trigger.text);
      }
    }
    for (const permanent of this.battlefield()) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.eachUpkeep || []) {
        await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${card.name} — each upkeep`, trigger.text);
      }
    }
  }

  async fireEndTriggers(pid) {
    for (const permanent of this.battlefield(pid)) {
      const card = this.card(permanent.uid);
      const rules = analyzeCard(card);
      for (const trigger of rules.triggers.endStep || []) {
        await this.triggerToStack(pid, permanent.uid, trigger.effects, `${card.name} — end step`, trigger.text);
      }
    }
  }

  async fireAttackTriggers(uidValue) {
    const inst = this.inst(uidValue);
    const card = this.card(uidValue);
    const rules = analyzeCard(card);
    for (const trigger of rules.triggers.attack || []) {
      await this.triggerToStack(inst.controller, uidValue, trigger.effects, `${card.name} — attacks`, trigger.text);
    }
  }

  async fireCombatDamageTriggers(uidValue) {
    const inst = this.inst(uidValue);
    const card = this.card(uidValue);
    const rules = analyzeCard(card);
    for (const trigger of rules.triggers.combatDamage || []) {
      await this.triggerToStack(inst.controller, uidValue, trigger.effects, `${card.name} — combat damage`, trigger.text);
    }
  }

  async fireDiesTriggers(uidValue, card, owner, controller) {
    const rules = analyzeCard(card);
    for (const trigger of rules.triggers.dies || []) {
      await this.triggerToStack(controller, uidValue, trigger.effects, `${card.name} — dies`, trigger.text);
    }
    for (const permanent of this.battlefield()) {
      const sourceCard = this.card(permanent.uid);
      const sourceRules = analyzeCard(sourceCard);
      for (const trigger of sourceRules.triggers.creatureDies || []) {
        await this.triggerToStack(permanent.controller, permanent.uid, trigger.effects, `${sourceCard.name} — creature dies`, trigger.text);
      }
    }
  }

  async applyEffects(controller, sourceUid, effects, targets = [], x = 0, sourceName = '') {
    let targetIndex = 0;
    for (const effect of effects || []) {
      const target = targets[targetIndex];
      const consumes = effect.k === 'fight' ? 2 : ((effect.target && !['self', 'allYourCreatures'].includes(effect.target)) || ['targetPlayer', 'targetOpponent'].includes(effect.who) ? 1 : 0);
      const target2 = consumes === 2 ? targets[targetIndex + 1] : null;
      await this.applyEffect(controller, sourceUid, effect, target, x, sourceName, target2);
      targetIndex += consumes;
    }
  }

  resolveTarget(target) {
    if (!target) return null;
    if (target.kind === 'player') return { kind: 'player', id: target.id, player: this.state.players[target.id] };
    if (target.kind === 'stack') {
      const item = this.state.stack.find((entry) => entry.id === target.id);
      return item ? { kind: 'stack', item } : null;
    }
    const inst = this.inst(target.uid);
    if (!inst) return null;
    return { kind: 'card', inst, card: this.card(inst.uid) };
  }

  targetPlayerId(controller, who, target) {
    switch (who) {
      case 'you': return controller;
      case 'targetPlayer': return target?.kind === 'player' ? target.id : null;
      case 'targetOpponent': return target?.kind === 'player' ? target.id : null;
      case 'eachOpponent': return null;
      case 'eachPlayer': return null;
      case 'defendingPlayer': return this.state.combat?.defender ?? null;
      default: return controller;
    }
  }

  async applyEffect(controller, sourceUid, effect, target, x, sourceName, target2) {
    const resolved = this.resolveTarget(target);
    const resolved2 = this.resolveTarget(target2);
    const amount = effect.n === 'X' ? Number(x) || 0 : Number(effect.n) || 0;
    switch (effect.k) {
      case 'draw': {
        if (effect.who === 'eachOpponent') {
          for (const player of this.state.players) if (!player.lost && player.id !== controller) this.drawCards(player.id, amount, { reason: sourceName || 'effect' });
        } else if (effect.who === 'eachPlayer') {
          for (const player of this.state.players) if (!player.lost) this.drawCards(player.id, amount, { reason: sourceName || 'effect' });
        } else {
          const pid = this.targetPlayerId(controller, effect.who, resolved);
          if (pid != null) this.drawCards(pid, amount, { reason: sourceName || 'effect' });
        }
        break;
      }
      case 'gainLife': {
        if (effect.who === 'eachOpponent') {
          for (const player of this.state.players) if (player.id !== controller && !player.lost) this.adjustLife(player.id, amount);
        } else if (effect.who === 'eachPlayer') {
          for (const player of this.state.players) if (!player.lost) this.adjustLife(player.id, amount);
        } else {
          const pid = this.targetPlayerId(controller, effect.who, resolved);
          if (pid != null) this.adjustLife(pid, amount);
        }
        break;
      }
      case 'loseLife': {
        if (effect.who === 'eachOpponent') {
          for (const player of this.state.players) if (player.id !== controller && !player.lost) this.adjustLife(player.id, -amount);
        } else if (effect.who === 'eachPlayer') {
          for (const player of this.state.players) if (!player.lost) this.adjustLife(player.id, -amount);
        } else {
          const pid = this.targetPlayerId(controller, effect.who, resolved);
          if (pid != null) this.adjustLife(pid, -amount);
        }
        break;
      }
      case 'damage': {
        if (effect.scope === 'eachOpponent') {
          for (const player of this.state.players) if (player.id !== controller && !player.lost) this.dealDamageToPlayer(sourceUid, player.id, amount);
        } else if (effect.scope === 'eachPlayer') {
          for (const player of this.state.players) if (!player.lost) this.dealDamageToPlayer(sourceUid, player.id, amount);
        } else if (effect.scope === 'eachCreature') {
          for (const inst of this.battlefield()) this.dealDamageToCreature(sourceUid, inst.uid, amount);
        } else if (effect.scope === 'eachOpponentCreature') {
          for (const inst of this.battlefield()) if (inst.controller !== controller) this.dealDamageToCreature(sourceUid, inst.uid, amount);
        } else if (effect.scope === 'allCreatures') {
          for (const inst of this.battlefield()) if (isCreatureCard(this.card(inst.uid))) this.dealDamageToCreature(sourceUid, inst.uid, amount);
        } else if (resolved?.kind === 'player') {
          this.dealDamageToPlayer(sourceUid, resolved.id, amount);
        } else if (resolved?.kind === 'card') {
          this.dealDamageToCreature(sourceUid, resolved.inst.uid, amount);
        }
        break;
      }
      case 'destroy': {
        if (resolved?.kind === 'card') this.destroyPermanent(resolved.inst.uid);
        break;
      }
      case 'exile': {
        if (resolved?.kind === 'card') this.exilePermanent(resolved.inst.uid);
        break;
      }
      case 'counter': {
        if (effect.target === 'spell') {
          const item = resolved?.kind === 'stack' ? resolved.item : null;
          if (item) {
            const filter = effect.filter || '';
            const type = this.state.cards[item.cardKey]?.type_line || '';
            if (!filter || (filter.includes('creature') ? /creature/i.test(type) : true)) {
              item.countered = true;
              this.log(`${sourceName} countered ${item.name}.`, { player: controller, type: 'counter' });
            }
          }
        } else if (effect.target === 'self' && sourceUid) {
          this.addCounters(sourceUid, effect.counter || '+1/+1', amount, {});
        } else if (resolved?.kind === 'card') {
          this.addCounters(resolved.inst.uid, effect.counter || '+1/+1', amount, {});
        } else if (effect.target === 'allYourCreatures') {
          for (const inst of this.battlefield(controller)) if (isCreatureCard(this.card(inst.uid))) this.addCounters(inst.uid, effect.counter || '+1/+1', amount, {});
        }
        break;
      }
      case 'bounce': {
        if (resolved?.kind === 'card') {
          this.moveCard(resolved.inst.uid, 'hand', { pid: resolved.inst.owner });
          this.log(`${resolved.card.name} returned to hand.`, { type: 'bounce' });
        }
        break;
      }
      case 'pump': {
        const inst = effect.target === 'self' ? this.inst(sourceUid) : resolved?.kind === 'card' ? resolved.inst : null;
        if (inst) {
          inst.tempPump.p += effect.power || 0;
          inst.tempPump.t += effect.toughness || 0;
        }
        break;
      }
      case 'pumpAll': {
        for (const inst of this.battlefield(controller)) {
          if (isCreatureCard(this.card(inst.uid))) {
            inst.tempPump.p += effect.power || 0;
            inst.tempPump.t += effect.toughness || 0;
          }
        }
        break;
      }
      case 'token': {
        for (let i = 0; i < (Number(effect.n) || 1); i += 1) {
          await this.createToken(controller, effect);
        }
        break;
      }
      case 'discard': {
        if (effect.who === 'eachOpponent') {
          for (const player of this.state.players) if (player.id !== controller && !player.lost) await this.discardCards(player.id, effect.n, { prompt: sourceName });
        } else if (effect.who === 'eachPlayer') {
          for (const player of this.state.players) if (!player.lost) await this.discardCards(player.id, effect.n, { prompt: sourceName });
        } else {
          const pid = this.targetPlayerId(controller, effect.who, resolved);
          if (pid != null) await this.discardCards(pid, effect.n, { prompt: sourceName });
        }
        break;
      }
      case 'mill': {
        if (effect.who === 'eachOpponent') {
          for (const player of this.state.players) if (player.id !== controller && !player.lost) this.millCards(player.id, amount);
        } else if (effect.who === 'eachPlayer') {
          for (const player of this.state.players) if (!player.lost) this.millCards(player.id, amount);
        } else {
          const pid = this.targetPlayerId(controller, effect.who, resolved);
          if (pid != null) this.millCards(pid, amount);
        }
        break;
      }
      case 'scry': {
        if (this.interact.scry) await this.interact.scry({ player: controller, count: amount, title: `${sourceName}: Scry ${amount}` });
        break;
      }
      case 'surveil': {
        if (this.interact.surveil) await this.interact.surveil({ player: controller, count: amount, title: `${sourceName}: Surveil ${amount}` });
        break;
      }
      case 'tap': {
        if (resolved?.kind === 'card') resolved.inst.tapped = true;
        break;
      }
      case 'untap': {
        if (resolved?.kind === 'card') resolved.inst.tapped = false;
        break;
      }
      case 'addMana': {
        let colors = effect.colors || [];
        if (effect.any && this.interact.chooseOption) {
          const choice = await this.interact.chooseOption({
            title: `${sourceName}: Add mana`,
            prompt: 'Choose a color.',
            options: ['W', 'U', 'B', 'R', 'G'].map((c) => ({ label: c, value: c })),
          });
          colors = [choice || 'C'];
        }
        this.addMana(controller, colors);
        this.log(`${this.state.players[controller].name} added ${colors.join('')} mana.`, { player: controller });
        break;
      }
      case 'tutor': {
        const player = this.state.players[controller];
        const library = this.library(controller);
        const type = effect.type;
        const filter = (inst) => {
          const card = this.card(inst.uid);
          const line = cardType(card).toLowerCase();
          if (type === 'any') return true;
          if (type === 'basic land') return /basic.*land|land/i.test(line) && /basic/i.test(line);
          if (type === 'land') return /land/.test(line);
          return line.includes(type);
        };
        const candidates = library.filter(filter);
        let chosen = null;
        if (this.interact.chooseLibraryCard) {
          chosen = await this.interact.chooseLibraryCard({
            player: controller,
            cards: candidates,
            title: `${sourceName}: Search your library`,
            prompt: `Choose ${effect.n > 1 ? `up to ${effect.n}` : 'a'} ${type === 'any' ? 'card' : type} card.`,
            max: effect.n || 1,
          });
        }
        if (chosen?.length) {
          for (const id of chosen) {
            this.removeFromZone(id);
            const inst = this.inst(id);
            if (effect.destination === 'battlefield') {
              inst.zone = 'battlefield';
              player.battlefield.push(id);
              inst.enteredTurn = this.state.turn;
              await this.fireEnterEvents(id);
            } else {
              inst.zone = 'hand';
              player.hand.push(id);
            }
          }
        }
        shuffle(player.library);
        this.log(`${player.name} searched their library.`, { player: controller });
        break;
      }
      case 'fight': {
        const a = resolved?.kind === 'card' ? resolved.inst : null;
        const b = resolved2?.kind === 'card' ? resolved2.inst : null;
        if (a && b) {
          const aPower = this.getPower(a.uid);
          const bPower = this.getPower(b.uid);
          this.dealDamageToCreature(a.uid, b.uid, aPower, { deathtouch: this.hasKeyword(a.uid, 'deathtouch') });
          this.dealDamageToCreature(b.uid, a.uid, bPower, { deathtouch: this.hasKeyword(b.uid, 'deathtouch') });
          if (this.hasKeyword(a.uid, 'lifelink')) this.adjustLife(a.controller, bPower);
          if (this.hasKeyword(b.uid, 'lifelink')) this.adjustLife(b.controller, aPower);
        }
        break;
      }
      case 'keyword': {
        if (resolved?.kind === 'card') {
          for (const kw of effect.keywords || []) resolved.inst.tempKeywords.push(kw.toLowerCase());
        }
        break;
      }
      case 'cantBlock': {
        if (resolved?.kind === 'card') resolved.inst.tempFlags.cantBlock = true;
        break;
      }
      case 'cantAttack': {
        if (resolved?.kind === 'card') resolved.inst.tempFlags.cantAttack = true;
        break;
      }
      case 'raise': {
        const player = this.state.players[controller];
        const graveyard = this.cardsIn(controller, 'graveyard').filter((inst) => {
          const card = this.card(inst.uid);
          if (!card) return false;
          if (effect.target === 'creature') return isCreatureCard(card);
          return true;
        });
        if (graveyard.length) {
          let chosen = null;
          if (this.interact.chooseLibraryCard) {
            chosen = await this.interact.chooseLibraryCard({
              player: controller,
              cards: graveyard,
              title: `${sourceName}: Return from graveyard`,
              prompt: 'Choose a card to return.',
              max: 1,
            });
          }
          if (chosen?.[0]) {
            this.removeFromZone(chosen[0]);
            const inst = this.inst(chosen[0]);
            if (effect.destination === 'battlefield') {
              inst.zone = 'battlefield';
              player.battlefield.push(chosen[0]);
              inst.enteredTurn = this.state.turn;
              await this.fireEnterEvents(chosen[0]);
            } else {
              inst.zone = 'hand';
              player.hand.push(chosen[0]);
            }
          }
        }
        break;
      }
      case 'topLibrary': {
        if (resolved?.kind === 'card') this.putOnTop(resolved.inst.uid);
        break;
      }
      case 'prevent': {
        const pid = this.targetPlayerId(controller, effect.who || 'you', resolved);
        if (pid != null) this.state.players[pid].prevent = (this.state.players[pid].prevent || 0) + amount;
        break;
      }
      case 'manual': {
        this.log(`Manual effect: ${effect.text}`, { player: controller, type: 'manual' });
        break;
      }
      default:
        this.log(`Unhandled effect: ${effect.k}`, { type: 'manual' });
    }
  }

  async createToken(pid, spec) {
    const colors = spec.colors?.length ? spec.colors : ['C'];
    const colorNames = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };
    const isCreature = spec.power != null && spec.toughness != null && spec.types !== 'Artifact — Treasure';
    const typeLine = spec.special === 'treasure'
      ? 'Artifact — Treasure'
      : `${colors.map((c) => colorNames[c]).join(' ')} ${spec.types || 'Token'}${isCreature ? ' Creature' : ''}`;
    const key = `token:${spec.name}:${spec.power}:${spec.toughness}:${colors.join('')}:${spec.types}`;
    const card = this.state.cards[key] || {
      key,
      name: spec.name || 'Token',
      set: '',
      collector_number: '',
      mana_cost: '',
      cmc: 0,
      type_line: typeLine,
      oracle_text: spec.special === 'treasure' ? '{T}, Sacrifice this token: Add one mana of any color.' : '',
      colors,
      color_identity: colors,
      power: spec.power ?? null,
      toughness: spec.toughness ?? null,
      loyalty: null,
      image_small: '',
      image_normal: '',
      image_large: '',
      art_crop: '',
      produced_mana: spec.special === 'treasure' ? ['W', 'U', 'B', 'R', 'G'] : [],
      produces: spec.special === 'treasure' ? ['W', 'U', 'B', 'R', 'G'] : [],
      keywords: spec.keywords || [],
      layout: 'token',
      isToken: true,
    };
    this.state.cards[key] = card;
    const inst = this.createInstance(pid, card, 'battlefield', {
      isToken: true,
      token: spec,
      enteredTurn: this.state.turn,
    });
    this.log(`${this.state.players[pid].name} created ${spec.name || 'a token'}.`, { player: pid, type: 'token' });
    if (isCreature) await this.fireCreatureEntered(inst.uid, pid);
    this.notify();
    return inst;
  }

  addCounters(uidValue, counter, amount = 1, { silent = false } = {}) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    inst.counters[counter] = (inst.counters[counter] || 0) + amount;
    if (!silent) {
      this.log(`${this.card(uidValue)?.name || 'Permanent'} got ${amount > 0 ? '+' : ''}${amount} ${counter} counter${Math.abs(amount) === 1 ? '' : 's'}.`, { type: 'counter' });
      this.notify();
    }
  }

  adjustLife(pid, delta) {
    const player = this.state.players[pid];
    if (!player || player.lost) return;
    player.life += delta;
    if (delta > 0) {
      this.log(`${player.name} gained ${delta} life (${player.life}).`, { player: pid, type: 'life' });
      this.fireLifegainTriggers(pid);
    } else if (delta < 0) {
      this.log(`${player.name} lost ${Math.abs(delta)} life (${player.life}).`, { player: pid, type: 'life' });
    }
    if (player.life <= 0) this.lose(pid, 'life total reached 0');
    this.checkWin();
  }

  dealDamageToPlayer(sourceUid, pid, amount, { commander = false } = {}) {
    if (!amount || !this.state.players[pid] || this.state.players[pid].lost) return;
    const player = this.state.players[pid];
    let damage = amount;
    if (player.prevent > 0) {
      const prevented = Math.min(player.prevent, damage);
      player.prevent -= prevented;
      damage -= prevented;
    }
    if (damage <= 0) return;
    player.life -= damage;
    this.log(`${player.name} took ${damage} damage (${player.life} life).`, { player: pid, type: 'damage' });
    if (commander && sourceUid) {
      const source = this.inst(sourceUid);
      if (source) {
        player.commanderDamage = player.commanderDamage || {};
        player.commanderDamage[source.owner] = (player.commanderDamage[source.owner] || 0) + damage;
        if (player.commanderDamage[source.owner] >= 21) this.lose(pid, '21 commander damage');
      }
    }
    if (player.life <= 0) this.lose(pid, 'life total reached 0');
    this.checkWin();
  }

  dealDamageToCreature(sourceUid, targetUid, amount, { deathtouch = false } = {}) {
    const inst = this.inst(targetUid);
    if (!inst || amount <= 0) return;
    inst.damage += amount;
    if (deathtouch) inst.deathtouchMarked = true;
    const toughness = this.getToughness(targetUid);
    if (inst.damage >= toughness || inst.deathtouchMarked) this.destroyPermanent(targetUid);
    else {
      const card = this.card(targetUid);
      this.log(`${card?.name || 'Creature'} took ${amount} damage (${inst.damage}/${toughness}).`, { type: 'damage' });
    }
  }

  destroyPermanent(uidValue, { exile = false } = {}) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    const card = this.card(uidValue);
    if (!card) return;
    if (this.hasKeyword(uidValue, 'indestructible')) {
      this.log(`${card.name} is indestructible.`, { type: 'keyword' });
      return;
    }
    const owner = inst.owner;
    const controller = inst.controller;
    const destination = inst.commander ? 'command' : exile ? 'exile' : 'graveyard';
    this.moveCard(uidValue, destination, { pid: owner, silent: true });
    this.log(`${card.name} ${destination === 'command' ? 'returned to the command zone' : `was put into ${destination}`}.`, { type: 'destroy' });
    this.fireDiesTriggers(uidValue, card, owner, controller);
    this.checkWin();
    this.notify();
  }

  exilePermanent(uidValue) {
    this.destroyPermanent(uidValue, { exile: true });
  }

  lose(pid, reason) {
    const player = this.state.players[pid];
    if (!player || player.lost) return;
    player.lost = true;
    this.log(`${player.name} loses — ${reason}.`, { player: pid, type: 'lose' });
    const alive = this.state.players.filter((p) => !p.lost);
    if (alive.length <= 1) {
      this.state.winner = alive[0]?.id ?? null;
      if (alive[0]) this.log(`${alive[0].name} wins the game!`, { player: alive[0].id, type: 'win' });
    }
    this.checkWin();
  }

  checkWin() {
    for (const player of this.state.players) {
      if (player.lost) continue;
      if (player.life <= 0) this.lose(player.id, 'life total reached 0');
      if (Object.values(player.commanderDamage || {}).some((damage) => damage >= 21)) this.lose(player.id, '21 commander damage');
    }
    const alive = this.state.players.filter((p) => !p.lost);
    if (alive.length === 1 && !this.state.winner) {
      this.state.winner = alive[0].id;
      this.log(`${alive[0].name} wins the game!`, { player: alive[0].id, type: 'win' });
    }
  }

  isSummoningSick(inst) {
    return isCreatureCard(this.card(inst.uid)) && inst.enteredTurn === this.state.turn && !this.hasKeyword(inst.uid, 'haste');
  }

  hasKeyword(uidValue, keyword) {
    const inst = this.inst(uidValue);
    if (!inst) return false;
    const kw = keyword.toLowerCase();
    const card = this.card(uidValue);
    if (!card) return false;
    const rules = analyzeCard(card);
    if (rules.keywords.includes(kw)) return true;
    if (inst.tempKeywords.includes(kw)) return true;
    if (kw === 'indestructible' && rules.statics?.indestructible) return true;
    for (const permanent of this.battlefield(inst.controller)) {
      if (permanent.uid === uidValue) continue;
      const sourceRules = analyzeCard(this.card(permanent.uid));
      for (const grant of sourceRules.statics.keywordGrants || []) {
        if (grant.keywords.includes(kw)) {
          if (grant.scope === 'you' && permanent.controller === inst.controller && isCreatureCard(card)) return true;
        }
      }
      for (const attachment of permanent.attachments || []) {
        const attachedCard = this.card(attachment);
        const attachedRules = analyzeCard(attachedCard);
        if (attachedRules.statics?.equipKeywords?.includes(kw) || attachedRules.statics?.auraKeywords?.includes(kw)) return true;
      }
    }
    return false;
  }

  getPower(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst) return 0;
    const card = this.card(uidValue);
    let power = parsePower(card?.power);
    power += inst.counters['+1/+1'] || 0;
    power -= inst.counters['-1/-1'] || 0;
    power += inst.tempPump?.p || 0;
    for (const permanent of this.battlefield()) {
      const rules = analyzeCard(this.card(permanent.uid));
      for (const anthem of rules.statics.anthem || []) {
        if (permanent.controller === inst.controller) {
          if (anthem.scope === 'all' || (anthem.scope === 'other' && permanent.uid !== uidValue)) power += anthem.n;
        }
      }
      for (const debuff of rules.statics.opponentDebuff || []) {
        if (permanent.controller !== inst.controller) power -= debuff.n;
      }
    }
    for (const attachment of inst.attachments || []) {
      const attachedRules = analyzeCard(this.card(attachment));
      const bonus = attachedRules.statics.auraBonus || attachedRules.statics.equipBonus;
      if (bonus) power += bonus.n;
    }
    return Math.max(0, power);
  }

  getToughness(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst) return 0;
    const card = this.card(uidValue);
    let toughness = parsePower(card?.toughness);
    toughness += inst.counters['+1/+1'] || 0;
    toughness -= inst.counters['-1/-1'] || 0;
    toughness += inst.tempPump?.t || 0;
    for (const permanent of this.battlefield()) {
      const rules = analyzeCard(this.card(permanent.uid));
      for (const anthem of rules.statics.anthem || []) {
        if (permanent.controller === inst.controller) {
          if (anthem.scope === 'all' || (anthem.scope === 'other' && permanent.uid !== uidValue)) toughness += anthem.t;
        }
      }
      for (const debuff of rules.statics.opponentDebuff || []) {
        if (permanent.controller !== inst.controller) toughness -= debuff.t;
      }
    }
    for (const attachment of inst.attachments || []) {
      const attachedRules = analyzeCard(this.card(attachment));
      const bonus = attachedRules.statics.auraBonus || attachedRules.statics.equipBonus;
      if (bonus) toughness += bonus.t;
    }
    return Math.max(0, toughness);
  }

  canAttack(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst || inst.zone !== 'battlefield' || inst.tapped) return false;
    const card = this.card(uidValue);
    if (!isCreatureCard(card)) return false;
    if (this.state.combat?.step !== 'declare') return false;
    if (inst.controller !== this.state.active) return false;
    const rules = analyzeCard(card);
    if (rules.statics.cantAttack || inst.tempFlags.cantAttack) return false;
    if (this.isSummoningSick(inst)) return false;
    if (this.hasKeyword(uidValue, 'defender')) return false;
    return true;
  }

  canBlock(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst || inst.zone !== 'battlefield' || inst.tapped) return false;
    const card = this.card(uidValue);
    if (!isCreatureCard(card)) return false;
    const rules = analyzeCard(card);
    if (rules.statics.cantBlock || inst.tempFlags.cantBlock) return false;
    if (this.state.combat?.step !== 'blockers') return false;
    if (inst.controller !== this.state.combat.defender) return false;
    return true;
  }

  canBlockAttacker(blockerUid, attackerUid) {
    const blocker = this.inst(blockerUid);
    const attacker = this.inst(attackerUid);
    if (!blocker || !attacker) return false;
    if (!this.canBlock(blockerUid)) return false;
    if (this.hasKeyword(attackerUid, 'unblockable')) return false;
    const flying = this.hasKeyword(attackerUid, 'flying');
    if (flying && !this.hasKeyword(blockerUid, 'flying') && !this.hasKeyword(blockerUid, 'reach')) return false;
    return true;
  }

  beginCombat() {
    if (!['main1', 'main2'].includes(this.state.phase)) return;
    const defender = this.nextAlivePlayer(this.state.active);
    this.state.phase = 'combat';
    this.state.combat = {
      step: 'declare',
      attackers: [],
      defender,
      blocks: {},
      resolved: false,
    };
    this.log(`${this.activePlayer().name} begins combat.`, { player: this.state.active, type: 'combat' });
    this.notify();
  }

  setCombatDefender(pid) {
    const combat = this.state.combat;
    if (!combat || combat.step !== 'declare') return;
    if (this.state.players[pid] && !this.state.players[pid].lost && pid !== this.state.active) {
      combat.defender = pid;
      this.notify();
    }
  }

  async declareAttackers(uids, defender = null) {
    const combat = this.state.combat;
    if (!combat || combat.step !== 'declare') return { ok: false, reason: 'Not in the declare attackers step.' };
    const valid = uids.filter((id) => this.canAttack(id));
    if (!valid.length) {
      this.log(`${this.activePlayer().name} skips combat.`, { player: this.state.active, type: 'combat' });
      this.state.combat = null;
      this.state.phase = 'main2';
      this.notify();
      return { ok: true, skipped: true };
    }
    combat.attackers = valid;
    combat.defender = defender ?? this.nextAlivePlayer(this.state.active);
    combat.step = 'blockers';
    this.log(`${this.activePlayer().name} attacks ${this.state.players[combat.defender].name} with ${valid.length} creature${valid.length === 1 ? '' : 's'}.`, { player: this.state.active, type: 'combat' });
    for (const id of valid) await this.fireAttackTriggers(id);
    this.notify();
    return { ok: true };
  }

  assignBlocker(blockerUid, attackerUid) {
    const combat = this.state.combat;
    if (!combat || combat.step !== 'blockers') return;
    if (!this.canBlockAttacker(blockerUid, attackerUid)) return;
    for (const key of Object.keys(combat.blocks)) {
      if (key !== attackerUid) combat.blocks[key] = combat.blocks[key].filter((id) => id !== blockerUid);
    }
    const current = combat.blocks[attackerUid] || [];
    if (current.includes(blockerUid)) combat.blocks[attackerUid] = current.filter((id) => id !== blockerUid);
    else {
      if (this.hasKeyword(attackerUid, 'menace') && current.length >= 2) return;
      combat.blocks[attackerUid] = [...current, blockerUid];
    }
    this.notify();
  }

  clearBlockers() {
    if (this.state.combat) this.state.combat.blocks = {};
    this.notify();
  }

  async resolveCombat() {
    const combat = this.state.combat;
    if (!combat) return;
    if (combat.step === 'declare') {
      this.state.combat = null;
      this.state.phase = 'main2';
      this.notify();
      return;
    }
    const attackers = combat.attackers.map((id) => this.inst(id)).filter(Boolean);
    const defender = this.state.players[combat.defender];
    const damageEvents = [];
    const damageToPlayers = new Set();
    const lifelink = new Map();

    const hasFirst = (id) => this.hasKeyword(id, 'first strike') || this.hasKeyword(id, 'double strike');
    const hasDouble = (id) => this.hasKeyword(id, 'double strike');
    const hasDeathtouch = (id) => this.hasKeyword(id, 'deathtouch');

    const addDamage = (sourceUid, targetKind, targetId, amount) => {
      if (amount <= 0) return;
      damageEvents.push({ sourceUid, targetKind, targetId, amount });
    };

    const strikeRound = (round) => {
      for (const attacker of attackers) {
        if (attacker.zone !== 'battlefield' || attacker.damage >= this.getToughness(attacker.uid)) continue;
        const strikes = round === 1 ? hasFirst(attacker.uid) : (!hasFirst(attacker.uid) || hasDouble(attacker.uid));
        if (!strikes) continue;
        let blockers = (combat.blocks[attacker.uid] || [])
          .map((id) => this.inst(id))
          .filter((inst) => inst && inst.zone === 'battlefield' && inst.damage < this.getToughness(inst.uid) && this.canBlockAttacker(inst.uid, attacker.uid));
        if (this.hasKeyword(attacker.uid, 'menace') && blockers.length === 1) blockers = [];
        let power = this.getPower(attacker.uid);
        if (blockers.length) {
          for (const blocker of blockers) {
            if (power <= 0) break;
            const lethal = hasDeathtouch(attacker.uid) ? 1 : Math.max(1, this.getToughness(blocker.uid) - blocker.damage);
            const assigned = Math.min(power, lethal);
            addDamage(attacker.uid, 'creature', blocker.uid, assigned);
            power -= assigned;
          }
          if (this.hasKeyword(attacker.uid, 'trample') && power > 0) addDamage(attacker.uid, 'player', combat.defender, power);
        } else {
          addDamage(attacker.uid, 'player', combat.defender, power);
        }
      }
      for (const attacker of attackers) {
        const blockers = (combat.blocks[attacker.uid] || []).map((id) => this.inst(id)).filter((inst) => inst && inst.zone === 'battlefield');
        for (const blocker of blockers) {
          if (blocker.zone !== 'battlefield' || blocker.damage >= this.getToughness(blocker.uid)) continue;
          const strikes = round === 1 ? hasFirst(blocker.uid) : (!hasFirst(blocker.uid) || hasDouble(blocker.uid));
          if (!strikes) continue;
          addDamage(blocker.uid, 'creature', attacker.uid, this.getPower(blocker.uid));
        }
      }
      const dealt = [...damageEvents];
      damageEvents.length = 0;
      for (const event of dealt) {
        const source = this.inst(event.sourceUid);
        if (!source) continue;
        const deathtouch = hasDeathtouch(event.sourceUid);
        if (event.targetKind === 'player') {
          damageToPlayers.add(event.sourceUid);
          this.dealDamageToPlayer(event.sourceUid, event.targetId, event.amount, { commander: Boolean(source.commander) });
          if (hasDeathtouch(event.sourceUid)) {
            // Deathtouch to players is just damage.
          }
        } else {
          this.dealDamageToCreature(event.sourceUid, event.targetId, event.amount, { deathtouch });
        }
        if (this.hasKeyword(event.sourceUid, 'lifelink')) {
          lifelink.set(source.controller, (lifelink.get(source.controller) || 0) + event.amount);
        }
      }
      // State-based cleanup between strike rounds.
      for (const attacker of attackers) {
        if (attacker.zone === 'battlefield' && (attacker.damage >= this.getToughness(attacker.uid) || attacker.deathtouchMarked)) {
          this.destroyPermanent(attacker.uid);
        }
      }
      for (const list of Object.values(combat.blocks)) {
        for (const id of list) {
          const inst = this.inst(id);
          if (inst && inst.zone === 'battlefield' && (inst.damage >= this.getToughness(id) || inst.deathtouchMarked)) {
            this.destroyPermanent(id);
          }
        }
      }
    };

    strikeRound(1);
    strikeRound(2);

    for (const [pid, amount] of lifelink) this.adjustLife(pid, amount);

    for (const attacker of attackers) {
      if (attacker.zone === 'battlefield' && !this.hasKeyword(attacker.uid, 'vigilance')) attacker.tapped = true;
      if (damageToPlayers.has(attacker.uid)) await this.fireCombatDamageTriggers(attacker.uid);
    }

    this.log(`Combat resolved: ${attackers.length} attacker${attackers.length === 1 ? '' : 's'} against ${defender.name}.`, { player: this.state.active, type: 'combat' });
    this.state.combat = null;
    this.state.phase = 'main2';
    this.checkWin();
    this.notify();
  }

  nextAlivePlayer(from) {
    const count = this.state.players.length;
    for (let step = 1; step <= count; step += 1) {
      const candidate = (from + step) % count;
      if (!this.state.players[candidate].lost) return candidate;
    }
    return from;
  }

  async beginTurn({ first = false } = {}) {
    const player = this.activePlayer();
    if (!player || player.lost) {
      this.state.active = this.nextAlivePlayer(this.state.active);
      return this.beginTurn({ first });
    }
    this.state.phase = 'untap';
    this.state.combat = null;
    player.landsPlayed = 0;
    player.manaPool = emptyManaPool();
    player.prevent = 0;
    this.untapAll(player.id);
    this.log(`Turn ${this.state.turn} — ${player.name}.`, { player: player.id, type: 'turn' });
    this.state.phase = 'upkeep';
    await this.fireUpkeepTriggers(player.id);
    this.state.phase = 'draw';
    if (!first) this.drawCards(player.id, 1, { reason: 'turn draw' });
    this.state.phase = 'main1';
    this.state.firstTurnDone = true;
    this.notify();
  }

  async nextPhase() {
    if (this.state.stack.length) return { ok: false, reason: 'Resolve the stack first.' };
    if (this.state.winner != null) return { ok: false, reason: 'The game is over.' };
    switch (this.state.phase) {
      case 'main1':
        this.beginCombat();
        return { ok: true };
      case 'combat':
        if (this.state.combat?.step === 'blockers') {
          await this.resolveCombat();
        } else {
          this.state.combat = null;
          this.state.phase = 'main2';
          this.notify();
        }
        return { ok: true };
      case 'main2':
        return this.endTurn();
      default:
        return { ok: true };
    }
  }

  async endTurn() {
    if (this.state.winner != null) return { ok: false, reason: 'The game is over.' };
    if (this.state.stack.length) return { ok: false, reason: 'Resolve the stack first.' };
    const pid = this.state.active;
    this.state.phase = 'end';
    await this.fireEndTriggers(pid);
    const hand = this.hand(pid);
    if (hand.length > 7) await this.discardCards(pid, hand.length - 7, { prompt: 'Cleanup: discard down to seven cards' });
    for (const inst of this.allCards()) {
      inst.damage = 0;
      inst.deathtouchMarked = false;
      inst.tempPump = { p: 0, t: 0 };
      inst.tempKeywords = [];
      inst.tempFlags = {};
      inst.prevent = 0;
    }
    this.clearMana();
    const previous = this.state.active;
    let next = this.nextAlivePlayer(previous);
    if (next <= previous) this.state.round += 1;
    this.state.active = next;
    this.state.turn += 1;
    await this.beginTurn();
    return { ok: true };
  }

  mulliganPlayer() {
    if (!this.state.mulligan) return null;
    const index = this.state.mulligan.index;
    return this.state.players[this.state.mulligan.queue[index]];
  }

  mulliganRedraw() {
    const player = this.mulliganPlayer();
    if (!player) return;
    for (const id of [...player.hand]) this.putOnBottom(id, player.id);
    shuffle(player.library);
    this.drawCards(player.id, 7, { reason: 'mulligan', eliminate: false });
    player.mulligans += 1;
    this.log(`${player.name} took a mulligan (${player.mulligans}).`, { player: player.id });
    this.notify();
  }

  async mulliganKeep(bottom = []) {
    const mulligan = this.state.mulligan;
    if (!mulligan) return;
    const player = this.state.players[mulligan.queue[mulligan.index]];
    const needBottom = Math.min(player.mulligans, player.hand.length);
    if (needBottom > 0) {
      let chosen = bottom;
      if (!chosen?.length && this.interact.chooseCards) {
        chosen = await this.interact.chooseCards({
          cards: this.hand(player.id),
          min: needBottom,
          max: needBottom,
          title: `${player.name}: London mulligan`,
          prompt: `Put ${needBottom} card${needBottom === 1 ? '' : 's'} on the bottom of your library.`,
          controller: player.id,
        });
      }
      if (!chosen?.length) chosen = this.hand(player.id).slice(-needBottom).map((inst) => inst.uid);
      for (const id of chosen.slice(0, needBottom)) this.putOnBottom(id, player.id);
    }
    this.log(`${player.name} kept their opening hand.`, { player: player.id });
    mulligan.index += 1;
    if (mulligan.index >= mulligan.queue.length) {
      this.state.mulligan = null;
      this.state.started = true;
      this.state.active = 0;
      this.state.turn = 1;
      this.state.round = 1;
      await this.beginTurn({ first: true });
    }
    this.notify();
  }

  async manualMove(uidValue, zone, opts = {}) {
    const inst = this.inst(uidValue);
    if (!inst) return;
    const fromBattlefield = inst.zone === 'battlefield';
    this.moveCard(uidValue, zone, opts);
    const card = this.card(uidValue);
    this.log(`${this.state.players[inst.controller].name} moved ${card?.name || 'a card'} to ${zone}.`, { player: inst.controller, type: 'manual' });
    if (zone === 'battlefield') {
      inst.enteredTurn = this.state.turn;
      await this.fireEnterEvents(uidValue);
    }
    if (fromBattlefield && (zone === 'graveyard' || zone === 'exile')) {
      await this.fireDiesTriggers(uidValue, card, inst.owner, inst.controller);
    }
    this.checkWin();
    this.notify();
  }

  attach(uidValue, targetUid) {
    const inst = this.inst(uidValue);
    const target = this.inst(targetUid);
    if (!inst || !target) return;
    const card = this.card(uidValue);
    const rules = analyzeCard(card);
    if (!rules.isEquipment && !rules.isAura) return { ok: false, reason: 'That permanent cannot attach.' };
    if (inst.attachedTo) this.detachAll(inst);
    inst.attachedTo = targetUid;
    target.attachments.push(uidValue);
    this.log(`${card.name} attached to ${this.card(targetUid)?.name}.`, { type: 'attach' });
    this.notify();
    return { ok: true };
  }

  detachAll(inst) {
    if (!inst) return;
    if (inst.attachedTo) {
      const target = this.inst(inst.attachedTo);
      if (target) target.attachments = target.attachments.filter((id) => id !== inst.uid);
    }
    for (const attachmentId of [...inst.attachments]) {
      const attachment = this.inst(attachmentId);
      if (attachment) attachment.attachedTo = null;
    }
    inst.attachedTo = null;
    inst.attachments = [];
  }

  async activate(uidValue, abilityIndex = 0) {
    const inst = this.inst(uidValue);
    if (!inst || inst.zone !== 'battlefield') return { ok: false, reason: 'Permanent not on the battlefield.' };
    const card = this.card(uidValue);
    const rules = analyzeCard(card);
    const ability = rules.activated[abilityIndex];
    if (!ability) return { ok: false, reason: 'No activated ability.' };
    if (ability.cost?.tap && inst.tapped) return { ok: false, reason: 'Already tapped.' };
    if (ability.cost?.tap && isCreatureCard(card) && this.isSummoningSick(inst)) return { ok: false, reason: 'Summoning sick.' };
    const player = this.state.players[inst.controller];
    if (ability.cost?.sacrifice) {
      this.destroyPermanent(uidValue);
    }
    if (ability.cost?.life) this.adjustLife(inst.controller, -ability.cost.life);
    if (ability.cost?.discard) await this.discardCards(inst.controller, 1, { prompt: 'Discard a card to activate' });
    if (ability.cost?.mana) {
      const cost = parseCost(`{${ability.cost.mana}}`);
      const payment = this.findPayment(inst.controller, cost, 0);
      if (!payment) return { ok: false, reason: 'Not enough mana.' };
      payment.cost = cost;
      this.payCost(inst.controller, payment);
    }
    const reqs = requirementsFor(ability.effects);
    let targets = null;
    if (reqs.length) {
      targets = await this.interact.chooseTargets?.(reqs, {
        controller: inst.controller,
        sourceUid: uidValue,
        sourceName: card.name,
        title: `${card.name} — activate`,
      });
      if (!targets) return { ok: false, cancelled: true };
    }
    if (ability.cost?.tap) {
      inst.tapped = true;
      this.fireTappedTriggers(uidValue);
    }
    await this.applyEffects(inst.controller, uidValue, ability.effects, targets || [], 0, card.name);
    this.log(`${player.name} activated ${card.name}.`, { player: inst.controller, type: 'activate' });
    this.checkWin();
    this.notify();
    return { ok: true };
  }

  async useTreasure(uidValue) {
    const inst = this.inst(uidValue);
    if (!inst || inst.token?.special !== 'treasure') return;
    const color = await this.interact.chooseOption?.({
      title: 'Treasure',
      prompt: 'Choose a color of mana.',
      options: ['W', 'U', 'B', 'R', 'G'].map((c) => ({ label: c, value: c })),
    });
    if (!color) return;
    this.addMana(inst.controller, [color]);
    this.destroyPermanent(uidValue);
    this.log(`${this.state.players[inst.controller].name} sacrificed a Treasure for ${color} mana.`, { player: inst.controller });
    this.notify();
  }

  async scryCards(pid, count) {
    const player = this.state.players[pid];
    const n = Math.min(count, player.library.length);
    if (!n) return;
    if (this.interact.scry) {
      await this.interact.scry({ player: pid, count: n, title: `Scry ${n}` });
    } else {
      this.log(`${player.name} scried ${n}.`, { player: pid });
    }
    this.notify();
  }
}

export function createGameState(config) {
  const decks = config.players.map((configPlayer) => withAutoCommander(configPlayer.deck, config.carddb));
  const startingLife = config.startingLife === 'auto'
    ? (decks.some((deck) => (deck?.commander || []).length) ? 40 : 20)
    : Number(config.startingLife) || 20;
  const players = config.players.map((configPlayer, index) => {
    const deck = decks[index];
    return {
      id: index,
      name: configPlayer.name || `Player ${index + 1}`,
      life: startingLife,
      color: configPlayer.color || ['#d9b56d', '#7fb7e8', '#83c99a', '#e2776b'][index % 4],
      deckName: deck?.name || 'Demo Deck',
      deckColors: deck?.colors || [],
      mat: configPlayer.mat || 'mat-obsidian',
      sleeve: configPlayer.sleeve || 'sleeve-midnight',
      hand: [],
      library: [],
      battlefield: [],
      graveyard: [],
      exile: [],
      command: [],
      sideboard: [],
      manaPool: emptyManaPool(),
      landsPlayed: 0,
      mulligans: 0,
      lost: false,
      commanderTax: {},
      commanderDamage: {},
      prevent: 0,
      revealed: false,
      bot: Boolean(configPlayer.bot),
    };
  });
  const state = {
    version: 1,
    mode: 'custom',
    createdAt: Date.now(),
    players,
    cards: {},
    instances: {},
    active: 0,
    turn: 1,
    round: 1,
    phase: 'mulligan',
    stack: [],
    log: [],
    combat: null,
    winner: null,
    mulligan: { index: 0, queue: players.map((p) => p.id) },
    settings: {
      autoTap: config.settings?.autoTap !== false,
      revealHands: Boolean(config.settings?.revealHands),
      passDevice: Boolean(config.settings?.passDevice),
      autoResolve: Boolean(config.settings?.autoResolve),
      sound: config.settings?.sound !== false,
    },
    started: false,
  };
  const game = new Game(state, {});
  for (let index = 0; index < players.length; index += 1) {
    const deck = decks[index];
    const mainCards = deckCardList(deck, config.carddb);
    for (const entry of mainCards) game.createInstance(index, entry.card, 'library');
    for (const entry of commanderCardList(deck, config.carddb)) {
      game.createInstance(index, entry.card, 'command', { commander: true });
    }
    shuffle(players[index].library);
    const opening = game.drawCards(index, 7, { reason: 'opening hand', eliminate: false });
    if (opening.length < 7) {
      game.log(`${players[index].name} starts with only ${opening.length} card${opening.length === 1 ? '' : 's'} — that deck needs more cards.`, { player: index, type: 'system' });
    }
  }
  game.log('Opening hands dealt. Mulligan phase begins.', { type: 'system' });
  return state;
}

export async function createDemoState(carddb) {
  const config = {
    players: [
      { name: 'You', deck: getDemoDeck('crimson-rush'), mat: 'mat-obsidian', sleeve: 'sleeve-midnight', color: '#e2776b' },
      { name: 'Rival', deck: getDemoDeck('verdant-pact'), mat: 'mat-grove', sleeve: 'sleeve-verdant', color: '#83c99a' },
    ],
    startingLife: 40,
    settings: { autoTap: true, revealHands: false },
    carddb,
  };
  const state = createGameState(config);
  state.mulligan = null;
  state.started = true;
  state.mode = 'demo';
  state.turn = 3;
  state.round = 2;
  state.active = 0;
  state.phase = 'main1';
  state.stack = [];
  state.log = [];
  state.winner = null;
  const game = new Game(state, {});
  // Clear the randomly dealt opening hands so the demo board is deterministic.
  for (const player of state.players) {
    for (const id of [...player.hand]) game.putOnBottom(id, player.id);
    shuffle(player.library);
  }
  const find = (pid, name) => state.players[pid].library.find((candidate) => state.cards[state.instances[candidate].cardKey]?.name === name);
  const put = (pid, name, zone, opts = {}) => {
    const id = find(pid, name);
    if (!id) return null;
    game.removeFromZone(id);
    const inst = state.instances[id];
    inst.zone = zone;
    state.players[pid][zone].push(id);
    if (zone === 'battlefield') {
      inst.enteredTurn = 1;
      inst.tapped = Boolean(opts.tapped);
    }
    return id;
  };
  // Pre-arrange a readable mid-game board.
  for (let i = 0; i < 3; i += 1) put(0, 'Mountain', 'battlefield', { tapped: i === 0 });
  put(0, 'Goblin Piker', 'battlefield');
  put(0, 'Monastery Swiftspear', 'battlefield');
  put(0, 'Lightning Bolt', 'hand');
  put(0, 'Shock', 'hand');
  put(0, 'Raging Goblin', 'hand');
  put(0, 'Mountain', 'hand');
  put(0, 'Goblin Piker', 'hand');
  put(0, 'Lightning Bolt', 'graveyard');

  for (let i = 0; i < 3; i += 1) put(1, 'Forest', 'battlefield');
  put(1, 'Grizzly Bears', 'battlefield');
  put(1, 'Llanowar Elves', 'battlefield');
  put(1, 'Giant Growth', 'hand');
  put(1, 'Prey Upon', 'hand');
  put(1, 'Centaur Courser', 'hand');
  put(1, 'Forest', 'hand');
  put(1, 'Grizzly Bears', 'hand');

  state.players[0].landsPlayed = 0;
  state.players[1].life = 38;
  game.log('A commander demo match is in progress. It is your third turn.', { type: 'system' });
  game.log('Rival is at 38 life with a Grizzly Bears and Llanowar Elves in play.', { type: 'system' });
  game.log('Tap lands to pay for spells. Click any card to see its actions.', { type: 'system' });
  game.notify();
  return state;
}
