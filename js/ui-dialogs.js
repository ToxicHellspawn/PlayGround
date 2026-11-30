// Modal dialogs, deck import, artwork customization, and rules prompts.

import { UI } from './ui.js';
import { $, esc, sleep } from './util.js';
import { icon } from './icons.js';
import {
  MATS, SLEEVES, matById, matBackground, saveUploadedAsset, sleeveAccent, sleeveBackground,
  sleeveById,
} from './assets.js';
import { deckStats, normalizeImportedDeck, parseManaBox, withAutoCommander } from './decks.js';

function importPreviewHtml(parsed, name) {
  if (!parsed) {
    return `<div class="import-empty">${icon('upload', 22)}<span>Paste a deck list or choose a ManaBox export to see a preview.</span></div>`;
  }
  const colors = (parsed.colors || []).map((color) => `<span class="ms ms-${esc(color.toLowerCase())}">${esc(color)}</span>`).join('');
  const warnings = (parsed.errors || []).map((warning) => `<div class="import-warning">${icon('alert', 14)} ${esc(warning)}</div>`).join('');
  return `
    <div class="import-preview-card">
      <div class="import-preview-head">
        <div>
          <b>${esc(name || parsed.name || 'Imported Deck')}</b>
          <span>${parsed.total || 0} cards${parsed.commander?.length ? ` · ${parsed.commander.reduce((n, e) => n + e.count, 0)} commander` : ''}</span>
        </div>
        <div class="import-colors">${colors || '<span class="muted">Colorless</span>'}</div>
      </div>
      <div class="import-preview-stats">
        <span><b>${parsed.entries?.reduce((n, e) => n + e.count, 0) || 0}</b> main</span>
        <span><b>${parsed.sideboard?.reduce((n, e) => n + e.count, 0) || 0}</b> side</span>
        <span><b>${parsed.commander?.reduce((n, e) => n + e.count, 0) || 0}</b> command</span>
      </div>
      ${warnings}
    </div>`;
}

function assetTile(asset, selected) {
  const isMat = asset.kind === 'mat';
  return `
    <button class="asset-tile ${selected ? 'is-selected' : ''}" data-pick-asset="${esc(asset.id)}" data-pick-kind="${asset.kind}" title="${esc(asset.name)}">
      <span class="asset-tile-art ${isMat ? 'is-mat' : 'is-sleeve'}" style="background:${isMat ? matBackground(asset.id) : sleeveBackground(asset.id)}">
        ${isMat ? `<span class="asset-tile-mark">${icon('logo', 18)}</span>` : `<span class="asset-tile-sleeve" style="border-color:${sleeveAccent(asset.id)}">${icon('logo', 14)}</span>`}
      </span>
      <span class="asset-tile-name">${esc(asset.name)}</span>
      ${asset.uploaded ? `<span class="asset-tile-badge">Yours</span>` : ''}
    </button>`;
}

