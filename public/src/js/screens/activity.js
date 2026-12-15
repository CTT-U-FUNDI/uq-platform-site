import { state, save, markNotifsRead, unreadNotifs, allListings, fmtUsd, fmtFc } from '../core/store.js?v=2';
import { meData, loadMe, statsData, loadStats, refresh, remoteListings } from '../core/remote.js';
import { notificationsList, notificationsRead, analyticsWallet, borbBalanceSeries, zandoItemInteractions, hasSession } from '../core/api.js?v=10';
import { icon, esc, on, qs, compact, usd } from '../core/dom.js?v=4';
import { go, back } from '../core/router.js';
import { toast } from '../ui/kit.js';

/* ---------------- Activité — notifications RÉELLES ----------------
 * GET /api/notifications/{uq} → {notifications:[…]} — chaque entrée est
 * affichée telle quelle (title/message/type/created_at selon le producteur).
 * Onglets : Tout · Système · Personnel · Demandes. */

const NOTIFS = { list: [], loading: false, loaded: false };

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

export async function loadNotifs(force = false) {
  const uq = myUq();
  if (!uq || !hasSession()) return NOTIFS;
  if (NOTIFS.loading || (NOTIFS.loaded && !force)) return NOTIFS;
  NOTIFS.loading = true;
  try {
    const d = await notificationsList(uq);
    NOTIFS.list = (d && d.notifications) || [];
    NOTIFS.loaded = true;
  } catch {
    /* garde la liste précédente */
  } finally {
    NOTIFS.loading = false;
  }
  return NOTIFS;
}

function notifKind(n) {
  const t = String(n.type || n.kind || n.categorie || '').toLowerCase();
  if (/demande|friend|follow|reseau/.test(t)) return 'demandes';
  if (/sys|system|admin|platform|ubi/.test(t)) return 'sys';
  return 'perso';
}

function notifText(n) {
  return {
    title: n.title || n.titre || n.message || n.type || 'Notification',
    meta: n.meta || n.body || n.description || '',
    when: fmtWhen(n.created_at || n.timestamp || n.date || n.when)
  };
}

function fmtWhen(ts) {
  const n = Number(ts);
  if (!n) return '';
  const d = new Date(n < 1e12 ? n * 1000 : n);
  if (isNaN(d)) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 3600e3) return 'il y a ' + Math.max(1, Math.round(diff / 60e3)) + ' min';
  if (diff < 86400e3) return 'il y a ' + Math.round(diff / 3600e3) + ' h';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

const TABS = [['all', 'Tout'], ['perso', 'Personnel'], ['sys', 'Système'], ['demandes', 'Demandes']];

/* Anti-boucle : une promesse .then(__uqRender) dans render() re-peindrait
 * l'écran à l'infini — on ne demande chaque source QU'UNE fois. */
const _asked = new Set();
function askOnce(key, fn) {
  if (_asked.has(key)) return;
  _asked.add(key);
  void fn().then(() => window.__uqRender?.()).catch(() => {});
}

export function renderNotifs(ctx) {
  const filter = ctx.params.get('f') || 'all';
  askOnce('notifs', () => loadNotifs());
  let list = NOTIFS.list.slice();
  if (filter !== 'all') list = list.filter((n) => notifKind(n) === filter);
  return '<div class="screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Activité</h1>' +
      '<button class="btn sm ghost" data-readall>Tout lire</button>' +
    '</div>' +
    '<div class="chips" style="padding-top:2px">' +
      TABS.map(([id, txt]) =>
        '<button class="chip ' + (filter === id ? 'on' : '') + '" data-f="' + id + '">' + txt + '</button>').join('') +
    '</div>' +
    (NOTIFS.loading && !NOTIFS.loaded ? '<div class="empty">Chargement…</div>' : '<div id="nlist">' + rows(list) + '</div>') +
  '</div>';
}

function rows(list) {
  if (!list.length) return '<div class="empty"><span class="e">🔔</span>Aucune notification pour le moment.</div>';
  return list.map((n, i) => {
    const t = notifText(n);
    const kind = notifKind(n);
    const ic = kind === 'demandes' ? '👥' : kind === 'sys' ? '⚡' : '🔔';
    return '<button class="nrow" data-n="' + i + '">' +
      '<span class="ni">' + ic + '</span>' +
      '<span class="nb"><span class="nt">' + esc(t.title) + '</span>' +
        (t.meta ? '<span class="nm">' + esc(String(t.meta).slice(0, 120)) + '</span>' : '') +
        (t.when ? '<span class="nm">' + esc(t.when) + '</span>' : '') +
      '</span>' +
      '<span class="go">Voir</span>' +
    '</button>';
  }).join('');
}

