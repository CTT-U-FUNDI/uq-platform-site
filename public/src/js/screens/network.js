import { loadNetwork, networkData, statsData, loadStats } from '../core/remote.js';
import { icon, esc, on, qs } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast } from '../ui/kit.js';

/* Réseau réel : /api/follow/{handle}/followers|following.
 * Le backend renvoie des identités publiques {pseudo, name, avatar_url}
 * (le UQ n'est jamais exposé — on navigue par pseudo, que
 * /api/profile/stats résout). */

/* Une seule requête par handle+onglet : le .then(__uqRender) repeint
 * l'écran à l'arrivée des données sans boucler (render ne relance pas). */
const _asked = new Set();
function askOnce(key, fn) {
  if (_asked.has(key)) return;
  _asked.add(key);
  void fn().then(() => window.__uqRender?.()).catch(() => {});
}

export function render(ctx) {
  const handle = decodeURIComponent(ctx.params.get('handle') || '');
  const tab = ctx.params.get('tab') === 'following' ? 'following' : 'followers';
  askOnce('st:' + handle, () => loadStats(handle));
  askOnce('net:' + handle + ':' + tab, () => loadNetwork(handle, tab));
  const d = networkData(handle, tab);
  const list = tab === 'following' ? (d && d.abonnements) : (d && d.abonnes);
  const st = statsData(handle);
  const displayName = (st && st.name) || ('uq@' + handle);

  const items = Array.isArray(list) ? list : null;
  const rows = items == null
    ? '<div class="empty">Chargement…</div>'
    : items.length
      ? items.map((m) => {
          const pseudo = m.pseudo || m.name || '';
          const ava = m.avatar_url
            ? '<img src="' + esc(m.avatar_url) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%"/>'
            : icon('user');
          return '<button class="li" data-open="' + esc(pseudo) + '">' +
            '<span style="width:34px;height:34px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:rgba(255,255,255,.06);flex:0 0 34px">' + ava + '</span>' +
            '<span class="txt"><b>' + esc(m.name || pseudo) + '</b><span>' + esc(pseudo ? '@' + pseudo : '') + '</span></span>' +
            icon('chev', 'chev') +
          '</button>';
        }).join('')
      : '<div class="empty">Personne pour le moment.</div>';

  return '<div class="screen" style="padding-bottom:110px">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>' + esc(displayName) + '</h1><div style="width:34px"></div>' +
    '</div>' +
    '<div class="tabs2" style="display:flex;gap:8px;margin:0 14px 12px">' +
      '<button class="btn ' + (tab === 'followers' ? '' : 'ghost') + '" data-tab="followers" style="flex:1">Abonnés' + (d && d.total != null ? ' · ' + d.total : '') + '</button>' +
      '<button class="btn ' + (tab === 'following' ? '' : 'ghost') + '" data-tab="following" style="flex:1">Abonnements' + (d && d.total != null ? ' · ' + d.total : '') + '</button>' +
    '</div>' +
    '<div class="card tight">' + rows + '</div>' +
  '</div>';
}

export function mount(root, ctx) {
  const handle = decodeURIComponent(ctx.params.get('handle') || '');
  qs('[data-back]', root)?.addEventListener('click', () => back());
  on(root, '[data-tab]', 'click', (el) => {
    go('/network/' + encodeURIComponent(handle) + '?tab=' + el.dataset.tab);
  });
  on(root, '[data-open]', 'click', (el) => {
    const p = el.dataset.open;
    if (p) go('/u/' + encodeURIComponent(p));
    else toast('Profil indisponible');
  });
}
