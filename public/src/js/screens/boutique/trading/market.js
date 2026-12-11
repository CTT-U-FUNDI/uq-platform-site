/* Painters Marché : carnets fiat (binance-style), cours, publications,
 * earn, performance, stats du guide, fiche ordre market/limit.
 * Toutes les données viennent de /api/* — aucun état local. */

import { icon, esc, on, qs } from '../../../core/dom.js?v=3';
import { toast, sheet, pinShake } from '../../../ui/kit.js';
import { snapshotAgeLabel } from '../../../core/rates.js';
import { lastSeenLabel } from '../../../core/watchdog.js?v=1';
import { borbPriceUsd, cryptoAssets, loadWallet } from '../../wallet.js?v=12';
import {
  tradingMarkets, tradingOrderbook, tradingTrades, tradingOrders,
  tradingOrderCreate, tradingOrderCancel, tradingPerformance,
  publicationsList, publicationCreate, publicationLike, publicationUnlike, publicationView,
  earnContext, earnRewards, earnSubscribe, earnWithdraw
} from '../../../core/api.js?v=9';

/* Cache des captures fiat : liste des marchés + carnet par paire —
 * le carnet reste affiché (daté) quand le serveur dort. */
const FX_KEY = 'uq_fx_markets';
function fxRead() {
  try { const c = JSON.parse(localStorage.getItem(FX_KEY) || 'null');
    return c && c.markets ? c : null; } catch { return null; }
}
function fxWrite(markets, pair, book) {
  try {
    const c = fxRead() || { ts: 0, markets: [], books: {} };
    c.ts = Math.floor(Date.now() / 1000);
    if (markets) c.markets = markets;
    if (pair && book) { c.books = c.books || {}; c.books[pair] = book; }
    localStorage.setItem(FX_KEY, JSON.stringify(c));
  } catch {}
}
function fxAge(ts) {
  const a = Math.max(0, Math.floor(Date.now() / 1000 - (ts || 0)));
  return a < 60 ? 'à l’instant' : a < 3600 ? 'il y a ' + Math.floor(a / 60) + ' min'
    : a < 86400 ? 'il y a ' + Math.floor(a / 3600) + ' h' : 'il y a ' + Math.floor(a / 86400) + ' j';
}

export function paintFxBook(root) {
  const box = qs('#fxbook', root), chips = qs('#fxpairs', root);
  if (!box || !chips) return;
  let pair = null;
  const fmt = (n, d = 6) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const staleNote = () =>
    '<div class="tiny" style="padding:6px 14px 0">Carnet en cache — capturé ' +
    fxAge((fxRead() || {}).ts) + (lastSeenLabel() ? ' · serveur ' + lastSeenLabel() : '') + '.</div>';
  const renderBook = (b, p, stale) => {
    if (!qs('#fxbook', root)) return;
    const book = b || {};
    const quote = book.quote || String(p).split('/')[1] || '';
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
      const asks = (book.asks || []).slice().sort((x, y) => y.price - x.price).slice(0, 10);
      const bids = (book.bids || []).slice().sort((x, y) => y.price - x.price).slice(0, 10);
      const bestAsk = asks.length ? Math.min(...asks.map((l) => l.price)) : null;
      const bestBid = bids.length ? Math.max(...bids.map((l) => l.price)) : null;
      const mid = book.oracle_price || book.last_price;
      const spread = bestAsk != null && bestBid != null ? bestAsk - bestBid : null;
      /* Colonnes style Binance : Ventes (asks, rouge) en haut,
       * Achats (bids, vert) en bas, spread + prix oracle au milieu. */
      const sideLabel = (t, col) =>
        '<div style="display:flex;padding:6px 14px 2px;font-size:9.5px;font-weight:800;' +
        'letter-spacing:.08em;text-transform:uppercase;color:' + col + '">' + t + '</div>';
      box.innerHTML = (stale ? staleNote() : '') +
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
        (!(asks.length + bids.length) ? '<div class="empty" style="padding:10px">Carnet vide pour ' + esc(p) + '.</div>' : '');
      qs('[data-fxtrade]', box)?.addEventListener('click', () => openMarket(p));
  };
  const load = (p) => {
    pair = p;
    tradingOrderbook(p).then((book) => {
      fxWrite(null, p, book);
      renderBook(book, p, false);
    }).catch(() => {
      const c = fxRead();
      const cached = c && c.books && c.books[p];
      if (cached) { renderBook(cached, p, true); return; }
      if (!qs('#fxbook', root)) return;
      box.innerHTML = '<div class="empty" style="padding:14px">Carnet indisponible — serveur injoignable.</div>';
    });
  };
  const paintChips = (markets) => {
    chips.innerHTML = markets.map((m) =>
      '<button class="chip' + (m.pair === pair ? ' on' : '') + '" data-fxpair="' + esc(m.pair) + '">USD/' + esc(m.quote) + '</button>').join('');
    on(root, '[data-fxpair]', 'click', (el) => {
      chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.fxpair === el.dataset.fxpair));
      load(el.dataset.fxpair);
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
    fxWrite(markets.map((m) => ({ pair: m.pair, quote: m.quote })), null, null);
    paintChips(markets);
    load(markets[0].pair);
  }).catch(() => {
    /* Serveur mort : on ressert la liste des marchés capturée. */
    const c = fxRead();
    if (!qs('#fxpairs', root)) return;
    if (c && c.markets && c.markets.length) {
      paintChips(c.markets);
      const first = c.markets[0].pair;
      const cached = c.books && c.books[first];
      if (cached) { pair = first; renderBook(cached, first, true); }
      else box.innerHTML = staleNote() + '<div class="empty" style="padding:14px">Carnet en cache indisponible.</div>';
      return;
    }
    box.innerHTML = '<div class="empty" style="padding:14px">Marché indisponible — serveur injoignable.</div>';
  });
}

