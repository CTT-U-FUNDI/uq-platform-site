import axios, { AxiosError, AxiosInstance } from 'axios';
import { Capacitor } from '@capacitor/core';
import { CapacitorHttp } from '@capacitor/core';

/* Deux bases possibles, même backend : le domaine officiel et le service
 * Render direct. Si l'un expire ou tombe, l'autre prend le relais —
 * l'app reste utilisable avec ou sans nom de domaine. */
const envUrl = (import.meta as any).env?.VITE_API_URL;
/* En dev on veut '' (meme origine → proxy Vite /api → api.uqplatform.com,
 * pas de CORS). L'ancienne expression `a || b ? c : d` evaluait mal la
 * priorite et filtrait le '' : le navigateur appelait onrender.com en
 * direct et se faisait bloquer par CORS (localhost:3000 absent des
 * origines autorisees). On garde '' dans API_BASES pour le failover. */
const PRIMARY_BASE = envUrl || ((import.meta as any).env?.DEV ? '' : 'https://api.uqplatform.com');
/* REEL APP - relais meme-domaine : actif SEULEMENT en local (serveur de test
 * avec relais, port 8893). En ligne, la fonction Firebase n'existe pas encore
 * (plan Blaze requis) : les appels web partent en direct vers
 * https://api.uqplatform.com, puis vers le secours Render.
 * En natif (APK), CapacitorHttp ignore le CORS : bases directes gardees. */
const RELAY_BASE = (import.meta as any).env?.DEV
  ? ''
  : (typeof window !== 'undefined' && window.location?.hostname === '127.0.0.1' && window.location?.port === '8893' ? '/__uq_api' : PRIMARY_BASE);
/* Fallbacables : -jzhh = service live actuel. L’ancien service suspendu
 * (uq-platform-api.onrender.com, 503 permanent) est RETIRÉ : un 503 HTML
 * y était pris pour une « vraie réponse » et bloquait la bascule, d’où
 * l’écran « Souci côté serveur » à la connexion. */
const API_BASES: string[] = Capacitor.isNativePlatform()
  ? [...new Set([PRIMARY_BASE, 'https://uq-platform-api-jzhh.onrender.com'])]
  : [...new Set([RELAY_BASE, PRIMARY_BASE, 'https://uq-platform-api-jzhh.onrender.com'])];
const API_BASE = PRIMARY_BASE;

const isNative = Capacitor.isNativePlatform();

/* ===== HTTP natif : en APK, les requêtes passent par CapacitorHttp =====
 * La WebView (origine https://localhost) est soumise au CORS du serveur ;
 * le bridge natif ne l'est pas — le login refonctionne même si les
 * origines Capacitor manquent dans ALLOWED_ORIGINS. */
async function nativeRequest(opts: {
  url: string; method: string; headers?: Record<string, string>; data?: unknown; params?: Record<string, unknown>;
}): Promise<{ status: number; data: any; headers: Record<string, string> }> {
  let url = opts.url;
  if (opts.params) {
    const qs = new URLSearchParams();
    Object.entries(opts.params).forEach(([k, v]) => { if (v != null) qs.append(k, String(v)); });
    const s = qs.toString();
    if (s) url += (url.includes('?') ? '&' : '?') + s;
  }
  const res = await CapacitorHttp.request({
    url,
    method: (opts.method || 'get').toUpperCase() as any,
    headers: opts.headers || {},
    data: opts.data as any,
  });
  let data = res.data as any;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { /* texte brut */ }
  }
  return { status: res.status, data, headers: (res.headers || {}) as Record<string, string> };
}

/* Bascule automatique : essaie chaque base jusqu'à obtenir une réponse
 * HTTP. Une erreur réseau (domaine mort, timeout) passe à la suivante ;
 * une réponse 4xx/5xx est une vraie réponse et ne bascule pas. */
async function withFailover<T>(call: (base: string) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (const base of API_BASES) {
    try {
      return await call(base);
    } catch (e) {
      lastErr = e;
      // une réponse HTTP reçue = pas de bascule
      if ((e as any)?.response || (e as any)?.status) throw e;
    }
  }
  throw lastErr;
}