Object.assign(UI.prototype, {
  // ---------------------------------------------------------------------------
  // Modal infrastructure
  // ---------------------------------------------------------------------------

  openModal({
    title = '', body = '', size = 'normal', className = '', kind = 'dialog',
    dismissible = true, footer = '', onClose = null,
  } = {}) {
    const root = $('#modal-root');
    if (!root) return { el: document.createElement('div'), close: () => {} };
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.dataset.kind = kind;
    overlay.innerHTML = `
      <div class="modal modal-${esc(size)} ${esc(className)}" role="dialog" aria-modal="true" aria-label="${esc(title || 'Dialog')}">
        <header class="modal-head">
          <div class="modal-title">${esc(title || '')}</div>
          ${dismissible ? `<button class="icon-btn modal-close" data-close title="Close" aria-label="Close">${icon('close', 19)}</button>` : ''}
        </header>
        <div class="modal-body">${body}</div>
        ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
      </div>`;
    root.appendChild(overlay);
    requestAnimationFrame(() => {
      overlay.classList.add('is-visible');
      overlay.querySelector('button, input, textarea, select')?.focus({ preventScroll: true });
    });

    let closed = false;
    const item = {
      el: overlay,
      dismissible,
      close: () => {
        if (closed) return;
        closed = true;
        overlay.classList.remove('is-visible');
        this.modalStack = this.modalStack.filter((entry) => entry !== item);
        setTimeout(() => overlay.remove(), 180);
        onClose?.();
      },
    };
    this.modalStack.push(item);

    overlay.querySelector('[data-close]')?.addEventListener('click', (event) => {
      event.stopPropagation();
      item.close();
    });
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay && dismissible) item.close();
    });
    return item;
  },

  closeTopModal() {
    const top = this.modalStack[this.modalStack.length - 1];
    if (top) top.close();
  },

  closeAllModals() {
    for (const item of [...this.modalStack].reverse()) item.close();
    this.modalStack = [];
  },

  // ---------------------------------------------------------------------------
  // Deck import
  // ---------------------------------------------------------------------------

  openDeckImport(playerIndex = 0) {
    this.importState = { player: playerIndex, text: '', parsed: null, name: '' };
    const body = `
      <div class="import-layout">
        <div class="import-input">
          <div class="import-heading">
            <span class="eyebrow"><span class="eyebrow-line"></span> ManaBox, CSV, or plain text</span>
            <h3>Import a deck for ${esc(this.setup.players[playerIndex]?.name || `Seat ${playerIndex + 1}`)}</h3>
            <p>Paste a deck list, or upload a <b>.txt</b>, <b>.csv</b>, or ManaBox export. Sections named Commander and Sideboard are detected automatically, and a commander is chosen for you if the list has none.</p>
          </div>
          <label class="field import-name-field">
            <span>Deck name</span>
            <input type="text" data-import-name maxlength="48" placeholder="My imported deck" value="">
          </label>
          <label class="field">
            <span>Deck list</span>
            <textarea data-import-text rows="11" spellcheck="false" placeholder="Deck Name: My Deck&#10;&#10;1 Sol Ring (LTC) 289&#10;4 Lightning Bolt (2XM) 129&#10;20 Mountain (DMU) 273&#10;&#10;Commander&#10;1 Krenko, Mob Boss (JMP) 26"></textarea>
          </label>
          <div class="import-file-row">
            <label class="btn btn-ghost btn-sm file-button">
              ${icon('upload', 15)} Choose file
              <input type="file" accept=".txt,.csv,text/plain,text/csv" data-file="deck-import" data-player="${playerIndex}">
            </label>
            <span class="form-note">Nothing leaves your device. Card data is looked up from Scryfall and cached.</span>
          </div>
        </div>
        <aside class="import-side">
          <div class="import-side-title">${icon('cards', 16)} Preview</div>
          <div data-import-preview>${importPreviewHtml(null)}</div>
          <div class="import-tips">
            <b>Accepted formats</b>
            <span>1 Sol Ring (LTC) 289</span>
            <span>1x Sol Ring [LTC] 289 *F*</span>
            <span>Sol Ring</span>
            <span>Quantity,Name,Set,Collector Number</span>
          </div>
        </aside>
      </div>`;
    const modal = this.openModal({
      title: 'Import deck',
      body,
      size: 'wide',
      kind: 'import',
      footer: `<span class="modal-foot-note" data-import-status>${icon('info', 14)} Waiting for a deck list.</span>
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" data-confirm-import disabled>${icon('check', 16)} Use this deck</button>`,
    });
    this.importModal = modal;

    modal.el.querySelector('[data-import-name]')?.addEventListener('input', () => {
      this.importState.name = modal.el.querySelector('[data-import-name]').value;
    });
    modal.el.querySelector('[data-confirm-import]')?.addEventListener('click', () => {
      this.commitDeckImport();
    });
    this.updateImportPreview();
  },

  async readDeckFile(file) {
    if (!this.importState) return;
    try {
      const text = await file.text();
      this.importState.text = text;
      this.importState.fileName = file.name;
      const textarea = document.querySelector('[data-import-text]');
      if (textarea) textarea.value = text;
      const nameInput = document.querySelector('[data-import-name]');
      if (nameInput && !nameInput.value.trim()) {
        const guessed = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        nameInput.value = guessed.slice(0, 48);
        this.importState.name = nameInput.value;
      }
      this.updateImportPreview();
    } catch (error) {
      console.error(error);
      this.toast('That deck file could not be read.', { type: 'error' });
    }
  },

  updateImportPreview() {
    if (!this.importState) return;
    const text = this.importState.text || '';
    const nameInput = document.querySelector('[data-import-name]');
    const name = nameInput?.value.trim() || this.importState.name || '';
    const parsed = text.trim() ? parseManaBox(text, name || 'Imported Deck') : null;
    this.importState.parsed = parsed;
    const preview = document.querySelector('[data-import-preview]');
    if (preview) preview.innerHTML = importPreviewHtml(parsed, name);
    const confirm = document.querySelector('[data-confirm-import]');
    if (confirm) confirm.disabled = !parsed?.ok;
    const status = document.querySelector('[data-import-status]');
    if (status) {
      if (!parsed) status.innerHTML = `${icon('info', 14)} Waiting for a deck list.`;
      else if (!parsed.ok) status.innerHTML = `${icon('alert', 14)} No readable cards yet.`;
      else status.innerHTML = `${icon('check', 14)} ${parsed.total} cards ready · ${parsed.errors?.length ? `${parsed.errors.length} note${parsed.errors.length === 1 ? '' : 's'}` : 'looks good'}.`;
    }
  },

  async commitDeckImport() {
    const parsed = this.importState?.parsed;
    if (!parsed?.ok) {
      this.toast('Add at least one card before importing.', { type: 'error' });
      return;
    }
    const nameInput = document.querySelector('[data-import-name]');
    const name = nameInput?.value.trim() || parsed.name || 'Imported Deck';
    const imported = normalizeImportedDeck(parsed, name);
    const entries = [...(imported.entries || []), ...(imported.commander || [])];
    const missing = entries.filter((entry) => !this.carddb.find(entry));
    if (missing.length) await this.showFetchProgress(missing, 'Preparing your deck');
    const deck = withAutoCommander(imported, this.carddb);
    this.storedDecks = [deck, ...this.storedDecks.filter((entry) => entry.name !== deck.name || entry.source !== 'import')].slice(0, 40);
    this.saveDecks();
    const player = this.setup.players[this.importState.player];
    if (player) {
      player.deck = deck;
      player.deckId = `stored:${deck.id}`;
      this.saveSetup();
    }
    this.closeAllModals();
    this.screen = 'setup';
    this.render();
    this.toast(`${deck.name} imported for ${player?.name || 'the seat'}.`, { type: 'success' });
  },

  // ---------------------------------------------------------------------------
  // Playmats and sleeves
  // ---------------------------------------------------------------------------

  openCustomize(playerIndex = 0, tab = 'mat') {
    const pid = Math.max(0, Math.min((this.game?.state.players.length || this.setup.players.length) - 1, Number(playerIndex) || 0));
    this.customizeState = { player: pid, tab: tab === 'sleeve' ? 'sleeve' : 'mat' };
    const player = this.game?.state.players[pid] || this.setup.players[pid];
    if (!player) return;
    const kind = this.customizeState.tab;
    const list = kind === 'mat' ? MATS : SLEEVES;
    const selected = player[kind] || (kind === 'mat' ? 'mat-obsidian' : 'sleeve-midnight');
    const body = `
      <div class="customize-layout">
        <div class="customize-preview">
          <div class="customize-mat" style="background:${matBackground(player.mat)}">
            <div class="customize-mat-sleeve" style="background:${sleeveBackground(player.sleeve)};border-color:${sleeveAccent(player.sleeve)}">
              <span>${icon('logo', 26)}</span>
              <b>${esc(player.name)}</b>
              <small>${esc(player.deckName || 'Deck')}</small>
            </div>
          </div>
          <div class="customize-caption">
            <div><span>Playmat</span><b>${esc(matById(player.mat).name)}</b></div>
            <div><span>Sleeves</span><b>${esc(sleeveById(player.sleeve).name)}</b></div>
          </div>
        </div>
        <div class="customize-picker">
          <div class="customize-tabs">
            <button class="customize-tab ${kind === 'mat' ? 'is-active' : ''}" data-customize-tab="mat">${icon('image', 15)} Playmats</button>
            <button class="customize-tab ${kind === 'sleeve' ? 'is-active' : ''}" data-customize-tab="sleeve">${icon('layers', 15)} Sleeves</button>
          </div>
          <div class="asset-grid">${list.map((asset) => assetTile(asset, asset.id === selected)).join('')}</div>
          <div class="customize-upload">
            <label class="btn btn-ghost file-button">
              ${icon('upload', 15)} Upload ${kind === 'mat' ? 'playmat' : 'sleeves'}
              <input type="file" accept="image/*" data-file="asset-upload" data-kind="${kind}" data-player="${pid}">
            </label>
            <button class="btn btn-quiet" data-apply-all="${kind}">${icon('users', 15)} Apply to every seat</button>
          </div>
          <p class="form-note">Uploads are compressed and saved in this browser. Your artwork stays on this device.</p>
        </div>
      </div>`;
    const modal = this.openModal({ title: `Customize ${player.name}'s table`, body, size: 'wide', kind: 'customize' });
    modal.el.querySelectorAll('[data-customize-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        modal.close();
        this.openCustomize(pid, button.dataset.customizeTab);
      });
    });
    modal.el.querySelectorAll('[data-pick-asset]').forEach((button) => {
      button.addEventListener('click', () => {
        this.applyTableAsset(pid, button.dataset.pickKind, button.dataset.pickAsset);
        modal.close();
        this.openCustomize(pid, button.dataset.pickKind);
      });
    });
    modal.el.querySelector('[data-apply-all]')?.addEventListener('click', () => {
      this.applyTableAssetAll(kind, selected);
      modal.close();
      this.toast(`${kind === 'mat' ? 'Playmat' : 'Sleeves'} applied to every seat.`, { type: 'success' });
    });
  },

  applyTableAsset(pid, kind, assetId) {
    if (this.game) {
      const player = this.game.state.players[pid];
      if (player) player[kind] = assetId;
      this.persist();
    }
    const setupPlayer = this.setup.players[pid];
    if (setupPlayer) {
      setupPlayer[kind] = assetId;
      this.saveSetup();
    }
    this.render();
  },

  applyTableAssetAll(kind, assetId) {
    if (this.game) {
      for (const player of this.game.state.players) player[kind] = assetId;
      this.persist();
    }
    for (const player of this.setup.players) player[kind] = assetId;
    this.saveSetup();
    this.render();
  },

  async uploadAsset(file, kind, playerIndex) {
    try {
      this.toast(`Saving ${kind === 'mat' ? 'playmat' : 'sleeves'}…`);
      const asset = await saveUploadedAsset(file, kind);
      this.applyTableAsset(Number(playerIndex) || 0, kind, asset.id);
      this.closeAllModals();
      this.openCustomize(Number(playerIndex) || 0, kind);
      this.toast(`${asset.name} saved and applied.`, { type: 'success' });
    } catch (error) {
      console.error(error);
      this.toast('That image could not be saved.', { type: 'error' });
    }
  },

  // ---------------------------------------------------------------------------
  // Scryfall progress
  // ---------------------------------------------------------------------------

  async showFetchProgress(entries, title = 'Preparing cards') {
    const body = `
      <div class="fetch-progress">
        <div class="fetch-icon">${icon('cards', 30)}</div>
        <h3>${esc(title)}</h3>
        <p data-fetch-label>Checking the local card cache…</p>
        <div class="progress-track"><span data-fetch-bar style="width:8%"></span></div>
        <small data-fetch-count>0 / ${entries.length}</small>
        <p class="form-note">Unknown cards use a playable placeholder, so the table still works offline.</p>
      </div>`;
    const modal = this.openModal({ title, body, size: 'small', kind: 'fetch', dismissible: false });
    const result = await this.carddb.fetchForEntries(entries, (done, total, label) => {
      const bar = modal.el.querySelector('[data-fetch-bar]');
      const count = modal.el.querySelector('[data-fetch-count]');
      const text = modal.el.querySelector('[data-fetch-label]');
      const pct = total ? Math.max(6, Math.round((done / total) * 100)) : 100;
      if (bar) bar.style.width = `${pct}%`;
      if (count) count.textContent = `${done} / ${total}`;
      if (text) text.textContent = `${label}…`;
    });
    if (modal.el?.isConnected) {
      await sleep(320);
      modal.close();
    }
    return result;
  },

  // ---------------------------------------------------------------------------
  // Rules prompts used by the engine
  // ---------------------------------------------------------------------------

  chooseCards(opts = {}) {
    const cards = opts.cards || [];
    const min = Math.max(0, Number(opts.min) || 0);
    const max = Math.max(min, Number(opts.max) || min || cards.length);
    const selected = new Set();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        modal.close();
        resolve(value);
      };
      const body = `
        <div class="choice-panel">
          <p class="choice-prompt">${esc(opts.prompt || `Choose ${min === max ? min : `${min}–${max}`} card${max === 1 ? '' : 's'}.`)}</p>
          <div class="choice-grid card-choice-grid">
            ${cards.length ? cards.map((inst) => {
              const card = this.game?.card(inst.uid);
              return `<button class="choice-card ${selected.has(inst.uid) ? 'is-selected' : ''}" data-choice-uid="${esc(inst.uid)}">
                <span class="choice-thumb">${this.renderCard(inst, { context: 'pile' })}</span>
                <span class="choice-name">${esc(card?.name || 'Card')}</span>
                <span class="choice-check">${icon('check', 14)}</span>
              </button>`;
            }).join('') : '<p class="form-note">No cards are available to choose.</p>'}
          </div>
          <div class="choice-footer">
            <span data-choice-count>0 selected</span>
            <div>
              <button class="btn btn-ghost" data-choice-cancel>Cancel</button>
              <button class="btn btn-primary" data-choice-confirm ${min > 0 ? 'disabled' : ''}>${icon('check', 16)} Confirm</button>
            </div>
          </div>
        </div>`;
      const modal = this.openModal({
        title: opts.title || 'Choose cards',
        body,
        size: 'wide',
        kind: 'choice',
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        },
      });
      const update = () => {
        const count = modal.el.querySelector('[data-choice-count]');
        const confirm = modal.el.querySelector('[data-choice-confirm]');
        if (count) count.textContent = `${selected.size} selected${max ? ` of ${max}` : ''}`;
        if (confirm) confirm.disabled = selected.size < min || selected.size > max;
      };
      modal.el.querySelectorAll('[data-choice-uid]').forEach((button) => {
        button.addEventListener('click', () => {
          const uid = button.dataset.choiceUid;
          if (selected.has(uid)) selected.delete(uid);
          else if (selected.size < max) selected.add(uid);
          button.classList.toggle('is-selected', selected.has(uid));
          update();
        });
      });
      modal.el.querySelector('[data-choice-confirm]')?.addEventListener('click', () => {
        if (selected.size < min || selected.size > max) return;
        finish(cards.filter((inst) => selected.has(inst.uid)).map((inst) => inst.uid));
      });
      modal.el.querySelector('[data-choice-cancel]')?.addEventListener('click', () => finish(null));
      update();
    });
  },

  chooseNumber(opts = {}) {
    const min = Number.isFinite(Number(opts.min)) ? Number(opts.min) : 0;
    const max = Number.isFinite(Number(opts.max)) ? Number(opts.max) : 20;
    const initial = Number.isFinite(Number(opts.value)) ? Number(opts.value) : min;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        modal.close();
        resolve(value);
      };
      const body = `
        <div class="mini-form">
          <p class="form-note">${esc(opts.prompt || 'Choose a number.')}</p>
          <label class="field"><span>Value (${min}–${max})</span><input type="number" min="${min}" max="${max}" value="${initial}" data-number-input></label>
          <div class="modal-actions"><button class="btn btn-primary" data-number-confirm>${icon('check', 16)} Confirm</button><button class="btn btn-ghost" data-number-cancel>Cancel</button></div>
        </div>`;
      const modal = this.openModal({
        title: opts.title || 'Choose a number',
        body,
        size: 'small',
        kind: 'number',
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        },
      });
      const input = modal.el.querySelector('[data-number-input]');
      const submit = () => {
        const value = Math.max(min, Math.min(max, Number(input?.value) || 0));
        finish(value);
      };
      modal.el.querySelector('[data-number-confirm]')?.addEventListener('click', submit);
      modal.el.querySelector('[data-number-cancel]')?.addEventListener('click', () => finish(null));
      input?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') submit();
      });
      input?.focus();
      input?.select();
    });
  },

  chooseOption(opts = {}) {
    const options = opts.options || [];
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        modal.close();
        resolve(value);
      };
      const body = `
        <div class="option-panel">
          <p class="choice-prompt">${esc(opts.prompt || 'Choose an option.')}</p>
          <div class="option-grid">
            ${options.map((option) => {
              const value = typeof option === 'string' ? option : option.value;
              const label = typeof option === 'string' ? option : option.label;
              return `<button class="option-btn" data-option-value="${esc(value)}">
                ${/^[WUBRG]$/.test(String(value)) ? `<span class="ms ms-${String(value).toLowerCase()}">${esc(value)}</span>` : icon('chevron', 15)}
                <b>${esc(label)}</b>
              </button>`;
            }).join('')}
          </div>
          <button class="btn btn-ghost" data-option-cancel>Cancel</button>
        </div>`;
      const modal = this.openModal({
        title: opts.title || 'Choose',
        body,
        size: 'small',
        kind: 'option',
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        },
      });
      modal.el.querySelectorAll('[data-option-value]').forEach((button) => {
        button.addEventListener('click', () => finish(button.dataset.optionValue));
      });
      modal.el.querySelector('[data-option-cancel]')?.addEventListener('click', () => finish(null));
    });
  },

  chooseLibraryCard(opts = {}) {
    const cards = opts.cards || [];
    const max = Math.max(1, Number(opts.max) || 1);
    const selected = new Set();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        modal.close();
        resolve(value);
      };
      const body = `
        <div class="choice-panel">
          <p class="choice-prompt">${esc(opts.prompt || 'Choose a card.')}</p>
          <div class="choice-grid card-choice-grid">
            ${cards.length ? cards.map((inst) => {
              const card = this.game?.card(inst.uid);
              return `<button class="choice-card ${selected.has(inst.uid) ? 'is-selected' : ''}" data-library-uid="${esc(inst.uid)}">
                <span class="choice-thumb">${this.renderCard(inst, { context: 'pile' })}</span>
                <span class="choice-name">${esc(card?.name || 'Card')}</span>
                <span class="choice-check">${icon('check', 14)}</span>
              </button>`;
            }).join('') : '<p class="form-note">No matching cards were found.</p>'}
          </div>
          <div class="choice-footer">
            <span data-library-count>0 selected</span>
            <div>
              <button class="btn btn-ghost" data-library-cancel>Cancel</button>
              <button class="btn btn-primary" data-library-confirm disabled>${icon('check', 16)} Confirm</button>
            </div>
          </div>
        </div>`;
      const modal = this.openModal({
        title: opts.title || 'Choose a card',
        body,
        size: 'wide',
        kind: 'library',
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        },
      });
      const update = () => {
        const count = modal.el.querySelector('[data-library-count]');
        const confirm = modal.el.querySelector('[data-library-confirm]');
        if (count) count.textContent = `${selected.size} selected${max ? ` · up to ${max}` : ''}`;
        if (confirm) confirm.disabled = selected.size === 0;
      };
      modal.el.querySelectorAll('[data-library-uid]').forEach((button) => {
        button.addEventListener('click', () => {
          const uid = button.dataset.libraryUid;
          if (selected.has(uid)) selected.delete(uid);
          else if (selected.size < max) selected.add(uid);
          button.classList.toggle('is-selected', selected.has(uid));
          update();
        });
      });
      modal.el.querySelector('[data-library-confirm]')?.addEventListener('click', () => {
        if (!selected.size) return;
        finish(cards.filter((inst) => selected.has(inst.uid)).map((inst) => inst.uid));
      });
      modal.el.querySelector('[data-library-cancel]')?.addEventListener('click', () => finish(null));
      update();
    });
  },

  scry(opts = {}) {
    return this.scryOrSurveil({ ...opts, mode: 'scry' });
  },

  surveil(opts = {}) {
    return this.scryOrSurveil({ ...opts, mode: 'surveil' });
  },

  scryOrSurveil(opts = {}) {
    if (!this.game) return Promise.resolve();
    const pid = Number(opts.player ?? this.game.state.active);
    const count = Math.max(1, Number(opts.count) || 1);
    const mode = opts.mode === 'surveil' ? 'surveil' : 'scry';
    const top = this.game.library(pid).slice(0, count);
    if (!top.length) return Promise.resolve();
    const bottom = new Set();
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        modal.close();
        resolve();
      };
      const body = `
        <div class="scry-panel">
          <p class="choice-prompt">${esc(opts.title || (mode === 'scry' ? 'Scry' : 'Surveil'))} — put each card on top or ${mode === 'scry' ? 'the bottom' : 'into the graveyard'}.</p>
          <div class="scry-list">
            ${top.map((inst, index) => {
              const card = this.game.card(inst.uid);
              return `<div class="scry-row ${bottom.has(inst.uid) ? 'is-bottom' : ''}" data-scry-row="${esc(inst.uid)}">
                <span class="scry-order">${index + 1}</span>
                <span class="scry-thumb">${this.renderCard(inst, { context: 'pile' })}</span>
                <span class="scry-name">${esc(card?.name || 'Card')}<small>${esc(card?.type_line || '')}</small></span>
                <button class="btn btn-sm ${bottom.has(inst.uid) ? 'btn-ghost' : 'btn-primary'}" data-scry-toggle="${esc(inst.uid)}">
                  ${bottom.has(inst.uid) ? (mode === 'scry' ? 'Bottom' : 'Graveyard') : 'Top'}
                </button>
              </div>`;
            }).join('')}
          </div>
          <div class="modal-actions"><button class="btn btn-primary" data-scry-confirm>${icon('check', 16)} Done</button></div>
        </div>`;
      const modal = this.openModal({
        title: opts.title || (mode === 'scry' ? 'Scry' : 'Surveil'),
        body,
        size: 'small',
        kind: 'scry',
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        },
      });
      modal.el.querySelectorAll('[data-scry-toggle]').forEach((button) => {
        button.addEventListener('click', () => {
          const uid = button.dataset.scryToggle;
          if (bottom.has(uid)) bottom.delete(uid);
          else bottom.add(uid);
          const row = modal.el.querySelector(`[data-scry-row="${CSS.escape(uid)}"]`);
          row?.classList.toggle('is-bottom', bottom.has(uid));
          button.textContent = bottom.has(uid) ? (mode === 'scry' ? 'Bottom' : 'Graveyard') : 'Top';
          button.classList.toggle('btn-primary', !bottom.has(uid));
          button.classList.toggle('btn-ghost', bottom.has(uid));
        });
      });
      modal.el.querySelector('[data-scry-confirm]')?.addEventListener('click', () => {
        const player = this.game.state.players[pid];
        const topUids = top.filter((inst) => !bottom.has(inst.uid)).map((inst) => inst.uid);
        const bottomUids = top.filter((inst) => bottom.has(inst.uid)).map((inst) => inst.uid);
        const rest = player.library.filter((uid) => !top.some((inst) => inst.uid === uid));
        if (mode === 'scry') {
          player.library = [...topUids, ...rest, ...bottomUids];
          this.game.log(`${player.name} scried ${top.length}: ${topUids.length} kept on top, ${bottomUids.length} put on bottom.`, { player: pid });
        } else {
          player.library = [...topUids, ...rest];
          for (const uid of bottomUids) {
            const inst = this.game.inst(uid);
            if (inst) {
              inst.zone = 'graveyard';
              player.graveyard.push(uid);
            }
          }
          this.game.log(`${player.name} surveilled ${top.length}: ${topUids.length} kept on top, ${bottomUids.length} milled.`, { player: pid });
        }
        this.game.notify();
        finish();
      });
    });
  },
});
