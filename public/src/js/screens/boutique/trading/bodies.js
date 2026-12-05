/* Corps de pages trading : un builder HTML par sous-menu.
 * bodyFor aiguille tab → page ; les painters vivent dans les modules
 * voisins (market, p2p, conversion, portefeuille, crypto). */
import { icon, esc } from '../../../core/dom.js?v=3';

/* statsRow : KPIs seed — utilisé par le guide des kinds génériques
 * (recopié dans generic.js) et gardé ici pour bodyFor. */
function statsRow(shop) {
  return '<div class="kpis" style="padding:0 14px 12px">' + shop.stats.map((s) =>
    '<div class="kpi"><div class="k">' + s.k + '</div><div class="v">' + s.v + '</div></div>').join('') + '</div>';
}

export function bodyFor(shop, tab) {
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

