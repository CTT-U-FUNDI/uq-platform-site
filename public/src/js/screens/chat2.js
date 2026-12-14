import { state, save, profileSave, profileGet } from '../core/store.js?v=2';
import {
  chatV2Contacts, chatV2Directory, chatV2Send, chatV2Thread, chatV2SetKey,
  chatV2Read, chatV2Categorie, chatV2Relation, chatV2Invite, chatV2Ack,
  chatV2InviteRespond, chatV2Notifs, chatV2Known, chatV2Discover,
  pinVerify, webauthnLoginBegin, webauthnLoginComplete, setToken,
  followAdd, followRemove, networkList, networkAccept, networkReject, networkRequest,
  chatReportReponse,
} from '../core/api.js?v=10';
import { icon, esc, on, qs, qsa } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast, pinShake, askPin } from '../ui/kit.js';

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
    return { t: obj && obj.t != null ? String(obj.t) : '', i: (obj && obj.i) || null, a: (obj && obj.a) || null, s: !!(obj && obj.s) };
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
    me: String(m.sender || '') === me,
    txt: m.content || '',
    image: m.image || null,
    audio: m.audio || null,
    sticker: !!m.sticker,
    delivered: !!m.delivered,
    time: fmtTime(m.timestamp),
    ts: Number(m.timestamp) || 0,
  };
}

function mergeMsgs(local, remote) {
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
      /* Delivered est cumulatif : si l'un des deux dit « lu », c'est lu. */
      map.set(k, { ...m, delivered: old.delivered || m.delivered });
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
      map.set(doublon, { ...m, ts: cm.ts, delivered: cm.delivered || m.delivered });
      continue;
    }
    map.set(k, m);
    const s = sig(m);
    if (!index.has(s)) index.set(s, []);
    index.get(s).push(k);
  }
  return [...map.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-300);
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
  try {
    const d = await chatV2Thread(peer, me);
    raw = (d && d.messages) || [];
    if (!Array.isArray(raw)) raw = [];
  } catch { raw = []; }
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
        const mm = mapServerMsg({ ...m, content: dec.t || '', image: dec.i || null, audio: dec.a || null }, me);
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
  const merged = mergeMsgs(local, remote);
  await saveThread(peer, merged);
  /* Acquittement apres sauvegarde locale seulement : le serveur
   * supprime sa copie des messages recus et bien arrives. */
  if (ackIds.length) {
    try { await chatV2Ack({ user_id: me, ids: ackIds }); } catch {}
  }
  return merged;
}

function msgHtml(m, i) {
  let inner = '';
  if (m.image) inner += '<img src="' + esc(m.image) + '" alt="photo" class="msgimg"/>';
  if (m.audio) inner += '<audio controls preload="none" class="msgaudio" src="' + esc(m.audio) + '"></audio>';
  if (m.txt) inner += '<span>' + esc(m.txt) + '</span>';
  if (!m.txt && !m.image && !m.audio) inner += '<span>…</span>';
  // Accuses Telegram : ✓ envoye, ✓✓ bleu = lu par le destinataire.
  const checks = m.me
    ? '<span class="tg-checks" title="' + (m.delivered ? 'Lu' : 'Envoyé') + '">' +
      (m.delivered ? '✓✓' : '✓') + '</span>' : '';
  return '<div class="tg-msg ' + (m.me ? 'out' : 'in') + (m.sticker ? ' sticker' : '') +
    '" data-mi="' + i + '">' +
    inner + '<span class="tg-meta"><time>' + esc(m.time) + '</time>' + checks + '</span></div>';
}

/* Menu contextuel long-press (appui long tactile / clic droit souris) :
 * petit popup deroule a cote de la bulle — Copier / Partager. */
