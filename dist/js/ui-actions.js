// Gameplay-facing UI methods (actions, piles, combat, target selection, menus).

import { UI } from './ui.js';
import { $, $$, clamp, esc, formatTime, isCreatureCard, isLandCard, manaPip, manaValue, renderMana } from './util.js';
import { icon } from './icons.js';
import {
  clearGameState, matById, matBackground, saveGameState, sleeveBackground, sleeveById,
} from './assets.js';
import { Game, PHASE_LABELS, createDemoState, createGameState } from './engine.js';
import { analyzeCard, effectsForCast, requirementsFor, summarizeEffects } from './effects.js';
import { deckStats, getDemoDeck, mainDeckCount, withAutoCommander } from './decks.js';

function cardTypeLine(card) {
  return esc(card?.type_line || '');
}

function effectList(card) {
  const rules = analyzeCard(card);
  const rows = [];
  if (rules.spell.length) rows.push({ label: 'Spell', value: summarizeEffects(rules.spell) });
  if (rules.kicker) rows.push({ label: rules.kicker.type === 'multi' ? 'Multikicker' : 'Kicker', value: `extra ${rules.kicker.cost}` });
  if (rules.kickedSpell.length) {
    const kickedSummary = summarizeEffects(rules.kickedSpell)
      || rules.kickedSpell.map((effect) => String(effect.text || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ')
      || 'enhanced effect';
    rows.push({ label: 'If kicked', value: kickedSummary });
  }
  if (rules.kickerCounters) {
    const spec = rules.kickerCounters;
    rows.push({ label: 'If kicked', value: `enters with ${spec.amount}${spec.perKick ? ' per kick' : ''} ${spec.type} counter${spec.amount === 1 && !spec.perKick ? '' : 's'}` });
  }
  for (const [type, triggers] of Object.entries(rules.triggers || {})) {
    for (const trigger of triggers) {
      const summary = summarizeEffects(trigger.effects);
      if (summary) rows.push({ label: type, value: summary });
    }
  }
  if (rules.activated.length) {
    for (const ability of rules.activated) {
      const summary = summarizeEffects(ability.effects);
      if (summary) rows.push({ label: ability.cost?.tap ? 'Tap ability' : 'Activated', value: summary });
    }
  }
  return rows;
}

function cardDetailHtml(card, inst = null, game = null) {
  if (!card) return '';
  const rules = analyzeCard(card);
  const effects = effectList(card);
  const pips = card.mana_cost ? renderMana(card.mana_cost) : '';
  const pt = card.power != null ? `${card.power}/${card.toughness}` : '';
  const colors = (card.color_identity || []).map((c) => manaPip(c)).join('');
  const mv = Number(card.cmc) || manaValue(card.mana_cost) || 0;
  return `
    <div class="card-detail">
      <div class="detail-top">
        <div class="detail-name">${esc(card.name)}</div>
        <div class="detail-cost">${pips || (inst?.commander ? '<span class="commander-badge">Commander</span>' : '')}</div>
      </div>
      <div class="detail-type">${cardTypeLine(card)} ${pt ? `<b>${esc(pt)}</b>` : ''} ${colors ? `<span class="detail-colors">${colors}</span>` : ''}</div>
      <div class="detail-facts">
        <span class="detail-fact"><small>Mana value</small><b>${esc(mv)}</b></span>
        ${pt ? `<span class="detail-fact"><small>Power / Toughness</small><b>${esc(pt)}</b></span>` : ''}
        ${card.loyalty != null ? `<span class="detail-fact"><small>Loyalty</small><b>${esc(card.loyalty)}</b></span>` : ''}
      </div>
      ${card.oracle_text ? `<div class="detail-text">${esc(card.oracle_text)}</div>` : ''}
      ${effects.length ? `<div class="detail-effects">${effects.map((row) => `<div><span>${esc(row.label)}</span><b>${esc(row.value)}</b></div>`).join('')}</div>` : ''}
      ${rules.manual ? `<div class="detail-manual">${icon('info', 14)} This card has a complex or modal effect. Use the manual controls (counters, move card, life) to resolve it.</div>` : ''}
      <div class="detail-set">${esc(card.set_name || card.set || '')}${card.collector_number ? ` · #${esc(card.collector_number)}` : ''}${card.rarity ? ` · ${esc(card.rarity)}` : ''}</div>
    </div>`;
}

Object.assign(UI.prototype, {
  // ---------------------------------------------------------------------------
  // Game lifecycle
  // ---------------------------------------------------------------------------

  async startDemo() {
    if (this._starting) return;
    this._starting = true;
    try {
      if (this.screen !== 'game') this.toast('Dealing a demo table…');
      const entries = [];
      for (const deck of [getDemoDeck('crimson-rush'), getDemoDeck('verdant-pact')]) entries.push(...deck.entries, ...deck.commander);
      const missing = entries.filter((entry) => !this.carddb.find(entry));
      if (missing.length) await this.carddb.fetchForEntries(missing, () => {});
      const state = await createDemoState(this.carddb);
      this.game = new Game(state, {
        onChange: () => this.onGameChange(),
        interact: this.interactionAdapter(),
      });
      this.screen = 'game';
      this.attackerSelection.clear();
      this.blockerSelection = null;
      this.targeting = null;
      this._winnerAnnounced = false;
      this.render();
      this.persist();
      this.sound('draw');
    } catch (error) {
      console.error(error);
      this.toast('Could not start the demo. Check the browser console.', { type: 'error' });
    } finally {
      this._starting = false;
    }
  },

  async startBotPractice() {
    if (this._starting) return;
    const demoIds = ['crimson-rush', 'verdant-pact', 'tidebound-court', 'radiant-choir'];
    this.setup.playerCount = 2;
    this.setup.players = Array.from({ length: 2 }, (_, index) => this.setup.players[index] || {
      name: ['You', 'Rival'][index],
      deckId: `demo:${demoIds[index]}`,
      deck: getDemoDeck(demoIds[index]),
      mat: ['mat-obsidian', 'mat-grove'][index],
      sleeve: ['sleeve-midnight', 'sleeve-verdant'][index],
      color: ['#e2776b', '#83c99a'][index],
      bot: index === 1,
    });
    this.setup.players[0].bot = false;
    this.setup.players[1].bot = true;
    this.setup.players[1].name = this.setup.players[1].name.replace(/\s*\(Bot\)$/i, '') || 'Rival';
    this.setup.settings.passDevice = false;
    this.saveSetup();
    await this.startCustomGame();
  },

  async startCustomGame() {
    if (this._starting) return;
    this._starting = true;
    try {
      const demoIds = ['crimson-rush', 'verdant-pact', 'tidebound-court', 'radiant-choir'];
      const repaired = [];
      this.setup.players = this.setup.players.map((player, index) => {
        const deck = withAutoCommander(player.deck, this.carddb);
        if (deck && mainDeckCount(deck) >= 7) return { ...player, deck };
        const fallback = getDemoDeck(demoIds[index % demoIds.length]);
        repaired.push(`${player.name || `Seat ${index + 1}`} (${deck?.name || 'no deck'})`);
        return {
          ...player,
          deck: withAutoCommander(fallback, this.carddb),
          deckId: `demo:${fallback.id}`,
          deckName: fallback.name,
        };
      });
      if (repaired.length) {
        this.saveSetup();
        this.toast(`Deck too small to deal an opening hand — using a demo deck for ${repaired.join(', ')}.`, { type: 'error' });
      }
      const players = this.setup.players.slice(0, this.setup.playerCount);
      if (players.some((player) => !player.deck)) {
        this.toast('Every seat needs a deck.', { type: 'error' });
        return;
      }
      const allEntries = players.flatMap((player) => [...(player.deck.entries || []), ...(player.deck.commander || [])]);
      const missing = allEntries.filter((entry) => !this.carddb.find(entry));
      if (missing.length) {
        await this.showFetchProgress(missing, 'Preparing your decks');
      }
      const onlineHost = Boolean(this.online?.inLobby && this.online?.session?.isHost);
      const state = createGameState({
        players,
        startingLife: this.setup.startingLife,
        settings: this.setup.settings,
        carddb: this.carddb,
      });
      this.game = new Game(state, {
        onChange: () => this.onGameChange(),
        interact: this.interactionAdapter(),
      });
      this.screen = 'game';
      this.attackerSelection.clear();
      this.blockerSelection = null;
      this.targeting = null;
      this._winnerAnnounced = false;
      if (onlineHost) {
        this.online.active = true;
        this.online.inLobby = false;
        this.online.isHost = true;
        this.online.seat = 0;
        this.online.started = true;
        this.online.lastRev = 1;
        this.localSeat = 0;
        this.online.startingHost = false;
        if (this.online.session) this.online.session.rev = 1;
        this.online.session?.start(state);
      }
      this.render();
      this.persist();
      this.sound('draw');
      this.scheduleBots?.(900);
    } catch (error) {
      console.error(error);
      this.toast('Could not start the game. Check the browser console.', { type: 'error' });
    } finally {
      this._starting = false;
    }
  },

  async continueGame() {
    try {
      const state = this.savedState;
      if (!state) return;
      if (state.winner != null || (!state.started && state.players.filter((player) => !player.lost).length < 2)) {
        await clearGameState().catch(() => {});
        this.savedState = null;
        this.screen = 'setup';
        this.render();
        this.toast('That saved game is already over — set up a fresh table.', { type: 'error' });
        return;
      }
      for (const card of Object.values(state.cards || {})) this.carddb.put(card, false);
      this.game = new Game(state, {
        onChange: () => this.onGameChange(),
        interact: this.interactionAdapter(),
      });
      this.game.state.settings ||= { autoTap: true, revealHands: false, passDevice: false, autoResolve: false, sound: true };
      this.screen = 'game';
      this.attackerSelection.clear();
      this.blockerSelection = null;
      this.targeting = null;
      this.render();
      this.toast('Saved game restored.');
    } catch (error) {
      console.error(error);
      this.toast('That saved game could not be restored.', { type: 'error' });
    }
  },

  async newGame() {
    this.closeAllModals();
    this.savedState = null;
    clearGameState().catch(() => {});
    this.screen = 'setup';
    this.game = null;
    this.render();
  },

  persist() {
    if (!this.game) return;
    clearTimeout(this._persistTimer);
    if (this.game.state.winner != null) {
      this.savedState = null;
      clearGameState().catch(() => {});
      return;
    }
    this._persistTimer = setTimeout(() => {
      if (!this.game || this.game.state.winner != null) return;
      saveGameState(this.game.state).catch(() => {});
    }, 350);
  },

  async saveNow() {
    if (!this.game || this.game.state.winner != null) return;
    await saveGameState(this.game.state);
    this.toast('Game saved.', { type: 'success' });
  },

  setPlayerCount(count) {
    const previous = this.setup.players;
    const demoIds = ['crimson-rush', 'verdant-pact', 'tidebound-court', 'radiant-choir'];
    this.setup.playerCount = count;
    this.setup.players = Array.from({ length: count }, (_, index) => previous[index] || {
      name: ['You', 'Rival', 'Mira', 'Kael'][index],
      deckId: `demo:${demoIds[index]}`,
      deck: getDemoDeck(demoIds[index]),
      mat: ['mat-obsidian', 'mat-grove', 'mat-tide', 'mat-ivory'][index],
      sleeve: ['sleeve-midnight', 'sleeve-verdant', 'sleeve-azure', 'sleeve-ivory'][index],
      color: ['#e2776b', '#83c99a', '#7fb7e8', '#d9b56d'][index],
      bot: false,
    });
    this.saveSetup();
    this.render();
  },

  adjustLife(pid, delta) {
    if (!this.game) return;
    if (this.online?.active && pid !== this.localSeat) {
      this.toast('You can only adjust your own life total online.', { type: 'error' });
      return;
    }
    this.game.adjustLife(pid, delta);
    this.persist();
    this.render();
  },

  async nextPhase() {
    if (!this.game) return;
    if (this.requireLocalTurn?.('pass priority') === false) return;
    const result = await this.game.nextPhase();
    if (!result?.ok) this.toast(result?.reason || 'That action is not available.', { type: 'error' });
    this.attackerSelection.clear();
    this.blockerSelection = null;
    this.render();
    this.persist();
  },

  async endTurn() {
    if (!this.game) return;
    if (this.requireLocalTurn?.('end your turn') === false) return;
    const result = await this.game.endTurn();
    if (!result?.ok) {
      this.toast(result?.reason || 'You cannot end the turn right now.', { type: 'error' });
      return;
    }
    this.attackerSelection.clear();
    this.blockerSelection = null;
    this.render();
    this.persist();
    this.sound('click');
    if (this.game.state.settings.passDevice && this.game.state.winner == null) {
      const next = this.game.state.players[this.game.state.active];
      this.openPassDevice(next);
    }
  },

  async resolveStack() {
    if (!this.game) return;
    if (this.requireLocalTurn?.('resolve the stack') === false) return;
    const result = await this.game.resolveTop();
    if (!result?.ok) this.toast(result?.reason || 'Nothing to resolve.', { type: 'error' });
    else this.sound('play');
    this.render();
    this.persist();
  },

  async resolveAll() {
    if (!this.game) return;
    if (this.requireLocalTurn?.('resolve the stack') === false) return;
    await this.game.resolveAll();
    this.render();
    this.persist();
  },

  async mulliganKeep() {
    if (!this.game) return;
    if (this.localCanAct && !this.localCanAct()) return;
    const player = this.game.mulliganPlayer();
    if (!player) return;
    let bottom = [];
    if (player.mulligans > 0) {
      bottom = await this.chooseCards({
        cards: this.game.hand(player.id),
        min: player.mulligans,
        max: player.mulligans,
        title: `${player.name}: London mulligan`,
        prompt: `Choose ${player.mulligans} card${player.mulligans === 1 ? '' : 's'} to put on the bottom of your library.`,
        controller: player.id,
      });
      if (!bottom) return;
    }
    await this.game.mulliganKeep(bottom);
    this.render();
    this.persist();
  },

  toggleAttacker(uid) {
    if (this.attackerSelection.has(uid)) this.attackerSelection.delete(uid);
    else this.attackerSelection.add(uid);
    this.render();
  },

  async declareAttackers() {
    if (!this.game) return;
    if (this.requireLocalTurn?.('declare attackers') === false) return;
    const result = await this.game.declareAttackers([...this.attackerSelection], this.game.state.combat?.defender);
    if (!result?.ok) this.toast(result?.reason || 'Cannot declare attackers.', { type: 'error' });
    this.attackerSelection.clear();
    this.render();
    this.persist();
  },

  async resolveCombat() {
    if (!this.game) return;
    if (this.requireLocalTurn?.('resolve combat') === false) return;
    await this.game.resolveCombat();
    this.blockerSelection = null;
    this.attackerSelection.clear();
    this.render();
    this.persist();
    this.sound('combat');
  },

  handleCardClick(uid, event) {
    if (!this.game) return;
    if (this.targeting) {
      const req = this.currentTargetRequirement();
      const valid = this.validTargets(req);
      if (valid.cards.has(uid)) this.pickTarget({ kind: 'card', uid });
      else this.toast(`That is not a valid ${req?.label || 'target'}.`, { type: 'error' });
      return;
    }
    const state = this.game.state;
    if (state.combat) {
      if (state.combat.step === 'declare' && this.game.canAttack(uid)) {
        this.toggleAttacker(uid);
        return;
      }
      if (state.combat.step === 'blockers') {
        if (this.game.canBlock(uid)) {
          this.blockerSelection = this.blockerSelection === uid ? null : uid;
          this.render();
          return;
        }
        if (state.combat.attackers.includes(uid) && this.blockerSelection) {
          this.game.assignBlocker(this.blockerSelection, uid);
          this.blockerSelection = null;
          this.render();
          return;
        }
      }
    }
    this.openCardActions(uid);
  },

  pickTarget(target) {
    if (!this.targeting) return;
    const req = this.currentTargetRequirement();
    const valid = this.validTargets(req);
    const ok = target.kind === 'card' ? valid.cards.has(target.uid)
      : target.kind === 'player' ? valid.players.has(target.id)
        : target.kind === 'stack' ? valid.stack.has(target.id) : false;
    if (!ok) {
      this.toast(`Choose ${req?.label || 'a valid target'}.`, { type: 'error' });
      return;
    }
    this.targeting.chosen.push(target);
    this.targeting.index += 1;
    if (this.targeting.index >= this.targeting.reqs.length) {
      const { resolve, chosen } = this.targeting;
      this.targeting = null;
      this.render();
      resolve?.(chosen);
      return;
    }
    this.render();
  },

  cancelTargeting() {
    if (!this.targeting) return;
    const resolve = this.targeting.resolve;
    this.targeting = null;
    this.render();
    resolve?.(null);
  },

  // ---------------------------------------------------------------------------
  // Card actions
  // ---------------------------------------------------------------------------

  async openCardActions(uid) {
    if (!this.game) return;
    const inst = this.game.inst(uid);
    if (!inst) return;
    const card = this.game.card(uid);
    if (!card) return;
    const state = this.game.state;
    const zone = inst.zone;
    const rules = analyzeCard(card);
    const actions = [];
    const online = Boolean(this.online?.active);
    const mine = !online || inst.owner === this.localSeat || inst.controller === this.localSeat;
    const add = (label, iconName, fn, opts = {}) => {
      if (online && !mine && !/^View/.test(label)) return;
      actions.push({ label, icon: iconName, fn, ...opts });
    };

    if (zone === 'hand' || zone === 'command') {
      if (isLandCard(card) && inst.controller === state.active) {
        add('Play land', 'flag', () => this.playLand(uid), { primary: true });
      } else if (!isLandCard(card)) {
        add(inst.commander ? 'Cast commander' : 'Cast', 'play', () => this.openCastModal(uid), { primary: true });
      }
      add('View card', 'eye', () => {});
      if (zone === 'hand') add('Discard to graveyard', 'trash', () => this.moveManual(uid, 'graveyard'));
    } else if (zone === 'battlefield') {
      add(inst.tapped ? 'Untap' : 'Tap', 'tap', () => {
        inst.tapped = !inst.tapped;
        if (inst.tapped) this.game.fireTappedTriggers(uid);
        this.game.notify();
        this.render();
        this.persist();
      });
      if (state.combat?.step === 'declare' && this.game.canAttack(uid)) {
        add(this.attackerSelection.has(uid) ? 'Deselect attacker' : 'Select attacker', 'sword', () => this.toggleAttacker(uid));
      }
      if (state.combat?.step === 'blockers' && this.game.canBlock(uid)) {
        add(this.blockerSelection === uid ? 'Deselect blocker' : 'Select blocker', 'shield', () => {
          this.blockerSelection = this.blockerSelection === uid ? null : uid;
          this.render();
        });
      }
      if (inst.token?.special === 'treasure') {
        add('Sacrifice for mana', 'sparkles', () => this.game.useTreasure(uid));
      }
      for (let index = 0; index < rules.activated.length; index += 1) {
        const ability = rules.activated[index];
        const summary = summarizeEffects(ability.effects) || 'activate';
        add(`${ability.cost?.tap ? 'Tap' : 'Activate'}: ${summary}`, 'sparkles', () => this.activateAbility(uid, index));
      }
      if (rules.isEquipment || rules.isAura) {
        add('Attach to creature', 'attach', () => this.openAttachModal(uid));
        if (inst.attachedTo) add('Detach', 'close', () => {
          this.game.detachAll(inst);
          this.game.notify();
          this.render();
          this.persist();
        });
      }
      add('Add / remove counters', 'plus', () => this.openCounterModal(uid));
      add('Move to hand', 'hand', () => this.moveManual(uid, 'hand', { pid: inst.owner }));
      add('Move to graveyard', 'graveyard', () => this.moveManual(uid, 'graveyard', { pid: inst.owner }));
      add('Move to exile', 'exile', () => this.moveManual(uid, 'exile', { pid: inst.owner }));
      add('Put on top of library', 'library', () => this.moveManual(uid, 'library', { pid: inst.owner, index: 0 }));
      add('Put on bottom of library', 'library', () => this.moveManual(uid, 'library', { pid: inst.owner }));
      add('View card', 'eye', () => {});
    } else if (zone === 'graveyard' || zone === 'exile') {
      add('Move to hand', 'hand', () => this.moveManual(uid, 'hand', { pid: inst.owner }));
      add('Move to battlefield', 'flag', () => this.moveManual(uid, 'battlefield', { pid: inst.controller }));
      add('Put on top of library', 'library', () => this.moveManual(uid, 'library', { pid: inst.owner, index: 0 }));
      add('View card', 'eye', () => {});
    } else if (zone === 'library') {
      add('View card', 'eye', () => {});
    } else if (zone === 'stack') {
      add('View card', 'eye', () => {});
    }

    const preview = `<div class="action-preview">${this.renderCard(inst, { context: 'preview', preview: true })}</div>`;
    const actionHtml = actions.map((action, index) => `
      <button class="action-row ${action.primary ? 'is-primary' : ''}" data-card-action="${index}">
        <span class="action-icon">${icon(action.icon || 'chevron', 17)}</span>
        <span>${esc(action.label)}</span>
        ${action.primary ? `<span class="action-arrow">${icon('chevron', 15)}</span>` : ''}
      </button>`).join('');
    const body = `
      <div class="card-action-layout">
        ${preview}
        <div class="card-action-info">
          ${cardDetailHtml(card, inst, this.game)}
          <div class="card-action-list">${actionHtml}</div>
        </div>
      </div>`;
    const modal = this.openModal({
      title: card.name,
      body,
      size: 'wide',
      className: 'card-action-modal',
      kind: 'card-actions',
    });
    modal.el.querySelectorAll('[data-card-action]').forEach((button) => {
      button.addEventListener('click', async () => {
        const action = actions[Number(button.dataset.cardAction)];
        if (!action) return;
        modal.close();
        try {
          await action.fn();
        } catch (error) {
          console.error(error);
          this.toast('That action could not be completed.', { type: 'error' });
        }
      });
    });
  },

  async playLand(uid) {
    if (!this.game) return;
    if (this.requireLocalTurn?.('play a land') === false) return;
    const result = await this.game.playLand(uid);
    if (!result?.ok) {
      this.toast(result?.reason || 'That land cannot be played.', { type: 'error' });
      return;
    }
    this.sound('play');
    this.render();
    this.persist();
  },

  openCastModal(uid) {
    if (!this.game) return;
    if (this.requireLocalTurn?.('cast a spell') === false) return;
    const inst = this.game.inst(uid);
    const card = this.game.card(uid);
    if (!inst || !card) return;
    const state = this.game.state;
    const rules = analyzeCard(card);
    const isInstant = /\binstant\b/i.test(card.type_line || '');
    const hasFlash = rules.keywords.includes('flash');
    const active = state.active;
    const timing = isInstant || hasFlash || (inst.controller === active && ['main1', 'main2'].includes(state.phase) && !state.stack.length);
    const kicker = rules.kicker;
    const maxKicks = kicker ? (kicker.type === 'multi' ? 20 : 1) : 0;
    let kicks = 0;

    const kickerRow = () => {
      if (!kicker) return '';
      const extra = kicker.type === 'multi' ? ' each' : '';
      if (kicker.type === 'multi') {
        return `
          <div class="cast-kicker">
            <div class="kicker-label">Multikicker ${renderMana(kicker.cost)}<span>${extra}</span></div>
            <div class="kicker-stepper">
              <button class="icon-btn" data-kick-delta="-1" ${kicks <= 0 ? 'disabled' : ''} title="Kick one fewer time" aria-label="Kick one fewer time">${icon('minus', 15)}</button>
              <b>${kicks}</b>
              <button class="icon-btn" data-kick-delta="1" ${kicks >= maxKicks ? 'disabled' : ''} title="Kick one more time" aria-label="Kick one more time">${icon('plus', 15)}</button>
            </div>
          </div>`;
      }
      return `
        <label class="cast-kicker kicker-toggle">
          <span class="kicker-label">Kick ${renderMana(kicker.cost)}</span>
          <input type="checkbox" data-kick-toggle ${kicks > 0 ? 'checked' : ''}>
        </label>`;
    };

    const renderBody = () => {
      const cost = this.game.costFor(inst, kicks);
      const costDisplay = this.game.costDisplay(inst, kicks);
      const payment = this.game.findPayment(inst.controller, cost, 0);
      const reqs = requirementsFor(effectsForCast(rules, kicks));
      const kickedNote = kicks > 1 ? ` (kicked ${kicks} times)` : kicks === 1 ? ' (kicked)' : '';
      return `
      <div class="cast-layout">
        <div class="action-preview">${this.renderCard(inst, { context: 'preview', preview: true })}</div>
        <div class="cast-info">
          ${cardDetailHtml(card, inst, this.game)}
          <div class="cast-cost-row"><span>Cost</span><b>${costDisplay ? renderMana(costDisplay) : 'Free'}</b></div>
          ${kickerRow()}
          <div class="cast-status ${timing ? 'is-ok' : 'is-bad'}">
            ${icon(timing ? 'check' : 'alert', 15)}
            ${timing ? (reqs.length ? `Choose ${reqs.length} target${reqs.length === 1 ? '' : 's'} when you cast.` : 'Ready to cast.') : 'You cannot cast this right now.'}
          </div>
          <div class="cast-status ${payment ? 'is-ok' : 'is-bad'}">
            ${icon(payment ? 'check' : 'alert', 15)}
            ${payment ? `Mana available${payment.plan.length ? ` · auto-tap ${payment.plan.length} source${payment.plan.length === 1 ? '' : 's'}` : ''}.` : 'Not enough mana. Tap lands or enable auto-tap.'}
          </div>
          ${inst.commander ? `<div class="cast-tax">${icon('crown', 14)} Commander tax: +{${state.players[inst.controller].commanderTax?.[card.key] || 0}} generic.</div>` : ''}
          <div class="cast-actions">
            <button class="btn btn-primary" data-cast="1" ${timing && payment ? '' : 'disabled'}>${icon('play', 16)} Cast ${esc(card.name)}${kickedNote}</button>
            <button class="btn btn-ghost" data-cancel="1">Cancel</button>
          </div>
        </div>
      </div>`;
    };

    const modal = this.openModal({ title: `Cast ${card.name}`, body: renderBody(), size: 'wide', kind: 'cast' });

    const bind = () => {
      modal.el.querySelector('[data-cast]')?.addEventListener('click', async () => {
        modal.close();
        const result = await this.game.cast(uid, { kickerCount: kicks, kicked: kicks > 0 });
        if (!result?.ok) {
          if (!result?.cancelled) this.toast(result?.reason || 'The spell could not be cast.', { type: 'error' });
        } else {
          this.sound('play');
        }
        this.render();
        this.persist();
      });
      modal.el.querySelector('[data-cancel]')?.addEventListener('click', () => modal.close());
      modal.el.querySelectorAll('[data-kick-delta]').forEach((button) => {
        button.addEventListener('click', () => {
          const next = Math.max(0, Math.min(maxKicks, kicks + Number(button.dataset.kickDelta)));
          if (next === kicks) return;
          kicks = next;
          refresh();
        });
      });
      modal.el.querySelector('[data-kick-toggle]')?.addEventListener('change', (event) => {
        kicks = event.target.checked ? 1 : 0;
        refresh();
      });
    };
    const refresh = () => {
      const bodyEl = modal.el.querySelector('.modal-body');
      if (bodyEl) bodyEl.innerHTML = renderBody();
      bind();
    };
    bind();
  },

  async moveManual(uid, zone, opts = {}) {
    if (!this.game) return;
    await this.game.manualMove(uid, zone, opts);
    this.render();
    this.persist();
  },

  async activateAbility(uid, index) {
    if (!this.game) return;
    if (this.requireLocalTurn?.('activate that ability') === false) return;
    const result = await this.game.activate(uid, index);
    if (!result?.ok && !result?.cancelled) this.toast(result?.reason || 'The ability could not be activated.', { type: 'error' });
    this.render();
    this.persist();
  },

  openCounterModal(uid) {
    if (!this.game) return;
    const inst = this.game.inst(uid);
    const card = this.game.card(uid);
    const current = Object.entries(inst?.counters || {}).filter(([, n]) => n).map(([k, n]) => `${k} ×${n}`).join(', ') || 'None';
    const body = `
      <div class="mini-form">
        <p class="form-note">${esc(card?.name)} currently has: <b>${esc(current)}</b></p>
        <label class="field"><span>Counter type</span>
          <select data-counter-type>
            <option value="+1/+1">+1/+1</option>
            <option value="-1/-1">-1/-1</option>
            <option value="loyalty">Loyalty</option>
            <option value="charge">Charge</option>
            <option value="quest">Quest</option>
            <option value="oil">Oil</option>
            <option value="stun">Stun</option>
          </select>
        </label>
        <label class="field"><span>Amount</span><input type="number" value="1" min="-20" max="20" data-counter-amount></label>
        <div class="modal-actions"><button class="btn btn-primary" data-add-counter>${icon('plus', 16)} Apply</button><button class="btn btn-ghost" data-close>Cancel</button></div>
      </div>`;
    const modal = this.openModal({ title: 'Counters', body, size: 'small', kind: 'counter' });
    modal.el.querySelector('[data-add-counter]')?.addEventListener('click', () => {
      const type = modal.el.querySelector('[data-counter-type]').value;
      const amount = Number(modal.el.querySelector('[data-counter-amount]').value) || 1;
      this.game.addCounters(uid, type, amount);
      this.game.notify();
      modal.close();
      this.render();
      this.persist();
    });
    modal.el.querySelector('[data-close]')?.addEventListener('click', () => modal.close());
  },

  openAttachModal(uid) {
    if (!this.game) return;
    const inst = this.game.inst(uid);
    const card = this.game.card(uid);
    const creatures = this.game.battlefield(inst.controller).filter((candidate) => isCreatureCard(this.game.card(candidate.uid)));
    const body = creatures.length ? `<div class="choice-grid attach-grid">${creatures.map((candidate) => `
      <button class="choice-card" data-attach-to="${candidate.uid}">
        <div class="choice-thumb">${this.renderCard(candidate, { context: 'pile' })}</div>
        <b>${esc(this.game.card(candidate.uid)?.name)}</b>
        <small>${this.game.getPower(candidate.uid)}/${this.game.getToughness(candidate.uid)}</small>
      </button>`).join('')}</div>` : '<p class="form-note">No creatures to attach to.</p>';
    const modal = this.openModal({ title: `Attach ${card?.name || 'permanent'}`, body, size: 'wide', kind: 'attach' });
    modal.el.querySelectorAll('[data-attach-to]').forEach((button) => {
      button.addEventListener('click', () => {
        this.game.attach(uid, button.dataset.attachTo);
        modal.close();
        this.render();
        this.persist();
      });
    });
  },

  openPassDevice(player) {
    const body = `<div class="pass-device"><div class="pass-rune">${icon('lock', 34)}</div><h3>Pass to ${esc(player.name)}</h3><p>Hand the device to ${esc(player.name)}. The next hand is hidden until they are ready.</p></div>`;
    const modal = this.openModal({
      title: 'Pass the device',
      body,
      size: 'small',
      dismissible: false,
      kind: 'pass',
      footer: `<button class="btn btn-primary" data-pass-ready>${icon('check', 16)} I'm ${esc(player.name)} — Ready</button>`,
    });
    modal.el.querySelector('[data-pass-ready]')?.addEventListener('click', () => modal.close());
  },

  // ---------------------------------------------------------------------------
  // Piles, stack, seat focus
  // ---------------------------------------------------------------------------

  openPile(pid, zone) {
    if (!this.game) return;
    const player = this.game.state.players[pid];
    if (!player) return;
    const cards = this.game.cardsIn(pid, zone);
    let body = '';
    if (zone === 'library') {
      body = `
        <div class="pile-library">
          <div class="library-stack">${icon('library', 52)}<b>${player.library.length}</b><span>cards</span></div>
          <p class="form-note">Library order is hidden. Use card effects to search, mill, or draw. You can shuffle manually if a card instructs you to.</p>
          <div class="modal-actions">
            <button class="btn btn-ghost" data-shuffle-library>${icon('shuffle', 16)} Shuffle library</button>
          </div>
        </div>`;
    } else if (zone === 'hand') {
      const hidden = Boolean(this.online?.active) && pid !== this.localSeat;
      body = hidden
        ? `<div class="pile-note">${icon('eye', 15)} ${esc(player.name)}'s hand stays hidden online. ${player.hand.length} card${player.hand.length === 1 ? '' : 's'} in hand.</div>
           <div class="hidden-hand-grid">${player.hand.map(() => `<span class="hidden-hand-card">${icon('logo', 20)}</span>`).join('')}</div>`
        : `
        <div class="pile-note">${icon('eye', 15)} Revealed for hotseat play. ${pid === this.game.state.active ? 'This is the active hand.' : 'Instants and flash cards can be cast from here in response.'}</div>
        ${cards.length ? `<div class="pile-grid">${cards.map((inst) => `<div class="pile-item">${this.renderCard(inst, { context: 'pile' })}</div>`).join('')}</div>` : '<p class="form-note">Empty hand.</p>'}`;
    } else {
      body = cards.length ? `<div class="pile-grid">${cards.map((inst) => `<div class="pile-item">${this.renderCard(inst, { context: 'pile' })}</div>`).join('')}</div>` : `<p class="form-note">${zoneLabel(zone)} is empty.</p>`;
    }
    const modal = this.openModal({
      title: `${player.name} · ${zoneLabel(zone)}`,
      body,
      size: 'wide',
      kind: 'pile',
    });
    modal.el.querySelector('[data-shuffle-library]')?.addEventListener('click', () => {
      if (this.online?.active && (pid !== this.localSeat || !this.localCanAct())) {
        this.toast('You can only shuffle your own library on your turn.', { type: 'error' });
        return;
      }
      const lib = this.game.state.players[pid].library;
      for (let i = lib.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [lib[i], lib[j]] = [lib[j], lib[i]];
      }
      this.game.log(`${player.name} shuffled their library.`, { player: pid });
      modal.close();
      this.render();
      this.persist();
    });
  },

  openSeatFocus(pid) {
    if (!this.game) return;
    const player = this.game.state.players[pid];
    if (!player) return;
    const battlefield = player.battlefield.map((id) => this.game.inst(id)).filter(Boolean);
    const lands = battlefield.filter((inst) => isLandCard(this.game.card(inst.uid)));
    const creatures = battlefield.filter((inst) => isCreatureCard(this.game.card(inst.uid)));
    const others = battlefield.filter((inst) => !isLandCard(this.game.card(inst.uid)) && !isCreatureCard(this.game.card(inst.uid)));
    const row = (title, cards) => `<div class="focus-row"><span>${title}</span><div class="focus-cards">${cards.length ? cards.map((inst) => this.renderCard(inst, { context: 'board' })).join('') : '<em>None</em>'}</div></div>`;
    const body = `
      <div class="focus-head" style="--pc:${player.color}">
        <div class="focus-avatar">${player.name.slice(0, 1).toUpperCase()}</div>
        <div><h3>${esc(player.name)}</h3><p>${esc(player.deckName)} · ${player.life} life · ${player.hand.length} in hand</p></div>
        <div class="focus-piles">
          ${['hand', 'library', 'graveyard', 'exile', 'command'].map((zone) => player[zone].length ? `<button class="btn btn-quiet btn-sm" data-focus-pile="${zone}">${zoneLabel(zone)} ${player[zone].length}</button>` : '').join('')}
        </div>
      </div>
      ${row('Lands', lands)}
      ${row('Creatures', creatures)}
      ${row('Other permanents', others)}
      <p class="form-note">Click any card to open its actions. This expanded view is read-only otherwise.</p>`;
    const modal = this.openModal({ title: `${player.name}'s board`, body, size: 'wide', kind: 'seat' });
    modal.el.querySelectorAll('[data-focus-pile]').forEach((button) => {
      button.addEventListener('click', () => {
        modal.close();
        this.openPile(pid, button.dataset.focusPile);
      });
    });
  },

  openStackView() {
    if (!this.game) return;
    const stack = this.game.state.stack;
    const body = stack.length ? `<div class="stack-list">${[...stack].reverse().map((item, index) => {
      const card = this.game.state.cards[item.cardKey];
      return `<div class="stack-list-item">
        <span class="stack-index">${index === 0 ? 'TOP' : `#${stack.length - index}`}</span>
        <div class="stack-list-info"><b>${esc(item.name)}</b><small>${esc(this.game.state.players[item.controller]?.name)} · ${item.kind === 'trigger' ? 'triggered ability' : 'spell'}</small></div>
        ${item.kind === 'spell' ? `<button class="btn btn-quiet btn-sm" data-view-card="${item.uid}">${icon('eye', 14)} View</button>` : ''}
      </div>`;
    }).join('')}</div>` : '<p class="form-note">The stack is empty.</p>';
    const modal = this.openModal({ title: 'The stack', body, size: 'small', kind: 'stack' });
    modal.el.querySelectorAll('[data-view-card]').forEach((button) => {
      button.addEventListener('click', () => {
        const uid = button.dataset.viewCard;
        modal.close();
        this.openCardActions(uid);
      });
    });
  },

  // ---------------------------------------------------------------------------
  // Menus and reference
  // ---------------------------------------------------------------------------

  openLog() {
    if (!this.game) return;
    const log = this.game.state.log;
    const body = `<div class="log-list">${log.length ? log.map((entry) => `
      <div class="log-entry log-${esc(entry.type || 'info')}">
        <span class="log-turn">T${entry.turn}</span>
        <span class="log-text">${esc(entry.text)}</span>
        <span class="log-time">${formatTime(entry.time)}</span>
      </div>`).join('') : '<p class="form-note">No actions yet.</p>'}</div>`;
    this.openModal({ title: 'Game log', body, size: 'wide', kind: 'log' });
  },

  openDice() {
    const body = `
      <div class="dice-panel">
        <div class="dice-result" data-dice-result>${icon('dice', 44)}<span>Choose a die</span></div>
        <div class="dice-grid">
          ${[4, 6, 8, 10, 12, 20].map((sides) => `<button class="dice-btn" data-roll="${sides}"><b>d${sides}</b><span>roll</span></button>`).join('')}
          <button class="dice-btn coin-btn" data-roll="coin"><b>${icon('coin', 22)}</b><span>flip</span></button>
        </div>
        <p class="form-note">Rolls are logged to the table history.</p>
      </div>`;
    const modal = this.openModal({ title: 'Dice & coin', body, size: 'small', kind: 'dice' });
    modal.el.querySelectorAll('[data-roll]').forEach((button) => {
      button.addEventListener('click', () => {
        const kind = button.dataset.roll;
        let result;
        let label;
        if (kind === 'coin') {
          result = Math.random() < 0.5 ? 'Heads' : 'Tails';
          label = `Coin flip: ${result}`;
        } else {
          const sides = Number(kind);
          result = 1 + Math.floor(Math.random() * sides);
          label = `Rolled d${sides}: ${result}`;
        }
        const resultEl = modal.el.querySelector('[data-dice-result]');
        if (resultEl) resultEl.innerHTML = `<span class="roll-big">${esc(result)}</span><small>${kind === 'coin' ? 'coin flip' : `d${kind}`}</small>`;
        if (this.game) this.game.log(label, { type: 'dice' });
        this.sound('click');
        this.persist();
      });
    });
  },

  openMenu() {
    if (!this.game) return;
    const settings = this.game.state.settings;
    const body = `
      <div class="menu-panel">
        <div class="menu-section">
          <div class="menu-section-title">Table</div>
          <button class="action-row" data-menu-action="customize"><span class="action-icon">${icon('image', 17)}</span><span>Customize playmats & sleeves</span></button>
          <button class="action-row" data-menu-action="log"><span class="action-icon">${icon('log', 17)}</span><span>Game log</span></button>
          <button class="action-row" data-menu-action="dice"><span class="action-icon">${icon('dice', 17)}</span><span>Dice & coin</span></button>
          <button class="action-row" data-menu-action="help"><span class="action-icon">${icon('help', 17)}</span><span>Quick rules</span></button>
        </div>
        <div class="menu-section">
          <div class="menu-section-title">Settings</div>
          ${this.menuToggle('autoTap', 'Auto-tap lands', settings.autoTap)}
          ${this.online?.active ? '' : this.menuToggle('passDevice', 'Pass-device screen', settings.passDevice)}
          ${this.online?.active ? '' : this.menuToggle('revealHands', 'Reveal hands on table', settings.revealHands)}
          ${this.menuToggle('sound', 'Table sounds', settings.sound)}
        </div>
        <div class="menu-section">
          <div class="menu-section-title">Game</div>
          <button class="action-row" data-menu-action="save"><span class="action-icon">${icon('save', 17)}</span><span>Save now</span></button>
          <button class="action-row" data-menu-action="new"><span class="action-icon">${icon('refresh', 17)}</span><span>New game</span></button>
          ${this.online?.active ? `<button class="action-row is-danger" data-menu-action="leave-online"><span class="action-icon">${icon('users', 17)}</span><span>Leave online room</span></button>` : ''}
          <button class="action-row is-danger" data-menu-action="exit"><span class="action-icon">${icon('arrowLeft', 17)}</span><span>Save & exit to menu</span></button>
        </div>
      </div>`;
    const modal = this.openModal({ title: 'Table menu', body, size: 'small', kind: 'menu' });
    modal.el.querySelectorAll('[data-menu-action]').forEach((button) => {
      button.addEventListener('click', async () => {
        const action = button.dataset.menuAction;
        if (action === 'customize') { modal.close(); this.openCustomize(this.game.state.active, 'mat'); }
        else if (action === 'log') { modal.close(); this.openLog(); }
        else if (action === 'dice') { modal.close(); this.openDice(); }
        else if (action === 'help') { modal.close(); this.openHelp(); }
        else if (action === 'save') { await this.saveNow(); }
        else if (action === 'new') { modal.close(); this.confirmNewGame(); }
        else if (action === 'leave-online') { modal.close(); this.onlineLeave?.(); }
        else if (action === 'exit') { await this.saveNow(); modal.close(); this.screen = 'landing'; this.render(); }
      });
    });
    modal.el.querySelectorAll('[data-menu-toggle]').forEach((button) => {
      button.addEventListener('click', () => {
        const key = button.dataset.menuToggle;
        this.game.state.settings[key] = !this.game.state.settings[key];
        if (key === 'sound') this.soundEnabled = this.game.state.settings.sound;
        modal.close();
        this.render();
        this.openMenu();
        this.persist();
      });
    });
  },

  menuToggle(key, label, value) {
    return `<button class="menu-toggle ${value ? 'is-on' : ''}" data-menu-toggle="${key}"><span>${esc(label)}</span><span class="switch"><i></i></span></button>`;
  },

  confirmNewGame() {
    const body = `<div class="confirm-box"><div class="confirm-icon">${icon('refresh', 28)}</div><h3>Start a new game?</h3><p>The current table will be replaced. Your imported decks and custom artwork stay saved.</p><div class="modal-actions"><button class="btn btn-primary" data-confirm-new>${icon('check', 16)} New game</button><button class="btn btn-ghost" data-close>Cancel</button></div></div>`;
    const modal = this.openModal({ title: 'New game', body, size: 'small', kind: 'confirm' });
    modal.el.querySelector('[data-confirm-new]')?.addEventListener('click', async () => {
      modal.close();
      await clearGameState().catch(() => {});
      this.savedState = null;
      this.screen = 'setup';
      this.game = null;
      this.render();
    });
    modal.el.querySelector('[data-close]')?.addEventListener('click', () => modal.close());
  },

  openHelp() {
    const body = `
      <div class="help-panel">
        <div class="help-section">
          <h3>${icon('play', 18)} Your turn</h3>
          <ol>
            <li><b>Play a land</b> by clicking it in your hand and choosing Play land.</li>
            <li><b>Tap lands</b> for mana. Auto-tap handles payments when you cast.</li>
            <li><b>Cast spells</b> from your hand. Spells go on the stack so opponents can respond.</li>
            <li><b>Kick spells</b> that have kicker or multikicker using the extra-cost control in the cast window.</li>
            <li><b>Enter combat</b>, choose attackers, then let the defender assign blockers.</li>
          </ol>
        </div>
        <div class="help-section">
          <h3>${icon('layers', 18)} The stack</h3>
          <p>Spells and targeted triggers wait on the stack. Any player may respond with an instant by opening their hand pile. Resolve the top item first; the last spell cast resolves first.</p>
        </div>
        <div class="help-section">
          <h3>${icon('sword', 18)} Combat</h3>
          <p>Click eligible creatures to select attackers. The defender clicks one of their creatures, then an attacker, to block. Flying, reach, menace, first strike, double strike, trample, deathtouch, lifelink and vigilance are handled automatically.</p>
        </div>
        <div class="help-section">
          <h3>${icon('crown', 18)} Commander</h3>
          <p>Every deck plays as a commander deck and picks its commander automatically: the listed commander if there is one, otherwise its best legendary creature. Games start at 40 life. Cast commanders from the command zone; tax increases by {2} each time. A commander that dies or is exiled returns to the command zone, and 21 commander damage from one commander is lethal.</p>
        </div>
        <div class="help-section">
          <h3>${icon('info', 18)} Complex cards</h3>
          <p>Common effects are automated. Modal spells, replacement effects, and unusual cards show a manual note. Use the card action menu to add counters, move cards, adjust life, create tokens, or attach equipment. The table is always playable even when a card needs a human judge.</p>
        </div>
        <div class="help-section">
          <h3>${icon('upload', 18)} ManaBox decks</h3>
          <p>Paste text like <code>1 Sol Ring (LTC) 289</code>, or upload a ManaBox .txt/.csv export. Commander and sideboard sections are detected; if no commander is listed, one is chosen automatically. Card data and images come from Scryfall and are cached locally.</p>
        </div>
        <div class="help-section">
          <h3>${icon('image', 18)} Playmats & sleeves</h3>
          <p>Open Customize from the top bar or setup screen. Upload any saved picture; it is compressed and stored locally in your browser. You can apply a playmat or sleeve to one seat or the whole table.</p>
        </div>
      </div>`;
    this.openModal({ title: 'How to play', body, size: 'wide', kind: 'help' });
  },

  // ---------------------------------------------------------------------------
  // Target selection helpers
  // ---------------------------------------------------------------------------

  interactionAdapter() {
    const activeIsBot = () => Boolean(this.isBotPlayer?.(this.game?.state?.active));
    return {
      chooseTargets: (reqs, opts = {}) => (this.isBotPlayer?.(opts.controller) ? this.botChooseTargets(reqs, opts) : this.chooseTargets(reqs, opts)),
      chooseCards: (opts = {}) => (this.isBotPlayer?.(opts.controller) ? this.botChooseCards(opts) : this.chooseCards(opts)),
      chooseNumber: (opts = {}) => (opts.controller != null ? this.isBotPlayer?.(opts.controller) : activeIsBot()) ? this.botChooseNumber(opts) : this.chooseNumber(opts),
      chooseOption: (opts = {}) => (opts.controller != null ? this.isBotPlayer?.(opts.controller) : activeIsBot()) ? this.botChooseOption(opts) : this.chooseOption(opts),
      chooseLibraryCard: (opts = {}) => (this.isBotPlayer?.(opts.player) ? this.botChooseLibraryCard(opts) : this.chooseLibraryCard(opts)),
      scry: (opts = {}) => (this.isBotPlayer?.(opts.player) ? this.botRearrange(opts) : this.scry(opts)),
      surveil: (opts = {}) => (this.isBotPlayer?.(opts.player) ? this.botRearrange(opts) : this.surveil(opts)),
    };
  },

  chooseTargets(reqs, opts = {}) {
    if (!reqs?.length) return Promise.resolve([]);
    return new Promise((resolve) => {
      this.targeting = { reqs, index: 0, chosen: [], opts, resolve };
      this.render();
    });
  }
});

function zoneLabel(zone) {
  return ({
    hand: 'Hand', library: 'Library', graveyard: 'Graveyard', exile: 'Exile',
    command: 'Command', battlefield: 'Battlefield', sideboard: 'Sideboard', stack: 'Stack',
  })[zone] || zone;
}
