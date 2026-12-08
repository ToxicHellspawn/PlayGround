import { Game } from './game.js';

function boot() {
  try {
    new Game();
  } catch (error) {
    console.error(error);
    const bootScreen = document.querySelector('#boot');
    if (bootScreen) {
      bootScreen.classList.remove('hidden');
      bootScreen.innerHTML = `<div class="boot-inner"><div class="boot-brand">UEC // CRITICAL FAILURE</div><div class="boot-log">Renderer initialisation failed.</div><div class="boot-small">${String(error && error.message ? error.message : error).replace(/[<>&]/g, '')}</div></div>`;
    }
  }
}

if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
