import { zandoItems, zandoItemCreate, zandoItemPublish, me as apiMe, profileStats, reputationGet, followList, borbBalanceSeries, hasSession } from './api.js?v=9';
import { state, save, profileSave } from './store.js?v=2';

/* remote.js — items ZANDO réels depuis /api/zando/items.
 * Cache en mémoire + conversion vers le format « listing » du feed. */

let cache = [];
let loading = null;
let lastFetch = 0;

const GRADS = [
  ['#3b2a63', '#0b0a16'], ['#4a1d3a', '#0b0a16'], ['#4a2a14', '#0b0a16'],
  ['#1d3a4a', '#0b0a16'], ['#163a2c', '#0b0a16'], ['#3d2f63', '#0b0a16']
];

function parseMedia(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    if (!Array.isArray(arr) || !arr.length) return null;
    const entries = arr.map((e) => (typeof e === 'string'
      ? { url: e, type: '', poster: '', duration: 0 }
      : { url: e.url || e.src || '', type: e.type || '', poster: e.poster || '', duration: e.duration || 0 }
    )).filter((e) => e.url);
    if (!entries.length) return null;
    /* Entrée principale = le média ; le son ajouté est une entrée audio
     * à part, gardée pour être joué avec l'annonce. */
    const isAudio = (e) => e.type === 'audio' || /^data:audio\//i.test(e.url) || /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(e.url);
    const main = entries.find((e) => !isAudio(e)) || entries[0];
    const audio = entries.find((e) => isAudio(e) && e !== main);
    const isVideo = main.type === 'video' || /^data:video\//i.test(main.url) || /\.(mp4|webm|mov)(\?|$)/i.test(main.url);
    return {
      type: isVideo ? 'video' : 'image', src: main.url,
      poster: main.poster || '', duration: main.duration || 0,
      audio: audio ? audio.url : ''
    };
  } catch { return null; }
}

export function mapItem(it) {
  const media = parseMedia(it.media_urls);
  const cat = String(it.category || 'general');
  return {
    id: it.id,
    remote: true,
    kind: 'produit',
    emoji: '📦',
    title: it.title || 'Annonce UQ',
    price: Number(it.price_usd) || 0,
    price_borb: Number(it.price_borb) || 0,
    cat,
    sub: it.subtitle || '',
    seller: it.shop_id || 'membre',
    pseudo: it.seller_pseudo || '',
    photo: it.seller_photo || '',
    desc: it.description || it.subtitle || '',
    place: it.zone || 'UQ',
    distance: it.distance_km > 0 ? it.distance_km : 0,
    online: it.published === true || it.published === 1,
    sold: it.sold === true || it.sold === 1,
    rating: Number(it.rating) || 5,
    likes: 0,
    views: 0,
    mine: false,
    gradient: GRADS[(String(it.id || '').length + cat.length) % GRADS.length],
    media,
    created_at: it.created_at || ''
  };
}

export async function refresh(force = false) {
  const now = Date.now();
  if (!force && now - lastFetch < 30000 && cache.length) return cache;
  if (loading) return loading;
  loading = (async () => {
    try {
      // Position pour le tri par distance quand le navigateur la donne.
      let lat, lon;
      try {
        const pos = await new Promise((res) => {
          if (!navigator.geolocation) return res(null);
          navigator.geolocation.getCurrentPosition(
            (p) => res(p.coords),
            () => res(null),
            { timeout: 4000, maximumAge: 60000 }
          );
        });
        if (pos) { lat = pos.latitude; lon = pos.longitude; }
      } catch {}
      const data = await zandoItems(lat, lon);
      const items = Array.isArray(data) ? data : (data.items || data.data || []);
      cache = items
        .filter((it) => it && it.published !== false && !it.sold)
        .map(mapItem);
      /* Miroir local : le pseudo/photo du vendeur Zando rejoint
       * uq.profiles.v1 — le chat affiche la meme identite. */
      for (const it of items) {
        const sid = it && it.shop_id;
        if (!sid) continue;
        const pseudo = it.seller_pseudo || '';
        const photo = it.seller_photo || '';
        const fields = {};
        if (pseudo) fields.pseudo = pseudo;
        if (photo) fields.photo = photo;
        if (Object.keys(fields).length) {
          try { profileSave(sid, fields); } catch {}
        }
      }
      lastFetch = Date.now();
      return cache;
    } catch (e) {
      return cache; // garde le cache en cas de panne
    } finally {
      loading = null;
    }
  })();
  return loading;
}

