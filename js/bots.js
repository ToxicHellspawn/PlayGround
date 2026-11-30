// Offline bot seats: turn planning, combat, mulligans, and automatic choices.

import { UI } from './ui.js';
import { analyzeCard, requirementsFor, targetSpecFor } from './effects.js';
import { PHASE_LABELS } from './engine.js';
import { icon } from './icons.js';
import { esc, isCreatureCard, isLandCard } from './util.js';

const BOT_DELAYS = { fast: 260, normal: 680, slow: 1250 };

function playerIsBot(state, pid) {
  return Boolean(state?.players?.[pid]?.bot);
}

function landValue(game, inst) {
  const card = game.card(inst.uid);
  const rules = analyzeCard(card);
  return (rules.entersTapped ? 0 : 2) + (card?.produces?.length || 1);
}

function cardValue(game, inst, { keepLands = false, handLandCount = 0 } = {}) {
  const card = game.card(inst.uid);
  if (!card) return 0;
  const rules = analyzeCard(card);
  let score = Number(card.cmc) || 0;
  if (isLandCard(card)) {
    if (keepLands) return 30;
    return handLandCount > 4 ? 1 : 11;
  }
  if (isCreatureCard(card)) score += 4 + (Number.parseInt(card.power, 10) || 0) + (Number.parseInt(card.toughness, 10) || 0);
  if (rules.spell.some((effect) => ['damage', 'destroy', 'exile', 'bounce'].includes(effect.k))) score += 7;
  if (rules.spell.some((effect) => ['draw', 'tutor', 'token'].includes(effect.k))) score += 3;
  if (rules.spell.some((effect) => ['counter'].includes(effect.k) && effect.target !== 'spell')) score += 1;
  if (rules.manual) score -= 1;
  return score;
}

function botCandidates(game, req, controller) {
  const state = game.state;
  const cards = [];
  const players = [];
  const stack = [];
  if (!req) return { cards, players, stack };

  if (req.type === 'player' || req.type === 'opponent' || req.type === 'any') {
    for (const player of state.players) {
      if (player.lost) continue;
      if (req.type === 'opponent' && player.id === controller) continue;
      players.push(player.id);
    }
  }
  if (req.type === 'spell') {
    for (const item of state.stack) {
      if (item.kind === 'spell' && item.controller !== controller) stack.push(item.id);
    }
    return { cards, players, stack };
  }

  for (const player of state.players) {
    for (const id of player.battlefield || []) {
      const inst = game.inst(id);
      const card = game.card(id);
      if (!inst || !card) continue;
      const line = String(card.type_line || '');
      if (req.type === 'creature' && !isCreatureCard(card)) continue;
      if (req.type === 'permanent' && !(isCreatureCard(card) || /artifact|enchantment|planeswalker|battle|land/i.test(line))) continue;
      if (req.type === 'any' && !(isCreatureCard(card) || /planeswalker|battle/i.test(line))) continue;
      if (req.filter === 'attacking' && !state.combat?.attackers?.includes(id)) continue;
      if (req.filter === 'blocking' && !Object.values(state.combat?.blocks || {}).some((list) => list.includes(id))) continue;
      if (req.filter === 'flying' && !game.hasKeyword(id, 'flying')) continue;
      if (req.filter === 'nonland' && isLandCard(card)) continue;
      if (req.filter === 'artifact' && !/artifact/i.test(line)) continue;
      if (req.filter === 'enchantment' && !/enchantment/i.test(line)) continue;
      if (req.filter === 'land' && !isLandCard(card)) continue;
      if (req.filter === 'planeswalker' && !/planeswalker/i.test(line)) continue;
      if (req.controller === 'you' && inst.controller !== controller) continue;
      if (req.controller === 'opponent' && inst.controller === controller) continue;
      if (inst.controller !== controller && (game.hasKeyword(id, 'hexproof') || game.hasKeyword(id, 'shroud'))) continue;
      cards.push(inst);
    }
  }
  return { cards, players, stack };
}

