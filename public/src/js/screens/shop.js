import { SHOPS } from '../data/seed.js';
import { state, save, toggleFollow } from '../core/store.js?v=2';
import { icon, filled, esc, stars, on, qs } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast, sheet } from '../ui/kit.js';
import { p2pOffers, p2pOfferCreate, p2pOfferTake, p2pOfferCancel, p2pOrders, p2pOrderConfirm,
  p2pOrderComplete, p2pOrderCancel, serverHealth,
  tradingMarkets, tradingOrderbook, tradingTrades, tradingOrders,
  tradingOrderCreate, tradingOrderCancel, tradingOverview, tradingPerformance,
  publicationsList, publicationCreate, publicationLike, publicationUnlike, publicationView,
  earnContext, earnRewards, earnSubscribe, earnWithdraw } from '../core/api.js?v=7';
import { openAllocate, loadWallet, walletBalances, cryptoAssets, cryptoHeld, convertAssets, CATALOG_FIAT, fiatRate, borbPriceUsd } from './wallet.js?v=12';
import { snapshotAgeLabel } from '../core/rates.js';

/* Menu SVG de la boutique trading : chaque entrée ouvre son écran
 * dédié (données réelles uniquement). */
/* Navigation à 2 niveaux — comme l'app v2 : 2 menus principaux
 * (Boutique / Marché), chacun avec ses sous-icônes. Chaque sous-menu
 * est une page entière dans #shopbody, aucune popup.
 *   Boutique : vitrine + conversion + P2P + compte + protection.
 *   Marché   : cours + carnets (bourses) + publications + earn + perf. */
const GROUPS = {
  boutique: {
    ic: 'bag', t: 'Boutique', home: 'accueil',
    subs: [
      { id: 'accueil', ic: 'bag', t: 'Accueil' },
      { id: 'conversion', ic: 'arrows', t: 'Conversion' },
      { id: 'p2p', ic: 'p2p', t: 'P2P' },
      { id: 'trading', ic: 'wallet', t: 'Portefeuille' },
      { id: 'escrow', ic: 'shield', t: 'Séquestre' },
      { id: 'guide', ic: 'gradcap', t: 'Guide' }
    ]
  },
  marche: {
    ic: 'chart', t: 'Marché', home: 'cours',
    subs: [
      { id: 'cours', ic: 'chart', t: 'Cours' },
      { id: 'carnets', ic: 'file', t: 'Carnets' },
      { id: 'publications', ic: 'bell', t: 'Publications' },
      { id: 'earn', ic: 'gift', t: 'Earn' },
      { id: 'perf', ic: 'trendup', t: 'Performance' }
    ]
  }
};
const SUB_GROUP = {};
Object.keys(GROUPS).forEach((g) => GROUPS[g].subs.forEach((s) => { SUB_GROUP[s.id] = g; }));

/* Rangée de sous-icônes du groupe donné — reconstruite au switch.
 * Pastilles SVG + label (rail d'icônes, pas une liste). */
function subBarHTML(main, tab) {
  return '<div class="mi-bar acc-' + main + '" id="subbar">' +
    GROUPS[main].subs.map((s) =>
      '<button class="mi' + (tab === s.id ? ' on' : '') + '" data-sub="' + s.id + '">' +
        '<span class="mi-ico">' + icon(s.ic) + '</span>' +
        '<span class="mi-txt">' + s.t + '</span></button>').join('') + '</div>';
}

/* ---------------- rendu ---------------- */
export function render(ctx) {
  const shop = SHOPS.find((s) => s.slug === ctx.params.get('slug'));
  if (!shop) {
    return '<div class="screen"><div class="empty"><span class="e">🛍️</span>Boutique introuvable.<br/><br/>' +
      '<button class="btn" data-back>Retour au flux</button></div></div>';
  }
  const following = !!state.follows['shop:' + shop.slug];
  const trading = shop.kind === 'trading';
  /* Sous-menu actif : les ids sont uniques entre les 2 groupes.
   * Défaut trading = Marché/Cours (l'accueil est le marché). */
  let tab = ctx.params.get('tab') || '';
  if (trading && !SUB_GROUP[tab]) tab = GROUPS.marche.home;
  if (!trading && tab !== 'guide') tab = 'boutique';
  const main = trading ? SUB_GROUP[tab] : null;

  return (
    '<div class="screen" style="padding-bottom:110px">' +
      /* Barre supérieure : identité + cours live + actions réelles
       * (partage natif multi-apps, suivi). */
      '<div class="shop-topbar">' +
        '<button class="tbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
        '<div class="shop-topid"><b>' + esc(shop.name) + '</b>' +
          '<span class="tiny" id="topsub">' + (trading ? 'cours en direct…' : esc(shop.slogan)) + '</span></div>' +
        '<button class="tbtn" data-share-shop aria-label="Partager">' + icon('share') + '</button>' +
        '<button class="tbtn" data-follow-shop2 aria-label="Suivre">' + icon(following ? 'check' : 'plus') + '</button>' +
      '</div>' +
      /* Niveau 1 : les 2 menus principaux — Boutique / Marché.
       * acc-* = couleur d'accent du groupe actif (bordures nav). */
      '<div class="segs' + (trading ? ' acc-' + main : '') + '">' + (trading
        ? Object.keys(GROUPS).map((g) => {
            const grp = GROUPS[g];
            return '<button class="seg ' + (main === g ? 'on' : '') + '" data-main="' + g + '">' +
              '<span class="seg-ic">' + icon(grp.ic) + '</span><span>' + grp.t + '</span></button>';
          }).join('')
        : '<button class="seg on" data-tab="boutique"><span>Boutique</span></button>' +
          '<button class="seg' + (tab === 'guide' ? ' on' : '') + '" data-tab="guide"><span>Guide</span></button>') +
      '</div>' +
      /* Niveau 2 : sous-icônes du menu actif — pages entières. */
      (trading ? subBarHTML(main, tab) : '') +
      /* Trading : pas de bandeau hero vide — le menu colle au contenu. */
      (trading ? '' :
      '<div class="shop-hero" style="--g1:' + shop.gradient[0] + ';--g2:' + shop.gradient[1] + '">' +
        '<div class="media"><span class="orb" style="--g1:' + shop.gradient[0] + '"></span>' +
          (shop.media === 'video' ? '<span class="sweep"></span>' : '') +
          '<span class="big" style="font-size:58px;opacity:.5;z-index:2">' + shop.emoji + '</span>' +
        '</div>' +
      '</div>') +
      '<div class="shop-head' + (trading ? ' flat' : '') + '">' +
        (trading ? '<div class="shop-slogan">' + esc(shop.slogan) + '</div>'
          : '<div class="shop-line">' +
            '<span class="shop-ava">' + shop.emoji + '</span>' +
            '<div style="flex:1;min-width:0">' +
              '<div class="shop-name">' + esc(shop.name) + '<span class="verif">' + filled('check') + '</span></div>' +
              '<div class="shop-slogan">' + esc(shop.slogan) + '</div>' +
            '</div>' +
            '<div style="text-align:right">' + stars(shop.rating, shop.ratingCount) + '</div>' +
          '</div>' +
          '<div class="bullets">' + shop.bullets.map((b) =>
            '<div class="bullet"><span class="be">' + b.e + '</span><span class="bt">' + b.t + '</span></div>').join('') +
          '</div>') +
      '</div>' +
      '<div id="shopbody">' + bodyFor(shop, tab) + '</div>' +
    '</div>'
  );
}

function statsRow(shop) {
  return '<div class="kpis" style="padding:0 14px 12px">' + shop.stats.map((s) =>
    '<div class="kpi"><div class="k">' + s.k + '</div><div class="v">' + s.v + '</div></div>').join('') + '</div>';
}

function bodyFor(shop, tab) {
  if (tab === 'guide') {
    /* Trading : les KPIs sont les vraies stats du moteur (pas le seed). */
    const stats = shop.kind === 'trading'
      ? '<div class="kpis" id="guidestats" style="padding:0 14px 12px">' +
        '<div class="kpi"><div class="k">marchés</div><div class="v">…</div></div>' +
        '<div class="kpi"><div class="k">trades 24 h</div><div class="v">…</div></div>' +
        '<div class="kpi"><div class="k">données</div><div class="v">oracle</div></div></div>'
      : statsRow(shop);
    return stats +
      '<div class="card tight" style="margin-bottom:12px">' + shop.guide.map((g, i) =>
        '<div class="steprow"><span class="n">' + (i + 1) + '</span><span class="t">' + g + '</span></div>').join('') +
      '</div>' +
      '<p class="tiny" style="padding:0 18px 12px">✦ Suis les étapes : UQ vérifie chaque information avant de publier.</p>' +
      '<div style="padding:0 14px"><button class="btn" style="width:100%" data-start>' +
        (shop.kind === 'plays' ? 'Monétiser mon contenu' : shop.kind === 'wifi' ? 'Vendre ma 4G' : 'Commencer') + '</button></div>';
  }
  if (tab === 'p2p') return p2pBody();
  if (tab === 'cours') return coursBody();
  if (tab === 'carnets') return carnetsBody();
  if (tab === 'publications') return publicationsBody();
  if (tab === 'earn') return earnBody();
  if (tab === 'perf') return perfBody();
  if (tab === 'conversion') return conversionBody();
  if (tab === 'trading') return tradingBody();
  if (tab === 'escrow') return infoBody();

  /* Boutique trading = vitrine : achat crypto en BORB + chemins
   * d'acquisition. Le marché des changes vit dans l'onglet Marché. */
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:10px 14px 4px;display:flex;align-items:center;gap:8px">' +
      '<b style="font-size:12px">Crypto — taux officiels</b>' +
      '<span class="tiny" style="margin-left:auto">achat en BORB</span></div>' +
    '<div id="cryptobox"><div class="empty" style="padding:14px">Chargement des taux…</div></div>' +
  '</div>' +
  /* Trading : pas de lots à prix fixe — le BORB s'obtient par les 3
   * vrais canaux (taux officiel, carnet P2P, marché des changes). */
  (shop.kind === 'trading' ? tradingPathsHTML() :
  '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 8px;display:flex;align-items:center;gap:8px">' +
      '<b style="font-size:12.5px">Offres de la boutique</b>' +
      '<span class="tiny" style="margin-left:auto">' + shop.offers.length + ' offres</span>' +
    '</div>' +
    shop.offers.map((o, i) =>
      '<div class="li"><span class="ico" style="background:rgba(0,122,255,.14);color:#9cc9ff">' + o.e + '</span>' +
        '<span class="txt"><b>' + esc(o.t) + '</b><span>' + esc(o.p) + '</span></span>' +
        '<button class="btn sm ghost" data-offer="' + i + '">Voir</button></div>').join('') +
    '</div>') +
  '<div class="shieldrow"><span>' + icon('shield') + '</span><span><span class="b">Paiement protégé UQ</span><br/>' +
    '<span class="s">Séquestre · litige tranché sous 24 h</span></span></div>' +
  (shop.kind === 'trading' ? '' :
  '<div class="grid" style="padding-bottom:8px">' +
    shop.offers.slice(0, 2).map((o) =>
      '<div class="tile"><div class="thumb">' + o.e + '</div><div class="body"><div class="tt">' + esc(o.t) + '</div>' +
      '<div class="tp">' + esc(o.p) + '</div></div></div>').join('') +
  '</div>');
}

/* Les 3 chemins réels pour obtenir / céder du BORB. */
function tradingPathsHTML() {
  const row = (iconBg, iconColor, emoji, title, sub, attr) =>
    '<div class="li" style="cursor:pointer" ' + attr + '>' +
      '<span class="ico" style="background:' + iconBg + ';color:' + iconColor + '">' + emoji + '</span>' +
      '<span class="txt"><b>' + title + '</b><span>' + sub + '</span></span>' +
      '<span class="go">Ouvrir</span></div>';
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 8px"><b style="font-size:12.5px">Obtenir du BORB</b>' +
    '<span class="tiny" style="margin-left:8px">3 canaux réels · aucun prix fixe</span></div>' +
    row('rgba(126,226,161,.14)', '#9fe8bd', '🔄',
      'Taux officiel — conversion',
      'BORB ⇄ 41 devises fiat · taux live capturé, PIN requis',
      'data-path="convert"') +
    row('rgba(168,85,247,.14)', '#e3cdff', '📈',
      'Carnet P2P — meilleurs taux',
      'Achète/vends au taux des membres · séquestre UQ',
      'data-path="p2p"') +
    row('rgba(0,122,255,.14)', '#9cc9ff', '💱',
      'Marché des changes',
      'Paires USD/{fiat} · carnet d’ordres · ordres market/limit',
      'data-path="market"') +
  '</div>';
}

/* Carnet d'ordres RÉEL : /api/p2p/market/offers (public).
 * Une offre side='sell' = quelqu'un vend du BORB → tu ACHÈTES.
 * Une offre side='buy'  = quelqu'un achète du BORB → tu VENDS.
 * Prendre une offre = POST /offers/{id}/take {borb_amount, pin} —
 * le backend gèle les BORB en séquestre et gère vendeur/acheteur. */
