/* Portefeuille (ex-Mon trading) : wallet complet façon Binance —
 * total estimé, soldes par rôle (disponible / en ordre / séquestre),
 * réserves des ordres, P2P, activité 24 h.
 * Source unique : /api/trading/overview/{uq} (soldes fiat+crypto des
 * multi_wallets) + ledger nœud pour le BORB — la route exclut BORB. */

import { esc, qs } from '../../../core/dom.js?v=3';
import { tradingOverview } from '../../../core/api.js?v=9';
import { loadWallet, walletBalances, borbPriceUsd, fiatRate } from '../../wallet.js?v=12';
import { lastSeenLabel } from '../../../core/watchdog.js?v=1';

/* Dernière capture overview persistée — sert le visuel quand le
 * serveur dort (données datées, jamais inventées). */
const OV_KEY = (uq) => 'uq_trading_overview_' + (uq || '');
function cacheRead(uq) {
  try { return JSON.parse(localStorage.getItem(OV_KEY(uq)) || 'null'); } catch { return null; }
}
function cacheWrite(uq, d) {
  try { localStorage.setItem(OV_KEY(uq), JSON.stringify({ ts: Math.floor(Date.now() / 1000), d })); } catch {}
}

export function paintTradingTab(root) {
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

  Promise.all([
    tradingOverview(uq)
      .then((d) => { if (d && !d.status) { cacheWrite(uq, d); return { d }; } return { d: null }; })
      .catch(() => { const c = cacheRead(uq); return c ? { d: c.d, cachedAt: c.ts } : { d: null }; }),
    loadWallet().catch(() => null)
  ]).then(([ov]) => {
    const d = ov.d, cachedAt = ov.cachedAt;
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
      (cachedAt ? '<div class="empty" style="padding:10px 14px;margin:0 14px 8px">' +
        'Données en cache — capturées ' +
        (() => { const a = Math.max(0, Math.floor(Date.now() / 1000 - cachedAt));
          return a < 60 ? 'à l’instant' : a < 3600 ? 'il y a ' + Math.floor(a / 60) + ' min'
            : a < 86400 ? 'il y a ' + Math.floor(a / 3600) + ' h' : 'il y a ' + Math.floor(a / 86400) + ' j'; })() +
        (lastSeenLabel() ? ' · serveur ' + lastSeenLabel() : '') + '.</div>'
        : (!d ? '<div class="empty" style="padding:10px 14px;margin:0 14px 8px">' +
        'Vue d’ensemble indisponible — soldes locaux affichés.</div>' : '')) +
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
