/* ==========================================================================
   uq-cache.js — cache média 90 éléments (vidéos → Flux → Reels)
   ==========================================================================

   Modèle TikTok appliqué au flux ZANDO :

   • 90 derniers éléments vus sont retenus (RAM + Cache Storage en APK).
   • En GLISSANT vers le haut (flux) : le plus ANCIEN vu est purgé.
   • En ALLANT À LA RECHERCHE d'un élément (recherche, re-visite, Reels) :
     il RESTE, et c'est le suivant (le plus ancien vu) qui est purgé.
     La règle est la même des deux côtés : on garde les 90 plus récents,
     la purge vise toujours l'élément le moins récemment vu — jamais celui
     qu'on vient délibérément de rechercher.
   • Mode Reels (plein écran) : les médias lourds (vidéo, son) sont aussi
     mis en cache disque → lecture instantanée sans réseau.

   Ordre LRU = état VU (add), et non l'ordre d'apparition dans le flux.
   ========================================================================== */

const MAX = 90;
const CACHE_NAME = 'uq-media-v1';
const LS_KEY = 'uq_cache_order_v1';

/* Ordre LRU (du plus ancien vu au plus récent). */
let ordre = chargerOrdre();
/* mediumId -> Element (mentionné par les cartes du flux). */
const parId = new Map();
/* url -> Promise<Blob>, pour ne pas relancer deux fois le téléchargement. */
const enCours = new Map();

/* ---------- persistance de l'ordre (survit à la fermeture de l'apk) ---------- */
function chargerOrdre() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
function sauverOrdre() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(ordre.slice(-MAX))); } catch {}
}

/* ---------- média principal d'un élément ---------- */
export function urlMedia(el) {
  if (!el) return '';
  const m = el.media;
  if (m && m.src) return m.src;
  return el.photo || '';
}
function urlsDe(el) {
  if (!el) return [];
  const m = el.media;
  const urls = [];
  if (m) {
    if (m.src) urls.push(m.src);
    if (m.poster) urls.push(m.poster);
    if (m.audio) urls.push(m.audio);
  } else if (el.photo) {
    urls.push(el.photo);
  }
  return urls.filter((u) => u && /^https?:/i.test(u));
}

/* ---------- accès au cache disque (APK / navigateur) ---------- */
function dispo() {
  try { return typeof caches !== 'undefined' && !!caches.open; }
  catch { return false; }
}

async function lireDisque(url) {
  if (!dispo()) return null;
  try {
    const c = await caches.open(CACHE_NAME);
    const r = await c.match(url);
    return r ? await r.blob() : null;
  } catch { return null; }
}

async function ecrireDisque(url, blob) {
  if (!dispo()) return;
  try {
    const c = await caches.open(CACHE_NAME);
    await c.put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream' } }));
  } catch {}
}

async function effacerDisque(url) {
  if (!dispo()) return;
  try {
    const c = await caches.open(CACHE_NAME);
    await c.delete(url);
  } catch {}
}

/* ---------- téléchargement d'un média (mémoire → disque → réseau) ---------- */
export async function blobMedia(url) {
  if (!url) return null;
  if (enCours.has(url)) return enCours.get(url);
  const job = (async () => {
    const local = await lireDisque(url);
    if (local) return local;
    try {
      const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!r.ok) return null;
      const blob = await r.blob();
      await ecrireDisque(url, blob);
      return blob;
    } catch { return null; }
  })();
  enCours.set(url, job);
  try { return await job; } finally { enCours.delete(url); }
}

/* ---------- enregistrement d'une carte de flux ---------- */
export function enregistrer(el, opts) {
  if (!el || !el.id) return;
  const flux = opts && opts.flux;
  const reels = !!(opts && opts.reels);
  parId.set(el.id, el);
  /* Une carte de flux n'est jamais « active » : seule la purge forcée
   * (recherche) peut la retirer. */
  if (flux) el._actif = false;
  /* Nouvel élément (pas encore dans l'ordre) → entre en tête de purge.
   * Enregistrer ne compte PAS comme une vue : seul `vu()` (IntersectionObserver
   * du flux) ou une recherche depuis le reels fait avancer l'ordre. */
  if (flux && ordre.indexOf(el.id) < 0) {
    ordre.push(el.id);
    purger(false);
  }
  /* Média PRÉCHARGÉ (reels, plein écran) : mis en cache disque pour une
   * lecture instantanée. En flux, on ne télécharge pas les 90 médias d'un
   * coup (données mobiles) : le média se met en cache quand on le regarde. */
  if (reels) urlsDe(el).forEach((u) => { void blobMedia(u); });
  return reels;
}

/* ---------- « vu » : l'élément devient le plus récent ---------- */
export function vu(id) {
  if (!id) return;
  const i = ordre.indexOf(id);
  if (i >= 0) ordre.splice(i, 1);
  ordre.push(id);
  sauverOrdre();
}

/* ---------- « recherché » : gardé de force, purge du suivant ---------- */
export function recherche(id) {
  if (!id) return;
  vu(id);
  purger(true);
}

/* ---------- purge : retire le plus ancien vu (jamais celui en cours) ---------- */
export function purger(force) {
  while (ordre.length > MAX) {
    const plus_ancien = ordre.shift();
    if (!plus_ancien) break;
    const el = parId.get(plus_ancien);
    if (!force && el && el._actif) { ordre.push(plus_ancien); break; }
    urlsDe(el).forEach((u) => { void effacerDisque(u); });
    if (el) el._cached = false;
  }
  sauverOrdre();
}

/* ---------- lecture d'un élément du cache (offline) ---------- */
export function enCache(id) {
  return ordre.indexOf(id) >= 0 ? parId.get(id) || null : null;
}
export function ordreCache() {
  return ordre.slice();
}
export function tailleCache() {
  return ordre.length;
}
