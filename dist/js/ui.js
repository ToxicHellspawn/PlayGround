// Screen rendering and all table interactions for Arcana Table.

import {
  $, $$, clamp, colorGradient, esc, formatTime, isCreatureCard, isLandCard, manaPip,
  parseManaCost, renderMana, slug, titleCase,
} from './util.js';
import { icon } from './icons.js';
import {
  ASSETS, DEFAULT_MATS, DEFAULT_SLEEVES, MATS, SLEEVES, clearGameState, loadGameState, matBackground,
  matById, saveGameState, saveUploadedAsset, sleeveAccent, sleeveBackground, sleeveById,
} from './assets.js';
import {
  DEMO_DECKS, deckStats, getDemoDeck, normalizeImportedDeck, parseManaBox,
  deckColorLabel, demoEntriesByDeck, withAutoCommander,
} from './decks.js';
import { Game, PHASES, PHASE_LABELS, createDemoState, createGameState } from './engine.js';
import { analyzeCard, requirementsFor } from './effects.js';

const SEAT_POSITIONS = {
  2: ['bottom', 'top'],
  3: ['bottom', 'top', 'left'],
  4: ['bottom', 'top', 'left', 'right'],
};

const PLAYER_COLORS = ['#e2776b', '#83c99a', '#7fb7e8', '#d9b56d'];
const SETUP_KEY = 'arcana.setup.v1';
const DECKS_KEY = 'arcana.decks.v1';

const DEFAULT_NAMES = ['You', 'Rival', 'Mira', 'Kael'];
const DEFAULT_MAT = ['mat-obsidian', 'mat-grove', 'mat-tide', 'mat-ivory'];
const DEFAULT_SLEEVE = ['sleeve-midnight', 'sleeve-verdant', 'sleeve-azure', 'sleeve-ivory'];

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function canResumeState(state) {
  if (!state || !Array.isArray(state.players)) return false;
  if (state.winner != null) return false;
  if (!state.started && state.players.filter((player) => !player.lost).length < 2) return false;
  return true;
}

function firstInitial(name) {
  return String(name || '?').trim().slice(0, 1).toUpperCase() || '?';
}

function phaseIndex(phase) {
  return PHASES.indexOf(phase);
}

function zoneLabel(zone) {
  return ({
    hand: 'Hand', library: 'Library', graveyard: 'Graveyard', exile: 'Exile',
    command: 'Command', battlefield: 'Battlefield', sideboard: 'Sideboard', stack: 'Stack',
  })[zone] || titleCase(zone);
}

function manaPoolHtml(player) {
  const entries = Object.entries(player.manaPool || {}).filter(([, count]) => count > 0);
  if (!entries.length) return '<span class="mana-empty">no floating mana</span>';
  return entries.map(([color, count]) => `<span class="pool-pip">${manaPip(color)}<b>${count}</b></span>`).join('');
}

function phaseTrackHtml(state) {
  const current = phaseIndex(state.phase);
  return `<div class="phase-track" aria-label="Turn phases">${PHASES.map((phase, index) => `
    <span class="phase-step ${index === current ? 'is-current' : ''} ${index < current ? 'is-past' : ''}">
      <i></i><span>${PHASE_LABELS[phase]}</span>
    </span>`).join('')}</div>`;
}

function cardFrameStyle(player, card) {
  const sleeve = sleeveBackground(player?.sleeve || 'sleeve-midnight');
  return `background:${sleeve};border-color:${sleeveAccent(player?.sleeve || 'sleeve-midnight')}`;
}

function cardFallback(card) {
  const colors = card.color_identity?.length ? card.color_identity : card.colors || [];
  const pips = card.mana_cost ? renderMana(card.mana_cost) : '';
  return `<div class="card-fallback" style="background:${colorGradient(colors)}">
    <div class="cf-head"><span class="cf-name">${esc(card.name)}</span><span class="cf-cost">${pips}</span></div>
    <div class="cf-type">${esc(card.type_line || '')}</div>
    <div class="cf-art"></div>
    <div class="cf-text">${esc(card.oracle_text || '')}</div>
    ${card.power != null ? `<div class="cf-pt">${esc(card.power)}/${esc(card.toughness)}</div>` : ''}
  </div>`;
}

function cardImage(card, size = 'small') {
  const url = size === 'normal' ? card.image_normal : card.image_small;
  if (!url) return '';
  return `<img class="card-img" src="${esc(url)}" alt="${esc(card.name)}" loading="lazy" decoding="async" onerror="this.style.display='none'">`;
}

export class UI {
  constructor({ carddb }) {
    this.carddb = carddb;
    this.game = null;
    this.screen = 'landing';
    this.setup = this.loadSetup();
    this.storedDecks = this.loadDecks();
    this.modalStack = [];
    this.toastTimer = null;
    this.targeting = null;
    this.attackerSelection = new Set();
    this.blockerSelection = null;
    this.logOpen = false;
    this.savedState = null;
    this.importState = null;
    this.lastRenderScroll = new Map();
    this.soundEnabled = true;
    this.audioContext = null;
    this._renderQueued = false;
  }

  async init() {
    const saved = await loadGameState().catch(() => null);
    this.savedState = canResumeState(saved) ? saved : null;
    if (saved && !this.savedState) clearGameState().catch(() => {});
    this.render();
    this.bindEvents();
    this.preloadDemo();
  }

  preloadDemo() {
    const entries = [];
    for (const deck of DEMO_DECKS) {
      for (const entry of [...(deck.entries || []), ...(deck.commander || [])]) entries.push(entry);
    }
    this.carddb.fetchForEntries(entries, () => {}).then((result) => {
      this.carddb.preloadImages([...result.cards.values()], 'small', 100);
      if (this.screen === 'landing') this.render();
    }).catch(() => {});
  }

  loadSetup() {
    const saved = readJson(SETUP_KEY, null);
    const setup = saved?.players?.length ? saved : this.defaultSetup(2);
    setup.players = setup.players.map((player) => {
      const deck = withAutoCommander(player.deck, this.carddb);
      return {
        ...player,
        deck,
        deckId: deck?.source === 'demo' ? `demo:${deck.id}` : player.deckId,
      };
    });
    return setup;
  }

  defaultSetup(count = 2) {
    const demoIds = ['crimson-rush', 'verdant-pact', 'tidebound-court', 'radiant-choir'];
    return {
      playerCount: count,
      startingLife: 'auto',
      settings: { autoTap: true, revealHands: false, passDevice: false, autoResolve: false, sound: true },
      players: Array.from({ length: count }, (_, index) => ({
        name: DEFAULT_NAMES[index],
        deckId: `demo:${demoIds[index]}`,
        deck: getDemoDeck(demoIds[index]),
        mat: DEFAULT_MAT[index],
        sleeve: DEFAULT_SLEEVE[index],
        color: PLAYER_COLORS[index],
        bot: false,
      })),
    };
  }

  loadDecks() {
    return readJson(DECKS_KEY, []);
  }

  saveSetup() {
    writeJson(SETUP_KEY, this.setup);
  }

  saveDecks() {
    writeJson(DECKS_KEY, this.storedDecks.slice(0, 40));
  }

  bindEvents() {
    document.addEventListener('click', (event) => this.handleClick(event));
    document.addEventListener('change', (event) => this.handleChange(event));
    document.addEventListener('input', (event) => this.handleInput(event));
    document.addEventListener('keydown', (event) => this.handleKeydown(event));
    document.addEventListener('contextmenu', (event) => {
      const card = event.target.closest?.('[data-uid]');
      if (card) event.preventDefault();
    });
  }

