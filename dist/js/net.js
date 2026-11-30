// Online rooms over a small WebSocket relay (see server.py).

const RECONNECT_LIMIT = 1;

export class OnlineSession {
  constructor(ui) {
    this.ui = ui;
    this.socket = null;
    this.status = 'offline';
    this.roomCode = null;
    this.clientId = null;
    this.seat = null;
    this.isHost = false;
    this.members = [];
    this.started = false;
    this.rev = 0;
    this.name = 'Planeswalker';
    this.deckName = 'Demo deck';
    this._queue = [];
    this._connecting = null;
    this._closedByUs = false;
    this._reconnects = 0;
  }

  get connected() {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  get inRoom() {
    return Boolean(this.roomCode);
  }

  endpoint() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${location.host}/ws`;
  }

  ensure() {
    if (this.connected) return Promise.resolve();
    if (this._connecting) return this._connecting;
    this.status = 'connecting';
    this.ui.onOnlineStatus?.();
    this._connecting = new Promise((resolve, reject) => {
      let settled = false;
      let socket;
      try {
        socket = new WebSocket(this.endpoint());
      } catch (error) {
        this._connecting = null;
        this.status = 'offline';
        this.ui.onOnlineStatus?.();
        reject(error);
        return;
      }
      this.socket = socket;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { socket.close(); } catch { /* already gone */ }
        this._connecting = null;
        this.status = 'offline';
        this.ui.onOnlineStatus?.();
        reject(new Error('The online relay did not answer. Start the game with server.py to play online.'));
      }, 7000);

      socket.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.status = 'online';
        this._connecting = null;
        this._reconnects = 0;
        this.ui.onOnlineStatus?.();
        for (const message of this._queue.splice(0)) this.rawSend(message);
        resolve();
      });
      socket.addEventListener('message', (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        this.dispatch(data);
      });
      socket.addEventListener('close', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this._connecting = null;
          this.status = 'offline';
          this.ui.onOnlineStatus?.();
          reject(new Error('Could not reach the online relay.'));
          return;
        }
        const wasInRoom = Boolean(this.roomCode);
        this.socket = null;
        this.status = 'offline';
        this.ui.onOnlineStatus?.();
        if (!this._closedByUs && wasInRoom && this._reconnects < RECONNECT_LIMIT) {
          this._reconnects += 1;
          this.ui.onOnlineDisconnect?.('The relay connection dropped. Rejoining…', false);
          this.ensure().then(() => {
            if (this.started) this.send({ t: 'join', code: this.roomCode, name: this.name, deckName: this.deckName });
            else this.rejoin();
          }).catch(() => this.ui.onOnlineDisconnect?.('The relay connection was lost.', true));
        } else if (!this._closedByUs && wasInRoom) {
          this.ui.onOnlineDisconnect?.('The relay connection was lost.', true);
        }
      });
      socket.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this._connecting = null;
          this.status = 'offline';
          this.ui.onOnlineStatus?.();
          reject(new Error('The online relay refused the connection.'));
        }
      });
    });
    return this._connecting;
  }

  rejoin() {
    if (!this.roomCode) return;
    this.send({ t: 'join', code: this.roomCode, name: this.name, deckName: this.deckName });
  }

  rawSend(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  send(message) {
    if (this.connected) this.rawSend(message);
    else this._queue.push(message);
  }

  dispatch(data) {
    switch (data.t) {
      case 'joined':
        this.roomCode = data.code;
        this.seat = data.seat;
        this.clientId = data.clientId;
        this.isHost = Boolean(data.isHost);
        this.members = data.members || [];
        this.started = false;
        this.ui.onOnlineJoined?.(data);
        break;
      case 'members':
        this.members = data.members || [];
        this.isHost = data.host === this.clientId || Boolean(this.members.find((m) => m.id === this.clientId && m.isHost));
        this.ui.onOnlineMembers?.(data);
        break;
      case 'started':
        this.started = true;
        this.members = data.members || this.members;
        this.ui.onOnlineStarted?.(data);
        break;
      case 'state':
        this.ui.onOnlineState?.(data);
        break;
      case 'chat':
        this.ui.onOnlineChat?.(data);
        break;
      case 'system':
        this.ui.onOnlineSystem?.(data);
        break;
      case 'error':
        this.ui.onOnlineError?.(data.message || 'Online room error.');
        break;
      case 'left':
        this.roomCode = null;
        this.seat = null;
        this.started = false;
        break;
      default:
        break;
    }
  }

  async createRoom(name, deckName) {
    this.name = name || this.name;
    this.deckName = deckName || this.deckName;
    this._closedByUs = false;
    await this.ensure();
    this.send({ t: 'create', name: this.name, deckName: this.deckName });
  }

  async joinRoom(code, name, deckName) {
    this.name = name || this.name;
    this.deckName = deckName || this.deckName;
    this._closedByUs = false;
    await this.ensure();
    this.send({ t: 'join', code: String(code || '').trim().toUpperCase(), name: this.name, deckName: this.deckName });
  }

  profile({ name, deckName, ready, deck } = {}) {
    if (name != null) this.name = name;
    if (deckName != null) this.deckName = deckName;
    if (deck != null) this.deck = deck;
    this.ready = ready;
    this.send({ t: 'profile', name: this.name, deckName: this.deckName, ready: Boolean(ready), deck });
  }

  start(state) {
    this.send({ t: 'start', state });
  }

  sendState(state) {
    if (!this.started || !this.connected) return;
    this.rev = Math.max(1, Number(this.rev) || 0) + 1;
    this.rawSend({ t: 'state', state, rev: this.rev });
  }

  chat(text) {
    this.send({ t: 'chat', text, time: Date.now() });
  }

  leave() {
    this._closedByUs = true;
    if (this.connected) this.rawSend({ t: 'leave' });
    this.roomCode = null;
    this.seat = null;
    this.started = false;
    this.members = [];
    try { this.socket?.close(); } catch { /* noop */ }
    this.socket = null;
    this.status = 'offline';
    this._queue = [];
    this._connecting = null;
  }
}

export function roomFromUrl() {
  try {
    return new URLSearchParams(location.search).get('room')?.toUpperCase() || '';
  } catch {
    return '';
  }
}