export function apiUrl(path: string, base: string = API_BASE): string {
  const fallback = typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
    ? window.location.origin
    : 'https://api.uqplatform.com';
  const b = base || fallback;
  try { return new URL(path, b).toString(); }
  catch { return new URL(path, fallback).toString(); }
}

export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem('uq_token');
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const h: Record<string, string> = {};
  headers.forEach((v, k) => { h[k] = v; });
  const method = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? init.body : init.body;

  if (isNative) {
    return withFailover(async (base) => {
      const r = await nativeRequest({ url: apiUrl(path, base), method, headers: h, data: body });
      return new Response(
        typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? null),
        { status: r.status, headers: { 'Content-Type': 'application/json' } },
      );
    });
  }
  return withFailover(async (base) => {
    const res = await fetch(apiUrl(path, base), { ...init, headers });
    if (!res.ok && res.status >= 500) {
      // 5xx = serveur joignable mais en panne : on essaie l'autre base.
      const err: any = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res;
  });
}

export const api: AxiosInstance = axios.create({
  baseURL: Capacitor.isNativePlatform() ? API_BASE : RELAY_BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 90000, // 90s : cold start Render free tier ~50s
});

/* Adapter axios → CapacitorHttp sur appareil : contourne le CORS de la
 * WebView sans changer une seule ligne des appels existants. */
if (isNative) {
  api.defaults.adapter = async (config: any) => {
    const path = config.url || '';
    const isAbsolute = /^https?:\/\//i.test(path);
    const rawHeaders = config.headers?.toJSON ? config.headers.toJSON() : (config.headers || {});
    const headers: Record<string, string> = {};
    Object.entries(rawHeaders).forEach(([k, v]) => {
      if (v != null && k.toLowerCase() !== 'content-length') headers[k] = String(v);
    });
    const method = config.method || 'get';
    const body = config.data;
    const params = config.params;

    /* URL absolue → une seule base ; URL relative → essai sur chaque base. */
    const bases = isAbsolute ? [''] : API_BASES;
    let lastErr: unknown;
    for (let baseIndex = 0; baseIndex < bases.length; baseIndex += 1) {
      const base = bases[baseIndex];
      let url = path;
      if (!isAbsolute) {
        url = base.replace(/\/$/, '') + (path.startsWith('/') ? path : '/' + path);
      }
      try {
        const r = await nativeRequest({ url, method, headers, data: body, params });
        const response = {
          data: r.data,
          status: r.status,
          statusText: '',
          headers: r.headers,
          config,
          request: {},
        };
        /* 5xx = un serveur qui ne répond pas bien (service suspendu,
         * erreur interne) : on essaie la base suivante. Sans cela, un
         * 503 permanent bloquait le login (« Souci côté serveur »). */
        if (r.status >= 500 && baseIndex < bases.length - 1) {
          continue;
        }
        if (!config.validateStatus || config.validateStatus(r.status)) return response;
        throw Object.assign(new Error(`Request failed with status code ${r.status}`), {
          config,
          response,
          status: r.status,
        });
      } catch (e) {
        lastErr = e;
        /* Une réponse HTTP reçue (4xx/5xx métier) ne bascule pas, SAUF
         * 5xx : le serveur joint est en panne, l’autre base doit prendre
         * le relais. Sans cela, un 503 HTML (service suspendu) restait
         * l’erreur finale affichée à la connexion. */
        const st = (e as any)?.response?.status ?? (e as any)?.status;
        if (((e as any)?.response || (e as any)?.status) && !(typeof st === 'number' && st >= 500)) throw e;
      }
    }
    throw lastErr;
  };
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('uq_token');
  if (token) {
    if (!config.headers) config.headers = {} as any;
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/* Web Axios requests also need the base failover used by apiFetch. On
 * retente sur l’autre base quand la réponse est un 5xx (serveur en
 * panne, service suspendu) OU une erreur réseau — y compris les POST
 * comme le login : sans cela, un 503 HTML ou une origine refusée
 * tombait directement sur l'écran « Souci côté serveur ». */
if (!isNative) {
  api.interceptors.response.use(
    (response) => response,
    (error: unknown) => {
      const axiosError = error as AxiosError;
      const config = axiosError.config;
      if (
        !config ||
        axios.isCancel(error) ||
        /^https?:\/\//i.test(config.url || '')
      ) {
        return Promise.reject(error);
      }
      const st = axiosError.response?.status;
      if (st && st < 500) return Promise.reject(error);

      const currentBaseIndex = API_BASES.indexOf(config.baseURL ?? API_BASE);
      const nextBase = API_BASES[currentBaseIndex + 1];
      if (currentBaseIndex < 0 || !nextBase) return Promise.reject(error);

      return api.request({ ...config, baseURL: nextBase, __uqRetried: true } as any);
    },
  );
}

// ===== Mode hors-ligne : cache lecture seule =====
// Les GET sont mis en cache ; sans reseau on sert le cache (lecture seule,
// aucune operation hors-ligne). Au retour reseau, 'uq:online' est diffuse
// pour que les ecrans rafraichissent + notifications.
const CACHE_PREFIX = 'uq_cache:';
const isOfflineErr = (e: any) => !e?.response; // pas de reponse serveur = reseau

api.interceptors.response.use(
  (res) => {
    try {
      if (res.config.method === 'get' && res.data != null) {
        localStorage.setItem(CACHE_PREFIX + res.config.url, JSON.stringify(res.data));
      }
    } catch { /* quota */ }
    return res;
  },
  (err) => {
    const url = err?.config?.url;
    if (err?.config?.method === 'get' && url && isOfflineErr(err)) {
      try {
        const raw = localStorage.getItem(CACHE_PREFIX + url);
        if (raw != null) {
          // Reponse synthétique : donnees cachees + drapeau offline
          const data = JSON.parse(raw);
          return Promise.resolve({
            ...err.config && { config: err.config },
            data: typeof data === 'object' && data !== null ? { ...data, _offline: true } : { _offline: true, data },
            status: 200,
            statusText: 'OK (cache)',
            headers: {},
            config: err.config,
          });
        }
      } catch { /* cache corrompu */ }
    }
    return Promise.reject(err);
  },
);

// ===== File hors-ligne : POST en attente, rejoues au retour reseau =====
// Regle : JAMAIS d'operation financière hors-ligne. Les POST sont mis en
// file et rejoues tels quels au retour reseau — le serveur re-valide tout
// (solde, escrow, PIN) au moment de l'execution, donc pas de double depense.
const QUEUE_KEY = 'uq_offline_queue';
type QueuedReq = { url: string; method: string; body?: unknown; ts: number };

const lireFile = (): QueuedReq[] => {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; }
};
const ecrireFile = (q: QueuedReq[]) => {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-50))); } catch { /* quota */ }
};

