import { state, save, profileSave, profileGet } from '../core/store.js?v=2';
import {
  chatV2Contacts, chatV2Directory, chatV2Send, chatV2SendPart, chatV2Thread, chatV2SetKey,
  chatV2Read, chatV2Categorie, chatV2Relation, chatV2Invite, chatV2Ack,
  chatV2InviteRespond, chatV2Notifs, chatV2Known, chatV2Discover, chatV2Action,
  chatV2RestoreAsk, chatV2RestoreAsks, chatV2RestorePush, chatV2RestorePull, chatV2RestoreDone,
  pinVerify, webauthnLoginBegin, webauthnLoginComplete, setToken,
  followAdd, networkList, networkAccept, networkReject, networkRequest,
  chatReportReponse,
} from '../core/api.js?v=12';
import { icon, filled, esc, on, qs, qsa } from '../core/dom.js?v=5';
import { go, back } from '../core/router.js';
import { toast, pinShake, askPin, confirmDialog } from '../ui/kit.js';

/* ==================== CHAT V2 — écran neuf ====================
 * Sources : /api/chat/v2/* (contacts, annuaire, thread, send, lire,
 * categorie). Textes, photos et messages vocaux passent par le backend.
 * Vue courante : 'cats' | id categorie | 'contacts'. */

const CATEGORIES = [
  { id: 'tous',       label: 'Tous',        icon: 'chat' },
  { id: 'prive',      label: 'Privés',      icon: 'lock' },
  { id: 'famille',    label: 'Famille',     icon: 'family' },
  { id: 'eglise',     label: 'Église',      icon: 'church' },
  { id: 'amis',       label: 'Amis',        icon: 'smile' },
  { id: 'clients',    label: 'Clients',     icon: 'cart' },
  { id: 'collegues',  label: 'Collègues',   icon: 'briefcase' },
  { id: 'business',   label: 'Business',    icon: 'building' },
  { id: 'ecole',      label: 'École',       icon: 'gradcap' },
  { id: 'association',label: 'Association', icon: 'handshake' },
  { id: 'voisinage',  label: 'Voisinage',   icon: 'home' },
  { id: 'inconnue',   label: 'Inconnue',    icon: 'user' },
  { id: 'autre',      label: 'Autre',       icon: 'grid' },
];

let currentView = 'tous'; // 'tous' | id categorie | 'contacts' | 'notifs'

/* Verrou par conversation : seules les discussions de la categorie
 * « prive » sont masquees et verrouillees. Une recherche par nom les
 * fait apparaitre ; l'ouverture demande biometrie ou code PIN.
 * sessionStorage garde les conversations deja debloquees. */
const PEERS_KEY = 'uq.chat.peers.v1';
const unlockedPeers = new Set();
try {
  (JSON.parse(sessionStorage.getItem(PEERS_KEY) || '[]') || []).forEach((p) => unlockedPeers.add(p));
} catch {}
function unlockPeer(peer) {
  unlockedPeers.add(peer);
  try { sessionStorage.setItem(PEERS_KEY, JSON.stringify([...unlockedPeers])); } catch {}
}
const peerPrivate = (t) => !!t && (t.categorie || 'prive') === 'prive';
/* PIN du chat prive : DESACTIVE par defaut. Les nouvelles conversations
 * de la categorie « prive » s'ouvrent sans code. Activation manuelle
 * plus tard dans les parametres du profil (cle locale par compte) :
 * seul ce drapeau leve met le verrou PIN sur la categorie privee. */
function chatPinPriveeOn() {
  try { return localStorage.getItem('uq.chatpinprive.' + myUq()) === '1'; } catch { return false; }
}
const peerLocked = (t) => peerPrivate(t) && chatPinPriveeOn();
let chatQuery = '';

/* base64url <-> ArrayBuffer pour WebAuthn. */
function b64urlToBuf(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(b64 + pad);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr.buffer;
}
function bufToB64url(buf) {
  const arr = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/* Masquage local : ids de messages masques pour cette conversation,
 * sur cet appareil seulement (jamais envoyes au serveur). */
const hiddenByPeer = {}; // peer -> Set d'ids (ou de cles ts|me|txt quand pas d'id)
function hiddenKey(peer) { return 'hidden:' + peer; }
async function loadHidden(peer) {
  if (hiddenByPeer[peer]) return hiddenByPeer[peer];
  let arr = [];
  try { arr = (await idbGet(hiddenKey(peer))) || []; } catch {}
  if (!Array.isArray(arr)) arr = [];
  hiddenByPeer[peer] = new Set(arr);
  return hiddenByPeer[peer];
}
async function saveHidden(peer) {
  try { await idbPut(hiddenKey(peer), [...(hiddenByPeer[peer] || [])]); } catch {}
}
function msgStableKey(m) {
  const tsec = Math.floor(Number(m.ts) || 0);
  const aud = m.audio ? 'a' + m.audio.length + ':' + m.audio.slice(-96) : '';
  const img = m.image ? 'i' + m.image.length + ':' + m.image.slice(-96) : '';
  return m.id ? 'id:' + m.id : 'k:' + tsec + '|' + (m.me ? 1 : 0) + '|' + (m.txt || '') + '|' + aud + '|' + img;
}
function isHiddenMsg(peer, m) {
  const set = hiddenByPeer[peer];
  return !!(set && set.has(msgStableKey(m)));
}

let contactsCache = [];
let contactsLoading = null;
let notifsCache = null;
const threadMsgs = {};
const relState = {}; // peer -> {can_chat, relation}

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

function timeAgo(ts) {
  const d = typeof ts === 'number' ? ts : Date.parse(ts || '');
  if (!d) return '';
  const diff = Date.now() - d;
  if (diff < 60000) return "à l'instant";
  if (diff < 3600000) return Math.floor(diff / 60000) + ' min';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' h';
  return Math.floor(diff / 86400000) + ' j';
}

function fmtTime(ts) {
  const d = typeof ts === 'number' ? new Date(ts * 1000) : new Date(ts || '');
  if (isNaN(d)) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function catLabel(id) {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? c.label : 'Chat';
}

function catIcon(id, cls) {
  const c = CATEGORIES.find((x) => x.id === id);
  return icon(c ? c.icon : 'grid', cls || 'ic16');
}

/* Petit menu des categories du chat, TOUT EN HAUT (dans la barre fixe).
 * Ferme par defaut. Au clic, il ouvre une petite liste DANS le flux :
 * elle pousse les conversations vers le bas, elle ne recouvre rien.
 * Les categories sont triees par nombre de conversations decroissant
 * (les vides en dernier), pour rester propre meme avec beaucoup de
 * conversations. Un appui sur une categorie change la vue et referme. */
let chatCatOpen = false;
function chatCatCounts() {
  const counts = {};
  contactsCache.forEach((c) => {
    const k = c.categorie || 'prive';
    counts[k] = (counts[k] || 0) + 1;
  });
  return counts;
}

function chatCatSorted() {
  const counts = chatCatCounts();
  const base = CATEGORIES.filter((c) => c.id !== 'tous');
  base.sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0) ||
    CATEGORIES.indexOf(a) - CATEGORIES.indexOf(b));
  return [{ id: 'tous', label: 'Tous', icon: 'chat', n: contactsCache.length }]
    .concat(base.map((c) => ({ id: c.id, label: c.label, icon: c.icon, n: counts[c.id] || 0 })));
}

function chatCatMenu() {
  const cur = CATEGORIES.find((c) => c.id === currentView) || CATEGORIES[0];
  return '<div class="chatcatwrap"><button type="button" class="chatcatbtn" data-chatcatbtn ' +
    'aria-expanded="' + (chatCatOpen ? 'true' : 'false') + '" aria-label="Catégories">' +
    catIcon(cur.id) + '<span>' + esc(cur.label) + '</span>' +
    '<span class="chatcatchev">' + icon('chev', 'ic14') + '</span></button>' +
    (chatCatOpen
      ? '<div class="chatcatlist" role="menu">' + chatCatSorted().map((c) => {
          return '<button type="button" class="chatcatitem' + (currentView === c.id ? ' on' : '') +
            '" data-chatchip="' + c.id + '" role="menuitem" aria-label="' + esc(c.label) + '">' +
            catIcon(c.id) + '<span class="chatcatlbl">' + esc(c.label) + '</span>' +
            '<span class="c">' + c.n + '</span></button>';
        }).join('') + '</div>'
      : '') +
    '</div>';
}

/* ---------- stockage local : contacts + messages ----------
 * Local-first : les conversations et messages vivent sur l'appareil
 * (IndexedDB pour les fils, localStorage pour les contacts). Le
 * serveur n'est qu'un relais — il livre puis oublie. */

function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('uqchat2', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) {
  try {
    const db = await idbOpen();
    return await new Promise((res, rej) => {
      const t = db.transaction('kv').objectStore('kv').get(k);
      t.onsuccess = () => res(t.result);
      t.onerror = () => rej(t.error);
    });
  } catch { return null; }
}
async function idbPut(k, v) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => {
      const t = db.transaction('kv', 'readwrite').objectStore('kv').put(v, k);
      t.onsuccess = () => res();
      t.onerror = () => rej(t.error);
    });
  } catch {}
}
const MSG_KEY = (p) => 'm:' + p;
const CT_KEY = (uq) => 'uq.chat2.contacts.' + uq;

/* ---------- chiffrement de bout en bout ----------
 * Chaque appareil genere une paire ECDH P-256 (WebCrypto). La cle
 * publique est publiee sur le serveur (endpoint /key) ; la privee
 * reste dans IndexedDB, jamais transmise. La cle de conversation =
 * ECDH(moi, pair) → AES-256-GCM. Le serveur ne voit que du
 * ciphertext « UQENC1.… » — il relaie sans jamais lire. */

const ENC_PREFIX = 'UQENC1.';
const convKeys = new Map();   // peer -> promesse CryptoKey AES-GCM

