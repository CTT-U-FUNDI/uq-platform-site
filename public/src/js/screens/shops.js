import { SHOPS } from '../data/seed.js';
import { myShops, upsertMyShop } from '../core/store.js?v=2';
import { meData } from '../core/remote.js';
import { shopsList } from '../core/api.js?v=5';
import { icon, filled, esc, on, qs } from '../core/dom.js?v=2';
import { go, back } from '../core/router.js';
import { openSiteEditorV2 } from '../core/native.js';
import { toast } from '../ui/kit.js';

/* ---------------- Boutiques — menu réel ----------------
 *  - Système : les vitrines UQ (UQ Plays, UQ Wifi, UQ Trading,
 *    UQ Mobile Money, UQ Pay…) → /b/{slug}
 *  - Personnelles : boutiques créées dans le studio (local + backend
 *    /api/shops filtrées sur mon UQ) → /s/{slug}
 *  - « Créer une boutique » → /create-shop (studio boutique / mini-site)
 *  - Triple-clic sur le bouton + ouvre directement le studio. */

const BACKEND = { shops: [], loaded: false, loading: false };

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

export async function loadShops(force = false) {
  if (BACKEND.loading || (BACKEND.loaded && !force)) return BACKEND;
  BACKEND.loading = true;
  try {
    const d = await shopsList();
    BACKEND.shops = (d && (d.shops || d.items)) || [];
    BACKEND.loaded = true;
  } catch {
    /* backend injoignable : on garde les boutiques locales */
  } finally {
    BACKEND.loading = false;
  }
  return BACKEND;
}

function isMine(shop) {
  const uq = myUq();
  const owner = shop.owner || shop.uq || shop.user_id || shop.account || shop.created_by || '';
  return !!uq && String(owner).replace(/-/g, '').toLowerCase() === uq.replace(/-/g, '').toLowerCase();
}

function remoteMine() {
  return BACKEND.shops.filter(isMine);
}

function remoteShopUrl(shop) {
  /* La boutique backend n'a pas de mini-site /s/ — on la montre dans
   * son onglet boutique existant si un slug local correspond, sinon
   * on affiche sa fiche via /b/uq-shop-{id}. */
  const slug = shop.slug || shop.name_slug || ('uq-shop-' + (shop.id || shop.shop_id || ''));
  return slug;
}

function systemCard(s) {
  return '<button class="li shoprow" data-boutique="' + esc(s.slug) + '">' +
    '<span class="ico" style="background:linear-gradient(140deg,' + s.gradient[0] + ',' + s.gradient[1] + ');font-size:18px">' + s.emoji + '</span>' +
    '<span class="txt"><b>' + esc(s.name) + '</b><span>' + esc(s.slogan || s.kind || 'Boutique système UQ') + '</span></span>' +
    '<span class="val" style="color:var(--muted)">' + icon('chev', 'chev') + '</span></button>';
}

function mineCard(shop, remote) {
  const slug = remote ? remoteShopUrl(shop) : shop.slug;
  const label = remote ? (shop.name || 'Boutique') : (shop.name || 'Ma boutique');
  const tag = remote ? 'en ligne' : 'studio';
  return '<button class="li shoprow" data-mine="' + esc(slug) + '">' +
    '<span class="ico" style="background:rgba(126,226,161,.12);color:#7ee2a1;font-size:18px">' + (shop.emoji || '🛍️') + '</span>' +
    '<span class="txt"><b>' + esc(label) + '</b><span>' + esc(tag) + '</span></span>' +
    '<span class="val" style="color:var(--muted)">' + icon('chev', 'chev') + '</span></button>';
}

let _shopsAsked = false;
export function render(ctx) {
  if (!_shopsAsked) { _shopsAsked = true; void loadShops().then(() => window.__uqRender?.()); }
  const local = myShops();
  const remote = remoteMine();
  /* Déduplique : une boutique locale et sa version backend = même nom. */
  const remoteNames = new Set(remote.map((s) => String(s.name || '').toLowerCase()));
  const localOnly = local.filter((s) => !remoteNames.has(String(s.name || '').toLowerCase()));

  return '<div class="screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Boutiques</h1>' +
      '<button class="iconbtn" id="newshop" aria-label="Créer une boutique" title="Triple-clic : studio">' + icon('plus') + '</button>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 8px;display:flex;align-items:center"><b style="font-size:12.5px">Mes boutiques</b>' +
      '<span class="tiny" style="margin-left:auto">' + (localOnly.length + remote.length) + '</span></div>' +
      (localOnly.length + remote.length ?
        remote.map((s) => mineCard(s, true)).join('') + localOnly.map((s) => mineCard(s, false)).join('') :
        '<div class="empty" style="padding:14px">Aucune boutique personnelle.<br/>Crée ton mini-site avec le bouton +.</div>') +
      '<button class="li" data-newshop2 style="color:var(--accent,#7ee2a1)"><span class="ico" style="background:rgba(126,226,161,.12);color:#7ee2a1">' + icon('plus') + '</span>' +
        '<span class="txt"><b>Créer une boutique / mini-site</b><span>studio · live · pages · contact</span></span>' +
        icon('chev', 'chev') + '</button>' +
    '</div>' +

    '<div class="card tight">' +
      '<div style="padding:12px 14px 8px"><b style="font-size:12.5px">Boutiques système</b></div>' +
      SHOPS.map(systemCard).join('') +
    '</div>' +

    '<p class="tiny" style="padding:0 18px 20px">Les boutiques système font partie de l’écosystème UQ. Ta boutique personnelle est un mini-site scrollable visible dans le flux Zando.</p>' +
  '</div>';
}

export function mount(root) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
  /* « Créer une boutique / mini-site » → studio v2 (SiteEditor React),
   * pas l'ancien shopstudio vanilla. */
  const goStudio = () => openSiteEditorV2();
  qs('#newshop', root)?.addEventListener('click', goStudio);
  qs('[data-newshop2]', root)?.addEventListener('click', goStudio);

  /* Triple-clic sur + → studio directement. */
  let clicks = 0, timer = null;
  qs('#newshop', root)?.addEventListener('click', () => {
    clicks++;
    clearTimeout(timer);
    timer = setTimeout(() => { clicks = 0; }, 900);
    if (clicks >= 3) { clicks = 0; toast('Studio boutique'); goStudio(); }
  });

  on(root, '[data-boutique]', 'click', (el) => go('/b/' + el.dataset.boutique));
  on(root, '[data-mine]', 'click', (el) => {
    const slug = el.dataset.mine;
    /* Boutique locale → mini-site /s/ ; boutique backend → éditeur v2
     * (qui recharge la boutique du compte automatiquement). */
    if (myShops().some((s) => s.slug === slug)) go('/s/' + slug);
    else openSiteEditorV2();
  });
}