const rejouerFile = async () => {
  const file = lireFile();
  if (!file.length) return;
  const reste: QueuedReq[] = [];
  for (const req of file) {
    try {
      await api.request({ url: req.url, method: req.method, data: req.body });
    } catch {
      reste.push(req); // encore hors-ligne ou erreur reseau -> on garde
    }
  }
  ecrireFile(reste);
  if (reste.length < file.length) {
    window.dispatchEvent(new CustomEvent('uq:queue-synced', { detail: { restants: reste.length } }));
  }
};

api.interceptors.request.use((config) => {
  // Hors-ligne detecte : les POST sont mis en file au lieu d'echouer.
  if (!navigator.onLine && (config.method === 'post' || config.method === 'put' || config.method === 'delete')) {
    const q = lireFile();
    q.push({
      url: config.url || '',
      method: (config.method || 'post').toUpperCase(),
      body: config.data,
      ts: Date.now(),
    });
    ecrireFile(q);
    // Annule la requete : l'appelant recoit une erreur reseau normale,
    // l'UI peut afficher "en attente de synchronisation".
    return Promise.reject(Object.assign(new Error('Hors ligne — requête mise en file'), { __uqQueued: true }));
  }
  return config;
});

// Retour reseau -> rejouer la file puis recharger les donnees
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void rejouerFile().then(() => window.dispatchEvent(new CustomEvent('uq:online')));
  });
  window.addEventListener('offline', () => {
    window.dispatchEvent(new CustomEvent('uq:offline'));
  });
}

export function hasToken(): boolean { return Boolean(localStorage.getItem('uq_token')); }
export function getToken(): string | null { return localStorage.getItem('uq_token'); }