function bestOwnCreature(game, controller) {
  return game.battlefield(controller)
    .filter((inst) => isCreatureCard(game.card(inst.uid)))
    .sort((a, b) => (game.getPower(b.uid) + game.getToughness(b.uid)) - (game.getPower(a.uid) + game.getToughness(a.uid)))[0] || null;
}

function bestOpponentCreature(game, controller) {
  return game.battlefield()
    .filter((inst) => inst.controller !== controller && isCreatureCard(game.card(inst.uid)))
    .sort((a, b) => (game.getPower(b.uid) + game.getToughness(b.uid)) - (game.getPower(a.uid) + game.getToughness(a.uid)))[0] || null;
}

function lowestLifeOpponent(game, controller) {
  return game.state.players
    .filter((player) => !player.lost && player.id !== controller)
    .sort((a, b) => a.life - b.life)[0] || null;
}

function botTargetFor(game, req, controller, effect = {}) {
  const candidates = botCandidates(game, req, controller);
  const kind = effect.k;
  const harmful = ['damage', 'destroy', 'exile', 'bounce', 'loseLife', 'discard', 'tap', 'cantAttack', 'cantBlock'].includes(kind)
    || (kind === 'counter' && effect.target === 'spell');
  const beneficial = ['pump', 'keyword', 'prevent', 'gainLife', 'draw', 'counter'].includes(kind)
    && !(kind === 'counter' && effect.target === 'spell');

  if (req.type === 'spell') {
    const id = candidates.stack[candidates.stack.length - 1];
    return id ? { kind: 'stack', id } : null;
  }

  if (harmful) {
    if (req.type === 'player' || req.type === 'opponent') {
      const player = lowestLifeOpponent(game, controller);
      return player ? { kind: 'player', id: player.id } : null;
    }
    const enemy = candidates.cards
      .filter((inst) => inst.controller !== controller)
      .sort((a, b) => (game.getPower(b.uid) + game.getToughness(b.uid)) - (game.getPower(a.uid) + game.getToughness(a.uid)))[0];
    if (enemy) return { kind: 'card', uid: enemy.uid };
    if (req.type === 'any' && candidates.players.length) {
      const player = lowestLifeOpponent(game, controller);
      return player ? { kind: 'player', id: player.id } : null;
    }
    // Never aim removal at our own permanents just to satisfy a requirement.
    return null;
  }

  if (beneficial || req.controller === 'you') {
    if (req.type === 'player') return { kind: 'player', id: controller };
    const own = candidates.cards
      .filter((inst) => inst.controller === controller)
      .sort((a, b) => (game.getPower(b.uid) + game.getToughness(b.uid)) - (game.getPower(a.uid) + game.getToughness(a.uid)))[0];
    if (own) return { kind: 'card', uid: own.uid };
    if (req.type === 'any') return { kind: 'player', id: controller };
  }

  const anyCard = candidates.cards[0];
  if (anyCard) return { kind: 'card', uid: anyCard.uid };
  if (candidates.players.length) return { kind: 'player', id: candidates.players[0] };
  return null;
}

function botTargetsForEffects(game, effects, controller) {
  const targets = [];
  for (const effect of effects || []) {
    if (effect.k === 'fight' && effect.targets) {
      const own = bestOwnCreature(game, controller);
      const enemy = bestOpponentCreature(game, controller);
      if (!own || !enemy) return null;
      targets.push({ kind: 'card', uid: own.uid }, { kind: 'card', uid: enemy.uid });
      continue;
    }
    if (effect.target && !['self', 'allYourCreatures'].includes(effect.target)) {
      const target = botTargetFor(game, targetSpecFor(effect.target), controller, effect);
      if (!target) return null;
      targets.push(target);
      continue;
    }
    if (effect.who === 'targetPlayer' || effect.who === 'targetOpponent') {
      const req = targetSpecFor(effect.who === 'targetOpponent' ? 'opponent' : 'player');
      const target = botTargetFor(game, req, controller, effect);
      if (!target) return null;
      targets.push(target);
    }
  }
  return targets;
}

