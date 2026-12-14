/* api.js — client HTTP réel vers le backend UQ.
 *
 * Deux bases sont essayées dans l'ordre : le domaine personnalisé puis le
 * domaine Render de repli. L'app reste utilisable même si le nom de domaine
 * expire. En natif (APK), les requêtes passent par fetch standard — le
 * serveur autorise capacitor://localhost et https://localhost en CORS.
 */

/* En dev web (localhost), les appels partent en relatif '/api/…' : le proxy
 * Vite les redirige vers api.uqplatform.com — sans ça, fetch absolu = CORS
 * bloqué (localhost:3000 n'est pas dans ALLOWED_ORIGINS) = « fail to fetch ».
 * En APK, CapacitorHttp n'est pas soumis au CORS : on garde les URL absolues. */
const NATIVE_APP = (() => {
  try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }
  catch { return false; }
})();
const IS_LOCAL_WEB = !NATIVE_APP && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const BASES = IS_LOCAL_WEB ? [''] : [
  /* Lien principal : domaine officiel. Secours : service Render direct.
   * L'ancien service suspendu (morte, 503 HTML permanent) n'est jamais
   * utilisé : il bloquait la bascule automatique. */
  'https://api.uqplatform.com',
  'https://uq-platform-api-jzhh.onrender.com',
];

const TOKEN_KEY = 'uq.api.token';
/* L'auth React (seul écran React conservé) stocke le JWT dans 'uq_token'.
 * On lit les deux clés pour que la sim et React partagent la session. */
const REACT_TOKEN_KEY = 'uq_token';
const SESSION_KEY = 'uq.api.session';

export function token() {
  try { return localStorage.getItem(REACT_TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
export function setToken(t) {
  try {
    if (t) { localStorage.setItem(TOKEN_KEY, t); localStorage.setItem(REACT_TOKEN_KEY, t); }
    else { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(REACT_TOKEN_KEY); }
  } catch {}
}
export function hasSession() { return !!token(); }
export function clearSession() { setToken(''); try { sessionStorage.removeItem(SESSION_KEY); } catch {} }

let activeBase = BASES[0];

/* HTTP natif Capacitor : en APK, fetch depuis la WebView est bloqué par CORS
 * (origine capacitor://localhost). Le plugin maison UqPinnedHttp (OkHttp +
 * CertificatePinner, enregistré dans MainActivity) contourne ça — c'est
 * LUI qui manquait : Plugins.Http n'existe pas, d'où les « fail to fetch ». */
function nativeHttp() {
  try {
    const cap = window.Capacitor;
    if (cap && cap.isNativePlatform && cap.isNativePlatform()) {
      return cap.Plugins?.UqPinnedHttp || cap.Plugins?.Http || null;
    }
  } catch (e) {}
  return null;
}

async function rawFetch(base, path, opts) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const t = token();
  if (t) headers.Authorization = 'Bearer ' + t;
  const url = base + path;
  const http = nativeHttp();
  if (http) {
    try {
      /* UqPinnedHttp : {url,method,headers,body:string} → {status,body:string}
       * Plugins.Http générique : {url,method,headers,data} → {status,data} */
      const r = await http.request({
        url, method: opts.method || 'GET', headers,
        body: opts.body || undefined,
        data: opts.body ? JSON.parse(opts.body) : undefined,
        connectTimeout: 60000, readTimeout: 60000
      });
      let data = r.data;
      if (data == null && typeof r.body === 'string') {
        try { data = JSON.parse(r.body); } catch { data = r.body; }
      }
      const status = r.status || 0;
      return { ok: status >= 200 && status < 300, status, data };
    } catch (e) {
      return { ok: false, status: 0, data: null };
    }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000); // cold start Render ~50 s
  try {
    const res = await fetch(url, { ...opts, headers, signal: ctrl.signal });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

/** Appel API avec bascule automatique entre les domaines. */
export async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const isAuth = path.startsWith('/api/secure/');
  let lastErr = null;
  for (const base of BASES) {
    try {
      const r = await rawFetch(base, path, opts);
      if (r.status === 0 || r.status >= 500) { lastErr = r; continue; }
      activeBase = base;
      if (!r.ok) {
        const msg = (r.data && (r.data.message || r.data.error)) || ('HTTP ' + r.status);
        const err = new Error(msg);
        err.status = r.status;
        err.data = r.data;
        /* Token invalide/expire (JWT refuse par le serveur) : la session
         * est morte — on purge et on renvoie vers le login React.
         * On ne touche PAS aux 401 metier (mauvais PIN = status/error
         * sans code 'invalid_token'/'missing_authorization'). */
        const code = r.data && (r.data.error || r.data.code);
        const sessionMorte = r.status === 401 && token() && (
          code === 'invalid_token' || code === 'missing_authorization' ||
          code === 'NON_AUTHENTIFIE' || /token|authentification|session/i.test(String(msg))
        );
        if (sessionMorte) {
          clearSession();
          setTimeout(() => { try { window.location.replace('/'); } catch {} }, 60);
        }
        throw err;
      }
      return r.data;
    } catch (e) {
      if (e && e.status && e.status < 500) throw e; // erreur métier : pas de bascule
      lastErr = e;
    }
  }
  /* lastErr peut être un objet {status:0} (plugin natif en échec) — on
   * normalise en Error pour que les écrans affichent un vrai message. */
  if (lastErr instanceof Error) throw lastErr;
  throw new Error('Connexion impossible. Vérifie tes données mobiles ou ton Wi-Fi, puis réessaie.');
}

export const get = (p) => api(p);
export const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) });
export const put = (p, body) => api(p, { method: 'PUT', body: JSON.stringify(body || {}) });
export const del = (p) => api(p, { method: 'DELETE' });

