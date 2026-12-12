import { state, save, pinOk, unlockVault, lockVault, vaultOpen, fmtUsd, fmtFc, RATE, setRate } from '../core/store.js?v=2';
import { meData, loadMe } from '../core/remote.js';
import {
  borbBalance, accountWallets, walletCurrencies, walletTransfers,
  borbTransactions, borbSend, pinVerify, pinStatus, ratesLiveCached, rateValue, cachedRate, hasSession,
  borbNodeSolde, borbNodeTaux, borbNodeCompte, walletsConvert, oracleFiat,
  vaultStatus, vaultSplit, vaultCombine, serverHealth
} from '../core/api.js?v=9';
import { icon, filled, esc, on, qs, usd, fc, compact } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast, sheet, pinShake } from '../ui/kit.js';
import { copyNatif, biometryNatif } from '../core/native.js';
import { snapRateOf, snapBorbUsd, rateSnapshot, rateFreshness, snapshotAgeLabel } from '../core/rates.js?v=2';

/* ---------------- Coffre réel ----------------
 * Toutes les données viennent du backend :
 *  - solde BORB      → GET /api/borb/balance/{uq}
 *  - wallets multi   → GET /api/account/wallets/{uq}
 *  - devises détenues→ GET /api/account/wallets/currencies/{uq}
 *  - historique      → GET /api/account/wallets/transfers/{uq}
 *                      + GET /api/borb/transactions/{uq}
 *  - envoi fiat      → POST /api/borb/send (le backend convertit en BORB)
 *  - PIN             → POST /api/account/pin/verify
 * Le BORB n'est JAMAIS transferable directement (règle backend). */

const W = {
  borb: null,        // {balance:{borb_total,display,frozen_points}, units:[]}
  wallets: null,     // {wallets:[…], total_borb, borb_available, …}
  currencies: [],    // [{code,balance}]
  transfers: [],     // [{id,type,counterparty,currency,amount,fee,memo,timestamp}]
  borbTx: [],        // transactions BORB brutes
  rates: null,       // {rates:{USD,CDF,…}, borb_usd}
  vault: null,       // {configured,k,n,…} — coffre Shamir 3/5
  nodeSolde: null,   // {solde_borb, solde_femto, bande} — LE ledger réel
  nodeTaux: null,    // {taux_usd} — prix BORB côté nœud (marché P2P, pas la cote officielle)
  borbOfficiel: 0,   // borb_usd de /api/oracle/fiat = prix_actuel du régulateur (≥ 1 USD)
  loading: false,
  ready: false,      // vrai quand le 1er chargement wallet est terminé —
                     // le clavier PIN n'apparait JAMAIS avant.
  online: null,      // true/false = resultat de la sonde /api/p2p/health.
                     // false → ecran d'erreur, PAS de clavier code.
  err: ''
};
/* Acces debug console (preview/support) — jamais utilise en prod. */
if (typeof window !== 'undefined') window.__uqWallet = W;

/* Devise d'affichage — USD par défaut, bascule USD⇄CDF persistée
 * (comme le wallet BORB en ligne : borb_devise). */
function devise() {
  return localStorage.getItem('uq_devise') === 'CDF' ? 'CDF' : 'USD';
}
function toggleDevise() {
  localStorage.setItem('uq_devise', devise() === 'USD' ? 'CDF' : 'USD');
}

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

export async function loadWallet(force = false) {
  const uq = myUq();
  /* Hydrate les taux depuis le moteur local AVANT tout fetch : même
   * backend coupé, les conversions ont les derniers taux réels. */
  const pc = rateSnapshot();
  if (pc) {
    if (!W.rates) W.rates = { rates: pc.rates || {}, borb_usd: pc.borb_usd || 0 };
    if (!W.nodeTaux && pc.node_taux > 0) W.nodeTaux = { taux_usd: pc.node_taux };
    if (!W.borbOfficiel && pc.borb_officiel > 0) W.borbOfficiel = pc.borb_officiel;
  }
  /* Pas de session ou donnees deja en memoire : le wallet est « pret »
   * immediatement — le clavier peut s'afficher. */
  if (!uq || !hasSession() || (W.borb && !force)) { W.ready = true; return W; }
  if (W.loading) return W;
  W.loading = true;
  W.err = '';
  const [b, w, c, t, tx, rt, ns, nt, vs, hp, of] = await Promise.allSettled([
    borbBalance(uq), accountWallets(uq), walletCurrencies(uq),
    walletTransfers(uq), borbTransactions(uq), ratesLiveCached(),
    borbNodeSolde(uq), borbNodeTaux(), vaultStatus(uq), serverHealth(), oracleFiat()
  ]);
  /* Sonde serveur : si elle echoue, le backend est injoignable —
   * on affichera l'ecran d'erreur au lieu du clavier PIN. */
  W.online = hp.status === 'fulfilled';
  if (b.status === 'fulfilled' && b.value) W.borb = b.value;
  if (w.status === 'fulfilled' && w.value) W.wallets = w.value;
  if (c.status === 'fulfilled' && c.value) W.currencies = c.value.currencies || [];
  if (t.status === 'fulfilled' && t.value) W.transfers = t.value.transfers || [];
  if (rt.status === 'fulfilled' && rt.value) {
    W.rates = rt.value;
    const cdf = rateValue(rt.value.rates && rt.value.rates.CDF);
    if (cdf) setRate(cdf);
  }
  if (ns.status === 'fulfilled' && ns.value) W.nodeSolde = ns.value;
  if (nt.status === 'fulfilled' && nt.value) W.nodeTaux = nt.value;
  if (of.status === 'fulfilled' && of.value) {
    const p = Number(of.value.borb_usd);
    if (Number.isFinite(p) && p > 0) W.borbOfficiel = p;
    /* Les taux fiat de l'oracle complètent ceux de rates/live. */
    if (of.value.rates) {
      W.rates = W.rates || { rates: {} };
      W.rates.rates = { ...(of.value.rates || {}), ...(W.rates.rates || {}) };
    }
  }
  if (vs.status === 'fulfilled' && vs.value) W.vault = vs.value;
  if (tx.status === 'fulfilled' && tx.value) {
    W.borbTx = Array.isArray(tx.value) ? tx.value : (tx.value.transactions || tx.value.items || []);
  }
  const failed = [b, w, c, t, tx, rt, ns, nt].filter((r) => r.status === 'rejected').length;
  if (failed === 5) W.err = 'Serveur injoignable';
  W.loading = false;
  W.ready = true; // wallet « prêt » même en cas d'erreurs partielles
  return W;
}

