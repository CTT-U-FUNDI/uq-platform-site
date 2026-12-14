import { start, current, subscribe } from './core/router.js';
import { state, unreadChats, unreadNotifs } from './core/store.js?v=2';
import { icon, filled, qs } from './core/dom.js?v=3';
import { closeAll } from './ui/kit.js';
import { applyTheme, watchTheme } from './core/theme.js';
import * as feed from './screens/feed.js?v=4';
import * as shop from './screens/boutique/index.js?v=1';
import * as listing from './screens/listing.js';
import * as explorer from './screens/explorer.js';
import * as wallet from './screens/wallet.js?v=12';
import * as chat from './screens/chat2.js?v=14';
import * as profile from './screens/profile.js';
import * as studio from './screens/studio.js';
import * as settings from './screens/settings.js?v=3';
import * as activity from './screens/activity.js';
import * as me from './screens/me.js';
import * as network from './screens/network.js';
import * as entreprise from './screens/entreprise.js';
import * as profileEdit from './screens/profileEdit.js';
import * as uprofile from './screens/uprofile.js';
import * as myshop from './screens/myshop.js';
import * as mail from './screens/mail.js?v=1';
import * as shops from './screens/shops.js';
import * as shopstudio from './screens/shopstudio.js';
import * as kyc from './screens/kyc.js?v=5';
import { hasSession, clearSession } from './core/api.js?v=10';
import { secureNatif } from './core/native.js';
import { refresh as refreshRemote, startOutboxWorker } from './core/remote.js';
import { startRateEngine } from './core/rates.js?v=2';
import { startServerWatch } from './core/watchdog.js?v=1';
import { startNotifLoop } from './core/notif.js';

const TABS = [
  { id: 'feed', path: '/feed', label: 'Zando', icon: 'cart' },
  { id: 'explorer', path: '/explorer', label: 'Explorer', icon: 'grid' },
  { id: 'studio', path: '/studio', label: 'Publier', pen: true },
  { id: 'chat', path: '/chat', label: 'Chat', icon: 'chat' },
  { id: 'profile', path: '/profile', label: 'Profil', avatar: true }
];

let plusTapCount = 0;
let plusTapTimer = null;

function openSoloSale() {
  if (current().path !== '/studio') {
    studio.startNew();
    location.hash = '/studio';
  } else {
    window.__uqRender?.();
  }
}

function openShopCreator() {
  if (current().path !== '/create-shop') {
    shopstudio.startNew();
    location.hash = '/create-shop';
  } else {
    window.__uqRender?.();
  }
}

function handlePlusGesture(event) {
  if (event.detail === 0) {
    window.clearTimeout(plusTapTimer);
    plusTapCount = 0;
    openSoloSale();
    return;
  }
  plusTapCount++;
  window.clearTimeout(plusTapTimer);
  plusTapTimer = window.setTimeout(() => {
    const taps = plusTapCount;
    plusTapCount = 0;
    plusTapTimer = null;
    if (taps >= 3) {
      openShopCreator();
    } else if (taps === 2) {
      openSoloSale();
    } else if (taps === 1) {
      location.hash = '/feed';
      void refreshRemote(true).then(() => window.__uqRender?.());
    }
  }, 350);
}

function activeTab(path) {
  if (path === '/explorer') return 'explorer';
  if (path === '/feed' || path.indexOf('/listing/') === 0 || path.indexOf('/b/') === 0) return 'feed';
  if (path === '/studio') return 'studio';
  if (path.indexOf('/s/') === 0) return 'feed';
  if (path.indexOf('/create-shop') === 0) return 'profile';
  if (path.indexOf('/chat') === 0) return 'chat';
  return 'profile';
}

function paintTabs(path) {
  const nav = qs('#tabs');
  const active = activeTab(path);
  const chats = unreadChats();
  nav.innerHTML = TABS.map((t) => {
    const on = t.id === active;
    const head = t.pen
      ? '<span class="plusbtn">' + icon('pen') + '</span>'
      : t.avatar
        ? '<span class="tava">🧑🏽</span>'
        : '<span class="tico">' + (t.id === 'feed' ? icon(t.icon) : filled(t.icon)) + '</span>';
    const label = t.pen
      ? 'Publier : un appui actualise le flux, deux appuis ouvrent une vente solo, trois ouvrent la création de boutique. Au clavier, ouvre le Studio.'
      : t.label;
    return '<button class="tab' + (on ? ' on' : '') + (t.pen ? ' plus' : '') + '" data-tab="' + t.id + '"' +
      ' aria-label="' + label + '"' + (on ? ' aria-current="page"' : '') + '>' +
      head + '<span class="tlab">' + t.label + '</span>' +
      (t.id === 'chat' && chats ? '<span class="unread"></span>' : '') +
      (t.id === 'profile' && unreadNotifs() ? '<span class="unread"></span>' : '') +
    '</button>';
  }).join('');
}