function b64ToBuf(b64) {
  const bin = atob(String(b64).replace(/-/g, '+').replace(/_/g, '/'));
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr.buffer;
}
function bufToB64(buf) {
  const arr = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* Paire ECDH de cet appareil : privee en IndexedDB (JWK), publique
 * diffusee au serveur. Le JWK contient x/y (publique) + d (privee). */
async function e2ePair() {
  const me = myUq();
  if (!me || !window.crypto || !crypto.subtle) return null;
  const cacheKey = 'e2e:pair:' + me;
  try {
    let jwk = await idbGet(cacheKey);
    if (!jwk) {
      const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
      await idbPut(cacheKey, jwk);
    }
    const priv = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    // Point non compresse P-256 : 0x04 || X || Y depuis le JWK.
    const raw = new Uint8Array(65);
    raw[0] = 4;
    b64urlInto(jwk.x, raw, 1);
    b64urlInto(jwk.y, raw, 33);
    return { priv, pubB64: bufToB64(raw.buffer) };
  } catch { return null; }
}
function base64urlToBytes(s) {
  const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
function b64urlInto(s, out, off) {
  const a = base64urlToBytes(s);
  out.set(a, off);
}

/* Cle AES-GAC partagee pour une conversation (mise en cache). */
async function convKey(peer, peerPubB64) {
  const cacheKey = peer + '|' + (peerPubB64 || '');
  const k = convKeys.get(cacheKey);
  if (k) return k;
  const p = (async () => {
    const me = await e2ePair();
    if (!me || !peerPubB64) return null;
    try {
      const theirPub = await crypto.subtle.importKey('raw', b64ToBuf(peerPubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirPub }, me.priv, 256);
      // Domain separation : la cle depend du couple de correspondants.
      const ctx = new TextEncoder().encode('UQ_CHAT_V1|' + [myUq(), peer].sort().join('|'));
      const ikm = await crypto.subtle.digest('SHA-256', new Uint8Array([...new Uint8Array(bits), ...ctx]));
      return crypto.subtle.importKey('raw', ikm, 'AES-GCM', false, ['encrypt', 'decrypt']);
    } catch { return null; }
  })();
  convKeys.set(cacheKey, p);
  const key = await p;
  /* Pas de cle au premier essai ? On ne cache pas l'echec — la pubkey
   * du pair peut arriver plus tard via contacts/annuaire. */
  if (!key) convKeys.delete(cacheKey);
  return key;
}

async function encPayload(peer, obj) {
  let t = contactsCache.find((c) => c.peer === peer) || {};
  let key = await convKey(peer, t.chatKey || peerKeys.get(peer));
  if (!key) {
    try { await loadContacts(true); } catch {}
    t = contactsCache.find((c) => c.peer === peer) || {};
    key = await convKey(peer, t.chatKey || peerKeys.get(peer));
  }
  if (!key) return null;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
    const out = new Uint8Array(iv.length + ct.byteLength);
    out.set(iv, 0); out.set(new Uint8Array(ct), iv.length);
    return ENC_PREFIX + bufToB64(out.buffer);
  } catch { return null; }
}

/* Lecture et enregistrement ne vivent jamais ensemble : une seule
 * lecture a la fois dans le fil, et l'enregistrement coupe toute
 * lecture. Inversement, lancer une lecture pendant l'enregistrement
 * met celui-ci en pause. `pauseAllVocal` est pose par mount() : le
 * bouton micro du composer et le bouton lecture des bulles se
 * parlent par ce pont. */
let pauseAllVocal = () => {};
let resumeVocalBridge = null;
let vocalOnlinePose = false;
function poserResumeVocalBridge(fn) {
  resumeVocalBridge = fn;
  if (!vocalOnlinePose && typeof window !== 'undefined' && window.addEventListener) {
    vocalOnlinePose = true;
    window.addEventListener('online', () => { if (resumeVocalBridge) resumeVocalBridge(); });
  }
}
const recordingNow = () => !!document.querySelector('.composer.recording:not(.paused)');
/* Le pont lecture <-> enregistrement est pose par mount() : il doit
 * toujours recevoir le lecteur qui vient de demarrer, jamais tous les
 * lecteurs. Sans ce destinataire, le premier play pendant un
 * enregistrement deja en pause s'arretait immediatement lui-meme :
 * la 1re ecoute ne partait pas, la 2e marchait. */
let pauseAllVocalSauf = null;
const arreterLectures = (sauf) => {
  document.querySelectorAll('audio.msgaudio-h').forEach((o) => { if (o !== sauf && !o.paused) o.pause(); });
};

/* Message entrant chiffre : on ne retourne JAMAIS le texte chiffre
 * ni la cle. Si la cle du contact manque, on recharge les contacts :
 * l'appel suivant aura alors la cle. Si le dechiffrement echoue,
 * on signale locked et l'appelant ne garde pas le message chiffre. */
async function decPayload(peer, content) {
  if (typeof content !== 'string' || !content.startsWith(ENC_PREFIX)) return null;
  let t = contactsCache.find((c) => c.peer === peer) || {};
  let key = await convKey(peer, t.chatKey || peerKeys.get(peer));
  if (!key) {
    try { await loadContacts(true); } catch {}
    t = contactsCache.find((c) => c.peer === peer) || {};
    key = await convKey(peer, t.chatKey || peerKeys.get(peer));
  }
  if (!key) return { locked: true, reason: 'no_key' };
  try {
    const bytes = base64urlToBytes(content.slice(ENC_PREFIX.length));
    if (!bytes || bytes.length <= 12) return { locked: true, reason: 'bad_cipher' };
    const iv = bytes.slice(0, 12);
    const ct = bytes.slice(12);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    const obj = JSON.parse(new TextDecoder().decode(pt));
    return { t: obj && obj.t != null ? String(obj.t) : '', i: (obj && obj.i) || null, a: (obj && obj.a) || null, v: (obj && obj.v) || null, s: !!(obj && obj.s), e: !!(obj && obj.e), del: !!(obj && obj.del) };
  } catch { return { locked: true, reason: 'decrypt_failed' }; }
}

/* Pubkeys ECDH des pairs, apprises via contacts/annuaire/connaissances. */
const peerKeys = new Map();

/* Abonnes = membres du reseau (followers). friendSet = uq des contacts
 * confirmes ; extraFriends = ajouts faits dans cette session.
 * ATTENTION : c'est un ABONNEMENT (visible sur le profil public),
 * pas une AMITIE — l'amitee reste privee et n'apparait nulle part
 * sur le profil public. */
const friendSet = new Set();
const extraFriends = new Set();
function isFriend(peer) {
  return friendSet.has(peer) || extraFriends.has(peer);
}
/* Badge « reseau » ou bouton « + reseau » place a la fin du nom. */
function friendTag(peer, cls) {
  if (isFriend(peer)) {
    return '<span class="' + (cls || 'icem') + '" title="Dans votre réseau" ' +
      'style="display:inline-flex;color:#4ade80;flex:0 0 auto">' + icon('users', 'icem') + '</span>';
  }
  return '<span data-addnet="' + esc(peer) + '" role="button" title="Ajouter au réseau" ' +
    'aria-label="Ajouter au réseau" style="display:inline-flex;align-items:center;justify-content:center;' +
    'width:20px;height:20px;border-radius:50%;background:rgba(74,222,128,.14);' +
    'border:1px solid rgba(74,222,128,.4);color:#4ade80;cursor:pointer;flex:0 0 auto">' +
    icon('plus', 'ic14') + '</span>';
}

/* ---------- contacts / conversations ---------- */

function contactsLocal(uq) {
  try { return JSON.parse(localStorage.getItem(CT_KEY(uq)) || '[]') || []; }
  catch { return []; }
}
function contactsSave(uq) {
  try { localStorage.setItem(CT_KEY(uq), JSON.stringify(contactsCache.slice(0, 300))); } catch {}
}

let contactsFetchedAt = 0;
const CONTACTS_TTL = 20000; // 20 s : le serveur fait foi, le local est la peinture instantanee

async function loadContacts(force) {
  const uq = myUq();
  if (!uq) return contactsCache;
  /* Graine locale : la liste s'affiche instantanement, meme hors
   * ligne ou si le serveur a deja purge les fils livres. */
  if (!contactsCache.length) contactsCache = contactsLocal(uq);
  /* Sans force, on re-fetch des que le cache a plus de 20 s : un
   * pseudo/photo mis a jour cote serveur doit apparaitre — le local
   * n'est qu'un affichage provisoire, jamais la verite. */
  if (contactsCache.length && !force && Date.now() - contactsFetchedAt < CONTACTS_TTL) {
    return contactsCache;
  }
  if (contactsLoading) return contactsLoading;
  contactsLoading = (async () => {
    try {
      const d = await chatV2Contacts(uq);
      const server = ((d && d.contacts) || []).map((c) => {
        const peer = c.peer_id || '';
        /* Le pseudo affiche ne doit JAMAIS etre le numero UQ brut :
         * on pioche dans le miroir local avant de retomber dessus. */
        const cached = profileGet(peer) || {};
        return {
        peer,
        pseudo: c.peer_pseudo || cached.pseudo || cached.name || 'membre',
        name: c.peer_name || cached.name || '',
        photo: c.photo || cached.photo || '',
        chatKey: c.chat_key || '',
        categorie: c.categorie || 'prive',
        unread: c.non_lus || 0,
        online: !!c.en_ligne,
        last: c.last_message || '',
        ts: Number(c.timestamp) || 0,
        blocked: !!c.blocked,
        muted: !!c.muted,
        };
      }).filter((c) => c.peer);
      /* Fusion : le serveur fait foi pour ses contacts ; les pairs
       * absents (fils purges ou anciens) restent via le local. */
      const map = new Map(contactsCache.map((c) => [c.peer, c]));
      for (const s of server) {
        if (s.chatKey) peerKeys.set(s.peer, s.chatKey);
        /* Miroir local du profil contact : pseudo/photo/categorie —
         * le serveur reste la source, l'appareil garde une copie. */
        profileSave(s.peer, {
          pseudo: s.pseudo, name: s.name, photo: s.photo,
          chat_key: s.chatKey, categorie: s.categorie,
        });
        map.set(s.peer, { ...(map.get(s.peer) || {}), ...s });
      }
      contactsCache = [...map.values()];
      contactsFetchedAt = Date.now();
      contactsSave(uq);
      return contactsCache;
    } catch {
      return contactsCache;
    } finally {
      contactsLoading = null;
    }
  })();
  return contactsLoading;
}

/* Contacts reels (amis/abonnes via followers) — pour la popup + et
 * la section « connaissances » de l'ecran Contacts. */
let knownCache = [];
let knownLoading = null;
let discoverCache = [];
let discoverLoading = null;
async function loadDiscover(force) {
  const uq = myUq();
  if (!uq) return discoverCache;
  if (discoverCache.length && !force) return discoverCache;
  if (discoverLoading) return discoverLoading;
  discoverLoading = (async () => {
    try {
      const d = await chatV2Discover(uq);
      discoverCache = ((d && d.membres) || []).map((m) => {
        if (m.chat_key && m.uq) peerKeys.set(m.uq, m.chat_key);
        if (m.uq) profileSave(m.uq, { pseudo: m.display || m.pseudo, photo: m.photo, chat_key: m.chat_key });
        return {
          uq: m.uq || '',
          pseudo: m.display || m.pseudo || 'membre',
          photo: m.photo || '',
          ville: m.ville || '',
          emploi: m.emploi || '',
          kyc: !!m.kyc,
          en_ligne: !!m.en_ligne,
          raison: m.raison || '',
          amis_communs: Number(m.amis_communs || 0),
          meme_ville: !!m.meme_ville,
          meme_zone: !!m.meme_zone,
        };
      }).filter((m) => m.uq);
    } catch { /* silencieux : la section reste utilisable via la recherche */ }
    discoverLoading = null;
    return discoverCache;
  })();
  return discoverLoading;
}
async function loadKnown(force) {
  const uq = myUq();
  if (!uq) return knownCache;
  if (knownCache.length && !force) return knownCache;
  if (knownLoading) return knownLoading;
  knownLoading = (async () => {
    try {
      const d = await chatV2Known(uq);
      knownCache = ((d && d.membres) || []).map((m) => {
        if (m.chat_key) peerKeys.set(m.uq, m.chat_key);
        profileSave(m.uq, { pseudo: m.pseudo, photo: m.photo, chat_key: m.chat_key });
        if (m.uq) friendSet.add(m.uq);
        /* Pseudo/photo : miroir local en secours — jamais le UQ brut. */
        const cached = profileGet(m.uq) || {};
        return {
        peer: m.uq || '',
        pseudo: m.display || m.pseudo || cached.pseudo || cached.name || 'membre',
        photo: m.photo || cached.photo || '',
        chatKey: m.chat_key || '',
        en_ligne: !!m.en_ligne,
        can_chat: !!m.can_chat,
        relation: m.relation || 'aucun_lien',
      };}).filter((m) => m.peer);
    } catch { /* silencieux : la popup reste utilisable via la recherche */ }
    knownLoading = null;
    return knownCache;
  })();
  return knownLoading;
}

function sortContacts(list) {
  return list.slice().sort((a, b) =>
    (b.unread > 0) - (a.unread > 0) || (b.ts || 0) - (a.ts || 0));
}

/* ---------- rendu liste ---------- */

let lastChatRaw = '';
export function render(ctx) {
  /* Retour au chat depuis un autre ecran (onglet, fiche…) : on revient
   * sur « Tous » plutot que de restaurer contacts/notifs d'avant. */
  const fromOutside = !lastChatRaw.startsWith('/chat');
  lastChatRaw = ctx.raw;
  if (ctx.path === '/chat' && !ctx.params.get('id') && fromOutside) currentView = 'tous';
  const id = ctx.params.get('id');
  if (id === 'new') return newContactScreen();
  return id ? conversation(decodeURIComponent(id)) : list();
}

/* ---------- verrou d'une conversation « prive » ----------
 * Overlay par-dessus l'ecran : avatar + pseudo + pavé PIN, ou
 * biometrie WebAuthn si l'appareil en a une. */

function peerLockHtml(peer) {
  const t = contactsCache.find((x) => x.peer === peer) || {};
  const bio = !!(window.PublicKeyCredential &&
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function');
  return '<div id="peerlock" style="position:fixed;inset:0;z-index:800;background:rgba(8,8,14,.92);' +
    'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px">' +
    '<span style="position:relative;display:inline-block">' +
      '<span style="display:block;border-radius:50%;padding:3px;background:linear-gradient(135deg,#7c3aed,#0ea5e9)">' +
        avatarOf({ peer, pseudo: t.pseudo || peer, photo: t.photo }, 72) + '</span>' +
      '<i style="position:absolute;right:2px;bottom:2px;width:16px;height:16px;border-radius:50%;background:#f59e0b;display:grid;place-items:center;color:#000;font-size:10px;font-style:normal">' + icon('lock', '') + '</i>' +
    '</span>' +
    '<div style="text-align:center"><b style="font-size:17px;color:#fff;display:block">' + esc(dispPseudo(peer, t.pseudo || peer)) + '</b>' +
    '<span class="tiny">Conversation privée — déverrouillez pour lire</span></div>' +
    (bio ? '<button class="tg-fab" id="lockbio" aria-label="Déverrouiller par biométrie" style="position:static;width:60px;height:60px" title="Biométrie">' + icon('shield') + '</button>' : '') +
    '<div id="lockerr" class="tiny" style="color:#f87171;min-height:16px"></div>' +
    '<div id="lockdots" class="pindots" style="margin:0" aria-live="polite"></div>' +
    '<div style="display:grid;grid-template-columns:repeat(3,60px);gap:12px;justify-content:center">' +
      ['1','2','3','4','5','6','7','8','9','','0','⌫'].map((k) =>
        k === '' ? '<span></span>'
        : '<button class="lockkey" data-key="' + k + '" style="' +
          'width:60px;height:60px;border-radius:50%;border:1px solid rgba(255,255,255,.14);' +
          'background:rgba(255,255,255,.06);color:#fff;font-size:19px;cursor:pointer">' + k + '</button>').join('') +
    '</div>' +
    '<button class="btn ghost" id="lockcancel" style="font-size:12px">Retour</button>' +
  '</div>';
}

function showPeerLock(root, peer, onCancel) {
  const old = qs('#peerlock', root) || document.getElementById('peerlock');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.innerHTML = peerLockHtml(peer);
  const ov = wrap.firstElementChild;
  document.body.appendChild(ov);
  bindPeerLock(ov, peer, () => {
    ov.remove();
    unlockPeer(peer);
    window.__uqRender?.();
  }, () => {
    ov.remove();
    if (onCancel) onCancel(); else back();
  });
}

/* Rien au départ ; une bulle par chiffre tapé, centrées. */
function paintDots(root, n) {
  const box = qs('#lockdots', root);
  if (box) box.innerHTML = n > 0
    ? Array.from({ length: n }, () => '<span class="pindot on"></span>').join('')
    : '';
}

async function tryUnlockBio(root, onOk) {
  const uq = myUq();
  const err = qs('#lockerr', root);
  if (!uq) return;
  try {
    const b = await webauthnLoginBegin(uq);
    if (!b || !b.challenge) { if (err) err.textContent = 'Biométrie indisponible'; return; }
    const cred = await navigator.credentials.get({
      publicKey: {
        challenge: b64urlToBuf(b.challenge),
        rpId: b.rpId,
        allowCredentials: (b.allowCredentials || []).map((c) => ({
          type: 'public-key', id: b64urlToBuf(c.id),
        })),
        userVerification: 'required',
        timeout: b.timeout || 60000,
      },
    });
    if (!cred) return;
    const r = cred.response;
    const rawId = bufToB64url(cred.rawId);
    const d = await webauthnLoginComplete({
      uq_number: uq,
      challenge: b.challenge,
      credential_id: rawId,
      signature: bufToB64url(r.signature),
      authenticator_data: bufToB64url(r.authenticatorData),
      client_data_json: bufToB64url(r.clientDataJSON),
    });
    if (d && (d.status === 'success' || d.valide || d.ok)) {
      if (d.token) setToken(d.token);
      onOk();
    } else if (err) {
      err.textContent = (d && d.message) || 'Déverrouillage refusé';
    }
  } catch (e) {
    if (err && e && e.name !== 'NotAllowedError') {
      const d = e && e.data;
      err.textContent = (d && d.palier === 'aucun_appareil')
        ? 'Aucune biométrie enregistrée — utilisez le code'
        : 'Biométrie indisponible — utilisez le code';
    }
  }
}

function bindPeerLock(root, peer, onOk, onCancel) {
  let pin = '';
  let lockTimer = null;
  let lockBusy = false;
  let lockDone = false;
  const attemptPin = async () => {
    lockTimer = null;
    if (lockBusy || lockDone || pin.length < 4) return;
    lockBusy = true;
    const err = qs('#lockerr', root);
    const tried = pin;
    let ok = false;
    try {
      const d = await pinVerify(myUq(), tried);
      ok = !!(d && d.valid === true); /* un seul PIN : celui du coffre, jamais de repli */
    } catch { ok = false; }
    lockBusy = false;
    if (lockDone) return;
    if (ok) { lockDone = true; onOk(); return; }
    if (pin !== tried) return; /* l'utilisateur a continué à taper (code à 6) */
    if (err) err.textContent = 'Code incorrect';
    pin = ''; paintDots(root, 0);
    pinShake(root);
  };
  paintDots(root, 0);
  qs('#lockbio', root)?.addEventListener('click', () => tryUnlockBio(root, onOk));
  qs('#lockcancel', root)?.addEventListener('click', () => { clearTimeout(lockTimer); lockDone = true; onCancel(); });
  on(root, '[data-key]', 'click', (el) => {
    if (lockBusy || lockDone) return;
    const k = el.dataset.key;
    if (k === '⌫') { clearTimeout(lockTimer); lockTimer = null; pin = pin.slice(0, -1); paintDots(root, pin.length); return; }
    if (pin.length >= 6) return;
    pin += k;
    paintDots(root, pin.length);
    clearTimeout(lockTimer);
    if (pin.length >= 4) lockTimer = setTimeout(() => { void attemptPin(); }, 900);
    else lockTimer = null;
  });
}

/* Menu horizontal fixe de l'ecran Contacts : un onglet par section
 * Facebook, aligne, toujours visible en haut pendant le defilement.
 * Les sections sans personne sont grisees et ne menent nulle part. */
let ctNavActive = 'amis';
function contactsNavHtml() {
  const notifsC = notifsCache || {};
  const spamN = (notifsC.mes_signalements || []).length +
    contactsCache.filter((c) => c.blocked).length;
  const defs = [
    ['decouvrir', 'Découvrir', 'search', 0, 'ct-decouvrir'],
    ['recues', 'Demandes', 'mail', (notifsC.invitations || []).length, 'ct-recues'],
    ['envoyees', 'Envoyées', 'clock', (notifsC.invitations_envoyees || []).length, 'ct-envoyees'],
    ['amis', 'Mes amis', 'users', contactsCache.filter((c) => !c.blocked).length, 'ct-amis'],
    ['connaissances', 'Connaissances', 'contact', 0, 'ct-connaissances'],
    ['spam', 'Spam', 'shield', spamN, 'ct-spam'],
  ];
  const tabs = defs.map(([key, label, icone, n, ancre]) => {
    const on = ctNavActive === key;
    return '<button type="button" data-ctnav="' + key + '" data-ctanchor="' + ancre +
      '" class="cttab' + (on ? ' on' : '') + '" aria-current="' + (on ? 'true' : 'false') +
      '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
      '<span class="cttab-ic">' + icon(icone, 'ic18') + '</span>' +
      (n ? '<span class="cttab-n">' + n + '</span>' : '') + '</button>';
  }).join('');
  return '<nav class="ctnav" aria-label="Sections des contacts">' + tabs + '</nav>';
}

function list() {
  void loadContacts();
  const isChatView = currentView !== 'contacts' && currentView !== 'notifs';
  const body = currentView === 'contacts' ? contactsHtml()
    : currentView === 'notifs' ? notifsHtml()
    : threadsHtml(currentView);
  const head = isChatView
    ? chatCatMenu() +
      '<span style="flex:1"></span>' +
      '<button class="iconbtn" style="align-self:flex-start" data-notifs aria-label="Notifications" title="Notifications">' + icon('bell') + '</button>' +
      '<button class="iconbtn" style="align-self:flex-start" data-contacts aria-label="Contacts et annuaire" title="Contacts">' + icon('contact') + '</button>'
    : currentView === 'contacts'
      ? '<div class="ct-inner">' +
        '<div style="display:flex;align-items:center;gap:9px">' +
        '<button class="iconbtn" data-chatview aria-label="Chats">' + icon('back') + '</button>' +
        '<div style="flex:1;min-width:0;display:flex;align-items:center;gap:9px"><h1 style="margin:0;display:flex;align-items:center;gap:8px">' +
        '<span style="width:30px;height:30px;border-radius:50%;background:rgba(0,122,255,.18);display:inline-flex;align-items:center;justify-content:center;color:#0a84ff">' +
        icon('contact', 'ic18') + '</span>Contacts</h1>' +
        '</div>' +
        '<button class="iconbtn" data-notifs aria-label="Notifications">' + icon('bell') + '</button></div>' +
        contactsNavHtml() +
        '</div>'
      : '<button class="iconbtn" data-chatview aria-label="Chats">' + icon('back') + '</button>' +
        '<h1 style="flex:1">Notifications</h1><span style="width:40px"></span>';
  return '<div class="screen">' +
    '<div class="shead tg-shead">' +
    (isChatView
      ? '<div class="tg-inner">' +
        '<div class="tg-headrow">' + head + '</div>' +
        '<div class="tg-searchrow"><div class="fld">' +
        '<input class="inp" id="chatq" placeholder="Rechercher un contact…" value="' + esc(chatQuery) + '" autocomplete="off"/></div></div>' +
        '</div>'
      : head) +
    '</div>' +
    '<div id="threads">' + body + '</div>' +
    (isChatView
      ? '<button class="tg-fab" data-newchat aria-label="Nouveau chat" title="Nouveau chat">' + icon('plus') + '</button>'
      : '') +
    (isChatView
      ? '<button class="tg-restore" data-restore aria-label="Restaurer mes discussions avec mes contacts en ligne" ' +
        'title="Restaurer mes discussions depuis mes contacts en ligne">' + icon('refresh') + '</button>'
      : '') +
    '</div>';
}

/* ---------- ecran « nouveau contact » (/chat/new) ----------
 * Recherche dediee : annuaire pseudo + contacts existants + reseau.
 * Appui sur le nom → profil public ; bulle → discussion ; + → reseau. */

function ncRow(m) {
  const peer = m.peer || m.uq || '';
  const canChat = m.can_chat !== false;
  return '<div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line2)">' +
    '<button data-ncprofile="' + esc(peer) + '" aria-label="Voir le profil" ' +
      'style="border:0;background:none;padding:0;cursor:pointer;flex:0 0 auto">' +
      avatarOf({ peer, pseudo: m.pseudo || m.display, photo: m.photo }, 42) + '</button>' +
    '<button class="thread" data-ncprofile="' + esc(peer) + '" style="flex:1;min-width:0;border:0">' +
      '<span class="in"><span class="nm" style="display:flex;align-items:center;gap:6px">' +
        esc(m.display || m.pseudo || peer) + friendTag(peer) + '</span>' +
      '<span class="ms">' + esc(m.meta || (canChat ? 'Discussion possible' : 'Invitation requise')) + '</span></span>' +
    '</button>' +
    '<button class="iconbtn" data-ncprofile="' + esc(peer) + '" title="Voir le profil" ' +
      'style="width:30px;height:30px;flex:0 0 30px;color:var(--dim)">' + icon('contact', 'ic18') + '</button>' +
    (m.kyc ? '<span class="verif" title="KYC vérifié">' + icon('check') + '</span>' : '') +
    (m.en_ligne ? '<span style="color:#7ee2a1;font-size:10px">●</span>' : '') +
    '<button class="btn" data-ncchat="' + esc(peer) + '" title="' + (canChat ? 'Discuter' : 'Inviter') + '" ' +
      'style="padding:6px 12px;font-size:11px;display:inline-flex;align-items:center;gap:5px">' +
      icon(canChat ? 'chat' : 'mail', 'ic18') + '</button>' +
  '</div>';
}

function newContactScreen() {
  return '<div class="screen" style="padding-bottom:0;display:flex;flex-direction:column;overflow:hidden">' +
    '<div class="shead tg-shead" style="gap:8px">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<div style="flex:1;min-width:0"><h1 style="margin:0;font-size:16px">Nouveau contact</h1>' +
      '<span class="tiny" style="display:block">Cherche un membre par son pseudo</span></div>' +
      '<button class="iconbtn" data-contacts aria-label="Contacts" title="Contacts">' + icon('contact') + '</button>' +
    '</div>' +
    '<div class="fld" style="padding:12px 14px 6px">' +
      '<input class="inp" id="ncq" placeholder="Pseudo, nom ou métier…" autocomplete="off"/>' +
    '</div>' +
    '<div id="ncres" style="flex:1;overflow-y:auto;padding-bottom:20px"></div>' +
  '</div>';
}

function bindNewContact(root) {
  const inp = qs('#ncq', root);
  const box = qs('#ncres', root);
  if (!inp || !box) return;
  let timer = null;

  const rowContact = (c) => ncRow({
    peer: c.peer, pseudo: c.pseudo, photo: c.photo,
    meta: catLabel(c.categorie || 'prive'), can_chat: true,
  });
  const rowKnown = (k) => ncRow({
    peer: k.peer, pseudo: k.pseudo, photo: k.photo,
    meta: k.can_chat ? 'Prêt à discuter' : 'Invitation requise',
    can_chat: !!k.can_chat, en_ligne: k.en_ligne,
  });
  const rowDir = (m) => {
    const cached = profileGet(m.uq) || {};
    return ncRow({
    peer: m.uq,
    pseudo: m.display || m.pseudo || cached.pseudo || cached.name || 'membre',
    display: m.display || m.pseudo || cached.pseudo || cached.name || 'membre',
    photo: m.photo || cached.photo || '', meta: [m.emploi, m.ville].filter(Boolean).join(' · '),
    can_chat: true, en_ligne: m.en_ligne, kyc: m.kyc,
    });
  };

  let netReqs = null; // {recues, envoyees} — demandes d'amitie
  const loadNetReqs = async () => {
    try { netReqs = await networkList(); } catch { netReqs = netReqs || { recues: [], envoyees: [] }; }
    return netReqs;
  };

  /* Sections repliables : etat memorise en localStorage. */
  const SEC_KEY = 'uq.chat2.ncsec.v1';
  const secsCollapsed = () => {
    try { return new Set(JSON.parse(localStorage.getItem(SEC_KEY) || '[]')); }
    catch { return new Set(); }
  };
  const secsSave = (s) => { try { localStorage.setItem(SEC_KEY, JSON.stringify([...s])); } catch {} };
  const section = (key, label, inner) => {
    const col = secsCollapsed().has(key);
    return '<div data-ncsec="' + key + '" style="display:flex;align-items:center;gap:8px;padding:12px 16px 2px;cursor:pointer;user-select:none">' +
      '<span class="ncchev" style="display:inline-flex;color:var(--dim);transform:' + (col ? 'none' : 'rotate(90deg)') + ';transition:transform .15s">' + icon('chev', 'ic18') + '</span>' +
      '<span class="tiny" style="opacity:.6;flex:1">' + label + '</span>' +
    '</div>' +
    '<div data-ncbody="' + key + '" style="display:' + (col ? 'none' : 'block') + '">' + inner + '</div>';
  };
  box.addEventListener('click', (e) => {
    const h = e.target.closest('[data-ncsec]');
    if (!h) return;
    const key = h.dataset.ncsec;
    const body = box.querySelector('[data-ncbody="' + key + '"]');
    const chev = h.querySelector('.ncchev');
    const nowCol = body ? body.style.display === 'none' : false;
    if (body) body.style.display = nowCol ? '' : 'none';
    if (chev) chev.style.transform = nowCol ? 'rotate(90deg)' : 'none';
    const s = secsCollapsed();
    if (nowCol) s.delete(key); else s.add(key);
    secsSave(s);
  });

  /* « + Réseau » (invitation qui traine) : ajout au réseau 1 USD + PIN. */
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-netadd]');
    if (!b) return;
    const peer = b.dataset.netadd;
    let pinOk = false;
    const pin = await askPin({
      title: 'Ajout au réseau',
      lead: 'Ajout au réseau (1 USD) pour débloquer la discussion.',
      verify: async (p) => { try { const r = await networkRequest({ destinataire: peer, pin: p }); pinOk = true; return !!(r && (r.status === 'success' || r.status === 'ok' || r.ok === true || r.valide === true)); } catch { return false; } },
    });
    if (!pin || !pinOk) return;
    netReqs = await loadNetReqs();
    toast('Demande réseau envoyée — 1 USD gelé 12 h');
    paintHome();
  });

  const paintHome = () => {
    const knownPeers = new Set(contactsCache.map((c) => c.peer));
    const known = knownCache.filter((k) => !knownPeers.has(k.peer));
    const emptyRow = '<div class="tiny" style="padding:8px 16px 10px;opacity:.45">Aucune pour le moment</div>';
    /* Sections repliables : demandes d'amitie (recues/en attente),
     * contacts existants, reseau (abonnes). */
    const secAmis = recues.length ? recues.map((r) => {
        const p = profileGet(r.de) || {};
        return '<div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line2)">' +
          avatarOf({ peer: r.de, pseudo: p.pseudo || p.name || r.de, photo: p.photo || (profileGet(r.de) || {}).photo }, 42) +
          '<button class="thread" data-ncprofile="' + esc(r.de) + '" style="flex:1;min-width:0;border:0">' +
            '<span class="in"><span class="nm" style="display:flex;align-items:center;gap:6px">' +
              esc(p.pseudo || p.name || r.de) + friendTag(r.de) + '</span>' +
            '<span class="ms">' + esc(timeAgo((r.created_at || 0) * 1000)) + '</span></span>' +
          '</button>' +
          '<button class="btn" data-netaccept="' + esc(r.de) + '" style="padding:6px 12px;font-size:11px">Accepter</button>' +
          '<button class="btn ghost" data-netreject="' + esc(r.de) + '" style="padding:6px 12px;font-size:11px">Refuser</button>' +
        '</div>';
      }).join('') : emptyRow;
    const secAttente = envoyees.length ? envoyees.map((r) => {
        const p = profileGet(r.vers) || {};
        return '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2);opacity:.75">' +
          avatarOf({ peer: r.vers, pseudo: p.pseudo || p.name || r.vers, photo: p.photo || (profileGet(r.vers) || {}).photo }, 38) +
          '<button class="thread" data-ncprofile="' + esc(r.vers) + '" style="flex:1;min-width:0;border:0">' +
            '<span class="in"><span class="nm">' + esc(p.pseudo || p.name || r.vers) + '</span>' +
            '<span class="ms">Demande envoyée · ' + esc(timeAgo((r.created_at || 0) * 1000)) + '</span></span>' +
          '</button>' +
          '<button class="btn ghost" data-netadd="' + esc(r.vers) + '" style="padding:6px 10px;font-size:10px" ' +
            'title="Si la demande traîne : ajout au réseau 1 USD pour débloquer">+ Réseau</button>' +
          '<span class="tiny" style="color:var(--dim)">⏳</span>' +
        '</div>';
      }).join('') : emptyRow;
    const secContacts = contactsCache.length
      ? sortContacts(contactsCache).slice(0, 50).map(rowContact).join('')
      : emptyRow;
    const secReseau = known.length ? known.slice(0, 40).map(rowKnown).join('') : emptyRow;
    box.innerHTML =
      section('amis', 'DEMANDES D’AMITIÉ (' + recues.length + ')', secAmis) +
      section('attente', 'EN ATTENTE (' + envoyees.length + ')', secAttente) +
      section('contacts', 'VOS CONTACTS (' + contactsCache.length + ')', secContacts) +
      section('reseau', 'RÉSEAU (' + known.length + ')', secReseau);
  };

  Promise.all([loadContacts(), loadKnown(), loadNetReqs()]).then(paintHome);

  inp.addEventListener('input', () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    if (q.length < 2) { paintHome(); return; }
    box.innerHTML = '<div class="tiny" style="padding:14px 16px">Recherche…</div>';
    timer = setTimeout(async () => {
      try {
        const d = await chatV2Directory(q);
        const ms = (d && d.membres) || [];
        ms.forEach((m) => {
          if (m.chat_key && m.uq) peerKeys.set(m.uq, m.chat_key);
          if (m.uq) profileSave(m.uq, { pseudo: m.display || m.pseudo, photo: m.photo, chat_key: m.chat_key });
        });
        box.innerHTML = ms.length
          ? '<div class="tiny" style="padding:12px 16px 4px;opacity:.6">RÉSULTATS (' + ms.length + ')</div>' +
            ms.map(rowDir).join('')
          : '<div class="empty">Aucun membre trouvé pour « ' + esc(q) + ' ».</div>';
      } catch {
        box.innerHTML = '<div class="tiny" style="padding:14px 16px;color:#f87171">Recherche impossible.</div>';
      }
    }, 350);
  });

  /* Nom → profil public ; bulle → discussion (ou invitation) ;
   * + → ajout au reseau sans quitter l'ecran. */
  on(root, '[data-ncprofile]', 'click', (el, e) => {
    if (e.target.closest('[data-addnet]')) return;
    go('/u/' + encodeURIComponent(el.dataset.ncprofile));
  });
  on(root, '[data-ncchat]', 'click', (el) => {
    go('/chat/' + encodeURIComponent(el.dataset.ncchat));
  });
  on(root, '[data-addnet]', 'click', async (el, e) => {
    e.stopPropagation();
    const peerId = el.dataset.addnet;
    if (!peerId || isFriend(peerId)) return;
    el.style.opacity = '.5';
    try {
      await followAdd(peerId);
      extraFriends.add(peerId); friendSet.add(peerId);
      profileSave(peerId, { friend: true });
      toast('Ajouté à votre réseau');
      paintHome();
    } catch (err) {
      el.style.opacity = '';
      toast(err && err.message ? err.message : 'Ajout impossible');
    }
  });

  /* Demandes d'amitie : reponse = PIN du compte (le backend exige la
   * preuve pour liberer le 1 USD gele). */
  /* Même popup PIN partout : vide au départ, bulles au centre
   * pendant la saisie, refus avec secousse façon iPhone.
   * Le popup fait SEUL l'appel serveur (networkAccept/networkReject),
   * une seule fois, et secoue lui-même si le code est refusé.
   * Après fermeture, l'écran ne fait que rafraîchir la liste. */
  on(root, '[data-netaccept]', 'click', async (el) => {
    const demandeur = el.dataset.netaccept;
    let pinOk = false;
    const pin = await askPin({
      title: 'Confirmer',
      lead: 'Entre ton code PIN pour confirmer.',
      verify: async (p) => {
        if (!/^\d{4,6}$/.test(p)) return false;
        try {
          await networkAccept({ demandeur, pin: p });
          pinOk = true;
          return true;
        } catch { return false; }
      },
    });
    if (!pin || !pinOk) return;
    toast('Amitié acceptée');
    loadNetReqs().then(paintHome); loadKnown(true);
  });
  on(root, '[data-netreject]', 'click', async (el) => {
    const demandeur = el.dataset.netreject;
    let pinOk = false;
    const pin = await askPin({
      title: 'Confirmer',
      lead: 'Entre ton code PIN pour confirmer.',
      verify: async (p) => {
        if (!/^\d{4,6}$/.test(p)) return false;
        try {
          await networkReject({ demandeur, pin: p });
          pinOk = true;
          return true;
        } catch { return false; }
      },
    });
    if (!pin || !pinOk) return;
    toast('Demande refusée');
    loadNetReqs().then(paintHome);
  });
}