/* ---------------- Auth (parcours /api/secure) ---------------- */

export async function loginStep1(uqNumber) {
  const d = await post('/api/secure/step1', { uq_number: uqNumber });
  if (!d.session_id || !d.tfa_token) throw new Error('Réponse de connexion incomplète.');
  return d;
}

export async function loginStep2(session, email, password) {
  return post('/api/secure/step2', {
    session_id: session.session_id,
    tfa_token: session.tfa_token,
    email,
    password,
  });
}

export async function loginPin(session, pin) {
  return post('/api/secure/step-login-pin', {
    session_id: session.session_id,
    tfa_token: session.tfa_token,
    login_pin: pin,
  });
}

export async function loginFinalize(isOwner, session) {
  const ep = isOwner ? '/api/secure/finalize-owner' : '/api/secure/finalize-user';
  const d = await post(ep, { session_id: session.session_id, tfa_token: session.tfa_token });
  if (d.status !== 'success' || !d.token) throw new Error(d.message || 'Session non finalisée.');
  setToken(d.token);
  try {
    localStorage.setItem('uq_number', d.uq_number || '');
    localStorage.setItem('uq_email', d.uq_email || '');
    localStorage.setItem('uq_pseudo', d.uq_pseudo || '');
    localStorage.setItem('uq_name', d.display_name || '');
  } catch {}
  return d;
}

/* Flux complet : UQ → step1 → (boucle step2 ×3 si besoin) → PIN owner → finalize. */
export async function login(uqNumber, password, pin) {
  let session = await loginStep1(uqNumber);
  const email = String(session.uq_email || '').trim();
  if (!email) throw new Error('Email du compte indisponible.');
  let current = null;
  let owner = false;
  let needsPin = false;
  for (let i = 0; i < 3; i++) {
    if (i > 0) session = await loginStep1(uqNumber);
    const second = await loginStep2(session, email, password);
    if (second.status === 'attempt_required') continue;
    if (second.status !== 'step_required' && second.status !== 'success') {
      throw new Error(second.message || 'Identifiants incorrects.');
    }
    owner = Boolean(second.is_owner ?? session.is_owner);
    current = { session_id: session.session_id, tfa_token: second.tfa_token || session.tfa_token };
    needsPin = owner && Number(second.step) === 3;
    break;
  }
  if (!current) throw new Error('La vérification n’a pas abouti.');
  if (needsPin) {
    if (!pin) return { needPin: true, session: current };
    const d = await loginPin(current, pin);
    if (d.status !== 'step_required' && d.status !== 'success') throw new Error(d.message || 'Code PIN incorrect.');
    current.tfa_token = d.tfa_token || current.tfa_token;
  }
  const fin = await loginFinalize(owner || needsPin, current);
  return { ok: true, data: fin };
}

/* ---------------- Données ---------------- */