function botCardPlan(game, inst, controller) {
  const card = game.card(inst.uid);
  if (!card) return null;
  const rules = analyzeCard(card);
  const effects = rules.spell || [];
  const ownCreatures = game.battlefield(controller).filter((permanent) => isCreatureCard(game.card(permanent.uid))).length;
  const opponents = game.battlefield().filter((permanent) => permanent.controller !== controller && isCreatureCard(game.card(permanent.uid)));
  const removal = effects.some((effect) => ['damage', 'destroy', 'exile', 'bounce'].includes(effect.k));
  const draw = effects.some((effect) => ['draw', 'tutor', 'token'].includes(effect.k));
  const pump = effects.some((effect) => ['pump', 'pumpAll', 'keyword'].includes(effect.k));
  let score = (Number(card.cmc) || 0) * 0.1;
  if (isCreatureCard(card)) score += ownCreatures < 4 ? 12 : 5;
  if (removal) score += opponents.length ? 10 + Math.max(...opponents.map((permanent) => game.getPower(permanent.uid))) : 2;
  if (draw) score += 8;
  if (pump) score += 4;
  if (/planeswalker/i.test(card.type_line || '')) score += 8;
  if (inst.commander) score += 2;
  if (rules.manual) score -= 1;
  return { card, rules, effects, score };
}