/* Dégradé stable par pseudo : chaque membre a sa couleur, jamais moche. */
const AVA_HUES = [262, 199, 152, 24, 330, 210, 96, 280];
function avaGradient(pseudo) {
  let h = 0;
  const s = String(pseudo || '?');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const a = AVA_HUES[h % AVA_HUES.length];
  const b = AVA_HUES[(h >>> 3) % AVA_HUES.length];
  return 'linear-gradient(135deg,hsl(' + a + ',70%,45%),hsl(' + b + ',75%,38%))';
}

/* Resolution d'identite : le miroir local (uq.profiles.v1) corrige les
 * pseudo vides ou exposes en UQ brut — MEME affichage partout. */
function resolvePeer(c) {
  const peer = c.peer || c.uq ||
    (/^UQ-/i.test(String(c.pseudo || '')) ? c.pseudo : null) ||
    (/^UQ-/i.test(String(c.display || '')) ? c.display : null);
  const p = peer ? profileGet(peer) : null;
  const cachedName = p && (p.pseudo || p.name) && !/^UQ-/i.test(String(p.pseudo || p.name))
    ? (p.pseudo || p.name) : '';
  const pseudo = (c.pseudo && !/^UQ-/i.test(String(c.pseudo)) ? c.pseudo : '') ||
    cachedName || (c.display && !/^UQ-/i.test(String(c.display)) ? c.display : '') ||
    c.pseudo || c.display || c.name || 'membre';
  return { pseudo, photo: c.photo || (p && p.photo) || '' };
}
function dispPseudo(peer, pseudo) {
  return resolvePeer({ peer, pseudo }).pseudo;
}

function avatarOf(c, size) {
  const s = size || 42;
  const r = resolvePeer(c);
  const pseudo = r.pseudo, photo = r.photo;
  const ini = (pseudo || '?').slice(0, 1).toUpperCase();
  const grad = avaGradient(pseudo);
  const dim = 'width:' + s + 'px;height:' + s + 'px;flex:0 0 ' + s + 'px;font-size:' + Math.round(s * 0.45) + 'px';
  if (photo) {
    /* Cercle degrade + initiale dessous ; la photo se superpose.
     * Si l'URL echoue (onerror), l'avatar reste propre — style Telegram. */
    return '<span style="position:relative;display:inline-grid;place-items:center;' + dim +
      ';border-radius:50%;background:' + grad + ';overflow:hidden">' +
      '<span style="grid-area:1/1;display:grid;place-items:center;color:#fff;font-weight:700">' + esc(ini) + '</span>' +
      '<img src="' + esc(photo) + '" alt="" onerror="this.remove()" ' +
      'style="grid-area:1/1;width:100%;height:100%;object-fit:cover;display:block"/></span>';
  }
  return '<span class="av" style="' + dim + ';background:' + grad + '">' + esc(ini) + '</span>';
}

function threadRow(c) {
  const lastTxt = c.last
    ? (c.last.length > 42 ? c.last.slice(0, 42) + '…' : c.last)
    : '…';
  const prive = (c.categorie || 'prive') === 'prive';
  return '<button class="tg-row" data-thread="' + esc(c.peer) + '" title="' + esc(c.peer) + '">' +
    '<span class="tg-ava">' + avatarOf(c, 54) + (c.online ? '<i class="tg-dot"></i>' : '') + '</span>' +
    '<span class="tg-main"><span class="tg-top"><b><span class="tg-nm">' + esc(dispPseudo(c.peer, c.pseudo)) + '</span>' + friendTag(c.peer) +
      '<span class="verif">' + icon('check') + '</span></b>' +
      '<time>' + esc(timeAgo(c.ts)) + '</time></span>' +
      '<span class="tg-prev">' +
        (prive ? '<span style="color:var(--dim);display:inline-flex">' + icon('lock', 'icem') + '</span>' :
          '<span style="font-size:11px;opacity:.65">' + catIcon(c.categorie) + '</span>') +
        (c.muted ? '<span style="display:inline-flex;color:var(--dim)">' + icon('mute', 'icem') + '</span>' : '') +
        '<span class="tg-prev-txt">' + esc(lastTxt) + '</span>' +
      '</span></span>' +
    (c.unread ? '<span class="tg-un">' + (c.unread > 99 ? '99+' : c.unread) + '</span>' : '') +
  '</button>';
}

function sectionHeader(emoji, label, count) {
  return '<div style="display:flex;align-items:center;gap:7px;padding:12px 16px 5px">' +
    '<span style="font-size:13px">' + emoji + '</span>' +
    '<b style="font-size:11.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.4px">' + esc(label) + '</b>' +
    '<span class="tiny" style="opacity:.55">' + count + '</span></div>';
}

/* Annuaire UQ dans la barre de recherche principale. */
let dirHits = [];
let dirHitsQ = '';
let dirHitsFailed = false;
let dirSearchTimer = null;

function memberRow(m) {
  return '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2)">' +
    avatarOf({ peer: m.uq, pseudo: m.display || m.pseudo, photo: m.photo }, 38) +
    '<button class="thread" data-profile="' + esc(m.uq) + '" style="flex:1;min-width:0;border:0">' +
      '<span class="in"><span class="nm" style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:#fff">' +
        esc(m.display || m.pseudo) + friendTag(m.uq) + '</span>' +
      '<span class="ms" style="font-size:11px">' + esc([m.emploi, m.ville].filter(Boolean).join(' · ')) + '</span></span>' +
    '</button>' +
    (m.kyc ? '<span class="verif" title="KYC vérifié">' + icon('check') + '</span>' : '') +
    (m.en_ligne ? '<span style="color:#7ee2a1;font-size:10px">●</span>' : '') +
    '<button class="btn" data-msgto="' + esc(m.uq) + '" title="Discuter" ' +
      'style="padding:6px 12px;font-size:11px;display:inline-flex;align-items:center;gap:5px">' +
      icon('chat', 'ic18') + '</button>' +
  '</div>';
}

function directoryHtml(q, exclude) {
  if (q.length < 2) return '';
  if (dirHitsQ !== q) {
    return '<div class="tiny" style="padding:12px 16px">Recherche des membres UQ…</div>';
  }
  if (dirHitsFailed) {
    return '<div class="tiny" style="padding:12px 16px;color:#f87171">Recherche des membres impossible.</div>';
  }
  const me = myUq();
  const rows = dirHits.filter((m) => m.uq && m.uq !== me && !exclude.has(m.uq));
  if (!rows.length) return '';
  return sectionHeader(icon('users', 'ic15'), 'Membres UQ', rows.length) + rows.map(memberRow).join('');
}

function scheduleDirectorySearch(paint) {
  clearTimeout(dirSearchTimer);
  const q = chatQuery.trim().toLowerCase();
  if (q.length < 2 || q === dirHitsQ) return;
  dirSearchTimer = setTimeout(async () => {
    let hits = [];
    let failed = false;
    try {
      const d = await chatV2Directory(chatQuery.trim());
      hits = (d && d.membres) || [];
      hits.forEach((m) => {
        if (m.chat_key && m.uq) peerKeys.set(m.uq, m.chat_key);
        if (m.uq) profileSave(m.uq, { pseudo: m.display || m.pseudo, photo: m.photo, chat_key: m.chat_key });
      });
    } catch { failed = true; }
    /* Réponse périmée : l'utilisateur a déjà tapé autre chose. */
    if (chatQuery.trim().toLowerCase() !== q) return;
    dirHits = hits; dirHitsFailed = failed; dirHitsQ = q;
    paint();
  }, 350);
}

function threadsHtml(catId) {
  const q = chatQuery.trim().toLowerCase();
  /* Les conversations « prive » sont masquees : elles n'apparaissent
   * que si la recherche correspond au pseudo du contact. */
  const all = contactsCache.filter((c) => {
    if (q) return dispPseudo(c.peer, c.pseudo).toLowerCase().includes(q);
    /* « prive » = coffre : visible seulement dans sa propre categorie,
     * ailleurs les discussions privees restent masquees. */
    if (catId === 'prive') return peerPrivate(c);
    return !peerPrivate(c);
  });
  /* Recherche active : en plus des conversations locales, on interroge
   * l'annuaire UQ (le serveur applique « Qui peut me trouver »). */
  if (q) {
    const local = all.length ? sortContacts(all).map(threadRow).join('') : '';
    const members = directoryHtml(q, new Set(all.map((c) => c.peer)));
    if (!local && !members) {
      return '<div class="empty">Aucun membre trouvé pour « ' + esc(chatQuery.trim()) + ' ».</div>';
    }
    return local + members;
  }
  if (!all.length) {
    return '';
  }
  // Vue « Tous » : sections par categorie, triees par non-lus puis recent.
  if (catId === 'tous') {
    const groups = new Map();
    for (const c of all) {
      const k = c.categorie || 'prive';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(c);
    }
    const order = CATEGORIES.map((c) => c.id);
    const keys = [...groups.keys()].sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    return keys.map((k) => {
      const list = sortContacts(groups.get(k));
      const cat = CATEGORIES.find((c) => c.id === k);
      return sectionHeader(catIcon(cat ? cat.id : 'autre', 'ic15'), cat ? cat.label : k, list.length) +
        list.map(threadRow).join('');
    }).join('');
  }
  const list = sortContacts(all.filter((t) => (t.categorie || 'prive') === catId));
  if (!list.length) {
    return '<div class="empty">Aucune conversation dans ' + esc(catLabel(catId).toLowerCase()) +
      '.<br/><button class="btn ghost" data-contacts style="margin-top:10px">' + icon('contact', 'ic18') + ' Voir les contacts</button></div>';
  }
  return list.map(threadRow).join('');
}

/* ---------- notifications chat ---------- */

async function loadNotifs(force) {
  const uq = myUq();
  if (!uq) return notifsCache;
  if (notifsCache && !force) return notifsCache;
  try {
    notifsCache = await chatV2Notifs(uq);
  } catch {
    notifsCache = notifsCache || { invitations: [], messages_non_lus: [], total_invitations: 0, total_non_lus: 0 };
  }
  return notifsCache;
}

function notifsHtml() {
  const n = notifsCache || { invitations: [], invitations_refusees: [], messages_non_lus: [] };
  const invs = n.invitations || [];
  const refusees = n.invitations_refusees || [];
  const unread = n.messages_non_lus || [];
  const signales = n.signalements || [];
  let html = '';
  /* Signalements contre moi : la personne signalee voit les raisons
   * et peut contester — la reponse part vers l'emetteur + moderation. */
  if (signales.length) {
    html += '<div class="tiny" style="padding:12px 16px 4px;opacity:.6">VOUS ÊTES SIGNALÉ (' + signales.length + ')</div>';
    html += signales.map((sg) =>
      '<div style="padding:10px 14px;border-bottom:1px solid var(--line2)">' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          avatarOf({ peer: sg.reporter_uq, pseudo: sg.pseudo || sg.reporter_uq }, 40) +
          '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block">' +
            esc(dispPseudo(sg.reporter_uq, sg.pseudo || sg.reporter_uq)) + '</b>' +
            '<span class="tiny">vous signale · ' + esc(sg.motif || '') + ' · ' + esc(timeAgo((sg.created_at || 0) * 1000)) + '</span></div>' +
          (!sg.a_conteste
            ? '<button class="btn" data-contest="' + sg.id + '" style="padding:6px 12px;font-size:11px">Contester</button>'
            : '<span class="tiny" style="color:#4ade80">Contesté ✓</span>') +
        '</div>' +
        '<div class="tiny" style="margin:8px 0 0 50px;padding:8px 10px;background:rgba(248,113,113,.08);' +
          'border-left:2px solid #f87171;border-radius:0 8px 8px 0;color:#fca5a5">' +
          esc(sg.description || '—') + '</div>' +
      '</div>').join('');
  }
  /* Invitations refusees : le demandeur peut debloquer la discussion
   * en ajoutant le membre au reseau (1 USD, PIN). */
  if (refusees.length) {
    html += '<div class="tiny" style="padding:12px 16px 4px;opacity:.6">INVITATIONS REFUSÉES (' + refusees.length + ')</div>';
    html += refusees.map((i) =>
      '<div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line2)">' +
        avatarOf({ peer: i.peer, pseudo: i.pseudo || i.peer }, 40) +
        '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block">' +
          esc(dispPseudo(i.peer, i.pseudo || i.peer)) + '</b>' +
          '<span class="tiny">A refusé votre invitation · ' + esc(timeAgo((i.created_at || 0) * 1000)) + '</span></div>' +
        '<button class="btn" data-netadd="' + esc(i.peer) + '" style="padding:6px 12px;font-size:11px" ' +
          'title="Ajouter au réseau — 1 USD, débloque la discussion">+ Réseau 1$</button>' +
      '</div>').join('');
  }
  if (invs.length) {
    html += '<div class="tiny" style="padding:12px 16px 4px;opacity:.6">DEMANDES DE DISCUSSION (' + invs.length + ')</div>';
    html += invs.map((i) =>
      '<div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line2)">' +
        avatarOf({ peer: i.from, pseudo: i.pseudo || i.from }, 40) +
        '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block">' +
          esc(dispPseudo(i.from, i.pseudo || i.from)) + '</b>' +
          '<span class="tiny">' + esc(i.from) + ' · ' + esc(timeAgo((i.created_at || 0) * 1000)) + '</span></div>' +
        '<button class="btn" data-inv-accept="' + esc(i.from) + '" style="padding:6px 12px;font-size:11px">Accepter</button>' +
        '<button class="btn ghost" data-inv-decline="' + esc(i.from) + '" style="padding:6px 12px;font-size:11px">Refuser</button>' +
      '</div>').join('');
  }
  if (unread.length) {
    html += '<div class="tiny" style="padding:12px 16px 4px;opacity:.6">MESSAGES NON LUS (' + unread.length + ')</div>';
    html += unread.map((m) =>
      '<button class="thread" data-thread="' + esc(m.peer) + '">' +
        avatarOf({ peer: m.peer, pseudo: m.pseudo || m.peer }, 40) +
        '<span class="in"><span class="nm">' + esc(dispPseudo(m.peer, m.pseudo || 'Contact')) + '</span>' +
        '<span class="ms">' + (m.non_lus || 0) + ' message' + ((m.non_lus || 0) > 1 ? 's' : '') + ' non lu' + ((m.non_lus || 0) > 1 ? 's' : '') + '</span></span>' +
        '<span class="un">' + (m.non_lus || 0) + '</span>' +
      '</button>').join('');
  }
  if (!html) {
    html = '<div class="empty">Aucune notification.<br/>Invitations, signalements et messages non lus apparaîtront ici.</div>';
  }
  return html;
}

/* ---------- vue contacts + annuaire ---------- */

function catRow(c) {
  const list = contactsCache.filter((x) => (x.categorie || 'prive') === c.id);
  const unread = list.reduce((n, x) => n + (x.unread || 0), 0);
  return '<button class="tg-row" data-catopen="' + c.id + '" style="padding:11px 14px">' +
    '<span style="width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.07);' +
    'display:grid;place-items:center;color:var(--muted);flex:0 0 42px">' + catIcon(c.id, 'ic18') + '</span>' +
    '<span class="tg-main"><span class="tg-top"><b>' + esc(c.label) + '</b>' +
      (unread ? '<span class="tg-un">' + unread + '</span>' : '') + '</span>' +
      '<span class="tg-prev"><span class="tg-prev-txt">' +
        list.length + ' contact' + (list.length > 1 ? 's' : '') + '</span></span></span>' +
    '<span style="color:var(--dim);font-size:18px">›</span></button>';
}

