/* P2P BORB membre-à-membre : carnet public, mes ordres (escrow),
 * mes offres, panneau Trader market-order, feuille de publication.
 * Toute la logique vit dans mountP2pTab — état clos (pcur,
 * bookOffers, tradeSide) recréé à chaque visite de l'onglet. */

import { icon, esc, on, qs } from '../../../core/dom.js?v=3';
import { toast, sheet, pinShake } from '../../../ui/kit.js';
import { snapshotAgeLabel } from '../../../core/rates.js';
import { loadWallet, walletBalances, borbPriceUsd, fiatRate, CATALOG_FIAT } from '../../wallet.js?v=12';
import {
  p2pOffers, p2pOfferCreate, p2pOfferTake, p2pOfferCancel, p2pOrders,
  p2pOrderComplete, p2pOrderCancel, serverHealth
} from '../../../core/api.js?v=9';
import { lastSeenLabel } from '../../../core/watchdog.js?v=1';

/* Dernier carnet capturé — sert le visuel quand le serveur dort. */
const BOOK_KEY = 'uq_p2p_book';
function bookRead() {
  try { const c = JSON.parse(localStorage.getItem(BOOK_KEY) || 'null');
    return c ? { offers: c.offers || [], ts: c.ts } : null; } catch { return null; }
}
function bookWrite(offers) {
  try { localStorage.setItem(BOOK_KEY, JSON.stringify({ ts: Math.floor(Date.now() / 1000), offers })); } catch {}
}

export function mountP2pTab(root) {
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
      bookWrite(bookOffers);
      paintP2pCur();
      paintBook();
      paintMyOffers();
      paintMktHead();
      paintP2pTrade();
    }).catch(async () => {
      /* Serveur mort : on ressert le DERNIER carnet capturé s'il
       * existe — le visuel reste utile, daté honnêtement. */
      const c = bookRead();
      paintP2pTrade(); // avant la sonde : le panneau ne reste pas sur « Chargement… »
      const box2 = qs('#p2pbook', root);
      if (!box2) return;
      if (c && c.offers.length) {
        bookOffers = c.offers;
        paintP2pCur();
        paintBook();
        paintMktHead();
        const a = Math.max(0, Math.floor(Date.now() / 1000 - (c.ts || 0)));
        const age = a < 60 ? 'à l’instant' : a < 3600 ? 'il y a ' + Math.floor(a / 60) + ' min'
          : a < 86400 ? 'il y a ' + Math.floor(a / 3600) + ' h' : 'il y a ' + Math.floor(a / 86400) + ' j';
        box2.insertAdjacentHTML('afterbegin',
          '<div class="tiny" style="padding:8px 14px 0">Carnet en cache — capturé ' + age +
          (lastSeenLabel() ? ' · serveur ' + lastSeenLabel() : '') + '.</div>');
        return;
      }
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
        '<div class="conv-pin"><input class="inp pin-input" id="tpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/>' +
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
      if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); pinShake(pinEl); return; }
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
          if (/pin|code/i.test((r && r.message) || '')) { pinShake(pinEl); pinEl.value = ''; }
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
