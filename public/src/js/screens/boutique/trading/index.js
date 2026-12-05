/* UQ Trading — shell de la boutique : topbar, nav 2 niveaux
 * (Boutique / Marché), dispatch des pages et painters.
 * Module enregistré dans ../../index.js pour kind='trading'. */
import { state } from '../../../core/store.js?v=2';
import { icon, esc, on, qs } from '../../../core/dom.js?v=3';
import { snapshotAgeLabel } from '../../../core/rates.js';
import { openAllocate, loadWallet, borbPriceUsd } from '../../wallet.js?v=12';
import { GROUPS, SUB_GROUP, subBarHTML } from './nav.js?v=1';
import { bodyFor } from './bodies.js?v=1';
import { paintFxBook, paintMarketTab, paintCoursFiat, paintPublications,
  paintEarn, paintPerf, paintGuideStats } from './market.js?v=1';
import { paintCryptoBox } from './crypto.js?v=1';
import { paintConversionTab } from './conversion.js?v=1';
import { paintTradingTab } from './portefeuille.js?v=1';
import { mountP2pTab } from './p2p.js?v=1';
import { startFlow } from '../flows.js?v=1';
import { mountChrome } from '../chrome.js?v=1';

/* ---------------- rendu ---------------- */
export function render(ctx, shop) {
  const following = !!state.follows['shop:' + shop.slug];
  /* Sous-menu actif : les ids sont uniques entre les 2 groupes.
   * Défaut trading = Marché/Cours (l'accueil est le marché). */
  let tab = ctx.params.get('tab') || '';
  if (!SUB_GROUP[tab]) tab = GROUPS.marche.home;
  const main = SUB_GROUP[tab];

  return (
    '<div class="screen" style="padding-bottom:110px">' +
      /* Barre supérieure : identité + cours live + actions réelles
       * (partage natif multi-apps, suivi). */
      '<div class="shop-topbar">' +
        '<button class="tbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
        '<div class="shop-topid"><b>' + esc(shop.name) + '</b>' +
          '<span class="tiny" id="topsub">cours en direct…</span></div>' +
        '<button class="tbtn" data-share-shop aria-label="Partager">' + icon('share') + '</button>' +
        '<button class="tbtn" data-follow-shop2 aria-label="Suivre">' + icon(following ? 'check' : 'plus') + '</button>' +
      '</div>' +
      /* Niveau 1 : les 2 menus principaux — Boutique / Marché.
       * acc-* = couleur d'accent du groupe actif (bordures nav). */
      '<div class="segs acc-' + main + '">' +
        Object.keys(GROUPS).map((g) => {
          const grp = GROUPS[g];
          return '<button class="seg ' + (main === g ? 'on' : '') + '" data-main="' + g + '">' +
            '<span class="seg-ic">' + icon(grp.ic) + '</span><span>' + grp.t + '</span></button>';
        }).join('') +
      '</div>' +
      /* Niveau 2 : sous-icônes du menu actif — pages entières. */
      subBarHTML(main, tab) +
      /* Trading : pas de bandeau hero vide — le menu colle au contenu. */
      '<div class="shop-head flat">' +
        '<div class="shop-slogan">' + esc(shop.slogan) + '</div>' +
      '</div>' +
      '<div id="shopbody">' + bodyFor(shop, tab) + '</div>' +
    '</div>'
  );
}

export function mount(root, ctx, shop) {
  mountChrome(root, ctx, shop);
  let tab = ctx.params.get('tab') || GROUPS.marche.home;
  if (!SUB_GROUP[tab]) tab = GROUPS.marche.home;

  /* Cours live dans la topbar (trading uniquement). */
  const paintTopQuote = () => {
    const el = qs('#topsub', root);
    if (!el) return;
    const usd = borbPriceUsd();
    const age = snapshotAgeLabel();
    el.textContent = usd > 0
      ? 'BORB ≈ ' + usd.toLocaleString('fr-FR', { maximumFractionDigits: 4 }) + ' USD' + (age ? ' · ' + age : '')
      : 'cours indisponible';
  };
  paintTopQuote();
  loadWallet().then(paintTopQuote);

  /* Changement de page : niveau 1 (groupe) → son accueil, niveau 2
   * (sous-menu) → la page directement. La rangée de sous-icônes est
   * reconstruite quand on change de groupe. */
  const applyTab = (id) => {
    tab = id;
    qs('#shopbody', root).innerHTML = bodyFor(shop, tab);
    if (SUB_GROUP[id]) {
      const g = SUB_GROUP[id];
      const segsEl = root.querySelector('.segs');
      if (segsEl) segsEl.className = 'segs acc-' + g;
      root.querySelectorAll('[data-main]').forEach((b) => b.classList.toggle('on', b.dataset.main === g));
      const bar = qs('#subbar', root);
      if (bar) bar.outerHTML = subBarHTML(g, id);
      root.querySelectorAll('[data-sub]').forEach((b) => b.classList.toggle('on', b.dataset.sub === id));
    } else {
      root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
    }
    mountBody(root, shop, tab);
  };
  on(root, '[data-main]', 'click', (el) => applyTab(GROUPS[el.dataset.main].home));
  on(root, '[data-sub]', 'click', (el) => applyTab(el.dataset.sub));
  on(root, '[data-tab]', 'click', (el) => applyTab(el.dataset.tab));

  mountBody(root, shop, tab);

  /* Chemins d'acquisition réels du BORB (trading uniquement). */
  on(root, '[data-path]', 'click', (el) => {
    const p = el.dataset.path;
    if (p === 'convert') {
      root.querySelector('[data-sub="conversion"]')?.click() || openAllocate();
      return;
    }
    if (p === 'p2p') {
      root.querySelector('[data-sub="p2p"]')?.click();
      return;
    }
    if (p === 'market') {
      root.querySelector('[data-sub="carnets"]')?.click();
    }
  });
}

/* Dispatch tab → painter. Le P2P a son propre module (état clos
 * recréé à chaque visite) ; les autres pages sont des painters
 * autonomes dans market/conversion/portefeuille/crypto. */
function mountBody(root, shop, tab) {
  qs('[data-start]', root)?.addEventListener('click', () => startFlow(shop));

  if (tab === 'boutique' || tab === 'accueil') paintCryptoBox(root);
  if (tab === 'cours') { paintMarketTab(root); paintCoursFiat(root); }
  if (tab === 'carnets') paintFxBook(root);
  if (tab === 'publications') paintPublications(root);
  if (tab === 'earn') paintEarn(root);
  if (tab === 'perf') paintPerf(root);
  if (tab === 'conversion') paintConversionTab(root);
  if (tab === 'trading') paintTradingTab(root);
  if (tab === 'guide' && shop.kind === 'trading') paintGuideStats(root);

  /* Pages Séquestre : retour vers les ordres réels. */
  qs('[data-gop2p]', root)?.addEventListener('click', () => {
    root.querySelector('[data-sub="p2p"]')?.click();
  });
  if (tab === 'p2p') mountP2pTab(root);
}