export const zandoItems = (lat, lon) => {
  let p = '/api/zando/items';
  const q = [];
  if (lat != null && lon != null) { q.push('lat=' + lat, 'lon=' + lon); }
  if (q.length) p += '?' + q.join('&');
  return get(p);
};
export const zandoShopItems = (shopId) => get('/api/zando/items/' + encodeURIComponent(shopId));

export const zandoItemCreate = (payload) => post('/api/zando/item/create', payload);
export const zandoItemGet = (id) => get('/api/zando/item/' + encodeURIComponent(id));
export const zandoItemUpdate = (id, payload) => put('/api/zando/item/' + encodeURIComponent(id) + '/update', payload);
export const zandoItemDelete = (id) => del('/api/zando/item/' + encodeURIComponent(id) + '/delete');
export const zandoItemPublish = (id) => post('/api/zando/item/' + encodeURIComponent(id) + '/publish', {});
export const zandoItemInteract = (id, payload) => post('/api/zando/item/' + encodeURIComponent(id) + '/interact', payload);
export const zandoItemInteractions = (id) => get('/api/zando/item/' + encodeURIComponent(id) + '/interactions');
export const zandoItemSold = (id) => post('/api/zando/item/' + encodeURIComponent(id) + '/sold', {});

/* ---------------- Marché P2P BORB (carnet d'ordres réel) ----------------
 * Le BORB ne se envoie jamais directement : il s'échange via les offres
 * escrow /api/p2p/market/*. La liste est publique (?public=1) ; prendre
 * une offre et créer la sienne exigent le JWT (+ PIN pour take). */
export const p2pOffers = (q = {}) => {
  const p = new URLSearchParams({ public: '1' });
  Object.entries(q).forEach(([k, v]) => { if (v != null && v !== '') p.set(k, v); });
  return get('/api/p2p/market/offers?' + p.toString());
};
export const p2pOfferCreate = (payload) => post('/api/p2p/market/offers', payload);
export const p2pOfferTake = (id, payload) => post('/api/p2p/market/offers/' + encodeURIComponent(id) + '/take', payload);
export const p2pOfferCancel = (id, payload) => post('/api/p2p/market/offers/' + encodeURIComponent(id) + '/cancel', payload || {});
export const p2pOrders = (uq) => get('/api/p2p/market/orders/' + encodeURIComponent(uq));
export const p2pOrderConfirm = (id, payload) => post('/api/p2p/market/orders/' + encodeURIComponent(id) + '/confirm', payload || {});
export const p2pOrderComplete = (id, payload) => post('/api/p2p/market/orders/' + encodeURIComponent(id) + '/complete', payload || {});
export const p2pOrderCancel = (id, payload) => post('/api/p2p/market/orders/' + encodeURIComponent(id) + '/cancel', payload || {});
export const p2pReceivingMethods = (uq) => get('/api/p2p/receiving-methods/' + encodeURIComponent(uq));

export const zonesList = () => get('/api/zones');
/* Sonde de sante publique — sert a savoir si le backend repond
 * AVANT d'afficher des ecrans qui dependent du reseau (coffre…). */
export const serverHealth = () => get('/api/p2p/health');
export const zonesCreate = (payload) => post('/api/zones', payload);
export const zonesNear = (lat, lon) => get('/api/zones/near?lat=' + lat + '&lon=' + lon);
export const presenceUpdate = (lat, lon) => post('/api/zones/presence', { latitude: lat, longitude: lon });

export const me = () => get('/api/me');
/* Le backend n'expose PAS /api/profile/{uq} : le profil public réel est
 * /api/profile/stats/{uq} (déjà câblé via profileStats). profilePublic
 * reste comme alias pour ne casser aucun import existant. */
export const profilePublic = (uq) => get('/api/profile/stats/' + encodeURIComponent(uq));
export const marketplaceTransactions = (payload) => post('/api/marketplace/transactions', payload);
export const marketplaceMes = () => get('/api/marketplace/mes');

/* ---- Wallet / BORB réels (routes vérifiées dans deploy-api) ---- */
/* Solde BORB : GET /api/borb/balance/{uq} → {balance:{bubbles,points,
 * frozen_points,borb_total,display}, units:[…]} */
export const borbBalance = (uq) => get('/api/borb/balance/' + encodeURIComponent(uq));
/* Séries temporelles pour l'analytics : GET /api/borb/balance/series/{uq} */
export const borbBalanceSeries = (uq, periode) =>
  get('/api/borb/balance/series/' + encodeURIComponent(uq) + (periode ? '?periode=' + encodeURIComponent(periode) : ''));
