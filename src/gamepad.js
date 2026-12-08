// Console controller support built on the Gamepad API.
// Standard mapping (Xbox / PlayStation / Switch Pro style):
//   left stick move, right stick look, RT fire, LT focus,
//   A jump, B kick, X use, Y swap, Start pause, L3 sprint.

export const PAD = {
  A: 0, B: 1, X: 2, Y: 3,
  LB: 4, RB: 5, LT: 6, RT: 7,
  VIEW: 8, MENU: 9, LS: 10, RS: 11,
  UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
};

const clamp01 = v => Math.max(0, Math.min(1, v));

function radialDeadzone(x, y, threshold) {
  const len = Math.hypot(x, y);
  if (len <= threshold) return [0, 0];
  const scale = ((len - threshold) / (1 - threshold)) / len;
  return [x * scale, y * scale];
}

function buttonValue(button) {
  if (!button) return 0;
  if (typeof button.value === 'number') return clamp01(button.value);
  return button.pressed ? 1 : 0;
}

export class GamepadInput {
  constructor() {
    this.index = -1;
    this.id = '';
    this.connected = false;
    this.pad = null;
    this.buttons = [];
    this.prev = [];
    this.edge = [];
    this.moveX = 0;
    this.moveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.fire = false;
    this.aim = false;
    this.sprint = false;
    this.activity = false;
    this.onConnect = null;
    this.onDisconnect = null;

    window.addEventListener('gamepadconnected', e => this._connect(e.gamepad));
    window.addEventListener('gamepaddisconnected', e => {
      if (this.index === e.gamepad.index) this._disconnect();
    });
  }

  _connect(pad) {
    if (!pad) return;
    const changed = !this.connected || this.index !== pad.index || this.id !== pad.id;
    this.index = pad.index;
    this.id = pad.id || 'CONTROLLER';
    this.pad = pad;
    this.connected = true;
    if (changed) {
      this.buttons = [];
      this.prev = [];
      this.edge = [];
      if (this.onConnect) this.onConnect(pad);
    }
  }

  _disconnect() {
    const wasConnected = this.connected;
    this.index = -1;
    this.id = '';
    this.pad = null;
    this.connected = false;
    this.buttons = [];
    this.prev = [];
    this.edge = [];
    this.moveX = this.moveY = this.lookX = this.lookY = 0;
    this.fire = this.aim = this.sprint = false;
    this.activity = false;
    if (wasConnected && this.onDisconnect) this.onDisconnect();
  }

  poll() {
    let pads = [];
    try {
      pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    } catch {
      pads = [];
    }

    let pad = null;
    if (this.index >= 0 && pads[this.index]) pad = pads[this.index];
    if (!pad) {
      for (const candidate of pads) {
        if (candidate && candidate.connected && candidate.mapping === 'standard') { pad = candidate; break; }
      }
    }
    if (!pad) {
      for (const candidate of pads) {
        if (candidate && candidate.connected) { pad = candidate; break; }
      }
    }
    if (!pad) {
      if (this.connected) this._disconnect();
      this.activity = false;
      return;
    }

    if (!this.connected || this.index !== pad.index) this._connect(pad);
    else this.pad = pad;

    this.prev = this.buttons;
    this.buttons = Array.from(pad.buttons || [], b => !!b && (b.pressed || buttonValue(b) > 0.5));
    this.edge = this.buttons.map((pressed, i) => pressed && !this.prev[i]);

    const [mx, my] = radialDeadzone(pad.axes?.[0] || 0, pad.axes?.[1] || 0, 0.18);
    this.moveX = mx;
    this.moveY = -my; // Gamepad Y grows downward; movement wants +forward.

    const [lx, ly] = radialDeadzone(pad.axes?.[2] || 0, pad.axes?.[3] || 0, 0.14);
    this.lookX = lx;
    this.lookY = ly;

    const rt = buttonValue(pad.buttons?.[PAD.RT]);
    const lt = buttonValue(pad.buttons?.[PAD.LT]);
    this.fire = this.buttons[PAD.RT] || rt > 0.35;
    this.aim = this.buttons[PAD.LT] || lt > 0.35;
    this.sprint = this.buttons[PAD.LS];

    this.activity = this.edge.some(Boolean) ||
      Math.abs(this.moveX) > 0.01 || Math.abs(this.moveY) > 0.01 ||
      Math.abs(this.lookX) > 0.01 || Math.abs(this.lookY) > 0.01 ||
      this.fire || this.aim || this.sprint;
  }

  pressed(button) {
    return !!this.buttons[button];
  }

  justPressed(button) {
    return !!this.edge[button];
  }

  rumble(strength = 0.4, duration = 80) {
    const actuator = this.pad?.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    try {
      const result = actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        weakMagnitude: clamp01(strength * 0.8),
        strongMagnitude: clamp01(strength),
      });
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Haptics are optional; some browsers expose no-op or unsupported actuators.
    }
  }
}
