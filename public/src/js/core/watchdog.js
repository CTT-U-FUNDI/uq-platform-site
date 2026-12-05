/* watchdog.js — veille permanente du serveur.
 *
 * Sonde /api/p2p/health à intervalle régulier, en parallèle du moteur
 * de taux. Détecte les transitions serveur DOWN → UP : au retour,
 * on rafraîchit les captures (taux + wallet) et on redemande un
 * re-render pour que le frontend repasse en « live » sans action
 * utilisateur. L'état et la dernière vue en ligne sont persistés :
 * l'UI peut afficher « serveur de retour » / « hors-ligne depuis… ». */

import { serverHealth } from './api.js?v=8';
import { captureRates } from './rates.js?v=2';
import { loadWallet } from '../screens/wallet.js?v=12';
import { toast } from '../ui/kit.js';

const KEY = 'uq_server_watch';
const POLL_MS = 45_000;          // sonde toutes les 45 s
const FAILS_TO_DOWN = 2;         // 2 échecs consécutifs = serveur down

let _state = { up: null, fails: 0, lastUp: 0, lastDown: 0 };
let _timer = null;
let _pinging = false;

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(_state)); } catch {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') _state = { ..._state, ...s };
  } catch {}
  return _state;
}

/* État courant : 'up' | 'down' | 'unknown' (jamais sondé). */
export function serverState() {
  const s = load();
  if (s.up === true) return 'up';
  if (s.up === false) return 'down';
  return 'unknown';
}
/* Serveur injoignable ? (false si jamais sondé — on ne crie pas
 * au loup sans preuve). */
export function serverDown() { return load().up === false; }
/* Timestamp de la dernière réponse OK (0 = jamais). */
export function lastSeenUp() { return load().lastUp || 0; }
/* « il y a X min » depuis la dernière vue en ligne. */
export function lastSeenLabel() {
  const t = lastSeenUp();
  if (!t) return null;
  const a = Math.max(0, Math.floor(Date.now() / 1000 - t));
  if (a < 60) return 'à l’instant';
  if (a < 3600) return 'il y a ' + Math.floor(a / 60) + ' min';
  if (a < 86400) return 'il y a ' + Math.floor(a / 3600) + ' h';
  return 'il y a ' + Math.floor(a / 86400) + ' j';
}

async function tick() {
  if (_pinging) return;
  _pinging = true;
  try {
    await serverHealth();
    const wasDown = _state.up === false;
    _state.up = true;
    _state.fails = 0;
    _state.lastUp = Math.floor(Date.now() / 1000);
    persist();
    if (wasDown) {
      /* Retour en ligne : on rafraîchit tout ce qui était en cache
       * périmé puis on repeins l'écran courant. */
      const uq = (localStorage.getItem('uq_number') || '').trim();
      captureRates(uq).catch(() => {});
      loadWallet(true).then(() => window.__uqRender?.()).catch(() => {});
      window.__uqRender?.();
      toast('Serveur de retour — données actualisées');
    }
  } catch {
    _state.fails += 1;
    if (_state.fails >= FAILS_TO_DOWN && _state.up !== false) {
      _state.up = false;
      _state.lastDown = Math.floor(Date.now() / 1000);
      persist();
    }
  } finally {
    _pinging = false;
  }
}

/* Démarre la veille : sonde immédiate puis toutes les 45 s + au
 * retour réseau + au retour au premier plan. Idempotent. */
export function startServerWatch() {
  if (_timer || typeof window === 'undefined') return;
  load();
  tick();
  _timer = setInterval(tick, POLL_MS);
  window.addEventListener('online', tick);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}