function p2pBody() {
  return (
    /* ACHETER/VENDRE EN TOUT PREMIER — comme le panneau de trading
     * Binance : c'est l'action principale de la page. */
    '<div class="card tight" style="margin:0 14px 12px">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Trader — prix marché</b>' +
      '<span class="tiny">meilleure offre · escrow</span></div>' +
      '<div id="p2ptradebox"><div class="empty" style="padding:12px 14px">Chargement…</div></div>' +
    '</div>' +
    /* En-tête terminal : paire BORB/{devise} + prix live.
     * La conversion vit uniquement dans le menu Conversion. */
    '<div class="mkt-head">' +
      '<div class="mkt-pair">BORB<span class="sep">/</span><span id="mktcur">USD</span></div>' +
      '<div class="mkt-price"><b id="mktprice">—</b><span id="mktfresh"></span></div>' +
    '</div>' +
    '<div class="chips" id="p2pcur" style="padding:0 14px 8px">' +
      '<button class="chip on" data-pcur="USD">USD</button>' +
      '<button class="chip" data-pcur="CDF">CDF</button></div>' +
    /* Soldes compacts — mêmes données que le coffre, pas de carte. */
    '<div class="conv-bal" id="p2pbal" style="padding:0 14px 10px"></div>' +
    /* Grille exchange : carnet BORB à gauche, ordres/offres à droite.
     * Sur mobile (<820px) tout s'empile. */
    '<div class="exch-grid">' +
      '<div class="card tight">' +
        '<div class="exch-sec-t"><b style="font-size:12px">Carnet BORB — P2P</b>' +
        '<span class="tiny">séquestre UQ · réel</span></div>' +
        '<div class="bk-cols"><span>Prix</span><span style="text-align:right">Qté BORB</span>' +
        '<span style="text-align:right">Total</span><span></span></div>' +
        '<div id="p2pbook"><div class="empty" style="padding:14px">Chargement du carnet…</div></div>' +
      '</div>' +
      '<div>' +
        '<div class="card tight" style="margin-bottom:12px">' +
          '<div class="exch-sec-t"><b style="font-size:12px">Mes ordres</b>' +
          '<span class="tiny">escrow UQ · réel</span></div>' +
          '<div id="p2porders"><div class="empty" style="padding:12px 14px">Chargement…</div></div>' +
        '</div>' +
        '<div class="card tight">' +
          '<div class="exch-sec-t"><b style="font-size:12px">Mes offres</b>' +
          '<span class="tiny">annulation immédiate</span></div>' +
          '<div id="myoffers"><div class="empty" style="padding:12px 14px">Chargement…</div></div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    /* Le carnet fiat USD/{devise} (exchange CEX) vit dans l'onglet
     * Marché — ici uniquement le P2P BORB membre-à-membre. */
    /* Publication : formulaire sensible → feuille dédiée (bouton). */
    '<div class="card tight" style="margin:12px 14px 0">' +
      '<button class="li" data-publish style="width:100%">' +
        '<span class="ico" style="background:rgba(168,85,247,.14);color:#e3cdff">' + icon('trendup') + '</span>' +
        '<span class="txt"><b>Publier une offre</b>' +
        '<span>Vends ton BORB au taux de ton choix — KYC requis</span></span>' +
        '<span class="go">' + icon('chev') + '</span></button>' +
    '</div>'
  );
}

/* Marché › Cours : tous les prix — BORB, crypto, paires fiat. */
function coursBody() {
  return (
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Crypto & BORB — cours</b>' +
      '<span class="tiny">nœud + oracle · réel</span></div>' +
      '<div id="mktcrypto"><div class="empty" style="padding:14px">Chargement des cours…</div></div>' +
    '</div>' +
    '<div class="card tight">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Paires fiat USD/{devise} — cours</b>' +
      '<span class="tiny">oracle · toucher = carnet + ordres</span></div>' +
      '<div id="mktfiat"><div class="empty" style="padding:14px">Chargement des marchés…</div></div>' +
    '</div>'
  );
}

/* Marché › Carnets : les bourses fiat USD/{devise} — asks/bids
 * style exchange, sélection par chips, Trader → fiche ordre. */
function carnetsBody() {
  return (
    '<div class="card tight">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Bourses USD/{devise} — carnets d’ordres</b>' +
      '<span class="tiny">exchange · réel</span></div>' +
      '<div class="chips" id="fxpairs" style="padding:0 14px 8px"></div>' +
      '<div id="fxbook"><div class="empty" style="padding:14px">Chargement du carnet…</div></div>' +
    '</div>'
  );
}

/* Marché › Publications : fil éphémère /api/publications
 * (annonces, conférences, posts — disparaissent après 7 jours). */
function publicationsBody() {
  return (
    '<div class="card tight">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Publications</b>' +
      '<span class="tiny">annonces · conférences · 7 jours</span>' +
      '<button class="btn sm ghost" id="pubnew" style="margin-left:auto">Publier</button></div>' +
      '<div id="pubfeed"><div class="empty" style="padding:14px">Chargement du fil…</div></div>' +
    '</div>'
  );
}

/* Marché › Earn : produits de rendement + positions + récompenses
 * (/api/trading/earn/* — contexte, series, souscription, retrait). */
function earnBody() {
  return (
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Earn — rendement</b>' +
      '<span class="tiny">staking · réel</span></div>' +
      '<div id="earnbox"><div class="empty" style="padding:14px">Chargement…</div></div>' +
    '</div>' +
    '<div class="card tight">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Mes positions Earn</b>' +
      '<span class="tiny">verrouillées</span></div>' +
      '<div id="earnpos"><div class="empty" style="padding:12px 14px">Chargement…</div></div>' +
    '</div>'
  );
}

/* Marché › Perf. : performance trading /api/trading/performance
 * — exécutions, positions ouvertes, totaux par devise. */
function perfBody() {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  if (!uq) {
    return '<div class="card tight"><div class="empty" style="padding:22px">' +
      'Connecte-toi pour voir ta performance.</div></div>';
  }
  return (
    '<div class="card tight">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Performance trading</b>' +
      '<span class="tiny">30 jours · réel</span></div>' +
      '<div class="chips" id="perfper" style="padding:0 14px 8px">' +
        ['7j', '30j', '1an'].map((p) =>
          '<button class="chip' + (p === '30j' ? ' on' : '') + '" data-per="' + p + '">' + p + '</button>').join('') +
      '</div>' +
      '<div id="perfbox"><div class="empty" style="padding:14px">Chargement…</div></div>' +
    '</div>'
  );
}

/* Onglet Conversion : page dédiée BORB ⇄ fiat — même moteur réel
 * que le coffre (convertAssets : PIN, API, file hors-ligne). */
function conversionBody() {
  return (
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Conversion BORB ⇄ devise</b>' +
      '<span class="tiny">taux live · PIN à la confirmation</span></div>' +
      '<div class="conv-bal" id="convbal" style="padding:10px 14px 0"></div>' +
      '<div style="padding:0 14px">' +
        '<div class="conv-dir" id="convdir">' +
          '<button data-cd="sell" class="on">' + icon('trendup') + ' BORB → Devise</button>' +
          '<button data-cd="buy">' + icon('trenddown') + ' Devise → BORB</button></div>' +
        '<div class="conv-box">' +
          '<div class="conv-row"><span class="conv-cur borb">' + icon('shield') + ' BORB</span>' +
            '<input class="conv-amt" id="camt" inputmode="decimal" placeholder="0,00"/></div>' +
          '<div class="conv-mid"><span class="conv-swap">' + icon('refresh') + '</span></div>' +
          '<div class="conv-row"><button class="conv-cur fiat" id="ccurpick" style="flex:1;justify-content:space-between">' +
            '<span id="ccur-label">USD</span>' + icon('chev') + '</button>' +
            '<span class="conv-get" id="cget">≈ —</span></div>' +
        '</div>' +
        '<p class="tiny" id="cinfo" style="margin:0 0 8px"></p>' +
        '<button class="btn" style="width:100%" id="cdogo">Convertir</button>' +
      '</div>' +
    '</div>'
  );
}

/* Onglet Mon trading : soldes valorisés + réserves + activité 24 h —
 * /api/trading/overview/{uq}, données backend réelles. */
function tradingBody() {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  if (!uq) {
    return '<div class="card tight"><div class="empty" style="padding:22px">' +
      'Connecte-toi pour voir tes soldes et trades.</div></div>';
  }
  return (
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div class="exch-sec-t"><b style="font-size:12px">Portefeuille</b>' +
      '<span class="tiny">soldes par rôle · réserves · réel</span></div>' +
      '<div id="tradingbox"><div class="empty" style="padding:16px">Chargement…</div></div>' +
    '</div>'
  );
}

/* Onglet Séquestre : page protection des fonds — séquestre + codes
 * de remise fusionnés (une seule entrée pour libérer l'espace). */
function infoBody() {
  const block = (title, sub, rows) =>
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div class="exch-sec-t"><b style="font-size:12px">' + title + '</b>' +
      '<span class="tiny">' + sub + '</span></div>' +
      '<div class="list" style="margin:0 -16px">' +
        rows.map((r) =>
          '<div class="li"><span class="txt"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></span></div>').join('') +
      '</div></div>';
  return block('Séquestre UQ', 'protection des fonds',
      [['Séquestre à la prise', 'Les BORB sont gelés dès qu’un ordre est créé'],
       ['Libération', 'Vendeur payé → « Libérer les BORB » → fonds versés'],
       ['Non-réception', 'Acheteur signale → litige → arbitrage UQ'],
       ['Annulation', 'Possible tant que le paiement n’est pas déclaré']]) +
    block('Code de remise', 'validation des transactions',
      [['Génération', 'Un code unique par ordre, renouvelable en cas de litige'],
       ['Vérification', 'Le backend compare les codes déclarés par les deux parties'],
       ['Litige', 'Codes divergents → arbitrage UQ sous 24 h']]) +
    '<p class="tiny" style="padding:0 18px 10px;margin:0">Statuts réels visibles dans l’onglet P2P → Mes ordres.</p>' +
    '<div style="padding:0 14px"><button class="btn" style="width:100%" data-gop2p>Voir mes ordres</button></div>';
}