Object.assign(UI.prototype, {
  isBotPlayer(pid = this.game?.state.active) {
    return playerIsBot(this.game?.state, pid);
  },

  renderBotHandDock(player) {
    const state = this.game.state;
    const paused = Boolean(state.settings?.botsPaused);
    const difficulty = player.botDifficulty || 'normal';
    return `
      <section class="hand-dock bot-dock" style="--pc:${player.color}">
        <div class="hand-head">
          <div class="hand-who">
            <span class="hand-avatar bot-avatar">${icon('bot', 18)}</span>
            <div><b>${esc(player.name)}</b><small>Bot · ${esc(player.deckName)} · ${player.life} life</small></div>
          </div>
          <div class="bot-status ${paused ? 'is-paused' : ''}"><span class="bot-thinking-dot"></span>${paused ? 'Paused' : 'Thinking…'}</div>
          <div class="hand-meta">
            <span>${icon('hand', 14)} ${player.hand.length} hidden</span>
            <span>${icon('library', 14)} ${player.library.length} library</span>
            <span>${icon('flag', 14)} Land ${player.landsPlayed}/${this.game.maxLands(player.id)}</span>
          </div>
          <div class="hand-buttons">
            <button class="btn btn-ghost btn-sm" data-action="${paused ? 'resume-bots' : 'pause-bots'}">${icon(paused ? 'play' : 'pause', 15)} ${paused ? 'Resume' : 'Pause'}</button>
          </div>
        </div>
        <div class="bot-dock-body">
          <div class="bot-dock-orb">${icon('sparkles', 28)}</div>
          <div class="bot-dock-copy">
            <b>${esc(player.name)} is playing offline.</b>
            <p>Bot hands stay hidden. Bots handle their own lands, spells, mulligans, attackers and blockers. You can pause them at any time.</p>
          </div>
          <div class="bot-dock-badges">
            <span>${icon('bot', 13)} ${difficulty === 'sharp' ? 'Sharp' : difficulty === 'casual' ? 'Casual' : 'Normal'}</span>
            <span>${icon('layers', 13)} ${state.stack.length ? 'Stack open' : PHASE_LABELS[state.phase] || 'Main'}</span>
          </div>
        </div>
      </section>`;
  },

  botDelay() {
    const speed = this.game?.state?.settings?.botSpeed || 'normal';
    return BOT_DELAYS[speed] || BOT_DELAYS.normal;
  },

  maybeRunBots(delay = null) {
    if (!this.game || this.screen !== 'game') return;
    const state = this.game.state;
    if (!state || state.winner != null) return;
    if (state.settings?.botsPaused) return;
    if (this.modalStack?.length) return;

    const mulliganPlayer = state.mulligan ? state.players[state.mulligan.queue[state.mulligan.index]] : null;
    const activeBot = Boolean(state.players[state.active]?.bot);
    const defenderBot = state.combat?.step === 'blockers' && Boolean(state.players[state.combat.defender]?.bot);
    const waitingForHumanDefender = activeBot
      && state.combat?.step === 'blockers'
      && !state.players[state.combat.defender]?.bot;
    const defenderNeedsBlocks = defenderBot && !state.combat?.botBlocksAssigned;
    if (!mulliganPlayer?.bot && !(activeBot && !waitingForHumanDefender) && !defenderNeedsBlocks) return;
    if (this._botTimer) return;

    const wait = delay ?? this.botDelay();
    this._botTimer = setTimeout(() => {
      this._botTimer = null;
      this.runBotStep();
    }, wait);
  },

  async runBotStep() {
    if (this._botBusy || !this.game || this.screen !== 'game') return;
    if (this.modalStack?.length || this.game.state.settings?.botsPaused) return;
    this._botBusy = true;
    let acted = false;
    try {
      const state = this.game.state;
      if (state.winner != null) {
        acted = false;
      } else if (state.mulligan) {
        acted = await this.botMulliganStep();
      } else if (state.combat?.step === 'blockers' && state.players[state.combat.defender]?.bot) {
        acted = await this.botBlockStep();
      } else if (state.players[state.active]?.bot) {
        acted = await this.botTurnStep();
      }
    } catch (error) {
      console.error('Bot action failed', error);
      this.game.state.settings.botsPaused = true;
      this.toast('A bot action failed, so bots were paused.', { type: 'error' });
    } finally {
      this._botBusy = false;
      if (acted) this.maybeRunBots();
      this.render();
      this.persist();
    }
  },

  async botMulliganStep() {
    const player = this.game.mulliganPlayer();
    if (!player?.bot) return false;
    const hand = this.game.hand(player.id);
    const lands = hand.filter((inst) => isLandCard(this.game.card(inst.uid))).length;
    const cheap = hand.filter((inst) => {
      const card = this.game.card(inst.uid);
      return card && !isLandCard(card) && (Number(card.cmc) || 0) <= 2;
    }).length;
    const shouldMulligan = player.mulligans < 2
      && (lands === 0 || lands >= 6 || (lands === 1 && cheap < 2));
    if (shouldMulligan) {
      this.game.mulliganRedraw();
      return true;
    }
    const needBottom = Math.min(player.mulligans, hand.length);
    const bottom = needBottom
      ? await this.botChooseCards({
        cards: hand,
        min: needBottom,
        max: needBottom,
        title: `${player.name}: London mulligan`,
        prompt: `Put ${needBottom} card${needBottom === 1 ? '' : 's'} on the bottom of your library.`,
        controller: player.id,
      })
      : [];
    await this.game.mulliganKeep(bottom || []);
    return true;
  },

  botTryPlayLand() {
    const player = this.game.activePlayer();
    if (!player || player.landsPlayed >= this.game.maxLands(player.id)) return false;
    const lands = this.game.hand(player.id).filter((inst) => isLandCard(this.game.card(inst.uid)));
    if (!lands.length) return false;
    const identity = new Set(player.deckColors || []);
    const scored = lands.map((inst) => {
      const colors = this.game.produceColors(inst);
      const fits = colors.some((color) => identity.has(color)) ? 4 : 0;
      return { inst, score: landValue(this.game, inst) + fits };
    }).sort((a, b) => b.score - a.score);
    const land = scored[0]?.inst;
    if (!land) return false;
    const result = this.game.playLand(land.uid);
    return Boolean(result?.ok);
  },

  botPrepareMana(pid, cost) {
    if (this.game.state.settings?.autoTap !== false) return;
    const player = this.game.state.players[pid];
    const pool = player.manaPool;
    const need = {
      W: cost.W, U: cost.U, B: cost.B, R: cost.R, G: cost.G,
      generic: cost.generic + (cost.X ? 2 : 0),
    };
    for (const source of this.game.manaSources(pid)) {
      const colors = this.game.produceColors(source);
      const color = ['W', 'U', 'B', 'R', 'G'].find((entry) => need[entry] > 0 && colors.includes(entry));
      if (color) {
        this.game.tapForMana(source.uid, color);
        need[color] -= 1;
      } else if (need.generic > 0) {
        const genericColor = colors[0];
        if (genericColor) {
          this.game.tapForMana(source.uid, genericColor);
          need.generic -= 1;
        }
      }
    }
    // Keep the local reference useful for future tuning; payment is recalculated by the engine.
    void pool;
  },

  async botTryCast() {
    const player = this.game.activePlayer();
    if (!player) return false;
    const hand = [...this.game.hand(player.id), ...this.game.cardsIn(player.id, 'command')];
    const candidates = [];
    for (const inst of hand) {
      const plan = botCardPlan(this.game, inst, player.id);
      if (!plan || isLandCard(plan.card)) continue;
      const cost = this.game.costFor(inst);
      const x = cost.X ? Math.min(3, Math.max(0, (Number(plan.card.cmc) || 0))) : 0;
      if (!this.game.findPayment(player.id, cost, x)) {
        this.botPrepareMana(player.id, cost);
        if (!this.game.findPayment(player.id, cost, x)) continue;
      }
      const reqs = requirementsFor(plan.effects);
      const targets = botTargetsForEffects(this.game, plan.effects, player.id);
      if (reqs.length && (!targets || targets.length !== reqs.length || targets.some((target) => !target))) continue;
      candidates.push({ inst, x, targets, score: plan.score });
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const candidate of candidates) {
      const result = await this.game.cast(candidate.inst.uid, { x: candidate.x, targets: candidate.targets });
      if (result?.ok) return true;
    }
    return false;
  },

  botChooseDefender() {
    const state = this.game.state;
    const opponents = state.players
      .filter((player) => !player.lost && player.id !== state.active)
      .sort((a, b) => a.life - b.life);
    return opponents[0]?.id ?? null;
  },

  async botDeclareAttackers() {
    const state = this.game.state;
    if (!state.combat || state.combat.step !== 'declare') return false;
    const defender = this.botChooseDefender();
    if (defender == null) return false;
    this.game.setCombatDefender(defender);
    let attackers = this.game.battlefield(state.active)
      .filter((inst) => this.game.canAttack(inst.uid) && this.game.getPower(inst.uid) > 0);
    const difficulty = state.players[state.active]?.botDifficulty || 'normal';
    if (difficulty === 'casual' && state.players[defender].life > 10) {
      const power = attackers.reduce((total, inst) => total + this.game.getPower(inst.uid), 0);
      if (power < 3) attackers = [];
    }
    await this.game.declareAttackers(attackers.map((inst) => inst.uid), defender);
    return true;
  },

  async botBlockStep() {
    const state = this.game.state;
    const combat = state.combat;
    if (!combat || combat.step !== 'blockers') return false;
    const defender = state.players[combat.defender];
    if (!defender?.bot) return false;
    let assigned = false;
    const available = this.game.battlefield(defender.id).filter((inst) => this.game.canBlock(inst.uid));
    const attackers = combat.attackers
      .map((id) => this.game.inst(id))
      .filter(Boolean)
      .sort((a, b) => this.game.getPower(b.uid) - this.game.getPower(a.uid));

    for (const attacker of attackers) {
      if ((combat.blocks[attacker.uid] || []).length) continue;
      const valid = available
        .filter((blocker) => this.game.canBlockAttacker(blocker.uid, attacker.uid))
        .sort((a, b) => {
          const aKills = this.game.getPower(a.uid) >= this.game.getToughness(attacker.uid) ? 1 : 0;
          const bKills = this.game.getPower(b.uid) >= this.game.getToughness(attacker.uid) ? 1 : 0;
          if (aKills !== bKills) return bKills - aKills;
          return this.game.getPower(a.uid) - this.game.getPower(b.uid);
        });
      const needed = this.game.hasKeyword(attacker.uid, 'menace') ? 2 : 1;
      const chosen = valid.slice(0, needed);
      for (const blocker of chosen) {
        this.game.assignBlocker(blocker.uid, attacker.uid);
        const index = available.indexOf(blocker);
        if (index >= 0) available.splice(index, 1);
        assigned = true;
      }
    }
    combat.botBlocksAssigned = true;
    if (state.players[state.active]?.bot) {
      await this.game.resolveCombat();
      return true;
    }
    return assigned;
  },

  async botTurnStep() {
    const state = this.game.state;
    if (state.stack.length) {
      await this.game.resolveTop();
      return true;
    }

    if (state.phase === 'main1' || state.phase === 'main2') {
      if (this.botTryPlayLand()) return true;
      if (await this.botTryCast()) return true;
      if (state.phase === 'main1') {
        this.game.beginCombat();
        return true;
      }
      await this.game.endTurn();
      return true;
    }

    if (state.phase === 'combat') {
      if (!state.combat) {
        this.game.beginCombat();
        return true;
      }
      if (state.combat.step === 'declare') return this.botDeclareAttackers();
      if (state.combat.step === 'blockers') {
        if (state.players[state.combat.defender]?.bot) return this.botBlockStep();
        return false;
      }
    }
    return false;
  },

  botChooseTargets(reqs, opts = {}) {
    const controller = opts.controller ?? this.game.state.active;
    if (opts.effects?.length) {
      const targets = botTargetsForEffects(this.game, opts.effects, controller);
      if (targets && targets.length === reqs.length) return Promise.resolve(targets);
    }
    const targets = [];
    for (const req of reqs || []) {
      const target = botTargetFor(this.game, req, controller, { k: 'damage' });
      if (!target) return Promise.resolve(null);
      targets.push(target);
    }
    return Promise.resolve(targets);
  },

  botChooseCards(opts = {}) {
    const cards = opts.cards || [];
    const min = Math.max(0, Number(opts.min) || 0);
    const max = Math.max(min, Number(opts.max) || min || cards.length);
    if (!cards.length || max <= 0) return Promise.resolve([]);
    const keepLands = /bottom|mulligan/i.test(`${opts.title || ''} ${opts.prompt || ''}`);
    const handLandCount = cards.filter((inst) => isLandCard(this.game.card(inst.uid))).length;
    const sorted = [...cards].sort((a, b) => cardValue(this.game, a, { keepLands, handLandCount }) - cardValue(this.game, b, { keepLands, handLandCount }));
    return Promise.resolve(sorted.slice(0, Math.min(max, Math.max(min, 1))).map((inst) => inst.uid));
  },

  botChooseNumber(opts = {}) {
    const min = Number.isFinite(Number(opts.min)) ? Number(opts.min) : 0;
    const max = Number.isFinite(Number(opts.max)) ? Number(opts.max) : 20;
    return Promise.resolve(Math.min(max, Math.max(min, 2)));
  },

  botChooseOption(opts = {}) {
    const options = opts.options || [];
    if (!options.length) return Promise.resolve(null);
    const first = options[0];
    return Promise.resolve(typeof first === 'string' ? first : first.value);
  },

  botChooseLibraryCard(opts = {}) {
    const cards = opts.cards || [];
    if (!cards.length) return Promise.resolve([]);
    const sorted = [...cards].sort((a, b) => cardValue(this.game, b) - cardValue(this.game, a));
    return Promise.resolve(sorted.slice(0, Math.max(1, Number(opts.max) || 1)).map((inst) => inst.uid));
  },

  botScry() {
    return Promise.resolve();
  },

  pauseBots() {
    if (!this.game) return;
    this.game.state.settings.botsPaused = true;
    this.render();
    this.persist();
  },

  resumeBots() {
    if (!this.game) return;
    this.game.state.settings.botsPaused = false;
    this.render();
    this.persist();
    this.maybeRunBots();
  },
});