  sound(name) {
    if (!this.soundEnabled || !this.game?.state?.settings?.sound) return;
    try {
      this.audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const ctx = this.audioContext;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const notes = { tap: 320, play: 440, draw: 520, combat: 180, win: 660, lose: 120, click: 260 };
      osc.frequency.value = notes[name] || 300;
      osc.type = name === 'combat' ? 'sawtooth' : 'sine';
      gain.gain.setValueAtTime(0.035, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.13);
    } catch {
      // Audio is a nice-to-have.
    }
  }

  toast(message, { type = 'info', duration = 2800 } = {}) {
    const root = $('#toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML = `<span class="toast-icon">${icon(type === 'error' ? 'alert' : type === 'success' ? 'check' : 'sparkles', 16)}</span><span>${esc(message)}</span>`;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-visible'));
    setTimeout(() => {
      el.classList.remove('is-visible');
      setTimeout(() => el.remove(), 240);
    }, duration);
  }

  render() {
    if (this._renderQueued) return;
    this._renderQueued = true;
    requestAnimationFrame(() => {
      this._renderQueued = false;
      const app = $('#app');
      if (!app) return;
      if (this.screen === 'landing') this.renderLanding(app);
      else if (this.screen === 'setup') this.renderSetup(app);
      else if (this.screen === 'online') this.renderOnline(app);
      else if (this.screen === 'game') this.renderGame(app);
    });
  }

  // ---------------------------------------------------------------------------
  // Landing
  // ---------------------------------------------------------------------------

  renderLanding(app) {
    const demo = DEMO_DECKS;
    const hasSave = Boolean(this.savedState);
    app.innerHTML = `
      <div class="screen landing-screen">
        <div class="landing-glow"></div>
        <div class="landing-runes" aria-hidden="true"></div>
        <header class="landing-nav">
          <div class="brand">
            <span class="brand-mark">${icon('logo', 24)}</span>
            <span class="brand-text">Arcana <em>Table</em></span>
          </div>
          <div class="landing-nav-right">
            <span class="nav-pill">${icon('users', 14)} 2–4 players</span>
            <span class="nav-pill">${icon('cards', 14)} ManaBox ready</span>
          </div>
        </header>
        <main class="hero">
          <div class="hero-copy">
            <div class="eyebrow"><span class="eyebrow-line"></span> A tabletop for planeswalkers</div>
            <h1>Gather your<br><em>planeswalkers.</em></h1>
            <p class="hero-lede">A complete Magic table for two to four players. Import your ManaBox decks, sleeve your cards, roll out a playmat, and settle it around one screen — practice against bots or invite friends online.</p>
            <div class="hero-actions">
              <button class="btn btn-primary btn-hero" data-action="quick-play">${icon('play', 18)} Play demo</button>
              <button class="btn btn-ghost btn-hero" data-action="practice-bot">${icon('sparkles', 18)} Practice vs Bot</button>
              <button class="btn btn-ghost btn-hero" data-action="open-online">${icon('users', 18)} Play Online</button>
              <button class="btn btn-quiet btn-hero" data-action="setup">${icon('settings', 18)} Set Up Table</button>
              ${hasSave ? `<button class="btn btn-quiet btn-hero" data-action="continue-game">${icon('save', 18)} Continue</button>` : ''}
            </div>
            <div class="hero-features">
              <div class="feature"><span>${icon('upload', 18)}</span><div><b>Your decks</b><small>Paste or upload ManaBox text / CSV</small></div></div>
              <div class="feature"><span>${icon('image', 18)}</span><div><b>Your table</b><small>Upload playmats & card sleeves</small></div></div>
              <div class="feature"><span>${icon('users', 18)}</span><div><b>Friends online</b><small>Share a code, play from anywhere</small></div></div>
            </div>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="hero-orbit orbit-one"></div>
            <div class="hero-orbit orbit-two"></div>
            <div class="show-card show-card-1" style="background:${sleeveBackground('sleeve-crimson')}">
              <div class="show-card-inner"><span>${icon('flame', 34)}</span><b>Crimson Rush</b><small>Mono Red</small></div>
            </div>
            <div class="show-card show-card-2" style="background:${sleeveBackground('sleeve-azure')}">
              <div class="show-card-inner"><span>${icon('moon', 34)}</span><b>Tidebound Court</b><small>Mono Blue</small></div>
            </div>
            <div class="show-card show-card-3" style="background:${sleeveBackground('sleeve-verdant')}">
              <div class="show-card-inner"><span>${icon('sparkles', 34)}</span><b>Verdant Pact</b><small>Mono Green</small></div>
            </div>
            <div class="hero-die">${icon('dice', 30)}<span>d20</span></div>
          </div>
        </main>
        <section class="landing-strip">
          <div class="strip-item"><b>${demo.length}</b><span>built-in demo decks</span></div>
          <div class="strip-sep"></div>
          <div class="strip-item"><b>4</b><span>seats around the table</span></div>
          <div class="strip-sep"></div>
          <div class="strip-item"><b>∞</b><span>playmats & sleeves</span></div>
          <div class="strip-sep"></div>
          <div class="strip-item"><b>20/40</b><span>life & commander modes</span></div>
        </section>
        <footer class="landing-footer">
          <span>Card data and images courtesy of Scryfall. Arcana Table is an unofficial fan project and is not affiliated with Wizards of the Coast.</span>
        </footer>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  renderSetup(app) {
    const setup = this.setup;
    const seated = setup.players.slice(0, setup.playerCount);
    const commanderMode = seated.some((player) => (player.deck?.commander || []).length);
    const commanders = seated.map((player) => player.deck?.commander?.[0]?.name).filter(Boolean);
    app.innerHTML = `
      <div class="screen setup-screen">
        <header class="setup-head">
          <button class="btn btn-quiet btn-back" data-action="${this.online?.inLobby ? 'online-back' : 'home'}">${icon('arrowLeft', 18)} ${this.online?.inLobby ? 'Lobby' : 'Back'}</button>
          <div class="brand brand-small">
            <span class="brand-mark">${icon('logo', 20)}</span>
            <span class="brand-text">Arcana <em>Table</em></span>
          </div>
          <div class="setup-head-actions">
            ${this.online?.inLobby ? `<span class="online-connection is-on">${icon('users', 14)} Room ${esc(this.online.code)}</span>` : ''}
            <button class="btn btn-quiet" data-action="open-help">${icon('help', 17)} How to play</button>
          </div>
        </header>
        <main class="setup-main">
          <section class="setup-players">
            <div class="setup-title-row">
              <div>
                <div class="eyebrow"><span class="eyebrow-line"></span> ${this.online?.inLobby ? 'Online table build' : 'Build the table'}</div>
                <h1>Choose your <em>seats.</em></h1>
              </div>
              <div class="count-control" role="group" aria-label="Player count">
                ${[2, 3, 4].map((n) => `<button class="count-btn ${setup.playerCount === n ? 'is-active' : ''}" data-action="player-count" data-count="${n}">${n}<small>players</small></button>`).join('')}
              </div>
            </div>
            <div class="player-config-grid">
              ${Array.from({ length: setup.playerCount }, (_, index) => this.renderPlayerConfig(index)).join('')}
            </div>
          </section>
          <aside class="setup-summary">
            <div class="panel summary-panel">
              <div class="summary-rune">${icon('layers', 30)}</div>
              <h2>Table summary</h2>
              <div class="summary-list">
                <div><span>Players</span><b>${setup.playerCount}</b></div>
                <div><span>Starting life</span><b>${setup.startingLife === 'auto' ? (commanderMode ? '40 · Commander' : '20') : setup.startingLife}</b></div>
                <div><span>Opponents</span><b>${seated.filter((p) => p.bot).length} bots</b></div>
                <div><span>Decks</span><b>${seated.map((p) => p.deck?.name || '—').join(' · ')}</b></div>
                <div><span>Format</span><b>${commanderMode ? 'Commander' : 'Free-for-all'}${this.online?.inLobby ? ' · Online' : ''}</b></div>
                ${commanders.length ? `<div><span>Commanders</span><b>${esc(commanders.join(' · '))}</b></div>` : ''}
              </div>
              <label class="field">
                <span>Starting life</span>
                <select data-field="startingLife">
                  <option value="auto" ${setup.startingLife === 'auto' ? 'selected' : ''}>Auto (40 with commander)</option>
                  <option value="20" ${setup.startingLife === 20 ? 'selected' : ''}>20 life</option>
                  <option value="40" ${setup.startingLife === 40 ? 'selected' : ''}>40 life</option>
                </select>
              </label>
              <div class="toggle-list">
                ${this.toggleRow('autoTap', 'Auto-tap lands', 'Pay costs from untapped mana sources automatically.')}
                ${this.toggleRow('autoResolve', 'Auto-resolve spells', 'Resolve a spell immediately when no response is possible.')}
                ${this.toggleRow('passDevice', 'Pass-device screen', 'Hide the next hand behind a ready screen.')}
                ${this.toggleRow('sound', 'Table sounds', 'Soft clicks and chimes for actions.')}
              </div>
              <button class="btn btn-primary btn-start" data-action="start-game">${icon(this.online?.inLobby ? 'users' : 'play', 18)} ${this.online?.inLobby ? 'Start online game' : 'Start Game'}</button>
              <p class="summary-hint">Tip: import a deck with the <b>Import</b> button on any seat. ManaBox text and CSV both work.</p>
            </div>
            <div class="panel note-panel">
              <div class="note-icon">${icon(this.online?.inLobby ? 'users' : 'info', 18)}</div>
              <div><b>${this.online?.inLobby ? 'Online table' : 'Hotseat & bots'}</b><p>${this.online?.inLobby ? 'Connected friends take the first seats. Empty seats become practice bots. Each player only sees their own hand once the hands are dealt.' : 'One screen, up to four players. Toggle a seat to Bot for a practice rival; the active player\'s hand appears in the bottom dock.'}</p></div>
            </div>
          </aside>
        </main>
      </div>`;
  }

  renderPlayerConfig(index) {
    const player = this.setup.players[index];
    const stats = deckStats(player.deck, this.carddb);
    const colorPips = (stats.colors.length ? stats.colors : ['C']).map((c) => manaPip(c)).join('');
    const deckOptions = [
      ...DEMO_DECKS.map((deck) => `<option value="demo:${deck.id}" ${player.deckId === `demo:${deck.id}` || (!player.deckId && player.deck?.id === deck.id) ? 'selected' : ''}>${esc(deck.name)} · demo</option>`),
      ...this.storedDecks.map((deck) => `<option value="stored:${deck.id}" ${player.deckId === `stored:${deck.id}` ? 'selected' : ''}>${esc(deck.name)}</option>`),
    ].join('');
    return `
      <article class="player-config ${player.bot ? 'is-bot' : ''}" data-player-config="${index}" style="--pc:${player.color}">
        <div class="pc-head">
          <div class="pc-avatar">${player.bot ? icon('sparkles', 18) : firstInitial(player.name)}</div>
          <div class="pc-title">
            <span class="pc-seat">Seat ${index + 1}${player.bot ? ' · Practice bot' : ''}</span>
            <input class="name-input" data-field="name" data-player="${index}" value="${esc(player.name)}" maxlength="24" aria-label="Player name">
          </div>
          <button class="seat-type-toggle ${player.bot ? 'is-on' : ''}" data-action="toggle-bot" data-player="${index}" role="switch" aria-checked="${player.bot}" title="Toggle practice bot">
            ${icon('sparkles', 13)} Bot
          </button>
          <span class="pc-color" style="background:${player.color}"></span>
        </div>
        <label class="field">
          <span>Deck</span>
          <div class="deck-select-row">
            <select data-field="deck" data-player="${index}">${deckOptions}</select>
            <button class="btn btn-small btn-ghost" data-action="import-deck" data-player="${index}">${icon('upload', 15)} Import</button>
          </div>
        </label>
        <div class="deck-summary">
          <div class="deck-summary-top">
            <div class="deck-name">${esc(player.deck?.name || 'No deck')}</div>
            <div class="deck-pips">${colorPips}</div>
          </div>
          <div class="deck-meta">
            <span>${stats.total} cards</span><i></i><span>${stats.lands} lands</span><i></i><span>${stats.creatures} creatures</span>
            ${stats.commander ? `<i></i><span class="commander-tag" title="Commander: ${esc(stats.commanderName || 'auto')}">${icon('crown', 12)} ${esc(stats.commanderName || 'Commander')}</span>` : ''}
          </div>
          <div class="deck-bar"><span style="width:${clamp((stats.total / 60) * 100, 4, 100)}%"></span></div>
        </div>
        <div class="asset-row">
          <button class="asset-thumb mat-thumb" data-action="customize-player" data-player="${index}" data-tab="mat" title="Change playmat">
            <span class="asset-art" style="background:${matBackground(player.mat)}"></span>
            <span class="asset-label">${icon('image', 13)} ${esc(matById(player.mat).name)}</span>
          </button>
          <button class="asset-thumb sleeve-thumb" data-action="customize-player" data-player="${index}" data-tab="sleeve" title="Change sleeves">
            <span class="asset-art sleeve-art" style="background:${sleeveBackground(player.sleeve)}"></span>
            <span class="asset-label">${icon('layers', 13)} ${esc(sleeveById(player.sleeve).name)}</span>
          </button>
        </div>
      </article>`;
  }

  toggleRow(key, label, hint) {
    const on = Boolean(this.setup.settings[key]);
    return `<button class="toggle-row ${on ? 'is-on' : ''}" data-action="toggle-setting" data-key="${key}" role="switch" aria-checked="${on}">
      <span class="toggle-copy"><b>${esc(label)}</b><small>${esc(hint)}</small></span>
      <span class="switch"><i></i></span>
    </button>`;
  }

  // ---------------------------------------------------------------------------
  // Game rendering
  // ---------------------------------------------------------------------------

  renderGame(app) {
    if (!this.game) return;
    this.captureScroll();
    const state = this.game.state;
    const active = state.players[state.active];
    const winner = state.winner != null ? state.players[state.winner] : null;
    app.innerHTML = `
      <div class="screen game-screen ${state.started ? 'is-started' : ''}">
        <header class="game-topbar">
          <div class="brand brand-game">
            <span class="brand-mark">${icon('logo', 20)}</span>
            <span class="brand-text">Arcana <em>Table</em></span>
          </div>
          <div class="turn-cluster">
            <span class="turn-number">Turn ${state.turn}</span>
            <span class="turn-dot" style="background:${active?.color || '#d9b56d'}"></span>
            <span class="turn-player">${esc(active?.name || '')}</span>
            <span class="turn-phase">${PHASE_LABELS[state.phase] || 'Main 1'}</span>
          </div>
          ${phaseTrackHtml(state)}
          <div class="top-actions">
            ${this.online?.active ? `<span class="online-game-pill" title="Online room">${icon('users', 13)} ${esc(this.online.code)} · Seat ${this.localSeat + 1}</span>` : ''}
            <button class="icon-btn" data-action="open-log" title="Game log" aria-label="Game log">${icon('log', 19)}<span class="btn-badge">${state.log.length}</span></button>
            <button class="icon-btn" data-action="open-dice" title="Dice & coin" aria-label="Dice and coin">${icon('dice', 19)}</button>
            <button class="icon-btn" data-action="open-customize" title="Customize table" aria-label="Customize table">${icon('image', 19)}</button>
            <button class="icon-btn" data-action="open-menu" title="Menu" aria-label="Menu">${icon('menu', 19)}</button>
          </div>
        </header>
        ${this.renderTurnBanner()}
        <div class="table-wrap">
          <div class="table-surface players-${state.players.length}">
            <div class="table-vignette"></div>
            <div class="table-filigree filigree-a"></div>
            <div class="table-filigree filigree-b"></div>
            ${state.players.map((player, index) => this.renderSeat(player, index)).join('')}
            ${this.renderTableCenter()}
          </div>
        </div>
        ${this.renderHandDock()}
        ${state.mulligan ? this.renderMulliganOverlay() : ''}
        ${winner ? this.renderWinnerOverlay(winner) : ''}
        ${this.targeting ? this.renderTargetBanner() : ''}
      </div>`;
    this.restoreScroll();
    this.applyTargetHighlights();
    this.applyCombatHighlights();
    if (state.winner != null && !this._winnerAnnounced) {
      this._winnerAnnounced = true;
      this.sound('win');
      this.savedState = null;
      clearGameState().catch(() => {});
    }
    if (state.winner == null) this._winnerAnnounced = false;
  }

  renderSeat(player, index) {
    const state = this.game.state;
    const position = this.seatPosition(index, state.players.length);
    const active = state.active === index && state.started;
    const isSelf = index === state.active;
    const local = this.online?.active ? index === this.localSeat : index === state.active;
    const seatTag = this.onlineSeatLabel(index);
    const lost = player.lost;
    const isWinner = state.winner === index;
    const battlefield = player.battlefield.map((id) => this.game.inst(id)).filter(Boolean);
    const lands = battlefield.filter((inst) => isLandCard(this.game.card(inst.uid)));
    const creatures = battlefield.filter((inst) => isCreatureCard(this.game.card(inst.uid)));
    const others = battlefield.filter((inst) => !isLandCard(this.game.card(inst.uid)) && !isCreatureCard(this.game.card(inst.uid)));
    const commanderDamage = Object.values(player.commanderDamage || {}).reduce((a, b) => a + b, 0);
    return `
      <section class="seat seat-${position} ${active ? 'is-active' : ''} ${lost ? 'is-lost' : ''} ${isWinner ? 'is-winner' : ''} ${local ? 'is-local' : ''}" data-seat="${index}" style="--pc:${player.color}">
        <div class="seat-playmat" style="background:${matBackground(player.mat)}"></div>
        <div class="seat-scrim"></div>
        <header class="seat-head" data-player-head="${index}">
          <div class="seat-avatar" style="--pc:${player.color}">${player.bot ? icon('sparkles', 16) : firstInitial(player.name)}${active ? '<span class="active-pulse"></span>' : ''}</div>
          <div class="seat-id">
            <span class="seat-name">${esc(player.name)}${isWinner ? ` ${icon('crown', 14)}` : ''}${seatTag ? `<i class="seat-tag">${esc(seatTag)}</i>` : ''}</span>
            <span class="seat-deck">${esc(player.deckName || 'Deck')}${player.deckColors?.length ? ` · ${esc(player.deckColors.join(''))}` : ''}</span>
          </div>
          <div class="life-control" data-player="${index}">
            <button class="life-btn" data-action="life-minus" data-player="${index}" aria-label="Lose 1 life">${icon('minus', 13)}</button>
            <span class="life-total ${player.life <= 5 ? 'is-low' : ''}">${player.life}</span>
            <button class="life-btn" data-action="life-plus" data-player="${index}" aria-label="Gain 1 life">${icon('plus', 13)}</button>
          </div>
          <div class="seat-mana" title="Floating mana">${manaPoolHtml(player)}</div>
          <div class="seat-piles">
            <button class="pile-btn ${index === state.active ? 'is-hand-active' : ''}" data-action="open-pile" data-player="${index}" data-zone="hand" title="Hand">${icon('hand', 15)}<b>${player.hand.length}</b></button>
            <button class="pile-btn" data-action="open-pile" data-player="${index}" data-zone="library" title="Library">${icon('library', 15)}<b>${player.library.length}</b></button>
            <button class="pile-btn" data-action="open-pile" data-player="${index}" data-zone="graveyard" title="Graveyard">${icon('graveyard', 15)}<b>${player.graveyard.length}</b></button>
            <button class="pile-btn" data-action="open-pile" data-player="${index}" data-zone="exile" title="Exile">${icon('exile', 15)}<b>${player.exile.length}</b></button>
            ${player.command.length ? `<button class="pile-btn pile-command" data-action="open-pile" data-player="${index}" data-zone="command" title="Command zone">${icon('crown', 15)}<b>${player.command.length}</b></button>` : ''}
          </div>
          <div class="seat-flags">
            ${active ? '<span class="flag active-flag">Active</span>' : ''}
            ${lost ? '<span class="flag lost-flag">Out</span>' : ''}
            ${commanderDamage ? `<span class="flag dmg-flag" title="Commander damage">${icon('sword', 11)} ${commanderDamage}</span>` : ''}
            ${player.landsPlayed >= this.game.maxLands(index) ? '<span class="flag land-flag">Land used</span>' : ''}
          </div>
          <button class="icon-btn seat-expand" data-action="focus-seat" data-player="${index}" title="Expand this board" aria-label="Expand board">${icon('chevron', 16)}</button>
        </header>
        <div class="seat-battlefield">
          <div class="battle-row row-lands" data-scroll-key="seat-${index}-lands">${lands.length ? lands.map((inst) => this.renderCard(inst, { context: 'board' })).join('') : '<span class="row-empty">Lands</span>'}</div>
          <div class="battle-row row-creatures" data-scroll-key="seat-${index}-creatures">${creatures.length ? creatures.map((inst) => this.renderCard(inst, { context: 'board' })).join('') : '<span class="row-empty">Creatures</span>'}</div>
          <div class="battle-row row-other" data-scroll-key="seat-${index}-other">${others.length ? others.map((inst) => this.renderCard(inst, { context: 'board' })).join('') : '<span class="row-empty">Artifacts & enchantments</span>'}</div>
        </div>
        <footer class="seat-foot">
          <span class="seat-status">${lost ? 'Eliminated' : active ? `${PHASE_LABELS[state.phase] || ''}` : local && this.online?.active ? 'You' : isSelf ? 'Ready' : 'Waiting'}</span>
          <span class="seat-land">Land drop ${player.landsPlayed}/${this.game.maxLands(index)}</span>
        </footer>
      </section>`;
  }

  renderTableCenter() {
    const state = this.game.state;
    const online = Boolean(this.online?.active);
    const canAct = this.localCanAct?.() ?? true;
    const stack = state.stack;
    if (stack.length) {
      const top = stack[stack.length - 1];
      const card = this.game.state.cards[top.cardKey];
      const controller = state.players[top.controller];
      return `
        <div class="table-center stack-center">
          <div class="stack-label">${icon('layers', 14)} The stack <span>${stack.length}</span></div>
          <div class="stack-top" data-stack-id="${top.id}">
            <div class="stack-mini" style="--sleeve:${sleeveBackground(controller?.sleeve)}">${card ? cardFallback(card) : ''}</div>
            <div class="stack-info">
              <b>${esc(top.name)}</b>
              <span>${esc(controller?.name || '')} · ${top.kind === 'trigger' ? 'triggered ability' : 'spell'}</span>
              ${top.targets?.length ? `<small>${top.targets.length} target${top.targets.length === 1 ? '' : 's'} chosen</small>` : ''}
            </div>
          </div>
          <div class="stack-actions">
            ${canAct ? `<button class="btn btn-primary btn-sm" data-action="resolve-stack">Resolve</button>` : `<span class="center-wait">${esc(controller?.name || '')} holds priority</span>`}
            ${canAct && stack.length > 1 ? `<button class="btn btn-ghost btn-sm" data-action="resolve-all">Resolve all</button>` : ''}
            <button class="btn btn-quiet btn-sm" data-action="view-stack">View</button>
          </div>
          <div class="stack-hint">${canAct ? 'Resolve the top item first.' : `${esc(state.players[state.active]?.name || 'The active player')} is resolving this stack.`}</div>
        </div>`;
    }
    if (state.combat) return this.renderCombatCenter();
    return `
      <div class="table-center turn-center">
        <div class="center-sigil">${icon('logo', 28)}</div>
        <div class="center-turn">Turn ${state.turn}</div>
        <div class="center-player" style="--pc:${state.players[state.active]?.color}">${esc(state.players[state.active]?.name || '')}</div>
        <div class="center-phase">${PHASE_LABELS[state.phase] || ''}</div>
        <div class="center-actions">
          ${canAct && state.phase === 'main1' ? `<button class="btn btn-primary" data-action="next-phase">${icon('sword', 16)} Combat</button>` : ''}
          ${canAct && state.phase === 'combat' ? `<button class="btn btn-primary" data-action="next-phase">${icon('chevron', 16)} Main 2</button>` : ''}
          ${canAct && state.phase === 'main2' ? `<button class="btn btn-primary" data-action="next-phase">${icon('flag', 16)} End Turn</button>` : ''}
          ${canAct ? `<button class="btn btn-ghost" data-action="end-turn">End Turn</button>` : ''}
        </div>
        <div class="center-hint">${online && !canAct ? `Waiting for ${esc(state.players[state.active]?.name || 'the active player')}.` : state.phase === 'main1' ? 'Play a land, cast spells, then declare attackers.' : 'Click a card to open its actions.'}</div>
      </div>`;
  }

  renderCombatCenter() {
    const state = this.game.state;
    const combat = state.combat;
    const online = Boolean(this.online?.active);
    const viewer = online ? this.localSeat : state.active;
    const active = state.players[state.active];
    const defender = state.players[combat.defender];
    const attackers = combat.attackers.map((id) => this.game.inst(id)).filter(Boolean);
    if (combat.step === 'declare') {
      if (online && viewer !== state.active) {
        return `
        <div class="table-center combat-center is-waiting">
          <div class="combat-title">${icon('sword', 16)} Attackers</div>
          <div class="combat-sub">${esc(active?.name)} is choosing attackers.</div>
          <div class="combat-wait-spinner">${icon('refresh', 24)}</div>
        </div>`;
      }
      const eligible = this.game.battlefield(state.active).filter((inst) => this.game.canAttack(inst.uid));
      return `
        <div class="table-center combat-center">
          <div class="combat-title">${icon('sword', 16)} Declare attackers</div>
          <div class="combat-sub">${esc(active?.name)} · choose creatures, then a defender.</div>
          <div class="combat-attackers">
            ${eligible.length ? eligible.map((inst) => `<button class="combat-chip ${this.attackerSelection.has(inst.uid) ? 'is-on' : ''}" data-action="toggle-attacker" data-uid="${inst.uid}">
              <span class="chip-dot"></span>${esc(this.game.card(inst.uid)?.name)} <b>${this.game.getPower(inst.uid)}/${this.game.getToughness(inst.uid)}</b>
            </button>`).join('') : '<span class="combat-empty">No creatures can attack.</span>'}
          </div>
          ${state.players.length > 2 ? `<div class="defender-picker"><span>Defender</span>${state.players.filter((p) => p.id !== state.active && !p.lost).map((p) => `<button class="defender-btn ${combat.defender === p.id ? 'is-on' : ''}" data-action="set-defender" data-player="${p.id}" style="--pc:${p.color}">${esc(p.name)}</button>`).join('')}</div>` : `<div class="defender-line">Defender: <b style="color:${defender?.color}">${esc(defender?.name || '')}</b></div>`}
          <div class="combat-actions">
            <button class="btn btn-primary btn-sm" data-action="declare-attackers">Declare Attackers (${this.attackerSelection.size})</button>
            <button class="btn btn-ghost btn-sm" data-action="skip-combat">Skip Combat</button>
          </div>
        </div>`;
    }
    const iBlock = !online || viewer === combat.defender;
    return `
      <div class="table-center combat-center">
        <div class="combat-title">${icon('shield', 16)} Assign blockers</div>
        <div class="combat-sub">${esc(defender?.name)}: tap a blocker, then an attacker. ${this.blockerSelection ? `<b>${esc(this.game.card(this.blockerSelection)?.name)} selected</b>` : ''}</div>
        <div class="blocker-list">
          ${attackers.map((inst) => {
            const blocks = (combat.blocks[inst.uid] || []).map((id) => this.game.card(id)?.name).filter(Boolean);
            return `<div class="blocker-row ${this.blockerSelection && this.game.canBlockAttacker(this.blockerSelection, inst.uid) ? 'is-ready' : ''}">
              <span class="blocker-attacker">${esc(this.game.card(inst.uid)?.name)} <b>${this.game.getPower(inst.uid)}/${this.game.getToughness(inst.uid)}</b></span>
              <span class="blocker-assigned">${blocks.length ? blocks.map((name) => `<i>${esc(name)}</i>`).join('') : '<em>unblocked</em>'}</span>
            </div>`;
          }).join('')}
        </div>
        <div class="combat-actions">
          ${iBlock ? `<button class="btn btn-primary btn-sm" data-action="resolve-combat">Resolve Combat</button>
            <button class="btn btn-ghost btn-sm" data-action="clear-blockers">Clear Blockers</button>` : `<span class="center-wait">Waiting for ${esc(defender?.name || 'the defender')} to block…</span>`}
        </div>
      </div>`;
  }

  renderHandDock() {
    const state = this.game.state;
    const online = Boolean(this.online?.active);
    const player = online ? state.players[this.localSeat] : state.players[state.active];
    const active = state.players[state.active];
    const canAct = this.localCanAct?.() ?? true;
    if (!player || state.mulligan) return '<div class="hand-dock is-empty"></div>';
    const hand = player.hand.map((id) => this.game.inst(id)).filter(Boolean);
    const maxLands = this.game.maxLands(player.id);
    const waiting = online && !canAct;
    return `
      <section class="hand-dock ${state.stack.length ? 'is-responding' : ''} ${waiting ? 'is-waiting' : ''}" style="--pc:${player.color}">
        <div class="hand-head">
          <div class="hand-who">
            <span class="hand-avatar" style="--pc:${player.color}">${firstInitial(player.name)}</span>
            <div><b>${esc(player.name)}${online ? ' · you' : ''}</b><small>${waiting ? `Waiting for ${esc(active?.name || 'opponent')} · ${player.life} life` : `${esc(player.deckName)} · ${player.life} life`}</small></div>
          </div>
          <div class="hand-mana" title="Floating mana">${manaPoolHtml(player)}</div>
          <div class="hand-meta">
            <span>${icon('hand', 14)} ${hand.length} in hand</span>
            <span>${icon('library', 14)} ${player.library.length} library</span>
            <span>${icon('flag', 14)} Land ${player.landsPlayed}/${maxLands}</span>
          </div>
          <div class="hand-buttons">
            ${state.stack.length && canAct ? `<button class="btn btn-primary btn-sm" data-action="resolve-stack">${icon('layers', 15)} Resolve</button>` : ''}
            ${canAct ? `<button class="btn btn-ghost btn-sm" data-action="end-turn">${icon('flag', 15)} End Turn</button>` : `<span class="hand-wait">${icon('refresh', 14)} ${esc(active?.name || 'Opponent')}'s turn</span>`}
          </div>
        </div>
        <div class="hand-cards" data-scroll-key="hand">
          ${hand.length ? hand.map((inst) => this.renderCard(inst, { context: 'hand' })).join('') : '<div class="hand-empty">Your hand is empty. Draw for turn or use a card effect.</div>'}
        </div>
      </section>`;
  }

  renderCard(inst, { context = 'board', preview = false, faceDown = false, inPile = false } = {}) {
    if (!inst) return '';
    const state = this.game.state;
    const card = this.game.card(inst.uid);
    if (!card) return '';
    const owner = state.players[inst.owner] || state.players[inst.controller];
    const controller = state.players[inst.controller] || owner;
    const isBoard = context === 'board';
    const isHand = context === 'hand';
    const viewer = this.online?.active ? this.localSeat : state.active;
    const hideFace = faceDown || (isHand && inst.owner !== viewer && !state.settings.revealHands);
    const selected = this.attackerSelection.has(inst.uid) || this.blockerSelection === inst.uid;
    const isAttacking = state.combat?.attackers?.includes(inst.uid);
    const isBlocking = state.combat?.blocks && Object.values(state.combat.blocks).some((list) => list.includes(inst.uid));
    const commander = Boolean(inst.commander);
    const power = isCreatureCard(card) ? this.game.getPower(inst.uid) : null;
    const toughness = isCreatureCard(card) ? this.game.getToughness(inst.uid) : null;
    const basePower = Number.parseInt(card.power, 10);
    const baseTough = Number.parseInt(card.toughness, 10);
    const modified = isCreatureCard(card) && ((Number.isFinite(basePower) && power !== basePower) || (Number.isFinite(baseTough) && toughness !== baseTough));
    const counters = Object.entries(inst.counters || {}).filter(([, n]) => n);
    const keywords = analyzeCard(card).keywords;
    const classes = [
      'mtg-card',
      `ctx-${context}`,
      inst.tapped ? 'is-tapped' : '',
      inst.isToken ? 'is-token' : '',
      selected ? 'is-selected' : '',
      isAttacking ? 'is-attacking' : '',
      isBlocking ? 'is-blocking' : '',
      commander ? 'is-commander' : '',
      hideFace ? 'is-facedown' : '',
      inPile ? 'is-pile-card' : '',
      this.game.isSummoningSick(inst) ? 'is-sick' : '',
      state.players[inst.controller]?.lost ? 'is-dead' : '',
    ].filter(Boolean).join(' ');
    const sleeve = hideFace ? sleeveBackground(owner?.sleeve || 'sleeve-midnight') : sleeveBackground(owner?.sleeve || 'sleeve-midnight');
    const accent = sleeveAccent(owner?.sleeve || 'sleeve-midnight');
    const frameStyle = `background:${sleeve};border-color:${accent}`;
    const statusChips = [];
    if (keywords.includes('flying')) statusChips.push('flying');
    if (keywords.includes('haste')) statusChips.push('haste');
    if (keywords.includes('deathtouch')) statusChips.push('deathtouch');
    if (keywords.includes('lifelink')) statusChips.push('lifelink');
    if (keywords.includes('trample')) statusChips.push('trample');
    if (keywords.includes('vigilance')) statusChips.push('vigilance');
    if (keywords.includes('first strike') || keywords.includes('double strike')) statusChips.push('strike');
    if (inst.attachedTo) statusChips.push('attached');
    return `
      <div class="${classes}" data-uid="${inst.uid}" data-owner="${inst.owner}" data-zone="${inst.zone}" tabindex="0" role="button" aria-label="${esc(card.name)}">
        <div class="card-sleeve" style="${frameStyle}">
          <div class="card-window">
            ${hideFace ? `<div class="card-back" style="background:${sleeve}"><span class="card-back-mark">${icon('logo', 22)}</span><span class="card-back-name">Arcana</span></div>` : `
              ${cardFallback(card)}
              ${cardImage(card, preview ? 'normal' : 'small')}
            `}
          </div>
        </div>
        ${commander ? `<span class="card-crown" title="Commander">${icon('crown', 12)}</span>` : ''}
        ${!hideFace && isCreatureCard(card) ? `<span class="card-pt ${modified ? 'is-modified' : ''}">${power}/${toughness}</span>` : ''}
        ${!hideFace && counters.length ? `<span class="card-counters">${counters.map(([counter, n]) => `<i title="${esc(counter)}">${esc(counter === '+1/+1' ? `+${n}` : counter === '-1/-1' ? `-${n}` : `${counter} ${n}`)}</i>`).join('')}</span>` : ''}
        ${!hideFace && inst.damage ? `<span class="card-damage" title="Damage marked">${inst.damage}</span>` : ''}
        ${!hideFace && statusChips.length ? `<span class="card-keywords">${statusChips.slice(0, 4).map((kw) => `<i title="${esc(kw)}">${esc(kw[0].toUpperCase())}</i>`).join('')}</span>` : ''}
        ${!hideFace && inst.attachedTo ? `<span class="card-attach" title="Attached">${icon('attach', 11)}</span>` : ''}
        ${!hideFace && inst.isToken ? '<span class="card-token">T</span>' : ''}
        ${hideFace ? '<span class="card-hidden-label">Hidden</span>' : ''}
      </div>`;
  }

  renderMulliganOverlay() {
    const state = this.game.state;
    const player = this.game.mulliganPlayer();
    if (!player) return '';
    const online = Boolean(this.online?.active);
    const mine = !online || player.id === this.localSeat;
    if (online && !mine) {
      return `
      <div class="overlay mulligan-overlay">
        <div class="mulligan-card mulligan-waiting">
          <div class="eyebrow"><span class="eyebrow-line"></span> Opening hands</div>
          <h2>${esc(player.name)} is choosing</h2>
          <p>Their opening hand stays hidden. The table deals as soon as every seat keeps.</p>
          <div class="mulligan-wait-spinner">${icon('refresh', 30)}</div>
        </div>
      </div>`;
    }
    const hand = this.game.hand(player.id);
    const needBottom = player.mulligans;
    return `
      <div class="overlay mulligan-overlay">
        <div class="mulligan-card">
          <div class="eyebrow"><span class="eyebrow-line"></span> Opening hand</div>
          <h2>${esc(player.name)}'s mulligan</h2>
          <p>${needBottom ? `London mulligan: put <b>${needBottom}</b> card${needBottom === 1 ? '' : 's'} on the bottom if you keep.` : 'Keep this hand or take a free mulligan.'}</p>
          <div class="mulligan-hand">${hand.map((inst) => this.renderCard(inst, { context: 'hand' })).join('')}</div>
          <div class="mulligan-actions">
            <button class="btn btn-primary" data-action="mulligan-keep">${icon('check', 17)} Keep${needBottom ? ` & bottom ${needBottom}` : ''}</button>
            <button class="btn btn-ghost" data-action="mulligan-redraw">${icon('refresh', 17)} Mulligan (${player.mulligans})</button>
          </div>
        </div>
      </div>`;
  }

  renderWinnerOverlay(winner) {
    return `
      <div class="overlay winner-overlay">
        <div class="winner-card" style="--pc:${winner.color}">
          <div class="winner-crown">${icon('trophy', 42)}</div>
          <div class="eyebrow"><span class="eyebrow-line"></span> The table bows</div>
          <h2>${esc(winner.name)} wins</h2>
          <p>${esc(winner.deckName)} · ${winner.life} life remaining</p>
          <div class="winner-actions">
            ${this.online?.active
              ? `<button class="btn btn-primary" data-action="online-leave">${icon('users', 17)} Back to online lobby</button>`
              : `<button class="btn btn-primary" data-action="new-game">${icon('refresh', 17)} New Game</button>`}
            <button class="btn btn-ghost" data-action="home">${icon('arrowLeft', 17)} Main Menu</button>
          </div>
        </div>
      </div>`;
  }

  renderTargetBanner() {
    const req = this.targeting.reqs[this.targeting.index];
    if (!req) return '';
    return `
      <div class="target-banner" role="status">
        <span class="target-icon">${icon('target', 18)}</span>
        <div class="target-copy"><b>${esc(this.targeting.opts?.sourceName || 'Choose a target')}</b><span>Choose ${esc(req.label || req.type)}${this.targeting.reqs.length > 1 ? ` (${this.targeting.index + 1}/${this.targeting.reqs.length})` : ''}</span></div>
        <div class="target-chosen">${this.targeting.chosen.map((t) => `<i>${esc(this.targetLabel(t))}</i>`).join('')}</div>
        <button class="btn btn-quiet btn-sm" data-action="cancel-target">Cancel</button>
      </div>`;
  }

  targetLabel(target) {
    if (!target) return '';
    if (target.kind === 'player') return this.game.state.players[target.id]?.name || 'Player';
    if (target.kind === 'stack') {
      const item = this.game.state.stack.find((entry) => entry.id === target.id);
      return item?.name || 'Spell';
    }
    return this.game.card(target.uid)?.name || 'Card';
  }

  // ---------------------------------------------------------------------------
  // Scroll preservation and highlights
  // ---------------------------------------------------------------------------

  captureScroll() {
    this.lastRenderScroll.clear();
    for (const el of $$('[data-scroll-key]')) this.lastRenderScroll.set(el.dataset.scrollKey, el.scrollLeft);
    const table = $('.table-wrap');
    if (table) this.lastRenderScroll.set('__table', table.scrollTop);
  }

  restoreScroll() {
    for (const el of $$('[data-scroll-key]')) {
      const value = this.lastRenderScroll.get(el.dataset.scrollKey);
      if (value != null) el.scrollLeft = value;
    }
    const table = $('.table-wrap');
    if (table && this.lastRenderScroll.has('__table')) table.scrollTop = this.lastRenderScroll.get('__table');
  }

  currentTargetRequirement() {
    return this.targeting?.reqs?.[this.targeting.index] || null;
  }

  validTargets(req) {
    if (!req || !this.game) return { cards: new Set(), players: new Set(), stack: new Set() };
    const state = this.game.state;
    const controller = this.targeting?.opts?.controller ?? state.active;
    const cards = new Set();
    const players = new Set();
    const stack = new Set();
    if (req.type === 'player' || req.type === 'opponent' || req.type === 'any') {
      for (const player of state.players) {
        if (player.lost) continue;
        if (req.type === 'opponent' && player.id === controller) continue;
        if (req.type === 'player' || req.type === 'any') players.add(player.id);
        else players.add(player.id);
      }
    }
    if (req.type === 'spell') {
      for (const item of state.stack) if (item.kind === 'spell') stack.add(item.id);
      return { cards, players, stack };
    }
    const candidates = state.players.flatMap((player) => player.battlefield.map((id) => this.game.inst(id))).filter(Boolean);
    for (const inst of candidates) {
      const card = this.game.card(inst.uid);
      if (!card) continue;
      if (req.type === 'creature' && !isCreatureCard(card)) continue;
      if (req.type === 'permanent' && !(isCreatureCard(card) || /artifact|enchantment|planeswalker|battle|land/i.test(card.type_line))) continue;
      if (req.type === 'any' && !(isCreatureCard(card) || /planeswalker|battle/i.test(card.type_line))) continue;
      if (req.filter === 'attacking' && !state.combat?.attackers?.includes(inst.uid)) continue;
      if (req.filter === 'blocking' && !Object.values(state.combat?.blocks || {}).some((list) => list.includes(inst.uid))) continue;
      if (req.filter === 'flying' && !this.game.hasKeyword(inst.uid, 'flying')) continue;
      if (req.filter === 'nonland' && isLandCard(card)) continue;
      if (req.filter === 'artifact' && !/artifact/i.test(card.type_line)) continue;
      if (req.filter === 'enchantment' && !/enchantment/i.test(card.type_line)) continue;
      if (req.filter === 'land' && !isLandCard(card)) continue;
      if (req.filter === 'planeswalker' && !/planeswalker/i.test(card.type_line)) continue;
      if (req.controller === 'you' && inst.controller !== controller) continue;
      if (req.controller === 'opponent' && inst.controller === controller) continue;
      if (inst.controller !== controller && (this.game.hasKeyword(inst.uid, 'hexproof') || this.game.hasKeyword(inst.uid, 'shroud'))) continue;
      cards.add(inst.uid);
    }
    return { cards, players, stack };
  }

  applyTargetHighlights() {
    $$('.is-targetable, .target-player').forEach((el) => el.classList.remove('is-targetable', 'target-player'));
    if (!this.targeting) return;
    const req = this.currentTargetRequirement();
    const valid = this.validTargets(req);
    for (const id of valid.cards) {
      const el = document.querySelector(`[data-uid="${CSS.escape(id)}"]`);
      if (el) el.classList.add('is-targetable');
    }
    for (const pid of valid.players) {
      const el = document.querySelector(`[data-player-head="${pid}"]`);
      if (el) el.classList.add('target-player');
    }
    for (const id of valid.stack) {
      const el = document.querySelector(`[data-stack-id="${CSS.escape(id)}"]`);
      if (el) el.classList.add('is-targetable');
    }
  }

  applyCombatHighlights() {
    const state = this.game?.state;
    if (!state?.combat) return;
    if (state.combat.step === 'declare') {
      for (const inst of this.game.battlefield(state.active)) {
        if (this.game.canAttack(inst.uid)) document.querySelector(`[data-uid="${CSS.escape(inst.uid)}"]`)?.classList.add('can-attack');
      }
    } else if (state.combat.step === 'blockers') {
      for (const inst of this.game.battlefield(state.combat.defender)) {
        if (this.game.canBlock(inst.uid)) document.querySelector(`[data-uid="${CSS.escape(inst.uid)}"]`)?.classList.add('can-block');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Event dispatch
  // ---------------------------------------------------------------------------

  handleClick(event) {
    const actionEl = event.target.closest?.('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      this.runAction(action, actionEl, event);
      return;
    }
    const cardEl = event.target.closest?.('[data-uid]');
    if (cardEl) {
      this.handleCardClick(cardEl.dataset.uid, event);
      return;
    }
    const playerHead = event.target.closest?.('[data-player-head]');
    if (playerHead && this.targeting) {
      this.pickTarget({ kind: 'player', id: Number(playerHead.dataset.playerHead) });
      return;
    }
    const stackItem = event.target.closest?.('[data-stack-id]');
    if (stackItem && this.targeting) {
      this.pickTarget({ kind: 'stack', id: stackItem.dataset.stackId });
    }
  }

  handleChange(event) {
    const el = event.target;
    if (el.matches('[data-field="deck"]')) {
      const index = Number(el.dataset.player);
      const value = el.value;
      if (value.startsWith('demo:')) {
        const id = value.slice(6);
        this.setup.players[index].deckId = value;
        this.setup.players[index].deck = withAutoCommander(getDemoDeck(id), this.carddb);
      } else if (value.startsWith('stored:')) {
        const id = value.slice(7);
        const deck = this.storedDecks.find((d) => d.id === id);
        if (deck) {
          this.setup.players[index].deckId = value;
          this.setup.players[index].deck = withAutoCommander(deck, this.carddb);
        }
      }
      this.saveSetup();
      this.render();
    } else if (el.matches('[data-field="startingLife"]')) {
      this.setup.startingLife = el.value === 'auto' ? 'auto' : Number(el.value);
      this.saveSetup();
      this.render();
    } else if (el.matches('[data-file="deck-import"]')) {
      const file = el.files?.[0];
      if (file) this.readDeckFile(file);
    } else if (el.matches('[data-file="asset-upload"]')) {
      const file = el.files?.[0];
      const kind = el.dataset.kind;
      const player = Number(el.dataset.player);
      if (file) this.uploadAsset(file, kind, player);
    }
  }

  handleInput(event) {
    const el = event.target;
    if (el.matches('[data-field="name"]')) {
      const index = Number(el.dataset.player);
      this.setup.players[index].name = el.value.slice(0, 24);
      this.saveSetup();
      const config = el.closest('[data-player-config]');
      if (config) config.querySelector('.pc-avatar').textContent = firstInitial(el.value);
    }
    if (el.matches('[data-import-text]')) {
      this.importState = this.importState || {};
      this.importState.text = el.value;
      this.updateImportPreview();
    }
  }

  handleKeydown(event) {
    if (event.key === 'Escape') {
      if (this.targeting) {
        this.cancelTargeting();
        return;
      }
      if (this.modalStack.length) {
        const top = this.modalStack[this.modalStack.length - 1];
        if (top.dismissible) top.close();
      }
    }
    if (event.key === 'Enter' && event.target.matches?.('[data-import-text]')) {
      this.updateImportPreview();
    }
  }

  async runAction(action, el) {
    const state = this.game?.state;
    switch (action) {
      case 'home':
        if (this.online?.active || this.online?.inLobby) {
          this.online.session?.leave();
          this.online.active = false;
          this.online.inLobby = false;
          this.online.code = '';
          this.online.members = [];
          this.online.chat = [];
          this.game = null;
          this.stopBots?.();
        }
        this.screen = 'landing';
        this.render();
        break;
      case 'quick-play':
        await this.startDemo();
        break;
      case 'practice-bot':
        await this.startBotPractice();
        break;
      case 'open-online':
        this.screen = 'online';
        this.render();
        break;
      case 'online-create':
        await this.onlineCreate();
        break;
      case 'online-join':
        await this.onlineJoin();
        break;
      case 'online-leave':
        this.onlineLeave();
        break;
      case 'online-copy':
        this.onlineCopyInvite();
        break;
      case 'online-setup':
        this.onlineOpenSetup();
        break;
      case 'online-back':
        this.onlineBackToLobby();
        break;
      case 'online-ready':
        this.onlineToggleReady();
        break;
      case 'online-start':
        await this.startOnlineGame();
        break;
      case 'online-toggle-bots':
        this.onlineToggleBots();
        break;
      case 'online-chat':
        this.onlineSendChat();
        break;
      case 'toggle-bot':
        this.setup.players[Number(el.dataset.player)].bot = !this.setup.players[Number(el.dataset.player)].bot;
        this.saveSetup();
        this.render();
        break;
      case 'setup':
        this.screen = 'setup';
        this.render();
        break;
      case 'continue-game':
        await this.continueGame();
        break;
      case 'player-count':
        this.setPlayerCount(Number(el.dataset.count));
        break;
      case 'toggle-setting':
        this.setup.settings[el.dataset.key] = !this.setup.settings[el.dataset.key];
        this.saveSetup();
        this.render();
        break;
      case 'import-deck':
        this.openDeckImport(Number(el.dataset.player));
        break;
      case 'customize-player':
        this.openCustomize(Number(el.dataset.player), el.dataset.tab);
        break;
      case 'start-game':
        await this.startCustomGame();
        break;
      case 'open-help':
        this.openHelp();
        break;
      case 'open-log':
        this.openLog();
        break;
      case 'open-dice':
        this.openDice();
        break;
      case 'open-customize':
        this.openCustomize(state?.active ?? 0, 'mat');
        break;
      case 'open-menu':
        this.openMenu();
        break;
      case 'life-minus':
        this.adjustLife(Number(el.dataset.player), -1);
        break;
      case 'life-plus':
        this.adjustLife(Number(el.dataset.player), 1);
        break;
      case 'open-pile':
        this.openPile(Number(el.dataset.player), el.dataset.zone);
        break;
      case 'focus-seat':
        this.openSeatFocus(Number(el.dataset.player));
        break;
      case 'next-phase':
        await this.nextPhase();
        break;
      case 'end-turn':
        await this.endTurn();
        break;
      case 'resolve-stack':
        await this.resolveStack();
        break;
      case 'resolve-all':
        await this.resolveAll();
        break;
      case 'view-stack':
        this.openStackView();
        break;
      case 'toggle-attacker':
        if (this.requireLocalTurn && !this.requireLocalTurn('choose attackers')) break;
        this.toggleAttacker(el.dataset.uid);
        break;
      case 'set-defender':
        if (this.requireLocalTurn && !this.requireLocalTurn('choose a defender')) break;
        this.game.setCombatDefender(Number(el.dataset.player));
        this.render();
        break;
      case 'declare-attackers':
        await this.declareAttackers();
        break;
      case 'skip-combat':
        if (this.requireLocalTurn && !this.requireLocalTurn('skip combat')) break;
        await this.game.declareAttackers([], null);
        this.attackerSelection.clear();
        this.render();
        break;
      case 'resolve-combat':
        await this.resolveCombat();
        break;
      case 'clear-blockers':
        if (this.requireLocalTurn && !this.requireLocalTurn('clear blockers')) break;
        this.game.clearBlockers();
        this.blockerSelection = null;
        this.render();
        break;
      case 'mulligan-keep':
        await this.mulliganKeep();
        break;
      case 'mulligan-redraw':
        if (this.localCanAct && !this.localCanAct()) break;
        this.game.mulliganRedraw();
        this.render();
        break;
      case 'cancel-target':
        this.cancelTargeting();
        break;
      case 'new-game':
        this.newGame();
        break;
      case 'close-modal':
        this.closeTopModal();
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Placeholder methods filled in below
  // ---------------------------------------------------------------------------
}

// The methods below are added to the prototype in a second file section so this
// file stays navigable. They are assigned here to keep one import surface.
export function attachUiMethods(proto, methods) {
  Object.assign(proto, methods);
}