/* ---------------- montage ---------------- */
export function mount(root, ctx) {
  const shop = SHOPS.find((s) => s.slug === ctx.params.get('slug'));
  let tab = ctx.params.get('tab') || (shop.kind === 'trading' ? 'cours' : 'boutique');

  qs('[data-back]', root)?.addEventListener('click', () => back());

  qs('[data-follow-shop2]', root)?.addEventListener('click', (e) => {
    const active = toggleFollow('shop:' + shop.slug);
    e.currentTarget.innerHTML = icon(active ? 'check' : 'plus');
    toast(active ? 'Boutique suivie' : 'Boutique retirée');
  });
  /* Partage réel : feuille native Android/iOS (WhatsApp, Facebook,
   * SMS, mail…) — repli presse-papiers si indisponible. */
  qs('[data-share-shop]', root)?.addEventListener('click', async () => {
    const payload = {
      title: shop.name,
      text: shop.slogan + ' — trading P2P BORB sur UQ',
      url: location.origin + location.pathname
    };
    try {
      if (navigator.share) { await navigator.share(payload); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(payload.url);
      toast('Lien copié — colle-le où tu veux');
    } catch { toast('Partage impossible sur cet appareil'); }
  });

  /* Cours live dans la topbar (trading uniquement). */
  if (shop.kind === 'trading') {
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
  }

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

  on(root, '[data-offer]', 'click', (el) => {
    const o = shop.offers[Number(el.dataset.offer)];
    if (!o) return;
    toast(o.t + ' · ' + o.p);
  });
}

/* Carnet fiat style exchange (Binance) : asks en haut (rouge),
 * spread + prix oracle au milieu, bids en bas (vert). Paires
 * USD/{fiat} triées par activité, chips de sélection. */
function paintFxBook(root) {
  const box = qs('#fxbook', root), chips = qs('#fxpairs', root);
  if (!box || !chips) return;
  let pair = null;
  const fmt = (n, d = 6) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const load = (p) => {
    pair = p;
    tradingOrderbook(p).then((book) => {
      if (!qs('#fxbook', root)) return;
      const b = book || {};
      const quote = b.quote || String(p).split('/')[1] || '';
      const row = (l, side) => {
        const bg = side === 'ask' ? 'rgba(255,138,164,.10)' : 'rgba(159,232,189,.10)';
        const col = side === 'ask' ? '#ff8aa4' : '#9fe8bd';
        return '<div style="display:flex;padding:4px 14px;font-size:11px;background:' + bg + '">' +
          '<span style="flex:1;color:' + col + '">' + fmt(l.price) + '</span>' +
          '<span style="flex:1;color:var(--muted)">' + fmt(l.amount, 4) + '</span>' +
          '<span style="flex:1;color:var(--muted);text-align:right">' + fmt(l.price * l.amount, 2) + '</span></div>';
      };
      /* asks : meilleur (plus bas) collé au spread → tri décroissant ;
       * bids : meilleur (plus haut) en premier. */
      const asks = (b.asks || []).slice().sort((x, y) => y.price - x.price).slice(0, 10);
      const bids = (b.bids || []).slice().sort((x, y) => y.price - x.price).slice(0, 10);
      const bestAsk = asks.length ? Math.min(...asks.map((l) => l.price)) : null;
      const bestBid = bids.length ? Math.max(...bids.map((l) => l.price)) : null;
      const mid = b.oracle_price || b.last_price;
      const spread = bestAsk != null && bestBid != null ? bestAsk - bestBid : null;
      /* Colonnes style Binance : Ventes (asks, rouge) en haut,
       * Achats (bids, vert) en bas, spread + prix oracle au milieu. */
      const sideLabel = (t, col) =>
        '<div style="display:flex;padding:6px 14px 2px;font-size:9.5px;font-weight:800;' +
        'letter-spacing:.08em;text-transform:uppercase;color:' + col + '">' + t + '</div>';
      box.innerHTML =
        '<div style="display:flex;padding:4px 14px 2px;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em">' +
          '<span style="flex:1">Prix (' + esc(quote) + ')</span><span style="flex:1">Qté USD</span><span style="flex:1;text-align:right">Total</span></div>' +
        sideLabel('Ventes', '#ff8aa4') +
        asks.map((l) => row(l, 'ask')).join('') +
        '<div style="display:flex;align-items:center;gap:8px;padding:8px 14px;background:rgba(255,255,255,.045);border-top:1px solid var(--line);border-bottom:1px solid var(--line)">' +
          '<b style="flex:1;font-size:13px">' + fmt(mid != null ? mid : '—') + ' ' + esc(quote) + '</b>' +
          '<span class="tiny">' + (spread != null ? 'spread ' + fmt(spread) : 'oracle') + '</span>' +
          '<button class="btn sm ghost" data-fxtrade>Trader</button></div>' +
        sideLabel('Achats', '#9fe8bd') +
        bids.map((l) => row(l, 'bid')).join('') +
        (!(asks.length + bids.length) ? '<div class="empty" style="padding:10px">Carnet vide pour ' + esc(pair) + '.</div>' : '');
      qs('[data-fxtrade]', box)?.addEventListener('click', () => openMarket(pair));
    }).catch(() => {
      if (!qs('#fxbook', root)) return;
      box.innerHTML = '<div class="empty" style="padding:14px">Carnet indisponible — serveur injoignable.</div>';
    });
  };
  tradingMarkets().then((d) => {
    if (!qs('#fxpairs', root)) return;
    /* Toutes les devises fiat cotées — comme le sélecteur de paires
     * Binance : chaque devise locale a son chip, la rangée défile. */
    const markets = ((d && d.markets) || [])
      .slice().sort((a, b2) => (Number(b2.trades_24h) || 0) - (Number(a.trades_24h) || 0));
    if (!markets.length) {
      chips.innerHTML = '';
      box.innerHTML = '<div class="empty" style="padding:14px">Aucun marché fiat actif.</div>';
      return;
    }
    chips.innerHTML = markets.map((m) =>
      '<button class="chip' + (m.pair === pair ? ' on' : '') + '" data-fxpair="' + esc(m.pair) + '">USD/' + esc(m.quote) + '</button>').join('');
    on(root, '[data-fxpair]', 'click', (el) => {
      chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.fxpair === el.dataset.fxpair));
      load(el.dataset.fxpair);
    });
    load(markets[0].pair);
  }).catch(() => {
    if (!qs('#fxbook', root)) return;
    box.innerHTML = '<div class="empty" style="padding:14px">Marché indisponible — serveur injoignable.</div>';
  });
}

/* Onglet Marché : cours réels inline — BORB + crypto, sans action
 * (l'achat crypto se fait dans la Boutique, le fiat dans le carnet). */
function paintMarketTab(root) {
  const cbox = qs('#mktcrypto', root);
  if (!cbox) return;
  const fmtP = (n, d = 4) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const borbUsd = borbPriceUsd();
  const age = snapshotAgeLabel();
  const quote = (name, sub, price) =>
    '<div class="li" style="padding:10px 14px">' +
      '<span class="ico" style="background:rgba(168,85,247,.14);color:#d9bcff"><b style="font-size:10px">' + esc(name) + '</b></span>' +
      '<span class="txt"><b>' + esc(sub) + '</b><span>' + price + '</span></span></div>';
  cbox.innerHTML =
    quote('B', 'BORB — prix nœud', borbUsd > 0 ? '≈ ' + fmtP(borbUsd, 4) + ' USD' + (age ? ' · ' + age : '') : 'taux indisponible') +
    cryptoAssets().map((a) => {
      const eq = borbUsd > 0 ? fmtP(a.usd / borbUsd, 6) : '—';
      return quote(a.code, a.name, '≈ ' + fmtP(a.usd, 2) + ' USD · ' + eq + ' BORB');
    }).join('');
}

/* Marché › Cours : liste simple des paires fiat USD/{devise}
 * (prix oracle + trades 24 h) → toucher = fiche ordre openMarket. */
function paintCoursFiat(root) {
  const box = qs('#mktfiat', root);
  if (!box) return;
  const fmt = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 4 });
  tradingMarkets().then((d) => {
    if (!qs('#mktfiat', root)) return;
    const markets = (d && d.markets) || [];
    box.innerHTML = markets.length ? markets.slice(0, 15).map((mk) =>
      '<button class="li" data-mkpair="' + esc(mk.pair) + '" style="width:100%;text-align:left">' +
        '<span class="ico" style="background:rgba(47,124,246,.14);color:#9cc9ff"><b style="font-size:9px">' + esc(mk.quote) + '</b></span>' +
        '<span class="txt"><b>USD/' + esc(mk.quote) + '</b><span>1 USD = ' + fmt(mk.price) + ' ' + esc(mk.quote) +
        ' · ' + (mk.trades_24h || 0) + ' trades/24h</span></span>' +
        '<span class="go">' + icon('chev') + '</span></button>').join('')
      : '<div class="empty" style="padding:14px">Aucun marché actif.</div>';
    if (!root._mkpairBound) {
      root._mkpairBound = true;
      on(root, '[data-mkpair]', 'click', (el) => openMarket(el.dataset.mkpair));
    }
  }).catch(() => {
    if (qs('#mktfiat', root)) box.innerHTML =
      '<div class="empty" style="padding:14px">Marché indisponible — serveur injoignable.</div>';
  });
}

/* Marché › Publications : fil /api/publications — lecture, like,
 * publication (kind annonce/conférence/post, titre, prix). */
function paintPublications(root) {
  const feed = qs('#pubfeed', root);
  if (!feed) return;
  const kindBadge = { annonce: 'Annonce', conference: 'Conférence', publication: 'Post', status: 'Statut' };
  const paint = (list) => {
    if (!qs('#pubfeed', root)) return;
    root._pubList = list;
    feed.innerHTML = list.length ? list.map((p) => {
      const age = p.created_at ? Math.max(0, Math.floor(Date.now() / 1000 - p.created_at)) : 0;
      const ageTxt = age < 3600 ? Math.max(1, Math.floor(age / 60)) + ' min'
        : age < 86400 ? Math.floor(age / 3600) + ' h' : Math.floor(age / 86400) + ' j';
      return '<div class="li" style="padding:10px 14px;align-items:flex-start">' +
        '<span class="ico" style="background:rgba(251,191,36,.13);color:#fcd34d"><b style="font-size:8px">' +
          esc((kindBadge[p.kind] || 'Post').slice(0, 4).toUpperCase()) + '</b></span>' +
        '<span class="txt"><b>' + esc(p.title || '—') + '</b>' +
        (p.body ? '<span>' + esc(String(p.body).slice(0, 140)) + '</span>' : '') +
        '<span>' + esc(p.author_pseudo || 'membre') + ' · ' + ageTxt +
        (p.price ? ' · ' + Number(p.price).toLocaleString('fr-FR') + ' $' : '') + '</span></span>' +
        '<span style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:0 0 auto">' +
        '<button class="btn sm ghost" data-plike="' + esc(p.id) + '">' + icon('heart') + ' ' + (p.likes || 0) + '</button>' +
        '</span></div>';
    }).join('') : '<div class="empty" style="padding:16px">Aucune publication — sois le premier à publier.</div>';
  };
  /* Handler délégué unique (flag) — sinon chaque paint ajouterait un
   * listener et un like se déclencherait plusieurs fois. */
  if (!root._pubLikeBound) {
    root._pubLikeBound = true;
    on(root, '[data-plike]', 'click', async (el) => {
      const id = el.dataset.plike;
      const list = root._pubList || [];
      const p = list.find((x) => String(x.id) === String(id));
      if (!p) return;
      el.disabled = true;
      try {
        if (p.liked) { await publicationUnlike(id); p.liked = false; p.likes = Math.max(0, (p.likes || 1) - 1); }
        else { await publicationLike(id); p.liked = true; p.likes = (p.likes || 0) + 1; }
        paint(list);
      } catch (e) { toast(e && e.message ? e.message : 'Action impossible'); el.disabled = false; }
    });
  }
  publicationsList().then((d) => {
    const list = ((d && (d.publications || d.items)) || []);
    paint(list);
    list.slice(0, 10).forEach((p) => { publicationView(p.id).catch(() => {}); });
  }).catch(() => {
    if (qs('#pubfeed', root)) feed.innerHTML =
      '<div class="empty" style="padding:16px">Publications indisponibles — serveur injoignable.</div>';
  });
  /* Composer : feuille titre + texte + prix optionnel. */
  qs('#pubnew', root)?.addEventListener('click', () => {
    const m = sheet({
      title: 'Nouvelle publication',
      lead: 'Visible 7 jours — annonce, conférence ou post.',
      body:
        '<div class="fld"><label>Type</label><select class="inp" id="pkind">' +
          '<option value="annonce">Annonce</option><option value="conference">Conférence</option>' +
          '<option value="publication">Post</option></select></div>' +
        '<div class="fld"><label>Titre</label><input class="inp" id="ptitle" maxlength="80" placeholder="Titre"/></div>' +
        '<div class="fld"><label>Texte</label><textarea class="inp" id="pbody" rows="3" placeholder="Détails…"></textarea></div>' +
        '<div class="fld"><label>Prix (optionnel, $)</label><input class="inp" id="pprice" inputmode="decimal" placeholder="ex. 25"/></div>'
    });
    m.card.querySelector('#player, .sfoot, [data-close]') && null;
    const btn = document.createElement('button');
    btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Publier';
    btn.addEventListener('click', async () => {
      const kind = m.card.querySelector('#pkind').value;
      const title = (m.card.querySelector('#ptitle').value || '').trim();
      const body = (m.card.querySelector('#pbody').value || '').trim();
      const price = Number(m.card.querySelector('#pprice').value || 0) || undefined;
      if (!title) { toast('Titre requis'); return; }
      btn.disabled = true;
      try {
        const uq = (localStorage.getItem('uq_number') || '').trim();
        await publicationCreate({ kind, title, body: body || undefined, price, uq });
        m.close();
        toast('Publication en ligne');
        paintPublications(root);
      } catch (e) { toast(e && e.message ? e.message : 'Publication impossible'); btn.disabled = false; }
    });
    m.card.querySelector('.sbody')?.appendChild(btn);
  });
}

/* Marché › Earn : produits (APY), positions verrouillées, totaux
 * de récompenses — /api/trading/earn/*. */