export function mountNotifs(root) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
  qs('[data-readall]', root)?.addEventListener('click', async () => {
    try { await notificationsRead({}); } catch {}
    toast('Notifications marquées lues');
    loadNotifs(true).then(() => window.__uqRender?.());
  });
  on(root, '[data-f]', 'click', (el) => go('/notifications?f=' + el.dataset.f));
  on(root, '[data-n]', 'click', (el) => {
    const n = NOTIFS.list[Number(el.dataset.n)];
    if (!n) return;
    /* Route éventuelle portée par la notif (deep link). */
    const r = n.route || n.lien || n.url || n.path;
    if (r && typeof r === 'string' && r.startsWith('/')) go(r);
    else toast('Pas de destination pour cette notification');
  });
}

/* ---------------- Analytics — données RÉELLES ----------------
 *  - GET /api/analytics/wallet/{uq}?periode=… (séries wallet)
 *  - GET /api/borb/balance/series/{uq} (solde BORB dans le temps)
 *  - stats profil (vues/likes/ventes) via /api/profile/stats */

const ANA = { data: null, loading: false, periode: '30j', items: null };

export async function loadAnalytics(periode = '30j') {
  const uq = myUq();
  if (!uq || !hasSession()) return ANA;
  ANA.loading = true;
  const [w, s] = await Promise.allSettled([
    analyticsWallet(uq, periode),
    borbBalanceSeries(uq, periode)
  ]);
  ANA.data = {
    wallet: w.status === 'fulfilled' ? w.value : null,
    series: s.status === 'fulfilled' ? s.value : null
  };
  ANA.loading = false;
  return ANA;
}

/* Historique réel PAR CONTENU : chaque vue/like/commentaire/partage
 * enregistré via /interact est relu dans /interactions et agrégé —
 * 3 vues sur un article = 3 vues ici. */
function dayKey(ts) {
  const s = String(ts || '');
  const m = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (m) return m[0];
  const n = Number(ts);
  if (n) {
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }
  return '';
}

function last7Keys() {
  const out = [];
  const now = Date.now();
  for (let i = 6; i >= 0; i--) out.push(new Date(now - i * 86400e3).toISOString().slice(0, 10));
  return out;
}

async function loadMyContents() {
  const uq = myUq();
  if (!uq || !hasSession()) { ANA.items = []; return; }
  try {
    await refresh(true);
    const mine = remoteListings()
      .filter((p) => p.remote && String(p.seller) === uq)
      .slice(0, 12);
    ANA.items = await Promise.all(mine.map(async (p) => {
      const it = {
        id: p.id, title: p.title, price: p.price,
        counts: { view: 0, like: 0, comment: 0, share: 0 },
        days: {}, daysL: {}
      };
      try {
        const d = await zandoItemInteractions(p.id);
        const arr = (d && d.data && d.data.interactions) || [];
        arr.forEach((x) => {
          const t = String(x.type || '');
          if (it.counts[t] !== undefined) it.counts[t]++;
          const day = dayKey(x.created_at);
          if (!day) return;
          if (t === 'view') it.days[day] = (it.days[day] || 0) + 1;
          if (t === 'like') it.daysL[day] = (it.daysL[day] || 0) + 1;
        });
      } catch { /* item sans interactions encore */ }
      return it;
    }));
  } catch {
    ANA.items = [];
  }
}