function fmtDate(ts) {
  const d = new Date(Number(ts) * (Number(ts) < 1e12 ? 1000 : 1));
  return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function borbTotal() {
  /* LE ledger officiel est le nœud BORB (/solde/{uq}) — le même que le
   * wallet en ligne. La base plateforme n'est qu'un miroir qui diverge.
   * Ce total sert à l'AFFICHAGE (coffre, P2P). Pour la CONVERSION, le
   * serveur débite la balance plateforme (points - gelés) : voir
   * borbConvertible() ci-dessous — même source, même montant. */
  if (W.nodeSolde && Number.isFinite(Number(W.nodeSolde.solde_borb))) {
    return Number(W.nodeSolde.solde_borb);
  }
  return (W.borb && W.borb.balance && Number(W.borb.balance.borb_total)) || 0;
}

/* Montant BORB réellement convertible : balance.points plateforme
 * moins les points gelés — exactement la condition du débit serveur
 * (POST /api/account/wallets/convert : points - frozen_points >= montant).
 * Source : /api/borb/balance (points, frozen_points), sinon
 * /api/account/wallets (borb_available).
 * Si la plateforme n'a pas répondu : null = conversion BORB bloquée.
 * On n'affiche JAMAIS le total du nœud ici : ce n'est pas lui que le
 * serveur débite. Solde plateforme inconnu = on ne convertit pas. */
function borbConvertible() {
  const bal = W.borb && W.borb.balance;
  if (bal && Number.isFinite(Number(bal.points))) {
    const dispo = Number(bal.points) - (Number(bal.frozen_points) || 0);
    return Math.max(0, dispo) / 100;
  }
  if (W.wallets && Number.isFinite(Number(W.wallets.borb_available))) {
    return Math.max(0, Number(W.wallets.borb_available));
  }
  return null;
}

function borbDisplay() {
  return (W.borb && W.borb.balance && W.borb.balance.display) || borbTotal().toFixed(2) + ' BORB';
}

/* ---------- Conversion locale (local-first) ----------
 * Quand le backend est injoignable, la conversion s'applique en local
 * immediatement et est mise en file (state.wallet.offline.queue) pour
 * etre rejouee au retour du reseau. Le PIN local (store.pin) fait foi
 * hors-ligne — le PIN serveur n'est pas verifiable sans connexion. */
export function borbPriceUsd() {
  /* LE prix officiel = borb_usd de /api/oracle/fiat : c'est le
   * prix_actuel du régulateur, ajusté par la demande backend
   * (max(1 USD, demande/40 Md)) — le BORB ne cote jamais sous 1 USD.
   * Le taux du nœud (/taux/live) est un moteur offre/demande distinct
   * qui peut passer sous 1 USD : il ne cote plus le BORB officiel,
   * il reste dispo pour le contexte marché P2P (nodeTaux). */
  const officiel = Number(W.borbOfficiel) || 0;
  if (officiel > 0) return officiel;
  const snap = snapBorbUsd();
  if (snap > 0) return snap;
  const live = Number(W.rates && W.rates.borb_usd) ||
               Number(W.nodeTaux && W.nodeTaux.taux_usd);
  return Number.isFinite(live) && live >= 1 ? live : 0;
}
/* Unites de `code` par 1 USD — live, puis snapshot local, puis RATE
 * (derive live CDF), 0 = inconnu. */
export function fiatRate(code) {
  if (code === 'USD') return 1;
  const live = rateValue(W.rates && W.rates.rates && W.rates.rates[code]);
  if (live > 0) return live;
  const snap = snapRateOf(code);
  if (snap > 0) return snap;
  return code === 'CDF' && RATE > 0 ? RATE : 0;
}
function fiatToUsd(code, amt) { const r = fiatRate(code); return r ? amt / r : 0; }
function usdToFiat(code, usd) { const r = fiatRate(code); return r ? usd * r : 0; }
function r2(n) { return Math.round(n * 100) / 100; }

function borbSet(total) {
  const t = Math.max(0, r2(total));
  if (W.nodeSolde) W.nodeSolde = { ...W.nodeSolde, solde_borb: t };
  if (W.borb && W.borb.balance) {
    W.borb.balance.borb_total = t;
    W.borb.balance.display = t.toFixed(2) + ' BORB';
    /* Garde le convertible (points - gelés) cohérent après conversion. */
    const frozen = Number(W.borb.balance.frozen_points) || 0;
    W.borb.balance.points = Math.round(t * 100);
    W.borb.balance.frozen_points = frozen;
  }
  if (W.wallets) {
    W.wallets.borb_reserve = t;
    W.wallets.borb_available = Math.max(0, t - ((Number(W.borb && W.borb.balance && W.borb.balance.frozen_points) || 0) / 100));
  }
}
function fiatEntry(code) {
  let c = W.currencies.find((x) => String(x.code).toUpperCase() === code);
  if (!c) { c = { code, balance: 0 }; W.currencies.push(c); }
  return c;
}
function queuePendingConvert(uq, op) {
  try {
    const q = state.wallet.offline.queue;
    q.push({ ...op, uq, ts: Date.now() });
    save();
  } catch {}
}
/* Catalogue complet — miroir de DEVISES_DEFAUT cote backend (wallets.rs).
 * La conversion supporte TOUT : fiat international + monnaies africaines
 * + crypto/metaux (BTC, XAU) + BORB. */
const CRYPTO_ACTIFS = new Set(['BTC', 'XAU']);
export const CATALOG_FIAT = [
  'USD', 'EUR', 'GBP', 'CHF', 'XAF', 'XOF', 'CDF', 'KES', 'TZS', 'UGX',
  'RWF', 'BIF', 'ZAR', 'BWP', 'NAD', 'SZL', 'LSL', 'MZN', 'ZMW', 'ZWL',
  'AOA', 'NGN', 'GHS', 'GNF', 'SLL', 'LRD', 'GMD', 'MRU', 'STN', 'CVE',
  'MAD', 'TND', 'DZD', 'LYD', 'EGP', 'SDG', 'ETB', 'SOS', 'DJF', 'ERN',
  'KMF', 'MUR', 'SCR'
];
const CATALOG_CRYPTO = ['BTC', 'XAU']; // BORB gere a part (ledger noeud)

/* USD par unite d'actif — 0 si taux inconnu.
 * Convention taux : fiat = unites par USD · crypto/metaux = USD par unite. */
function assetUsdRate(code) {
  if (code === 'BORB') return borbPriceUsd();
  if (code === 'USD') return 1;
  if (CRYPTO_ACTIFS.has(code)) {
    return rateValue(W.rates && W.rates.rates && W.rates.rates[code]);
  }
  const r = fiatRate(code); // unites par USD
  return r ? 1 / r : 0;
}
function assetDecimals(code) { return (code === 'BORB' || CRYPTO_ACTIFS.has(code)) ? 8 : 2; }
function roundAsset(code, n) {
  const d = assetDecimals(code);
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
function fmtAsset(code, n) {
  return Number(n).toLocaleString('fr-FR', { maximumFractionDigits: assetDecimals(code) });
}
function assetBalance(code) {
  /* Conversion : solde débité par le serveur (plateforme, hors gelés).
   * null (plateforme muette) = 0 ici → l'assistant refuse tout montant. */
  if (code === 'BORB') return borbConvertible() || 0;
  const c = W.currencies.find((x) => x.code === code);
  return c ? (Number(c.balance) || 0) : 0;
}
function assetMove(code, delta) {
  if (code === 'BORB') { borbSet(borbTotal() + delta); return; }
  const e = fiatEntry(code);
  e.balance = roundAsset(code, (Number(e.balance) || 0) + delta);
}

/* Conversion LOCALE generique actif↔actif (toutes devises + crypto).
 * Pont USD : montant × taux(départ) ÷ taux(arrivée). Retourne
 * {ok, got?, error?} — got = montant credite dans l'actif cible. */
function localConvert(uq, from, to, amt) {
  const now = Math.floor(Date.now() / 1000);
  const rFrom = assetUsdRate(from);
  const rTo = assetUsdRate(to);
  if (!(rFrom > 0) || !(rTo > 0)) return { ok: false, error: 'Taux indisponible pour ' + (!(rFrom > 0) ? from : to) };
  if (amt > assetBalance(from) + 1e-9) return { ok: false, error: 'Solde ' + from + ' insuffisant' };
  const got = roundAsset(to, (amt * rFrom) / rTo);
  if (!(got > 0)) return { ok: false, error: 'Montant converti nul' };
  assetMove(from, -amt);
  assetMove(to, got);
  const age = snapshotAgeLabel();
  const suffix = ' (hors-ligne' + (age ? ' · taux ' + age : '') + ')';
  W.transfers.unshift({ id: 'loc-' + now, type: 'receive', counterparty: 'Conversion locale',
    currency: to, amount: got, memo: from + ' → ' + to + suffix, timestamp: now });
  queuePendingConvert(uq, { kind: 'convert', from, to, amount: amt });
  return { ok: true, got };
}

/* ---------------- ecran de chargement ----------------
 * Affiche tant que le wallet n'est pas « prêt » (1er fetch termine).
 * Le clavier PIN n'apparait qu'apres — jamais de code demande
 * sur des donnees pas encore chargees. */
function loadingScreen() {
  return (
    '<div class="screen" style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:70vh;gap:16px">' +
      '<div class="wload-spin" aria-hidden="true"></div>' +
      '<div style="text-align:center">' +
        '<h1 style="font-size:18px;margin:0 0 4px">Coffre UQ</h1>' +
        '<p class="small" style="margin:0">Chargement de ton wallet…</p>' +
      '</div>' +
      (W.err ? '<p class="tiny" style="color:#ff8aa4;margin:0">' + esc(W.err) + '</p>' : '') +
    '</div>'
  );
}

/* ---------------- ecran serveur injoignable ----------------
 * La sonde /api/p2p/health a echoue : le backend ne repond pas.
 * On montre l'erreur + un bouton Reessayer — JAMAIS le clavier
 * PIN, qui ne servirait a rien sans serveur. */
function offlineScreen() {
  return (
    '<div class="screen" style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:70vh;gap:14px;padding:0 28px">' +
      '<div class="lockico" style="background:rgba(255,138,164,.1);border-color:rgba(255,138,164,.3)">' +
        '<span style="color:#ff8aa4">' + icon('shield') + '</span></div>' +
      '<div style="text-align:center">' +
        '<h1 style="font-size:19px;margin:0 0 6px">Serveur injoignable</h1>' +
        '<p class="small" style="margin:0;line-height:1.5">Le serveur UQ ne répond pas pour le moment.<br/>Vérifie ta connexion et réessaie — ton coffre n\'a pas pu être vérifié.</p>' +
      '</div>' +
      '<button class="btn" data-retry style="width:100%;max-width:280px">Réessayer</button>' +
    '</div>'
  );
}

/* ---------------- verrou PIN réel ---------------- */
function lockScreen() {
  return (
    '<div class="lockwrap">' +
      '<div class="lockico">' + icon('lock') + '</div>' +
      '<div style="text-align:center">' +
        '<h1 style="font-size:19px">Coffre UQ</h1>' +
        '<p class="small" style="margin:6px 0 0">Entre ton code PIN du compte (4 à 6 chiffres).</p>' +
      '</div>' +
      '<div class="pindots" id="dots" aria-live="polite"></div>' +
      '<div class="keypad" id="keys">' +
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => '<button class="key" data-k="' + n + '">' + n + '</button>').join('') +
        '<button class="key" data-k="del" aria-label="Effacer">⌫</button>' +
        '<button class="key" data-k="0">0</button>' +
        '<button class="key" data-k="bio" aria-label="Biométrie" style="font-size:17px">☝🏽</button>' +
      '</div>' +
      '<p class="tiny" style="opacity:.6;margin-top:10px">Biométrie ou code PIN — le code ne s’ouvre qu’après confirmation.</p>' +
    '</div>'
  );
}

/* ---------------- coffre ---------------- */
function fmtFiat(n, d = 2) {
  return Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtCompact(n) {
  const v = Number(n || 0);
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '') + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace('.0', '') + 'k';
  return v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

/* Solde principal = portefeuilles FIAT uniquement (USD/CDF détenus).
 * Le BORB n'entre JAMAIS dans ce chiffre : il vit dans le petit badge
 * du haut (réserve/actif P2P) et ne ressort qu'en passant par le
 * carnet d'ordres ou une conversion explicite. Sans fiat → 0,00 $. */
function soldeDisplay() {
  const borb = borbTotal();
  /* rates.CDF peut être {taux:…} (backend live) ou un nombre — rateValue
   * normalise ; cachedRate('CDF') = dernier taux connu si W.rates absent. */
  const cdfRate = (W.rates && W.rates.rates ? rateValue(W.rates.rates.CDF) : 0) || cachedRate('CDF');
  const held = { USD: 0, CDF: 0 };
  W.currencies.forEach((c) => {
    const code = String(c.code || c.currency || '').toUpperCase();
    if (code === 'USD' || code === 'CDF') held[code] += Number(c.balance) || 0;
  });
  const fiatUsd = held.USD + (cdfRate > 0 ? held.CDF / cdfRate : 0);
  const d = devise();
  const affiche = d === 'USD' ? fiatUsd : (cdfRate > 0 ? fiatUsd * cdfRate : null);
  return {
    borb, cdfRate, totalUsd: fiatUsd,
    affiche, devise: d,
    conversion: cdfRate > 0
      ? (d === 'USD' ? '≈ ' + fmtFiat(fiatUsd * cdfRate, 0) + ' CDF' : '≈ ' + fmtFiat(fiatUsd, 2) + ' USD')
      : ''
  };
}

function walletScreen() {
  const borb = borbTotal();
  const frozen = (W.borb && W.borb.balance && W.borb.balance.frozen_points) || 0;
  const units = (W.borb && W.borb.units) || [];
  const subUnits = units.filter((u) => u.unit !== 'BORB').slice(0, 3);
  const sd = soldeDisplay();

  /* Le wallet ne garde que le fiat — les soldes crypto vivent dans
   * UQ Trading (achetés en boutique), jamais ici. */
  const fiatCur = W.currencies.filter((c) => !CRYPTO_ACTIFS.has(c.code));
  const curRows = fiatCur.length
    ? fiatCur.map((c) =>
        '<div class="li"><span class="ico" style="background:rgba(255,255,255,.07)"><b style="font-size:10.5px">' + esc(c.code) + '</b></span>' +
        '<span class="txt"><b>' + esc(c.code) + '</b><span>détenu après conversion</span></span>' +
        '<span class="val" style="color:var(--txt);font-size:13px">' + Number(c.balance).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + '</span></div>').join('')
    : '<div class="empty" style="padding:14px">Aucune devise fiat — le BORB s’échange en USD/CDF via le P2P.</div>';

  const historyRows = W.transfers.length
    ? W.transfers.map((h) => {
        const sens = h.type === 'send' ? '-' : '+';
        return '<div class="li"><span class="ico" style="background:rgba(255,255,255,.06);color:var(--muted)">' + icon('p2p') + '</span>' +
          '<span class="txt"><b>' + esc(h.memo || (h.type === 'send' ? 'Envoi' : 'Réception')) + '</b><span>' +
          esc(h.counterparty || '') + (h.timestamp ? ' · ' + fmtDate(h.timestamp) : '') + '</span></span>' +
          '<span class="val" style="color:' + (h.type === 'send' ? 'var(--txt)' : '#7ee2a1') + '">' +
          sens + ' ' + Number(h.amount).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' ' + esc(h.currency || '') + '</span></div>';
      }).join('')
    : (W.borbTx.length
      ? W.borbTx.slice(0, 20).map((h) => {
          const montant = h.amount != null ? h.amount : (h.points != null ? h.points / 100 : 0);
          const sens = (h.tx_type === 'send' || h.type === 'send' || h.direction === 'out') ? '-' : '+';
          return '<div class="li"><span class="ico" style="background:rgba(255,255,255,.06);color:var(--muted)">' + icon('p2p') + '</span>' +
            '<span class="txt"><b>' + esc(h.memo || h.tx_type || 'Opération BORB') + '</b><span>' +
            esc(h.counterparty || h.from || h.to || '') + (h.created_at ? ' · ' + fmtDate(h.created_at) : '') + '</span></span>' +
            '<span class="val" style="color:' + (sens === '-' ? 'var(--txt)' : '#7ee2a1') + '">' +
            sens + ' ' + Number(montant).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' BORB</span></div>';
        }).join('')
      : '<div class="empty" style="padding:14px">Aucune opération pour le moment.</div>');

  return (
    '<div class="screen">' +
      '<div class="shead">' +
        '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
        '<h1>Coffre</h1>' +
        '<button class="iconbtn" data-lock aria-label="Verrouiller">' + icon('lock') + '</button>' +
      '</div>' +

      '<div class="balcard">' +
        /* Rangée haute : badge BORB (réserve/sécurité, petit) + devise —
         * comme le wallet BORB en ligne. */
        '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
          '<span class="mm-sec-score" style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;padding:4px 9px;border-radius:999px;background:rgba(126,226,161,.12);color:#9fe8bd;border:1px solid rgba(126,226,161,.25)">' +
            icon('shield') + '<b>' + fmtCompact(borb) + '</b><span>BORB</span></span>' +
          '<span style="flex:1"></span>' +
          '<button class="btn sm ghost" data-devise aria-label="Changer de devise" style="font-size:11px;padding:4px 10px">' + sd.devise + ' ⇄</button>' +
        '</div>' +
        '<div class="lbl">Solde fiat</div>' +
        '<div class="balance" style="font-size:34px">' +
          (sd.affiche != null ? fmtFiat(sd.affiche) + '<small>' + sd.devise + '</small>' : '—<small>' + sd.devise + '</small>') + '</div>' +
        '<div class="eq">' + esc(sd.conversion || 'Taux indisponible') + (frozen ? ' · ' + (frozen / 100).toFixed(2) + ' BORB gelés' : '') + '</div>' +
        '<div class="row">' +
          '<button class="btn ghost sm" data-act="send">' + icon('send') + 'Envoyer</button>' +
          '<button class="btn ghost sm" data-act="receive">' + icon('plus') + 'Recevoir</button>' +
          '<button class="btn ghost sm" data-trading>Trading</button>' +
        '</div>' +
      '</div>' +

      (subUnits.length ?
        '<div class="card tight" style="margin-bottom:12px">' +
          '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Unités BORB</b></div>' +
          subUnits.map((u) =>
            '<div class="li"><span class="ico" style="background:rgba(255,255,255,.07)"><b style="font-size:10px">' + esc(u.unit) + '</b></span>' +
            '<span class="txt"><b>' + esc(u.name || u.unit) + '</b><span>' + esc(u.description || '') + '</span></span>' +
            '<span class="val" style="color:var(--txt);font-size:12px">' + Number(u.value).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + '</span></div>').join('') +
        '</div>' : '') +

      '<div class="card tight" style="margin-bottom:12px">' +
        '<div style="padding:12px 14px 6px;display:flex;align-items:center"><b style="font-size:12.5px">Mes devises</b>' +
        '<span class="tiny" style="margin-left:auto">' + fiatCur.length + ' devise(s)</span></div>' +
        curRows +
      '</div>' +

      /* Coffre distribué Shamir 3/5 — la clé de récupération est découpée
       * sur GitHub + Firestore + Render + 2 codes perso. */
      '<div class="card tight" style="margin-bottom:12px">' +
        '<button class="li" data-vault style="width:100%;text-align:left">' +
          '<span class="ico" style="background:rgba(126,226,161,.12);color:#9fe8bd">' + icon('shield') + '</span>' +
          '<span class="txt"><b>Coffre distribué</b><span>' +
            (W.vault && W.vault.configured
              ? 'Shamir ' + W.vault.k + '/' + W.vault.n + ' — actif · GitHub + Firestore + cloud'
              : 'Shamir 3/5 — pas encore activé') + '</span></span>' +
          '<span class="go">' + (W.vault && W.vault.configured ? 'Gérer' : 'Activer') + '</span>' +
        '</button>' +
      '</div>' +

      '<div class="card tight">' +
        '<div style="padding:12px 14px 6px;display:flex;align-items:center"><b style="font-size:12.5px">Historique</b>' +
        '<span class="tiny" style="margin-left:auto">' + (W.transfers.length + W.borbTx.length) + ' opération(s)</span></div>' +
        historyRows +
      '</div>' +

      '<p class="tiny" style="padding:0 18px 20px">Le solde principal = tes devises fiat. Le BORB vit dans le badge du haut : pour le céder, passe par le carnet d’ordres UQ Trading (vente escrow) ou convertis-le explicitement en USD/CDF/EUR.</p>' +
    '</div>'
  );
}

/* Deep link paiement — appelé par app.js sur appUrlOpen.
 * Accepte uqz://pay?… et https://api.uqplatform.com/pay?…
 * Ouvre le wallet puis la feuille Envoyer pré-remplie. */
export function handlePayDeepLink(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  const isPay = (u.protocol === 'uqz:' || u.protocol === 'uq:')
    ? (u.hostname === 'pay' || u.pathname.indexOf('pay') === 0 || !u.hostname)
    : (u.hostname === 'api.uqplatform.com' && u.pathname.indexOf('/pay') === 0);
  if (!isPay) return false;
  const p = u.searchParams;
  const to = p.get('to') || '';
  const amount = p.get('amount') || '';
  const cur = p.get('cur') || '';
  const key = p.get('key') || '';
  /* La clé publique sert d'adresse de secours si le pseudo est inconnu. */
  const dest = to || (key ? 'Clé: ' + key.slice(0, 16) + '…' : '');
  location.hash = '/wallet';
  setTimeout(() => openSend({ to: dest, amount, cur }), 350);
  return true;
}

export function render() {
  /* Ordre strict : chargement → sonde serveur → clavier PIN.
   * Serveur down = ecran d'erreur, jamais de code demande. */
  if (!W.ready) return loadingScreen();
  if (!vaultOpen()) return W.online === false ? offlineScreen() : lockScreen();
  return walletScreen();
}

export function mount(root) {
  loadMe().then(() => window.__uqRender?.());
  loadWallet().then(() => window.__uqRender?.());
  /* Pas de clavier tant que le wallet charge ou que le serveur
   * est injoignable — mountLock n'a rien a ecouter dans ces cas. */
  if (!W.ready) return;
  if (!vaultOpen()) {
    if (W.online === false) {
      qs('[data-retry]', root)?.addEventListener('click', () => {
        W.ready = false; W.online = null;
        window.__uqRender?.();
        loadWallet(true).then(() => window.__uqRender?.());
      });
      return;
    }
    return mountLock(root);
  }

  qs('[data-back]', root)?.addEventListener('click', () => back());
  qs('[data-lock]', root)?.addEventListener('click', () => { lockVault(); toast('Coffre verrouillé'); window.__uqRender?.(); });
  qs('[data-trading]', root)?.addEventListener('click', () => go('/b/trading?tab=p2p'));
  /* La conversion BORB ⇄ fiat vit dans UQ Trading (onglet P2P) —
   * openAllocate est exporte pour shop.js. */
  qs('[data-vault]', root)?.addEventListener('click', () => openVault());
  qs('[data-devise]', root)?.addEventListener('click', () => {
    toggleDevise();
    window.__uqRender?.();
  });

  on(root, '[data-act]', 'click', (el) => {
    const a = el.dataset.act;
    if (a === 'send') openSend();
    if (a === 'receive') openReceive();
  });
}

/* PIN réel : POST /api/account/pin/verify {uq_number, pin}.
 * Si aucun PIN n'est configuré côté compte, on autorise l'accès. */
function mountLock(root) {
  let code = '';
  let lockBusy = false;
  /* Rien tant qu'on ne tape pas ; chaque chiffre fait naître une
   * bulle au centre du champ (le groupe reste centré). */
  const paint = () => {
    const box = qs('#dots', root);
    if (box) box.innerHTML = code
      ? Array.from({ length: code.length }, () => '<span class="pindot on"></span>').join('')
      : '';
  };
  paint();

  const submit = async () => {
    if (lockBusy || code.length < 4) return;
    lockBusy = true;
    const uq = myUq();
    try {
      const r = await pinVerify(uq, code);
      const d = r || {};
      /* pin_source='login' → le backend a vérifié le code de connexion :
       * pin_configured=false mais valid fait foi. Sans aucun PIN côté
       * compte, le backend renvoie juste pin_configured=false → accès. */
      if (d.valid === true || (d.pin_configured === false && d.pin_source !== 'login')) {
        unlockVault();
        toast(d.pin_configured === false ? 'Aucun PIN configuré — accès autorisé' : 'Bienvenue dans ton coffre');
        loadWallet(true).then(() => window.__uqRender?.());
        window.__uqRender?.();
        return;
      }
      toast(d.message || 'Code PIN incorrect');
    } catch (err) {
      toast(err && err.message ? err.message : 'Vérification impossible');
    }
    lockBusy = false;
    code = '';
    paint();
    pinShake(qs('.lockwrap', root));
  };

  qs('#keys', root)?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b || lockBusy) return;
    const k = b.dataset.k;
    if (k === 'del') { clearTimeout(submit._t); code = code.slice(0, -1); paint(); return; }
    if (k === 'bio') {
      /* Biometrie systeme (empreinte/visage/code verrouillage) :
       * si l'appareil confirme, le coffre s'ouvre sans taper le PIN.
       * Sinon on retombe sur la saisie du code. */
      b.disabled = true;
      void biometryNatif().then((ok) => {
        b.disabled = false;
        if (ok) {
          unlockVault();
          toast('Coffre déverrouillé');
          loadWallet(true).then(() => window.__uqRender?.());
          window.__uqRender?.();
        } else {
          toast('Biométrie indisponible — entre ton code PIN');
        }
      });
      return;
    }
    if (!/^\d$/.test(k) || code.length >= 6) return;
    code += k;
    paint();
    clearTimeout(submit._t);
    submit._t = setTimeout(() => { void submit(); }, code.length >= 4 ? 900 : 0);
  });
}