function paintEarn(root) {
  const box = qs('#earnbox', root), posBox = qs('#earnpos', root);
  const uq = (localStorage.getItem('uq_number') || '').trim();
  if (!box || !posBox) return;
  if (!uq) {
    box.innerHTML = '<div class="empty" style="padding:16px">Connecte-toi pour voir Earn.</div>';
    posBox.innerHTML = '';
    return;
  }
  const fmt = (n, d = 2) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: d });
  earnContext(uq).then((ctx) => {
    if (!qs('#earnbox', root)) return;
    if (!ctx || ctx.status === 'error') {
      box.innerHTML = '<div class="empty" style="padding:16px">' + esc((ctx && ctx.message) || 'Earn indisponible.') + '</div>';
      return;
    }
    const prods = ctx.products || [];
    const pol = ctx.policy || {};
    box.innerHTML =
      '<p class="wz-h" style="margin:0 0 4px">Produits — rendement</p>' +
      (prods.length ? prods.map((p) =>
        '<div class="li" style="padding:9px 14px"><span class="txt"><b>' + esc(p.currency) + '</b>' +
        '<span>APY ' + fmt(p.apy_pct, 1) + '% · ' + fmt(p.daily_pct, 2) + '%/jour · staké ' + fmt(p.staked) + '</span></span>' +
        '<button class="btn sm ghost" data-earnbuy="' + esc(p.currency) + '">Staker</button></div>').join('')
        : '<div class="empty" style="padding:10px">Aucun produit actif.</div>') +
      '<p class="tiny" style="padding:8px 14px 0;margin:0">Verrou ' + (pol.lock_days || '—') + ' j · ' +
      'pénalité anticipée ' + fmt(pol.early_penalty_pct, 0) + '% · partage ' + fmt(pol.fee_share_pct, 0) + '%</p>';
    if (!root._earnBuyBound) {
      root._earnBuyBound = true;
      on(root, '[data-earnbuy]', 'click', (el) => earnSubscribeSheet(el.dataset.earnbuy));
    }
    const positions = ctx.positions || [];
    posBox.innerHTML = positions.length ? positions.map((p) =>
      '<div class="li" style="padding:9px 14px"><span class="txt"><b>' + esc(p.currency) + '</b>' +
      '<span>' + fmt(p.principal) + ' + ' + fmt(p.rewards) + ' récompenses · ' +
      (p.can_withdraw ? 'retirable' : 'encore ' + (p.days_left || 0) + ' j') + '</span></span>' +
      (p.can_withdraw
        ? '<button class="btn sm ghost" data-earnwd="' + p.id + '">Retirer</button>'
        : '<span class="tiny">🔒</span>') + '</div>').join('')
      : '<div class="empty" style="padding:12px">Aucune position — stake via « Staker ».</div>';
    if (!root._earnWdBound) {
      root._earnWdBound = true;
      on(root, '[data-earnwd]', 'click', (el) => earnWithdrawSheet(Number(el.dataset.earnwd)));
    }
  }).catch(() => {
    if (qs('#earnbox', root)) box.innerHTML =
      '<div class="empty" style="padding:16px">Earn indisponible — serveur injoignable.</div>';
  });
  /* Série de récompenses 30 j. */
  earnRewards(uq, '30j').then((d) => {
    if (!qs('#earnbox', root) || !d || d.status === 'error') return;
    const totaux = (d.totaux || []).map((t) => fmt(t.total) + ' ' + t.currency).join(' · ');
    const n = document.createElement('p');
    n.className = 'tiny'; n.style.cssText = 'padding:8px 14px 0;margin:0';
    n.textContent = '30 j : ' + (d.recompenses_comptees || 0) + ' récompenses' +
      (totaux ? ' · ' + totaux : '') + ' · ' + (d.points || 0) + ' pts';
    box.appendChild(n);
  }).catch(() => {});
}

function earnSubscribeSheet(currency) {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  const m = sheet({
    title: 'Staker ' + currency,
    lead: 'Fonds verrouillés ' + '— voir la politique ci-dessus. PIN requis.',
    body:
      '<div class="fld"><label>Montant ' + esc(currency) + '</label>' +
      '<input class="inp" id="eamt" inputmode="decimal" placeholder="0,00"/></div>' +
      '<div class="fld"><label>Code PIN</label><input class="inp" id="epin" type="password" inputmode="numeric" maxlength="6" placeholder="PIN"/></div>'
  });
  const btn = document.createElement('button');
  btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Confirmer le staking';
  btn.addEventListener('click', async () => {
    const amount = Number(m.card.querySelector('#eamt').value || 0);
    const pin = m.card.querySelector('#epin').value || '';
    if (!(amount > 0)) { toast('Montant invalide'); return; }
    btn.disabled = true;
    try {
      const r = await earnSubscribe({ uq, currency, amount, pin });
      if (r && r.status === 'success') { m.close(); toast('Position ouverte'); }
      else toast((r && r.message) || 'Staking refusé');
    } catch (e) { toast(e && e.message ? e.message : 'Staking impossible'); }
    btn.disabled = false;
  });
  m.card.querySelector('.sbody')?.appendChild(btn);
}

function earnWithdrawSheet(positionId) {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  const m = sheet({
    title: 'Retirer la position',
    lead: 'Principal + récompenses reversés sur ton solde. PIN requis.',
    body: '<div class="fld"><label>Code PIN</label>' +
      '<input class="inp" id="ewpin" type="password" inputmode="numeric" maxlength="6" placeholder="PIN"/></div>'
  });
  const btn = document.createElement('button');
  btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Retirer';
  btn.addEventListener('click', async () => {
    const pin = m.card.querySelector('#ewpin').value || '';
    btn.disabled = true;
    try {
      const r = await earnWithdraw({ uq, position_id: positionId, pin });
      if (r && r.status === 'success') { m.close(); toast('Retrait effectué'); }
      else toast((r && r.message) || 'Retrait refusé');
    } catch (e) { toast(e && e.message ? e.message : 'Retrait impossible'); }
    btn.disabled = false;
  });
  m.card.querySelector('.sbody')?.appendChild(btn);
}

/* Marché › Perf. : /api/trading/performance/{uq}?periode= —
 * exécutions, positions ouvertes, totaux par devise. */
function paintPerf(root) {
  const box = qs('#perfbox', root);
  if (!box) return;
  const uq = (localStorage.getItem('uq_number') || '').trim();
  let periode = '30j';
  const fmt = (n, d = 2) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const load = (p) => {
    periode = p;
    tradingPerformance(uq, p).then((d) => {
      if (!qs('#perfbox', root)) return;
      if (!d || d.status === 'error') {
        box.innerHTML = '<div class="empty" style="padding:16px">' + esc((d && d.message) || 'Performance indisponible.') + '</div>';
        return;
      }
      const devises = d.devises || [];
      const pos = d.positions_ouvertes || [];
      box.innerHTML =
        '<div class="kpis" style="padding:0 0 10px">' +
          '<div class="kpi"><div class="k">Exécutions</div><div class="v">' + fmt(d.executions_comptees || 0, 0) + '</div></div>' +
          '<div class="kpi"><div class="k">Positions</div><div class="v">' + pos.length + '</div></div>' +
          '<div class="kpi"><div class="k">Non appariées</div><div class="v">' + fmt(d.lots_non_apparies || 0, 0) + '</div></div></div>' +
        '<p class="wz-h" style="margin:0 0 4px">Totaux par devise (' + esc(periode) + ')</p>' +
        (devises.length ? devises.map((v) =>
          '<div class="li" style="padding:8px 14px"><span class="txt"><b>' + esc(v.currency || v.devise || '') + '</b></span>' +
          '<span class="val">' + fmt(v.total ?? v.montant ?? v.amount) + '</span></div>').join('')
          : '<div class="empty" style="padding:10px">Aucune exécution sur la période.</div>') +
        (pos.length ? '<p class="wz-h" style="margin:12px 0 4px">Positions ouvertes</p>' + pos.map((x) =>
          '<div class="li" style="padding:8px 14px"><span class="txt"><b>' + esc(x.pair || '') + '</b>' +
          '<span>' + fmt(x.quantite, 6) + ' @ ' + fmt(x.prix_moyen, 4) + '</span></span></div>').join('') : '');
    }).catch(() => {
      if (qs('#perfbox', root)) box.innerHTML =
        '<div class="empty" style="padding:16px">Performance indisponible — serveur injoignable.</div>';
    });
  };
  if (!root._perfBound) {
    root._perfBound = true;
    on(root, '[data-per]', 'click', (el) => {
      root.querySelectorAll('[data-per]').forEach((b) => b.classList.toggle('on', b === el));
      load(el.dataset.per);
    });
  }
  load(periode);
}

/* Onglet Conversion : page dédiée — soldes, sens, aperçu live, PIN. */
function paintConversionTab(root) {
  const balBox = qs('#convbal', root), dirBox = qs('#convdir', root),
    curPick = qs('#ccurpick', root), curLabel = qs('#ccur-label', root),
    amtInp = qs('#camt', root), getEl = qs('#cget', root), infoEl = qs('#cinfo', root);
  if (!balBox || !dirBox || !curPick || !curLabel) return;
  let dir = 'sell', cur = 'USD'; // sell = BORB→devise · buy = devise→BORB
  const fmtN = (n, d = 2) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const fmtR = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 6 });
  /* Soldes : uniquement la paire concernée (BORB + devise choisie) —
   * le portefeuille complet vit dans l'onglet Portefeuille. */
  const paintBal = () => {
    const b = walletBalances();
    const c = b.currencies.find((x) => x.code === cur);
    balBox.innerHTML =
      '<span class="cb-chip borb">' + icon('shield') + '<b>' + fmtN(b.borb, 4) + '</b> BORB</span>' +
      '<span class="cb-chip fiat"><b>' + fmtN(c ? c.balance : 0) + '</b> ' + esc(cur) + '</span>';
  };
  const preview = () => {
    const amt = Number(amtInp.value || 0);
    const borbUsd = borbPriceUsd(), fx = fiatRate(cur);
    if (!(amt > 0) || !(borbUsd > 0) || !(fx > 0)) { getEl.textContent = '≈ —'; return; }
    /* sell : BORB→devise = amt × prixUSD × taux fiat · buy : devise→BORB */
    const got = dir === 'sell' ? amt * borbUsd * fx : amt / (fx * borbUsd);
    getEl.textContent = '≈ ' + fmtR(got) + (dir === 'sell' ? ' ' + cur : ' BORB');
    if (infoEl) {
      const age = snapshotAgeLabel();
      infoEl.textContent = 'Taux ' + (age || 'live') + ' · 1 BORB ≈ ' + fmtR(borbUsd * fx) + ' ' + cur;
    }
  };
  dirBox.querySelectorAll('[data-cd]').forEach((b) => b.addEventListener('click', () => {
    dir = b.dataset.cd;
    dirBox.querySelectorAll('[data-cd]').forEach((x) => x.classList.toggle('on', x === b));
    preview();
  }));
  /* Sélecteur de devise : petit bouton → feuille listant les 41
   * devises du catalogue avec solde détenu + taux de référence. */
  curPick.addEventListener('click', () => {
    const b = walletBalances();
    const held = {};
    b.currencies.forEach((c) => { held[c.code] = Number(c.balance) || 0; });
    const m = sheet({
      title: 'Choisir la devise',
      lead: CATALOG_FIAT.length + ' devises · solde affiché si détenu',
      wide: true,
      body: '<div class="list" style="margin:0 -16px">' + CATALOG_FIAT.map((c) => {
        const h = held[c];
        const ref = fiatRate(c);
        return '<button class="li" data-curpick="' + c + '" style="width:100%;text-align:left;' +
          (c === cur ? 'background:rgba(168,85,247,.1)' : '') + '">' +
          '<span class="ico" style="background:rgba(168,85,247,.14);color:#d9bcff"><b style="font-size:9px">' + c + '</b></span>' +
          '<span class="txt"><b>' + esc(c) + '</b><span>' +
          (h > 0 ? 'solde ' + fmtN(h) + ' ' + c : 'rien détenu') +
          (ref > 0 ? ' · 1 USD ≈ ' + fmtR(ref) + ' ' + c : '') + '</span></span>' +
          (c === cur ? '<span class="go">' + icon('check') + '</span>' : '') + '</button>';
      }).join('') + '</div>'
    });
    m.card.querySelectorAll('[data-curpick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cur = btn.dataset.curpick;
        curLabel.textContent = cur;
        m.close();
        paintBal();
        preview();
      });
    });
  });
  amtInp.addEventListener('input', preview);
  loadWallet().then(() => { paintBal(); preview(); });
  /* Confirmation = événement : la feuille récapitule l'opération et
   * demande le PIN à ce moment-là (plus de champ PIN dans la page). */
  qs('#cdogo', root)?.addEventListener('click', () => {
    const amt = Number(amtInp.value || 0);
    if (!(amt > 0)) { toast('Montant invalide'); return; }
    const from = dir === 'sell' ? 'BORB' : cur;
    const to = dir === 'sell' ? cur : 'BORB';
    const gotTxt = getEl.textContent.replace(/^≈\s*/, '');
    const m = sheet({
      title: 'Confirmer la conversion',
      lead: 'Vérifie le récapitulatif puis entre ton PIN.',
      body:
        '<div class="conv-recap" style="margin-bottom:10px">' +
          '<div class="li" style="cursor:default"><span class="txt"><b>' + fmtN(amt) + ' ' + from + '</b>' +
            '<span>devise source</span></span></div>' +
          '<div class="li" style="cursor:default"><span class="txt"><b>' + gotTxt + '</b>' +
            '<span>tu recevras (≈)</span></span></div>' +
        '</div>' +
        '<div class="fld"><label>Code PIN</label>' +
          '<input class="inp" id="cpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••"/></div>'
    });
    const btn = document.createElement('button');
    btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Confirmer ' + fmtN(amt) + ' ' + from;
    btn.addEventListener('click', async () => {
      const pin = m.card.querySelector('#cpin').value || '';
      if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); return; }
      btn.disabled = true;
      try {
        const uq = localStorage.getItem('uq_number') || '';
        const r = await convertAssets(uq, from, to, amt, pin);
        if (r.ok) {
          m.close();
          toast('≈ ' + (r.got != null ? fmtR(r.got) : '—') + ' ' + to + ' crédités' + (r.local ? ' (synchro en attente)' : ''));
          amtInp.value = '';
          loadWallet(true).then(() => { paintBal(); preview(); });
        } else toast(r.error || 'Conversion refusée');
      } catch (e) { toast(e && e.message ? e.message : 'Conversion impossible'); }
      btn.disabled = false;
    });
    m.card.querySelector('.sbody')?.appendChild(btn);
  });
  preview();
}

