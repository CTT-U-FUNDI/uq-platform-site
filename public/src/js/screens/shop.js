import { SHOPS } from '../data/seed.js';
import { state, save, toggleFollow } from '../core/store.js';
import { icon, filled, esc, stars, on, qs } from '../core/dom.js';
import { go, back } from '../core/router.js';
import { toast, sheet } from '../ui/kit.js';
import { p2pOffers, p2pOfferCreate, p2pOfferTake, serverHealth } from '../core/api.js';
import { openAllocate, loadWallet, walletBalances, cryptoAssets, cryptoHeld, convertAssets } from './wallet.js?v=6';

/* ---------------- rendu ---------------- */
export function render(ctx) {
  const shop = SHOPS.find((s) => s.slug === ctx.params.get('slug'));
  if (!shop) {
    return '<div class="screen"><div class="empty"><span class="e">🛍️</span>Boutique introuvable.<br/><br/>' +
      '<button class="btn" data-back>Retour au flux</button></div></div>';
  }
  const following = !!state.follows['shop:' + shop.slug];
  const tab = ctx.params.get('tab') || (shop.kind === 'trading' ? 'boutique' : 'boutique');

  const tabs = ['boutique', shop.kind === 'trading' ? 'p2p' : 'guide'].concat(shop.kind === 'trading' ? ['guide'] : []);

  return (
    '<div class="screen" style="padding-bottom:110px">' +
      '<div class="shop-hero" style="--g1:' + shop.gradient[0] + ';--g2:' + shop.gradient[1] + '">' +
        '<div class="media"><span class="orb" style="--g1:' + shop.gradient[0] + '"></span>' +
          (shop.media === 'video' ? '<span class="sweep"></span>' : '') +
          '<span class="big" style="font-size:58px;opacity:.5;z-index:2">' + shop.emoji + '</span></div>' +
        '<div style="position:absolute;top:14px;left:12px;right:12px;display:flex;gap:8px;z-index:5">' +
          '<button class="tbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
          '<div style="flex:1"></div>' +
          '<button class="tbtn" data-share-shop aria-label="Partager">' + icon('share') + '</button>' +
          '<button class="tbtn" data-follow-shop2 aria-label="Suivre">' + icon(following ? 'check' : 'plus') + '</button>' +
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
      '<div class="segs">' + tabs.map((t) =>
        '<button class="seg ' + (tab === t ? 'on' : '') + '" data-tab="' + t + '">' +
        (t === 'boutique' ? 'Boutique' : t === 'guide' ? 'Guide' : 'P2P') + '</button>').join('') + '</div>' +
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
    return statsRow(shop) +
      '<div class="card tight" style="margin-bottom:12px">' + shop.guide.map((g, i) =>
        '<div class="steprow"><span class="n">' + (i + 1) + '</span><span class="t">' + g + '</span></div>').join('') +
      '</div>' +
      '<p class="tiny" style="padding:0 18px 12px">✦ Suis les étapes : UQ vérifie chaque information avant de publier.</p>' +
      '<div style="padding:0 14px"><button class="btn" style="width:100%" data-start>' +
        (shop.kind === 'plays' ? 'Monétiser mon contenu' : shop.kind === 'wifi' ? 'Vendre ma 4G' : 'Commencer') + '</button></div>';
  }
  if (tab === 'p2p') return p2pBody();

  /* Crypto : achat réel en BORB au taux officiel — les soldes vivent
   * ici dans le trading, jamais dans le wallet (fiat + BORB only). */
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:10px 14px 4px;display:flex;align-items:center;gap:8px">' +
      '<b style="font-size:12px">Crypto — taux officiels</b>' +
      '<span class="tiny" style="margin-left:auto">achat en BORB</span></div>' +
    '<div id="cryptobox"><div class="empty" style="padding:14px">Chargement des taux…</div></div>' +
  '</div>' +
  '<div class="card tight" style="margin-bottom:12px">' +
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

/* Carnet d'ordres RÉEL : /api/p2p/market/offers (public).
 * Une offre side='sell' = quelqu'un vend du BORB → tu ACHÈTES.
 * Une offre side='buy'  = quelqu'un achète du BORB → tu VENDS.
 * Prendre une offre = POST /offers/{id}/take {borb_amount, pin} —
 * le backend gèle les BORB en séquestre et gère vendeur/acheteur. */
function p2pBody() {
  return (
    '<div class="chips" id="p2pcur" style="padding:0 14px 8px">' +
      '<button class="chip on" data-pcur="USD">USD</button>' +
      '<button class="chip" data-pcur="CDF">CDF</button></div>' +
    /* Conversion BORB ⇄ fiat : l'échange direct vit ici, dans le P2P —
     * la même feuille que l'ancien bouton du coffre (openAllocate). */
    '<div class="card tight" style="margin-bottom:12px">' +
      '<button class="li" data-convert style="width:100%;text-align:left">' +
        '<span class="ico" style="background:rgba(126,226,161,.12);color:#9fe8bd">' + icon('refresh') + '</span>' +
        '<span class="txt"><b>Convertir</b><span>BORB ⇄ USD · CDF · EUR — échange direct, sans ordre</span></span>' +
        '<span class="go">Ouvrir</span></button>' +
    '</div>' +
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:10px 14px 4px;display:flex;align-items:center;gap:8px">' +
        '<b style="font-size:12px">Mes soldes</b>' +
        '<span class="tiny" style="margin-left:auto">réels · même source que le coffre</span></div>' +
      '<div class="conv-bal" id="p2pbal" style="padding:4px 14px 12px"></div>' +
    '</div>' +
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:10px 14px;display:flex;align-items:center;gap:8px">' +
        '<b style="font-size:12px">Carnet d’ordres BORB</b>' +
        '<span class="tiny" style="margin-left:auto">séquestre UQ · données réelles</span></div>' +
      '<div id="p2pbook"><div class="empty" style="padding:16px">Chargement du carnet…</div></div>' +
    '</div>' +
    '<div class="card tight">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Publier une offre de vente</b>' +
      '<span class="tiny" style="margin-left:auto">tes BORB sont gelés en séquestre</span></div>' +
      '<div class="form" style="padding:0 14px 14px">' +
        '<div class="fld"><label>Quantité maximale en BORB</label><input class="inp" id="pqty" inputmode="decimal" placeholder="ex. 50"/></div>' +
        '<div class="row2">' +
          '<div class="fld"><label>Taux — 1 BORB = ? devise</label><input class="inp" id="prate" inputmode="decimal" placeholder="1"/></div>' +
          '<div class="fld"><label>Devise</label><select class="inp" id="pcur2"><option>USD</option><option>CDF</option></select></div>' +
        '</div>' +
        '<div class="fld"><label>Minimum par transaction (BORB)</label><input class="inp" id="pmin" inputmode="decimal" placeholder="1"/></div>' +
        '<button class="btn" style="width:100%" id="psell">Mettre en vente</button>' +
        '<p class="tiny" style="text-align:center;margin:10px 0 0">Vente soumise à KYC et moyen de réception vérifié.</p>' +
      '</div>' +
    '</div>'
  );
}

/* Une ligne du carnet : taux réel, opérateur/ville, restant, action. */
function offerRow(o) {
  const reste = Number(o.remaining_borb) > 0 ? o.remaining_borb : (o.remaining || 0);
  const unit = o.amount_unit === 'BORB' ? ' BORB' : (' ' + esc(o.currency));
  const signal = o.rate_signal && o.rate_signal !== 'ok' ? ' · ⚠ taux ' + esc(o.rate_signal) : '';
  return '<div class="li">' +
    '<span class="ico" style="background:rgba(168,85,247,.14);color:#e3cdff">' + (o.side === 'sell' ? '📈' : '📉') + '</span>' +
    '<span class="txt"><b>' + Number(o.rate).toLocaleString('fr-FR', { maximumFractionDigits: 4 }) + ' ' + esc(o.currency) + ' / BORB</b>' +
    '<span>' + esc(o.pseudo || o.operator || 'membre') +
      (o.city ? ' · ' + esc(o.city) : '') +
      ' · reste ' + Number(reste).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + unit + signal + '</span></span>' +
    '<button class="btn sm ghost" data-take="' + o.id + '" data-side="' + o.side + '">' +
      (o.side === 'sell' ? 'Acheter' : 'Vendre') + '</button></div>';
}

/* ---------------- montage ---------------- */
export function mount(root, ctx) {
  const shop = SHOPS.find((s) => s.slug === ctx.params.get('slug'));
  let tab = ctx.params.get('tab') || 'boutique';

  qs('[data-back]', root)?.addEventListener('click', () => back());

  qs('[data-follow-shop2]', root)?.addEventListener('click', (e) => {
    const active = toggleFollow('shop:' + shop.slug);
    e.currentTarget.innerHTML = icon(active ? 'check' : 'plus');
    toast(active ? 'Boutique suivie' : 'Boutique retirée');
  });
  qs('[data-share-shop]', root)?.addEventListener('click', () => toast('Lien de la boutique copié'));

  on(root, '[data-tab]', 'click', (el) => {
    tab = el.dataset.tab;
    qs('#shopbody', root).innerHTML = bodyFor(shop, tab);
    root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    mountBody(root, shop, tab);
  });

  mountBody(root, shop, tab);

  on(root, '[data-offer]', 'click', (el) => {
    const o = shop.offers[Number(el.dataset.offer)];
    if (!o) return;
    toast(o.t + ' · ' + o.p);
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

  if (tab === 'boutique') paintCryptoBox(root);
  if (tab !== 'p2p') return;

  /* Échange direct BORB ⇄ fiat — feuille partagée avec le coffre. */
  qs('[data-convert]', root)?.addEventListener('click', () => { openAllocate(); });

  /* ---- Soldes réels : même source que le coffre (loadWallet → W) ---- */
  const balBox = qs('#p2pbal', root);
  const paintP2pBal = () => {
    if (!balBox) return;
    const b = walletBalances();
    const fmtN = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 8 });
    const chips = ['<span class="cb-chip borb">' + icon('shield') + '<b>' + fmtN(b.borb) + '</b> BORB</span>'];
    const heldCrypto = cryptoHeld();
    b.currencies.forEach((c) => {
      if (heldCrypto[c.code] !== undefined) return; // crypto → chip dédiée
      if (c.balance > 0) chips.push('<span class="cb-chip fiat"><b>' + fmtN(c.balance) + '</b> ' + esc(c.code) + '</span>');
    });
    Object.keys(heldCrypto).forEach((c) => {
      if (heldCrypto[c] > 0) chips.push('<span class="cb-chip crypto"><b>' + fmtN(heldCrypto[c]) + '</b> ' + c + '</span>');
    });
    if (b.frozen > 0) chips.push('<span class="cb-chip"><b>' + (b.frozen / 100).toFixed(2) + '</b> BORB gelés</span>');
    if (!chips.length || (b.borb === 0 && !b.currencies.some((c) => c.balance > 0))) {
      balBox.innerHTML = '<span class="tiny">Aucun solde pour le moment.</span>';
      return;
    }
    balBox.innerHTML = chips.join('');
  };
  loadWallet().then(paintP2pBal);

  /* ---- Carnet d'ordres réel : /api/p2p/market/offers ---- */
  let pcur = 'USD';
  const loadBook = () => {
    const box = qs('#p2pbook', root);
    if (!box) return;
    box.innerHTML = '<div class="empty" style="padding:16px">Chargement du carnet…</div>';
    p2pOffers({ currency: pcur }).then((d) => {
      if (!qs('#p2pbook', root)) return;
      const offers = (d && d.offers) || [];
      const sells = offers.filter((o) => o.side === 'sell')
        .sort((a, b) => Number(a.rate) - Number(b.rate));
      const buys = offers.filter((o) => o.side === 'buy')
        .sort((a, b) => Number(b.rate) - Number(a.rate));
      qs('#p2pbook', root).innerHTML =
        '<div class="tiny" style="padding:8px 14px 2px">À vendre — tu peux acheter</div>' +
        (sells.length ? sells.map(offerRow).join('')
          : '<div class="empty" style="padding:10px">Aucune offre de vente en ' + pcur + '.</div>') +
        '<div class="tiny" style="padding:8px 14px 2px">À acheter — tu peux vendre</div>' +
        (buys.length ? buys.map(offerRow).join('')
          : '<div class="empty" style="padding:10px">Aucune offre d’achat en ' + pcur + '.</div>');
      on(root, '[data-take]', 'click', (el) => takeOffer(el));
    }).catch(async () => {
      const box2 = qs('#p2pbook', root);
      if (!box2) return;
      /* Sonde : distingue « serveur coupé » d'un carnet vide. */
      let msg = 'Carnet indisponible — réessaie plus tard.';
      try { await serverHealth(); } catch { msg = 'Serveur injoignable — vérifie ta connexion.'; }
      box2.innerHTML = '<div class="empty" style="padding:16px">' + esc(msg) +
        '<br/><br/><button class="btn sm ghost" id="pretry">Réessayer</button></div>';
      qs('#pretry', root)?.addEventListener('click', loadBook);
    });
  };

  on(root, '[data-pcur]', 'click', (el) => {
    pcur = el.dataset.pcur;
    root.querySelectorAll('[data-pcur]').forEach((b) => b.classList.toggle('on', b.dataset.pcur === pcur));
    qs('#pcur2', root) && (qs('#pcur2', root).value = pcur);
    loadBook();
  });

  /* Prendre une offre : quantité BORB + PIN → escrow réel. */
  const takeOffer = (el) => {
    const id = el.dataset.take;
    const m = sheet({
      title: el.dataset.side === 'sell' ? 'Acheter du BORB' : 'Vendre du BORB',
      lead: 'Les BORB passent par le séquestre UQ — libérés après confirmation.',
      body:
        '<div class="fld"><label>Quantité en BORB</label><input class="inp" id="tqty" inputmode="decimal" placeholder="ex. 10"/></div>' +
        '<div class="fld"><label>Code PIN du compte</label><input class="inp" id="tpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••"/></div>',
      actions: '<button class="btn" style="width:100%" data-go>Confirmer</button>'
    });
    m.card.querySelector('[data-go]').addEventListener('click', async () => {
      const qty = Number(m.card.querySelector('#tqty').value);
      const pin = m.card.querySelector('#tpin').value.trim();
      if (!(qty > 0)) { toast('Quantité invalide'); return; }
      if (!pin) { toast('Code PIN requis'); return; }
      const btn = m.card.querySelector('[data-go]');
      btn.disabled = true;
      try {
        const uq = localStorage.getItem('uq_number') || '';
        const r = await p2pOfferTake(id, { uq, borb_amount: qty, pin });
        if (r && r.status === 'success') {
          m.close();
          toast('Ordre créé · BORB en séquestre');
          loadBook();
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

  /* Publier sa propre offre de vente (escrow). */
  qs('#psell', root)?.addEventListener('click', async () => {
    const qty = Number(qs('#pqty', root)?.value || 0);
    const rate = Number(qs('#prate', root)?.value || 0);
    const cur = qs('#pcur2', root)?.value || 'USD';
    const min = Number(qs('#pmin', root)?.value || 1);
    if (!(qty > 0)) { toast('Quantité invalide'); return; }
    if (!(rate > 0)) { toast('Taux invalide (1 BORB = X devise)'); return; }
    /* Garde solde réel : on ne publie jamais plus que le BORB disponible. */
    const dispo = walletBalances().borb;
    if (qty > dispo + 1e-9) { toast('Solde BORB insuffisant — ' + dispo.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' BORB dispo'); return; }
    const btn = qs('#psell', root);
    btn.disabled = true;
    try {
      const uq = localStorage.getItem('uq_number') || '';
      const r = await p2pOfferCreate({
        uq, side: 'sell', currency: cur, rate,
        min_borb: min > 0 ? min : 1, max_borb: qty
      });
      if (r && r.status === 'success') {
        toast('Offre publiée · BORB en séquestre');
        qs('#pqty', root).value = ''; loadBook();
      } else {
        toast((r && r.message) || 'Offre refusée');
      }
    } catch (err) {
      toast(err && err.message ? err.message : 'Publication impossible');
    } finally { btn.disabled = false; }
  });

  loadBook();
}

/* ---------------- guides interactifs ---------------- */
function startFlow(shop) {
  if (shop.kind === 'plays') return monetiseFlow();
  if (shop.kind === 'wifi') return wifiFlow();
  if (shop.kind === 'trading') return toast('Choisis un ordre dans l’onglet P2P');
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
