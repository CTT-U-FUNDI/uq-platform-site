import { CATEGORIES } from '../data/seed.js';
import { allListings } from '../core/store.js?v=2';
import { remoteListings, refresh } from '../core/remote.js';
import { demandesList } from '../core/api.js?v=10';
import { icon, usd, esc, on, qs } from '../core/dom.js?v=4';
import { go, back } from '../core/router.js';

export function render(ctx) {
  const q = (ctx.params.get('q') || '').toLowerCase();
  const cat = ctx.params.get('cat') || 'all';
  /* Une seule demande de refresh par session d'écran : le .then repeint
   * quand le cache distant arrive (sinon la liste resterait figée). */
  if (!render._asked) { render._asked = true; void refresh().then(() => window.__uqRender?.()).catch(() => {}); }
  const items = [...allListings(), ...remoteListings()].filter((l) =>
    (cat === 'all' || l.cat === cat) &&
    (!q || (l.title + ' ' + l.desc + ' ' + l.seller + ' ' + l.sub).toLowerCase().includes(q))
  );
  return (
    '<div class="screen">' +
      '<div class="shead">' +
        '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
        '<h1>Explorer</h1>' +
        '<button class="iconbtn" data-ia aria-label="Recherche IA">' + icon('sparkle') + '</button>' +
      '</div>' +
      '<div style="padding:0 14px 10px"><div class="search">' +
        icon('search') + '<input id="q" placeholder="Que veux-tu acheter ?" value="' + esc(q) + '" autocomplete="off"/>' +
        '<span class="ia">✦ IA</span></div></div>' +
      '<div class="chips" id="chips" style="padding-top:4px">' +
        '<button class="chip ' + (cat === 'all' ? 'on' : '') + '" data-cat="all">Tout</button>' +
        CATEGORIES.map((c) => '<button class="chip ' + (cat === c.id ? 'on' : '') + '" data-cat="' + c.id + '">' + c.emoji + ' ' + c.name + '</button>').join('') +
      '</div>' +
      '<div class="tiny" style="padding:0 16px 10px">' + items.length + ' annonce(s) · ' + (q ? '« ' + esc(q) + ' »' : 'autour de toi') + '</div>' +
      '<div id="demandes"></div>' +
      (items.length
        ? '<div class="grid" id="tiles">' + items.map((l) =>
            '<button class="tile" data-open="' + l.id + '">' +
              '<div class="thumb" style="--g1:' + l.gradient[0] + ';--g2:' + l.gradient[1] + '">' +
                (l.media && (l.media.src || l.media.poster)
                  ? '<img class="thumbimg" src="' + (l.media.src || l.media.poster) + '" alt=""/>'
                  : l.emoji) + '</div>' +
              '<div class="body"><div class="tt">' + esc(l.title) + '</div>' +
              '<div class="tp">' + usd(l.price) + '</div>' +
              '<div class="tm">' + icon('pin') + ' ' + l.distance.toFixed(1).replace('.', ',') + ' km · ' + esc(l.seller) + '</div></div>' +
            '</button>').join('') + '</div>'
        : '<div class="empty"><span class="e">🧭</span>Rien ici pour l’instant.<br/>Essaie une autre catégorie ou publie ta recherche.</div>') +
    '</div>'
  );
}

export function mount(root, ctx) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
  /* Demandes réelles des membres (« je cherche quoi » publiées). */
  const box = qs('#demandes', root);
  if (box) {
    demandesList().then((d) => {
      const list = (d && d.demandes) || [];
      if (!list.length || !qs('#demandes', root)) return;
      qs('#demandes', root).innerHTML =
        '<div class="card tight" style="margin:0 14px 12px">' +
          '<div style="padding:12px 14px 4px" class="eyebrow">Ce que recherchent les membres</div>' +
          list.slice(0, 12).map((x) =>
            '<div class="li"><span class="ico" style="background:rgba(168,85,247,.14);color:#e3cdff">🔎</span>' +
            '<span class="txt"><b>' + esc(x.recherche) + '</b><span>demande anonyme</span></span></div>').join('') +
        '</div>';
    }).catch(() => {});
  }
  qs('[data-ia]', root)?.addEventListener('click', () => {
    const i = qs('#q', root);
    if (i) { i.focus(); i.value = ''; }
  });
  const inp = qs('#q', root);
  inp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') go('/explorer?q=' + encodeURIComponent(inp.value.trim()));
  });
  on(root, '[data-cat]', 'click', (el) => go('/explorer?cat=' + el.dataset.cat));
  on(root, '[data-open]', 'click', (el) => go('/listing/' + el.dataset.open));
}