/* Portefeuille (ex-Mon trading) : wallet complet façon Binance —
 * total estimé, soldes par rôle (disponible / en ordre / séquestre),
 * réserves des ordres, P2P, activité 24 h.
 * Source unique : /api/trading/overview/{uq} (soldes fiat+crypto des
 * multi_wallets) + ledger nœud pour le BORB — la route exclut BORB. */
function paintTradingTab(root) {
  const box = qs('#tradingbox', root);
  if (!box) return;
  const uq = (localStorage.getItem('uq_number') || '').trim();
  const fmt = (n, dd = 2) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: dd });
  const fmtQ = (n, dd = 4) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: dd });
  const assetRow = (code, name, qty, usdV, role) =>
    '<div class="li" style="padding:10px 14px">' +
      '<span class="ico" style="background:rgba(168,85,247,.13);color:#d9bcff"><b style="font-size:9px">' + esc(code) + '</b></span>' +
      '<span class="txt"><b>' + esc(name) + '</b><span>' + fmtQ(qty) + ' ' + esc(code) +
        (role ? ' · ' + esc(role) : '') + '</span></span>' +
      '<span class="val" style="font-weight:700">' +
        (usdV != null ? '≈ ' + fmt(usdV) + ' $' : '—') + '</span></div>';
  const sec = (t) => '<p class="wz-h" style="margin:14px 0 4px">' + t + '</p>';
  const row = (a, b, c) =>
    '<div class="li" style="padding:9px 14px"><span class="txt"><b>' + esc(a) + '</b>' +
    (b ? '<span>' + esc(b) + '</span>' : '') + '</span>' +
    (c ? '<span class="val">' + esc(c) + '</span>' : '') + '</div>';

  Promise.all([tradingOverview(uq).catch(() => null), loadWallet().catch(() => null)]).then(([d]) => {
    if (!qs('#tradingbox', root)) return;
    const pf = (d && d.portfolio) || {}, ord = (d && d.orders) || {},
      tr = (d && d.trades) || {}, p2p = (d && d.p2p) || {}, mkt = (d && d.markets) || {};
    const bal = walletBalances();
    const borbUsd = borbPriceUsd();
    const borbFrozen = bal.frozen / 100; // points → BORB
    const borbVal = borbUsd > 0 ? bal.borb * borbUsd : null;

    /* --- Actifs : BORB (ledger nœud, hors des multi_wallets) +
     * chaque solde fiat/crypto avec sa valorisation oracle.
     * Les soldes fiat/crypto viennent de l'overview backend ; si elle
     * est indisponible, walletBalances() offre déjà le même détail. --- */
    const resByCur = {};
    (ord.reserved || []).forEach((r) => {
      resByCur[r.currency] = (resByCur[r.currency] || 0) + (Number(r.amount) || 0);
    });
    const assets = [assetRow('BORB', 'Borb — ledger nœud', bal.borb, borbVal,
      borbFrozen > 0 ? 'dispo ' + fmtQ(Math.max(0, bal.borb - borbFrozen)) + ' · séquestre ' + fmtQ(borbFrozen) : 'disponible')];
    /* Valorisation de secours quand l'overview manque : fiat ≈
     * solde / taux (1 USD ≈ fx unités de devise). */
    const fallbackUsd = (s) => {
      if (s.usd_value != null) return s.usd_value;
      const fx = fiatRate(s.code);
      return fx > 0 ? Number(s.balance || 0) / fx : null;
    };
    const pfBalances = (d && d.portfolio && d.portfolio.balances) ||
      (bal.currencies || []).map((c) => ({ code: c.code, balance: c.balance, usd_value: null }));
    pfBalances.forEach((s) => {
      if (!s || Number(s.balance || 0) === 0) return;
      const locked = resByCur[s.code] || 0;
      assets.push(assetRow(s.code, s.code, s.balance, fallbackUsd(s),
        locked > 0 ? 'disponible · en ordre ' + fmtQ(locked) : 'disponible'));
    });

    /* --- Réserves : fonds immobilisés par les ordres limites ouverts. --- */
    const resRows = (ord.reserved || []).map((r) =>
      '<div class="li" style="padding:8px 14px"><span class="txt"><b>' + esc(r.currency) + '</b>' +
      '<span>' + fmtQ(r.amount) + ' immobilisé' + (ord.open ? ' · ' + ord.open + ' ordre(s) ouvert(s)' : '') + '</span></span>' +
      '<span class="val">' + (r.usd_value != null ? '≈ ' + fmt(r.usd_value) + ' $' : '—') + '</span></div>').join('');

    /* Totaux : estimé = dispo + réserves + BORB (hors portfolio). */
    const fiatUsd = pfBalances.reduce((a, s) => a + (fallbackUsd(s) || 0), 0);
    const totalUsd = (pf.total_usd != null ? pf.total_usd : fiatUsd) + (borbVal || 0);
    const lockedUsd = (pf.locked_usd || 0) + (borbFrozen > 0 && borbUsd > 0 ? borbFrozen * borbUsd : 0);
    const dispoUsd = (pf.available_usd != null ? pf.available_usd : fiatUsd) +
      (borbVal != null ? Math.max(0, bal.borb - borbFrozen) * borbUsd : 0);

    box.innerHTML =
      (d ? '' : '<div class="empty" style="padding:10px 14px;margin:0 14px 8px">' +
        'Vue d’ensemble indisponible — soldes locaux affichés.</div>') +
      /* Hero portefeuille — façon page Wallet de Binance. */
      '<div style="padding:6px 14px 10px;text-align:center">' +
        '<div class="tiny" style="text-transform:uppercase;letter-spacing:.08em">Total estimé</div>' +
        '<div style="font-size:24px;font-weight:800">≈ ' + fmt(totalUsd) + ' $</div>' +
        '<div class="tiny">' + (pf.display_currency && pf.display_currency !== 'USD'
          ? fmt(pf.total_display || totalUsd) + ' ' + esc(pf.display_currency) + ' · ' : '') +
          '1 BORB ≈ ' + (borbUsd > 0 ? fmt(borbUsd, 4) : '—') + ' $</div></div>' +
      '<div class="kpis" style="padding:0 14px 10px">' +
        '<div class="kpi"><div class="k">Disponible</div><div class="v">≈ ' + fmt(dispoUsd) + ' $</div></div>' +
        '<div class="kpi"><div class="k">En ordre</div><div class="v">≈ ' + fmt(lockedUsd) + ' $</div></div>' +
        '<div class="kpi"><div class="k">BORB</div><div class="v">' + fmtQ(bal.borb) + '</div></div></div>' +
      sec('Actifs') +
      (assets.length ? assets.join('') : '<div class="empty" style="padding:10px">Aucun solde.</div>') +
      (pf.non_evaluees && pf.non_evaluees.length ?
        '<p class="tiny" style="padding:4px 14px 0">Non valorisées : ' + pf.non_evaluees.map(esc).join(', ') + '</p>' : '') +
      sec('Réserves — ordres ouverts') +
      (resRows || '<div class="empty" style="padding:10px">Aucune réserve.</div>') +
      sec('Activité') +
      row('Trades 24 h', fmt(tr.count_24h || 0, 0) + ' trade(s)', '≈ ' + fmt(tr.volume_usd_24h) + ' $') +
      row('Total trades', fmt(tr.count_total || 0, 0), '') +
      row('P2P', fmt(p2p.active || 0, 0) + ' en cours', fmt(p2p.completed || 0, 0) + ' terminés') +
      row('Marché', fmt(mkt.pairs || 0, 0) + ' paires', fmt(mkt.trades_24h || 0, 0) + ' trades 24 h') +
      ((tr.last || []).length ? sec('Derniers trades') + tr.last.slice(0, 6).map((t) =>
        row(t.pair || '', (t.side === 'buy' ? 'achat' : 'vente') + ' · ' + fmtQ(t.amount || t.total, 4),
          fmt(t.price, 4))).join('') : '');
  }).catch(() => {
    if (qs('#tradingbox', root)) box.innerHTML =
      '<div class="empty" style="padding:16px">Serveur injoignable — réessaie plus tard.</div>';
  });
}

/* KPIs du guide trading : vraies stats du moteur, pas le seed. */
function paintGuideStats(root) {
  const box = qs('#guidestats', root);
  if (!box) return;
  const fail = () => {
    if (!qs('#guidestats', root)) return;
    box.innerHTML =
      '<div class="kpi"><div class="k">marchés</div><div class="v">—</div></div>' +
      '<div class="kpi"><div class="k">trades 24 h</div><div class="v">—</div></div>' +
      '<div class="kpi"><div class="k">données</div><div class="v">indispo.</div></div>';
  };
  tradingMarkets().then((d) => {
    if (!qs('#guidestats', root)) return;
    const markets = (d && d.markets) || [];
    const trades = markets.reduce((s, m) => s + (Number(m.trades_24h) || 0), 0);
    box.innerHTML =
      '<div class="kpi"><div class="k">marchés</div><div class="v">' + markets.length + '</div></div>' +
      '<div class="kpi"><div class="k">trades 24 h</div><div class="v">' + trades.toLocaleString('fr-FR') + '</div></div>' +
      '<div class="kpi"><div class="k">données</div><div class="v">oracle</div></div>';
  }).catch(fail);
}

/* Détail d'une paire : carnet (bids/asks), derniers trades, passage
 * d'ordre market/limit avec PIN, et mes ordres ouverts + annulation. */
function openMarket(pair) {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  const m = sheet({
    title: 'Marché ' + pair,
    lead: 'Carnet d’ordres public — exécution à l’oracle pour les ordres au marché.',
    body: '<div class="empty" style="padding:16px">Chargement du carnet…</div>'
  });
  Promise.all([tradingOrderbook(pair), tradingTrades(pair), uq ? tradingOrders(uq) : Promise.resolve(null)])
    .then(([book, trades, mine]) => {
      const b = book || {}, t = trades || {}, mo = mine || {};
      const fmtP = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 6 });
      const lvl = (arr, color) => (arr || []).slice(0, 6).map((l) =>
        '<div class="li" style="padding:7px 14px"><span class="txt"><b style="color:' + color + '">' +
        fmtP(l.price) + '</b><span>' + fmtP(l.amount) + ' ' + esc(b.base || 'USD') +
        ' · ' + (l.orders || 0) + ' ordre(s)</span></span>' +
        '<span class="val" style="color:var(--muted);font-size:11px">' + fmtP(l.price * l.amount) + '</span></div>').join('');
      const asks = lvl(b.asks, '#ff8aa4'), bids = lvl(b.bids, '#9fe8bd');
      const tr = ((t.trades) || []).slice(0, 8).map((x) =>
        '<div class="li" style="padding:6px 14px"><span class="txt"><b>' + fmtP(x.price) + '</b>' +
        '<span>' + fmtP(x.amount) + ' · ' + esc(x.side === 'buy' ? 'achat' : 'vente') + '</span></span>' +
        '<span class="val" style="color:var(--muted);font-size:10px">' +
        new Date((x.created_at || 0) * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '</span></div>').join('');
      const orders = (mo.orders || []).filter((o) => o.status === 'open' || o.status === 'Open');
      m.card.querySelector('.sbody').innerHTML =
        '<div class="conv-res" style="margin-bottom:10px"><span>Prix oracle · ' + esc(pair) + '</span>' +
        '<b>' + fmtP(b.oracle_price || b.last_price || '—') + '</b></div>' +
        '<p class="wz-h" style="margin-top:0">Vente (asks)</p>' + (asks || '<div class="empty" style="padding:8px">—</div>') +
        '<p class="wz-h">Achat (bids)</p>' + (bids || '<div class="empty" style="padding:8px">—</div>') +
        '<p class="wz-h">Derniers trades</p>' + (tr || '<div class="empty" style="padding:8px">—</div>') +
        (uq ? '<p class="wz-h">Passer un ordre</p>' +
          '<div class="conv-dir" style="margin-bottom:8px">' +
            '<button data-oside="buy" class="on">Acheter USD</button>' +
            '<button data-oside="sell">Vendre USD</button></div>' +
          '<div class="conv-dir" style="margin-bottom:8px">' +
            '<button data-otype="market" class="on">Marché</button>' +
            '<button data-otype="limit">Limite</button></div>' +
          '<div class="conv-row" style="margin-bottom:8px"><input class="inp" id="oamt" inputmode="decimal" placeholder="Montant USD" style="flex:1"/>' +
          '<input class="inp" id="oprice" inputmode="decimal" placeholder="Prix" style="width:34%;display:none"/></div>' +
          '<div class="conv-pin"><input class="inp" id="opin" type="password" inputmode="numeric" maxlength="6" placeholder="••••••"/>' +
          '<span class="lock">' + icon('lock') + '</span></div>' +
          '<button class="btn" style="width:100%;margin-top:10px" data-ogo>Envoyer l’ordre</button>' :
          '<p class="tiny">Connecte-toi pour trader.</p>') +
        (orders.length ? '<p class="wz-h">Mes ordres ouverts</p>' + orders.map((o) =>
          '<div class="li"><span class="txt"><b>' + esc(o.side === 'buy' ? 'Achat' : 'Vente') + ' ' +
          fmtP(o.amount) + ' USD</b><span>' + esc(o.order_type || '') + ' @ ' + fmtP(o.price) + '</span></span>' +
          '<button class="btn sm ghost" data-ocancel="' + o.id + '">Annuler</button></div>').join('') : '');
      /* interactions */
      const body = m.card.querySelector('.sbody');
      let oside = 'buy', otype = 'market';
      body.querySelectorAll('[data-oside]').forEach((b2) => b2.addEventListener('click', () => {
        oside = b2.dataset.oside; body.querySelectorAll('[data-oside]').forEach((x) => x.classList.toggle('on', x === b2));
      }));
      body.querySelectorAll('[data-otype]').forEach((b2) => b2.addEventListener('click', () => {
        otype = b2.dataset.otype; body.querySelectorAll('[data-otype]').forEach((x) => x.classList.toggle('on', x === b2));
        const pr = body.querySelector('#oprice'); if (pr) pr.style.display = otype === 'limit' ? '' : 'none';
      }));
      body.querySelector('[data-ogo]')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const amount = Number(String(body.querySelector('#oamt').value).replace(',', '.'));
        const price = Number(String(body.querySelector('#oprice').value).replace(',', '.'));
        const pin = body.querySelector('#opin').value.trim();
        if (!(amount > 0)) { toast('Montant USD invalide'); return; }
        if (otype === 'limit' && !(price > 0)) { toast('Prix limite requis'); return; }
        btn.disabled = true;
        try {
          const r = await tradingOrderCreate({ uq, pair, side: oside, type: otype, amount,
            ...(otype === 'limit' ? { price } : {}), pin });
          if (r && r.status === 'success') {
            toast((oside === 'buy' ? 'Achat' : 'Vente') + ' ' + amount + ' USD ' +
              (r.execution === 'oracle' ? 'exécuté à l’oracle' : 'placé en limite'));
            loadWallet(true).then(() => window.__uqRender?.());
            m.close();
          } else { btn.disabled = false; toast((r && r.message) || 'Ordre refusé'); }
        } catch (err) { btn.disabled = false; toast(err.message || 'Ordre impossible'); }
      });
      body.querySelectorAll('[data-ocancel]').forEach((b2) => b2.addEventListener('click', async () => {
        try {
          const r = await tradingOrderCancel(Number(b2.dataset.ocancel), uq);
          if (r && r.status === 'success') { toast('Ordre annulé'); m.close(); openMarket(pair); }
          else toast((r && r.message) || 'Annulation refusée');
        } catch (err) { toast(err.message || 'Annulation impossible'); }
      }));
    })
    .catch(() => {
      m.card.querySelector('.sbody').innerHTML =
        '<div class="empty" style="padding:16px">Carnet indisponible — serveur injoignable.</div>';
    });
}