function openMsgMenu(root, bubble, peer) {
  const old = qs('#msgmenu', root) || document.getElementById('msgmenu');
  if (old) old.remove();
  const i = Number(bubble.dataset.mi);
  const m = (threadMsgs[peer] || [])[i];
  if (!m) return;
  const menu = document.createElement('div');
  menu.id = 'msgmenu';
  menu.style.cssText = 'position:fixed;z-index:600;min-width:170px;background:#1d1d28;' +
    'border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:6px;' +
    'box-shadow:0 12px 40px rgba(0,0,0,.55)';
  const item = (glyph, label, fn) => {
    const b = document.createElement('button');
    b.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;' +
      'background:none;border:0;color:#fff;font-size:13px;cursor:pointer;border-radius:9px;text-align:left';
    b.innerHTML = '<span style="width:18px;height:18px;display:inline-flex;color:var(--muted);flex:0 0 18px">' + icon(glyph, 'ic18') + '</span>' + label;
    b.addEventListener('click', () => { close(); fn(); });
    menu.appendChild(b);
  };
  const close = () => menu.remove();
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
    const data = { title: 'UQ Chat', text: m.txt || (m.image ? 'Photo' : 'Message vocal') };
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
  setTimeout(() => document.addEventListener('pointerdown', close, { once: true }), 0);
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
    '<div id="recbar" style="display:none;position:absolute;left:0;right:0;bottom:calc(76px + env(safe-area-inset-bottom,0px));padding:10px 14px;background:rgba(20,20,28,.96);border-top:1px solid var(--line2);align-items:center;gap:10px">' +
      '<span style="width:10px;height:10px;border-radius:50%;background:#ef4444;animation:blink 1s infinite"></span>' +
      '<b id="rectime" style="color:#fff;font-size:13px">0:00</b>' +
      '<span class="tiny" style="flex:1">Enregistrement…</span>' +
      '<button class="btn ghost" id="reccancel" style="padding:6px 12px;font-size:11px">✕</button>' +
      '<button class="btn" id="recsend" style="padding:6px 14px;font-size:11px;background:#ef4444">Envoyer</button>' +
    '</div>' +
    '<div class="composer">' +
      '<div class="stk">' +
        ['👍🏽', '🔥', '🙏🏽', '😄', '💜', '🤝'].map((e) =>
          '<button data-sticker="' + e + '" aria-label="Sticker ' + e + '">' + e + '</button>').join('') +
      '</div>' +
      '<div class="cbar">' +
        '<button class="send" id="photo" aria-label="Photo" style="background:rgba(255,255,255,.08);border:1px solid var(--line2)">' + icon('image') + '</button>' +
        '<input class="inp" id="msg" placeholder="Écrire un message…" autocomplete="off"/>' +
        '<button class="send" id="mic" aria-label="Message vocal" style="background:rgba(255,255,255,.08);border:1px solid var(--line2)">' + icon('mic') + '</button>' +
        '<button class="send" id="send" aria-label="Envoyer">' + icon('send') + '</button>' +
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
      if (peerPrivate(t) && !unlockedPeers.has(peerId)) {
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
  const paint = () => {
    const msgs = threadMsgs[peer] || [];
    if (box) {
      box.innerHTML = msgs.map((m, i) => msgHtml(m, i)).join('');
      box.scrollTop = box.scrollHeight;
    }
  };

  /* Conversation « prive » verrouillee : on affiche le film mais on
   * n'ouvre le fil qu'apres verification du code (ou biometrie). */
  loadContacts().then(() => {
    const t = contactsCache.find((x) => x.peer === peer);
    if (peerPrivate(t) && !unlockedPeers.has(peer)) {
      showPeerLock(root, peer, () => back('/chat'));
      return;
    }
    loadThread(peer).then(() => {
      paint();
      if (!pendingCipherState[peer]) chatV2Read({ user_id: me, peer_id: peer }).catch(() => {});
    });
  });

  /* Appui long sur une bulle → menu deroulant (mobile) ;
   * clic droit → meme menu (bureau). */
  if (box) {
    let lpTimer = null, lpFired = false;
    const cancelLp = () => { clearTimeout(lpTimer); lpTimer = null; };
    box.addEventListener('touchstart', (e) => {
      const b = e.target.closest('.tg-msg');
      if (!b) return;
      lpFired = false;
      lpTimer = setTimeout(() => { lpFired = true; openMsgMenu(root, b, peer); }, 550);
    }, { passive: true });
    box.addEventListener('touchmove', cancelLp, { passive: true });
    box.addEventListener('touchend', () => { if (!lpFired) cancelLp(); }, { passive: true });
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
  qs('[data-chatmenu]', root)?.addEventListener('click', (e) => {
    if (!menu || !menuPanel) return;
    const acts = qs('#chatmenu-acts', root);
    const cats = qs('#chatmenu-cats', root);
    if (acts) acts.style.display = '';
    if (cats) cats.style.display = 'none';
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
    if (acts) acts.style.display = '';
    if (cats) cats.style.display = 'none';
  });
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
  const send = async (payload) => {
    if (!me || !peer) return;
    const plain = {
      t: payload.content || '',
      i: payload.image || null,
      a: payload.audio || null,
      s: !!payload.sticker || undefined,
    };
    try {
      const enc = await encPayload(peer, plain);
      if (!enc) throw new Error('Chiffrement impossible : clé publique du destinataire introuvable. Message non envoyé.');
      const body = { recipient: peer, content: enc };
      await chatV2Send(body);
      loadThread(peer).then(paint);
      loadContacts(true);
    } catch (e) {
      /* Envoi refuse (quota inconnu, invitation requise...) : le message
       * avait ete affiche localement — on le retire pour ne pas laisser
       * croire qu'il est parti. */
      const arr = threadMsgs[peer];
      if (arr && arr.length) {
        const last = arr[arr.length - 1];
        if (last.me && (Date.now() / 1000 - (last.ts || 0)) < 20) {
          arr.pop();
          saveThread(peer, arr);
          paint();
        }
      }
      toast(e && e.message ? e.message : 'Envoi impossible');
    }
  };

  const pushLocal = (m) => {
    const now = Date.now() / 1000;
    const arr = (threadMsgs[peer] = threadMsgs[peer] || []);
    /* ts en secondes entieres — comme le timestamp serveur : la cle de
     * dedoublonnage coincide des l'envoi, pas de doublon local+serveur. */
    arr.push({ ...m, me: true, time: fmtTime(now), ts: Math.floor(now) });
    saveThread(peer, arr.slice(-300));
    paint();
  };

  /* Texte + stickers */
  const sendText = (txt, sticker) => {
    const v = (txt || '').trim();
    if (!v) return;
    pushLocal({ txt: v, sticker: !!sticker });
    const inp = qs('#msg', root);
    if (inp) inp.value = '';
    send({ content: v, sticker: !!sticker });
  };
  qs('#send', root)?.addEventListener('click', () => sendText(qs('#msg', root).value));
  qs('#msg', root)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendText(e.currentTarget.value); });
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
      pushLocal({ image: dataUrl });
      send({ image: dataUrl });
    } catch {
      toast('Photo illisible');
    }
  });

  /* Message vocal : appui = enregistrement, relâché = envoi */
  const micBtn = qs('#mic', root);
  const recbar = qs('#recbar', root);
  let mediaStream = null;
  let recStart = 0;
  let recTimer = null;
  const MAX_REC_MS = 120000; // 2 minutes max

  const stopRecUI = () => {
    if (recbar) recbar.style.display = 'none';
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    if (micBtn) { micBtn.style.background = 'rgba(255,255,255,.08)'; micBtn.innerHTML = icon('mic'); }
  };

  micBtn?.addEventListener('click', async () => {
    if (mediaStream) { // déjà en cours → arrêter et envoyer
      try { mediaStream.getTracks().forEach((t) => t.stop()); } catch {}
      mediaStream = null;
      stopRecUI();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('Micro non disponible sur cet appareil');
      return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast('Autorise le micro pour envoyer des vocaux');
      return;
    }
    recStart = Date.now();
    if (recbar) recbar.style.display = 'flex';
    if (micBtn) { micBtn.style.background = 'rgba(239,68,68,.25)'; micBtn.innerHTML = '■'; }
    const tick = () => {
      const el = qs('#rectime', root);
      const s = Math.floor((Date.now() - recStart) / 1000);
      if (el) el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s * 1000 >= MAX_REC_MS) finishRec();
    };
    recTimer = setInterval(tick, 500);
    tick();

    // Auto-stop après MAX_REC_MS ou clic sur Envoyer/✕
    window.__uqRecFinish = finishRec;
    async function finishRec() {
      if (!mediaStream) return;
      const stream = mediaStream;
      mediaStream = null;
      stopRecUI();
      try {
        const dataUrl = await recorderToDataUrl(stream, 50);
        pushLocal({ audio: dataUrl });
        send({ audio: dataUrl });
      } catch {
        toast('Enregistrement vocal impossible');
      }
    }
  });

  qs('#recsend', root)?.addEventListener('click', () => { if (window.__uqRecFinish) window.__uqRecFinish(); });
  qs('#reccancel', root)?.addEventListener('click', () => {
    if (mediaStream) { try { mediaStream.getTracks().forEach((t) => t.stop()); } catch {} mediaStream = null; }
    stopRecUI();
  });
}