function contentsCard() {
  if (ANA.items === null) {
    return '<div class="card tight" style="margin-bottom:12px"><div class="empty" style="padding:14px">Chargement de tes publications…</div></div>';
  }
  if (!ANA.items.length) {
    return '<div class="card tight" style="margin-bottom:12px"><div class="empty" style="padding:14px">Aucune publication pour le moment — publie depuis le Studio.</div></div>';
  }
  const days = last7Keys();
  const tot = ANA.items.reduce((a, it) => ({
    v: a.v + it.counts.view, l: a.l + it.counts.like,
    c: a.c + it.counts.comment, s: a.s + it.counts.share
  }), { v: 0, l: 0, c: 0, s: 0 });
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Mes publications</b>' +
    '<span class="tiny" style="margin-left:8px">historique réel · 1 rencontre = 1 vue</span></div>' +
    '<div class="tline" style="padding:0 14px 8px"><span>Total sur tes annonces</span>' +
      '<b>👁 ' + compact(tot.v) + ' · ♥ ' + compact(tot.l) + ' · 💬 ' + compact(tot.c) + ' · ↗ ' + compact(tot.s) + '</b></div>' +
    /* Courbe globale : vues + j'aime par jour, toutes annonces confondues. */
    (() => {
      const per = days.map((d) => ANA.items.reduce((n, it) => n + (it.days[d] || 0) + (it.daysL[d] || 0), 0));
      const mx = Math.max(1, ...per);
      return '<div style="padding:0 14px 10px"><div class="tiny" style="margin-bottom:4px">Vues + j’aime · 7 derniers jours</div>' +
        '<div class="bars">' + per.map((v, i) =>
          '<i style="height:' + Math.max(v ? 8 : 3, Math.round((v / mx) * 100)) +
          "%;opacity:" + (v ? 1 : 0.25) + '" title="' + days[i] + ' : ' + v + '"></i>').join('') +
        '</div></div>';
    })() +
    ANA.items.map((it) =>
      '<button class="li" data-aid="' + esc(it.id) + '" style="width:100%;text-align:left">' +
        '<span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-size:16px;background:rgba(168,85,247,.12);border:1px solid var(--line2)">📦</span>' +
        '<span class="txt"><b>' + esc(it.title) + '</b>' +
          '<span class="tiny">👁 ' + compact(it.counts.view) + ' · ♥ ' + compact(it.counts.like) +
          ' · 💬 ' + compact(it.counts.comment) + ' · ↗ ' + compact(it.counts.share) + '</span></span>' +
        '<span class="go">Analytics</span>' +
      '</button>').join('') +
  '</div>';
}

function seriePoints(d) {
  /* Formats tolérés : {series|points|data:[{t|date|jour, v|value|solde}]}
   * ou tableau brut. */
  const src = d && (d.series || d.points || d.data || d.items || d);
  if (!Array.isArray(src)) return [];
  return src.map((p) => ({
    label: String(p.date || p.jour || p.t || p.label || ''),
    v: Number(p.solde_points ?? p.cumul_flux ?? p.flux_net ?? p.value ?? p.v ?? p.solde ?? p.balance ?? 0) || 0
  })).filter((p) => p.v !== 0 || p.label);
}

function barChart(points) {
  const vals = points.map((p) => p.v);
  const max = Math.max(...vals, 1);
  return '<div class="bars">' + points.map((p, i) =>
    '<i class="' + (p.v >= max * 0.7 ? 'hot' : '') + '" style="height:' +
    Math.max(4, Math.round((p.v / max) * 100)) + '%" title="' + esc(p.label) + ' : ' +
    p.v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + '"></i>').join('') + '</div>';
}