/* ---------------- feuilles réelles ---------------- */
function copyText(txt, label) {
  copyNatif(txt).then((ok) => toast(ok ? (label || 'Identifiant') + ' copié' : 'Copie impossible'));
}

function openSend(prefill) {
  prefill = prefill || {};
  const m = sheet({
    title: 'Envoyer',
    lead: 'Le BORB ne s’envoie jamais directement : il passe par le carnet d’ordres (vente contre fiat).',
    body:
      '<div class="fld"><label>Ce que j’envoie</label><select class="inp" id="asset">' +
        '<option value="fiat">Devise fiat (USD · CDF · EUR)</option>' +
        '<option value="borb">BORB — via le carnet d’ordres</option></select></div>' +
      '<div id="fiatfields">' +
      '<div class="fld"><label>Destinataire (pseudo uq@… ou UQ-…)</label><input class="inp" id="to" placeholder="uq@marie" value="' + esc(prefill.to || '') + '"/></div>' +
      '<div class="row2">' +
        '<div class="fld"><label>Devise</label><select class="inp" id="cur">' +
          ['USD', 'CDF', 'EUR'].map((c) => '<option' + (prefill.cur === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></div>' +
        '<div class="fld"><label>Montant</label><input class="inp" id="amt" inputmode="decimal" placeholder="20" value="' + esc(prefill.amount || '') + '"/></div>' +
      '</div></div>' +
      '<p class="tiny" style="margin:0 0 4px">Solde BORB : <b>' + fmtCompact(borbTotal()) + '</b> · Solde fiat : <b>' + (soldeDisplay().affiche != null ? fmtFiat(soldeDisplay().affiche) + ' ' + soldeDisplay().devise : '—') + '</b></p>',
    actions: '<button class="btn" style="width:100%" data-go>Envoyer</button>'
  });
  const asset = m.card.querySelector('#asset');
  const fiatFields = m.card.querySelector('#fiatfields');
  asset.addEventListener('change', () => { fiatFields.style.display = asset.value === 'borb' ? 'none' : ''; });
  m.card.querySelector('[data-go]').addEventListener('click', async () => {
    /* BORB → carnet d'ordres : le seul chemin autorisé pour céder du
     * BORB (vente escrow contre fiat). On y conduit directement. */
    if (asset.value === 'borb') {
      m.close();
      toast('Le BORB s’échange via le carnet d’ordres');
      go('/b/trading?tab=p2p&side=sell');
      return;
    }
    const to = m.card.querySelector('#to').value.trim();
    const cur = m.card.querySelector('#cur').value;
    const amt = Number(m.card.querySelector('#amt').value);
    if (!to) { toast('Destinataire requis'); return; }
    if (!(amt > 0)) { toast('Montant invalide'); return; }
    const btn = m.card.querySelector('[data-go]');
    btn.disabled = true;
    try {
      const r = await borbSend({
        sender: myUq(),
        recipient: to,
        currency: cur,
        amount_currency: amt,
        amount_points: 0,
        fee_points: 0,
        memo: ''
      });
      if (r && r.status === 'success') {
        m.close();
        toast('Envoyé · ' + amt.toLocaleString('fr-FR') + ' ' + cur);
        loadWallet(true).then(() => window.__uqRender?.());
      } else {
        btn.disabled = false;
        toast((r && r.message) || 'Envoi refusé');
      }
    } catch (err) {
      btn.disabled = false;
      toast(err && err.message ? err.message : 'Envoi impossible');
    }
  });
}

/* Lib QR servie par le nœud BORB (même source que le wallet en ligne). */
let qrLibPromise = null;
function loadQrLib() {
  if (window.qrcode) return Promise.resolve(true);
  if (!qrLibPromise) qrLibPromise = new Promise((res) => {
    const s = document.createElement('script');
    s.src = 'https://uq-borb-node-r5q8.onrender.com/vendor/qrcode.min.js';
    s.onload = () => res(!!window.qrcode);
    s.onerror = () => res(false);
    document.head.appendChild(s);
  });
  return qrLibPromise;
}
function qrDataUrl(text) {
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createDataURL(6, 8);
  } catch { return ''; }
}

/* Allocation BORB → devise fiat (et retour) : POST /api/account/wallets/convert.
 * Le backend débite les points BORB, crédite multi_wallets (persisté dans
 * uq_index.db) et déduit les frais plateforme. Le PIN du compte est exigé.
 * Une fois en USD/CDF/EUR, la valeur ne peut revenir en BORB qu'en repassant
 * par une conversion explicite — elle n'entre jamais dans le carnet d'ordres. */
/* Acces lecture pour les autres ecrans (P2P trading) : soldes reels
 * charges par loadWallet — BORB ledger + fiat detenu + etat reseau. */
export function walletBalances() {
  return {
    ready: W.ready,
    online: W.online,
    borb: borbTotal(),
    borbConvertible: borbConvertible(),
    frozen: (W.borb && W.borb.balance && Number(W.borb.balance.frozen_points)) || 0,
    currencies: W.currencies.map((c) => ({ code: c.code, balance: Number(c.balance) || 0 }))
  };
}

/* ---------- Crypto : achat en Boutique Trading ----------
 * Les crypto (BTC, XAU…) ne se convertissent pas dans le wallet — elles
 * s'ACHÈTENT avec du BORB au taux officiel, soldes affichés dans le
 * trading. Sources de taux : /api/rates/live (USD par unité). */
export function cryptoAssets() {
  const borbUsd = borbPriceUsd();
  return [['BTC', 'Bitcoin'], ['XAU', 'Or']].map(([code, name]) => {
    const usd = assetUsdRate(code);
    return { code, name, usd, borbUsd };
  }).filter((a) => a.usd > 0);
}
export function cryptoHeld() {
  const m = {};
  W.currencies.forEach((c) => {
    if (CRYPTO_ACTIFS.has(c.code)) m[c.code] = Number(c.balance) || 0;
  });
  return m;
}

const IDEM_KEY = 'uq_convert_idem_v1';
function convertIdemKey(uq, from, to, amt) {
  const fp = [uq, from, to, Number(amt)].join('|');
  try {
    const saved = JSON.parse(localStorage.getItem(IDEM_KEY) || 'null');
    if (saved && saved.fp === fp && saved.key && Date.now() - saved.ts < 24 * 3600 * 1000) {
      saved.ts = Date.now();
      try { localStorage.setItem(IDEM_KEY, JSON.stringify(saved)); } catch {}
      return saved.key;
    }
  } catch {}
  let key = '';
  try { if (typeof crypto !== 'undefined' && crypto.randomUUID) key = crypto.randomUUID(); } catch {}
  if (!key) key = 'conv_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  try { localStorage.setItem(IDEM_KEY, JSON.stringify({ fp, key, ts: Date.now() })); } catch {}
  return key;
}
function clearConvertIdem() { try { localStorage.removeItem(IDEM_KEY); } catch {} }

/* Conversion mutualisée BORB→crypto / crypto→fiat… : PIN local hors-ligne,
 * API en ligne, repli local sur erreur réseau. Retourne {ok,got?,error?,local?}. */
export async function convertAssets(uq, from, to, amt, pin) {
  if (!(amt > 0)) return { ok: false, error: 'Montant invalide' };
  if (!/^\d{4,6}$/.test(String(pin || '').trim())) return { ok: false, error: 'Code PIN requis (4 à 6 chiffres)' };
  pin = String(pin).trim();
  const local = () => {
    /* Règle : le BORB n'existe qu'en ligne (le nœud est le seul ledger).
     * Hors-ligne, seules les devises (USD, fiat locaux) bougent. */
    if (from === 'BORB' || to === 'BORB') {
      return { ok: false, error: 'Le BORB n’est pas disponible hors-ligne — utilise les devises (USD, fiat) ou reconnecte-toi.' };
    }
    if (!pinOk(pin)) return { ok: false, error: 'Code PIN incorrect' };
    const r = localConvert(uq, from, to, amt);
    return r.ok ? { ok: true, got: r.got, local: true } : r;
  };
  if (W.online === false) return local();
  /* Clé anti-doublon : créée UNE fois par tentative, gardée dans le
   * stockage local tant que le résultat n'est pas certain. Si la
   * réponse se perd puis que l'utilisateur réessaie avec les mêmes
   * paramètres, la même clé repart : le serveur renvoie la conversion
   * d'origine sans débiter une deuxième fois. */
  const idemKey = convertIdemKey(uq, from, to, amt);
  try {
    const r = await walletsConvert({ uq_number: uq, from, to, amount: amt, pin, idempotency_key: idemKey });
    if (r && r.status === 'success') {
      /* Montant réellement reçu = réponse serveur, jamais l'aperçu.
       * Compte convert renvoie amount_to ; l'autre endpoint amount_out.
       * Le serveur a CONFIRMÉ (status success) : la conversion est faite.
       * Si le montant manque, on ne renvoie pas d'erreur : l'écran
       * afficherait un échec et pousserait à réessayer = doublon.
       * On renvoie un succès avec got=null (« montant inconnu ») ;
       * l'appelant recharge les soldes pour voir le vrai montant. */
      const gotRaw = r.amount_to != null ? r.amount_to : r.amount_out;
      const got = Number(gotRaw);
      const known = Number.isFinite(got) && got > 0;
      clearConvertIdem();
      return { ok: true, got: known ? got : null, fee: Number(r.fee) || 0, confirmed: true, dedupe: r.dedupe === true };
    }
    /* Refus net du serveur : rien n'a été converti, la clé peut partir. */
    clearConvertIdem();
    return { ok: false, error: (r && r.message) || 'Conversion refusée' };
  } catch (err) {
    if (err && err.status && err.status < 500) {
      clearConvertIdem();
      return { ok: false, error: err.message || 'Conversion refusée' };
    }
    /* Coupure : résultat inconnu. On GARDE la clé (stockage local)
     * pour qu'un nouvel essai avec les mêmes paramètres rejoue la
     * même conversion côté serveur, sans second débit. */
    /* Coupure sans réponse claire (réseau, timeout, 5xx bascule) :
     * la requête a PU atteindre le serveur et convertir. On ne dit
     * surtout pas « échec » : l'écran pousserait à réessayer et le
     * serveur convertirait une deuxième fois. On reste en état
     * « incertain » : l'appelant recharge les soldes pour vérifier,
     * et le bouton ne relance plus rien. Cas BORB : pas de repli
     * local (le BORB n'existe qu'en ligne) — l'incertain prime.
     * Cas fiat→fiat : le repli local reste possible_car la requête
     * n'a pas été confirmée... non : même fiat, un envoi parti peut
     * avoir converti côté serveur. Donc incertain partout.
     * Seul W.online===false AVANT l'appel autorise le local pur. */
    W.online = false;
    return { ok: true, uncertain: true, got: null, fee: 0, confirmed: false };
  }
}

/* ---------- Conversion multi-actifs — assistant pas-a-pas ----------
 * 4 ecrans dedies, sans scroll : De → Vers → Montant → Code PIN.
 * Actifs : BORB + catalogue fiat complet + crypto/metaux (BTC, XAU),
 * miroir de DEVISES_DEFAUT cote backend (wallets.rs). */

const WZ_STEPS = ['De', 'Vers', 'Montant', 'Code PIN'];

export async function openAllocate() {
  /* La conversion vit dans UQ Trading (onglet P2P) — on peut y arriver
   * sans avoir ouvert le coffre : on charge le wallet d'abord. */
  if (!W.ready) await loadWallet();
  const uq = myUq();
  const kindOf = (code) => code === 'BORB' ? 'borb' : (CRYPTO_ACTIFS.has(code) ? 'crypto' : 'fiat');
  const assetName = (code) => code === 'BORB' ? 'Borobuduur'
    : code === 'BTC' ? 'Bitcoin' : code === 'XAU' ? 'Or' : code;
  const badge = (code) =>
    '<span class="conv-cur ' + kindOf(code) + '">' +
    (code === 'BORB' ? icon('shield') + ' BORB' : esc(code)) + '</span>';
  /* Sources = actifs reellement detenus (solde > 0) ; BORB toujours
   * propose en tete — le solde decide si la conversion passe. */
  const sources = [{ code: 'BORB', bal: borbConvertible() }];
  W.currencies.forEach((c) => {
    /* Crypto exclues : elles s'achetent dans la Boutique Trading,
     * pas par conversion — le wallet ne garde que fiat + BORB. */
    if (CRYPTO_ACTIFS.has(c.code)) return;
    const n = Number(c.balance) || 0;
    if (n > 0) sources.push({ code: c.code, bal: n });
  });
  sources.slice(1).sort((a, b) => b.bal - a.bal);
  let step = 0;
  let from = null, to = null, amtStr = '';
  let pinHint = W.online === false
    ? 'Mode hors-ligne — le code local du coffre est vérifié, synchro plus tard'
    : 'Vérification du code configuré…';
  const m = sheet({
    title: 'Convertir',
    lead: 'Échange BORB ⇄ devises fiat au taux live — les crypto s\'achètent dans la Boutique.',
    body: '<div class="wz" id="wz"></div>'
  });
  const wz = m.card.querySelector('#wz');
  /* Lit l'état réel du PIN pour le dernier écran. */
  pinStatus(uq).then((d) => {
    if (W.online === false) return;
    pinHint = (d && d.pin_configured)
      ? 'Code PIN du coffre (configuré dans Réglages)'
      : 'Code PIN de connexion — configure le code du coffre dans Réglages pour plus de sécurité';
    const h = m.card.querySelector('#wzpinhint');
    if (h && step === 3) h.textContent = pinHint;
  }).catch(() => {});

  const paint = () => {
    const dots = WZ_STEPS.map((s, i) =>
      '<i class="' + (i < step ? 'done' : i === step ? 'on' : '') + '"></i>').join('');
    let html = '<div class="wz-top">' +
      (step > 0 ? '<button class="wz-back" data-back>' + icon('back') + '</button>' : '') +
      '<div class="wz-dots">' + dots + '</div>' +
      '<span class="wz-step">' + (step + 1) + '/4 · ' + WZ_STEPS[step] + '</span></div>';

    if (step === 0) {
      /* Écran 1 — DE : une ligne par actif détenu, solde visible. */
      html += '<div class="wz-list">' + sources.map((s) =>
        '<button class="wz-row" data-src="' + esc(s.code) + '">' +
        '<span class="wz-badge ' + kindOf(s.code) + '">' +
          (s.code === 'BORB' ? icon('shield') : esc(s.code)) + '</span>' +
        '<span class="wz-meta"><b>' + esc(s.code) + '</b>' +
        '<i>' + esc(assetName(s.code)) + ' · solde ' + fmtAsset(s.code, s.bal) + '</i></span>' +
        '<span class="wz-go">' + icon('chev') + '</span></button>').join('') + '</div>';
    } else if (step === 1) {
      /* Écran 2 — VERS : BORB (si la source est fiat) + toutes les
       * devises fiat du catalogue, en grille de chips. */
      const fiats = CATALOG_FIAT.filter((c) => c !== from);
      html += (from !== 'BORB'
        ? '<p class="wz-h">Crypto &amp; réserves</p><div class="wz-list">' +
          '<button class="wz-row" data-tgt="BORB">' +
          '<span class="wz-badge borb">' + icon('shield') + '</span>' +
          '<span class="wz-meta"><b>BORB</b><i>Borobuduur</i></span>' +
          '<span class="wz-go">' + icon('chev') + '</span></button></div>'
        : '') +
        '<p class="wz-h">Devises fiat</p><div class="wz-chips">' +
        fiats.map((c) => '<button class="wz-chip" data-tgt="' + c + '">' + c + '</button>').join('') +
        '</div>';
    } else if (step === 2) {
      /* Écran 3 — MONTANT : récap, grand champ, aperçu live du résultat. */
      const bal = assetBalance(from);
      html += '<div class="wz-recap">' + badge(from) +
        '<span class="wz-arrow">' + icon('refresh') + '</span>' + badge(to) + '</div>' +
        '<label class="wz-amt"><input id="wzamt" inputmode="decimal" placeholder="0" autocomplete="off" value="' + esc(amtStr) + '"/>' +
        '<span class="wz-unit">' + esc(from) + '</span></label>' +
        '<button class="wz-max" data-max>Max · ' + fmtAsset(from, bal) + '</button>' +
        '<div class="conv-res off" id="wzprev"><span>Tu recevras</span><b>—</b></div>' +
        '<p class="tiny" style="margin:8px 0 0">Solde ' + esc(from) + ' : <b>' + fmtAsset(from, bal) + '</b>' +
        (W.online === false ? ' · mode hors-ligne' : '') + rateTag() + '</p>';
    } else {
      /* Écran 4 — CODE PIN : récapitulatif + code + conversion. */
      const amt = Number(String(amtStr).replace(',', '.'));
      const got = previewGot(from, to, amt);
      html += '<div class="wz-recap small">' + badge(from) +
        '<span class="wz-arrow">' + icon('refresh') + '</span>' + badge(to) + '</div>' +
        '<p class="wz-sum"><b>' + fmtAsset(from, amt) + ' ' + esc(from) + '</b> → ' +
        '<b>' + (got > 0 ? '≈ ' + fmtAsset(to, got) + ' ' + esc(to) : '—') + '</b></p>' +
        '<div class="conv-pin"><input class="inp pin-input" id="wzpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/>' +
        '<span class="lock">' + icon('lock') + '</span></div>' +
        '<p class="tiny" id="wzpinhint" style="margin:0 0 10px">' + esc(pinHint) + '</p>' +
        '<button class="btn" style="width:100%" data-go>Convertir</button>';
    }
    if (step === 2) {
      html += '<button class="btn" style="width:100%;margin-top:12px" data-cont>Continuer</button>';
    }
    wz.innerHTML = html;
    wire();
  };

  /* Fraîcheur du taux affichée honnêtement : live (<2 min), cache daté,
   * ou rien si jamais capturé. */
  const rateTag = () => {
    const f = rateFreshness();
    if (f === 'live') return ' · taux live';
    if (f === 'cache') { const a = snapshotAgeLabel(); return a ? ' · taux ' + a : ' · taux cache'; }
    return '';
  };
  /* Aperçu live : USD par actif → conversion croisée. */
  const previewGot = (f, t, amt) => {
    if (!(amt > 0)) return 0;
    const rf = assetUsdRate(f), rt = assetUsdRate(t);
    if (!(rf > 0) || !(rt > 0)) return 0;
    return roundAsset(t, (amt * rf) / rt);
  };
  const paintPreview = () => {
    const amt = Number(String(amtStr).replace(',', '.'));
    const bal = assetBalance(from);
    const got = previewGot(from, to, amt);
    const ok = got > 0 && amt <= bal + 1e-9;
    const prev = wz.querySelector('#wzprev');
    if (!prev) return;
    prev.classList.toggle('off', !ok);
    prev.querySelector('b').textContent = ok ? '≈ ' + fmtAsset(to, got) + ' ' + to : '—';
    prev.querySelector('span').textContent = ok ? 'Tu recevras'
      : (amt > 0 ? (got <= 0 ? 'Taux indisponible' : 'Solde insuffisant') : 'Tu recevras');
  };

  const wire = () => {
    const back = wz.querySelector('[data-back]');
    if (back) back.addEventListener('click', () => { step = Math.max(0, step - 1); paint(); });
    wz.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => {
      from = b.dataset.src; step = 1; paint();
    }));
    wz.querySelectorAll('[data-tgt]').forEach((b) => b.addEventListener('click', () => {
      to = b.dataset.tgt; step = 2; paint();
      const inp = wz.querySelector('#wzamt');
      if (inp) { inp.focus(); inp.addEventListener('input', () => {
        amtStr = inp.value; paintPreview();
      }); }
    }));
    const max = wz.querySelector('[data-max]');
    if (max) max.addEventListener('click', () => {
      const inp = wz.querySelector('#wzamt');
      if (!inp) return;
      inp.value = String(assetBalance(from));
      amtStr = inp.value;
      inp.dispatchEvent(new Event('input'));
    });
    const cont = wz.querySelector('[data-cont]');
    if (cont) cont.addEventListener('click', () => {
      const amt = Number(String(amtStr).replace(',', '.'));
      const got = previewGot(from, to, amt);
      if (!(amt > 0) || !(got > 0)) { toast('Montant invalide ou taux indisponible'); return; }
      if (amt > assetBalance(from) + 1e-9) { toast('Solde ' + from + ' insuffisant'); return; }
      step = 3; paint();
    });
    const go = wz.querySelector('[data-go]');
    if (go) go.addEventListener('click', () => confirmConvert(go));
  };

  const confirmConvert = async (btn) => {
    const amt = Number(String(amtStr).replace(',', '.'));
    const pin = (wz.querySelector('#wzpin') || {}).value?.trim() || '';
    btn.disabled = true;
    if (!/^\d{4,6}$/.test(pin)) { btn.disabled = false; toast('Code PIN requis (4 à 6 chiffres)'); pinShake(wz.querySelector('#wzpin')); return; }
    const r = await convertAssets(uq, from, to, amt, pin);
    if (!r.ok) { btn.disabled = false; toast(r.error || 'Conversion impossible'); pinShake(wz.querySelector('#wzpin')); const pe = wz.querySelector('#wzpin'); if (pe) pe.value = ''; return; }
    m.close();
    toast(r.got != null
      ? fmtAsset(from, amt) + ' ' + from + ' → ' + fmtAsset(to, r.got) + ' ' + to + (r.local ? ' (synchro en attente)' : ' converti')
      : (r.uncertain
        ? 'Réponse perdue — soldes rechargés pour vérifier (ne réessaie pas)'
        : fmtAsset(from, amt) + ' ' + from + ' → ' + to + ' converti'));
    loadWallet(true).then(() => window.__uqRender?.());
    window.__uqRender?.();
  };
  paint();
}

