// Online lobby, room lifecycle, and host/guest state streaming.

import { OnlineSession, roomFromUrl } from './net.js';
import { $, esc } from './util.js';
import { icon } from './icons.js';
import { DEMO_DECKS, getDemoDeck, withAutoCommander } from './decks.js';
import { Game } from './engine.js';
import { UI } from './ui.js';

const MAX_SEATS = 4;
const SEAT_COLORS = ['#e2776b', '#83c99a', '#7fb7e8', '#d9b56d'];
const SEAT_MATS = ['mat-obsidian', 'mat-grove', 'mat-tide', 'mat-ivory'];
const SEAT_SLEEVES = ['sleeve-midnight', 'sleeve-verdant', 'sleeve-azure', 'sleeve-ivory'];

function firstInitial(name) {
  return String(name || '?').trim().slice(0, 1).toUpperCase() || '?';
}

Object.assign(UI.prototype, {
  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  seatPosition(index, count) {
    const positions = ({ 2: ['bottom', 'top'], 3: ['bottom', 'top', 'left'], 4: ['bottom', 'top', 'left', 'right'] })[count] || ['bottom', 'top'];
    if (this.online?.active) return positions[((index - this.localSeat) % positions.length + positions.length) % positions.length];
    return positions[index] || 'bottom';
  },

  renderTurnBanner() {
    if (!this.online?.active || !this.game?.state) return '';
    const state = this.game.state;
    if (state.winner != null || state.mulligan) return '';
    if (this.localCanAct()) {
      return `<div class="turn-banner is-mine">${icon('play', 14)} <b>Your turn</b> — ${state.combat?.step === 'blockers' ? 'assign blockers' : 'play a land, cast spells, or attack'}</div>`;
    }
    const active = state.players[state.active];
    return `<div class="turn-banner">${icon('refresh', 14)} <b>${esc(active?.name || 'Opponent')}</b> is thinking… you can still read the table.</div>`;
  },

  initOnline() {
    this.online = {
      session: null,
      active: false,
      inLobby: false,
      isHost: false,
      seat: 0,
      code: '',
      members: [],
      playerCount: 2,
      fillBots: true,
      ready: false,
      connecting: false,
      error: '',
      chat: [],
      lastRev: 0,
      name: this.onlineName || 'Planeswalker',
      pendingCode: roomFromUrl(),
    };
    this.localSeat = 0;
    this.applyingRemote = false;
    if (this.online.pendingCode) {
      this.screen = 'online';
      this.render();
    }
  },

  ensureOnlineSession() {
    if (!this.online.session) {
      this.online.session = new OnlineSession(this);
    }
    return this.online.session;
  },

  onlineDeckFor(seat) {
    const deck = this.setup.players?.[seat]?.deck || getDemoDeck(DEMO_DECKS[seat % DEMO_DECKS.length].id);
    return withAutoCommander(deck, this.carddb);
  },

  deckCatalog() {
    return [
      ...DEMO_DECKS.map((deck) => ({ id: `demo:${deck.id}`, name: deck.name, deck: getDemoDeck(deck.id) })),
      ...(this.storedDecks || []).map((deck) => ({ id: `stored:${deck.id}`, name: deck.name, deck: withAutoCommander(deck, this.carddb) })),
    ];
  },

  async onlineCreate() {
    const name = this.readOnlineName();
    if (!name) {
      this.toast('Choose a name for your planeswalker.', { type: 'error' });
      return;
    }
    this.online.connecting = true;
    this.online.error = '';
    this.render();
    try {
      const session = this.ensureOnlineSession();
      session.name = name;
      this.onlineName = name;
      await session.createRoom(name, this.onlineDeckFor(0)?.name);
    } catch (error) {
      this.online.connecting = false;
      this.online.error = error.message || 'Could not open a room.';
      this.toast(this.online.error, { type: 'error' });
      this.render();
    }
  },

  async onlineJoin() {
    const name = this.readOnlineName();
    const code = (this.online.pendingCode || this.onlineJoinCode || '').trim().toUpperCase();
    if (!name) {
      this.toast('Choose a name for your planeswalker.', { type: 'error' });
      return;
    }
    if (code.length !== 4) {
      this.toast('Room codes are four characters.', { type: 'error' });
      return;
    }
    this.online.connecting = true;
    this.online.error = '';
    this.render();
    try {
      const session = this.ensureOnlineSession();
      session.name = name;
      this.onlineName = name;
      await session.joinRoom(code, name, this.onlineDeckFor(0)?.name);
    } catch (error) {
      this.online.connecting = false;
      this.online.error = error.message || 'Could not join that room.';
      this.toast(this.online.error, { type: 'error' });
      this.render();
    }
  },

  readOnlineName() {
    const input = $('[data-online-name]');
    const value = (input?.value || this.online?.name || '').trim().slice(0, 24);
    if (this.online) this.online.name = value;
    this.onlineName = value;
    return value;
  },

  onlineLeave() {
    this.online.session?.leave();
    this.stopBots?.();
    const name = this.online.name;
    this.online.active = false;
    this.online.inLobby = false;
    this.online.ready = false;
    this.online.code = '';
    this.online.members = [];
    this.online.chat = [];
    this.online.pendingCode = '';
    this.onlineLastMembers = null;
    this.online.isHost = false;
    this.game = null;
    this.screen = 'online';
    this.online.name = name;
    this.render();
    this.toast('You left the online table.');
  },

  onlineCopyInvite() {
    const link = `${location.origin}${location.pathname}?room=${this.online.code}`;
    const done = () => this.toast('Invite link copied. Send it to your friends.', { type: 'success' });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(() => this.toast(link, { duration: 6000 }));
    } else {
      this.toast(link, { duration: 6000 });
    }
  },

  onlineOpenSetup() {
    if (!this.online.inLobby || !this.online.isHost) return;
    this.screen = 'setup';
    this.render();
  },

  onlineBackToLobby() {
    if (!this.online.inLobby) {
      this.screen = 'landing';
      this.render();
      return;
    }
    this.screen = 'online';
    this.render();
  },

  onlineToggleReady() {
    if (!this.online.inLobby || this.online.isHost) return;
    this.online.ready = !this.online.ready;
    this.online.session?.profile({
      ready: this.online.ready,
      deck: this.onlineDeckFor(this.online.seat),
      deckName: this.onlineDeckFor(this.online.seat)?.name,
      name: this.online.name,
    });
    this.render();
  },

  onlineSetPlayerCount(count) {
    if (!this.online.isHost) return;
    this.online.playerCount = Math.max(Math.max(2, this.online.members.length), Math.min(MAX_SEATS, count));
    this.render();
  },

  onlineToggleBots() {
    if (!this.online.isHost) return;
    this.online.fillBots = !this.online.fillBots;
    this.render();
  },

  onlinePickDeck(value) {
    if (!this.online.inLobby) return;
    const catalog = this.deckCatalog().find((entry) => entry.id === value);
    if (!catalog) return;
    const seat = this.online.seat;
    const player = this.setup.players[seat];
    if (player) {
      player.deck = catalog.deck;
      player.deckId = value;
      player.deckName = catalog.name;
    }
    this.saveSetup();
    this.online.session?.profile({
      deck: catalog.deck,
      deckName: catalog.name,
      name: this.online.name,
      ready: this.online.ready,
    });
    if (this.online.isHost) this.onlineDeckFor(seat);
    this.render();
  },

  onlineSendChat() {
    const input = $('[data-online-chat]');
    const text = (input?.value || '').trim();
    if (!text) return;
    this.online.session?.chat(text);
    input.value = '';
  },

  async startOnlineGame() {
    if (!this.online.inLobby || !this.online.isHost) return;
    if (this.online.members.length < 1) {
      this.toast('Invite at least one friend, or play practice instead.', { type: 'error' });
      return;
    }
    if (this.online.connecting) return;
    const members = [...this.online.members].sort((a, b) => a.seat - b.seat);
    const occupied = Math.max(1, ...members.map((member) => member.seat + 1));
    const total = Math.max(2, Math.max(occupied, this.online.playerCount));
    this.online.playerCount = Math.min(MAX_SEATS, total);
    const players = Array.from({ length: this.online.playerCount }, (_, index) => this.setup.players[index] || {
      name: ['You', 'Rival', 'Mira', 'Kael'][index],
      deck: getDemoDeck(DEMO_DECKS[index % DEMO_DECKS.length].id),
      deckId: `demo:${DEMO_DECKS[index % DEMO_DECKS.length].id}`,
      mat: SEAT_MATS[index],
      sleeve: SEAT_SLEEVES[index],
      color: SEAT_COLORS[index],
    });
    for (let index = 0; index < this.online.playerCount; index += 1) {
      const member = members.find((entry) => entry.seat === index);
      if (member) {
        players[index] = {
          ...players[index],
          name: member.name,
          deck: member.deck || players[index].deck,
          deckId: member.deck ? 'online:shared' : players[index].deckId,
          deckName: member.deck?.name || member.deckName || players[index].deck?.name,
          bot: false,
        };
      } else {
        players[index] = {
          ...players[index],
          name: `${players[index].name} (Bot)`,
          bot: this.online.fillBots || index > 0,
        };
      }
    }
    this.setup.playerCount = this.online.playerCount;
    this.setup.players = players;
    this.setup.settings.passDevice = false;
    this.setup.settings.revealHands = false;
    this.saveSetup();
    this.online.startingHost = true;
    await this.startCustomGame();
  },

  onGameChange() {
    this.render();
    if (this.online?.active && !this.applyingRemote) this.queueOnlineBroadcast();
    this.scheduleBots?.();
  },

  queueOnlineBroadcast() {
    if (!this.online?.active || this.online.broadcastQueued) return;
    this.online.broadcastQueued = true;
    setTimeout(() => {
      this.online.broadcastQueued = false;
      if (!this.online?.active || !this.game) return;
      this.online.session?.sendState(this.game.state);
    }, 70);
  },

  applyOnlineState(envelope) {
    if (!envelope?.state || !this.online) return;
    const rev = Number(envelope.rev) || 0;
    if (rev && rev <= this.online.lastRev) return;
    if (envelope.from && envelope.from === this.online.session?.clientId) return;
    this.online.lastRev = Math.max(rev, this.online.lastRev);
    if (this.online.session) this.online.session.rev = Math.max(Number(this.online.session.rev) || 0, rev);
    this.applyingRemote = true;
    try {
      const state = envelope.state;
      for (const card of Object.values(state.cards || {})) this.carddb.put(card, false);
      this.game = new Game(state, {
        onChange: () => this.onGameChange(),
        interact: this.interactionAdapter(),
      });
      this.game.state.settings ||= {};
      this.game.state.settings.passDevice = false;
      this.localSeat = this.online.seat ?? 0;
      this.screen = 'game';
      this.attackerSelection.clear();
      this.blockerSelection = null;
      this.targeting = null;
      this._winnerAnnounced = false;
      this.closeAllModals?.();
      this.render();
      this.persist();
    } catch (error) {
      console.error('[online] bad state', error);
    } finally {
      this.applyingRemote = false;
    }
    if (this.game.state.started && this.game.state.winner == null) this.scheduleBots?.();
  },

  localCanAct() {
    if (!this.online?.active) return true;
    const state = this.game?.state;
    if (!state) return false;
    if (state.winner != null) return false;
    if (state.mulligan) return this.game.mulliganPlayer()?.id === this.localSeat;
    if (state.active === this.localSeat) return true;
    if (state.combat?.step === 'blockers' && state.combat.defender === this.localSeat) return true;
    return false;
  },

  requireLocalTurn(what = 'do that') {
    if (this.localCanAct()) return true;
    const state = this.game?.state;
    const active = state?.players?.[state.active];
    this.toast(`Waiting for ${active?.name || 'the other player'}${this.online?.active ? ' — you can ' + what + ' on your turn' : ''}.`, { type: 'error' });
    return false;
  },

  onlineSeatLabel(pid) {
    if (!this.online?.active) return '';
    if (pid === this.localSeat) return 'You';
    const member = this.online.members.find((entry) => entry.seat === pid);
    if (member) return 'Online';
    return this.game?.state?.players?.[pid]?.bot ? 'Bot' : '';
  },

  // ---------------------------------------------------------------------------
  // Session events
  // ---------------------------------------------------------------------------

  onOnlineStatus() {
    if (!this.online) return;
    if (this.screen === 'online') this.render();
  },

  onOnlineJoined(data) {
    this.online.connecting = false;
    this.online.error = '';
    this.online.code = data.code;
    this.online.seat = data.seat;
    this.online.isHost = Boolean(data.isHost);
    this.online.members = data.members || [];
    this.online.inLobby = true;
    this.online.active = false;
    this.localSeat = data.seat;
    this.screen = 'online';
    this.historyRoom = data.code;
    try {
      const url = new URL(location.href);
      url.searchParams.set('room', data.code);
      history.replaceState(null, '', url);
    } catch { /* history is optional */ }
    const deck = this.onlineDeckFor(data.seat);
    this.online.session?.profile({
      name: this.online.name,
      ready: Boolean(data.isHost),
      deck,
      deckName: deck?.name,
    });
    this.render();
    this.toast(data.isHost ? `Room ${data.code} opened. Invite your friends!` : `Joined room ${data.code}.`, { type: 'success' });
  },

  onOnlineMembers(data) {
    if (!this.online) return;
    this.online.members = data.members || [];
    this.online.isHost = data.host === this.online.session?.clientId || Boolean(this.online.members.find((member) => member.id === this.online.session?.clientId && member.isHost));
    const me = this.online.members.find((member) => member.id === this.online.session?.clientId);
    if (me) {
      this.online.seat = me.seat;
      this.localSeat = me.seat;
      if (this.online.isHost) this.online.ready = true;
    }
    for (const member of this.online.members) {
      const player = this.setup.players[member.seat];
      if (player) player.name = member.name;
    }
    if (this.screen === 'online' || this.screen === 'setup') this.render();
  },

  onOnlineStarted(data) {
    if (!this.online) return;
    this.online.members = data.members || this.online.members;
    this.online.code = data.code || this.online.code;
    this.online.inLobby = false;
    this.online.active = true;
    this.online.started = true;
    this.localSeat = this.online.session?.seat ?? this.online.seat ?? 0;
    if (data.state) this.online.session.rev = Math.max(Number(this.online.session.rev) || 0, 1);
    if (data.from && this.online.session && data.from !== this.online.session.clientId && data.state) {
      this.applyOnlineState({ state: data.state, rev: 1, from: data.from });
    } else if (this.game) {
      this.screen = 'game';
      this.online.lastRev = 1;
      this.online.session.rev = Math.max(1, Number(this.online.session.rev) || 0);
      this.render();
    }
    this.scheduleBots?.();
  },

  onOnlineState(data) {
    if (!this.online?.active) return;
    this.applyOnlineState(data);
  },

  onOnlineChat(data) {
    if (!this.online) return;
    this.online.chat.push({ kind: 'chat', name: data.name, text: data.text });
    if (this.online.chat.length > 40) this.online.chat.shift();
    if (this.screen === 'online') {
      this.render();
      const log = $('[data-online-chat-log]');
      if (log) log.scrollTop = log.scrollHeight;
    }
  },

  onOnlineSystem(data) {
    if (!this.online) return;
    this.online.chat.push({ kind: 'system', text: data.text });
    if (this.online.chat.length > 40) this.online.chat.shift();
    if (this.screen === 'online') this.render();
  },

  onOnlineError(message) {
    this.online.connecting = false;
    this.online.error = message;
    this.toast(message, { type: 'error' });
    if (this.screen === 'online') this.render();
  },

  onOnlineDisconnect(message, hard) {
    this.toast(message, { type: 'error' });
    if (hard) {
      this.online.active = false;
      this.online.inLobby = false;
      this.online.code = '';
      this.online.connecting = false;
      this.online.error = message;
      this.stopBots?.();
      this.screen = 'online';
      this.render();
    }
  },

  // ---------------------------------------------------------------------------
  // Screens
  // ---------------------------------------------------------------------------

  renderOnline(app) {
    if (this.online?.inLobby) {
      app.innerHTML = this.renderOnlineLobby();
    } else {
      app.innerHTML = this.renderOnlineGate();
    }
    this.bindOnlineScreen();
  },

  renderOnlineGate() {
    const online = this.online;
    const status = online.connecting ? 'Opening the gate…' : online.error ? esc(online.error) : 'Rooms are relayed by the Arcana table server.';
    const code = online.pendingCode || '';
    return `
      <div class="screen online-screen">
        <div class="online-aura"></div>
        <header class="setup-head">
          <button class="btn btn-quiet btn-back" data-action="home">${icon('arrowLeft', 18)} Back</button>
          <div class="brand brand-small">
            <span class="brand-mark">${icon('logo', 20)}</span>
            <span class="brand-text">Arcana <em>Table</em></span>
          </div>
          <div class="setup-head-actions"><span class="nav-pill">${icon('users', 14)} Online rooms</span></div>
        </header>
        <main class="online-gate">
          <section class="online-gate-copy">
            <div class="eyebrow"><span class="eyebrow-line"></span> Gather across the wire</div>
            <h1>The table is <em>open.</em></h1>
            <p class="hero-lede">Share a four-letter room code, gather two to four planeswalkers, and play the same table from anywhere. No account, no install — just a link and a deck.</p>
            <div class="online-feature-row">
              <div><span>${icon('users', 18)}</span><b>2–4 seats</b><small>Host or join a room</small></div>
              <div><span>${icon('layers', 18)}</span><b>Live table</b><small>Every move syncs</small></div>
              <div><span>${icon('sparkles', 18)}</span><b>Bots welcome</b><small>Empty seats fill with rivals</small></div>
            </div>
            <div class="online-room-art" aria-hidden="true">
              <div class="art-ring ring-a"></div><div class="art-ring ring-b"></div>
              <div class="art-seat a">${icon('flame', 22)}</div>
              <div class="art-seat b">${icon('moon', 22)}</div>
              <div class="art-seat c">${icon('sparkles', 22)}</div>
              <div class="art-core">${icon('logo', 34)}</div>
            </div>
          </section>
          <aside class="online-gate-panel panel">
            <div class="online-panel-head">
              <div class="summary-rune">${icon('users', 28)}</div>
              <h2>Open a table</h2>
              <p>Create a room, then send the invite link.</p>
            </div>
            <label class="field">
              <span>Your name</span>
              <input data-online-name value="${esc(online.name || '')}" maxlength="24" placeholder="Planeswalker">
            </label>
            <button class="btn btn-primary btn-start" data-action="online-create" ${online.connecting ? 'disabled' : ''}>${icon('sparkles', 18)} Create a room</button>
            <div class="online-divider"><span>or join a friend</span></div>
            <div class="online-join-row">
              <input class="room-code-input" data-online-code value="${esc(code)}" maxlength="4" placeholder="CODE" aria-label="Room code" spellcheck="false" autocapitalize="characters">
              <button class="btn btn-ghost" data-action="online-join" ${online.connecting ? 'disabled' : ''}>Join</button>
            </div>
            <div class="online-status ${online.error ? 'is-error' : ''}">${icon(online.error ? 'alert' : online.connecting ? 'refresh' : 'info', 14)} <span>${status}</span></div>
            <p class="online-footnote">Online play needs the bundled game server. Practice against bots and hotseat play work without a network.</p>
          </aside>
        </main>
      </div>`;
  },

  renderOnlineLobby() {
    const online = this.online;
    const me = online.members.find((member) => member.id === online.session?.clientId);
    const count = Math.max(2, Math.min(MAX_SEATS, online.playerCount));
    const seats = Array.from({ length: count }, (_, seat) => {
      const member = online.members.find((entry) => entry.seat === seat);
      const player = this.setup.players[seat];
      return this.renderLobbySeat(seat, member, player);
    }).join('');
    const readyGuests = online.members.filter((member) => !member.isHost);
    const allReady = readyGuests.every((member) => member.ready);
    const canStart = online.isHost && online.members.length >= 1 && allReady;
    const catalog = this.deckCatalog();
    const myDeck = this.onlineDeckFor(online.seat);
    const myDeckValue = catalog.find((entry) => entry.deck?.id === myDeck?.id)?.id || catalog[0]?.id;
    return `
      <div class="screen online-lobby-screen">
        <div class="online-aura"></div>
        <header class="setup-head">
          <button class="btn btn-quiet btn-back" data-action="online-leave">${icon('arrowLeft', 18)} Leave</button>
          <div class="brand brand-small">
            <span class="brand-mark">${icon('logo', 20)}</span>
            <span class="brand-text">Arcana <em>Table</em></span>
          </div>
          <div class="setup-head-actions">
            <span class="online-connection ${online.session?.status === 'online' ? 'is-on' : ''}">${icon('sparkles', 14)} ${online.session?.status === 'online' ? 'Relay connected' : 'Reconnecting…'}</span>
          </div>
        </header>
        <main class="online-lobby">
          <section class="lobby-main">
            <div class="lobby-head">
              <div>
                <div class="eyebrow"><span class="eyebrow-line"></span> Room ${esc(online.code)}</div>
                <h1>Gather your <em>table.</em></h1>
                <p class="lobby-lede">${online.isHost ? 'You are the host. Set the seats, then start when everyone is ready.' : 'The host sets the table. Pick your deck and mark yourself ready.'}</p>
              </div>
              <div class="lobby-code-card">
                <span>Room code</span>
                <b>${esc(online.code)}</b>
                <div class="lobby-code-actions">
                  <button class="btn btn-ghost btn-sm" data-action="online-copy">${icon('link', 14)} Copy invite</button>
                </div>
              </div>
            </div>
            <div class="lobby-seats">${seats}</div>
            <div class="lobby-chat panel">
              <div class="lobby-chat-head">${icon('chat', 16)} Table talk <span>${online.chat.length}</span></div>
              <div class="lobby-chat-log" data-online-chat-log>
                ${online.chat.length ? online.chat.map((entry) => entry.kind === 'system'
                  ? `<div class="chat-line is-system">${esc(entry.text)}</div>`
                  : `<div class="chat-line"><b>${esc(entry.name)}</b><span>${esc(entry.text)}</span></div>`).join('') : '<div class="chat-line is-system">The table is quiet. Say hello while you wait.</div>'}
              </div>
              <div class="lobby-chat-input">
                <input data-online-chat maxlength="280" placeholder="Message the table…" aria-label="Chat message">
                <button class="btn btn-ghost btn-sm" data-action="online-chat">Send</button>
              </div>
            </div>
          </section>
          <aside class="lobby-side">
            <div class="panel lobby-panel">
              <div class="summary-rune">${icon('users', 28)}</div>
              <h2>Table setup</h2>
              <div class="summary-list">
                <div><span>Seats</span><b>${count}</b></div>
                <div><span>Connected</span><b>${online.members.length}</b></div>
                <div><span>Bots</span><b>${Math.max(0, count - online.members.length)}</b></div>
                <div><span>Host</span><b>${esc(online.members.find((member) => member.isHost)?.name || '—')}</b></div>
              </div>
              ${online.isHost ? `
                <label class="field"><span>Seats at the table</span>
                  <select data-online-seat-count>
                    ${[2, 3, 4].map((n) => `<option value="${n}" ${n === count ? 'selected' : ''} ${n < online.members.length ? 'disabled' : ''}>${n} players</option>`).join('')}
                  </select>
                </label>
                <button class="toggle-row ${online.fillBots ? 'is-on' : ''}" data-action="online-toggle-bots" role="switch" aria-checked="${online.fillBots}">
                  <span class="toggle-copy"><b>Fill empty seats with bots</b><small>Keep the table lively while friends join.</small></span>
                  <span class="switch"><i></i></span>
                </button>
                <button class="btn btn-ghost btn-start" data-action="online-setup">${icon('settings', 17)} Edit decks & table</button>
                <button class="btn btn-primary btn-start" data-action="online-start" ${canStart ? '' : 'disabled'}>${icon('play', 18)} Start online game</button>
                <p class="summary-hint">${allReady ? 'Everyone is ready. Deal the opening hands.' : 'Waiting for every guest to ready up.'}</p>
              ` : `
                <label class="field"><span>Your deck</span>
                  <select data-online-deck>
                    ${catalog.map((entry) => `<option value="${esc(entry.id)}" ${entry.id === myDeckValue ? 'selected' : ''}>${esc(entry.name)}</option>`).join('')}
                  </select>
                </label>
                <div class="lobby-ready-state ${online.ready ? 'is-ready' : ''}">${icon(online.ready ? 'check' : 'info', 16)} ${online.ready ? 'You are ready' : 'Pick a deck, then ready up'}</div>
                <button class="btn ${online.ready ? 'btn-ghost' : 'btn-primary'} btn-start" data-action="online-ready">${icon(online.ready ? 'refresh' : 'check', 18)} ${online.ready ? 'Not ready yet' : 'Ready to play'}</button>
                <p class="summary-hint">The host deals once every guest is ready.</p>
              `}
            </div>
            <div class="panel note-panel">
              <div class="note-icon">${icon('info', 18)}</div>
              <div><b>Live table</b><p>Hands are hidden from the other seats. The table state streams after every move, and the host fills empty seats with practice bots.</p></div>
            </div>
          </aside>
        </main>
      </div>`;
  },

  renderLobbySeat(seat, member, player) {
    const isMe = member && member.id === this.online.session?.clientId;
    const isHost = member?.isHost;
    const bot = !member;
    const name = member?.name || player?.name || `Seat ${seat + 1}`;
    const deckName = member?.deck?.name || member?.deckName || player?.deck?.name || 'No deck';
    const stateLabel = member ? isHost ? 'Host' : member.ready ? 'Ready' : 'Waiting' : this.online.fillBots ? 'Practice bot' : 'Open seat';
    return `
      <article class="lobby-seat ${member ? 'is-filled' : 'is-empty'} ${isMe ? 'is-me' : ''} ${isHost ? 'is-host' : ''}" style="--pc:${SEAT_COLORS[seat]}">
        <div class="lobby-seat-top">
          <div class="lobby-avatar">${bot ? icon('sparkles', 20) : firstInitial(name)}${isMe ? '<span class="you-dot">You</span>' : ''}</div>
          <div class="lobby-seat-id">
            <span class="lobby-seat-label">Seat ${seat + 1}</span>
            <b>${esc(name)}</b>
            <small>${esc(deckName)}</small>
          </div>
          <span class="lobby-state ${member?.ready || isHost ? 'is-ready' : ''} ${bot ? 'is-bot' : ''}">${stateLabel}</span>
        </div>
        <div class="lobby-seat-foot">
          <span>${isHost ? icon('crown', 12) + ' Host' : bot ? icon('sparkles', 12) + ' Bot' : icon('users', 12) + ' Online'}</span>
          ${isMe && !isHost ? `<span class="lobby-seat-you">Your seat</span>` : ''}
        </div>
      </article>`;
  },

  bindOnlineScreen() {
    const deck = $('[data-online-deck]');
    deck?.addEventListener('change', () => this.onlinePickDeck(deck.value));
    const count = $('[data-online-seat-count]');
    count?.addEventListener('change', () => this.onlineSetPlayerCount(Number(count.value)));
    const chat = $('[data-online-chat]');
    chat?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.onlineSendChat();
      }
    });
    const code = $('[data-online-code]');
    code?.addEventListener('input', () => {
      code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      this.online.pendingCode = code.value;
    });
    const name = $('[data-online-name]');
    name?.addEventListener('input', () => {
      this.online.name = name.value.slice(0, 24);
      this.onlineName = this.online.name;
    });
    const log = $('[data-online-chat-log]');
    if (log) log.scrollTop = log.scrollHeight;
  },
});

