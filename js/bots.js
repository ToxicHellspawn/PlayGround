// Practice opponents: a small, deliberately readable heuristic AI.

import { UI } from './ui.js';
import { isCreatureCard, isLandCard, manaValue } from './util.js';

const PAUSE = 420;

function pause(ms = PAUSE) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cardOf(game, inst) {
  return inst ? game.card(inst.uid) : null;
}

Object.assign(UI.prototype, {
  botsPresent() {
    return Boolean(this.game?.state?.players?.some((player) => player.bot && !player.lost));
  },

  isBotPlayer(pid) {
    return Boolean(this.game?.state?.players?.[pid]?.bot);
  },

  botCanRun() {
    if (!this.game || this.screen !== 'game') return false;
    if (this.online?.active && !this.online.isHost) return false;
    return this.botsPresent();
  },

  scheduleBots(delay = PAUSE) {
    if (!this.botCanRun() || this._botTimer) return;
    this._botTimer = setTimeout(() => {
      this._botTimer = null;
      this.botStep();
    }, delay);
  },

  stopBots() {
    clearTimeout(this._botTimer);
    this._botTimer = null;
  },

  async botStep() {
    if (this._botBusy || !this.botCanRun()) return;
    this._botBusy = true;
    try {
      await this.botLoop();
    } catch (error) {
      console.error('[bot]', error);
    } finally {
      this._botBusy = false;
      if (this.botCanRun() && this.game?.state?.started && this.game.state.winner == null) {
        const state = this.game.state;
        const waitingForHuman = !state.mulligan && !state.players[state.active]?.bot;
        const humanBlocking = state.combat?.step === 'blockers' && !state.players[state.combat.defender]?.bot;
        if (!waitingForHuman && !humanBlocking) this.scheduleBots(260);
      }
    }
  },

  async botLoop() {
    const game = this.game;
    if (!game) return;
    let guard = 0;
    while (guard < 36) {
      guard += 1;
      const state = game.state;
      if (!state || state.winner != null) return;

      if (state.mulligan) {
        const player = game.mulliganPlayer();
        if (!player?.bot) return;
        await pause(520);
        const lands = player.hand.filter((uid) => isLandCard(game.card(uid))).length;
        if (lands < 2 && player.mulligans < 1 && player.hand.length > 4) {
          game.mulliganRedraw();
        } else {
          await game.mulliganKeep([]);
        }
        this.render();
        continue;
      }

      if (!state.started) return;
      const active = state.players[state.active];
      if (!active?.bot) return;

      if (state.stack.length) {
        await pause(300);
        await game.resolveAll();
        this.render();
        continue;
      }

      if (state.phase === 'main1' || state.phase === 'main2') {
        const land = this.botPickLand(active.id);
        if (land) {
          await game.playLand(land);
          await pause();
          this.render();
          continue;
        }
        const cast = await this.botCastSomething(active.id);
        if (cast) {
          await pause();
          this.render();
          continue;
        }
        if (state.phase === 'main1') {
          await pause(280);
          await game.beginCombat();
          await pause(280);
          this.render();
          continue;
        }
        await pause(380);
        await game.endTurn();
        this.render();
        this.persist();
        continue;
      }

      if (state.phase === 'combat') {
        if (state.combat?.step === 'declare') {
          const attackers = game.battlefield(active.id)
            .filter((inst) => game.canAttack(inst.uid) && game.getPower(inst.uid) > 0)
            .map((inst) => inst.uid);
          const defender = this.botPickDefender(active.id);
          await pause(300);
          await game.declareAttackers(attackers, defender);
          await pause(300);
          this.render();
          continue;
        }
        if (state.combat?.step === 'blockers') {
          const defender = state.players[state.combat.defender];
          if (defender?.bot) {
            this.botAssignBlocks(defender.id);
            await pause(360);
            await game.resolveCombat();
            this.render();
            continue;
          }
          return;
        }
        return;
      }
      return;
    }
  },

  botPickLand(pid) {
    const game = this.game;
    const player = game.state.players[pid];
    if (!player || player.landsPlayed >= game.maxLands(pid)) return null;
    if (game.state.stack.length) return null;
    const hand = game.hand(pid);
    const lands = hand.filter((inst) => isLandCard(game.card(inst.uid)));
    if (!lands.length) return null;
    const colors = new Map();
    for (const inst of hand) {
      const card = game.card(inst.uid);
      if (!card || isLandCard(card)) continue;
      for (const pip of (card.mana_cost || '').matchAll(/[WUBRG]/g)) colors.set(pip[0], (colors.get(pip[0]) || 0) + 1);
    }
    const score = (inst) => {
      const produced = game.produceColors(inst);
      return produced.reduce((total, color) => total + (colors.get(color) || 0), 0) * 2 + produced.length;
    };
    lands.sort((a, b) => score(b) - score(a));
    return lands[0].uid;
  },

  botPickDefender(pid) {
    const players = this.game.state.players.filter((player) => !player.lost && player.id !== pid);
    players.sort((a, b) => a.life - b.life);
    return players[0]?.id ?? null;
  },

  async botCastSomething(pid) {
    const game = this.game;
    const player = game.state.players[pid];
    if (!player) return false;
    const failed = this._botFailed || (this._botFailed = new Set());
    const hand = game.hand(pid)
      .map((inst) => ({ inst, card: game.card(inst.uid) }))
      .filter(({ card }) => card && !isLandCard(card))
      .filter(({ inst }) => !failed.has(`${game.state.turn}:${game.state.phase}:${inst.uid}`))
      .sort((a, b) => manaValue(a.card) - manaValue(b.card));
    for (const { inst, card } of hand) {
      const cost = game.costFor(inst);
      const payment = game.findPayment(pid, cost, 0);
      if (!payment) continue;
      if (card.mana_cost?.includes('X') && !payment) continue;
      const result = await game.cast(inst.uid, { x: 0 });
      if (result?.ok) {
        await pause(260);
        await game.resolveAll();
        return true;
      }
      if (result?.cancelled) {
        failed.add(`${game.state.turn}:${game.state.phase}:${inst.uid}`);
        return false;
      }
      failed.add(`${game.state.turn}:${game.state.phase}:${inst.uid}`);
    }
    return false;
  },

  botAssignBlocks(pid) {
    const game = this.game;
    const combat = game.state.combat;
    if (!combat || combat.step !== 'blockers') return;
    const available = game.battlefield(pid)
      .filter((inst) => game.canBlock(inst.uid))
      .sort((a, b) => game.getPower(a.uid) - game.getPower(b.uid));
    const used = new Set();
    for (const attackerUid of combat.attackers) {
      const attackerPower = game.getPower(attackerUid);
      const attackerToughness = game.getToughness(attackerUid);
      let best = null;
      for (const blocker of available) {
        if (used.has(blocker.uid)) continue;
        if (!game.canBlockAttacker(blocker.uid, attackerUid)) continue;
        const toughness = game.getToughness(blocker.uid);
        const power = game.getPower(blocker.uid);
        const survives = toughness > attackerPower;
        const trades = power >= attackerToughness;
        if (!survives && !trades) continue;
        if (!best || (survives && !best.survives)) best = { uid: blocker.uid, survives };
      }
      if (best) {
        used.add(best.uid);
        game.assignBlocker(best.uid, attackerUid);
      }
    }
  },

  botActor() {
    const state = this.game?.state;
    if (!state) return null;
    return state.active;
  },

  botTargetOptions(req) {
    const game = this.game;
    const state = game.state;
    const controller = this._botTargetController ?? state.active;
    if (!req) return { cards: [], players: [], stack: [] };
    const cards = [];
    const players = [];
    const stack = [];
    if (req.type === 'player' || req.type === 'opponent') {
      const opponents = state.players.filter((player) => !player.lost && player.id !== controller);
      opponents.sort((a, b) => a.life - b.life);
      if (req.type === 'opponent' || opponents.length) {
        for (const player of opponents) players.push(player.id);
      } else {
        players.push(controller);
      }
      return { cards, players, stack };
    }
    if (req.type === 'spell') {
      if (state.stack.length) stack.push(state.stack[state.stack.length - 1].id);
      return { cards, players, stack };
    }
    for (const inst of state.players.flatMap((player) => player.battlefield)) {
      const card = game.card(inst.uid);
      if (!card) continue;
      if (req.type === 'creature' && !isCreatureCard(card)) continue;
      if (req.type === 'permanent' && !(isCreatureCard(card) || /artifact|enchantment|planeswalker|battle|land/i.test(card.type_line))) continue;
      if (req.type === 'any' && !(isCreatureCard(card) || /planeswalker|battle/i.test(card.type_line))) continue;
      if (req.filter === 'attacking' && !state.combat?.attackers?.includes(inst.uid)) continue;
      if (req.filter === 'blocking' && !Object.values(state.combat?.blocks || {}).some((list) => list.includes(inst.uid))) continue;
      if (req.filter === 'flying' && !game.hasKeyword(inst.uid, 'flying')) continue;
      if (req.filter === 'nonland' && isLandCard(card)) continue;
      if (req.filter === 'artifact' && !/artifact/i.test(card.type_line)) continue;
      if (req.filter === 'enchantment' && !/enchantment/i.test(card.type_line)) continue;
      if (req.filter === 'land' && !isLandCard(card)) continue;
      if (req.filter === 'planeswalker' && !/planeswalker/i.test(card.type_line)) continue;
      if (req.controller === 'you' && inst.controller !== controller) continue;
      if (req.controller === 'opponent' && inst.controller === controller) continue;
      if (inst.controller !== controller && (game.hasKeyword(inst.uid, 'hexproof') || game.hasKeyword(inst.uid, 'shroud'))) continue;
      cards.push(inst);
    }
    const value = (inst) => game.getPower(inst.uid) * 2 + game.getToughness(inst.uid);
    if (req.controller === 'you') cards.sort((a, b) => value(b) - value(a));
    else cards.sort((a, b) => value(b) - value(a));
    return { cards, players, stack };
  },

  botChooseTargets(reqs, opts = {}) {
    if (!reqs?.length) return Promise.resolve([]);
    const controller = opts.controller ?? this.botActor();
    this._botTargetController = controller;
    const chosen = [];
    const used = new Set();
    for (const req of reqs) {
      const options = this.botTargetOptions(req);
      if (req.type === 'player' || req.type === 'opponent') {
        const pid = options.players[0];
        chosen.push({ kind: 'player', id: pid });
        continue;
      }
      if (req.type === 'spell') {
        const id = options.stack[0];
        if (id) chosen.push({ kind: 'stack', id });
        continue;
      }
      let card = options.cards.find((inst) => !used.has(inst.uid));
      if (!card && options.cards.length) card = options.cards[0];
      if (card) {
        used.add(card.uid);
        chosen.push({ kind: 'card', uid: card.uid });
      }
    }
    this._botTargetController = null;
    if (chosen.length < reqs.length) return Promise.resolve(null);
    return Promise.resolve(chosen);
  },

  botChooseCards(opts = {}) {
    const cards = opts.cards || [];
    const amount = Math.min(Number(opts.min || opts.max) || 1, cards.length);
    const ranked = cards.slice().sort((a, b) => {
      const ca = this.game.card(a.uid);
      const cb = this.game.card(b.uid);
      const la = isLandCard(ca) ? 1 : 0;
      const lb = isLandCard(cb) ? 1 : 0;
      if (la !== lb) return la - lb;
      return manaValue(cb) - manaValue(ca);
    });
    return Promise.resolve(ranked.slice(0, amount).map((inst) => inst.uid));
  },

  botChooseNumber(opts = {}) {
    return Promise.resolve(Number(opts.min) || 0);
  },

  botChooseOption(opts = {}) {
    const options = opts.options || [];
    return Promise.resolve(options[0]?.value ?? null);
  },

  botChooseLibraryCard(opts = {}) {
    const cards = opts.cards || [];
    const max = Math.max(1, Number(opts.max) || 1);
    return Promise.resolve(cards.slice(0, max).map((inst) => inst.uid));
  },

  botRearrange(opts = {}) {
    // The AI keeps scried/surveilled cards on top; no modal needed.
    const player = this.game?.state?.players?.[opts.player];
    if (player) this.game?.log?.(`${player.name} looked at the top of their library.`, { player: player.id });
    return Promise.resolve();
  },
});