/* ---------- Coffre distribué Shamir 3/5 ----------
 * La clé de récupération est découpée : 3 parts cloud (GitHub,
 * Firestore, base Render) + 2 codes personnels. Aucun cloud seul
 * ne peut reconstruire — il faut ≥3 parts. */
function openVault() {
  const uq = myUq();
  const configured = !!(W.vault && W.vault.configured);

  if (!configured) {
    const m = sheet({
      title: 'Activer le coffre distribué',
      lead: 'Ta clé de récupération sera découpée en 5 parts (seuil 3) et répartie sur GitHub, Firestore, le cloud UQ + 2 codes personnels. Aucun serveur seul ne peut jamais reconstruire ta clé.',
      body:
        '<div class="fld"><label>Code PIN du compte</label>' +
        '<input class="inp pin-input" id="vpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/></div>' +
        '<p class="tiny" style="margin:0">Les 2 codes personnels ne seront affichés qu\'une seule fois — note-les avant de continuer.</p>',
      actions: '<button class="btn" style="width:100%" data-go>Activer Shamir 3/5</button>'
    });
    const pinEl = m.card.querySelector('#vpin');
    m.card.querySelector('[data-go]').addEventListener('click', async () => {
      const pin = pinEl.value.trim();
      if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis'); pinShake(pinEl); return; }
      /* Le PIN sert de preuve de possession pour l'activer — on vérifie
       * d'abord via pin/verify, puis on demande le split. */
      try {
        const pv = await pinVerify(uq, pin);
        if (!(pv && (pv.valid === true || pv.pin_configured === false))) {
          toast((pv && pv.message) || 'Code PIN incorrect');
          pinShake(pinEl);
          pinEl.value = '';
          return;
        }
      } catch (e) {
        toast(e && e.message ? e.message : 'Vérification impossible');
        return;
      }
      const btn = m.card.querySelector('[data-go]');
      btn.disabled = true;
      try {
        const r = await vaultSplit(uq);
        if (r && r.status === 'success') {
          showRecoveryCodes(m, r.recovery_codes || []);
          W.vault = { configured: true, k: r.k, n: r.n };
        } else {
          btn.disabled = false;
          toast((r && r.message) || 'Activation impossible');
        }
      } catch (e) {
        btn.disabled = false;
        toast(e && e.message ? e.message : 'Activation impossible');
      }
    });
    return;
  }

  /* Déjà configuré : statut + récupération. */
  const m = sheet({
    title: 'Coffre distribué — Shamir ' + (W.vault.k || 3) + '/' + (W.vault.n || 5),
    lead: 'Ta clé est répartie sur 3 clouds + tes codes personnels. Aucun cloud seul ne peut la reconstruire.',
    body:
      '<div class="tline"><span>GitHub (backup chiffré)</span><b>1 part</b></div>' +
      '<div class="tline"><span>Firestore</span><b>1 part</b></div>' +
      '<div class="tline"><span>Cloud UQ</span><b>1 part</b></div>' +
      '<div class="tline"><span>Tes codes personnels</span><b>2 parts</b></div>' +
      '<div class="fld" style="margin-top:10px"><label>Codes de récupération (un par ligne)</label>' +
      '<textarea class="inp" id="vcodes" rows="3" placeholder="UQ1-4-…&#10;UQ1-5-…" style="font-family:monospace;font-size:11px"></textarea></div>' +
      '<p class="tiny" style="margin:0">La récupération récupère les parts cloud automatiquement — il te faut au moins 1 code personnel valide.</p>',
    actions:
      '<button class="btn ghost" style="width:100%;margin-bottom:8px" data-rec>Récupérer ma clé</button>' +
      '<button class="btn" style="width:100%" data-copy-info>Copier le mode d\'emploi</button>'
  });
  m.card.querySelector('[data-rec]').addEventListener('click', async () => {
    const brut = (m.card.querySelector('#vcodes').value || '').trim();
    const shares = brut.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!shares.length) { toast('Colle au moins 1 code de récupération'); return; }
    const btn = m.card.querySelector('[data-rec]');
    btn.disabled = true;
    try {
      const r = await vaultCombine({ uq_number: uq, shares });
      if (r && r.status === 'success' && r.secret) {
        m.card.querySelector('[data-rec]').disabled = true;
        m.card.querySelector('[data-copy-info]').disabled = true;
        m.card.querySelector('#vcodes').closest('.sbody').innerHTML =
          '<div style="padding:14px;text-align:center">' +
          '<div style="font-size:30px;margin-bottom:8px">🔓</div>' +
          '<b style="font-size:14px">Clé de récupération</b>' +
          '<p class="tiny" style="word-break:break-all;font-family:monospace;margin:10px 0">' + esc(r.secret) + '</p>' +
          '<button class="btn" data-copy-sec style="width:100%">Copier la clé</button>' +
          '<p class="tiny" style="margin:10px 0 0">Conserve-la en lieu sûr — elle ne sera plus jamais affichée.</p>' +
          '</div>';
        m.card.querySelector('[data-copy-sec]').addEventListener('click', () => {
          navigator.clipboard?.writeText(r.secret).then(() => toast('Clé copiée'));
        });
      } else {
        btn.disabled = false;
        toast((r && r.message) || 'Récupération impossible');
      }
    } catch (e) {
      btn.disabled = false;
      toast(e && e.message ? e.message : 'Récupération impossible');
    }
  });
  m.card.querySelector('[data-copy-info]').addEventListener('click', () => {
    const txt = 'Coffre UQ — Shamir 3/5\n' +
      'Parts cloud : GitHub + Firestore + cloud UQ (récupérées automatiquement)\n' +
      'Parts perso : 2 codes « UQ1-… » à conserver hors-ligne\n' +
      'Règle : il faut 3 parts sur 5 pour reconstruire la clé.';
    navigator.clipboard?.writeText(txt).then(() => toast('Mode d\'emploi copié'));
  });
}

