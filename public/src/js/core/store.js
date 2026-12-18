import { LISTINGS, THREADS, NOTIFS } from '../data/seed.js';
import { hasSession } from './api.js?v=9';

const KEY = 'uq.frontend.v1';

export const SHOP_TYPES = [
  { id: 'entreprise', label: 'Entreprise', emoji: '🏢', g: ['#213a5c', '#0b0a16'] },
  { id: 'eglise', label: 'Église', emoji: '⛪', g: ['#3d2f63', '#0b0a16'] },
  { id: 'atelier', label: 'Atelier', emoji: '🧵', g: ['#4a1d3a', '#0b0a16'] },
  { id: 'aeroport', label: 'Aéroport', emoji: '✈️', g: ['#163a4a', '#0b0a16'] },
  { id: 'port', label: 'Port', emoji: '⚓', g: ['#123a44', '#0b0a16'] },
  { id: 'parking', label: 'Parking', emoji: '🅿️', g: ['#2f3340', '#0b0a16'] },
  { id: 'hopital', label: 'Hôpital', emoji: '🏥', g: ['#123f3a', '#0b0a16'] },
  { id: 'pharmacie', label: 'Pharmacie', emoji: '💊', g: ['#1d3a2c', '#0b0a16'] },
  { id: 'ecole', label: 'École', emoji: '🎓', g: ['#3a3316', '#0b0a16'] },
  { id: 'resto', label: 'Restaurant', emoji: '🍲', g: ['#4a2a14', '#0b0a16'] },
  { id: 'boutique', label: 'Boutique', emoji: '🛍️', g: ['#3b2a63', '#0b0a16'] },
  { id: 'autre', label: 'Autre activité', emoji: '✨', g: ['#1d2b3a', '#0b0a16'] }
];
export const DEFAULT_MENU = [
  { id: 'home', label: 'Accueil' },
  { id: 'items', label: 'Boutique' },
  { id: 'pages', label: 'Pages' },
  { id: 'contact', label: 'Contact' }
];

function demoShop() {
  return {
    id: 'S-demo', slug: 'atelier-kalemie', name: 'Atelier Kalémie', type: 'atelier',
    emoji: '🧵', gradient: ['#4a1d3a', '#0b0a16'],
    tagline: 'Couture, retouches et uniformes — Kalemie',
    about: 'Depuis 2019, l’Atelier Kalémie habille les familles, les écoles et les équipes de la ville. Retouches le jour même, uniformes sur mesure, broderie.',
    cover: { kind: 'video', poster: '', duration: 38, src: '' },
    items: [],
    cards: [
      { e: '🧵', t: 'Retouches express', p: 'à partir de 2,00 $' },
      { e: '👔', t: 'Uniformes sur mesure', p: '12,00 $' },
      { e: '🪡', t: 'Broderie de logo', p: '6,00 $' }
    ],
    pages: [
      { id: 'p1', title: 'Nos réalisations', body: 'Uniformes de l’école Saint-Joseph, tenues de la chorale Bethel, polos de l’équipe de football de Katindo.' },
      { id: 'p2', title: 'Commander', body: 'Passe à l’atelier avec ton tissu, ou envoie tes mesures dans le chat. Délai moyen : 48 h.' }
    ],
    menu: DEFAULT_MENU.map((m) => ({ ...m })),
    place: 'Kalemie / Kichanga', hours: 'Lun–Sam · 8h–18h', phone: '+243 97 000 0000',
    live: { on: true, viewers: 248, allowComments: true, title: 'Coupe et retouches en direct' },
    demo: true, createdAt: Date.now()
  };
}

/* Wallet vide — utilise quand aucune session JWT n'existe :
 * sans token, le wallet ne doit RIEN laisser en local
 * (soldes, historique, code offline sont purges a l'ecriture). */
function emptyWallet() {
  return {
    usd: 0, cdf: 0, borb: 0, history: [],
    offline: { actif: false, plafond: 20, code: '', queue: [] }
  };
}

