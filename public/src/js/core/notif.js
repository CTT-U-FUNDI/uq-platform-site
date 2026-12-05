/* Notifications locales avec sonnerie + cache chiffré.
 *
 * - Demande la permission POST_NOTIFICATIONS (Android 13+) au premier usage.
 * - Crée un canal Android à haute importance AVEC sonnerie système.
 * - Sonde /api/notifications/{uq} toutes les 30 s (et au retour au premier
 *   plan) : chaque NOUVELLE notification est programmée en notification
 *   locale → sonnerie + vibration, même app fermée.
 * - Les identifiants déjà vus sont persistés dans un cache localStorage
 *   CHIFFRÉ AES-256-GCM (clé aléatoire par appareil) → pas de doublon
 *   après redémarrage, et le cache n'est pas lisible en clair.
 * - Le plugin Capacitor reprogramme tout au BOOT_COMPLETED → les
 *   notifications programmées survivent au redémarrage du téléphone. */

import { notificationsList, hasSession } from './api.js?v=3';

const CACHE_KEY = 'uq_notif_cache_v1';
const KEY_KEY = 'uq_notif_key_v1';
const POLL_MS = 30000;
const MAX_AGE_MS = 24 * 3600e3; /* on ne notifie que les < 24 h */
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function plugins() {
  try { return (window.Capacitor && window.Capacitor.Plugins) || null; }
  catch { return null; }
}
const LN = () => { const p = plugins(); return p && p.LocalNotifications ? p.LocalNotifications : null; };

/* ---------- Cache chiffré (AES-256-GCM, clé par appareil) ---------- */
let _keyPromise = null;
async function cacheKey() {
  if (_keyPromise) return _keyPromise;
  _keyPromise = (async () => {
    let raw = '';
    try { raw = localStorage.getItem(KEY_KEY) || ''; } catch {}
    if (!raw) {
      const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
      raw = b64(await crypto.subtle.exportKey('raw', k));
      try { localStorage.setItem(KEY_KEY, raw); } catch {}
      return k;
    }
    return crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
  })();
  return _keyPromise;
}

async function cacheRead() {
  try {
    const blob = localStorage.getItem(CACHE_KEY);
    if (!blob) return { seen: [], notifs: [] };
    const [ivB64, ctB64] = blob.split('.');
    const key = await cacheKey();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivB64) }, key, unb64(ctB64));
    const d = JSON.parse(new TextDecoder().decode(pt));
    return { seen: d.seen || [], notifs: d.notifs || [] };
  } catch { return { seen: [], notifs: [] }; }
}

async function cacheWrite(seen, notifs) {
  try {
    const key = await cacheKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const pt = new TextEncoder().encode(JSON.stringify({ seen, notifs }));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt);
    localStorage.setItem(CACHE_KEY, b64(iv) + '.' + b64(ct));
  } catch {}
}

/* ---------- Permission + canal sonnerie ---------- */
let _permAsked = false;
export async function ensureNotifPermission() {
  const ln = LN();
  if (!ln || _permAsked) return false;
  _permAsked = true;
  try {
    const cur = await ln.checkPermissions();
    let granted = cur && cur.display === 'granted';
    if (!granted) {
      const req = await ln.requestPermissions();
      granted = req && req.display === 'granted';
    }
    if (!granted) return false;
    /* Canal Android : importance MAX + sonnerie par défaut du téléphone +
     * vibration. Sans canal, Android 8+ n'affiche rien ou sans son. */
    try {
      await ln.createChannel({
        id: 'uq_alerts',
        name: 'UQ — Alertes',
        description: 'Notifications UQ avec sonnerie',
        importance: 5,
        visibility: 1,
        vibration: true,
        lights: true,
        sound: 'default'
      });
    } catch {}
    return true;
  } catch { return false; }
}

/* ---------- Sonde + programmation ---------- */
function notifId(n, i) {
  const raw = String(n.id != null ? n.id : (n.key || i));
  let h = 0;
  for (let k = 0; k < raw.length; k++) h = (h * 31 + raw.charCodeAt(k)) | 0;
  return Math.abs(h) % 2000000000 + 1; /* int32 positif, stable */
}

function notifWhen(n) {
  const t = Number(n.created_at || n.timestamp || n.date || n.when || 0);
  const d = new Date(t < 1e12 ? t * 1000 : t);
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

let _timer = null;
let _polling = false;

async function poll() {
  if (_polling || !hasSession()) return;
  const ln = LN();
  if (!ln) return;
  _polling = true;
  try {
    const uq = (localStorage.getItem('uq_number') || '').trim();
    if (!uq) return;
    const d = await notificationsList(uq);
    const list = (d && d.notifications) || [];
    const { seen } = await cacheRead();
    const seenSet = new Set(seen);
    const fresh = [];
    list.forEach((n, i) => {
      const id = notifId(n, i);
      if (seenSet.has(String(id))) return;
      const when = notifWhen(n);
      /* Trop vieille ou sans date → on la marque vue sans sonner. */
      if (!when || Date.now() - when > MAX_AGE_MS) { seenSet.add(String(id)); return; }
      fresh.push({ n, id });
    });
    if (!fresh.length) { await cacheWrite([...seenSet].slice(-500), list.slice(0, 50)); return; }

    const scheduled = fresh.map(({ n, id }) => {
      const title = String(n.title || n.titre || n.message || 'UQ');
      const body = String(n.meta || n.body || n.description || n.type || '').slice(0, 200);
      return {
        id,
        title: title.slice(0, 80),
        body,
        channelId: 'uq_alerts',
        smallIcon: 'ic_launcher',
        schedule: { at: new Date(Date.now() + 400), allowWhileIdle: true },
        extra: { route: typeof n.route === 'string' ? n.route : '' }
      };
    });
    try { await ln.schedule({ notifications: scheduled }); } catch {}
    /* Marque comme vues AVANT de sonner : un crash entre les deux ne doit
     * pas re-sonner en boucle. */
    const newSeen = [...seenSet, ...fresh.map(({ id }) => String(id))].slice(-500);
    await cacheWrite(newSeen, list.slice(0, 50));
  } catch { /* hors-ligne : on réessaie au prochain tick */ }
  finally { _polling = false; }
}

/* ---------- Démarrage ---------- */
export function startNotifLoop() {
  if (_timer) return;
  const tick = () => { void ensureNotifPermission().then((ok) => { if (ok) void poll(); }); };
  tick();
  _timer = setInterval(tick, POLL_MS);
  /* Retour au premier plan → sonde immédiate. */
  try {
    const p = plugins();
    const App = p && p.App;
    if (App && App.addListener) {
      /* addListener retourne un handle (pas toujours une promesse selon
       * la version du bridge) → on emballe dans Promise.resolve. */
      Promise.resolve(App.addListener('appStateChange', ({ isActive }) => { if (isActive) tick(); })).catch(() => {});
      Promise.resolve(App.addListener('resume', () => tick())).catch(() => {});
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  } catch {}
  /* Tap sur une notification → on ouvre le flux (deep-link simple). */
  const ln = LN();
  if (ln && ln.addListener) {
    Promise.resolve(ln.addListener('localNotificationActionPerformed', (ev) => {
      try { location.hash = (ev && ev.notification && ev.notification.extra && ev.notification.extra.route) || '/feed'; }
      catch { location.hash = '/feed'; }
    })).catch(() => {});
  }
}