export function renderAnalytics(ctx) {
  const periode = ctx.params.get('p') || ANA.periode || '30j';
  ANA.periode = periode;
  askOnce('ana:' + periode, () => loadAnalytics(periode));
  askOnce('anastats', () => loadStats(myUq()));
  askOnce('anacontents', () => loadMyContents());

  const uq = myUq();
  const st = statsData(uq);
  const s = (st && st.stats) || {};
  const points = seriePoints(ANA.data && ANA.data.series) || seriePoints(ANA.data && ANA.data.wallet);
  const w = ANA.data && ANA.data.wallet;
  const wTotals = w && w.totals;

  const vues = s.total_vues_recues || 0;
  const likes = s.total_likes_recus || 0;
  const ventes = s.ventes || 0;
  const note = Number(s.note_moyenne) || 0;

  return '<div class="screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Analytics</h1>' +
      '<button class="iconbtn" data-export aria-label="Exporter">' + icon('share') + '</button>' +
    '</div>' +
    '<div class="chips">' +
      [['7j', '7 jours'], ['30j', '30 jours'], ['1an', '1 an']].map(([id, t]) =>
        '<button class="chip ' + (periode === id ? 'on' : '') + '" data-p="' + id + '">' + t + '</button>').join('') +
    '</div>' +

    (ANA.loading && !ANA.data ? '<div class="empty">Chargement des données…</div>' :

    '<div class="kpis">' +
      '<div class="kpi"><div class="k">Vues</div><div class="v">' + compact(vues) + '</div><div class="d">sur ton profil</div></div>' +
      '<div class="kpi"><div class="k">J’aime</div><div class="v">' + compact(likes) + '</div><div class="d">reçus</div></div>' +
      '<div class="kpi"><div class="k">Ventes</div><div class="v">' + compact(ventes) + '</div><div class="d">confirmées</div></div>' +
      '<div class="kpi"><div class="k">Note</div><div class="v">' + (note ? note.toFixed(1) : '—') + '</div><div class="d">' + (s.nb_avis || 0) + ' avis</div></div>' +
    '</div>' +

    (points.length ?
      '<div class="card" style="padding:12px 8px 6px">' +
        '<div style="display:flex;align-items:center;padding:0 8px 4px"><b style="font-size:12.5px">Solde BORB</b>' +
        '<span class="tiny" style="margin-left:auto">' + periode + ' derniers jours</span></div>' +
        barChart(points.slice(-31)) +
        '<div class="axis"><span>' + esc(points[0].label || 'début') + '</span><span>aujourd’hui</span></div>' +
      '</div>' :
      '<div class="card"><div class="empty" style="padding:16px">Pas encore de série — ton historique BORB s’affichera ici.</div></div>') +

    (wTotals ?
      '<div class="card tight" style="margin-bottom:12px">' +
        '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Wallet · ' + esc(periode) + '</b></div>' +
        '<div class="tline"><span>Solde actuel (points)</span><b>' + Number(w.solde_actuel_points || 0).toLocaleString('fr-FR') + '</b></div>' +
        '<div class="tline"><span>Entrées</span><b style="color:#7ee2a1">+' + Number(wTotals.entrees || 0).toLocaleString('fr-FR') + '</b></div>' +
        '<div class="tline"><span>Sorties</span><b style="color:#ff9d9d">−' + Number(wTotals.sorties || 0).toLocaleString('fr-FR') + '</b></div>' +
        '<div class="tline"><span>Transactions</span><b>' + Number(wTotals.transactions || 0).toLocaleString('fr-FR') + '</b></div>' +
      '</div>' : '') +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Activité réseau</b></div>' +
      '<div class="tline"><span>Abonnés</span><b>' + compact(s.total_abonnes || 0) + '</b></div>' +
      '<div class="tline"><span>Abonnements</span><b>' + compact(s.total_abonnements || 0) + '</b></div>' +
      '<div class="tline"><span>Publications</span><b>' + compact(s.total_publications || 0) + '</b></div>' +
      '<div class="tline"><span>Commentaires reçus</span><b>' + compact(s.total_commentaires_recus || 0) + '</b></div>' +
    '</div>' +

    contentsCard() +

    '<div style="padding:4px 14px 16px"><button class="btn" style="width:100%" data-boost>Publier pour booster</button></div>') +
  '</div>';
}

/* ---------------- Analytics PAR PUBLICATION ----------------
 * Route /analytics/item/{id} — le tableau détaillé d'UNE annonce :
 * compteurs cumulés + courbe 30 j + dernières interactions réelles. */

const AITEM = { id: '', data: null, loading: false };

const ITYPE = { view: 'Vue', like: 'J’aime', comment: 'Commentaire', share: 'Partage' };
const IEMOJI = { view: '👁', like: '♥', comment: '💬', share: '↗' };

function commentText(raw) {
  try {
    const d = JSON.parse(raw || '{}');
    return String(d.content || d.text || d.message || '').slice(0, 80);
  } catch { return ''; }
}

async function loadItemAnalytics(id) {
  AITEM.id = id;
  AITEM.loading = true;
  try {
    const d = await zandoItemInteractions(id);
    const arr = (d && d.data && d.data.interactions) || [];
    const counts = { view: 0, like: 0, comment: 0, share: 0 };
    const days = {};
    arr.forEach((x) => {
      const t = String(x.type || '');
      if (counts[t] !== undefined) counts[t]++;
      const day = dayKey(x.created_at);
      if (!day) return;
      days[day] = days[day] || { v: 0, l: 0, c: 0, s: 0 };
      if (t === 'view') days[day].v++;
      else if (t === 'like') days[day].l++;
      else if (t === 'comment') days[day].c++;
      else if (t === 'share') days[day].s++;
    });
    AITEM.data = { counts, days, recent: arr.slice(0, 15) };
  } catch {
    AITEM.data = { counts: { view: 0, like: 0, comment: 0, share: 0 }, days: {}, recent: [] };
  }
  AITEM.loading = false;
}

function last30Keys() {
  const out = [];
  const now = Date.now();
  for (let i = 29; i >= 0; i--) out.push(new Date(now - i * 86400e3).toISOString().slice(0, 10));
  return out;
}