/* Onglet Marché : cours réels inline — BORB + crypto, sans action
 * (l'achat crypto se fait dans la Boutique, le fiat dans le carnet). */
export function paintMarketTab(root) {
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
export function paintCoursFiat(root) {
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
export function paintPublications(root) {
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
export function paintEarn(root) {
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
      '<div class="fld"><label>Code PIN</label><input class="inp pin-input" id="epin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/></div>'
  });
  const btn = document.createElement('button');
  btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Confirmer le staking';
  btn.addEventListener('click', async () => {
    const amount = Number(m.card.querySelector('#eamt').value || 0);
    const pin = m.card.querySelector('#epin').value || '';
    const pinEl = m.card.querySelector('#epin');
    if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); pinShake(pinEl); return; }
    if (!(amount > 0)) { toast('Montant invalide'); return; }
    btn.disabled = true;
    try {
      const r = await earnSubscribe({ uq, currency, amount, pin });
      if (r && r.status === 'success') { m.close(); toast('Position ouverte'); }
      else { toast((r && r.message) || 'Staking refusé'); if (/pin|code/i.test((r && r.message) || '')) { pinShake(pinEl); pinEl.value = ''; } }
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
      '<input class="inp pin-input" id="ewpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/></div>'
  });
  const btn = document.createElement('button');
  btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Retirer';
  btn.addEventListener('click', async () => {
    const pin = m.card.querySelector('#ewpin').value || '';
    const pinEl = m.card.querySelector('#ewpin');
    if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); pinShake(pinEl); return; }
    btn.disabled = true;
    try {
      const r = await earnWithdraw({ uq, position_id: positionId, pin });
      if (r && r.status === 'success') { m.close(); toast('Retrait effectué'); }
      else { toast((r && r.message) || 'Retrait refusé'); if (/pin|code/i.test((r && r.message) || '')) { pinShake(pinEl); pinEl.value = ''; } }
    } catch (e) { toast(e && e.message ? e.message : 'Retrait impossible'); }
    btn.disabled = false;
  });
  m.card.querySelector('.sbody')?.appendChild(btn);
}

/* Marché › Perf. : /api/trading/performance/{uq}?periode= —
 * exécutions, positions ouvertes, totaux par devise. */
export function paintPerf(root) {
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


export function paintGuideStats(root) {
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
          '<div class="conv-pin"><input class="inp pin-input" id="opin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/>' +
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
        const pinEl = body.querySelector('#opin');
        if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); pinShake(pinEl); return; }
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
          } else { btn.disabled = false; toast((r && r.message) || 'Ordre refusé'); if (/pin|code/i.test((r && r.message) || '')) { pinShake(pinEl); pinEl.value = ''; } }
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