function pick(c) {
  const p = c.path;
  if (p === '/feed') return { mod: feed };
  if (p === '/explorer') return { mod: explorer };
  if (p.indexOf('/listing/') === 0) return { mod: listing };
  if (p.indexOf('/b/') === 0) return { mod: shop };
  if (p.indexOf('/s/') === 0) return { mod: myshop };
  if (p === '/shops') return { mod: shops };
  if (p.indexOf('/create-shop') === 0) return { mod: shopstudio };
  if (p === '/wallet') return { mod: wallet };
  if (p === '/chat' || p.indexOf('/chat/') === 0) return { mod: chat };
  if (p === '/settings') return { mod: settings };
  if (p === '/entreprise') return { mod: entreprise };
  if (p === '/studio') return { mod: studio };
  if (p === '/profile') return { mod: profile };
  if (p === '/profile-edit') return { mod: profileEdit };
  if (p === '/kyc') return { mod: kyc };
  if (p === '/mail') return { mod: mail };
  if (p.indexOf('/mail/message/') === 0) return { mod: mail, kind: 'message' };
  if (p.indexOf('/network/') === 0) return { mod: network };
  if (p === '/notifications') return { mod: activity, kind: 'notifications' };
  if (p.indexOf('/analytics/item/') === 0) return { mod: activity, kind: 'analytics-item' };
  if (p === '/analytics') return { mod: activity, kind: 'analytics' };
  if (p.indexOf('/u/') === 0) return { mod: uprofile };
  if (p.indexOf('/me/') === 0) return { mod: me };
  /* Route inconnue : on ne laisse jamais l'utilisateur sur un ecran vide. */
  return { mod: feed };
}

function render(c) {
  const view = qs('#view');
  /* Changement d'écran réel (route ou query différente) ? Les popovers
   * et feuilles ne se ferment QUE dans ce cas — jamais lors d'un
   * rafraîchissement silencieux de données sur le même écran. */
  const routeChanged = view.dataset.route !== c.raw;
  if (routeChanged || !hasSession()) closeAll();
  /* Garde d'auth : la connexion vit dans l'app React (AuthScreen).
   * Sans session, on y renvoie — pas de second écran de login ici. */
  if (!hasSession()) {
    window.location.replace('/');
    return;
  }
  const { mod, kind } = pick(c);
  /* Anti-capture : ecrans sensibles (coffre, infos perso) — FLAG_SECURE
   * se pose/leve a chaque changement de route, jamais en plein ecran. */
  if (routeChanged) {
    const sensible = c.path === '/wallet' || c.path === '/profile-edit';
    void secureNatif(sensible);
  }
  let html = '';
  if (kind === 'notifications') html = mod.renderNotifs(c);
  else if (kind === 'message') html = mod.renderMessage(c);
  else if (kind === 'analytics-item') html = mod.renderAnalyticsItem(c);
  else if (kind === 'analytics') html = mod.renderAnalytics(c);
  else html = mod.render(c);

  /* Stabilité : si le HTML généré est identique au précédent (même route,
   * mêmes données), on ne touche pas au DOM — l'utilisateur ne voit jamais
   * de flash lié aux rafraîchissements silencieux de l'API. */
  const sig = c.raw + '|' + html.length + '|' + hashStr(html);
  if (view.dataset.sig === sig) {
    paintTabs(c.path);
    return;
  }
  const prevScroll = view.scrollTop;
  view.dataset.sig = sig;
  view.dataset.route = c.raw;

  view.innerHTML = html;
  /* Changement de route → haut de page ; rafraîchissement de données
   * sur la même route → on conserve la position de scroll. */
  view.scrollTop = routeChanged ? 0 : prevScroll;

  if (kind === 'notifications') mod.mountNotifs(view);
  else if (kind === 'message') mod.mountMessage(view);
  else if (kind === 'analytics-item') mod.mountAnalyticsItem(view);
  else if (kind === 'analytics') mod.mountAnalytics(view);
  else if (mod.mount) mod.mount(view, c);

  paintTabs(c.path);
}

/* Empreinte rapide du HTML pour détecter les vrais changements. */
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 7) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

function boot() {
  applyTheme();
  watchTheme(() => window.__uqRender?.());
  window.__uqRender = () => render(current());
  window.__uqGo = (p) => { location.hash = p; };

  qs('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    const t = TABS.find((x) => x.id === b.dataset.tab);
    if (t && t.id === 'studio') {
      handlePlusGesture(e);
      return;
    }
    if (t) location.hash = t.path;
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });

  subscribe(render);
  /* Deep links paiement : le QR « Recevoir » encode
   * https://api.uqplatform.com/pay?… — Android App Link ouvre l'app
   * directement, ou le schéma uqz:// depuis la page pont. */
  try {
    const plugins = (window.Capacitor && window.Capacitor.Plugins) || null;
    const App = plugins && plugins.App;
    if (App && App.addListener) {
      Promise.resolve(App.addListener('appUrlOpen', ({ url }) => {
        try { wallet.handlePayDeepLink(url); } catch {}
      })).catch(() => {});
    }
  } catch {}
  /* Worker de synchro : rejoue les publications hors-ligne toutes les
   * 60 s, au retour réseau et au retour au premier plan. */
  startOutboxWorker();
  startNotifLoop();
  startRateEngine(); /* capture les taux en continu → snapshot offline */
  startServerWatch(); /* veille serveur : détecte le retour → refresh + re-render */
  start();
}

boot();