/* ---- Crypto : catalogue à taux officiels, achat en BORB ----
 * Chaque actif affiche son prix USD officiel + équivalent BORB +
 * solde détenu (soldes crypto = trading uniquement). */
function paintCryptoBox(root) {
  const box = qs('#cryptobox', root);
  if (!box) return;
  loadWallet().then(() => {
    if (!qs('#cryptobox', root)) return;
    const assets = cryptoAssets();
    const held = cryptoHeld();
    if (!assets.length) {
      box.innerHTML = '<div class="empty" style="padding:14px">Taux crypto indisponibles pour le moment.</div>';
      return;
    }
    box.innerHTML = assets.map((a) => {
      const h = held[a.code] || 0;
      const fmtUsd = Math.round(a.usd).toLocaleString('fr-FR');
      const fmtBorb = a.borbUsd > 0
        ? (a.usd / a.borbUsd).toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : '—';
      return '<div class="li"><span class="ico" style="background:rgba(251,191,36,.13);color:#fcd34d">' +
          '<b style="font-size:10px">' + a.code + '</b></span>' +
        '<span class="txt"><b>' + esc(a.name) + ' · ' + a.code + '</b><span>' +
        '1 ' + a.code + ' = ' + fmtUsd + ' USD ≈ ' + fmtBorb + ' BORB' +
        (h > 0 ? ' · solde ' + h.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) : '') +
        '</span></span>' +
        '<button class="btn sm ghost" data-buycrypto="' + a.code + '">Acheter</button></div>';
    }).join('');
    on(root, '[data-buycrypto]', 'click', (el) => openBuyCrypto(el.dataset.buycrypto));
  });
}

/* Feuille d'achat crypto : montant en BORB → aperçu crypto → PIN.
 * Même moteur que la conversion (convertAssets) : local + file de
 * synchro hors-ligne, API wallets/convert en ligne. */
