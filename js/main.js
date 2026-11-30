// Arcana Table application bootstrap.

import { carddb } from './carddb.js';
import { loadAssets } from './assets.js';
import { registerDemoCards } from './decks.js';
import { UI } from './ui.js';
import './bots.js';
import './ui-actions.js';
import './ui-dialogs.js';
import './ui-online.js';

async function boot() {
  carddb.load();
  registerDemoCards(carddb);
  await loadAssets().catch(() => {});
  const ui = new UI({ carddb });
  window.arcana = ui;
  await ui.init();
  ui.initBots?.();
  ui.initOnline?.();
}

boot().catch((error) => {
  console.error(error);
  const app = document.querySelector('#app');
  if (app) {
    app.innerHTML = `
      <main class="boot-error">
        <div class="brand-mark">!</div>
        <h1>Arcana Table could not start</h1>
        <p>${String(error?.message || error)}</p>
        <button class="btn btn-primary" onclick="location.reload()">Try again</button>
      </main>`;
  }
});