export function remoteListings() {
  return cache;
}

/** Injecte les items distants dans state.listings pour les autres écrans. */
export function syncToStore() {
  state.remoteItems = cache;
}

/* ---------------- Profil réel (/api/me) ---------------- */

let meCache = null;
let meLoading = null;

export async function loadMe(force = false) {
  if (meCache && !force) return meCache;
  if (meLoading) return meLoading;
  meLoading = (async () => {
    try {
      const d = await apiMe();
      meCache = d && d.me ? d : null;
      return meCache;
    } catch {
      return meCache;
    } finally {
      meLoading = null;
    }
  })();
  return meLoading;
}

export function meData() {
  return meCache;
}

/** Recherche un item par id : local (state.listings/seed) puis distant. */
export function findListing(id) {
  const local = (state.listings || []).find((l) => l.id === id);
  if (local) return local;
  const remote = cache.find((l) => String(l.id) === String(id));
  if (remote) return remote;
  return null;
}

/* ---------------- Stats profil (/api/profile/stats/{uq}) ---------------- */

const statsCache = {};
const repCache = {};

export async function loadStats(uq, force = false) {
  if (!uq) return null;
  if (statsCache[uq] && !force) return statsCache[uq];
  try {
    const d = await profileStats(uq);
    statsCache[uq] = d || null;
    return statsCache[uq];
  } catch {
    return statsCache[uq] || null;
  }
}

export async function loadReputation(uq, force = false) {
  if (!uq) return null;
  if (repCache[uq] && !force) return repCache[uq];
  try {
    const d = await reputationGet(uq);
    repCache[uq] = d || null;
    return repCache[uq];
  } catch {
    return repCache[uq] || null;
  }
}

export function statsData(uq) { return statsCache[uq] || null; }
export function repData(uq) { return repCache[uq] || null; }

/* ---------------- Réseau (:handle) — abonnés / abonnements ---------------- */

const netCache = {};

export async function loadNetwork(uq, kind = 'followers', force = false) {
  if (!uq) return null;
  const key = uq + ':' + kind;
  if (netCache[key] && !force) return netCache[key];
  try {
    const d = await followList(uq, kind);
    netCache[key] = d || null;
    return netCache[key];
  } catch {
    return netCache[key] || null;
  }
}

export function networkData(uq, kind = 'followers') { return netCache[uq + ':' + kind] || null; }

/* ---------------- Série BORB (graphique profil) ----------------
 * GET /api/borb/balance/series/{uq}?periode=30j — mêmes points que
 * l'écran Analytics, affichés en courbe SVG dans le profil. */

const seriesCache = {};

export async function loadSeries(uq, periode = '30j', force = false) {
  const key = uq + ':' + periode;
  if (!uq || !hasSession()) return null;
  if (seriesCache[key] && !force) return seriesCache[key];
  try {
    seriesCache[key] = await borbBalanceSeries(uq, periode);
  } catch {
    seriesCache[key] = seriesCache[key] || null;
  }
  return seriesCache[key];
}

export function seriesData(uq, periode = '30j') { return seriesCache[uq + ':' + periode] || null; }

/* ---------------- File de publication hors-ligne ----------------
 * Le studio publie d'abord en local, puis empile la charge utile dans
 * state.outbox. flushOutbox() rejoue la file dès que le réseau revient :
 * l'utilisateur n'a jamais à s'en occuper.
 *
 * Câblage :
 *  - mutex anti-double-envoi (deux flush simultanés = doublons) ;
 *  - backoff par entrée (nextTry) : une annonce qui échoue attend de plus
 *    en plus longtemps avant d'être retentée ;
 *  - TTL 7 jours : passé ce délai l'entrée est purgée et l'annonce locale
 *    passe en sync='failed' (jamais perdue silencieusement) ;
 *  - startOutboxWorker() : flush toutes les 60 s + au retour réseau +
 *    quand l'app revient au premier plan. */

