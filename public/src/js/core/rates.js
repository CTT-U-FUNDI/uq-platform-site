/* rates.js — moteur de taux local « live → offline ».
 *
 * Principe : tant que le réseau est disponible, on CAPTURE les taux
 * réels (/api/rates/live + taux BORB du nœud) à intervalle régulier et
 * à chaque retour en ligne. Le dernier instantané est persisté dans
 * le stockage local : hors-ligne, les conversions utilisent la DERNIÈRE
 * observation réelle — jamais un taux inventé (0 = inconnu → refus
 * honnête « Taux indisponible »).
 *
 * Les taux sont des données de marché publiques : pas besoin de JWT
 * pour les lire ou les conserver. */

import { ratesLive, rateValue, borbNodeTaux, oracleFiat } from './api.js?v=9';
import { setRate } from './store.js?v=2';

const KEY = 'uq_rates_snap';
const POLL_MS = 30_000;          // capture « à chaque instant » : 30 s + événements
const MAX_AGE_WARN = 6 * 3600;   // au-delà, l'instantané est signalé « vieux »

let _snap = null;   // {ts, rates:{CODE:…}, borb_usd, node_taux}
let _timer = null;

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(_snap)); } catch {}
}
function load() {
  if (_snap) return _snap;
  try { _snap = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { _snap = null; }
  return _snap;
}

/* Instantané complet persisté (null si jamais capturé). */
export function rateSnapshot() { return load(); }
/* Âge de l'instantané en secondes (null si aucun). */
export function snapshotAgeSec() {
  const s = load();
  return s && s.ts ? Math.max(0, Math.floor(Date.now() / 1000 - s.ts)) : null;
}
/* Âge formaté « il y a X min » pour l'UI. */
export function snapshotAgeLabel() {
  const a = snapshotAgeSec();
  if (a == null) return null;
  if (a < 60) return 'à l’instant';
  if (a < 3600) return 'il y a ' + Math.floor(a / 60) + ' min';
  if (a < 86400) return 'il y a ' + Math.floor(a / 3600) + ' h';
  return 'il y a ' + Math.floor(a / 86400) + ' j';
}
/* Instantané trop vieux pour être fiable ? */
export function snapshotStale() {
  const a = snapshotAgeSec();
  return a != null && a > MAX_AGE_WARN;
}
/* Taux unitaire d'une devise depuis le snapshot (0 = inconnu). */
export function snapRateOf(code) {
  const s = load();
  return s ? rateValue(s.rates && s.rates[code]) : 0;
}
/* Prix BORB USD officiel depuis le snapshot (0 = inconnu) : le
 * régulateur (borb_officiel) d'abord, borb_usd puis taux nœud en
 * dernier recours. Plancher 1 USD : le régulateur garantit
 * max(1, demande/40 Md) — une valeur < 1 USD ne peut venir que d'une
 * source non régulée (nœud, or-dérivé) et n'est PAS la cotation
 * officielle : elle est refusée plutôt qu'affichée. */
export function snapBorbUsd() {
  const s = load();
  const n = Number(s && (s.borb_officiel || s.borb_usd || s.node_taux));
  return Number.isFinite(n) && n >= 1 ? n : 0;
}
/* Source du taux pour l'UI : 'live' si frais (<2 min), 'cache' sinon. */
export function rateFreshness() {
  const a = snapshotAgeSec();
  if (a == null) return 'none';
  return a < 120 ? 'live' : 'cache';
}

/* Capture unique : rates/live + taux nœud BORB + oracle fiat
 * (prix officiel du régulateur). Les trois en parallèle : une source
 * lente ne doit pas retarder les autres. */
export async function captureRates(uq) {
  try {
    const [d, node, of] = await Promise.all([
      ratesLive(),
      uq ? borbNodeTaux(uq).catch(() => null) : Promise.resolve(null),
      oracleFiat().catch(() => null)
    ]);
    if (!d && !node && !of) return _snap;
    _snap = {
      ts: Math.floor(Date.now() / 1000),
      rates: (d && d.rates) || (of && of.rates) || {},
      borb_usd: Number(d && d.borb_usd) || Number(of && of.borb_usd) || 0,
      borb_officiel: Number(of && of.borb_usd) || 0,
      node_taux: node && Number(node.taux_usd) > 0 ? Number(node.taux_usd) : 0
    };
    persist();
    const cdf = rateValue(_snap.rates.CDF);
    if (cdf > 0) setRate(cdf); // garde store.RATE synchronisé sur le live
    return _snap;
  } catch { return _snap; }
}

/* Moteur : capture immédiate puis toutes les 30 s + au retour réseau
 * + au retour au premier plan. Silencieux si le backend dort. */
export function startRateEngine() {
  if (_timer || typeof window === 'undefined') return;
  const uq = () => (localStorage.getItem('uq_number') || '').trim();
  const tick = () => captureRates(uq());
  tick();
  _timer = setInterval(tick, POLL_MS);
  window.addEventListener('online', tick);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}
