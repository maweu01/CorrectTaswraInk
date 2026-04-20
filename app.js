/* TASWIRA SPACE INK v2 — FIXED app.js
   Fixes: MapLibre load check, boot timeout, error banner, relative SW path */

import State from './state.js';
import EventBus from './event-bus.js';
import MapEngine from './core/map-engine.js';
import ThemeEngine from './core/theme-engine.js';
import ExportEngine from './core/export-engine.js';
import TextOverlayModule from './modules/text-overlay.js';
import GeoJSONModule from './modules/geojson-module.js';
import UAVModule from './modules/uav-module.js';
import UIController from './ui/ui-controller.js';

const tick  = ()  => new Promise(r => requestAnimationFrame(() => r()));
const delay = ms  => new Promise(r => setTimeout(r, ms));

const splashStatus = msg => { const el = document.getElementById('splash-status'); if (el) el.textContent = msg; };
const splashBar = pct => { const el = document.querySelector('.splash-bar'); if (el) el.style.width = pct + '%'; };
const hideSplash = () => { document.getElementById('splash-screen')?.classList.add('hidden'); };

function showMapError(msg) {
  const banner = document.getElementById('map-error-banner');
  if (!banner) return;
  const msgEl = banner.querySelector('.meb-msg');
  if (msgEl) msgEl.textContent = msg || 'Could not load map tiles. Check your internet connection.';
  banner.classList.add('visible');
}

async function waitForMapLibre(maxMs = 5000) {
  const t = Date.now();
  while (Date.now() - t < maxMs) {
    if (typeof window.maplibregl !== 'undefined') return true;
    await delay(150);
  }
  return false;
}

async function startBoot() {
  // SAFETY: always hide splash within 8s
  const bootTimeout = setTimeout(() => { console.warn('[Boot] Timeout'); hideSplash(); }, 8000);

  try {
    splashBar(8); splashStatus('Loading state…');
    State.fromURL();
    await tick();

    splashBar(18); splashStatus('Building themes…');
    ThemeEngine.buildThemeGrid();
    await tick();

    splashBar(30); splashStatus('Waiting for MapLibre GL JS…');
    const ready = await waitForMapLibre(5000);

    if (!ready) {
      splashBar(100); splashStatus('⚠ Map library unavailable');
      await delay(600); hideSplash(); clearTimeout(bootTimeout);
      showMapError('MapLibre GL JS failed to load from CDN. Please check your internet connection and reload the page.');
      TextOverlayModule.init(); GeoJSONModule.init(); UAVModule.init();
      UIController.init(); ExportEngine.updatePosterFrame();
      return;
    }

    splashBar(45); splashStatus('Initializing map…');
    await tick();

    try {
      await Promise.race([
        MapEngine.init('map'),
        delay(7000).then(() => { throw new Error('Map init timed out after 7s'); })
      ]);
    } catch(mapErr) {
      console.error('[Boot] Map failed:', mapErr);
      splashBar(100); splashStatus('⚠ Map unavailable — limited mode');
      await delay(600); hideSplash(); clearTimeout(bootTimeout);
      showMapError('Map tiles could not load. Features requiring the map are unavailable. ' + mapErr.message);
      TextOverlayModule.init(); GeoJSONModule.init(); UAVModule.init();
      UIController.init(); ExportEngine.updatePosterFrame();
      return;
    }

    splashBar(65); splashStatus('Loading modules…'); await tick();
    TextOverlayModule.init(); GeoJSONModule.init(); UAVModule.init();

    splashBar(82); splashStatus('Wiring interface…'); await tick();
    UIController.init();
    ExportEngine.updatePosterFrame();
    window.addEventListener('resize', () => ExportEngine.updatePosterFrame());

    splashBar(100); splashStatus('Ready.');
    await delay(300);
    hideSplash();
    clearTimeout(bootTimeout);

    const { THEMES } = await import('./core/theme-engine.js');
    const themeId = State.get('map.style');
    ThemeEngine.updateActiveCard(themeId);
    const sbStyle = document.getElementById('sb-style');
    if (sbStyle) sbStyle.textContent = THEMES[themeId]?.label || themeId;

    EventBus.emit('app:ready', { timestamp: Date.now() });
    console.log('%c 🗺 Taswira Space Ink v2 — Ready ', 'background:linear-gradient(135deg,#5B8DEF,#00C9A7);color:#fff;font-weight:bold;padding:4px 10px;border-radius:6px;');

  } catch(err) {
    clearTimeout(bootTimeout);
    console.error('[Boot] Fatal:', err);
    splashStatus('⚠ ' + err.message);
    await delay(1200); hideSplash();
    try { UIController.init(); ExportEngine.updatePosterFrame(); } catch(e) {}
  }
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    // Relative path: works in any subdirectory deployment
    const swPath = new URL('./sw.js', import.meta.url).pathname;
    const scope  = new URL('./', import.meta.url).pathname;
    navigator.serviceWorker.register(swPath, { scope })
      .then(r => console.log('[SW] Registered:', r.scope))
      .catch(e => console.warn('[SW] Non-critical:', e.message));
  } catch(e) { console.warn('[SW] Skip:', e.message); }
}

window.addEventListener('unhandledrejection', e => {
  EventBus.emit('ui:toast', { msg: '⚠ ' + (e.reason?.message || String(e.reason)).substring(0, 72), type: 'error' });
});

window.addEventListener('load', () => { startBoot(); registerSW(); });