export function renderAnalyticsItem(ctx) {
  let id = ctx.path.split('/').filter(Boolean)[2] || '';
  try { id = decodeURIComponent(id); } catch { /* id brut */ }
  if (AITEM.id !== id || (!AITEM.data && !AITEM.loading)) {
    AITEM.data = null;
    askOnce('aitem:' + id, () => loadItemAnalytics(id));
  }
  const title = ((ANA.items || []).find((i) => i.id === id) || {}).title || 'Publication';
  const d = AITEM.data;
  const days = last30Keys();

  return '<div class="screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1 style="font-size:16px">Analytics</h1><div style="width:34px"></div>' +
    '</div>' +
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 4px"><b style="font-size:13px">' + esc(title) + '</b>' +
        '<div class="tiny" style="margin-top:2px">30 derniers jours · données réelles</div></div>' +
      (AITEM.loading && !d ? '<div class="empty" style="padding:16px">Chargement…</div>' :
        '<div class="kpis" style="grid-template-columns:1fr 1fr">' +
          '<div class="kpi"><div class="k">Vues</div><div class="v">' + compact(d.counts.view) + '</div><div class="d">3 s de visibilité</div></div>' +
          '<div class="kpi"><div class="k">J’aime</div><div class="v">' + compact(d.counts.like) + '</div><div class="d">sur cette annonce</div></div>' +
          '<div class="kpi"><div class="k">Commentaires</div><div class="v">' + compact(d.counts.comment) + '</div><div class="d">reçus</div></div>' +
          '<div class="kpi"><div class="k">Partages</div><div class="v">' + compact(d.counts.share) + '</div><div class="d">hors app</div></div>' +
        '</div>' +
        /* Courbe 30 j : vues (barres) — les j'aime commentent en infobulle. */
        (() => {
          const per = days.map((dd) => (d.days[dd] || { v: 0 }).v);
          const mx = Math.max(1, ...per);
          return '<div style="padding:10px 14px 4px"><div class="tiny" style="margin-bottom:6px">Vues par jour</div>' +
            '<div class="bars">' + per.map((v, i) =>
              '<i style="height:' + Math.max(v ? 8 : 3, Math.round((v / mx) * 100)) +
              "%;opacity:" + (v ? 1 : 0.25) + '" title="' + days[i] + ' : ' + v + ' vue' + (v > 1 ? 's' : '') + '"></i>').join('') +
            '</div>' +
            '<div class="axis"><span>' + esc(days[0]) + '</span><span>aujourd’hui</span></div></div>';
        })() +
        /* Totaux par type sur la période. */
        '<div style="padding:4px 14px 10px">' +
          '<div class="tline"><span>J’aime reçus (30 j)</span><b>' + days.reduce((n, dd) => n + (d.days[dd] || { l: 0 }).l, 0) + '</b></div>' +
          '<div class="tline"><span>Commentaires (30 j)</span><b>' + days.reduce((n, dd) => n + (d.days[dd] || { c: 0 }).c, 0) + '</b></div>' +
          '<div class="tline"><span>Partages (30 j)</span><b>' + days.reduce((n, dd) => n + (d.days[dd] || { s: 0 }).s, 0) + '</b></div>' +
        '</div>') +
    '</div>' +
    /* Dernières interactions réelles. */
    '<div class="card tight">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Activité récente</b></div>' +
      (d.recent.length ? d.recent.map((x) =>
        '<div class="li" style="padding:9px 14px">' +
          '<span class="ico">' + (IEMOJI[x.type] || '•') + '</span>' +
          '<span class="txt"><b>' + (ITYPE[x.type] || x.type) + '</b>' +
            (x.type === 'comment' ? '<span>' + esc(commentText(x.data)) + '</span>' : '') +
            '<span class="tiny">' + esc(fmtWhen(x.created_at)) + '</span></span>' +
        '</div>').join('')
      : '<div class="empty" style="padding:14px">Aucune interaction pour le moment.</div>') +
    '</div>' +
  '</div>';
}

export function mountAnalyticsItem(root) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
}

export function mountAnalytics(root) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
  qs('[data-boost]', root)?.addEventListener('click', () => go('/studio'));
  qs('[data-export]', root)?.addEventListener('click', async () => {
    /* Export réel : CSV des points de la série courante. */
    const points = seriePoints(ANA.data && (ANA.data.series || ANA.data.wallet)) || [];
    if (!points.length) { toast('Pas de données à exporter'); return; }
    const csv = 'date,valeur\n' + points.map((p) => p.label + ',' + p.v).join('\n');
    try {
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'uq-analytics-' + ANA.periode + 'j.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast('CSV exporté');
    } catch { toast('Export impossible sur cet appareil'); }
  });
  on(root, '[data-p]', 'click', (el) => go('/analytics?p=' + el.dataset.p));
  on(root, '[data-aid]', 'click', (el) => go('/analytics/item/' + encodeURIComponent(el.dataset.aid)));
}