export function forceLogout(): void {
  ['uq_token','uq_number','uq_email','uq_pseudo','uq_name','uq_account'].forEach(k => localStorage.removeItem(k));
  // Wallet local : sans JWT il ne doit plus rien rester sur l'appareil.
  Object.keys(localStorage)
    .filter((k) => k.startsWith('uq_wallet_'))
    .forEach((k) => localStorage.removeItem(k));
  localStorage.setItem('uq_current_screen', 'login');
  window.location.reload();
}

export async function checkTokenValidity(): Promise<boolean> {
  if (!getToken()) return false;
  try { await api.get('/api/account/me'); return true; } catch { return false; }
}

export async function loginGuardian(number: string, email: string, password: string) {
  const r = await api.post('/api/guardian/login', { number, email, password });
  return r.data;
}
export async function loginUser(data: { number: string }) {
  const r = await api.post('/api/secure/step1', { uq_number: data.number });
  return r.data;
}
export async function logout() {
  const r = await api.post('/api/logout');
  return r.data;
}
export async function createAccount() {
  const r = await api.post('/api/account/create');
  return r.data;
}
export async function getBalance(accountId: string) {
  const r = await api.get(`/api/borb/balance/${accountId}`);
  return r.data;
}
export async function getWalletInfo(accountId: string) {
  const r = await api.get(`/api/account/wallets/${encodeURIComponent(accountId)}`);
  return r.data;
}
export async function getTransactions(accountId: string) {
  const r = await api.get(`/api/borb/transactions/${accountId}`);
  return r.data;
}
export async function getCases() {
  const r = await api.get('/api/cases/stats');
  return r.data;
}
export async function getDistribution() {
  const r = await api.get('/api/distribution/stats');
  return r.data;
}
export async function getShops() {
  const r = await api.get('/api/zando/items');
  return r.data;
}
export async function startPlayer(data?: { itemId?: string }) {
  const r = await api.post('/api/player/start', data || {});
  return r.data;
}
export async function stopPlayer() {
  const r = await api.post('/api/player/stop');
  return r.data;
}
export async function getPlayerStats() {
  const r = await api.get('/api/player/status');
  return r.data;
}
export async function createZandoItem(data: any) {
  const r = await api.post('/api/zando/item/create', data);
  return r.data;
}
export async function getZandoItems() {
  const r = await api.get('/api/zando/items');
  return r.data;
}
export async function getZandoItem(id: string) {
  const r = await api.get(`/api/zando/item/${id}`);
  return r.data;
}
export async function getStudioTypes() {
  const r = await api.get('/api/studio/types');
  return r.data;
}
export async function getStudioSuggest() {
  const r = await api.get('/api/studio/suggest');
  return r.data;
}
export async function getBorbSupply() {
  const r = await api.get('/api/blockchain/supply');
  return r.data;
}
export async function getCasesStats() {
  const r = await api.get('/api/cases/stats');
  return r.data;
}
export async function getUbiInfo() {
  const r = await api.get('/api/ubi/info');
  return r.data;
}
export async function claimUbi() {
  const r = await api.post('/api/ubi/claim');
  return r.data;
}
export async function getSecurityStatus() {
  const r = await api.get('/api/security/status');
  return r.data;
}
export async function getPeers() {
  const r = await api.get('/api/network/peers');
  return r.data;
}
export async function getNetworkStatus() {
  const r = await api.get('/api/network/status');
  return r.data;
}
export async function chatStatus() {
  const r = await api.get('/api/chat/status');
  return r.data;
}
export async function chatSend(data: { to: string; content: string }) {
  const r = await api.post('/api/chat/send', data);
  return r.data;
}
export async function chatConversation(data: { with: string }) {
  const r = await api.post('/api/chat/conversation', data);
  return r.data;
}
export async function vaultStatus() {
  const r = await api.get('/api/vault/status');
  return r.data;
}
export async function vaultSplit(data: any) {
  const r = await api.post('/api/vault/split', data);
  return r.data;
}
export async function vaultCombine(data: any) {
  const r = await api.post('/api/vault/combine', data);
  return r.data;
}
export async function dataMarket() {
  const r = await api.get('/api/data/market');
  return r.data;
}
export async function dataPublish(data: any) {
  const r = await api.post('/api/data/publish', data);
  return r.data;
}
export async function dataPurchase(data: any) {
  const r = await api.post('/api/data/purchase', data);
  return r.data;
}

export default api;