const OUTBOX_TTL = 7 * 24 * 3600 * 1000;   // 7 jours
const OUTBOX_BASE_DELAY = 30000;           // 30 s × tentatives, plafonné 5 min
const OUTBOX_MAX_DELAY = 5 * 60 * 1000;
let flushing = false;
let workerStarted = false;

function markLocal(localId, patch) {
  const local = (state.listings || []).find((l) => l.id === localId);
  if (local) Object.assign(local, patch);
}

/* Refus définitif du serveur (4xx) : inutile de réessayer.
 * 408 (délai) et 429 (trop de requêtes) restent temporaires. */
function refusDefinitif(e) {
  const s = e && e.status;
  return !!(s >= 400 && s < 500 && s !== 408 && s !== 429);
}
function messageRefus(e) {
  if (e && e.status === 413) return 'Vidéo ou son trop lourd pour le serveur';
  return (e && e.message) || 'refus du serveur';
}

export async function flushOutbox() {
  if (flushing || !hasSession()) return 0;
  flushing = true;
  try {
    const now = Date.now();
    const all = Array.isArray(state.outbox) ? state.outbox : [];

    /* Auto-purge : les entrées de plus de 7 jours sont abandonnées et
     * l'annonce locale est marquée 'failed' pour affichage honnête. */
    const fresh = [];
    let purged = 0;
    for (const p of all) {
      if (now - (p.ts || 0) > OUTBOX_TTL) {
        markLocal(p.localId, { sync: 'failed' });
        purged += 1;
      } else fresh.push(p);
    }
    if (purged) state.outbox = fresh;

    let sent = 0;
    let changed = !!purged;
    for (const p of fresh) {
      if (p.nextTry && p.nextTry > now) continue; // backoff pas encore échu
      try {
        let itemId = p.remoteId || null;
        if (!itemId) {
          const created = await zandoItemCreate(p.payload);
          itemId = (created && (created.item_id || created.id)) || null;
          if (itemId) {
            /* Mémorisé tout de suite : une reprise ne recrée pas l'annonce. */
            p.remoteId = itemId;
            save();
          }
        }
        if (!itemId) throw new Error('Réponse serveur sans identifiant');
        await zandoItemPublish(itemId);
        state.outbox = (state.outbox || []).filter((x) => x !== p);
        markLocal(p.localId, { remoteId: itemId, sync: 'done', online: true });
        sent += 1;
        changed = true;
      } catch (e) {
        if (refusDefinitif(e)) {
          /* Le serveur refuse : on abandonne, l'annonce locale passe en
           * 'failed' et l'utilisateur reçoit une notification claire. */
          state.outbox = (state.outbox || []).filter((x) => x !== p);
          markLocal(p.localId, { sync: 'failed', online: false });
          state.notifs = state.notifs || [];
          state.notifs.unshift({
            id: 'n' + Date.now(), kind: 'sys',
            title: 'Annonce non envoyée : ' + messageRefus(e),
            meta: 'Le serveur a refusé l’envoi · modifie l’annonce puis republie',
            when: 'à l’instant', unread: true, route: '/listing/' + p.localId
          });
          changed = true;
        } else {
          p.attempts = (p.attempts || 0) + 1;
          p.nextTry = now + Math.min(OUTBOX_MAX_DELAY, OUTBOX_BASE_DELAY * p.attempts);
        }
      }
    }
    if (sent || changed) {
      save();
      /* le cache distant doit refléter les annonces fraîchement publiées */
      lastFetch = 0;
    }
    return sent;
  } finally {
    flushing = false;
  }
}

/* Worker permanent : flush périodique + déclencheurs réseau/vue. */
export function startOutboxWorker() {
  if (workerStarted || typeof window === 'undefined') return;
  workerStarted = true;
  const kick = () => { flushOutbox().then((n) => { if (n) window.__uqRender?.(); }); };
  window.addEventListener('online', kick);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  setInterval(kick, 60000);
  kick();
}