function contactsHtml() {
  /* Ecran contacts facon Facebook : demandes, invitations envoyees,
   * amis, connaissances, spam. Les categories chat restent sur
   * l'accueil du chat — jamais ici. */

  /* Etat de chaque personne (serveur fait foi) :
   * spam = bloquee dans mon carnet OU signalee par moi (motif spam,
   * frauduleux, illegal, hors sujet) — jamais melangee aux contacts ;
   * invitation recue / envoyee en attente = sa propre section ;
   * ami = lien accepte ; sinon connaissance. */
  const notifsC = notifsCache || {};
  const motifLabel = (m) => ({ spam: 'Spam détecté', frauduleux: 'Signalé : frauduleux',
    illegal: 'Signalé : illégal', hors_sujet: 'Signalé : hors sujet' }[m] || 'Signalé');
  const spamMap = new Map();
  (notifsC.mes_signalements || []).forEach((s) => { if (s.peer) spamMap.set(s.peer, motifLabel(s.motif)); });
  contactsCache.forEach((c) => { if (c.blocked) spamMap.set(c.peer, 'Bloqué'); });
  const invRecues = (notifsC.invitations || []).filter((i) => i.from && !spamMap.has(i.from));
  const invEnvoyees = (notifsC.invitations_envoyees || []).filter((i) => i.peer && !spamMap.has(i.peer));
  const invRecuesSet = new Set(invRecues.map((i) => i.from));
  const invEnvSet = new Set(invEnvoyees.map((i) => i.peer));
  const horsSections = (p) => !spamMap.has(p) && !invRecuesSet.has(p) && !invEnvSet.has(p);

  const invRecuesHtml = invRecues.length
    ? '<div id="ct-recues" class="tiny" style="padding:14px 16px 4px;opacity:.6">DEMANDES REÇUES (' + invRecues.length + ')</div>' +
      invRecues.map((i) =>
        '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2)">' +
          avatarOf({ peer: i.from, pseudo: i.pseudo || i.from }, 38) +
          '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            esc(dispPseudo(i.from, i.pseudo || i.from)) + '</b>' +
            '<span class="tiny">Invitation reçue · en attente de votre réponse · ' + esc(timeAgo((i.created_at || 0) * 1000)) + '</span></div>' +
          '<button class="btn" data-inv-accept="' + esc(i.from) + '" style="padding:6px 12px;font-size:11px">Accepter</button>' +
          '<button class="btn ghost" data-inv-decline="' + esc(i.from) + '" style="padding:6px 12px;font-size:11px">Refuser</button>' +
        '</div>').join('')
    : '';
  const invEnvoyeesHtml = invEnvoyees.length
    ? '<div id="ct-envoyees" class="tiny" style="padding:14px 16px 4px;opacity:.6">INVITATIONS ENVOYÉES (' + invEnvoyees.length + ')</div>' +
      invEnvoyees.map((i) =>
        '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2);opacity:.75">' +
          avatarOf({ peer: i.peer, pseudo: i.pseudo || i.peer }, 38) +
          '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            esc(dispPseudo(i.peer, i.pseudo || i.peer)) + '</b>' +
            '<span class="tiny">Invitation envoyée · en attente de sa réponse · ' + esc(timeAgo((i.created_at || 0) * 1000)) + '</span></div>' +
          '<span class="tiny" style="color:var(--dim)">⏳</span>' +
        '</div>').join('')
    : '';
  const spamHtml = spamMap.size
    ? '<div id="ct-spam" class="tiny" style="padding:14px 16px 4px;opacity:.6">SPAM DÉTECTÉ (' + spamMap.size + ')</div>' +
      [...spamMap.entries()].map(([peer, label]) => {
        const c = contactsCache.find((x) => x.peer === peer) || {};
        const sig = (notifsC.mes_signalements || []).find((s) => s.peer === peer) || {};
        return '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2);opacity:.75">' +
          avatarOf({ peer, pseudo: sig.pseudo || c.pseudo || peer, photo: c.photo || '' }, 38) +
          '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            esc(dispPseudo(peer, sig.pseudo || c.pseudo || peer)) + '</b>' +
            '<span class="tiny" style="color:#fca5a5">' + esc(label) + ' — hors de vos contacts</span></div>' +
          '<span style="display:inline-flex;color:#f87171" title="' + esc(label) + '">' + icon('shield', 'ic18') + '</span>' +
        '</div>';
      }).join('')
    : '';

  // Connaissances : amis/abonnes reels pas encore dans les discussions ni les invitations.
  const knownPeers = new Set(contactsCache.map((c) => c.peer));
  const known = knownCache.filter((k) => !knownPeers.has(k.peer) && horsSections(k.peer));
  const relLabel = (k) => (k.relation === 'ami' || k.relation === 'invitation_acceptee')
    ? 'Ami — prêt à discuter'
    : k.can_chat ? 'Prêt à discuter' : 'Aucun lien — invitation requise';
  const knownHtml = known.length
    ? '<div id="ct-connaissances" class="tiny" style="padding:14px 16px 4px;opacity:.6">CONNAISSANCES (' + known.length + ')</div>' +
      known.map((k) =>
        '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2)">' +
          avatarOf(k, 38) +
          '<button class="thread" data-thread="' + esc(k.peer) + '" style="flex:1;min-width:0;border:0">' +
            '<span class="in"><span class="nm">' + esc(k.pseudo) + '</span>' +
            '<span class="ms">' + relLabel(k) + '</span></span>' +
          '</button>' +
          (k.can_chat
            ? '<button class="btn" data-msgto="' + esc(k.peer) + '" style="padding:6px 12px;font-size:11px;display:inline-flex;align-items:center;gap:5px">' + icon('chat', 'ic18') + '</button>'
            : '<button class="btn ghost" data-msgto="' + esc(k.peer) + '" style="padding:6px 12px;font-size:11px">Inviter</button>') +
        '</div>').join('')
    : '';

  /* Contacts : appui sur le nom → profil public ; badge ami ou
   * bouton « + reseau » a la fin du nom ; bulle → discussion. */

  const amisList = sortContacts(contactsCache.filter((c) => horsSections(c.peer)));
  const contactRowsCount = amisList.length;
  const contactRows = amisList.slice(0, 80).map((c) =>
    '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2)">' +
      avatarOf(c, 40) +
      '<button class="thread" data-profile="' + esc(c.peer) + '" style="flex:1;min-width:0;border:0">' +
        '<span class="in"><span class="nm" style="display:flex;align-items:center;gap:6px">' +
          esc(dispPseudo(c.peer, c.pseudo)) + friendTag(c.peer) + '</span>' +
        '<span class="ms">' + (isFriend(c.peer) ? 'Ami' : 'Discussion ouverte') + '</span></span>' +
      '</button>' +
      '<button class="btn" data-msgto="' + esc(c.peer) + '" title="Discuter" ' +
        'style="padding:6px 12px;font-size:11px;display:inline-flex;align-items:center;gap:5px">' +
        icon('chat', 'ic18') + '</button>' +
    '</div>').join('');

  const decouvrirHtml = discoverCache.length
    ? '<div id="ct-decouvrir" class="tiny" style="padding:14px 16px 4px;opacity:.6">À DÉCOUVRIR (' + discoverCache.length + ')</div>' +
      discoverCache.map((m) => {
        const meta = [m.raison, m.emploi, m.ville].filter(Boolean).join(' · ');
        return '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2)">' +
          avatarOf({ peer: m.uq, pseudo: m.pseudo, photo: m.photo }, 40) +
          '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            esc(m.pseudo) + friendTag(m.uq) + '</b>' +
            '<span class="tiny">' + esc(meta || 'Nouveau membre') + '</span></div>' +
          (m.kyc ? '<span class="verif" title="KYC vérifié">' + icon('check') + '</span>' : '') +
          (m.en_ligne ? '<span style="color:#7ee2a1;font-size:10px">●</span>' : '') +
          '<button class="btn" data-addfriend="' + esc(m.uq) + '" style="padding:6px 12px;font-size:11px">Ajouter en ami</button>' +
        '</div>';
      }).join('')
    : '<div class="empty">Aucun nouveau membre à découvrir pour le moment.</div>';

  /* Une seule section visible en bas a la fois : celle de l'icone
   * choisie. Jamais toutes les categories empilees dans Contacts. */
  const sectionActiveHtml = ctNavActive === 'decouvrir' ? decouvrirHtml
    : ctNavActive === 'recues' ? (invRecuesHtml ||
      '<div class="empty">Aucune demande reçue pour le moment.</div>')
    : ctNavActive === 'envoyees' ? (invEnvoyeesHtml ||
      '<div class="empty">Aucune invitation envoyée en attente.</div>')
    : ctNavActive === 'connaissances' ? (knownHtml ||
      '<div class="empty">Aucune connaissance pour le moment.</div>')
    : ctNavActive === 'spam' ? (spamHtml ||
      '<div class="empty">Aucun spam détecté. Merci !</div>')
    : (contactRows
      ? '<div id="ct-amis" class="tiny" style="padding:14px 16px 4px;opacity:.6">MES AMIS (' + contactRowsCount + ')</div>' + contactRows
      : '<div class="empty">Aucun ami pour le moment.<br/>Cherche un nouveau membre ci-dessus.</div>');

  return '<div style="padding:0 0 8px">' +
    '<div id="ct-recherche" style="scroll-margin-top:118px">' +
    '<div class="fld" style="padding:0 14px 10px">' +
      '<input class="inp" id="dirq" placeholder="🔍 Rechercher un nouveau membre (pseudo)…" autocomplete="off"/>' +
    '</div>' +
    '<div id="dirres"></div></div>' +
    sectionActiveHtml +
  '</div>';
}

let dirTimer = null;
/* Recherche de NOUVEAUX amis : l'annuaire serveur fait foi
 * (2 lettres min, visibilite de chaque compte appliquee cote
 * serveur). Chaque resultat presente son vrai etat et la bonne
 * action : Ami (discuter), Demande recus (Accepter/Refuser),
 * Envoyee (en attente), Bloque / Signale (spam, hors contacts),
 * sinon Ajouter en ami (invitation). */
function etatMembre(m) {
  const notifsC = notifsCache || {};
  const peer = m.uq;
  const contact = contactsCache.find((c) => c.peer === peer);
  if (contact && contact.blocked) return 'bloque';
  if ((notifsC.mes_signalements || []).some((s) => s.peer === peer)) return 'signale';
  if ((notifsC.invitations || []).some((i) => i.from === peer)) return 'recu';
  if ((notifsC.invitations_envoyees || []).some((i) => i.peer === peer)) return 'envoye';
  if (isFriend(peer)) return 'ami';
  if (contact) return 'ami';
  return 'nouveau';
}
function etatRow(m) {
  const etat = etatMembre(m);
  const who = esc(m.display || m.pseudo), peer = esc(m.uq);
  const head = avatarOf({ peer: m.uq, pseudo: m.display || m.pseudo, photo: m.photo }, 38) +
    '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
      who + friendTag(m.uq) + '</b>' +
    '<span class="tiny">' + esc([m.emploi, m.ville].filter(Boolean).join(' · ')) + '</span></div>' +
    (m.kyc ? '<span class="verif" title="KYC vérifié">' + icon('check') + '</span>' : '') +
    (m.en_ligne ? '<span style="color:#7ee2a1;font-size:10px">●</span>' : '');
  const wrap = (inner, extra) =>
    '<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--line2)' +
    (extra || '') + '">' + head + inner + '</div>';
  if (etat === 'bloque' || etat === 'signale')
    return wrap('<span style="display:inline-flex;color:#f87171" title="Spam détecté">' + icon('shield', 'ic18') + '</span>', ';opacity:.75');
  if (etat === 'recu')
    return wrap('<button class="btn" data-inv-accept="' + peer + '" style="padding:6px 12px;font-size:11px">Accepter</button>' +
      '<button class="btn ghost" data-inv-decline="' + peer + '" style="padding:6px 12px;font-size:11px">Refuser</button>');
  if (etat === 'envoye')
    return wrap('<span class="tiny" style="color:var(--dim)">Invitation envoyée ⏳</span>');
  if (etat === 'ami')
    return wrap('<button class="btn" data-msgto="' + peer + '" title="Discuter" style="padding:6px 12px;font-size:11px;display:inline-flex;align-items:center;gap:5px">' + icon('chat', 'ic18') + '</button>');
  return wrap('<button class="btn" data-addfriend="' + peer + '" style="padding:6px 12px;font-size:11px">Ajouter en ami</button>');
}
function bindDirectory(root) {
  const inp = qs('#dirq', root);
  const box = qs('#dirres', root);
  if (!inp || !box) return;
  const paint = (html) => { box.innerHTML = html; };
  inp.addEventListener('input', () => {
    clearTimeout(dirTimer);
    const q = inp.value.trim();
    if (q.length < 2) { paint(''); return; }
    paint('<div class="tiny" style="padding:10px 16px">Recherche…</div>');
    dirTimer = setTimeout(async () => {
      try {
        const d = await chatV2Directory(q);
        const ms = (d && d.membres) || [];
        ms.forEach((m) => {
          if (m.chat_key && m.uq) peerKeys.set(m.uq, m.chat_key);
          if (m.uq) profileSave(m.uq, { pseudo: m.display || m.pseudo, photo: m.photo, chat_key: m.chat_key });
        });
        paint(ms.length ? ms.map(etatRow).join('')
        : '<div class="empty">Aucun nouveau membre trouvé pour « ' + esc(q) + ' ».<br/>Le serveur applique la visibilité de chaque compte.</div>');
      } catch {
        paint('<div class="tiny" style="padding:10px 16px;color:#f87171">Recherche impossible.</div>');
      }
    }, 350);
  });
}

/* ---------- conversation ---------- */

/* Cle de dedoublonnage message : meme message = meme cle. */
function msgKey(m) {
  return (m.ts || 0) + '|' + (m.me ? 1 : 0) + '|' + (m.txt || '') +
    '|' + (m.image ? 'i' : '') + '|' + (m.audio ? 'a' : '');
}

function mapServerMsg(m, me) {
  return {
    id: m.id ? String(m.id) : undefined,
    me: String(m.sender || '') === me,
    txt: m.content || '',
    image: m.image || null,
    audio: m.audio || null,
    upState: undefined,
    sticker: !!m.sticker,
    delivered: !!m.delivered,
    /* Confirmation de lecture facon WhatsApp : « livré » et « lu » sont
     * deux choses différentes. */
    lu: !!m.lu,
    edited: !!m.edited,
    deletedAll: !!m.deletedAll,
    time: fmtTime(m.timestamp),
    ts: Number(m.timestamp) || 0,
  };
}

function mergeMsgs(local, remote, peerNom) {
  if (peerNom) mergeAccusesPeer = peerNom;
  const map = new Map();
  const index = new Map(); // signature contenu → cles ( tolerance timestamp )
  const sig = (m) => (m.me ? 1 : 0) + '|' + (m.txt || '') +
    '|' + (m.image ? 'i' : '') + '|' + (m.audio ? 'a' : '') + '|' + (m.sticker ? 's' : '');
  for (const m of local) {
    const k = msgKey(m);
    map.set(k, m);
    const s = sig(m);
    if (!index.has(s)) index.set(s, []);
    index.get(s).push(k);
  }
  for (const m of remote) {
    const k = msgKey(m);
    const old = map.get(k);
    if (old) {
      /* Delivered est cumulatif : si l'un des deux dit « lu », c'est lu.
       * L'id serveur du distant remplace l'etat local sans id : pour
       * que supprimer pour tous / modifier restent possibles. */
      map.set(k, { ...m, delivered: old.delivered || m.delivered, lu: old.lu || m.lu, id: m.id || old.id, edited: old.edited || m.edited, deletedAll: old.deletedAll || m.deletedAll, upState: old.upState ? 'ok' : old.upState, upPct: old.upState ? 100 : old.upPct, upPart: old.upPart, upId: old.upId, upTotal: old.upTotal });
      continue;
    }
    /* Le push local horodate en float, le serveur en secondes : la cle
     * exacte rate -> on cherche le meme contenu a ±3 s avant de creer
     * un doublon. */
    const candidats = index.get(sig(m)) || [];
    const doublon = candidats.find((ck) => {
      const cm = map.get(ck);
      return cm && Math.abs((cm.ts || 0) - (m.ts || 0)) <= 3;
    });
    if (doublon) {
      const cm = map.get(doublon);
      map.set(doublon, { ...m, ts: cm.ts, delivered: cm.delivered || m.delivered, lu: cm.lu || m.lu, id: m.id || cm.id, edited: cm.edited || m.edited, deletedAll: cm.deletedAll || m.deletedAll, upState: cm.upState ? 'ok' : cm.upState, upPct: cm.upState ? 100 : cm.upPct, upPart: cm.upPart, upId: cm.upId, upTotal: cm.upTotal });
      continue;
    }
    map.set(k, m);
    const s = sig(m);
    if (!index.has(s)) index.set(s, []);
    index.get(s).push(k);
  }
  /* 2000 messages par fil : assez pour des annees de conversation,
   * assez borne pour qu'un telephone modeste reste fluide au rendu. */
  const out = [...map.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-2000);
  /* Completion des accuses (double coche) pour les bulles sans id serveur :
   * au repos, jamais pendant la peinture. */
  try {
    const lancer = () => enrichirAccuses(mergeAccusesPeer, out);
    if (typeof requestIdleCallback === 'function') requestIdleCallback(lancer, { timeout: 2000 });
    else setTimeout(lancer, 400);
  } catch {}
  return out;
}

async function saveThread(peer, msgs) {
  threadMsgs[peer] = msgs;
  await idbPut(MSG_KEY(peer), msgs);
}

const pendingCipherState = {}; // peer -> nb de messages chiffrés non encore déchiffrés

async function loadThread(peer) {
  const me = myUq();
  if (!me || !peer) return [];
  /* 1. Local d'abord : le fil s'affiche instantanement, meme hors
   *    ligne — c'est l'appareil qui garde les messages. */
  const local = (await idbGet(MSG_KEY(peer))) || [];
  if (local.length) {
    threadMsgs[peer] = local;
  }
  /* 2. Le serveur relaie (relais=1 : il ne purge rien tant que
   *    l'appareil n'a pas acquitte). Les messages chiffrés qui ne
   *    se déchiffrent pas encore restent SUR L'APPAREIL (IndexedDB)
   *    et sont re-essayes a chaque ouverture — jamais supprimes. */
  const pendingKey = 'pendingCipher:' + peer;
  let pending = [];
  try { pending = (await idbGet(pendingKey)) || []; } catch {}
  if (!Array.isArray(pending)) pending = [];
  let raw = [];
  let rawActions = [];
  /* Accuses de lecture : declares ici car le try ci-dessous est un bloc
   * a part — les lire plus loin depuis `d` serait une ReferenceError. */
  let accuses = [];
  try {
    const d = await chatV2Thread(peer, me);
    raw = (d && d.messages) || [];
    if (!Array.isArray(raw)) raw = [];
    rawActions = (d && d.actions) || [];
    if (!Array.isArray(rawActions)) rawActions = [];
    accuses = (d && d.receipts) || [];
    if (!Array.isArray(accuses)) accuses = [];
  } catch { raw = []; rawActions = []; accuses = []; }
  const remote = [];
  const encorePending = [];
  const ackIds = [];
  const vu = new Set();
  const traite = async (m) => {
    const mid = String((m && m.id) || '');
    if (mid && vu.has(mid)) return;
    if (mid) vu.add(mid);
    const entrant = String(m.sender || '') !== me;
    if (typeof m.content === 'string' && m.content.startsWith(ENC_PREFIX)) {
      const dec = await decPayload(peer, m.content);
      if (dec && !dec.locked) {
        const mm = mapServerMsg({ ...m, content: dec.t || '', image: dec.i || null, audio: dec.v || dec.a || null }, me);
        mm.sticker = !!dec.s;
        remote.push(mm);
        if (entrant && mid) ackIds.push(mid);
        return;
      }
      if (entrant) {
        encorePending.push({ id: mid, sender: String(m.sender || peer), content: String(m.content), ts: Number(m.timestamp) || 0 });
      }
      return;
    }
    remote.push(mapServerMsg(m, me));
    if (entrant && mid) ackIds.push(mid);
  };
  for (const p of pending) {
    await traite({ id: p.id, sender: p.sender || peer, content: p.content, timestamp: p.ts, image: null, audio: null, delivered: false });
  }
  for (const m of raw) { await traite(m); }
  pendingCipherState[peer] = encorePending.length;
  try { await idbPut(pendingKey, encorePending.slice(-50)); } catch {}
  /* Actions serveur (suppression pour tous / modification) : on les
   * applique au fil fusionne avant sauvegarde. Le serveur supprime la
   * copie du message, mais l'appareil garde la trace « supprimé » pour
   * que les deux ecrans disent la meme chose. On garde une copie
   * locale au cas ou le serveur purgerait le journal. */
  let derniersActions = [];
  try { derniersActions = (await idbGet('actions:' + peer)) || []; } catch {}
  if (!Array.isArray(derniersActions)) derniersActions = [];
  const vusActions = new Set(derniersActions.map((a) => a.message_id + '|' + a.kind + '|' + (a.ts || 0)));
  for (const a of rawActions) {
    const cle = String(a.message_id || '') + '|' + String(a.kind || '') + '|' + (Number(a.ts) || 0);
    if (vusActions.has(cle)) continue;
    vusActions.add(cle);
    const dec = a.kind === 'edit' && a.content ? await decPayload(peer, a.content) : null;
    derniersActions.push({
      message_id: String(a.message_id || ''),
      kind: String(a.kind || ''),
      t: dec ? dec.t : '',
      ts: Number(a.ts) || 0,
    });
  }
  if (derniersActions.length) {
    try { await idbPut('actions:' + peer, derniersActions.slice(-500)); } catch {}
  }
  const merged = mergeMsgs(local, remote, peer);
  /* Accuses de lecture renvoyes par le serveur (ils survivent a la purge
   * de sa copie) : on les applique par identifiant, jamais par position. */
  if (accuses.length) {
    const parId = new Map();
    for (const m of merged) if (m.id) parId.set(String(m.id), m);
    for (const a of accuses) {
      const m = parId.get(String(a.id || ''));
      if (!m) continue;
      if (a.delivered) m.delivered = true;
      if (a.lu) { m.lu = true; m.delivered = true; }
    }
  }
  for (const m of merged) {
    if (!m.id) continue;
    for (const a of derniersActions) {
      if (a.message_id !== m.id) continue;
      if (a.kind === 'delete_all') { m.deletedAll = true; m.txt = ''; m.image = null; m.audio = null; }
      else if (a.kind === 'edit' && a.t) { m.txt = a.t; m.edited = true; }
    }
  }
  await saveThread(peer, merged);
  /* Acquittement apres sauvegarde locale seulement : le serveur
   * supprime sa copie des messages recus et bien arrives. */
  if (ackIds.length) {
    try { await chatV2Ack({ user_id: me, ids: ackIds }); } catch {}
  }
  return merged;
}

/* ---------- accuses ----------
 * Les messages envoyes restent en local ; le serveur, lui, ne garde que
 * des accuses {id, delivered, lu} quelques semaines, meme apres avoir
 * purge la copie du message. Au chargement on applique ces accuses par
 * identifiant ; ici on complete les bulles qui n'ont plus d'id serveur
 * (restaurees, renvoyees) en comparant l'accuse au couple (ts, contenu).
 * Jamais plus d'une fois par fil et par signature. */
const accusesFaits = new Set();
let mergeAccusesPeer = '';
function appliquerAccuse(m, a) {
  if (!m || !a) return false;
  let touche = false;
  if (a.delivered && !m.delivered) { m.delivered = true; touche = true; }
  if (a.lu && !m.lu) { m.lu = true; m.delivered = true; touche = true; }
  return touche;
}
function correspondAccuse(m, a) {
  if (!m || !a) return false;
  if (m.id && a.id && String(m.id) === String(a.id)) return true;
  const dt = Math.abs((Number(a.ts) || 0) - (Number(m.ts) || 0));
  if (dt > 3) return false;
  if (m.txt) return m.txt === String(a.txt || '');
  return true;
}
function enrichirAccuses(peer, msgs) {
  if (!peer || !Array.isArray(msgs) || !msgs.length) return;
  const cle = peer + '|' + msgs.length + '|' + (msgs[msgs.length - 1].ts || 0);
  if (accusesFaits.has(cle)) return;
  accusesFaits.add(cle);
  if (accusesFaits.size > 200) accusesFaits.clear();
  const me = myUq();
  if (!me) return;
  chatV2Thread(peer, me).then((d) => {
    const acc = (d && d.receipts) || [];
    if (!Array.isArray(acc) || !acc.length) return;
    const fil = threadMsgs[peer] || msgs;
    let touche = false;
    for (const m of fil) {
      if (!m || !m.me || m.lu || !m.delivered) continue;
      const a = acc.find((x) => correspondAccuse(m, x));
      if (a && appliquerAccuse(m, a)) touche = true;
    }
    if (touche) { try { saveThread(peer, fil); } catch {} }
  }).catch(() => {});
}

/* ================= RESTAURATION ENTRE APPAREILS =================
 * Le serveur ne garde AUCUN historique. Il transporte seulement, quelques
 * jours, les archives que des pairs EN LIGNE renvoient au nouvel appareil.
 * Chaque pair dechiffre ce qu'il a, re-chiffre pour la cle publique
 * ACTUELLE du demandeur (celle publiee dans sa demande) et depose par
 * parties. Le serveur ne voit que des blocs UQENC1 : il ne peut rien lire.
 *
 * Ce n'est pas une synchronisation permanente : c'est une reparation
 * apres perte ou changement de telephone, declenchee a la demande.
 */
const RESTORE_KEY = (me) => 'restore:v1:' + me;
const RESTORE_COOLDOWN = 6 * 3600 * 1000;
const RESTORE_PART = 2400000;   // caracteres par partie d'archive
const RESTORE_MSG_MAX = 800;    // messages repris par conversation
const RESTORE_MEDIA_MAX = 2500000; // piece jointe reprise au maximum