function initial() {
  return {
    pin: '2405',
    prefs: { theme: 'auto', devise: 'USD', animations: true },
    wallet: {
      usd: 1050.86, cdf: 3250000, borb: 12481,
      offline: { actif: false, plafond: 20, code: '1234', queue: [] },
      history: [
        { t: 'Séquestre libéré · L-1003', a: '+14,25 $', w: 'il y a 1 h' },
        { t: 'Conversion USD → CDF', a: '−20,00 $', w: 'hier' },
        { t: 'Dépôt Mobile Money', a: '+50,00 $', w: 'lun.' },
        { t: 'Achat BORB (Trading)', a: '−4,23 $', w: 'lun.' }
      ]
    },
    likes: {},
    follows: {},
    watched: {},
    listings: [],
    notifs: NOTIFS.map((n) => ({ ...n })),
    chats: JSON.parse(JSON.stringify(THREADS)),
    monetised: [],
    myShops: [],
    /* Publications en attente de synchronisation serveur (local-first). */
    outbox: [],
    /* Position déclarée au studio (mini ville UQ). */
    geo: null
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial();
    const s = JSON.parse(raw);
    const base = initial();
    const merged = {
      ...base, ...s,
      prefs: { ...base.prefs, ...(s.prefs || {}) },
      wallet: { ...base.wallet, ...(s.wallet || {}), offline: { ...base.wallet.offline, ...((s.wallet || {}).offline || {}) } },
      notifs: Array.isArray(s.notifs) ? s.notifs : base.notifs,
      chats: Array.isArray(s.chats) ? s.chats : base.chats
    };
    /* Sans JWT : le wallet stocke localement est ignore — le serveur
     * fait foi et le local se re-remplira apres verification. */
    if (!hasSession()) merged.wallet = emptyWallet();
    return merged;
  } catch {
    return initial();
  }
}

export const state = load();

export function save() {
  try {
    /* Regle wallet : les donnees wallet ne sont persistees QUE si un
     * JWT est present. Sans session, on ecrit un etat sanitisé —
     * le wallet ne vit pas en local sans verification serveur. */
    const persist = hasSession() ? state : { ...state, wallet: emptyWallet() };
    localStorage.setItem(KEY, JSON.stringify(persist));
  } catch {}
}

export function set(mut) {
  mut(state);
  save();
}

export function resetAll() {
  try { localStorage.removeItem(KEY); sessionStorage.removeItem('uq.stack.v1'); } catch {}
  location.hash = '/feed';
  location.reload();
}

import { isLive } from './lifecycle.js';

export function allListings() {
  return [...state.listings, ...LISTINGS];
}

/* Annonces MES PUBLIE : celles encore dans le flux (48 h, lifecycle.js). */
export function liveListings(now = Date.now()) {
  return state.listings.filter((l) => isLive(l, now));
}

/* Annonces sorties du flux mais pas vendues (veille / expires / offline). */
export function dormantListings(now = Date.now()) {
  return state.listings.filter((l) => l.status !== 'sold' && !isLive(l, now));
}

export function listing(id) {
  return allListings().find((l) => l.id === id);
}

export function addListing(l) {
  state.listings.unshift(l);
  save();
}

export function toggleLike(id) {
  state.likes[id] = !state.likes[id];
  save();
  return state.likes[id];
}

export function toggleFollow(id) {
  state.follows[id] = !state.follows[id];
  save();
  return state.follows[id];
}

/* --- boutiques personnelles --- */
export function myShops() {
  /* La boutique « démo » des anciennes versions n'est plus distribuée. */
  const list = Array.isArray(state.myShops) ? state.myShops : (state.myShops = []);
  return list.filter((s) => !s.demo);
}

export function findMyShop(key) {
  if (!key) return null;
  return myShops().find((s) => s.slug === key || s.id === key) || null;
}

export function shopSlug(name) {
  const base = String(name || 'boutique').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'boutique';
  let slug = base;
  let n = 2;
  while (myShops().some((s) => s.slug === slug)) { slug = base + '-' + n; n++; }
  return slug;
}

export function upsertMyShop(shop) {
  const list = myShops();
  const i = list.findIndex((s) => s.id === shop.id);
  if (i >= 0) list[i] = shop;
  else {
    if (list.length >= 3) return { ok: false, error: '3 boutiques maximum' };
    list.push(shop);
  }
  save();
  return { ok: true, shop };
}

export function removeMyShop(id) {
  state.myShops = myShops().filter((s) => s.id !== id);
  save();
}

export function unreadChats() {
  return state.chats.reduce((n, t) => n + (t.unread || 0), 0);
}

export function unreadNotifs() {
  return state.notifs.filter((n) => n.unread).length;
}

export function markNotifsRead() {
  state.notifs.forEach((n) => { n.unread = false; });
  save();
}

/* --- coffre --- */
let vaultUntil = 0;
export function unlockVault() { vaultUntil = Date.now() + 5 * 60 * 1000; }
export function lockVault() { vaultUntil = 0; }
export function vaultOpen() { return Date.now() < vaultUntil; }

export function pinOk(code) {
  const c = String(code || '');
  return c.length >= 4 && c.length <= 6 && c === String(state.pin);
}