function openBuyCrypto(code) {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  if (!uq) { toast('Connecte-toi pour acheter'); return; }
  const asset = cryptoAssets().find((a) => a.code === code);
  if (!asset || !(asset.usd > 0) || !(asset.borbUsd > 0)) { toast('Taux ' + code + ' indisponible'); return; }
  const off = walletBalances().online === false;
  const m = sheet({
    title: 'Acheter ' + asset.name,
    lead: 'Paie en BORB au taux officiel — tu reçois du ' + code + ' sur ton portefeuille trading.',
    body:
      '<div class="wz-recap"><span class="conv-cur borb">' + icon('shield') + ' BORB</span>' +
      '<span class="wz-arrow">' + icon('refresh') + '</span>' +
      '<span class="conv-cur crypto">' + code + '</span></div>' +
      '<label class="wz-amt"><input id="cyamt" inputmode="decimal" placeholder="0" autocomplete="off"/>' +
      '<span class="wz-unit">BORB</span></label>' +
      '<div class="conv-res off" id="cyprev"><span>Tu recevras</span><b>—</b></div>' +
      '<p class="tiny" style="margin:8px 0 10px">1 ' + code + ' ≈ ' +
        (asset.usd / asset.borbUsd).toLocaleString('fr-FR', { maximumFractionDigits: 6 }) +
        ' BORB' + (off ? ' · mode hors-ligne' : '') + '</p>' +
      '<div class="conv-pin"><input class="inp" id="cypin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••"/>' +
      '<span class="lock">' + icon('lock') + '</span></div>',
    actions: '<button class="btn" style="width:100%" data-go>Acheter</button>'
  });
  const inp = m.card.querySelector('#cyamt');
  const pinEl = m.card.querySelector('#cypin');
  const prev = m.card.querySelector('#cyprev');
  const amtOf = () => Number(String(inp.value).replace(',', '.')) || 0;
  const qtyOf = () => { const a = amtOf(); return a > 0 ? (a * asset.borbUsd) / asset.usd : 0; };
  const paint = () => {
    const a = amtOf(), q = qtyOf();
    const ok = q > 0 && a <= walletBalances().borb + 1e-9;
    prev.classList.toggle('off', !ok);
    prev.querySelector('b').textContent = ok
      ? '≈ ' + q.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) + ' ' + code : '—';
    prev.querySelector('span').textContent = ok ? 'Tu recevras'
      : (a > 0 ? 'Montant indisponible' : 'Tu recevras');
  };
  inp.addEventListener('input', paint);
  paint();
  m.card.querySelector('[data-go]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const amt = amtOf(), pin = pinEl.value.trim();
    btn.disabled = true;
    const r = await convertAssets(uq, 'BORB', code, amt, pin);
    if (!r.ok) { btn.disabled = false; toast(r.error || 'Achat impossible'); return; }
    m.close();
    toast('≈ ' + (r.got != null ? r.got.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) : '—') +
      ' ' + code + ' achetés' + (r.local ? ' (synchro en attente)' : ''));
    loadWallet(true).then(() => window.__uqRender?.());
    window.__uqRender?.();
  });
}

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
  if (tab !== 'p2p') return;

  /* ---- Soldes réels : même source que le coffre (loadWallet → W) ----
   * Réduits à la paire concernée (BORB + devise choisie) — le
   * portefeuille complet vit dans l'onglet Portefeuille. */
  let pcur = 'USD';
  const balBox = qs('#p2pbal', root);
  const paintP2pBal = () => {
    if (!balBox) return;
    const b = walletBalances();
    const fmtN = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 8 });
    const chips = ['<span class="cb-chip borb">' + icon('shield') + '<b>' + fmtN(b.borb) + '</b> BORB</span>'];
    const c = b.currencies.find((x) => x.code === pcur);
    chips.push('<span class="cb-chip fiat"><b>' + fmtN(c ? c.balance : 0) + '</b> ' + esc(pcur) + '</span>');
    if (b.frozen > 0) chips.push('<span class="cb-chip"><b>' + (b.frozen / 100).toFixed(2) + '</b> BORB gelés</span>');
    balBox.innerHTML = chips.join('');
  };
  const fmtRate = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 4 });
  loadWallet().then(() => { paintP2pBal(); paintMktHead(); });

  /* ---- Mes offres publiées : filtrées du carnet public par uq,
   * annulation réelle POST /offers/{id}/cancel (backend). ---- */
  const paintMyOffers = () => {
    const box = qs('#myoffers', root);
    if (!box) return;
    const mine = bookOffers.filter((o) => uqNum && String(o.uq || '').toUpperCase() === uqNum.toUpperCase());
    if (!mine.length) {
      box.innerHTML = '<div class="empty" style="padding:14px">Aucune offre active — publie la tienne ci-dessous.</div>';
      return;
    }
    box.innerHTML = mine.map((o) => {
      const reste = Number(o.remaining_borb) > 0 ? o.remaining_borb : Number(o.remaining) || 0;
      return '<div class="li"><span class="ico" style="background:rgba(168,85,247,.12);color:#e3cdff">' + icon(o.side === 'sell' ? 'trendup' : 'trenddown') + '</span>' +
        '<span class="txt"><b>' + (o.side === 'sell' ? 'Vente' : 'Achat') + ' · ' + fmtRate(o.rate) + ' ' + esc(o.currency) + '/BORB</b>' +
        '<span>reste ' + fmtRate(reste) + ' ' + (o.amount_unit === 'BORB' ? 'BORB' : esc(o.currency)) + '</span></span>' +
        '<button class="btn sm ghost" data-mycancel="' + o.id + '">Retirer</button></div>';
    }).join('');
    on(root, '[data-mycancel]', 'click', async (el) => {
      const id = el.dataset.mycancel;
      try {
        const r = await p2pOfferCancel(id, { uq: uqNum });
        if (r && r.status === 'success') { toast('Offre retirée du carnet'); loadBook(); }
        else toast((r && r.message) || 'Retrait refusé');
      } catch (err) { toast(err && err.message ? err.message : 'Retrait impossible'); }
    });
  };

  /* ---- Mes ordres P2P réels : escrow /api/p2p/market/orders/{uq} ----
   * Statuts : pending_payment → paid → completed (litige = disputed).
   * Actions réelles : annulation (pending_payment), libération vendeur
   * (paid → complete, idempotence), non-réception acheteur (litige). */
  const uqNum = (localStorage.getItem('uq_number') || '').trim();
  const ST = { pending_payment: 'En attente de paiement', paid: 'Payé — vérification',
    completed: 'Terminé', cancelled: 'Annulé', disputed: 'Litige' };
  const paintP2pOrders = () => {
    const box = qs('#p2porders', root);
    if (!box) return;
    if (!uqNum) { box.innerHTML = '<div class="empty" style="padding:14px">Connecte-toi pour voir tes ordres.</div>'; return; }
    p2pOrders(uqNum).then((d) => {
      if (!qs('#p2porders', root)) return;
      const orders = (d && (d.orders || d.commandes)) || [];
      if (!orders.length) {
        box.innerHTML = '<div class="empty" style="padding:14px">Aucun ordre — prends une offre du carnet pour commencer.</div>';
        return;
      }
      const fmtN = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
      box.innerHTML = orders.map((o) => {
        const st = String(o.status || '');
        const role = o.role === 'buyer' ? 'Achat' : 'Vente';
        const peer = o.peer || o.seller_display || '';
        const acts = [];
        if (st === 'pending_payment') {
          acts.push('<button class="btn sm ghost" data-ocan="' + o.id + '">Annuler</button>');
          if (o.role === 'buyer') acts.push('<span class="tiny">paie puis confirme avec ta preuve</span>');
        } else if (st === 'paid') {
          if (o.role === 'seller') acts.push('<button class="btn sm" data-ocomp="' + o.id + '">Libérer les BORB</button>');
          if (o.role === 'buyer') acts.push('<button class="btn sm ghost" data-olit="' + o.id + '">Non-réception</button>');
        }
        return '<div class="li"><span class="ico" style="background:rgba(168,85,247,.12);color:#d9bcff"><b style="font-size:9px">' + role + '</b></span>' +
          '<span class="txt"><b>' + fmtN(o.borb_amount || 0) + ' BORB ⇄ ' + fmtN(o.amount || 0) + ' ' + esc(o.currency || '') + '</b>' +
          '<span>' + esc(peer) + ' · ' + esc(ST[st] || st) + '</span></span>' +
          '<span style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">' + acts.join('') + '</span></div>';
      }).join('');
      box.querySelectorAll('[data-ocan]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const r = await p2pOrderCancel(Number(b.dataset.ocan), { uq: uqNum });
          if (r && r.status === 'success') { toast('Ordre annulé'); paintP2pOrders(); }
          else { b.disabled = false; toast((r && r.message) || 'Annulation refusée'); }
        } catch (err) { b.disabled = false; toast(err.message || 'Annulation impossible'); }
      }));
      box.querySelectorAll('[data-ocomp]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const r = await p2pOrderComplete(Number(b.dataset.ocomp), { uq: uqNum, idempotency_key: crypto.randomUUID() });
          if (r && r.status === 'success') { toast('BORB libérés au vendeur'); paintP2pOrders(); loadWallet(true); }
          else { b.disabled = false; toast((r && r.message) || 'Libération refusée'); }
        } catch (err) { b.disabled = false; toast(err.message || 'Libération impossible'); }
      }));
      box.querySelectorAll('[data-olit]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const r = await p2pOrderCancel(Number(b.dataset.olit), { uq: uqNum, litige: true, reason: 'non_reception' });
          if (r && r.status === 'success') { toast('Litige ouvert — arbitrage UQ'); paintP2pOrders(); }
          else { b.disabled = false; toast((r && r.message) || 'Signalement refusé'); }
        } catch (err) { b.disabled = false; toast(err.message || 'Signalement impossible'); }
      }));
    }).catch(() => {
      const box2 = qs('#p2porders', root);
      if (box2) box2.innerHTML = '<div class="empty" style="padding:14px">Ordres indisponibles — serveur injoignable.</div>';
    });
  };
  paintP2pOrders();

  /* ---- Carnet d'ordres réel : /api/p2p/market/offers ----
   * On charge TOUTES les devises d'un coup (pas de filtre serveur) :
   * les chips sont construites depuis les devises réellement
   * disponibles — une offre owner en XAF/KES/… apparaît toujours. */
  let bookOffers = [];
  const paintP2pCur = () => {
    const box = qs('#p2pcur', root);
    if (!box) return;
    const curs = [...new Set(bookOffers.map((o) => o.currency).filter(Boolean))];
    const all = ['USD', 'CDF', ...curs.filter((c) => c !== 'USD' && c !== 'CDF')];
    box.innerHTML = all.map((c) =>
      '<button class="chip ' + (pcur === c ? 'on' : '') + '" data-pcur="' + esc(c) + '">' + esc(c) + '</button>').join('');
    on(root, '[data-pcur]', 'click', (el) => {
      pcur = el.dataset.pcur;
      paintP2pCur();
      paintBook();
      paintMktHead();
      refreshTrade();
      paintP2pBal();
    });
  };
  /* Bandeau de cotation : prix BORBlive dans la devise choisie
   * (prix USD du nœud × taux oracle fiat) + fraîcheur du snapshot. */
  const paintMktHead = () => {
    const c = qs('#mktcur', root), pr = qs('#mktprice', root), fr = qs('#mktfresh', root);
    if (!c) return;
    c.textContent = pcur;
    const usd = borbPriceUsd();
    const fx = fiatRate(pcur);
    const price = usd > 0 && fx > 0 ? usd * fx : 0;
    if (pr) pr.textContent = price > 0 ? fmtRate(price) + ' ' + pcur + ' / BORB' : '—';
    if (fr) {
      const age = snapshotAgeLabel();
      fr.textContent = price > 0 ? ('≈ taux ' + (age || 'live')) : 'taux indisponible';
    }
  };
  /* Carnet style exchange : asks (ventes) au-dessus du spread,
   * bids (achats) en dessous — comme le carnet de Binance. */
  const paintBook = () => {
    const box = qs('#p2pbook', root);
    if (!box) return;
    const offers = bookOffers.filter((o) => !pcur || o.currency === pcur);
    const asks = offers.filter((o) => o.side === 'sell')
      .sort((a, b) => Number(b.rate) - Number(a.rate)); // pire en haut, meilleur collé au spread
    const bids = offers.filter((o) => o.side === 'buy')
      .sort((a, b) => Number(b.rate) - Number(a.rate)); // meilleur en haut
    const bestAsk = asks.length ? Math.min(...asks.map((o) => Number(o.rate))) : null;
    const bestBid = bids.length ? Math.max(...bids.map((o) => Number(o.rate))) : null;
    const spread = bestAsk != null && bestBid != null ? bestAsk - bestBid : null;
    const fmtN = (n, d = 2) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
    const row = (o, kind) => {
      const qty = Number(o.remaining_borb) > 0 ? o.remaining_borb : (Number(o.remaining) || 0);
      const rate = Number(o.rate) || 0;
      const peer = o.pseudo || o.operator || 'membre';
      const sig = o.rate_signal && o.rate_signal !== 'ok' ? ' ⚠' : '';
      return '<div class="bk-row ' + kind + '"><span class="cell">' +
        '<b class="p">' + fmtRate(rate) + ' ' + esc(o.currency) + sig + '</b>' +
        '<span class="peer">' + esc(peer) + (o.city ? ' · ' + esc(o.city) : '') + '</span></span>' +
        '<span class="num">' + fmtN(qty, 4) + '</span>' +
        '<span class="num">' + fmtN(qty * rate) + '</span>' +
        '<button class="btn sm ghost" data-take="' + o.id + '" data-side="' + o.side + '">' +
        (kind === 'ask' ? 'Acheter' : 'Vendre') + '</button></div>';
    };
    const empty = (txt) => '<div class="empty" style="padding:10px 14px">' + txt + '</div>';
    box.innerHTML =
      (asks.length ? asks.map((o) => row(o, 'ask')).join('') : empty('Aucune offre de vente en ' + pcur + '.')) +
      '<div class="bk-mid"><b>' + (spread != null ? fmtRate(spread) + ' ' + esc(pcur) : '—') + '</b>' +
      '<span class="spr">' + (spread != null ? 'spread' : 'pas de cote opposée') + '</span>' +
      '<span class="cnt">' + offers.length + ' offre(s)</span></div>' +
      (bids.length ? bids.map((o) => row(o, 'bid')).join('') : empty('Aucune offre d’achat en ' + pcur + '.'));
    on(root, '[data-take]', 'click', (el) => {
      const offer = bookOffers.find((o) => String(o.id) === String(el.dataset.take));
      if (offer) takeOffer(el, offer); else toast('Offre introuvable — recharge le carnet');
    });
  };
  const loadBook = () => {
    const box = qs('#p2pbook', root);
    if (!box) return;
    box.innerHTML = '<div class="empty" style="padding:16px">Chargement du carnet…</div>';
    p2pOffers({}).then((d) => {
      if (!qs('#p2pbook', root)) return;
      bookOffers = (d && d.offers) || [];
      paintP2pCur();
      paintBook();
      paintMyOffers();
      paintMktHead();
      paintP2pTrade();
    }).catch(async () => {
      const box2 = qs('#p2pbook', root);
      paintP2pTrade(); // avant la sonde : le panneau ne reste pas sur « Chargement… »
      if (!box2) return;
      /* Sonde : distingue « serveur coupé » d'un carnet vide. */
      let msg = 'Carnet indisponible — réessaie plus tard.';
      try { await serverHealth(); } catch { msg = 'Serveur injoignable — vérifie ta connexion.'; }
      box2.innerHTML = '<div class="empty" style="padding:16px">' + esc(msg) +
        '<br/><br/><button class="btn sm ghost" id="pretry">Réessayer</button></div>';
      qs('#pretry', root)?.addEventListener('click', loadBook);
    });
  };

  /* Prendre une offre : vraie feuille d'offre — récap, estimation live
   * du montant fiat, garde soldes (BORB pour vendre, devise pour
   * acheter), puis PIN → escrow réel /offers/{id}/take. */
  const takeOffer = (el, offer) => {
    const id = offer.id;
    const achat = offer.side === 'sell'; // l'offre vend du BORB → j'achète
    const cur = offer.currency || 'USD';
    const rate = Number(offer.rate) || 0;
    const minB = Number(offer.min_borb) || 0;
    const maxB = Number(offer.remaining_borb) || Number(offer.max_borb) || 0;
    const peer = offer.pseudo || offer.operator || 'membre';
    const bal = walletBalances();
    const borbDispo = bal.borb;
    const fiatDispo = (bal.currencies.find((c) => c.code === cur) || {}).balance || 0;
    const fmtN = (n, d = 2) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
    const m = sheet({
      title: achat ? 'Acheter du BORB' : 'Vendre du BORB',
      lead: peer + (offer.city ? ' · ' + offer.city : '') +
        ' — 1 BORB = ' + fmtN(rate, 4) + ' ' + cur +
        (offer.rate_signal && offer.rate_signal !== 'ok' ? ' · ⚠ taux ' + offer.rate_signal : ''),
      body:
        '<div class="conv-res" style="margin-bottom:12px"><span>' +
          (achat ? 'Tu paies en ' + cur : 'Tu reçois en ' + cur) + '</span><b id="t_est">—</b></div>' +
        '<div class="fld"><label>Quantité en BORB' +
          (minB > 0 ? ' (min ' + fmtN(minB) + ')' : '') +
          (maxB > 0 ? ' · reste ' + fmtN(maxB) : '') + '</label>' +
          '<input class="inp" id="tqty" inputmode="decimal" placeholder="ex. 10"/></div>' +
        '<div class="tiny" style="margin:-4px 0 10px">' +
          'Solde : <b>' + fmtN(borbDispo) + ' BORB</b>' +
          ' · <b>' + fmtN(fiatDispo) + ' ' + cur + '</b></div>' +
        '<div class="conv-pin"><input class="inp" id="tpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••"/>' +
        '<span class="lock">' + icon('lock') + '</span></div>' +
        '<p class="tiny" style="margin:8px 0 0">Les BORB passent par le séquestre UQ — ' +
        (achat ? 'libérés au vendeur après ta confirmation de paiement.' : 'libérés à l’acheteur après sa confirmation.') + '</p>',
      actions: '<button class="btn" style="width:100%" data-go>Confirmer l’ordre</button>'
    });
    const qtyEl = m.card.querySelector('#tqty');
    const estEl = m.card.querySelector('#t_est');
    const pinEl = m.card.querySelector('#tpin');
    const paint = () => {
      const q = Number(String(qtyEl.value).replace(',', '.')) || 0;
      const fiat = q * rate;
      const worst = achat ? fiatDispo : borbDispo;
      const need = achat ? fiat : q;
      const ok = q > 0 && (maxB <= 0 || q <= maxB + 1e-9) && need <= worst + 1e-9 &&
        (minB <= 0 || q >= minB - 1e-9);
      estEl.textContent = q > 0
        ? (achat ? '≈ ' + fmtN(fiat) + ' ' + cur + ' à payer' : '≈ ' + fmtN(fiat) + ' ' + cur + ' à recevoir')
        : '—';
      estEl.style.color = ok ? '#9fe8bd' : '#ff8aa4';
    };
    qtyEl.addEventListener('input', paint);
    /* Max intelligent : plafonné par le restant de l'offre ET le solde. */
    const maxQ = achat ? maxB : Math.min(maxB || Infinity, borbDispo);
    if (maxQ > 0 && isFinite(maxQ)) {
      const hint = document.createElement('button');
      hint.className = 'wz-max'; hint.textContent = 'Max · ' + fmtN(maxQ);
      hint.addEventListener('click', () => { qtyEl.value = String(maxQ); qtyEl.dispatchEvent(new Event('input')); });
      qtyEl.parentElement.after(hint);
    }
    paint();
    m.card.querySelector('[data-go]').addEventListener('click', async () => {
      const qty = Number(String(qtyEl.value).replace(',', '.')) || 0;
      const pin = pinEl.value.trim();
      if (!(qty > 0)) { toast('Quantité invalide'); return; }
      if (minB > 0 && qty < minB - 1e-9) { toast('Minimum : ' + fmtN(minB) + ' BORB'); return; }
      if (maxB > 0 && qty > maxB + 1e-9) { toast('Reste disponible : ' + fmtN(maxB) + ' BORB'); return; }
      if (achat && qty * rate > fiatDispo + 1e-9) { toast('Solde ' + cur + ' insuffisant'); return; }
      if (!achat && qty > borbDispo + 1e-9) { toast('Solde BORB insuffisant'); return; }
      if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); return; }
      const btn = m.card.querySelector('[data-go]');
      btn.disabled = true;
      try {
        const uq = localStorage.getItem('uq_number') || '';
        const r = await p2pOfferTake(id, { uq, borb_amount: qty, pin });
        if (r && r.status === 'success') {
          m.close();
          toast('Ordre créé · BORB en séquestre');
          loadBook(); paintP2pOrders(); loadWallet(true).then(() => window.__uqRender?.());
        } else {
          btn.disabled = false;
          toast((r && r.message) || 'Ordre refusé');
        }
      } catch (err) {
        btn.disabled = false;
        toast(err && err.message ? err.message : 'Ordre impossible');
      }
    });
  };

  /* ---- Panneau Trader (style Binance) : ACHETER/VENDRE au meilleur
   * prix du carnet — une market order sur la meilleure offre dispo.
   * Acheter = meilleure offre de VENTE (plus bas taux) ; Vendre =
   * meilleure offre d'ACHAT (plus haut taux). Même flux takeOffer
   * (récap + PIN + escrow) — aucune logique dupliquée. ---- */
  let tradeSide = 'buy';
  let bestTradeOffer = null;
  const fmtT = (n, d = 2) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const bestTradeOfferOf = () => {
    const c = bookOffers.filter((o) => o.currency === pcur);
    return tradeSide === 'buy'
      ? c.filter((o) => o.side === 'sell').sort((a, b) => Number(a.rate) - Number(b.rate))[0] || null
      : c.filter((o) => o.side === 'buy').sort((a, b) => Number(b.rate) - Number(a.rate))[0] || null;
  };
  const refreshTrade = () => {
    const prev = qs('#tprev', root), go = qs('#tgo', root), inp = qs('#tamt', root);
    if (!prev || !go || !inp) return;
    bestTradeOffer = bestTradeOfferOf();
    const rate = bestTradeOffer ? Number(bestTradeOffer.rate) || 0 : 0;
    const amt = Number(String(inp.value).replace(',', '.')) || 0;
    const fiat = amt * rate;
    go.disabled = !bestTradeOffer;
    go.textContent = bestTradeOffer
      ? (tradeSide === 'buy' ? 'Acheter' : 'Vendre') + ' · ' + fmtT(amt > 0 ? fiat : 0) + ' ' + pcur
      : 'Aucune offre ' + pcur;
    go.style.background = tradeSide === 'buy'
      ? 'linear-gradient(135deg,#16a34a,#22c55e)' : 'linear-gradient(135deg,#dc2626,#ef4444)';
    prev.textContent = bestTradeOffer
      ? '≈ ' + fmtT(fiat) + ' ' + pcur + ' · 1 BORB = ' + fmtRate(rate) + ' ' + pcur +
        (amt > 0 ? '' : ' — entre un montant')
      : 'Aucune offre ' + (tradeSide === 'buy' ? 'de vente' : "d'achat") + ' en ' + pcur + '.';
  };
  const paintP2pTrade = () => {
    const box = qs('#p2ptradebox', root);
    if (!box) return;
    if (!box.dataset.ready) {
      box.dataset.ready = '1';
      box.innerHTML =
        '<div class="conv-dir" id="tside" style="margin:2px 14px 8px">' +
          '<button data-tside="buy" class="on">' + icon('trendup') + ' Acheter</button>' +
          '<button data-tside="sell">' + icon('trenddown') + ' Vendre</button></div>' +
        '<div style="padding:0 14px">' +
          '<div class="conv-row"><input class="conv-amt" id="tamt" inputmode="decimal" placeholder="Montant en BORB"/>' +
          '<span class="conv-cur borb">' + icon('shield') + ' BORB</span></div>' +
          '<p class="tiny" id="tprev" style="margin:6px 0 8px"></p>' +
          '<button class="btn" id="tgo" style="width:100%"></button>' +
        '</div>';
      box.querySelectorAll('[data-tside]').forEach((b) => b.addEventListener('click', () => {
        tradeSide = b.dataset.tside;
        box.querySelectorAll('[data-tside]').forEach((x) => x.classList.toggle('on', x === b));
        refreshTrade();
      }));
      qs('#tamt', root)?.addEventListener('input', refreshTrade);
      qs('#tgo', root)?.addEventListener('click', () => {
        if (bestTradeOffer) takeOffer(null, bestTradeOffer);
      });
    }
    refreshTrade();
  };

  /* Publier sa propre offre : formulaire sensible → feuille dédiée. */
  qs('[data-publish]', root)?.addEventListener('click', () => openPublishSheet(loadBook));

  loadBook();
}