/* Wallets multi-devises : GET /api/account/wallets/{uq} */
export const accountWallets = (uq) => get('/api/account/wallets/' + encodeURIComponent(uq));
/* Solde compte : GET /api/account/{uq}/balance */
export const accountBalance = (uq) => get('/api/account/' + encodeURIComponent(uq) + '/balance');
/* Tableau de bord : GET /api/dashboard/{uq} */
export const dashboard = (uq) => get('/api/dashboard/' + encodeURIComponent(uq));
/* Historique wallet : GET /api/account/wallets/transfers/{uq} */
export const walletTransfers = (uq) => get('/api/account/wallets/transfers/' + encodeURIComponent(uq));
/* Devises réellement détenues : GET /api/account/wallets/currencies/{uq}
 * → {currencies:[{currency,balance}]} (hors BORB) */
export const walletCurrencies = (uq) => get('/api/account/wallets/currencies/' + encodeURIComponent(uq));
/* Devise préférée : POST /api/account/preferences/currency */
export const setCurrencyPreferences = (payload) => post('/api/account/preferences/currency', payload);
/* Ancienne route fantôme conservée pour compat — retourne le vrai solde BORB. */
export const walletBalance = () => borbBalance(localStorage.getItem('uq_number') || '');
/* Transactions BORB : GET /api/borb/transactions/{uq} */
export const borbTransactions = (uq) => get('/api/borb/transactions/' + encodeURIComponent(uq));
/* Envoi fiat converti : POST /api/borb/send (= bubble_transfer).
 * BORB n'est JAMAIS transferable directement — le backend convertit
 * USD/CDF/etc. en points BORB via le taux live. */
export const borbSend = (payload) => post('/api/borb/send', payload);
/* Conversion d'unités d'affichage : POST /api/borb/convert {account,from,to,amount} */
export const borbConvert = (payload) => post('/api/borb/convert', payload);
/* Chat réel : inbox par UQ, fil pair-à-pair, envoi. */
export const chatInbox = (uq) => get('/api/chat/inbox/' + encodeURIComponent(uq));
export const chatMessages = (peer, me) =>
  get('/api/chat/messages/' + encodeURIComponent(peer) + '?me=' + encodeURIComponent(me));
export const chatSend = (payload) => post('/api/chat/send', payload);
export const chatMarkRead = (payload) => post('/api/chat/read', payload);

/* ===== CHAT V2 : contacts, annuaire, envoi texte/photo/vocal ===== */
export const chatV2Contacts = (uq) => get('/api/chat/v2/contacts/' + encodeURIComponent(uq));
export const chatV2Directory = (q) =>
  get('/api/chat/v2/directory?q=' + encodeURIComponent(q || '') + '&limite=30');
/* payload : { recipient, content?, image?, audio? } — sender = JWT */
export const chatV2Send = (payload) => post('/api/chat/v2/send', payload);
/* Cle publique ECDH P-256 (base64url) — chiffrement de bout en bout. */
export const chatV2SetKey = (payload) => post('/api/chat/v2/key', payload);
export const chatV2Thread = (peer, me) =>
  get('/api/chat/v2/thread/' + encodeURIComponent(peer) + '?me=' + encodeURIComponent(me) + '&relais=1');
/* Acquittement : l'appareil a recu et sauvegarde — le serveur peut purger sa copie. */
export const chatV2Ack = (payload) => post('/api/chat/v2/ack', payload);
export const chatV2Read = (payload) => post('/api/chat/v2/lire', payload);
export const chatV2Categorie = (payload) => post('/api/chat/v2/categorie', payload);
export const chatV2Relation = (me, peer) =>
  get('/api/chat/v2/relation?me=' + encodeURIComponent(me) + '&peer=' + encodeURIComponent(peer));
export const chatV2Invite = (payload) => post('/api/chat/v2/invite', payload);
export const chatV2InviteRespond = (payload) => post('/api/chat/v2/invite/respond', payload);
export const chatV2Requests = (uq) =>
  get('/api/chat/v2/requests?uq=' + encodeURIComponent(uq));
export const chatV2Known = (uq) =>
  get('/api/chat/v2/known?uq=' + encodeURIComponent(uq));
export const chatV2Discover = (uq) =>
  get('/api/chat/v2/discover?uq=' + encodeURIComponent(uq));

