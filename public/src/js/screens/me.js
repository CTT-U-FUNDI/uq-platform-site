import { state } from '../core/store.js?v=2';
import { icon, esc, on, qs, compact, usd } from '../core/dom.js?v=4';
import { go, back } from '../core/router.js';
import { toast } from '../ui/kit.js';
import { remoteListings as remote, refresh, loadStats, statsData } from '../core/remote.js';
import { playerStats } from '../core/api.js?v=10';

/* « Mes contenus » — 100 % réel :
 *  - annonces du membre : items locaux (outbox) + items ZANDO distants
 *    dont shop_id = son UQ ;
 *  - stats : /api/profile/stats/{uq} (ventes, publications, vues, likes) ;
 *  - lecteur payant : /api/player/stats (sessions, secondes, points payés). */

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

/* Anti-boucle : un .then(__uqRender) dans render() re-déclenche un render
 * à chaque passage — la promesse résout toujours, donc boucle infinie. */
let playerAsked = false;

export function render() {
  const uq = myUq();
  const st = uq ? statsData(uq) : null;
  const s = (st && st.stats) || {};
  /* Compteurs REELS du serveur (/api/profile/stats) : le total local
   * gonfle avec les brouillons des autres ecrans, il ne sert jamais de
   * compteur quand le serveur a repondu. */
  const itemsStats = (s.items || {});

  void refresh();
  if (uq) void loadStats(uq);
  if (!playerAsked) {
    playerAsked = true;
    void playerStats().then(() => window.__uqRender?.()).catch(() => {});
  }

  /* Mes annonces : locales (brouillons/outbox) + distantes (shop_id = UQ). */
  const local = (state.listings || []).filter((l) => l.mine !== false);
  const dist = remote().filter((l) => l.seller === uq || l.seller === (st && st.pseudo));
  const items = [...local, ...dist];

  const totalVues = items.reduce((n, l) => n + (l.views || 0), 0);
  const enLigne = items.filter((l) => l.online !== false && !l.sold).length;
  const ventes = s.ventes || items.filter((l) => l.sold).length || 0;

  return '<div class="screen" style="padding-bottom:110px">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Mes contenus</h1>' +
      '<button class="iconbtn" data-add aria-label="Ajouter">' + icon('plus') + '</button>' +
    '</div>' +

    '<div class="card" style="background:linear-gradient(135deg,rgba(168,85,247,.16),rgba(0,122,255,.1))">' +
      '<div class="row2" style="margin-top:4px;gap:8px">' +
        '<div class="stat"><b>' + compact(st ? (s.total_publications || 0) : items.length) + '</b><span>annonces</span></div>' +
        '<div class="stat"><b>' + compact(st ? (itemsStats.vues ?? s.total_vues_recues ?? 0) : totalVues) + '</b><span>vues</span></div>' +
        '<div class="stat"><b>' + compact(st ? (itemsStats.likes ?? s.total_likes_recus ?? 0) : 0) + '</b><span>j’aime</span></div>' +
        '<div class="stat"><b>' + (st ? (s.ventes || 0) : ventes) + '</b><span>ventes</span></div>' +
      '</div>' +
      '<div class="tiny" style="margin-top:10px">' + enLigne + ' en ligne · ' +
        (s.anciennete_jours ? Math.floor(s.anciennete_jours) + ' jours d’ancienneté' : 'nouveau membre') + '</div>' +
    '</div>' +

    '<div class="shieldrow"><span>' + icon('shield') + '</span><span><span class="b">Identité UQ</span><br/>' +
      '<span class="s">' + esc(uq || 'compte non connecté') + (s.kyc_verifie ? ' · KYC vérifié' : '') + '</span></span></div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px;display:flex;align-items:center"><b style="font-size:12.5px">Mes annonces</b>' +
        '<span class="tiny" style="margin-left:auto">' + items.length + ' contenu(s)</span></div>' +
      (items.length ? items.slice(0, 30).map((l) =>
        '<button class="li" data-open="' + l.id + '">' +
          '<span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-size:17px;background:linear-gradient(135deg,' + (l.gradient ? l.gradient[0] : '#333') + ',#141020);border:1px solid var(--line2)">' + (l.emoji || '📦') + '</span>' +
          '<span class="txt"><b>' + esc(l.title) + '</b><span>' +
            (l.sync === 'pending' ? '⏳ synchro en cours' : l.sync === 'failed' ? '⚠ non synchronisée' :
             l.sold ? 'vendu' : l.online === false ? 'hors ligne' : 'en ligne') +
            ' · ' + compact(l.views || 0) + ' vues</span></span>' +
          '<span class="val" style="color:var(--txt)">' + usd(l.price) + '</span></button>').join('')
        : '<div class="empty">Aucune annonce — publie depuis le studio.</div>') +
      '<button class="li" data-add><span class="ico">' + icon('plus') + '</span>' +
        '<span class="txt"><b>Nouvelle annonce</b><span>studio guidé</span></span></button>' +
    '</div>' +

    '<div class="card tight">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Revenus</b></div>' +
      '<div class="li"><span class="ico">' + icon('wallet') + '</span>' +
        '<span class="txt"><b>Coffre & portefeuilles</b><span>BORBs, USD, CDF — soldes réels</span></span>' +
        '<span class="go" data-wallet>Ouvrir</span></div>' +
      '<div class="li"><span class="ico">' + icon('chart') + '</span>' +
        '<span class="txt"><b>Analytics</b><span>vues, ventes, conversion</span></span>' +
        '<span class="go" data-analytics>Voir</span></div>' +
    '</div>' +
  '</div>';
}

export function mount(root) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
  on(root, '[data-add]', 'click', () => go('/studio'));
  on(root, '[data-open]', 'click', (el) => go('/listing/' + el.dataset.open));
  on(root, '[data-wallet]', 'click', () => go('/wallet'));
  on(root, '[data-analytics]', 'click', () => go('/analytics'));
}