/* Feuille de publication : tout le catalogue fiat + comparaison au
 * taux live (même logique qu'avant, mais hors de la page). */
function openPublishSheet(onDone) {
  const fmtR = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 4 });
  const m = sheet({
    title: 'Publier une offre',
    lead: 'Vends ton BORB au taux de ton choix — KYC et moyen de réception vérifié requis.',
    body:
      '<div class="fld"><label>Quantité maximale en BORB</label>' +
      '<input class="inp" id="pqty" inputmode="decimal" placeholder="ex. 50"/></div>' +
      '<div class="row2">' +
      '<div class="fld"><label>Taux — 1 BORB = ? devise</label>' +
      '<input class="inp" id="prate" inputmode="decimal" placeholder="1"/></div>' +
      '<div class="fld"><label>Devise</label><select class="inp" id="pcur2"></select></div></div>' +
      '<p class="tiny" id="pratehint" style="margin:-4px 0 8px"></p>' +
      '<div class="fld"><label>Minimum par transaction (BORB)</label>' +
      '<input class="inp" id="pmin" inputmode="decimal" placeholder="1"/></div>',
    actions: '<button class="btn" style="width:100%" id="psell">Mettre en vente</button>'
  });
  const curSel = m.card.querySelector('#pcur2');
  const prateInp = m.card.querySelector('#prate');
  const rateHint = m.card.querySelector('#pratehint');
  curSel.innerHTML = CATALOG_FIAT
    .map((c) => '<option' + (c === 'USD' ? ' selected' : '') + '>' + c + '</option>').join('');
  const updHint = () => {
    const cur = curSel.value;
    const ref = fiatRate(cur); // unités de `cur` par USD ≈ 1 BORB = 1 USD
    const v = Number(prateInp.value || 0);
    if (!(ref > 0)) { rateHint.textContent = 'Taux de référence indisponible pour ' + cur + '.'; return; }
    if (!(v > 0)) { rateHint.textContent = 'Référence live : 1 BORB ≈ ' + fmtR(ref) + ' ' + cur + '.'; return; }
    const ecart = Math.abs(v - ref) / ref * 100;
    rateHint.textContent = ecart > 15
      ? '⚠ écart de ' + ecart.toFixed(0) + ' % vs taux live (' + fmtR(ref) + ' ' + cur + ') — prime P2P possible'
      : '≈ taux live (' + fmtR(ref) + ' ' + cur + ') · écart ' + ecart.toFixed(1) + ' %';
  };
  curSel.addEventListener('change', updHint);
  prateInp.addEventListener('input', updHint);
  updHint();
  m.card.querySelector('#psell').addEventListener('click', async () => {
    const qty = Number(m.card.querySelector('#pqty').value || 0);
    const rate = Number(prateInp.value || 0);
    const cur = curSel.value;
    const min = Number(m.card.querySelector('#pmin').value || 1);
    if (!(qty > 0)) { toast('Quantité invalide'); return; }
    if (!(rate > 0)) { toast('Taux invalide (1 BORB = X devise)'); return; }
    /* Garde solde réel : on ne publie jamais plus que le BORB dispo. */
    const dispo = walletBalances().borb;
    if (qty > dispo + 1e-9) {
      toast('Solde BORB insuffisant — ' + dispo.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' BORB dispo');
      return;
    }
    const btn = m.card.querySelector('#psell');
    btn.disabled = true;
    try {
      const uq = localStorage.getItem('uq_number') || '';
      const r = await p2pOfferCreate({
        uq, side: 'sell', currency: cur, rate,
        min_borb: min > 0 ? min : 1, max_borb: qty
      });
      if (r && r.status === 'success') {
        toast('Offre publiée');
        m.close();
        onDone && onDone();
      } else {
        toast((r && r.message) || 'Offre refusée');
      }
    } catch (err) {
      toast(err && err.message ? err.message : 'Publication impossible');
    } finally { btn.disabled = false; }
  });
}

/* ---------------- guides interactifs ---------------- */
function startFlow(shop) {
  if (shop.kind === 'plays') return monetiseFlow();
  if (shop.kind === 'wifi') return wifiFlow();
  if (shop.kind === 'trading') {
    /* « Commencer » du guide → directement le carnet P2P réel. */
    document.querySelector('.screen [data-sub="p2p"]')?.click();
    return;
  }
  if (shop.kind === 'money') return toast('Dépôt / retrait : ouvre le chat UQ Mobile Money');
  return toast('Boutique bientôt disponible dans ta zone');
}

function monetiseFlow() {
  const code = 'UQ-OWN-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const m = sheet({
    title: 'Monétiser mon contenu',
    lead: 'Code de propriété généré par UQ · colle-le dans la description de ta vidéo.',
    body:
      '<div class="fld"><label>Lien de la vidéo</label><input class="inp" id="lnk" placeholder="https://youtube.com/watch?v=…"/></div>' +
      '<div class="fld"><label>Code de propriété</label>' +
        '<div style="display:flex;gap:8px"><input class="inp" id="code" value="' + code + '" readonly style="flex:1;font-weight:800;letter-spacing:.04em"/>' +
        '<button class="btn sm ghost" id="cp" aria-label="Copier">' + icon('copy') + '</button></div>' +
      '</div>' +
      '<div class="fld"><label>Tarif à la seconde</label><select class="inp" id="rate">' +
        '<option value="0.01">0,01 $/s</option><option value="0.02" selected>0,02 $/s</option><option value="0.05">0,05 $/s</option></select></div>' +
      '<div class="shieldrow" style="margin:12px 0 0"><span>' + icon('shield') + '</span><span><span class="b">Vérification de chaîne</span><br/>' +
      '<span class="s">UQ lit la description depuis le compte d’origine</span></span></div>' +
      '<p class="tiny" style="margin:10px 0 0">70 % reversés à chaque visionnage · paiement UQ Pay · délai 24 h.</p>',
    actions: '<button class="btn" style="width:100%" data-verif>Vérifier ma chaîne</button>'
  });
  m.card.querySelector('#cp').addEventListener('click', () => {
    const inp = m.card.querySelector('#code');
    inp.select();
    try { navigator.clipboard.writeText(inp.value); } catch {}
    toast('Code copié · colle-le dans ta description');
  });
  m.card.querySelector('[data-verif]').addEventListener('click', () => {
    const link = m.card.querySelector('#lnk').value.trim();
    if (!/^https?:\/\//.test(link)) { toast('Colle un lien valide'); return; }
    toast('Chaîne vérifiée · vidéo prête dans le flux');
    state.monetised.push({ link, code });
    save();
    m.close();
  });
}

function wifiFlow() {
  const m = sheet({
    title: 'Vendre ma 4G',
    lead: 'Renseigne ton routeur, UQ génère les paramètres WAN à recopier.',
    body:
      '<div class="row2"><div class="fld"><label>Marque</label><input class="inp" id="brand" placeholder="TP-Link"/></div>' +
      '<div class="fld"><label>Modèle</label><input class="inp" id="model" placeholder="MR200"/></div></div>' +
      '<div class="fld"><label>Nom du réseau</label><input class="inp" id="ssid" placeholder="UQ-Kalemie-04"/></div>' +
      '<div class="fld"><label>Prix du pass 1 jour (FC)</label><input class="inp" id="price" value="3500" inputmode="numeric"/></div>' +
      '<div class="shieldrow" style="margin:12px 0 0"><span>' + icon('lock') + '</span><span><span class="b">Paramètres WAN</span><br/>' +
      '<span class="s">APN, MTU, IP, DNS, MTU…</span></span></div>',
    actions: '<button class="btn" style="width:100%" data-gen>Générer les paramètres</button>'
  });
  m.card.querySelector('[data-gen]').addEventListener('click', () => {
    const ssid = m.card.querySelector('#ssid').value.trim() || 'UQ-Kalemie-04';
    m.close();
    const params = [
      ['APN', 'uqnet'], ['MTU', '1500'], ['IP', '10.42.0.' + (10 + Math.floor(Math.random() * 80))],
      ['Masque', '255.255.255.0'], ['Passerelle', '10.42.0.1'], ['DNS 1', '1.1.1.1'], ['DNS 2', '9.9.9.9'], ['VLAN', '42']
    ];
    sheet({
      title: 'Paramètres WAN — ' + ssid,
      lead: 'Recopie ces 8 valeurs dans ton routeur, puis reviens activer le réseau.',
      body: '<div class="list" style="margin:0 -16px">' + params.map((p) =>
        '<div class="li"><span class="txt"><b>' + p[0] + '</b><span style="font-family:ui-monospace,monospace;color:#d9bcff">' + p[1] + '</span></span></div>').join('') + '</div>',
      actions: '<button class="btn" style="width:100%" data-done>J’ai recopié · Activer mon réseau</button>'
    }).card.querySelector('[data-done]').addEventListener('click', () => {
      document.querySelector('#layer').innerHTML = '';
      toast('Réseau en ligne · visible dans « Mon réseau »');
    });
  });
}