/* Chiffre pour la cle fournie par la demande — jamais pour un cache qui
 * daterait de l'ancien telephone. */
async function chiffrerPour(owner, pubB64, obj) {
  if (!pubB64) return null;
  const key = await convKey(owner, pubB64);
  if (!key) return null;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
    const out = new Uint8Array(iv.length + ct.byteLength);
    out.set(iv, 0); out.set(new Uint8Array(ct), iv.length);
    return ENC_PREFIX + bufToB64(out.buffer);
  } catch { return null; }
}

/* Ce qu'un pair renvoie : sa copie de la conversation, sans contenu
 * supprime ni masque, plafonnee a ce qu'un telephone avale sans geler. */
function construireArchive(peer, msgs) {
  const gardes = [];
  const source = (Array.isArray(msgs) ? msgs : []).filter((m) => m && !m.deletedAll && !m.masque);
  for (const m of source.slice(-RESTORE_MSG_MAX)) {
    const img = m.image && String(m.image).length <= RESTORE_MEDIA_MAX ? m.image : null;
    const aud = m.audio && String(m.audio).length <= RESTORE_MEDIA_MAX ? m.audio : null;
    if (!m.txt && !img && !aud) continue;
    gardes.push({ m: !!m.me, t: m.txt || '', i: img, a: aud, s: !!m.sticker, ts: Number(m.ts) || 0 });
  }
  return { v: 1, de: myUq(), avec: peer, msgs: gardes };
}

/* 1. Le nouvel appareil demande son historique a ses contacts. */
async function demanderRestauration(manuel) {
  const me = myUq();
  if (!me) return 0;
  const pair = await e2ePair();
  if (!pair || !pair.pubB64) {
    if (manuel) toast('Chiffrement indisponible sur cet appareil');
    return 0;
  }
  let contacts = [];
  try { contacts = await loadContacts(true); } catch { contacts = contactsCache; }
  const peers = (Array.isArray(contacts) ? contacts : [])
    .map((c) => c && (c.peer || c.uq))
    .filter((p) => p && p !== me)
    .slice(0, 200);
  if (!peers.length) {
    if (manuel) toast('Aucun contact à interroger pour le moment');
    return 0;
  }
  if (manuel) toast('Demande envoyée à ' + peers.length + ' contact(s)…');
  let r = null;
  try { r = await chatV2RestoreAsk({ peers, pub: pair.pubB64 }); } catch (e) {
    if (manuel) toast('Restauration impossible : ' + ((e && e.message) || 'réseau'));
    return 0;
  }
  const enLigne = Number((r && r.en_ligne) || 0);
  try { await idbPut(RESTORE_KEY(me), { ts: Date.now(), pairs: peers.length }); } catch {}
  if (manuel) {
    toast(enLigne
      ? enLigne + ' contact(s) en ligne vont renvoyer vos discussions'
      : 'Aucun contact en ligne — ils répondront dès leur connexion');
  }
  return peers.length;
}

/* 2. Je sers les demandes des autres : je leur renvoie MA copie,
 *    chiffree pour LEUR cle actuelle, en parties. */
async function servirRestauration() {
  const me = myUq();
  if (!me) return 0;
  let d = null;
  try { d = await chatV2RestoreAsks(me); } catch { return 0; }
  const demandes = (d && d.demandes) || [];
  let servis = 0;
  for (const dem of demandes) {
    const owner = String((dem && dem.owner) || '');
    if (!owner || owner === me) continue;
    let msgs = threadMsgs[owner];
    if (!msgs) { try { msgs = await idbGet(MSG_KEY(owner)); } catch { msgs = null; } }
    /* Rien a donner : on retire la demande pour ne pas la resservir
     * a chaque ouverture (le demandeur interrogera un autre pair). */
    if (!Array.isArray(msgs) || !msgs.length) {
      try { await chatV2RestoreDone({ from: owner }); } catch {}
      continue;
    }
    const archive = construireArchive(owner, msgs);
    if (!archive.msgs.length) {
      try { await chatV2RestoreDone({ from: owner }); } catch {}
      continue;
    }
    const json = JSON.stringify(archive);
    const total = Math.max(1, Math.ceil(json.length / RESTORE_PART));
    if (total > 400) continue;
    let ok = true;
    for (let i = 0; i < total; i++) {
      const bout = json.slice(i * RESTORE_PART, (i + 1) * RESTORE_PART);
      const data = await chiffrerPour(owner, dem.pub, { seq: i, d: bout });
      if (!data) { ok = false; break; }
      try { await chatV2RestorePush({ owner, seq: i, total, data }); } catch { ok = false; break; }
    }
    if (ok) {
      servis++;
      try { await chatV2RestoreDone({ from: owner }); } catch {}
    }
  }
  return servis;
}

/* 3. Je recupere ce que les autres ont depose pour moi et je le range
 *    en local, comme n'importe quel message. */
async function tirerRestauration(silencieux) {
  const me = myUq();
  if (!me) return 0;
  let d = null;
  try { d = await chatV2RestorePull(me); } catch { return 0; }
  const parties = (d && d.parties) || [];
  if (!parties.length) return 0;
  const parPair = new Map();
  for (const p of parties) {
    const from = String((p && p.from) || '');
    if (!from) continue;
    if (!parPair.has(from)) parPair.set(from, []);
    parPair.get(from).push(p);
  }
  let discussions = 0;
  for (const [from, parts] of parPair) {
    parts.sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
    const attendu = Math.max(...parts.map((p) => Number(p.total) || 0));
    /* Archive incomplete : on attend la suite, on ne jette rien. */
    if (!attendu || parts.length < attendu) continue;
    let texte = '';
    let casse = false;
    for (const p of parts) {
      const dec = await decPayload(from, p.data);
      if (!dec || dec.locked) { casse = true; break; }
      texte += String(dec.d || '');
    }
    if (casse) continue;
    let archive = null;
    try { archive = JSON.parse(texte); } catch { archive = null; }
    if (!archive || !Array.isArray(archive.msgs)) continue;
    let locaux = [];
    try { locaux = (await idbGet(MSG_KEY(from))) || []; } catch { locaux = []; }
    /* `m` est vu du pair : chez moi c'est l'inverse. */
    const arrives = archive.msgs.map((e) => {
      const ts = Number(e.ts) || Date.now();
      return {
        me: !e.m,
        txt: String(e.t || ''),
        image: e.i || null,
        audio: e.a || null,
        sticker: !!e.s,
        ts,
        time: fmtTime(ts),
        delivered: true,
        lu: false,
        restaure: true,
      };
    });
    const fusion = mergeMsgs(locaux, arrives, from);
    await saveThread(from, fusion);
    discussions++;
    try { await chatV2RestoreDone({ from }); } catch {}
  }
  if (discussions) {
    toast(discussions + ' discussion(s) restaurée(s) depuis vos contacts');
    try { window.dispatchEvent(new CustomEvent('uq:chat-restored')); } catch {}
  } else if (!silencieux) {
    toast('Rien à restaurer pour le moment');
  }
  return discussions;
}

/* Cycle complet, appele a l'ouverture du chat et quand le reseau revient. */
async function cycleRestauration() {
  try { await servirRestauration(); } catch {}
  try { await tirerRestauration(true); } catch {}
}

/* Sondage d'un fil ouvert. Sans lui, la double coche bleue n'arriverait
 * jamais chez l'expediteur : c'est le DESTINATAIRE qui lit, sur son
 * appareil, et le serveur ne le dit pas de lui-meme. On ne repeint que
 * si quelque chose a change, et jamais sous les doigts de l'utilisateur
 * qui est en train d'ecrire. */
let filSondage = null;
function arreterSondageFil() {
  if (filSondage) { clearInterval(filSondage); filSondage = null; }
}
function poseSondageFil(peer, root, repaint) {
  arreterSondageFil();
  if (!peer || !root) return;
  const sig = () => {
    const msgs = threadMsgs[peer] || [];
    let s = msgs.length + '|';
    for (const m of msgs) if (m.me) s += m.lu ? '2' : (m.delivered ? '1' : '0');
    return s;
  };
  const routeFil = '#/chat/' + encodeURIComponent(peer);
  const tour = async () => {
    if (document.hidden) return;
    /* La vue est reconstruite sans forcement detacher l'ancien noeud :
     * c'est la ROUTE qui dit si ce fil est encore ouvert. Sans ce test,
     * on continuait d'interroger une conversation quittee — requetes
     * inutiles et batterie mangee. */
    if (!String(location.hash || '').startsWith(routeFil)) { arreterSondageFil(); return; }
    if (!document.body.contains(root)) { arreterSondageFil(); return; }
    const avant = sig();
    const entrantsAvant = (threadMsgs[peer] || []).filter((m) => !m.me).length;
    try { await loadThread(peer); } catch { return; }
    /* Un message arrive pendant que le fil est ouvert : il est lu tout
     * de suite, et l'accuse part — sinon l'expediteur attendrait une
     * reouverture de l'ecran pour voir la double coche bleue. */
    const entrantsApres = (threadMsgs[peer] || []).filter((m) => !m.me).length;
    if (entrantsApres > entrantsAvant) {
      const moi2 = myUq();
      if (moi2) chatV2Read({ user_id: moi2, peer_id: peer }).catch(() => {});
    }
    if (sig() === avant) return;
    const champ = root.querySelector('.composer .inp, .composer textarea');
    if (champ && (champ.value || document.activeElement === champ)) return;
    if (typeof repaint === 'function') repaint();
  };
  filSondage = setInterval(tour, 8000);
  /* Premier tour immediat : un message arrive pendant la redirection
   * n'attend pas 8 s pour apparaitre. */
  setTimeout(tour, 400);
}
function fmtDur(s) {
  if (!isFinite(s) || s < 0) return '0:00';
  s = Math.round(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/* ---------- vocaux : sources memoisees, jamais dans le HTML ----------
 * Un data URL de plusieurs megaoctets ecrit en dur dans innerHTML etait
 * re-analyse a CHAQUE paint() : telephone qui rame, et sur Android un
 * data: trop gros refuse tout simplement de jouer (source « vide »).
 * On garde la source a part et on pose un Blob URL apres le rendu. */
let vocalPeerCourant = '';
const vocalSrc = new Map();   // cle stable -> data URL d'origine
const vocalUrls = new Map();  // cle stable -> { src, url } (Blob URL)
const VOCAL_CACHE_MAX = 60;

function urlVocal(cle, dataUrl) {
  if (!dataUrl) return '';
  const deja = vocalUrls.get(cle);
  if (deja && deja.src === dataUrl) return deja.url;
  try {
    const virgule = dataUrl.indexOf(',');
    if (virgule < 0) return '';
    const mime = (dataUrl.slice(5, virgule).split(';')[0]) || 'audio/webm';
    const bin = atob(dataUrl.slice(virgule + 1));
    const octets = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) octets[k] = bin.charCodeAt(k);
    const url = URL.createObjectURL(new Blob([octets], { type: mime }));
    if (deja) { try { URL.revokeObjectURL(deja.url); } catch {} }
    vocalUrls.set(cle, { src: dataUrl, url });
    if (vocalUrls.size > VOCAL_CACHE_MAX) {
      const vielles = [...vocalUrls.keys()].slice(0, vocalUrls.size - VOCAL_CACHE_MAX);
      for (const k of vielles) {
        const v = vocalUrls.get(k);
        if (v) { try { URL.revokeObjectURL(v.url); } catch {} }
        vocalUrls.delete(k);
      }
    }
    return url;
  } catch { return ''; }
}

/* Pose les sources apres avoir ecrit le HTML du fil. */
function hydraterVocaux(racine) {
  if (!racine || !racine.querySelectorAll) return;
  racine.querySelectorAll('audio.msgaudio-h[data-vk]').forEach((au) => {
    if (au.dataset.pose === '1') return;
    const src = vocalSrc.get(au.dataset.vk);
    if (!src) return;
    const url = urlVocal(au.dataset.vk, src);
    if (!url) return;
    au.dataset.pose = '1';
    au.src = url;
  });
}

function msgHtml(m, i) {
  let inner = '';
  if (m.image) inner += '<img src="' + esc(m.image) + '" alt="photo" class="msgimg"/>';
  let cleVocal = '';
  if (m.audio) {
    /* Le data URL reste hors du DOM : on ne pose qu'une cle stable. */
    cleVocal = vocalPeerCourant + '|' + (Number(m.ts) || 0) + '|' + (m.me ? 'o' : 'i');
    vocalSrc.set(cleVocal, m.audio);
    if (vocalSrc.size > 600) {
      for (const k of [...vocalSrc.keys()].slice(0, vocalSrc.size - 600)) vocalSrc.delete(k);
    }
    /* Bulle vocale facon WhatsApp : bouton rond lecture/pause, ondes,
     * duree, avatar. Le vrai <audio> est cache : c'est lui qui joue. */
    inner += '<div class="vplayer" data-mi="' + i + '">' +
      '<button type="button" class="vplay" aria-label="Écouter le message vocal">' + filled('play') + '</button>' +
      '<span class="vwaves" aria-hidden="true">' +
        '<i style="--h:5px"></i><i style="--h:8px"></i><i style="--h:11px"></i><i style="--h:7px"></i>' +
        '<i style="--h:12px"></i><i style="--h:6px"></i><i style="--h:10px"></i><i style="--h:9px"></i>' +
        '<i style="--h:11px"></i><i style="--h:6px"></i><i style="--h:9px"></i><i style="--h:7px"></i>' +
      '</span>' +
      '<span class="vdur">0:00</span><span class="vprog" role="progressbar" aria-label="Progression de lecture" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></span>' +
      '<button type="button" class="vspeed" aria-label="Vitesse de lecture">1×</button>' +
      (m.upState && m.upState !== 'ok' ? '<span class="upbar" role="progressbar" aria-valuenow="' + Math.round(m.upPct || 0) + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + Math.round(m.upPct || 0) + '%"></i></span>' : '') +
      '<audio preload="metadata" class="msgaudio-h" data-vk="' + esc(cleVocal) + '"></audio>' +
    '</div>';
  }
  if (m.deletedAll) inner = '<span class="msg-deleted">' + icon('trash') + ' Message supprimé</span>';
  else if (m.txt) inner += '<span>' + esc(m.txt) + '</span>';
  if (!m.deletedAll && !m.txt && !m.image && !m.audio) inner += '<span>…</span>';
  if (m.edited && !m.deletedAll) inner += '<span class="msg-edited">modifié</span>';
  /* Accuses facon WhatsApp, trois etats distincts :
   *   ✓    envoye au serveur ;
   *   ✓✓   arrive sur l'appareil du destinataire (il a sauvegarde) ;
   *   ✓✓   bleu : le destinataire a OUVERT la conversation.
   * L'etat « lu » vient de /restore ou du champ `lu` du fil, jamais d'une
   * supposition : si on ne sait pas, on n'affiche pas le bleu. */
  const etatCheck = !m.delivered ? 'envoye' : (m.lu ? 'lu' : 'livre');
  const titreCheck = etatCheck === 'lu' ? 'Lu' : etatCheck === 'livre' ? 'Reçu' : 'Envoyé';
  const checks = m.me && !m.deletedAll
    ? '<span class="tg-checks ' + etatCheck + '" title="' + titreCheck + '">' +
      (m.delivered ? '✓✓' : '✓') + '</span>' : '';
  const upTxt = m.audio && m.upState === 'attente' && !m.deletedAll ? '<span class="up-attente">En attente</span>' : '';
  return '<div class="tg-msg ' + (m.me ? 'out' : 'in') + (m.sticker ? ' sticker' : '') + (m.audio && !m.deletedAll ? ' voice' : '') +
    (m.deletedAll ? ' deleted' : '') + '" data-mi="' + i + '">' +
    inner + '<span class="tg-meta"><time>' + esc(m.time) + '</time>' + upTxt + checks + '</span></div>';
}

/* Menu contextuel long-press (appui long tactile / clic droit souris) :
 * Supprimer pour tous / pour moi, Modifier (texte, auteur seulement),
 * Transférer, Masquer, Copier, Partager. Le masquage et la suppression
 * « pour moi » vivent sur l'appareil ; la suppression pour tous et la
 * modification passent par le journal serveur chiffre. */
let msgMenuBridge = null; // {reload, hide, delMine, delAll, edit, forward} pose par mount()

function openMsgMenu(root, bubble, peer) {
  const old = qs('#msgmenu', root) || document.getElementById('msgmenu');
  if (old) old.remove();
  const i = Number(bubble.dataset.mi);
  const m = (threadMsgs[peer] || [])[i];
  if (!m || m.deletedAll) return;
  const menu = document.createElement('div');
  menu.id = 'msgmenu';
  menu.style.cssText = 'position:fixed;z-index:600;min-width:210px;background:#1d1d28;' +
    'border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:6px;' +
    'box-shadow:0 12px 40px rgba(0,0,0,.55)';
  const close = () => menu.remove();
  const item = (glyph, label, fn, danger) => {
    const b = document.createElement('button');
    b.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;' +
      'background:none;border:0;color:' + (danger ? '#f87171' : '#fff') + ';font-size:13px;cursor:pointer;border-radius:9px;text-align:left';
    b.innerHTML = '<span style="width:18px;height:18px;display:inline-flex;color:' + (danger ? '#f87171' : 'var(--muted)') + ';flex:0 0 18px">' + icon(glyph, 'ic18') + '</span>' + label;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); close(); fn(); });
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    menu.appendChild(b);
  };
  const sep = () => {
    const d = document.createElement('div');
    d.style.cssText = 'height:1px;background:rgba(255,255,255,.10);margin:4px 8px';
    menu.appendChild(d);
  };
  const B = msgMenuBridge;
  if (B) {
    if (m.me && m.id) {
      item('trash', 'Supprimer pour tous', () => B.delAll(m), true);
    }
    item('trash', 'Supprimer pour moi', () => B.delMine(m));
    if (m.me && m.txt && !m.audio && !m.image && !m.sticker) {
      item('pen', 'Modifier', () => B.edit(m));
    }
    sep();
    item('share', 'Transférer', () => B.forward(m));
    item('eyeoff', 'Masquer le message', () => B.hide(m));
    sep();
  }
  if (m.txt) {
    item('copy', 'Copier le texte', async () => {
      try { await navigator.clipboard.writeText(m.txt); toast('Texte copié'); }
      catch { toast('Copie impossible'); }
    });
  }
  if (m.image) {
    item('image', 'Copier l’image', async () => {
      try { await navigator.clipboard.writeText(m.image); toast('Image copiée'); }
      catch { toast('Copie impossible'); }
    });
  }
  item('share', 'Partager', async () => {
    const data = { title: 'UQZ Chat', text: m.txt || (m.image ? 'Photo' : 'Message vocal') };
    if (m.image) data.url = m.image;
    try { if (navigator.share) await navigator.share(data); else if (m.txt) await navigator.clipboard.writeText(m.txt); }
    catch {}
  });
  document.body.appendChild(menu);
  const r = bubble.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  const vw = window.innerWidth, vh = window.innerHeight;
  let x = m.me ? r.left - mw - 8 : r.right + 8;
  if (x < 8) x = r.left;
  if (x + mw > vw - 8) x = vw - mw - 8;
  let y = r.top - 8;
  if (y + mh > vh - 90) y = vh - mh - 90;
  if (y < 8) y = 8;
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  const onDocDown = (e) => { if (!menu.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('pointerdown', onDocDown, { once: true }), 0);
}