function showRecoveryCodes(m, codes) {
  const goBtn = m.card.querySelector('[data-go]');
  if (goBtn) goBtn.disabled = true;
  m.card.querySelector('#vpin').closest('.sbody').innerHTML =
    '<div style="padding:4px 0 10px">' +
    '<b style="font-size:14px">Tes 2 codes de récupération</b>' +
    '<p class="tiny" style="margin:6px 0 10px">Note-les MAINTENANT — ils ne seront plus jamais affichés. Chaque code = 1 part sur 5.</p>' +
    codes.map((c, i) =>
      '<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">' +
      '<code style="flex:1;font-size:11px;word-break:break-all;background:rgba(255,255,255,.06);padding:10px;border-radius:10px">' + esc(c) + '</code>' +
      '<button class="btn sm ghost" data-cc' + i + '>Copier</button></div>').join('') +
    '<button class="btn" style="width:100%;margin-top:6px" data-done>J\'ai noté mes codes</button>' +
    '</div>';
  codes.forEach((c, i) => {
    m.card.querySelector('[data-cc' + i + ']')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(c).then(() => toast('Code ' + (i + 1) + ' copié'));
    });
  });
  m.card.querySelector('[data-done]')?.addEventListener('click', () => {
    m.close();
    toast('Coffre Shamir activé — clé répartie sur 5 clouds/perso');
    loadWallet(true).then(() => window.__uqRender?.());
  });
}

