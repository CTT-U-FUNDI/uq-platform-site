// viewcache.js — cache local des annonces vues.
// Web : 10 dernières. APK (Capacitor) : 50. Purge des plus anciennes.
// Boutiques système (wifi, trading, mobilemoney, pay, uqplays) épinglées,
// jamais purgées. La déconnexion ne vide pas le cache.
// Le cache ne filtre JAMAIS le flux : le flux affiche toujours toutes les
// annonces du serveur.

import { isNativeApp } from './native.js?v=4';

const KEY = 'uqz.viewcache.v1';
const SYSTEM = new Set(['wifi', 'trading', 'mobilemoney', 'pay', 'uqplays']);
const LIMIT = () => (isNativeApp() ? 50 : 10);

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); }
  catch { return []; }
}
function write(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {} }

export function rememberView(id, kind = 'listing') {
  if (!id) return;
  const now = Date.now();
  let list = read();
  const idx = list.findIndex(x => x.id === id);
  if (idx >= 0) { list[idx].ts = now; }
  else { list.unshift({ id, kind, ts: now, pinned: SYSTEM.has(id) }); }
  // purge : garder les épinglés + les plus récents jusqu'à la limite
  const pinned = list.filter(x => x.pinned);
  const rest = list.filter(x => !x.pinned).sort((a, b) => b.ts - a.ts);
  const cap = Math.max(0, LIMIT() - pinned.length);
  const kept = pinned.concat(rest.slice(0, cap));
  write(kept);
}

export function isPinned(id) { return SYSTEM.has(id); }

export function cachedViews() { return read(); }