/* Déverrouillage biométrique (WebAuthn platform : empreinte/visage). */
export const webauthnLoginBegin = (uq) =>
  post('/api/webauthn/login/begin', { uq_number: uq });
export const webauthnLoginComplete = (payload) =>
  post('/api/webauthn/login/complete', payload);
export const chatV2Notifs = (uq) =>
  get('/api/chat/v2/notifs?uq=' + encodeURIComponent(uq));

/* Demandes d'achat (« je cherche quoi ») : le backend matche la recherche
 * avec l'emploi/profession des comptes et notifie les vendeurs — le nom
 * du demandeur n'est jamais exposé. */
export const demandeCreate = (recherche) => post('/api/demandes', { recherche });
export const demandesList = () => get('/api/demandes');

/* Profil public : stats complètes (publications, vues, likes, réseau,
 * note moyenne, KYC, couleur d'anneau) + état de suivi. */
export const profileStats = (uq) => get('/api/profile/stats/' + encodeURIComponent(uq));
export const reputationGet = (uq) => get('/api/reputation/' + encodeURIComponent(uq));
export const followAdd = (uq) => post('/api/follow/' + encodeURIComponent(uq), {});
export const followRemove = (uq) => del('/api/follow/' + encodeURIComponent(uq));
export const followList = (uq, kind) =>
  get('/api/follow/' + encodeURIComponent(uq) + '/' + (kind === 'following' ? 'following' : 'followers'));

/* Demandes d'amitie (reseau a 1 USD, PIN requis pour repondre). */
export const networkList = () => get('/api/network/list');
export const networkRequest = (payload) => post('/api/network/request', payload);
export const chatReport = (payload) => post('/api/chat/report', payload);
export const chatReportReponse = (id, payload) => post('/api/chat/report/' + encodeURIComponent(id) + '/reponse', payload);
export const networkAccept = (payload) => post('/api/network/accept', payload);
export const networkReject = (payload) => post('/api/network/reject', payload);
export const profileNote = (uq, note) =>
  post('/api/profile/' + encodeURIComponent(uq) + '/note', { note });
export const profileUpdate = (payload) => post('/api/account/profile/update', payload);
export const avatarSet = (uq, avatar) => post('/api/account/avatar/set', { uq_number: uq, avatar });
export const avatarGet = (uq) => post('/api/account/avatar/get', { uq_number: uq });
export const coverSet = (uq, cover) => post('/api/account/cover/set', { uq_number: uq, cover });
export const coverGet = (uq) => post('/api/account/cover/get', { uq_number: uq });
export const preferencesGet = (uq) => get('/api/account/preferences/' + encodeURIComponent(uq));
export const preferencesSet = (payload) => post('/api/account/preferences', payload);
export const reputationDossiers = () => get('/api/reputation/dossiers');
/* Notifications réelles : GET /api/notifications/{uq} → {notifications:[…]}
 * POST /api/notifications/read {ids?} pour marquer lu. */
export const notificationsList = (uq) => get('/api/notifications/' + encodeURIComponent(uq));
export const notificationsRead = (payload) => post('/api/notifications/read', payload || {});
export const analyticsWallet = (uq, periode) =>
  get('/api/analytics/wallet/' + encodeURIComponent(uq) + (periode ? '?periode=' + encodeURIComponent(periode) : ''));
export const zandoAnalytics = (shopId) => get('/api/zando/analytics/' + encodeURIComponent(shopId));
/* Boutiques : GET /api/shops · création et mise à jour côté compte. */
export const shopsList = () => get('/api/shops');
export const shopCreate = (payload) => post('/api/shop/create', payload);
export const shopUpdate = (id, payload) => post('/api/shop/' + encodeURIComponent(id) + '/update', payload);
export const playerStart = (payload) => post('/api/player/start', payload);
export const playerTick = () => post('/api/player/tick', {});
export const playerStop = (contentUrl) => post('/api/player/stop', { content_url: contentUrl });
export const playerStats = () => get('/api/player/stats');
/* ---- Nœud BORB (ledger réel) — uq-borb-node.onrender.com ----
 * C'est LE solde officiel : le wallet en ligne et les ordres P2P vivent
 * ici. La plateforme (/api/borb/balance) lit une base SQLite séparée —
 * les deux ne sont PAS synchronisés. /solde et /taux/live sont publics. */