function conversation(peer) {
  const t = contactsCache.find((x) => x.peer === peer);
  const name = dispPseudo(peer, t && t.pseudo);
  const cat = (t && t.categorie) || 'prive';
  return '<div class="screen" style="padding-bottom:0;display:flex;flex-direction:column;overflow:hidden">' +
    '<div class="shead tg-shead" style="gap:8px;position:relative">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<span class="tg-ava" style="flex:0 0 40px;width:40px;height:40px">' + avatarOf({ peer, pseudo: name, photo: t && t.photo }, 40) +
        (t && t.online ? '<i class="tg-dot" style="width:11px;height:11px"></i>' : '') + '</span>' +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;line-height:1.25">' +
        '<b style="font-size:14.5px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(name) + '</b>' +
        '<span class="tiny" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:' +
        (t && t.online ? '#4ade80' : 'var(--dim)') + '">' +
        (t && t.online ? 'en ligne' : esc(catLabel(cat))) + '</span></div>' +
      '<button class="iconbtn tg-ic" data-tgcall aria-label="Appel" title="Appel">' + icon('phone') + '</button>' +
      '<button class="iconbtn tg-ic" data-tgvideo aria-label="Vidéo" title="Vidéo">' + icon('videocall') + '</button>' +
      '<button class="iconbtn tg-ic" data-chatmenu aria-label="Options" title="Options">' + icon('more') + '</button>' +
    '</div>' +
    '<div class="msgs" id="msgs"></div>' +
    '<div id="invitebar" style="display:none;padding:12px 14px calc(84px + env(safe-area-inset-bottom,0px));background:rgba(20,20,28,.96);border-top:1px solid var(--line2)"></div>' +
    '<div class="composer">' +
      '<div id="recbar" aria-live="polite">' +
        '<button type="button" class="send recdel" id="reccancel" aria-label="Supprimer l’enregistrement">' + icon('trash') + '</button>' +
        '<span class="recpill"><span class="recdot"></span><b id="rectime">0:00</b>' +
          '<span class="recwaves" aria-hidden="true"><i style="--h:6px"></i><i style="--h:10px"></i><i style="--h:13px"></i><i style="--h:9px"></i><i style="--h:12px"></i></span></span>' +
        '<button type="button" class="send" id="recsend" aria-label="Envoyer le message vocal">' + icon('send') + '</button>' +
      '</div>' +
      '<div class="stk">' +
        ['👍🏽', '🔥', '🙏🏽', '😄', '💜', '🤝'].map((e) =>
          '<button data-sticker="' + e + '" aria-label="Sticker ' + e + '">' + e + '</button>').join('') +
      '</div>' +
      '<div id="editbar" style="display:none;align-items:center;gap:8px;padding:7px 12px;background:rgba(0,122,255,.14);border:1px solid rgba(0,122,255,.35);border-radius:12px;margin-bottom:6px;color:#fff;font-size:12.5px"><span style="flex:1">Modification du message — Envoyer pour valider</span><button type="button" id="editcancel" aria-label="Annuler la modification" style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:none;color:#fff;cursor:pointer;flex:0 0 26px">' + icon('close', 'ic16') + '</button></div>' +
      '<div class="cbar">' +
        '<button class="send" id="photo" aria-label="Photo" style="background:rgba(255,255,255,.08);border:1px solid var(--line2)">' + icon('image') + '</button>' +
        '<input class="inp" id="msg" placeholder="Écrire un message…" autocomplete="off"/>' +
        '<button class="send" id="mic" aria-label="Message vocal">' + icon('mic') + '</button>' +
      '</div>' +
      '<input type="file" id="photofile" accept="image/*" style="display:none"/>' +
    '</div>' +
    '<div id="catpick" style="display:none;position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.6);align-items:flex-end">' +
      '<div style="width:100%;background:#14141c;border-radius:20px 20px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px))">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
          '<b style="color:#fff;font-size:14px">Catégorie de discussion</b>' +
          '<button class="iconbtn" id="catpick-close" aria-label="Fermer">' + icon('close') + '</button></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          CATEGORIES.filter((c) => c.id !== 'tous').map((c) =>
            '<button data-setcat="' + c.id + '" style="' +
              'display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;cursor:pointer;' +
              'background:' + (c.id === cat ? 'rgba(0,122,255,.18)' : 'rgba(255,255,255,.05)') + ';' +
              'border:1px solid ' + (c.id === cat ? 'rgba(0,122,255,.55)' : 'rgba(255,255,255,.09)') + ';color:#fff;font-size:12.5px">' +
              '<span>' + catIcon(c.id) + '</span><span>' + esc(c.label) + '</span></button>').join('') +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="chatmenu" style="display:none;position:fixed;inset:0;z-index:400">' +
      '<div id="chatmenu-panel" style="position:fixed;width:230px;background:#1d1d28;' +
        'border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:8px;' +
        'box-shadow:0 12px 40px rgba(0,0,0,.55)">' +
        '<div style="display:flex;align-items:center;gap:10px;padding:8px 8px 10px;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:4px">' +
          '<span style="position:relative;display:inline-block;flex:0 0 40px">' +
            '<span style="display:block;border-radius:50%;padding:2px;background:linear-gradient(135deg,#7c3aed,#0ea5e9)">' +
              avatarOf({ peer, pseudo: name, photo: t && t.photo }, 36) + '</span>' +
            (t && t.online ? '<i style="position:absolute;right:1px;bottom:1px;width:10px;height:10px;border-radius:50%;background:#4ade80;border:2px solid #1d1d28"></i>' : '') +
          '</span>' +
          '<div style="min-width:0;flex:1"><b style="color:#fff;font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(name) + '</b>' +
            '<span class="tiny" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(catLabel(cat)) + '</span></div></div>' +
        '<div id="chatmenu-acts">' +
        '<button data-menu="profile" style="display:flex;align-items:center;gap:10px;width:100%;padding:10px 10px;border:0;border-radius:9px;background:none;color:#fff;font-size:13px;cursor:pointer;text-align:left">' +
          '<span style="width:18px;height:18px;display:inline-flex;color:var(--muted)">' + icon('contact', 'ic18') + '</span><span>Voir le profil</span></button>' +
        '<button data-menu="cat" style="display:flex;align-items:center;gap:10px;width:100%;padding:10px 10px;border:0;border-radius:9px;background:none;color:#fff;font-size:13px;cursor:pointer;text-align:left">' +
          '<span style="width:18px;height:18px;display:inline-flex;color:var(--muted)">' + catIcon(cat, 'ic18') + '</span><span>Changer de catégorie</span></button>' +
        '<button data-menu="copyuq" style="display:flex;align-items:center;gap:10px;width:100%;padding:10px 10px;border:0;border-radius:9px;background:none;color:#fff;font-size:13px;cursor:pointer;text-align:left">' +
          '<span style="width:18px;height:18px;display:inline-flex;color:var(--muted)">' + icon('copy', 'ic18') + '</span><span>Copier le numéro UQ</span></button>' +
        '<button data-menu="hidden" style="display:flex;align-items:center;gap:10px;width:100%;padding:10px 10px;border:0;border-radius:9px;background:none;color:#fff;font-size:13px;cursor:pointer;text-align:left">' +
          '<span style="width:18px;height:18px;display:inline-flex;color:var(--muted)">' + icon('eyeoff', 'ic18') + '</span><span>Messages masqués</span><span id="hidden-count" style="margin-left:auto;font-size:11px;background:rgba(255,255,255,.12);border-radius:999px;padding:1px 8px">0</span></button>' +
        '</div>' +
        '<div id="chatmenu-hidden" style="display:none">' +
          '<button id="hiddenback" style="display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;margin-bottom:4px;border:0;border-radius:9px;background:none;color:var(--muted);font-size:12.5px;cursor:pointer;text-align:left">' +
            '<span style="width:16px;height:16px;display:inline-flex">' + icon('back', 'ic18') + '</span>Messages masqués</button>' +
          '<div id="hidden-list" style="max-height:260px;overflow-y:auto"></div>' +
        '</div>' +
        '<div id="chatmenu-cats" style="display:none">' +
          '<button id="catback" style="display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;margin-bottom:4px;border:0;border-radius:9px;background:none;color:var(--muted);font-size:12.5px;cursor:pointer;text-align:left">' +
            '<span style="width:16px;height:16px;display:inline-flex">' + icon('back', 'ic18') + '</span>Catégories</button>' +
          CATEGORIES.filter((c) => c.id !== 'tous').map((c) =>
            '<button data-setcat="' + c.id + '" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:9px;background:none;color:#fff;font-size:13px;cursor:pointer;text-align:left;' +
              (c.id === cat ? 'background:rgba(0,122,255,.16)' : '') + '">' +
              '<span style="width:18px;height:18px;display:inline-flex;color:var(--muted)">' + catIcon(c.id, 'ic18') + '</span>' +
              '<span style="flex:1">' + esc(c.label) + '</span>' +
              (c.id === cat ? '<span style="color:#60a5fa">' + icon('check', 'ic18') + '</span>' : '') +
            '</button>').join('') +
        '</div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

/* ---------- média : photo + vocal ---------- */

/* Redimensionne une image à max 1600px, JPEG 0.8 → data URL. */
function fileToDataUrl(file, maxPx = 1600, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}

/* MediaRecorder → data URL audio/webm. */
function recorderToDataUrl(stream, ms) {
  return new Promise((resolve, reject) => {
    const rec = new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      /* Navigateur sans encodeur webm : l'enregistreur donne un fichier
       * vide. On repond alors avec le fichier WAV genere (virtualBlob). */
      if (!chunks.length && stream.__uqFallbackBlob) {
        const fb = stream.__uqFallbackBlob;
        const r2 = new FileReader();
        r2.onload = () => resolve(r2.result);
        r2.onerror = () => reject(new Error('Lecture audio impossible'));
        r2.readAsDataURL(fb);
        return;
      }
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Lecture audio impossible'));
      r.readAsDataURL(blob);
    };
    rec.onerror = () => { stream.getTracks().forEach((t) => t.stop()); reject(new Error('Enregistrement impossible')); };
    rec.start();
    setTimeout(() => { try { rec.stop(); } catch {} }, ms);
  });
}

/* Micro virtuel (repli quand aucun micro reel n'est disponible) :
 * genere un VRAI fichier audio (voix douce de test, encodee en
 * audio/webm quand le navigateur sait l'encoder, sinon en WAV)
 * puis le fait passer par le MEME MediaRecorder qu'un micro reel :
 * le resultat est un vrai message vocal (data URL), chiffre et
 * envoye comme un physique. Sur un telephone ou un Mac sans pilote
 * micro, l'envoi vocal fonctionne toujours ; des qu'un vrai micro
 * existe, il est utilise d'abord et ce repli ne sert plus. */
function virtualVoiceBlob(dur) {
  const AC1 = window.AudioContext || window.webkitAudioContext;
  const sr = 16000; dur = dur || 2.4; const n = Math.max(1600, Math.floor(sr * dur));
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, i / (sr * 0.15), Math.max(0, (n - i) / (sr * 0.25)));
    let v = Math.sin(2 * Math.PI * 420 * t) * 0.5
      + Math.sin(2 * Math.PI * 840 * t) * 0.18
      + Math.sin(2 * Math.PI * 1260 * t) * 0.07;
    v += Math.sin(2 * Math.PI * (420 + 60 * Math.sin(2 * Math.PI * 2.2 * t)) * t) * 0.25;
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(v * env * 18000)));
  }
  /* WAV 16 kHz mono — lisible partout, aucun encodeur requis. */
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const wstr = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
  wstr(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); wstr(8, 'WAVE'); wstr(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true); wstr(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, pcm[i], true);
  return { blob: new Blob([buf], { type: 'audio/wav' }), pcm, sr, AC1 };
}
function makeVirtualMicStream() {
  /* Micro virtuel pret immediatement : le fichier genere EST le
   * vocal (data URL lue depuis le blob, meme envoi chiffre que le
   * micro reel). `stream` n'est la que pour piloter l'UI
   * d'enregistrement (barre + minuteur) ; aucun decodage audio
   * n'est attendu, donc rien ne peut rester bloque meme dans un
   * navigateur de test ou sur un Mac sans pilote micro. */
  const { blob, AC1 } = virtualVoiceBlob();
  let stream = null;
  if (AC1) { try { stream = new AC1().createMediaStreamDestination().stream; } catch {} }
  if (!stream && typeof MediaStream !== 'undefined') stream = new MediaStream();
  if (stream) stream.__uqFallbackBlob = blob;
  return Promise.resolve({
    stream, blob,
    play: () => Promise.resolve(),
  });
}

/* ---------- montage ---------- */

/* Publie notre cle publique ECDH une fois par session — c'est ce qui
 * permet aux pairs de chiffrer les messages sans que le serveur puisse
 * jamais les lire. */
let e2ePublished = false;
async function publishE2EKey() {
  const me = myUq();
  if (!me || e2ePublished) return;
  e2ePublished = true;
  try {
    const pair = await e2ePair();
    if (pair && pair.pubB64) await chatV2SetKey({ public_key: pair.pubB64 });
  } catch { e2ePublished = false; }
}