export function setPin(next) {
  const c = String(next || '');
  if (c.length < 4 || c.length > 6 || !/^\d+$/.test(c)) return { ok: false, error: 'PIN de 4 à 6 chiffres requis' };
  state.pin = c;
  save();
  return { ok: true };
}

/* --- argent ---
 * Taux USD→CDF : UNIQUEMENT la valeur live (/api/rates/live via
 * api.liveRate → setRate). Aucun taux codé en dur — un taux inventé
 * fait perdre de l'argent réel. RATE=0 tant qu'aucun taux live n'a
 * été observé : les conversions refusent alors honnetement. */
export let RATE = 0;
export function setRate(v) {
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) RATE = n;
}

export function fmtUsd(n) {
  return '$' + Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function fmtFc(n) {
  return Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' FC';
}

export function convertToCdf(amount) {
  if (!(RATE > 0)) return { ok: false, error: 'Taux CDF indisponible — connexion requise' };
  const fee = amount * 0.006;
  if (amount + fee > state.wallet.usd) return { ok: false, error: 'Solde USD insuffisant' };
  state.wallet.usd -= amount + fee;
  state.wallet.cdf += Math.round(amount * RATE);
  state.wallet.history.unshift({ t: 'Conversion USD → CDF', a: '−' + fmtUsd(amount), w: 'à l’instant' });
  save();
  return { ok: true, fee, got: Math.round(amount * RATE) };
}

export function sendMoney(kind, to, amount) {
  const bal = kind === 'USD' ? state.wallet.usd : state.wallet.cdf;
  if (!to || !to.startsWith('uq@')) return { ok: false, error: 'Destinataire invalide' };
  if (!(amount > 0)) return { ok: false, error: 'Montant invalide' };
  if (amount > bal) return { ok: false, error: 'Solde insuffisant' };
  if (kind === 'USD') state.wallet.usd -= amount; else state.wallet.cdf -= amount;
  state.wallet.history.unshift({ t: 'Envoi à ' + to, a: '−' + (kind === 'USD' ? fmtUsd(amount) : fmtFc(amount)), w: 'à l’instant' });
  save();
  return { ok: true };
}

/* ==================== PROFILS LOCAUX (miroir local-first) ====================
 * Regle : les infos IMPORTANTES (stats, KYC, profil public, photo) vivent
 * sur le serveur et sont MIRROREES ici pour affichage instantane et
 * hors-ligne. Les infos non critiques (categorie chat, cle E2E, dernier
 * message, blocage) restent purement locales — jamais renvoyees.
 * Cle = numero UQ du membre (canonique). */

const PKEY = 'uq.profiles.v1';

function profilesAll() {
  try { return JSON.parse(localStorage.getItem(PKEY) || '{}') || {}; }
  catch { return {}; }
}
function profilesWrite(map) {
  try { localStorage.setItem(PKEY, JSON.stringify(map)); } catch {}
}

/* Enregistre/cumule un instantane de profil. `pub` = champs publics
 * venus de /api/profile/stats (optionnel). */
export function profileSave(uq, fields) {
  const key = String(uq || '').trim().toUpperCase();
  if (!key || key === 'undefined') return;
  const map = profilesAll();
  const old = map[key] || {};
  map[key] = { ...old, ...fields, uq: key, ts: Date.now() };
  profilesWrite(map);
}

/* Retrouve un profil par UQ ou par pseudo (insensible a la casse). */
export function profileGet(id) {
  const map = profilesAll();
  const k = String(id || '').trim();
  if (!k) return null;
  const up = k.toUpperCase();
  if (map[up]) return map[up];
  const lk = k.toLowerCase().replace(/^uq@/, '');
  for (const p of Object.values(map)) {
    if (String(p.pseudo || '').toLowerCase() === lk ||
        String(p.uq_pseudo || '').toLowerCase() === lk) return p;
  }
  return null;
}

/* Instantane du PROPPE profil (serveur fait foi, local = repli). */
const ME_KEY = 'uq.me.v1';
export function meCacheSave(d) {
  try { localStorage.setItem(ME_KEY, JSON.stringify({ ...d, ts: Date.now() })); } catch {}
}
export function meCacheGet() {
  try { return JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch { return null; }
}

export function receiveMoney(kind, amount) {
  if (!(amount > 0)) return { ok: false, error: 'Montant invalide' };
  if (kind === 'USD') state.wallet.usd += amount; else state.wallet.cdf += amount;
  state.wallet.history.unshift({ t: 'Réception', a: '+' + (kind === 'USD' ? fmtUsd(amount) : fmtFc(amount)), w: 'à l’instant' });
  save();
  return { ok: true };
}