/* Nœud BORB redéployé via blueprint (srv-dca546uk1f9s738qc7lg) —
 * uq-borb-node.onrender.com reste l'ancien service suspendu. */
const BORB_NODE = 'https://uq-borb-node-r5q8.onrender.com';
async function nodeGet(path) {
  const res = await fetch(BORB_NODE + path);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.message) || ('HTTP ' + res.status));
  return data;
}
export const borbNodeSolde = (uq) =>
  nodeGet('/solde/' + encodeURIComponent(uq) + '?device=uq-sim');
export const borbNodeTaux = () => nodeGet('/taux/live');

/* Espace Entreprise : /ent/client/* — auth par X-Client-Token (jeton du siege). */
const ENT_KEY = (uq) => 'borb_ent_lien_' + uq;
export function entLireLien(uq) {
  try {
    const v = JSON.parse(localStorage.getItem(ENT_KEY(uq)) || 'null');
    return v && v.entreprise && v.client && v.jeton ? v : null;
  } catch { return null; }
}
export const entEnregistrerLien = (uq, lien) =>
  localStorage.setItem(ENT_KEY(uq), JSON.stringify(lien));
export const entOublierLien = (uq) => localStorage.removeItem(ENT_KEY(uq));
async function entCall(lien, method, path, body) {
  const res = await fetch(BORB_NODE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Client-Token': lien.jeton },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && (data.message || data.erreur)) || ('HTTP ' + res.status));
  return data;
}
const seg = encodeURIComponent;
export const entDossier = (l) =>
  entCall(l, 'GET', '/ent/client/' + seg(l.entreprise) + '/' + seg(l.client));
export const entDepot = (l, montant) =>
  entCall(l, 'POST', '/ent/client/depot', { entreprise: l.entreprise, client: l.client, montant });
export const entRetrait = (l, montant) =>
  entCall(l, 'POST', '/ent/client/retrait', { entreprise: l.entreprise, client: l.client, montant });
export const entRembourser = (l, id, montant) =>
  entCall(l, 'POST', '/ent/pret/' + seg(id) + '/rembourser', { montant });
export const entCotiser = (l, id) =>
  entCall(l, 'POST', '/ent/tontine/' + seg(id) + '/cotiser', { client: l.client });
export const borbNodeCompte = (uq) =>
  nodeGet('/compte/' + encodeURIComponent(uq));

/* Taux live : GET /api/rates/live → {rates:{USD,CDF,…}, borb_usd, …}
 * borb_usd = prix interne du BORB en USD (publié par le moteur). */
export const ratesLive = () => get('/api/rates/live');
/* Oracle public : GET /api/oracle/fiat → {rates, borb_usd, …} —
 * borb_usd = prix_actuel du régulateur (plancher 1 USD : >1 USD seulement
 * si la demande dépasse 40 Md). C'est LA cotation officielle du BORB,
 * à ne pas confondre avec /taux/live du nœud (moteur offre/demande à part,
 * plancher ~0 — jamais la référence d'affichage). */
export const oracleFiat = () => get('/api/oracle/fiat');

/* Taux live MUTUALISÉ — un seul fetch /api/rates/live partagé par toute
 * l'app (wallet, feed, réglages…). L'entrée rates[CODE] peut être un
 * nombre ou un objet {taux:…} selon la version du backend. */
let _ratesData = null;
let _ratesP = null;
export function ratesLiveCached() {
  if (!_ratesData && !_ratesP) {
    _ratesP = ratesLive()
      .then((d) => { _ratesData = d; return d; })
      .catch(() => null)
      .finally(() => { _ratesP = null; });
  }
  return _ratesP || Promise.resolve(_ratesData);
}
export function rateValue(entry) {
  if (entry == null) return 0;
  const n = Number(typeof entry === 'object' ? (entry.taux ?? entry.rate ?? entry.value) : entry);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/* Taux synchrone du dernier fetch connu (0 si jamais chargé). */
export function cachedRate(code) {
  return rateValue(_ratesData && _ratesData.rates && _ratesData.rates[code]);
}
export async function liveRate(code) {
  const d = await ratesLiveCached();
  return rateValue(d && d.rates && d.rates[code]);
}
export const geoCountries = () => get('/api/geo/countries');
export const geoRegions = (countryId) => get('/api/geo/regions/' + encodeURIComponent(countryId));
export const geoCities = (regionId) => get('/api/geo/cities/' + encodeURIComponent(regionId));
export const accountCreate = (payload) => post('/api/account/create', payload);

/* PIN compte — verification avant publication (retour {valid, pin_configured}). */
export const pinVerify = (uq, pin) => post('/api/account/pin/verify', { uq_number: uq, pin });
/* PIN réel : POST /api/account/pin/set — exige le MOT DE PASSE du compte
 * + l'ancien PIN si un PIN existe déjà (pin_manager). */
export const pinSet = (payload) => post('/api/account/pin/set', payload);
/* État du code coffre : POST /api/account/pin/status {uq_number}
 * → {pin_configured, pin_status…} — distingue le PIN de connexion
 * (login_pin_*) du PIN coffre (pin_status) exigé par convert/P2P. */
export const pinStatus = (uq) => post('/api/account/pin/status', { uq_number: uq });
/* Conversion atomique BORB ↔ fiat : POST /api/account/wallets/convert
 * {uq_number, from, to, amount, pin} — débite le BORB (points/100),
 * crédite multi_wallets, frais plateforme déduits. Persisté serveur. */
export const walletsConvert = (payload) => post('/api/account/wallets/convert', payload);

/* TRADING — vrai marché : paires USD/{fiat} adossées à l'oracle taux.
 * markets/orderbook/trades publics ; orders exigent uq + JWT + PIN.
 * Ordre market : exécuté immédiatement à l'oracle (frais prélevés).
 * Ordre limit : funds immobilisés, matching ultérieur. */
export const tradingMarkets = () => get('/api/trading/markets');
export const tradingOrderbook = (pair) => get('/api/trading/orderbook/' + encodeURIComponent(pair));
export const tradingTrades = (pair) => get('/api/trading/trades/' + encodeURIComponent(pair));
export const tradingOrders = (uq) => get('/api/trading/orders/' + encodeURIComponent(uq));
export const tradingOrderCreate = (payload) => post('/api/trading/orders', payload);
export const tradingOrderCancel = (id, uq) => post('/api/trading/orders/' + id + '/cancel', { uq });
export const tradingOverview = (uq) => get('/api/trading/overview/' + encodeURIComponent(uq));
export const tradingContext = (uq) => get('/api/trading/context/' + encodeURIComponent(uq));

/* Vault Shamir 3/5 — la clé de récupération du coffre est découpée et
 * distribuée : GitHub + Firestore + base Render (3 parts cloud) et
 * 2 codes personnels. Aucun cloud seul ne peut reconstruire le secret. */
export const vaultStatus = (uq) => get('/api/vault/status?uq=' + encodeURIComponent(uq));
export const vaultSplit = (uq) => post('/api/vault/split', { uq_number: uq });
export const vaultCombine = (payload) => post('/api/vault/combine', payload);

/* Positions — la « mini ville » UQ : derniere position + file hors-ligne. */
export const positionsSync = (points) => post('/api/positions/sync', { points });
export const positionMe = () => get('/api/positions/ma-position');

/* Publications éphémères — /api/publications (annonces, conférences,
 * posts, statuts ; disparition au bout de 7 jours côté backend). */
export const publicationsList = () => get('/api/publications');
export const publicationCreate = (payload) => post('/api/publications', payload);
export const publicationLike = (id) => post('/api/publications/' + encodeURIComponent(id) + '/like', {});
export const publicationUnlike = (id) => del('/api/publications/' + encodeURIComponent(id) + '/like');
export const publicationView = (id) => post('/api/publications/' + encodeURIComponent(id) + '/view', {});

/* Earn — staking de récompenses /api/trading/earn/* */
export const earnContext = (uq) => get('/api/trading/earn/context/' + encodeURIComponent(uq));
export const earnRewards = (uq, periode) =>
  get('/api/trading/earn/rewards/' + encodeURIComponent(uq) + '?periode=' + encodeURIComponent(periode || '30j'));
export const earnSubscribe = (payload) => post('/api/trading/earn/subscribe', payload);
export const earnWithdraw = (payload) => post('/api/trading/earn/withdraw', payload);

/* Performance trading — /api/trading/performance/{uq}?periode= */
export const tradingPerformance = (uq, periode) =>
  get('/api/trading/performance/' + encodeURIComponent(uq) + '?periode=' + encodeURIComponent(periode || '30j'));
