/* Boutique générique — kinds sans UI dédiée (plays, wifi, money,
 * pay…). Rendu vitrine : hero, stats, guide, offres, tunnel d'onboarding
 * (flows.js). Le kind 'trading' a son propre module dans ./trading/. */
import { state } from '../../core/store.js?v=2';
import { icon, filled, esc, stars, on, qs } from '../../core/dom.js?v=3';
import { mountChrome } from './chrome.js?v=1';
import { startFlow } from './flows.js?v=1';

function statsRow(shop) {
  return '<div class="kpis" style="padding:0 14px 12px">' + shop.stats.map((s) =>
    '<div class="kpi"><div class="k">' + s.k + '</div><div class="v">' + s.v + '</div></div>').join('') + '</div>';
}

function bodyFor(shop, tab) {
  if (tab === 'guide') {
    return statsRow(shop) +
      '<div class="card tight" style="margin-bottom:12px">' + shop.guide.map((g, i) =>
        '<div class="steprow"><span class="n">' + (i + 1) + '</span><span class="t">' + g + '</span></div>').join('') +
      '</div>' +
      '<p class="tiny" style="padding:0 18px 12px">✦ Suis les étapes : UQ vérifie chaque information avant de publier.</p>' +
      '<div style="padding:0 14px"><button class="btn" style="width:100%" data-start>' +
        (shop.kind === 'plays' ? 'Monétiser mon contenu' : shop.kind === 'wifi' ? 'Vendre ma 4G' : 'Commencer') + '</button></div>';
  }
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 8px;display:flex;align-items:center;gap:8px">' +
      '<b style="font-size:12.5px">Offres de la boutique</b>' +
      '<span class="tiny" style="margin-left:auto">' + shop.offers.length + ' offres</span>' +
    '</div>' +
    shop.offers.map((o, i) =>
      '<div class="li"><span class="ico" style="background:rgba(0,122,255,.14);color:#9cc9ff">' + o.e + '</span>' +
        '<span class="txt"><b>' + esc(o.t) + '</b><span>' + esc(o.p) + '</span></span>' +
        '<button class="btn sm ghost" data-offer="' + i + '">Voir</button></div>').join('') +
    '</div>' +
  '<div class="shieldrow"><span>' + icon('shield') + '</span><span><span class="b">Paiement protégé UQ</span><br/>' +
    '<span class="s">Séquestre · litige tranché sous 24 h</span></span></div>' +
  '<div class="grid" style="padding-bottom:8px">' +
    shop.offers.slice(0, 2).map((o) =>
      '<div class="tile"><div class="thumb">' + o.e + '</div><div class="body"><div class="tt">' + esc(o.t) + '</div>' +
      '<div class="tp">' + esc(o.p) + '</div></div></div>').join('') +
  '</div>';
}

/* ---------------- rendu ---------------- */
export function render(ctx, shop) {
  const following = !!state.follows['shop:' + shop.slug];
  const tab = ctx.params.get('tab') === 'guide' ? 'guide' : 'boutique';

  return (
    '<div class="screen" style="padding-bottom:110px">' +
      '<div class="shop-topbar">' +
        '<button class="tbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
        '<div class="shop-topid"><b>' + esc(shop.name) + '</b>' +
          '<span class="tiny" id="topsub">' + esc(shop.slogan) + '</span></div>' +
        '<button class="tbtn" data-share-shop aria-label="Partager">' + icon('share') + '</button>' +
        '<button class="tbtn" data-follow-shop2 aria-label="Suivre">' + icon(following ? 'check' : 'plus') + '</button>' +
      '</div>' +
      '<div class="segs">' +
        '<button class="seg' + (tab === 'boutique' ? ' on' : '') + '" data-tab="boutique"><span>Boutique</span></button>' +
        '<button class="seg' + (tab === 'guide' ? ' on' : '') + '" data-tab="guide"><span>Guide</span></button>' +
      '</div>' +
      '<div class="shop-hero" style="--g1:' + shop.gradient[0] + ';--g2:' + shop.gradient[1] + '">' +
        '<div class="media"><span class="orb" style="--g1:' + shop.gradient[0] + '"></span>' +
          (shop.media === 'video' ? '<span class="sweep"></span>' : '') +
          '<span class="big" style="font-size:58px;opacity:.5;z-index:2">' + shop.emoji + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="shop-head">' +
        '<div class="shop-line">' +
          '<span class="shop-ava">' + shop.emoji + '</span>' +
          '<div style="flex:1;min-width:0">' +
            '<div class="shop-name">' + esc(shop.name) + '<span class="verif">' + filled('check') + '</span></div>' +
            '<div class="shop-slogan">' + esc(shop.slogan) + '</div>' +
          '</div>' +
          '<div style="text-align:right">' + stars(shop.rating, shop.ratingCount) + '</div>' +
        '</div>' +
        '<div class="bullets">' + shop.bullets.map((b) =>
          '<div class="bullet"><span class="be">' + b.e + '</span><span class="bt">' + b.t + '</span></div>').join('') +
        '</div>' +
      '</div>' +
      '<div id="shopbody">' + bodyFor(shop, tab) + '</div>' +
    '</div>'
  );
}

export function mount(root, ctx, shop) {
  mountChrome(root, ctx, shop);
  let tab = ctx.params.get('tab') === 'guide' ? 'guide' : 'boutique';

  const applyTab = (id) => {
    tab = id;
    qs('#shopbody', root).innerHTML = bodyFor(shop, tab);
    root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
    mountBody(root, shop, tab);
  };
  on(root, '[data-tab]', 'click', (el) => applyTab(el.dataset.tab));

  mountBody(root, shop, tab);
}

function mountBody(root, shop, tab) {
  qs('[data-start]', root)?.addEventListener('click', () => startFlow(shop));
}