async function openReceive() {
  const d = meData();
  const m = d && d.me ? d.me : {};
  const uq = myUq();
  const pseudo = localStorage.getItem('uq_pseudo') || m.pseudo || m.handle || '';
  /* Adresse publique = pseudo (le UQ reste privé). La clé publique Ed25519
   * du ledger est l'adresse longue chiffrée affichée sous le QR. */
  const handle = pseudo ? 'uq@' + pseudo : uq;
  const [compte, qrOk] = await Promise.all([
    borbNodeCompte(uq).catch(() => null),
    loadQrLib()
  ]);
  const cle = compte && compte.cle_publique ? String(compte.cle_publique) : '';
  const cleShort = cle ? cle.slice(0, 12) + '…' + cle.slice(-8) : '';
  /* Le QR encode l'URL de paiement officielle : api.uqplatform.com/pay
   * (preuve de plateforme + Android App Link). Qui scanne :
   *  - a l'app → elle s'ouvre directement sur Envoyer pré-rempli ;
   *  - n'a pas l'app → page /pay avec bouton de téléchargement. */
  const payUrl = 'https://api.uqplatform.com/pay?to=' + encodeURIComponent(handle) +
    (cle ? '&key=' + encodeURIComponent(cle) : '');
  const qrPayload = payUrl;
  const qrUrl = qrOk ? qrDataUrl(qrPayload) : '';
  const m2 = sheet({
    title: 'Recevoir',
    lead: 'Partage ton adresse — la personne qui envoie la copie ou scanne le QR.',
    body:
      (qrUrl
        ? '<div style="display:flex;flex-direction:column;align-items:center;gap:6px;margin-bottom:12px">' +
            '<img src="' + qrUrl + '" alt="QR" style="width:180px;height:180px;border-radius:12px;background:#fff;padding:8px"/>' +
            '<div class="tiny" style="text-align:center;line-height:1.5">api.uqplatform.com/pay<br/>uqplatform.com</div>' +
          '</div>'
        : '') +
      '<div style="display:flex;align-items:center;gap:10px;padding:12px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid var(--line2);margin-bottom:12px">' +
        '<span class="shop-ava" style="width:42px;height:42px;font-size:20px;flex:0 0 42px">🧑🏽‍💻</span>' +
        '<div style="flex:1;min-width:0"><b style="font-size:13px">' + esc(handle) + '</b>' +
          (cleShort ? '<div class="tiny" style="font-family:monospace">' + esc(cleShort) + '</div>' : '') +
        '</div>' +
        '<button class="btn sm ghost" data-copy>Copier</button>' +
      '</div>' +
      (cle
        ? '<div class="fld" style="margin-bottom:10px"><label>Adresse chiffrée (clé publique)</label>' +
            '<div class="row" style="gap:8px"><input class="inp" readonly value="' + esc(cle) + '" style="font-family:monospace;font-size:11px"/>' +
            '<button class="btn sm ghost" data-copy-cle>Copier</button></div></div>'
        : '<p class="tiny">Adresse chiffrée indisponible — réessaie plus tard.</p>') +
      '<p class="tiny">Le BORB reçu est converti automatiquement au taux live. Ton numéro UQ reste privé.</p>',
    actions: ''
  });
  m2.card.querySelector('[data-copy]').addEventListener('click', () =>
    copyText(handle, 'Adresse'));
  const bc = m2.card.querySelector('[data-copy-cle]');
  if (bc) bc.addEventListener('click', () => copyText(cle, 'Clé publique'));
}