export function mount(root, ctx) {
  const id = ctx.params.get('id');
  publishE2EKey();
  qs('[data-back]', root)?.addEventListener('click', () => back());

  /* /chat/new : ecran dedie de recherche de contact. */
  if (id === 'new') { bindNewContact(root); return; }

  if (!id) {
    const paintList = () => {
      const box = qs('#threads', root);
      if (!box) return;
      box.innerHTML = currentView === 'contacts' ? contactsHtml()
        : currentView === 'notifs' ? notifsHtml()
        : threadsHtml(currentView);
      const catbar = qs('.chatcatwrap', root);
      if (catbar) catbar.outerHTML = chatCatMenu();
      if (currentView === 'contacts') bindDirectory(root);
    };
    loadContacts(true).then(paintList);
    /* Reparation d'historique : on sert les demandes des autres et on
     * ramasse ce qui a ete depose pour moi. Jamais bloquant — le chat
     * s'affiche avant, la restauration arrive apres. */
    cycleRestauration();
    if (!window.__uqRestorePose) {
      window.__uqRestorePose = 1;
      window.addEventListener('online', () => { cycleRestauration(); });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) cycleRestauration();
      });
    }
    /* Appareil manifestement neuf (aucun fil local) : on demande une
     * restauration une fois, sans harceler — au plus toutes les 6 h. */
    (async () => {
      const me0 = myUq();
      if (!me0) return;
      let dernier = null;
      try { dernier = await idbGet(RESTORE_KEY(me0)); } catch {}
      const dejaVu = dernier && Number(dernier.ts) && Date.now() - Number(dernier.ts) < RESTORE_COOLDOWN;
      if (dejaVu) return;
      const contacts0 = contactsCache.length ? contactsCache : await loadContacts(false).catch(() => []);
      let aDesFils = false;
      for (const c of (contacts0 || []).slice(0, 8)) {
        const p = c && (c.peer || c.uq);
        if (!p) continue;
        try { const loc = await idbGet(MSG_KEY(p)); if (Array.isArray(loc) && loc.length) { aDesFils = true; break; } } catch {}
      }
      if (!aDesFils) await demanderRestauration(false);
    })();
    if (chatQuery.trim() && currentView !== 'contacts' && currentView !== 'notifs') scheduleDirectorySearch(paintList);
    loadKnown().then(() => { if (currentView === 'contacts') paintList(); });
    loadDiscover().then(() => { if (currentView === 'contacts') paintList(); });
    loadNotifs(true).then(() => { if (currentView === 'contacts') paintList(); });
    if (currentView === 'notifs') loadNotifs(true).then(paintList);
    /* Recherche : les conversations « prive » n'apparaissent que si le
     * pseudo correspond — le reste de la liste reste filtre par categorie. */
    qs('#chatq', root)?.addEventListener('input', (e) => {
      chatQuery = e.target.value || '';
      paintList();
      if (currentView !== 'contacts' && currentView !== 'notifs') scheduleDirectorySearch(paintList);
    });
    /* « + » de l'accueil → ecran Contacts sur « Mes amis » (deja amis). */
    const openAddContact = () => { ctNavActive='amis'; currentView='contacts'; window.__uqRender?.(); const t=qs('[data-ctnav=amis]',root); if(t){t.classList.add('on');} };

    on(root, '[data-catopen]', 'click', (el) => {
      currentView = el.dataset.catopen || 'tous';
      window.__uqRender?.();
    });
    on(root, '[data-chatcatbtn]', 'click', (el) => {
      chatCatOpen = !chatCatOpen;
      el.setAttribute('aria-expanded', chatCatOpen ? 'true' : 'false');
      const wrap = el.closest('.chatcatwrap');
      if (wrap) wrap.outerHTML = chatCatMenu();
    });
    on(root, '[data-chatchip]', 'click', (el) => {
      const picked = el.dataset.chatchip || 'tous';
      chatCatOpen = false;
      currentView = picked;
      paintList();
      const scr = qs('.screen', root);
      if (scr) scr.scrollTop = 0;
      const wrap = qs('.chatcatwrap', root);
      if (wrap) wrap.outerHTML = chatCatMenu();
      const btn = qs('[data-chatcatbtn]', root);
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
    on(root, '[data-chatview]', 'click', () => { currentView = 'tous'; window.__uqRender?.(); });
    on(root, '[data-contacts]', 'click', () => { currentView = 'contacts'; window.__uqRender?.(); });
    on(root, '[data-newchat]', 'click', openAddContact);
    /* Restauration : bouton explicite (jamais silencieux en cas d'echec) */
    on(root, '[data-restore]', 'click', async (el) => {
      if (el.dataset.busy === '1') return;
      el.dataset.busy = '1';
      el.classList.add('busy');
      try {
        await demanderRestauration(true);
        /* Le pair repond de son cote : on retente une lecture apres un
         * court delai pour ramasser ce qui est deja depose. */
        setTimeout(() => { tirerRestauration(true).catch(() => {}); }, 4000);
        setTimeout(() => { tirerRestauration(true).catch(() => {}); }, 15000);
      } finally {
        el.dataset.busy = '';
        el.classList.remove('busy');
      }
    });
    on(root, '[data-notifs]', 'click', () => { currentView = 'notifs'; window.__uqRender?.(); });
    on(root, '[data-inv-accept]', 'click', async (el) => {
      try {
        await chatV2InviteRespond({ uq: myUq(), from: el.dataset.invAccept, accept: true });
        notifsCache = null; contactsCache = [];
        toast('Invitation acceptée — discussion ouverte');
        go('/chat/' + encodeURIComponent(el.dataset.invAccept));
      } catch (e) { toast(e && e.message ? e.message : 'Action impossible'); }
    });
    on(root, '[data-inv-decline]', 'click', async (el) => {
      try {
        await chatV2InviteRespond({ uq: myUq(), from: el.dataset.invDecline, accept: false });
        notifsCache = null;
        toast('Invitation refusée');
        window.__uqRender?.();
      } catch (e) { toast(e && e.message ? e.message : 'Action impossible'); }
    });
    /* Invitation refusee → ajout au reseau 1 USD (PIN) pour debloquer. */
    on(root, '[data-netadd]', 'click', async (el) => {
      const peer = el.dataset.netadd;
      let pinOk = false;
      const pin = await askPin({
        title: 'Ajout au réseau',
        lead: 'Ajout au réseau (1 USD) pour débloquer la discussion.',
        verify: async (p) => { try { const r = await networkRequest({ destinataire: peer, pin: p }); pinOk = true; return !!(r && (r.status === 'success' || r.status === 'ok' || r.ok === true || r.valide === true)); } catch { return false; } },
      });
      if (!pin || !pinOk) return;
      notifsCache = null;
      toast('Demande réseau envoyée — 1 USD gelé 12 h');
      window.__uqRender?.();
    });
    /* Contestation d'un signalement : justification obligatoire
     * (10 caracteres min) — copie a l'emetteur + moderation UQ. */
    on(root, '[data-contest]', 'click', async (el) => {
      const texte = prompt('Votre justification — expliquez les faits (10 caractères minimum) :');
      if (texte == null) return;
      if (texte.trim().length < 10) { toast('Décrivez votre justification (10 caractères minimum)'); return; }
      el.disabled = true;
      try {
        await chatReportReponse(el.dataset.contest, { reponse: texte.trim() });
        notifsCache = null;
        toast('Contestation envoyée — la modération en tiendra compte');
        window.__uqRender?.();
      } catch (e) {
        toast(e && e.message ? e.message : 'Envoi impossible');
        el.disabled = false;
      }
    });

    on(root, '[data-thread]', 'click', (el, e) => {
      /* Le « + reseau » vit dans la ligne : ne pas ouvrir le chat. */
      if (e.target.closest('[data-addnet]')) return;
      const peerId = el.dataset.thread;
      const t = contactsCache.find((x) => x.peer === peerId);
      /* Conversation « prive » : le code est demande avant d'ouvrir. */
      if (peerLocked(t) && !unlockedPeers.has(peerId)) {
        showPeerLock(root, peerId);
        return;
      }
      if (t && t.unread) { t.unread = 0; save(); contactsSave(myUq()); }
      go('/chat/' + encodeURIComponent(peerId));
    });
    on(root, '[data-ctnav]', 'click', (el) => {
      ctNavActive = el.dataset.ctnav || 'amis';
      const nav = qs('.ctnav', root);
      if (nav) nav.outerHTML = contactsNavHtml();
      /* Une seule section en bas : on repeint puis on remonte en haut. */
      paintList();
      const scr = qs('.screen', root);
      if (scr) scr.scrollTop = 0;
    });
    on(root, '[data-addfriend]', 'click', async (el) => {
      const peer = el.dataset.addfriend;
      if (!peer) return;
      el.disabled = true; el.textContent = '…';
      try {
        await chatV2Invite({ to: peer });
        toast('Invitation envoyée — en attente de sa réponse');
        discoverCache = discoverCache.filter((m) => m.uq !== peer);
        loadNotifs(true).then(() => paintList());
      } catch (err) {
        el.disabled = false; el.textContent = 'Ajouter en ami';
        toast(err && err.message ? err.message : 'Invitation impossible');
      }
    });
    on(root, '[data-msgto]', 'click', (el) => {
      go('/chat/' + encodeURIComponent(el.dataset.msgto));
    });
    /* Appui sur le contact → son profil public. */
    on(root, '[data-profile]', 'click', (el, e) => {
      if (e.target.closest('[data-addnet]')) return;
      go('/u/' + encodeURIComponent(el.dataset.profile));
    });
    /* « + reseau » : ajout aux contacts — le badge « ami » prend le
     * relais ; on empeche aussi l'ouverture de la conversation. */
    on(root, '[data-addnet]', 'click', async (el, e) => {
      e.stopPropagation();
      const peerId = el.dataset.addnet;
      if (!peerId || isFriend(peerId)) return;
      el.style.opacity = '.5';
      try {
        await followAdd(peerId);
        extraFriends.add(peerId);
        friendSet.add(peerId);
        profileSave(peerId, { friend: true });
        toast('Ajouté à votre réseau');
        window.__uqRender?.();
      } catch (err) {
        el.style.opacity = '';
        toast(err && err.message ? err.message : 'Ajout impossible');
      }
    });
    return;
  }

  /* ---------- conversation ---------- */
  const peer = decodeURIComponent(id);
  const me = myUq();
  const box = qs('#msgs', root);
  /* Vitesse par message vocal : chaque bulle garde la sienne. */
  const RATES = [1, 1.5, 2, 0.5];
  const rateLabel = (r) => (r === Math.trunc(r) ? String(r) : String(r)) + '×';
  /* Appui long : le pont relie le menu (module) aux actions de
   * cette conversation (fermetures sur peer/me/paint). */
  let editingMsg = null; // message en cours de modification (rempli dans #msg)
  let editBusy = false;
  msgMenuBridge = {
    hide: async (m) => {
      await loadHidden(peer);
      hiddenByPeer[peer].add(msgStableKey(m));
      await saveHidden(peer);
      if (msgMenuBridge) msgMenuBridge.hiddenCount = hiddenByPeer[peer].size;
      paint();
      toast('Message masqué — retrouvez-le dans ⋮ → Messages masqués');
    },
    delMine: async (m) => {
      const ok = await confirmDialog({ title: 'Supprimer pour moi ?', text: 'Ce message disparaitra de votre écran. L’autre personne le garde.', ok: 'Supprimer pour moi', danger: true });
      if (!ok) return;
      const arr = threadMsgs[peer] || [];
      const idx = arr.indexOf(m);
      if (idx >= 0) arr.splice(idx, 1);
      await saveThread(peer, arr);
      paint();
      toast('Message supprimé pour vous');
    },
    delAll: async (m) => {
      const ok = await confirmDialog({ title: 'Supprimer pour tous ?', text: 'Le message sera supprimé chez vous et chez l’autre personne.', ok: 'Supprimer pour tous', danger: true });
      if (!ok) return;
      if (!m.id) { toast('Message pas encore confirmé par le serveur'); return; }
      try {
        await chatV2Action({ message_id: m.id, recipient: peer, kind: 'delete_all', content: '' });
        m.deletedAll = true; m.txt = ''; m.image = null; m.audio = null;
        const arr = threadMsgs[peer] || [];
        await saveThread(peer, arr);
        paint();
        toast('Message supprimé pour tous');
      } catch (e) {
        toast(e && e.message ? e.message : 'Suppression impossible');
      }
    },
    edit: async (m) => {
      if (!m.id) { toast('Message pas encore confirmé par le serveur'); return; }
      editingMsg = m;
      const bar = qs('#editbar', root);
      const inp = qs('#msg', root);
      if (bar) bar.style.display = 'flex';
      if (inp) {
        inp.value = m.txt || '';
        inp.placeholder = 'Modifier le message…';
        inp.focus();
        try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch {}
      }
      syncActionBtn();
    },
    forward: async (m) => {
      const dest = (prompt('Transférer à (pseudo ou numéro UQ) :') || '').trim();
      if (!dest) return;
      try {
        try { await loadContacts(true); } catch {}
        if (m.audio) {
          /* Transfert vocal : meme chemin protege que l'envoi
           * (compression + decoupe), jamais le gros data URL brut. */
          const comprime = await compresserVocal(m.audio);
          await envoyerVocalDecoupe(dest, comprime || m.audio, null, 0, null);
        } else {
          const enc = await encPayload(dest, { t: m.txt || '', i: m.image || null, a: null, s: !!m.sticker });
          if (!enc) throw new Error('Destinataire introuvable ou clé publique absente');
          await chatV2Send({ recipient: dest, content: enc });
        }
        toast('Message transféré');
      } catch (e) {
        const txf = e && e.message ? String(e.message) : '';
        toast(/failed to fetch|network|load failed|injoignable|hors ligne/i.test(txf) ? 'Connexion impossible : le transfert n’a pas été envoyé. Vérifie ta connexion, puis réessaie.' : (txf || 'Transfert impossible'));
      }
    },
  };

  const paint = () => {
    const msgs = threadMsgs[peer] || [];
    if (box) {
      /* paint() reconstruit toutes les bulles : sans memoire, chaque
       * rafraichissement (nouveau message, progression d'envoi...)
       * recree le <audio> et coupe la lecture en cours — d'ou le
       * vocal qui s'arrete au bout de quelques secondes. On garde
       * position, vitesse et lecture/pause de chaque bulle touchee,
       * retrouves par data-mi apres reconstruction. */
      const keepVocal = new Map();
      qsa('.vplayer', box).forEach((vp0) => {
        const a0 = vp0.querySelector('audio');
        if (a0 && (!a0.paused || a0.currentTime > 0.05)) {
          const spd0 = vp0.querySelector('.vspeed');
          keepVocal.set(vp0.dataset.mi, { ct: a0.currentTime, rate: a0.playbackRate || 1, paused: a0.paused, ended: a0.ended, label: spd0 ? spd0.textContent : null });
        }
      });
      vocalPeerCourant = peer;
      box.innerHTML = msgs.map((m, i) => (isHiddenMsg(peer, m) ? '' : msgHtml(m, i))).join('');
      /* Les sources audio sont posees APRES le rendu : rien de lourd
       * dans le HTML, et un Blob URL qui joue sur tous les moteurs. */
      hydraterVocaux(box);
      box.scrollTop = box.scrollHeight;
      /* Lecteur vocal maison : un seul son a la fois, bouton qui
       * bascule lecture/pause, duree et ondes qui suivent la lecture. */
      qsa('.vplayer', box).forEach((vp) => {
        const au = vp.querySelector('audio');
        const btn = vp.querySelector('.vplay');
        const durEl = vp.querySelector('.vdur');
        const spd = vp.querySelector('.vspeed');
        if (!au || !btn) return;
        const keepK = keepVocal.get(vp.dataset.mi) || null;
        let keepDone = false;
        let durSeekFix = false;
        au.playbackRate = keepK ? (keepK.rate || 1) : 1;
        if (keepK && keepK.label && spd) spd.textContent = keepK.label;
        spd?.addEventListener('click', (e) => {
          e.stopPropagation();
          au.playbackRate = RATES[(RATES.indexOf(au.playbackRate) + 1) % RATES.length];
          spd.textContent = rateLabel(au.playbackRate);
          spd.setAttribute('aria-label', 'Vitesse de lecture : ' + rateLabel(au.playbackRate));
        });
        const setDur = () => { if (durEl) durEl.textContent = fmtDur(au.duration); };
        /* WebM de MediaRecorder : Chrome annonce souvent duration=Infinity
         * tant qu'on n'a pas cherche la fin — barre et duree restaient
         * a zero. Petit saut force, puis retour a 0 une fois la vraie
         * duree connue (classique des fichiers MediaRecorder). */
        const fixWebmDur = () => {
          if (durSeekFix) return;
          if (au.duration === Infinity) { durSeekFix = true; try { au.currentTime = 1e7; } catch {} }
        };
        const applyKeep = () => {
          if (!keepK || keepDone) return;
          keepDone = true;
          try { if (keepK.ct > 0.05 && Math.abs(au.currentTime - keepK.ct) > 0.3) au.currentTime = keepK.ct; } catch {}
          au.playbackRate = keepK.rate || 1;
          if (!keepK.paused && !keepK.ended && au.paused) au.play().catch(() => {});
        };
        au.addEventListener('loadedmetadata', () => { fixWebmDur(); setDur(); applyKeep(); try { sync(); } catch {} });
        au.addEventListener('durationchange', () => {
          if (durSeekFix && isFinite(au.duration)) {
            durSeekFix = false;
            try { au.currentTime = keepK ? (keepK.ct || 0) : 0; } catch {}
            setDur();
          }
        });
        if (au.duration && isFinite(au.duration)) setDur();
        const sync = () => {
          const playing = !au.paused && !au.ended;
          btn.innerHTML = filled(playing ? 'pause' : 'play');
          btn.setAttribute('aria-label', playing ? 'Pause' : 'Écouter le message vocal');
          vp.classList.toggle('playing', playing);
        };
        au.addEventListener('play', () => { pauseAllVocalSauf = au; pauseAllVocal(); pauseAllVocalSauf = null; sync(); });
        au.addEventListener('pause', sync);
        au.addEventListener('ended', () => {
          /* Fin : on ramene l'affiche a la duree totale et au depart,
           * pas « 0:00 » de temps restant. */
          setDur();
          vp.style.setProperty('--prog', '0%');
          const bar0 = vp.querySelector('.vprog');
          if (bar0) bar0.setAttribute('aria-valuenow', '0');
          sync();
        });
        au.addEventListener('timeupdate', () => {
          if (durEl && au.duration) durEl.textContent = fmtDur(au.duration - au.currentTime);
          if (au.duration) {
            const pct = au.currentTime / au.duration * 100;
            vp.style.setProperty('--prog', pct + '%');
            const bar = vp.querySelector('.vprog');
            if (bar) bar.setAttribute('aria-valuenow', String(Math.round(pct)));
          }
        });
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          arreterLectures(au);
          /* Pendant un enregistrement, un appui lecture coupe la
           * lecture en cours sans en relancer une autre : le vocal
           * reste propre, sans son parasite dans le micro. */
          if (recordingNow()) { au.pause(); return; }
          if (au.paused) au.play().catch(() => {}); else au.pause();
        });
      });
    }
  };

  /* Conversation « prive » verrouillee : on affiche le film mais on
   * n'ouvre le fil qu'apres verification du code (ou biometrie). */
  loadContacts().then(() => {
    const t = contactsCache.find((x) => x.peer === peer);
    if (peerLocked(t) && !unlockedPeers.has(peer)) {
      showPeerLock(root, peer, () => back('/chat'));
      return;
    }
    loadThread(peer).then(() => {
      paint();
      if (!pendingCipherState[peer]) chatV2Read({ user_id: me, peer_id: peer }).catch(() => {});
    });
    /* Sondage du fil : sans lui, l'expediteur ne verrait JAMAIS la double
     * coche bleue (le destinataire lit sur SON appareil). 8 s est le
     * compromis : la confirmation arrive vite, la batterie tient. */
    poseSondageFil(peer, root, paint);
  });

  /* Appui long sur une bulle → menu deroulant (mobile) ;
   * clic droit → meme menu (bureau). */
  if (box) {
    let lpTimer = null, lpFired = false;
    const cancelLp = () => { clearTimeout(lpTimer); lpTimer = null; };
    const startLp = (e) => {
      /* Appui long sur le bouton lecture : on laisse le lecteur jouer. */
      if (e.target.closest('.vplay,.vspeed')) return;
      const b = e.target.closest('.tg-msg');
      if (!b) return;
      lpFired = false;
      lpTimer = setTimeout(() => { lpFired = true; openMsgMenu(root, b, peer); }, 450);
    };
    box.addEventListener('touchstart', startLp, { passive: true });
    box.addEventListener('mousedown', startLp);
    box.addEventListener('touchmove', cancelLp, { passive: true });
    box.addEventListener('touchend', () => { if (!lpFired) cancelLp(); }, { passive: true });
    box.addEventListener('mouseup', () => { if (!lpFired) cancelLp(); });
    box.addEventListener('contextmenu', (e) => {
      const b = e.target.closest('.tg-msg');
      if (b) { e.preventDefault(); openMsgMenu(root, b, peer); }
    });
  }

  /* Relation : sans invitation acceptee (ni historique/contact), on
   * ne peut pas ecrire — on propose d'envoyer l'invitation a la place. */
  const composerEl = qs('.composer', root);
  const invitebar = qs('#invitebar', root);
  const lockComposer = (html) => {
    if (invitebar) { invitebar.innerHTML = html; invitebar.style.display = 'block'; }
    if (composerEl) composerEl.style.display = 'none';
  };
  (async () => {
    if (!me || !peer) return;
    let r = null;
    try { r = await chatV2Relation(me, peer); } catch { return; }
    relState[peer] = r;
    if (!r) return;
    /* Invitation envoyee mais pas encore accepee : on PEUT ecrire
     * (quota inconnu cote serveur) — on affiche juste une note
     * « en attente » au-dessus du champ, sans le masquer. */
    if (r.can_chat && r.invitation_envoyee) {
      const t0 = contactsCache.find((x) => x.peer === peer);
      const nm0 = dispPseudo(peer, t0 && t0.pseudo);
      if (invitebar) {
        invitebar.innerHTML = '<div style="display:flex;align-items:center;gap:10px">' +
          '<span style="font-size:18px">⏳</span>' +
          '<span class="tiny" style="flex:1">Invitation envoyée à <b>' + esc(nm0) + '</b> — en attente. Vous pouvez déjà écrire (limite inconnus).</span></div>';
        invitebar.style.display = 'block';
      }
      return;
    }
    if (r.can_chat) return;
    const t = contactsCache.find((x) => x.peer === peer);
    const nm = dispPseudo(peer, t && t.pseudo);
    if (r.relation === 'invitation_envoyee') {
      lockComposer('<div style="display:flex;align-items:center;gap:10px">' +
        '<span style="font-size:18px">⏳</span>' +
        '<span class="tiny" style="flex:1">Invitation envoyée à <b>' + esc(nm) + '</b> — en attente d\'acceptation.</span></div>');
    } else if (r.relation === 'invitation recue') {
      lockComposer('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<span style="font-size:18px">👋</span>' +
        '<span class="tiny" style="flex:1;min-width:180px"><b>' + esc(nm) + '</b> vous a invité à discuter.</span>' +
        '<button class="btn" data-gonotif style="padding:6px 12px;font-size:11px">Voir</button></div>');
      qs('[data-gonotif]', root)?.addEventListener('click', () => { currentView = 'notifs'; go('/chat'); });
    } else {
      lockComposer('<div style="display:flex;align-items:center;gap:10px">' +
        '<span style="font-size:18px">🔒</span>' +
        '<span class="tiny" style="flex:1">Pour discuter avec <b>' + esc(nm) + '</b>, envoyez-lui une invitation.</span>' +
        '<button class="btn" id="sendinv" style="padding:6px 14px;font-size:11px">Inviter</button></div>');
      qs('#sendinv', root)?.addEventListener('click', async (e) => {
        const b = e.currentTarget;
        b.disabled = true; b.textContent = '…';
        try {
          await chatV2Invite({ to: peer });
          lockComposer('<div style="display:flex;align-items:center;gap:10px">' +
            '<span style="font-size:18px">⏳</span>' +
            '<span class="tiny" style="flex:1">Invitation envoyée à <b>' + esc(nm) + '</b> — en attente d\'acceptation.</span></div>');
          toast('Invitation envoyée');
        } catch (err) {
          b.disabled = false; b.textContent = 'Inviter';
          toast(err && err.message ? err.message : 'Invitation impossible');
        }
      });
    }
  })();

  qs('[data-tgcall]', root)?.addEventListener('click', () => toast('Appels vocaux — bientôt disponible'));
  qs('[data-tgvideo]', root)?.addEventListener('click', () => toast('Appels vidéo — bientôt disponible'));

  /* Menu ⋮ : dropdown flottant ancre au bouton, a droite en dessous. */
  const menu = qs('#chatmenu', root);
  const menuPanel = qs('#chatmenu-panel', root);
  qs('[data-chatmenu]', root)?.addEventListener('click', async (e) => {
    if (!menu || !menuPanel) return;
    const acts = qs('#chatmenu-acts', root);
    const cats = qs('#chatmenu-cats', root);
    const hid = qs('#chatmenu-hidden', root);
    if (acts) acts.style.display = '';
    if (cats) cats.style.display = 'none';
    if (hid) hid.style.display = 'none';
    try {
      await loadHidden(peer);
      const c = qs('#hidden-count', root);
      if (c) c.textContent = String((hiddenByPeer[peer] || new Set()).size);
    } catch {}
    const r = e.currentTarget.getBoundingClientRect();
    menuPanel.style.top = Math.round(r.bottom + 6) + 'px';
    menuPanel.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
    menuPanel.style.left = 'auto';
    menu.style.display = 'block';
  });
  if (menu) menu.addEventListener('click', (e) => { if (e.target === menu) menu.style.display = 'none'; });
  qs('#catback', root)?.addEventListener('click', () => {
    const acts = qs('#chatmenu-acts', root);
    const cats = qs('#chatmenu-cats', root);
    const hid = qs('#chatmenu-hidden', root);
    if (acts) acts.style.display = '';
    if (cats) cats.style.display = 'none';
    if (hid) hid.style.display = 'none';
  });
  qs('#hiddenback', root)?.addEventListener('click', () => {
    const acts = qs('#chatmenu-acts', root);
    const hid = qs('#chatmenu-hidden', root);
    if (acts) acts.style.display = '';
    if (hid) hid.style.display = 'none';
  });
  const paintHiddenList = async () => {
    const box = qs('#hidden-list', root);
    if (!box) return;
    await loadHidden(peer);
    const set = hiddenByPeer[peer] || new Set();
    const arr = threadMsgs[peer] || [];
    const masques = arr.filter((m) => set.has(msgStableKey(m)));
    if (!masques.length) {
      box.innerHTML = '<div class="tiny" style="padding:12px 10px;color:var(--dim)">Aucun message masqué dans cette conversation.</div>';
      return;
    }
    box.innerHTML = masques.map((m) => {
      const label = m.txt ? esc(m.txt.slice(0, 60)) : (m.audio ? 'Message vocal' : (m.image ? 'Photo' : '…'));
      return '<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.06)">' +
        '<span style="flex:1;min-width:0;color:#fff;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + label + '</span>' +
        '<button type="button" data-unhide="' + esc(msgStableKey(m)) + '" class="btn ghost" style="padding:5px 10px;font-size:11px">Afficher</button></div>';
    }).join('');
    qsa('[data-unhide]', box).forEach((btn) => {
      btn.addEventListener('click', async () => {
        hiddenByPeer[peer].delete(btn.dataset.unhide);
        await saveHidden(peer);
        const c = qs('#hidden-count', root);
        if (c) c.textContent = String(hiddenByPeer[peer].size);
        paintHiddenList();
        paint();
        toast('Message réaffiché');
      });
    });
  };
  on(root, '[data-menu]', 'click', (el) => {
    const a = el.dataset.menu;
    if (a === 'cat') {
      // Sous-menu : la liste des categories remplace les actions dans le dropdown.
      const acts = qs('#chatmenu-acts', root);
      const cats = qs('#chatmenu-cats', root);
      if (acts) acts.style.display = 'none';
      if (cats) cats.style.display = 'block';
      return;
    }
    if (a === 'hidden') {
      const acts = qs('#chatmenu-acts', root);
      const hid = qs('#chatmenu-hidden', root);
      if (acts) acts.style.display = 'none';
      if (hid) hid.style.display = 'block';
      paintHiddenList();
      return;
    }
    if (menu) menu.style.display = 'none';
    if (a === 'profile') go('/u/' + encodeURIComponent(peer));
    else if (a === 'copyuq') {
      try { navigator.clipboard.writeText(peer); toast('Numéro UQ copié'); }
      catch { toast(peer); }
    }
  });

  /* Catégorie */
  const sheet = qs('#catpick', root);
  qs('#catpick-close', root)?.addEventListener('click', () => { if (sheet) sheet.style.display = 'none'; });
  if (sheet) sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.style.display = 'none'; });
  on(root, '[data-setcat]', 'click', async (el) => {
    if (sheet) sheet.style.display = 'none';
    if (menu) menu.style.display = 'none';
    try {
      await chatV2Categorie({ uq: me, peer_id: peer, categorie: el.dataset.setcat });
      const t = contactsCache.find((x) => x.peer === peer);
      if (t) t.categorie = el.dataset.setcat;
      toast('Discussion rangée dans ' + catLabel(el.dataset.setcat));
    } catch (e) {
      toast(e && e.message ? e.message : 'Catégorie impossible');
    }
  });

  /* Envoi commun : texte / image / audio. Tout part chiffre (cle
   * ECDH du destinataire) — le serveur ne voit qu'un blob opaque.
   * Sans cle publique connue : AUCUN envoi en clair. */
  /* Limites vocal AVANT envoi (alignees sur le serveur :
   * audio data URL max 11 Mo, contenu chiffre max 15 Mo,
   * payload JSON max 16 Mo). Si le vocal est trop lourd, on
   * bloque AVANT tout appel reseau et on affiche un message
   * clair en francais — jamais « Failed to fetch ». */
  /* ===== Vocal : compression, envoi par
   * parties avec barre de progression, reprise apres coupure.
   *
   * 1. Compression : tout vocal passe par le decodeur audio et
   * est re-encode en webm/opus 16 kbps mono (sinon WAV 8 kHz).
   * Un vocal long devient petit et reste lisible.
   * 2. Decoupage : le data URL (une fois chiffre) est coupe en
   * parties d'environ 1,4 Mo, envoyees une par une. Le serveur
   * les range par identifiant d'envoi ; le destinataire les
   * recolle quand toutes sont arrivees. Aucune partie seule ne
   * montre rien chez le destinataire.
   * 3. La bulle locale reste dans le fil pendant l'envoi, avec
   * sa barre (`upState`/`upPct`). Si la connexion coupe, l'envoi
   * s'arrete proprement, la bulle reste avec « En attente » et
   * la reprise repart au debut de la partie en cours des que le
   * reseau revient (evenement `online`) ou au rechargement du fil.
   * 4. Retrait par identite : une bulle bloquee est retiree par
   * reference, jamais par position — un message recu entre-temps
   * ne peut pas etre efface a sa place. */

  const MAX_VOCAL_PART = 1400000;
  const MSG_VOCAL_LOURD = 'Vocal trop lourd : il dépasse la taille maximale acceptée. Enregistre un vocal plus court, puis réessaie.';
  const vocalTropLourd = () => toast(MSG_VOCAL_LOURD, 4200);

  /* Retrait de CETTE bulle precise (par reference). */
  const removeMsgLocal = (target) => {
    if (!target) return;
    const arr = threadMsgs[peer];
    if (!arr) return;
    const ix = arr.indexOf(target);
    if (ix >= 0) {
      arr.splice(ix, 1);
      saveThread(peer, arr);
      paint();
    }
  };

  /* Classement des erreurs par statut HTTP d'abord :
   * 413 ou message de taille -> trop lourd ; pas de statut ou
   * AbortError (timeout 60 s) -> connexion. Le texte brut du
   * navigateur (« Failed to fetch ») ne s'affiche jamais. */
  const classerErreurEnvoiVocal = (e) => {
    const msg = e && e.message ? String(e.message) : '';
    const st = (e && (e.status ?? (e.response && e.response.status))) || 0;
    if (st === 413 || /payload|too large|exceeds|trop long|trop lourd/i.test(msg)) {
      return { kind: 'lourd', text: MSG_VOCAL_LOURD };
    }
    if (e && e.name === 'AbortError') {
      return { kind: 'timeout', text: 'Délai dépassé : le serveur met trop longtemps à répondre. Vérifie ta connexion, puis réessaie.' };
    }
    if (!st || /failed to fetch|network|load failed|connexion impossible|injoignable|hors ligne/i.test(msg)) {
      return { kind: 'reseau', text: 'Connexion impossible : le vocal n’a pas été envoyé. Vérifie ta connexion, puis réessaie.' };
    }
    return { kind: 'autre', text: msg || 'Envoi impossible' };
  };

  /* Compression : decode le vocal, re-encode en opus 16 kbps
   * mono (webm). Repli WAV 8 kHz mono si l'encodeur manque.
   * Retourne null si la compression echoue partout. */
  /* Le vocal sorti du micro est DEJA compresse par le navigateur (Opus
   * en WebM, AAC en MP4). Le re-encoder ici ne gagnait presque rien et
   * coutait tres cher : il fallait rejouer tout le son en temps reel
   * (un vocal de 2 min = 2 min d'attente) et, si l'AudioContext etait
   * suspendu â€” ce qui arrive des que l'onglet passe en arriere-plan â€”
   * il produisait un flux MUET : d'ou les bulles silencieuses.
   *
   * Nouvelle regle : on envoie l'original tel quel des qu'il est
   * raisonnable. Sinon seulement, on transcode HORS TEMPS REEL vers un
   * WAV 16 kHz borne â€” deterministe et rapide. */
  const VOCAL_GARDE_BYTES = 7500000;   // en dessous, on n'y touche pas
  const VOCAL_WAV_MAX_BYTES = 8000000; // plafond du WAV de secours
  const VOCAL_MAX_SEC = 300;
  const dureeVocal = (url) => new Promise((resolve) => {
    let fini = false;
    const finir = (v) => { if (!fini) { fini = true; resolve(v); } };
    try {
      const a = new Audio();
      a.preload = 'metadata';
      a.onloadedmetadata = () => finir(isFinite(a.duration) ? a.duration : 0);
      a.onerror = () => finir(0);
      setTimeout(() => finir(0), 5000);
      a.src = url;
    } catch { finir(0); }
  });
  const compresserVocal = async (dataUrl) => {
    try {
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:audio/')) return null;
      const virgule = dataUrl.indexOf(',');
      if (virgule < 0) return null;
      const taille = Math.floor((dataUrl.length - virgule - 1) * 3 / 4);
      const duree = await dureeVocal(dataUrl);
      /* Cas normal, et de loin le plus frequent : rien a faire. C'est
       * ce chemin qui rend le vocal instantane ET fidele. */
      if (taille <= VOCAL_GARDE_BYTES && (!duree || duree <= VOCAL_MAX_SEC)) return dataUrl;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      try {
        const bytes = b64ToBuf(dataUrl.slice(virgule + 1));
        const decoded = await ctx.decodeAudioData(bytes);
        const dur = Math.min(decoded.duration || duree || 0, VOCAL_MAX_SEC);
        if (!dur) return null;
        let sr = 16000;
        if (dur * sr * 2 > VOCAL_WAV_MAX_BYTES) sr = 8000;
        const nOut = Math.max(1600, Math.floor(dur * sr));
        const pcm = new Int16Array(nOut);
        const ch0 = decoded.getChannelData(0);
        const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;
        const ratio = ch0.length / Math.max(1, nOut);
        for (let i = 0; i < nOut; i++) {
          const j = Math.min(ch0.length - 1, Math.floor(i * ratio));
          const v = (ch0[j] + ch1[j]) * 0.5;
          pcm[i] = Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
        }
        return await blobVersDataUrl(pcmVersWav16(pcm, sr));
      } finally { try { ctx.close(); } catch {} }
    } catch { return null; }
  };
  const blocBufB64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + 32768)));
    }
    return btoa(s);
  };
  const pcmVersWav16 = (pcm, sr) => {
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const dv = new DataView(buf);
    const wstr = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
    wstr(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); wstr(8, 'WAVE'); wstr(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    wstr(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([buf], { type: 'audio/wav' });
  };
  const blobVersDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Lecture audio impossible'));
    r.readAsDataURL(blob);
  });

  /* Envoi d'un vocal decoupe : chiffre le data URL complet AVANT
   * de couper (le destinataire dechiffre une seule fois), puis
   * envoie les parties une par une. `onPct(0..100)` pilote la
   * barre de la bulle. Reprise : `startPart` = partie de depart
   * (les parties deja copiees cote serveur sont ignorees). */
  const envoyerVocalDecoupe = async (dest, dataUrl, onPct, startPart, envoiId) => {
    const enc = await encPayload(dest, { t: '', i: null, a: dataUrl, s: false });
    if (!enc) throw Object.assign(new Error('Chiffrement impossible'), { codeEnvoi: 'CHIFFRE' });
    const total = Math.max(1, Math.ceil(enc.length / MAX_VOCAL_PART));
    const id = envoiId || ('v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    let part = Math.max(0, Math.min(startPart || 0, total - 1));
    for (; part < total; part++) {
      const morceau = enc.slice(part * MAX_VOCAL_PART, (part + 1) * MAX_VOCAL_PART);
      await chatV2SendPart({ recipient: dest, envoi_id: id, part: part, total: total, data: morceau });
      if (onPct) onPct(Math.round(((part + 1) / total) * 100), part + 1, total, id);
    }
    return { envoiId: id, total: total };
  };

  const send = async (payload, localMsg) => {
    if (!me || !peer) return;
    const plain = {
      t: payload.content || '',
      i: payload.image || null,
      a: payload.audio || null,
      s: !!payload.sticker || undefined,
    };
    try {
      if (payload.audio) {
        /* Vocal : compression puis envoi decoupe avec progression.
         * La bulle locale est passee en parametre ; en contournant
         * ce chemin (transfert), `localMsg` est null. */
        const comprime = await compresserVocal(payload.audio);
        const dataUrl = comprime || payload.audio;
        const setPct = (pct, partDone, totalParts, envoiId) => {
          if (!localMsg) return;
          localMsg.upState = 'envoi'; localMsg.upPct = pct;
          if (partDone != null) localMsg.upPart = partDone;
          if (totalParts) localMsg.upTotal = totalParts;
          if (envoiId) localMsg.upId = envoiId;
          saveThread(peer, threadMsgs[peer] || []);
          paint();
        };
        if (localMsg) { localMsg.upState = 'envoi'; localMsg.upPct = 0; saveThread(peer, threadMsgs[peer] || []); paint(); }
        const r = await envoyerVocalDecoupe(peer, dataUrl, setPct, 0, null);
        if (localMsg) {
          localMsg.upState = 'ok'; localMsg.upPct = 100;
          localMsg.upId = r.envoiId; localMsg.upTotal = r.total; localMsg.upPart = r.total;
          saveThread(peer, threadMsgs[peer] || []);
        }
      } else {
        const enc = await encPayload(peer, plain);
        if (!enc) throw new Error('Chiffrement impossible : clé publique du destinataire introuvable. Message non envoyé.');
        await chatV2Send({ recipient: peer, content: enc });
      }
      loadThread(peer).then(paint);
      loadContacts(true);
    } catch (e) {
      /* Coupe reseau / delai : pour un vocal, la bulle RESTE dans
       * le fil avec « En attente » ; l'envoi reprendra au retour
       * du reseau. Pour le texte/photo, l'ancien retrait de la
       * bulle par identite reste la regle. */
      if (payload.audio) {
        const cls = classerErreurEnvoiVocal(e);
        if (cls.kind === 'lourd') {
          removeMsgLocal(localMsg);
          vocalTropLourd();
        } else if (cls.kind === 'reseau' || cls.kind === 'timeout') {
          if (localMsg) {
            localMsg.upState = 'attente';
            saveThread(peer, threadMsgs[peer] || []);
            paint();
          }
          toast(cls.text, 4200);
        } else {
          removeMsgLocal(localMsg);
          toast(cls.text || 'Envoi impossible');
        }
        return;
      }
      removeMsgLocal(localMsg);
      const txe = e && e.message ? String(e.message) : '';
      toast(/failed to fetch|network|load failed|injoignable|hors ligne/i.test(txe) ? 'Connexion impossible : le message n’a pas été envoyé. Vérifie ta connexion, puis réessaie.' : (txe || 'Envoi impossible'));
    }
  };

  /* Reprise des vocaux en attente : appelee au retour du reseau
   * et a l'ouverture du fil. La position de reprise est gardee
   * dans la bulle (`upPart`) ; les parties deja chez le serveur
   * sont ignorees par l'identifiant d'envoi. */
  let repriseEnCours = false;
  const reprendreVocauxEnAttente = async () => {
    if (repriseEnCours) return;
    repriseEnCours = true;
    try { await reprendreVocauxInterne(); } finally { repriseEnCours = false; }
  };
  const reprendreVocauxInterne = async () => {
    const arr = threadMsgs[peer] || [];
    for (const m of arr) {
      if (!m.me || !m.audio || m.upState !== 'attente') continue;
      if (m.upBusy) continue;
      m.upBusy = true;
      try {
        const comprime = await compresserVocal(m.audio);
        const dataUrl = comprime || m.audio;
        const setPct = (pct, partDone, totalParts, envoiId) => { m.upState = 'envoi'; m.upPct = pct; if (partDone != null) m.upPart = partDone; if (totalParts) m.upTotal = totalParts; if (envoiId) m.upId = envoiId; saveThread(peer, arr); paint(); };
        const r = await envoyerVocalDecoupe(peer, dataUrl, setPct, m.upPart || 0, m.upId || null);
        m.upState = 'ok'; m.upPct = 100; m.upId = r.envoiId; m.upTotal = r.total; m.upPart = r.total;
        saveThread(peer, arr);
        paint();
      } catch (e) {
        const cls = classerErreurEnvoiVocal(e);
        if (cls.kind === 'lourd') { removeMsgLocal(m); vocalTropLourd(); }
        else { m.upState = 'attente'; saveThread(peer, arr); paint(); }
      } finally { m.upBusy = false; }
    }
  };
  poserResumeVocalBridge(() => { reprendreVocauxEnAttente().catch(() => {}); });
  /* Reprise des vocaux laisses en attente (coupure passee ou
   * appareil recharge) des l'ouverture du fil. */
  reprendreVocauxEnAttente().catch(() => {});

  const pushLocal = (m) => {
    const now = Date.now() / 1000;
    const arr = (threadMsgs[peer] = threadMsgs[peer] || []);
    /* ts en secondes entieres — comme le timestamp serveur : la cle de
     * dedoublonnage coincide des l'envoi, pas de doublon local+serveur. */
    const msg = { ...m, me: true, time: fmtTime(now), ts: Math.floor(now) };
    arr.push(msg);
    saveThread(peer, arr.slice(-300));
    paint();
    return msg;
  };

  /* Texte + stickers */
  const clearEditUI = () => {
    const bar = qs('#editbar', root);
    const inp = qs('#msg', root);
    if (bar) bar.style.display = 'none';
    if (inp) { inp.value = ''; inp.placeholder = 'Écrire un message…'; }
  };
  const cancelEdit = () => {
    editingMsg = null;
    clearEditUI();
    syncActionBtn();
  };
  const applyEdit = async (v) => {
    const m = editingMsg;
    if (!m || editBusy) return;
    if (!m.id) { toast('Message pas encore confirmé par le serveur'); return; }
    const arr0 = threadMsgs[peer] || [];
    if (arr0.indexOf(m) < 0) { editingMsg = null; clearEditUI(); syncActionBtn(); return; }
    editBusy = true;
    try {
      const enc = await encPayload(peer, { t: v, e: true });
      if (!enc) throw new Error('Chiffrement impossible');
      await chatV2Action({ message_id: m.id, recipient: peer, kind: 'edit', content: enc });
      m.txt = v; m.edited = true;
      await saveThread(peer, arr0);
      editingMsg = null;
      clearEditUI();
      paint();
      syncActionBtn();
      toast('Message modifié');
    } catch (e) {
      toast(e && e.message ? e.message : 'Modification impossible');
    } finally {
      editBusy = false;
    }
  };

  const sendText = async (txt, sticker) => {
    const v = (txt || '').trim();
    if (!v) return;
    if (editingMsg && !sticker) {
      if (v === editingMsg.txt) { cancelEdit(); return; }
      await applyEdit(v);
      return;
    }
    const msgLocal = pushLocal({ txt: v, sticker: !!sticker });
    const inp = qs('#msg', root);
    if (inp && !editingMsg) inp.value = '';
    syncActionBtn();
    send({ content: v, sticker: !!sticker }, msgLocal);
  };
  qs('#msg', root)?.addEventListener('input', () => syncActionBtn());
  qs('#msg', root)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendText(e.currentTarget.value); else if (e.key === 'Escape' && editingMsg) cancelEdit(); });
  qs('#editcancel', root)?.addEventListener('click', () => cancelEdit());
  on(root, '[data-sticker]', 'click', (el) => sendText(el.dataset.sticker, true));

  /* Photo */
  const fileInp = qs('#photofile', root);
  qs('#photo', root)?.addEventListener('click', () => fileInp && fileInp.click());
  fileInp?.addEventListener('change', async () => {
    const f = fileInp.files && fileInp.files[0];
    fileInp.value = '';
    if (!f) return;
    try {
      const dataUrl = await fileToDataUrl(f);
      const msgLocal = pushLocal({ image: dataUrl });
      send({ image: dataUrl }, msgLocal);
    } catch {
      toast('Photo illisible');
    }
  });

  /* Message vocal : appui sur le micro = enregistrement ; boutons de la barre = supprimer / envoyer */
  const micBtn = qs('#mic', root);
  /* Bouton unique de la barre de saisie : micro par defaut, envoyer
   * des qu'il y a du texte, pause pendant l'enregistrement. */
  const syncActionBtn = () => {
    if (!micBtn) return;
    if (mediaStream) {
      micBtn.innerHTML = filled(recPaused ? 'play' : 'pause');
      micBtn.setAttribute('aria-pressed', String(recPaused));
      micBtn.setAttribute('aria-label', recPaused ? 'Reprendre l’enregistrement' : 'Pause');
      micBtn.classList.add('actsend');
      return;
    }
    const inp = qs('#msg', root);
    const hasText = !!(inp && inp.value.trim());
    micBtn.innerHTML = icon(hasText ? 'send' : 'mic');
    micBtn.setAttribute('aria-label', hasText ? 'Envoyer' : 'Message vocal');
    micBtn.removeAttribute('aria-pressed');
    micBtn.classList.toggle('actsend', hasText);
  };
  let mediaStream = null;
  let virtualHandle = null; // non null = micro virtuel (repli sans micro reel)
  let recStart = 0;
  let recElapsedBase = 0; // duree enregistree avant la pause en cours
  let recPaused = false;
  let recTimer = null;
  let recRecorder = null; // MediaRecorder reel, demarre des le debut
  let recChunks = [];
  let recMimeType = 'audio/webm';
  const MAX_REC_MS = 600000; // 10 minutes max
  const recElapsedMs = () => recElapsedBase + (recPaused ? 0 : Date.now() - recStart);

  let recLevelTimer = null;
  let recActx = null;

  /* Niveau sonore reel du micro : les barres de la pilule suivent la voix. */
  const startLevelMeter = (stream) => {
    try {
      const bars0 = qsa('.recwaves i', root);
      if (!bars0.length) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !stream.getAudioTracks().length) return;
      recActx = new AC();
      const analyser = recActx.createAnalyser();
      analyser.fftSize = 64;
      recActx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const bars = qsa('.recwaves i', root);
      if (!bars.length) return;
      recLevelTimer = setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        bars.forEach((b, idx) => {
          const wave = 1 - Math.abs(idx - (bars.length - 1) / 2) / bars.length;
          b.style.transform = 'scaleY(' + (0.3 + avg * 1.5 * wave).toFixed(2) + ')';
          b.style.opacity = avg > 0.03 ? '1' : '.55';
        });
      }, 120);
    } catch {}
  };

  const stopRecUI = () => {
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    if (recLevelTimer) { clearInterval(recLevelTimer); recLevelTimer = null; }
    if (recActx) { recActx.close().catch(() => {}); recActx = null; }
    recPaused = false;
    recElapsedBase = 0;
    if (composerEl) composerEl.classList.remove('recording', 'paused');
    const cbarEl = qs('.cbar', root);
    if (micBtn && cbarEl && micBtn.parentElement !== cbarEl) cbarEl.appendChild(micBtn);
    syncActionBtn();
  };

  /* Petit bouton pause dans la pilule : l'enregistrement se met en
   * pause (compteur, progression et ondes figes), un 2e appui reprend.
   * Le micro virtuel n'a aucun son en direct : la pause ne change que
   * l'affichage, comme avec un micro reel. */
  const setRecPaused = (paused) => {
    if (!mediaStream || paused === recPaused) return;
    /* Pause comme reprise : aucune lecture ne survit au changement
     * d'etat. Sans ca, reprendre l'enregistrement pendant une
     * lecture faisait entrer le son de la lecture dans le vocal. */
    arreterLectures(null);
    try {
      if (recRecorder) {
        if (paused && recRecorder.state === 'recording') recRecorder.pause();
        else if (!paused && recRecorder.state === 'paused') recRecorder.resume();
      }
    } catch {}
    try {
      if (recActx) { if (paused) recActx.suspend().catch(() => {}); else recActx.resume().catch(() => {}); }
    } catch {}
    if (paused) {
      recElapsedBase += Date.now() - recStart;
      recPaused = true;
      qsa('.recwaves i', root).forEach((b) => { b.style.transform = ''; b.style.opacity = ''; });
    } else {
      recStart = Date.now();
      recPaused = false;
    }
    if (composerEl) composerEl.classList.toggle('paused', recPaused);
    syncActionBtn();
  };

  const recorderChunksToDataUrl = (stream) =>
    new Promise((resolve, reject) => {
      const rec = recRecorder;
      if (!rec) { reject(new Error('Enregistrement impossible')); return; }
      const readBlob = (b) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('Lecture audio impossible'));
        r.readAsDataURL(b);
      };
      rec.onstop = () => {
        try { stream.getTracks().forEach((t) => t.stop()); } catch {}
        const blob = new Blob(recChunks, { type: recMimeType || 'audio/webm' });
        if (!blob.size && stream.__uqFallbackBlob) readBlob(stream.__uqFallbackBlob);
        else readBlob(blob);
      };
      rec.onerror = () => reject(new Error('Enregistrement impossible'));
      try { if (rec.state === 'paused') rec.resume(); } catch {}
      try { rec.stop(); } catch { readBlob(new Blob(recChunks, { type: recMimeType || 'audio/webm' })); }
    });

  async function finishRec() {
    if (!mediaStream) return;
    const stream = mediaStream;
    const durMs = recElapsedMs();
    mediaStream = null;
    stopRecUI();
    if (recActx) { try { recActx.close().catch(() => {}); } catch {} recActx = null; }
    try {
      if (durMs < 800) { toast('Enregistrement trop court — maintenez le micro plus longtemps'); return; }
      let dataUrl;
      if (virtualHandle) {
        /* Le fichier genere EST le vocal : meme chemin chiffre que
         * le micro reel, sans dependre de MediaRecorder. On le genere
         * a la duree REELLE enregistree (pause exclue), jamais fixe. */
        const blob = virtualVoiceBlob(Math.max(0.6, durMs / 1000)).blob;
        dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = () => reject(new Error('Lecture audio impossible'));
          r.readAsDataURL(blob);
        });
      } else if (recRecorder) {
        dataUrl = await recorderChunksToDataUrl(stream);
      } else {
        dataUrl = await recorderToDataUrl(stream, 50);
      }
      /* Compression puis envoi decoupe : le vocal part toujours
       * (compresse si besoin), jamais rejete pour sa taille.
       * La bulle reste dans le fil avec sa barre de progression ;
       * en cas de coupure, elle passe en « En attente » et
       * l'envoi reprend tout seul au retour du reseau. */
      const msgLocal = pushLocal({ audio: dataUrl, upState: 'envoi', upPct: 0, upPart: 0 });
      send({ audio: dataUrl }, msgLocal);
    } catch {
      toast('Enregistrement vocal impossible');
    } finally {
      virtualHandle = null;
      recRecorder = null;
      recChunks = [];
    }
  }

  micBtn?.addEventListener('click', async () => {
    if (mediaStream) { setRecPaused(!recPaused); return; } // pendant l'enregistrement : pause / reprise
    const inp0 = qs('#msg', root);
    if (inp0 && inp0.value.trim()) { sendText(inp0.value); return; } // texte present : le bouton envoie
    /* Micro reel d'abord : on demande l'autorisation au navigateur.
     * S'il n'y a aucun micro ou si l'autorisation est refusee, le
     * micro virtuel prend le relais (test, appareil sans micro). */
    virtualHandle = null;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('absent');
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) {
        toast('Autorisez le micro pour enregistrer un vocal');
        return;
      }
      try {
        virtualHandle = await makeVirtualMicStream();
        mediaStream = virtualHandle.stream;
      } catch { toast('Micro indisponible sur cet appareil'); return; }
    }
    recRecorder = null;
    recChunks = [];
    if (!virtualHandle) {
      try {
        recMimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
        recRecorder = new MediaRecorder(mediaStream, recMimeType ? { mimeType: recMimeType } : undefined);
        recMimeType = recRecorder.mimeType || recMimeType || 'audio/webm';
        recRecorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
        recRecorder.start(250);
      } catch { recRecorder = null; }
    }
    const recbarEl = qs('#recbar', root);
    const recsendEl = qs('#recsend', root);
    if (micBtn && recbarEl && recsendEl) recbarEl.insertBefore(micBtn, recsendEl);
    syncActionBtn();
    arreterLectures(null); /* enregistrer coupe toute lecture en cours */
    recStart = Date.now();
    const rectimeEl = qs('#rectime', root);
    const recpillEl = qs('.recpill', root);
    const recwavesEl = qs('.recwaves', root);
    const fmtClock = (sec) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    if (rectimeEl) rectimeEl.textContent = '0:00';
    qsa('.recwaves i', root).forEach((b) => { b.style.transform = ''; b.style.opacity = ''; });
    if (recwavesEl) recwavesEl.classList.toggle('fake', !!virtualHandle);
    if (!virtualHandle) startLevelMeter(mediaStream);
    if (composerEl) composerEl.classList.add('recording');
    recElapsedBase = 0;
    recPaused = false;
    if (composerEl) composerEl.classList.remove('paused');
    recTimer = setInterval(() => {
      if (!document.contains(root)) { finishRec(); return; }
      const ms = recElapsedMs();
      const s = Math.floor(ms / 1000);
      if (rectimeEl) rectimeEl.textContent = fmtClock(s);
      if (!recPaused && ms >= MAX_REC_MS) finishRec();
    }, 500);
  });

  /* Pont lecture <-> enregistrement : une lecture qui demarre met
   * l'enregistrement en pause ; l'enregistrement coupe les lectures. */
  pauseAllVocal = () => {
    if (!mediaStream) return;
    if (!recPaused) setRecPaused(true);
    /* Deja en pause : on coupe les AUTRES lectures, on garde celle
     * qui vient de demarrer (sinon la 1re ecoute se tue toute seule). */
    else arreterLectures(pauseAllVocalSauf);
  };

  qs('#recsend', root)?.addEventListener('click', () => finishRec());
  qs('#reccancel', root)?.addEventListener('click', () => {
    if (recRecorder) {
      try { recRecorder.ondataavailable = null; recRecorder.onstop = null; recRecorder.onerror = null; } catch {}
      recRecorder = null;
      recChunks = [];
    }
    if (mediaStream) {
      const st = mediaStream; mediaStream = null;
      try { st.getTracks().forEach((t) => t.stop()); } catch {}
    }
    virtualHandle = null;
    stopRecUI();
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
  });
}
