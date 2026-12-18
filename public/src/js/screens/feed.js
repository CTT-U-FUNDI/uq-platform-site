import { state, toggleLike, toggleFollow, unreadNotifs, save, SHOP_TYPES, RATE, setRate } from '../core/store.js?v=2';
import { CATEGORIES, subsOf, SHOPS, ADS, LISTINGS, VIDEOS } from '../data/seed.js';
import { icon, filled, usd, esc, on, qs, slug } from '../core/dom.js?v=4';
import { go } from '../core/router.js';
import { toast, popover, sheet, modal, closePop } from '../ui/kit.js';
import { productPanel, shopPanel, videoPanel, adSlide, shopHero } from '../ui/cards.js';
import { remoteListings, findListing } from '../core/remote.js';
import { rememberView } from '../core/viewcache.js';
import { demandeCreate, zandoItemInteract, zandoItemInteractions, liveRate } from '../core/api.js?v=9';
import { shareNatif } from '../core/native.js';
import { enregistrer, vu, recherche, blobMedia } from '../core/uq-cache.js';
import { ensureLifecycle, isLive, labelLeft, republish } from '../core/lifecycle.js';

/* ---------------- top bar ---------------- */
function topbar() {
  return (
    '<div class="top">' +
      '<button class="tbtn" data-act="cats" aria-label="Catégories">' + icon('grid') + '</button>' +
      '<div class="search">' + icon('search') +
        '<input id="q" placeholder="Rechercher sur Zando…" autocomplete="off"/><span class="ia">✦ IA</span>' +
      '</div>' +
      '<button class="tbtn" data-act="tune" aria-label="Ce que je cherche">' + icon('tune') + '</button>' +
      '<button class="tbtn bell" data-act="bell" aria-label="Notifications">' + icon('bell') +
        (unreadNotifs() ? '<span class="ndot"></span>' : '') + '</button>' +
    '</div>'
  );
}

/* ---------------- slides ---------------- */
function heroItem(x) {
  const g = x.gradient || x.g;
  const m = x.media;
  const isVideo = !!x.seconds || !!(m && m.type === 'video');
  const shot = m && (m.type === 'video' ? (m.poster || m.src) : (m.src || m.poster));
  return (
    '<div class="hero" style="--g1:' + g[0] + ';--g2:' + g[1] + '">' +
      '<div class="hero-grid"></div>' +
      (shot ? (m.type === 'video' && m.src
        ? '<video class="hero-photo" src="' + m.src + '" poster="' + (m.poster || '') + '" muted playsinline loop autoplay></video>'
        : '<img class="hero-photo" src="' + shot + '" alt=""/>') : '<span class="hero-emoji">' + x.emoji + '</span>') +
      '<span class="badge">' + (x.sync === 'pending'
        ? '⏳ SYNCHRO EN COURS'
        : x.sync === 'failed'
          ? '⚠ NON SYNCHRONISÉE'
          : (isVideo
            ? (x.seconds ? (x.price ? '● VIDÉO · ' + x.price.toFixed(2).replace('.', ',') + ' $/s' : '● VIDÉO · GRATUIT') : '● VIDÉO')
            : (x.online ? '● EN DIRECT · ' + x.distance.toFixed(1).replace('.', ',') + ' km' : 'À VENDRE · ' + x.distance.toFixed(1).replace('.', ',') + ' km'))) +
      '</span>' +
      (x.seconds ? '<button class="play-fab" data-watch="' + x.id + '" aria-label="Regarder">' + icon('play') + '</button>' : '') +
    '</div>'
  );
}

function presSlide(shop) {
  const t = SHOP_TYPES.find((x) => x.id === shop.type) || SHOP_TYPES[0];
  const c = shop.cover || {};
  const g = shop.gradient || t.g;
  const shot = c.poster || c.src;
  const live = !!(shop.live && shop.live.on);
  const liked = !!state.likes['shop:' + shop.slug];
  return '<div class="slide">' +
    '<div class="hero" style="--g1:' + g[0] + ';--g2:' + g[1] + '">' +
      '<div class="hero-grid"></div>' +
      (shot
        ? '<img class="hero-photo" src="' + shot + '" alt="Présentation de ' + esc(shop.name) + '"/>'
        : '<div class="presart"><span class="hero-emoji">' + shop.emoji + '</span>' +
          (c.kind === 'video' ? '<span class="sweep"></span>' : '') + '</div>') +
      (live
        ? '<span class="badge live"><i class="dot"></i>EN DIRECT · ' + esc(t.label.toUpperCase()) + (shop.live.viewers ? ' · ' + shop.live.viewers : '') + '</span>'
        : '<span class="badge">● BOUTIQUE · ' + esc(t.label.toUpperCase()) + (c.kind === 'video' ? ' · ' + (c.duration || 30) + ' s' : '') + '</span>') +
      (c.kind === 'video' ? '<button class="play-fab" data-shop-open="' + shop.slug + '" aria-label="Voir la présentation">' + icon('play') + '</button>' : '') +
    '</div>' +
    '<div class="panel prespanel">' +
      '<div class="presid"><span class="presava">' + shop.emoji + '</span>' +
        '<div class="prestxt"><b>' + esc(shop.name) + '<span class="verif">' + filled('check') + '</span></b>' +
          '<span>' + t.emoji + ' ' + esc(t.label) + ' · ' + esc(shop.place || 'Kalemie') + '</span></div>' +
        '<span class="presbadge">MINI-SITE</span></div>' +
      '<p class="prestag">' + esc(shop.tagline || 'Découvre la boutique en vidéo.') + '</p>' +
      '<div class="presaddr">' + icon('pin') + esc(shop.place || 'Kalemie') + '</div>' +
      '<div class="presacts">' +
        '<button class="act ' + (liked ? 'on' : '') + '" data-like="shop:' + shop.slug + '" aria-label="J’aime">' + icon('heart') + '</button>' +
        '<button class="act" data-shop-comments="' + shop.slug + '" aria-label="Commentaires">' + icon('chat') + '</button>' +
        '<button class="act" data-share="' + shop.slug + '" aria-label="Partager">' + icon('share') + '</button>' +
        '<button class="cta presopen" data-shop-open="' + shop.slug + '">' + icon('bag') + ' Ouvrir</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function feedItems(cat) {
  // Items réels UQ en tête, puis les contenus de la démo.
  const remote = remoteListings().filter((p) => !cat || cat === 'all' || p.cat === cat);
  /* Mes annonces : celles qui sont encore dans leur fenêtre de 48 h. Les
   * autres (sorties du flux, en veille) ne reviennent qu'après republication
   * — et une annonce VENDUE n'y revient jamais. */
  const mine = state.listings
    .map((l) => ensureLifecycle(l))
    .filter((l) => isLive(l));
  const products = [...mine, ...remote, ...LISTINGS];
  if (cat && cat !== 'all') {
    return products.filter((p) => p.cat === cat).map((p) => ({ kind: 'product', data: p }));
  }
  const s = (slug) => SHOPS.find((x) => x.slug === slug);
  const v = (id) => VIDEOS.find((x) => x.id === id);
  return [
    // Annonces réelles UQ en premier dans le flux.
    ...remote.map((p) => ({ kind: 'product', data: p })),
    ...(state.myShops || []).map((sh) => ({ kind: 'myshop', data: sh })),
    { kind: 'product', data: products[0] },
    { kind: 'shop', data: s('uqplays') },
    { kind: 'video', data: v('V-1') },
    { kind: 'product', data: products[1] },
    { kind: 'product', data: products[2] },
    { kind: 'shop', data: s('wifi') },
    { kind: 'video', data: v('V-4') },
    { kind: 'product', data: products[3] },
    { kind: 'product', data: products[4] },
    { kind: 'shop', data: s('trading') },
    { kind: 'video', data: v('V-2') },
    { kind: 'product', data: products[5] },
    { kind: 'product', data: products[6] },
    { kind: 'ad', data: ADS[0] },
    { kind: 'product', data: products[7] },
    { kind: 'product', data: products[8] },
    { kind: 'shop', data: s('mobilemoney') },
    { kind: 'video', data: v('V-3') },
    { kind: 'product', data: products[9] },
    { kind: 'shop', data: s('pay') }
  ].filter((x) => x.data);
}

/** Élément du flux par identifiant (cache média 90). */
export function itemFlux(id) {
  const it = feedItems().find((x) => String(x.data && x.data.id) === String(id));
  return it ? it.data : null;
}

function slide(item) {
  if (item.kind === 'myshop') return presSlide(item.data);
  if (item.kind === 'ad') return adSlide(item.data);
  if (item.kind === 'shop') return '<div class="slide">' + shopHero(item.data) + shopPanel(item.data) + '</div>';
  if (item.kind === 'video') return '<div class="slide">' + heroItem(item.data) + videoPanel(item.data, !!item.data.mine) + '</div>';
  if (item.kind === 'product') {
    /* Item ZANDO réel : data-vitem permet à l'IntersectionObserver de
     * compter 1 vue à chaque rencontre dans le flux. */
    const vid = item.data && item.data.remote ? item.data.id : (item.data && item.data.id) || '';
    return '<div class="slide"' + (vid ? ' data-vitem="' + esc(vid) + '"' : '') + '>' + heroItem(item.data) + productPanel(item.data) + '</div>';
  }
}

/* ---------------- bandeau « fin de flux » ---------------- */
/* Une annonce sort du flux au bout de 48 h (lifecycle.js). Elle n'y revient
 * que par une décision du propriétaire : republier, ou laisser en veille. Une
 * annonce vendue ne revient jamais. */
function offlineBar() {
  const dormant = state.listings
    .map((l) => ensureLifecycle(l))
    .filter((l) => !isLive(l) && l.status !== 'sold');
  if (!dormant.length) return '';
  return '<button class="offlinebar" data-offline-open>' +
    '<span class="off-ic">⏳</span>' +
    '<span class="off-txt"><b>' + dormant.length + (dormant.length > 1 ? ' annonces sorties' : ' annonce sortie') + ' du flux</b>' +
    '<span>48 h écoulées · republier ou laisser en veille</span></span>' +
    '<span class="off-go">›</span>' +
    '</button>';
}

/* ---------------- rendu ---------------- */
export function render(ctx) {
  const cat = ctx.params.get('cat') || 'all';
  const items = feedItems(cat);
  const label = cat === 'all' ? '' : (CATEGORIES.find((c) => c.id === cat) || {}).name;
  const body = items.length
    ? '<div class="feed" id="feed">' + items.map(slide).join('') + '</div>'
    : '<div class="screen" style="display:grid;place-items:center;padding:0 24px 120px">' +
        '<div class="empty"><span class="e">🧭</span>Aucune annonce dans « ' + esc(label) + ' ».<br/>' +
        'Le flux revient sur tout, et tu peux publier une demande anonyme.<br/><br/>' +
        '<button class="btn" data-empty-ask>Ce que je cherche</button></div></div>';
  return topbar() + offlineBar() + body;
}

/* ---------------- montage ---------------- */
export function mount(root, ctx) {
  const cat = ctx.params.get('cat') || 'all';

  // Charge les annonces réelles puis repeint le flux.
  import('../core/remote.js').then((m) => m.refresh(true)).then(() => {
    try { window.__uqRender?.(); } catch {}
  });

  qs('[data-act="cats"]', root)?.addEventListener('click', (e) => openCats(e.currentTarget, cat));
  qs('[data-act="bell"]', root)?.addEventListener('click', (e) => openBell(e.currentTarget));
  qs('[data-act="tune"]', root)?.addEventListener('click', (e) => openRecherche(e.currentTarget));
  qs('[data-empty-ask]', root)?.addEventListener('click', (e) => openRecherche(qs('[data-act="tune"]', root), cat));
  const inp = qs('#q', root);
  if (inp) {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go('/explorer?q=' + encodeURIComponent(inp.value.trim()));
    });
  }
  /* Le badge « ✦ IA » de la barre de recherche ouvre le panneau
   * « Ce que je cherche » (catégories + publication de demande). */
  qs('.search .ia', root)?.addEventListener('click', (e) => {
    e.stopPropagation();
    openRecherche(qs('[data-act="tune"]', root), cat);
  });

  on(root, '[data-like]', 'click', (el) => {
    const id = el.dataset.like;
    const active = toggleLike(id);
    el.classList.toggle('on', active);
    /* Like réel : /api/zando/item/{id}/interact — uniquement pour les
     * items distants (le backend notifie le vendeur). */
    if (active && !id.startsWith('shop:')) {
      const l = findListing(id);
      if (l && l.remote) zandoItemInteract(id, { type: 'like' }).catch(() => {});
    }
  });

  on(root, '[data-follow]', 'click', (el) => {
    const who = el.dataset.follow;
    const active = toggleFollow(who);
    el.classList.toggle('on', active);
    el.textContent = active ? '✓ Réseau' : '+ Réseau';
    toast(active ? 'uq@' + who + ' ajouté à ton réseau' : 'Retiré de ton réseau');
  });

  on(root, '[data-follow-shop]', 'click', (el) => {
    const key = 'shop:' + el.dataset.followShop;
    const active = toggleFollow(key);
    el.classList.toggle('on', active);
    el.textContent = active ? '✓ Suivi' : 'Suivre';
  });

  on(root, '[data-profile]', 'click', (el) => go('/u/' + encodeURIComponent(el.dataset.profile)));
  on(root, '[data-shop]', 'click', (el) => go('/b/' + el.dataset.shop));
  on(root, '[data-open]', 'click', (el) => { marquerRecherche(el.dataset.open); go('/listing/' + el.dataset.open); });
  on(root, '[data-owner]', 'click', () => go('/me/uqplays'));
  on(root, '[data-admins]', 'click', (el) => openAdmins(el.dataset.admins));
  on(root, '[data-share]', 'click', (el) => {
    const id = el.dataset.share;
    const l = !id.startsWith('shop:') ? findListing(id) : null;
    if (l && l.remote) {
      /* Partage réel : code court uq@zando.<titre> + interaction 'share'. */
      const code = 'uq@zando.' + slug(l.title || l.id);
      void shareNatif({ titre: l.title || 'UQ', texte: code, url: code }).then(() => {});
      zandoItemInteract(id, { type: 'share' }).catch(() => {});
      return;
    }
    const l2 = LISTINGS.find((x) => x.id === id);
    if (l2) {
      const code = 'uq@zando.' + slug(l2.title || l2.id);
      void shareNatif({ titre: l2.title || 'UQ', texte: code, url: code }).then(() => {});
      return;
    }
    toast('Lien copié · envoie-le à un contact UQ');
  });
  on(root, '[data-comment]', 'click', (el) => openComments(el.dataset.comment));
  on(root, '[data-loc]', 'click', (el) => openPosition(el.dataset.loc));
  on(root, '[data-buy]', 'click', (el) => openBuy(el.dataset.buy));
  on(root, '[data-watch]', 'click', (el) => openVideo(el.dataset.watch));
  on(root, '[data-shop-open]', 'click', (el) => go('/s/' + el.dataset.shopOpen));
  on(root, '[data-shop-comments]', 'click', (el) => openShopComments(el.dataset.shopComments));
  on(root, '[data-watch-ad]', 'click', () => toast('Publicité · Lecteur UQ — ouvre la boutique pour publier'));
  on(root, '[data-offline-open]', 'click', () => openOffline());

  /* restaure la position quand on change de catégorie */
  const feedEl = qs('#feed', root);
  if (feedEl) feedEl.addEventListener('scroll', () => { window.__feedScroll = feedEl.scrollTop; }, { passive: true });

  /* VUES RÉELLES : une vue = l'item visible à ≥50 % pendant 3 SECONDES.
   * Chaque rencontre compte — si l'utilisateur le quitte et le recroise,
   * ça recompte : 3 passages = 3 vues. Un like = 1 like, toujours. */
  if ('IntersectionObserver' in window) {
    const pending = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        const el = en.target;
        const id = el.dataset.vitem;
        if (!id) return;
        if (en.isIntersecting) {
          /* Cache 90 éléments (modèle TikTok) : l'élément devient le plus
           * récent VU ; la purge vise le plus ancien vu. */
          try { vu(id); } catch {}
          if (pending.has(el)) return;
          const t = setTimeout(() => {
            pending.delete(el);
            if (el.isConnected) { zandoItemInteract(id, { type: 'view' }).catch(() => {}); try { rememberView(id, 'listing'); } catch {} }
          }, 3000);
          pending.set(el, t);
        } else {
          const t = pending.get(el);
          if (t !== undefined) { clearTimeout(t); pending.delete(el); }
        }
      });
    }, { threshold: 0.5 });
    root.querySelectorAll('[data-vitem]').forEach((el) => io.observe(el));
  }

  /* CACHE MÉDIA (90 éléments, comme le flux TikTok) : chaque carte visible
   * entre dans le cache avec son ordre de visionnage ; en glissant vers le
   * haut la plus ancienne sort, et un élément RECHERCHÉ y reste. */
  root.querySelectorAll('[data-vitem]').forEach((el) => {
    const id = el.dataset.vitem;
    const item = feedItems().find((x) => String(x.id) === String(id));
    if (item) { try { enregistrer(item, { flux: true }); } catch {} }
  });
}

/* ---------------- popovers ---------------- */
function openShopComments(slug) {
  const shop = (state.myShops || []).find((s) => s.slug === slug);
  if (!shop) return;
  const m = sheet({
    title: 'Commentaires',
    lead: shop.name + ' · ce que dit la communauté',
    body: '<div class="list" style="margin:0 -16px">' +
      '<div class="li"><span class="ico" style="background:rgba(236,72,153,.16)">👩🏽</span><span class="txt"><b>Marie K.</b><span>Magnifique travail, la coupe est nette 👏</span></span></div>' +
      '<div class="li"><span class="ico" style="background:rgba(59,130,246,.16)">🧑🏽</span><span class="txt"><b>Joseph M.</b><span>Tu livres à Katindo cette semaine ?</span></span></div>' +
      '<div class="li"><span class="ico" style="background:rgba(16,185,129,.16)">👩🏾</span><span class="txt"><b>Amina S.</b><span>J’adore la nouvelle collection 😍</span></span></div>' +
    '</div>' +
    '<p class="tiny" style="margin:10px 0 0">Les échanges restent dans la boutique · paiement protégé par UQ.</p>',
    actions: '<button class="btn" style="width:100%" data-go-shop>Ouvrir la boutique pour répondre</button>'
  });
  m.card.querySelector('[data-go-shop]').addEventListener('click', () => { m.close(); go('/s/' + shop.slug + '?tab=contact'); });
}

/* Commentaires RÉELS d'un item ZANDO : GET …/interactions (public) +
 * POST …/interact {type:'comment', content} — le backend notifie le
 * vendeur et alimente le fil Tendances. */
function openComments(id) {
  const item = findListing(id);
  const titre = item ? item.title : 'Article';
  const m = sheet({
    title: 'Commentaires',
    lead: titre,
    body:
      '<div id="clist" style="max-height:32vh;overflow:auto"><div class="empty" style="padding:14px">Chargement…</div></div>' +
      '<div class="row2" style="margin-top:10px;gap:8px">' +
        '<input class="inp" id="ctext" placeholder="Ton commentaire…" maxlength="500"/>' +
        '<button class="btn sm" id="csend" style="flex:0 0 auto">Envoyer</button>' +
      '</div>',
    actions: ''
  });

  const paint = (list) => {
    const box = m.card.querySelector('#clist');
    if (!box) return;
    const comments = list.filter((x) => x && (x.type === 'comment' || x.kind === 'comment'));
    if (!comments.length) {
      box.innerHTML = '<div class="empty" style="padding:14px">Aucun commentaire — sois le premier.</div>';
      return;
    }
    box.innerHTML = comments.slice(-30).reverse().map((c) => {
      const data = typeof c.data === 'string' ? safeJson(c.data) : (c.data || {});
      const txt = c.content || c.text || data.content || data.text || '';
      const who = c.uq || c.user || c.author || c.uq_number || '';
      const when = c.created_at || c.timestamp || c.date || '';
      return '<div class="li" style="cursor:default"><span class="txt"><b>' +
        esc(who ? 'uq@' + String(who).replace(/^uq@/i, '') : 'Membre') + '</b>' +
        (when ? '<span class="tiny"> · ' + esc(fmtAgo(when)) + '</span>' : '') +
        '<span>' + esc(txt) + '</span></span></div>';
    }).join('');
  };

  zandoItemInteractions(id).then((d) => {
    const arr = d && d.data && d.data.interactions ? d.data.interactions : (d && d.interactions) || [];
    paint(arr);
  }).catch(() => {
    const box = m.card.querySelector('#clist');
    if (box) box.innerHTML = '<div class="empty" style="padding:14px">Commentaires indisponibles.</div>';
  });

  m.card.querySelector('#csend').addEventListener('click', async () => {
    const txt = m.card.querySelector('#ctext').value.trim();
    if (!txt) { toast('Écris un commentaire'); return; }
    const btn = m.card.querySelector('#csend');
    btn.disabled = true;
    try {
      await zandoItemInteract(id, { type: 'comment', content: txt });
      toast('Commentaire publié');
      m.card.querySelector('#ctext').value = '';
      zandoItemInteractions(id).then((d) => {
        const arr = d && d.data && d.data.interactions ? d.data.interactions : (d && d.interactions) || [];
        paint(arr);
      }).catch(() => {});
    } catch (e) {
      toast(e && e.message ? e.message : 'Publication impossible');
    } finally { btn.disabled = false; }
  });
}

function safeJson(s) { try { return JSON.parse(s); } catch { return {}; } }
function fmtAgo(v) {
  const n = Number(v);
  const d = n ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 3600e3) return 'il y a ' + Math.max(1, Math.round(diff / 60e3)) + ' min';
  if (diff < 86400e3) return 'il y a ' + Math.round(diff / 3600e3) + ' h';
  return d.toLocaleDateString('fr-FR');
}

function openCats(anchor, currentCat) {
  const counts = {};
  [...state.listings, ...LISTINGS].forEach((l) => { counts[l.cat] = (counts[l.cat] || 0) + 1; });
  const html =
    '<div class="ph"><b>Catégories</b><button class="x" data-close aria-label="Fermer">' + icon('close') + '</button></div>' +
    '<button class="cat ' + (currentCat === 'all' ? 'on' : '') + '" data-cat="all"><span class="e">✨</span><span class="t">Tout le flux</span></button>' +
    CATEGORIES.map((c) =>
      '<button class="cat ' + (currentCat === c.id ? 'on' : '') + '" data-cat="' + c.id + '">' +
        '<span class="e">' + c.emoji + '</span><span class="t">' + c.name + '</span>' +
        '<span class="c">' + (counts[c.id] || 0) + '</span></button>'
    ).join('');
  const el = popover(anchor, html);
  if (!el) return;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    closePop();
    go(b.dataset.cat === 'all' ? '/feed' : '/feed?cat=' + b.dataset.cat);
  });
}

function openBell(anchor) {
  const list = state.notifs.slice(0, 5);
  const html =
    '<div class="ph"><b>Activité</b><button class="x" data-close aria-label="Fermer">' + icon('close') + '</button></div>' +
    (list.length ? list.map((n) =>
      '<button class="pl" data-n="' + n.id + '">' +
        '<span class="e">' + (n.kind === 'match' ? '🎯' : n.kind === 'seller' ? '🛎' : '⚡') + '</span>' +
        '<span class="t">' + esc(n.title) + '</span>' +
        (n.unread ? '<span class="c">•</span>' : '') +
      '</button>').join('') : '<div class="empty">Rien pour le moment.</div>') +
    '<button class="btn ghost sm" style="width:100%;margin-top:8px" data-all>Tout voir dans l’activité</button>';
  const el = popover(anchor, html);
  if (!el) return;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-all]')) { closePop(); go('/notifications'); return; }
    const row = e.target.closest('[data-n]');
    if (!row) return;
    const n = state.notifs.find((x) => x.id === row.dataset.n);
    if (n) { n.unread = false; save(); closePop(); go(n.route || '/notifications'); }
  });
}

function openRecherche(anchor, preset) {
  const rows = CATEGORIES.map((c) =>
    '<div class="rrow" data-row="' + c.id + '">' +
      '<label class="pl" style="padding:6px 4px">' +
        '<input type="checkbox" data-check="' + c.id + '" ' + (preset === c.id ? 'checked' : '') + '/>' +
        '<span class="e">' + c.emoji + '</span><span class="t">' + c.name + '</span>' +
      '</label>' +
      '<div class="rsub" style="display:' + (preset === c.id ? 'block' : 'none') + ';padding:0 4px 8px">' +
        '<select class="inp" data-sub="' + c.id + '" style="margin-bottom:6px">' +
          subsOf(c.id).map((s) => '<option>' + s + '</option>').join('') +
        '</select>' +
        '<div class="row2">' +
          '<input class="inp" data-budget="' + c.id + '" placeholder="Budget max $" inputmode="decimal"/>' +
          '<input class="inp" data-note="' + c.id + '" placeholder="Précisez…"/>' +
        '</div>' +
      '</div>' +
    '</div>'
  ).join('');

  const html =
    '<div class="ph"><b>Ce que je cherche</b><button class="x" data-close aria-label="Fermer">' + icon('close') + '</button></div>' +
    '<p class="tiny" style="margin:0 0 8px;line-height:1.5">✦ L’IA coche la catégorie pour toi. Ta demande part anonymement chez les vendeurs concernés.</p>' +
    '<div style="display:flex;gap:6px;margin-bottom:8px">' +
      '<input class="inp" id="iaq" placeholder="poisson frais frit, iPhone…" style="flex:1"/>' +
      '<button class="btn sm" id="iai" aria-label="Analyser">' + icon('sparkle') + '</button>' +
    '</div>' +
    '<div class="rlist" style="max-height:36vh;overflow:auto">' + rows + '</div>' +
    '<button class="btn" style="width:100%;margin-top:10px" id="pubask">Publier ma recherche</button>';

  const el = popover(anchor, html, {
    mount(box) {
      box.addEventListener('change', (e) => {
        const cb = e.target.closest('[data-check]');
        if (!cb) return;
        const sub = box.querySelector('[data-row="' + cb.dataset.check + '"] .rsub');
        if (sub) sub.style.display = cb.checked ? 'block' : 'none';
      });
      box.querySelector('#iai')?.addEventListener('click', () => {
        const q = (box.querySelector('#iaq').value || '').toLowerCase();
        const guesses = [
          ['food', ['poisson', 'plat', 'repas', 'manger', 'frit', 'riz', 'boisson']],
          ['tech', ['iphone', 'téléphone', 'pc', 'ordinateur', 'écran', 'carte']],
          ['mode', ['pagne', 'wax', 'robe', 'couture', 'chaussure']],
          ['transport', ['moto', 'vélo', 'voiture', 'tesla', 'livraison']],
          ['sante', ['soin', 'massage', 'beauté', 'pharmacie']],
          ['sport', ['ballon', 'foot', 'maillot', 'salle']],
          ['services', ['cours', 'guitare', 'anglais', 'photo']],
          ['maison', ['meuble', 'tv', 'frigo', 'bricolage']]
        ];
        const hit = guesses.find(([, words]) => words.some((w) => q.includes(w)));
        if (!hit) { toast('Précise un mot-clé (poisson, iPhone…)'); return; }
        const cb = box.querySelector('[data-check="' + hit[0] + '"]');
        if (cb) {
          cb.checked = true;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
          toast('IA : ' + (CATEGORIES.find((c) => c.id === hit[0]) || {}).name + ' coché');
        }
      });
      box.querySelector('#pubask')?.addEventListener('click', async () => {
        const checked = Array.from(box.querySelectorAll('[data-check]:checked')).map((c) => c.dataset.check);
        if (!checked.length) { toast('Coche au moins une catégorie'); return };
        const first = checked[0];
        const note = (box.querySelector('[data-note="' + first + '"]')?.value || '').trim();
        const query = (box.querySelector('#iaq')?.value || '').trim();
        /* Compose la recherche envoyée à /api/demandes : mots-clés +
         * sous-catégories + budgets + notes. Le backend matche avec
         * l'emploi des vendeurs et les notifie anonymement. */
        const parts = [];
        if (query) parts.push(query);
        for (const cid of checked) {
          const c = CATEGORIES.find((x) => x.id === cid) || {};
          const sub = box.querySelector('[data-sub="' + cid + '"]')?.value || '';
          const budget = (box.querySelector('[data-budget="' + cid + '"]')?.value || '').trim();
          const n = (box.querySelector('[data-note="' + cid + '"]')?.value || '').trim();
          let seg = [c.name, sub].filter(Boolean).join(' / ');
          if (budget) seg += ' (max ' + budget + '$)';
          if (n) seg += ' — ' + n;
          if (seg) parts.push(seg);
        }
        const recherche = parts.join(' · ').slice(0, 200);
        const btn = box.querySelector('#pubask');
        if (btn) { btn.disabled = true; btn.textContent = 'Publication…'; }
        try {
          await demandeCreate(recherche);
          state.notifs.unshift({
            id: 'n' + Date.now(), kind: 'seller',
            title: 'Recherche publiée : ' + (note || recherche.slice(0, 40)),
            meta: 'Demande anonyme · vendeurs correspondants notifiés',
            when: 'à l’instant', unread: true, route: '/notifications'
          });
          save();
          toast('Recherche publiée · vendeurs notifiés anonymement');
          closePop();
        } catch (e) {
          toast(e && e.message ? e.message : 'Publication impossible');
          if (btn) { btn.disabled = false; btn.textContent = 'Publier ma recherche'; }
        }
      });
    }
  });
}

/* ---------------- feuilles ---------------- */
function openPosition(id) {
  const item = [...state.listings, ...LISTINGS].find((l) => l.id === id);
  if (!item) return;
  const m = modal(
    '<div class="shead2"><h2>Position du vendeur</h2><button class="x">' + icon('close') + '</button></div>' +
    '<div class="stage" style="height:190px;margin-bottom:12px">' +
      '<span class="big">📍</span><span class="hud">● LOCALISATION VERROUILLÉE</span>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">' +
      '<b style="font-size:14px">' + esc(item.place) + '</b>' +
      '<span class="small" style="margin-left:auto">' + item.distance.toFixed(1).replace('.', ',') + ' km</span>' +
    '</div>' +
    '<p class="lead" style="margin:0 0 14px">Les coordonnées précises s’ouvrent quand vous cliquez sur Acheter et que le vendeur accepte de lancer la discussion.</p>' +
    '<div class="list" style="margin:0 -16px 14px">' +
      '<div class="li"><span class="ico">' + icon('pin') + '</span><span class="txt"><b>Quartier</b><span>' + esc(item.place.split(' / ')[1] || 'Kalemie') + '</span></span></div>' +
      '<div class="li"><span class="ico">' + icon('lock') + '</span><span class="txt"><b>Localisation</b><span>verrouillée jusqu’à l’achat</span></span></div>' +
      '<div class="li"><span class="ico">' + icon('p2p') + '</span><span class="txt"><b>Itinéraire</b><span>2 étapes · séquestre UQ</span></span></div>' +
    '</div>' +
    '<button class="btn ghost" style="width:100%;margin-bottom:8px" data-itin>' + icon('pin') + 'Itinéraire</button>' +
    '<button class="btn" style="width:100%" data-buy2>Acheter avec séquestre</button>'
  );
  m.card.style.maxHeight = '100%';
  m.card.style.height = '100%';
  m.card.style.maxWidth = '100%';
  m.card.querySelector('[data-itin]').addEventListener('click', () => toast('Itinéraire ouvert · 12 min à pied'));
  m.card.querySelector('[data-buy2]').addEventListener('click', () => { m.close(); openBuy(id); });
}

function openBuy(id) {
  const item = [...state.listings, ...LISTINGS].find((l) => l.id === id);
  if (!item) return;
  const m = sheet({
    title: 'Acheter avec séquestre',
    lead: esc(item.title) + ' · ' + usd(item.price) + ' — les fonds ne partent au vendeur qu’à la remise.',
    body:
      '<div class="list" style="margin:0 -16px">' +
        '<div class="li"><span class="ico">1</span><span class="txt"><b>Vous : Acheter</b><span>le montant est séquestré</span></span></div>' +
        '<div class="li"><span class="ico">2</span><span class="txt"><b>Vendeur : accepte</b><span>la discussion s’ouvre</span></span></div>' +
        '<div class="li"><span class="ico">3</span><span class="txt"><b>Remise</b><span>le code libère les fonds</span></span></div>' +
      '</div>' +
      '<div class="tot"><span>À séquestrer</span><b>' + usd(item.price) + '</b></div>' +
      '<p class="tiny" style="margin-top:0">Frais UQ 0,60 % · protection litige 24 h</p>',
    actions: '<button class="btn" style="width:100%" data-ok>Confirmer l’achat</button>'
  });
  m.card.querySelector('[data-ok]').addEventListener('click', () => {
    if (state.wallet.usd < item.price) { toast('Solde USD insuffisant'); return; }
    state.wallet.usd -= item.price;
    state.wallet.history.unshift({ t: 'Séquestre · ' + item.title, a: '−' + usd(item.price), w: 'à l’instant' });
    state.notifs.unshift({
      id: 'n' + Date.now(), kind: 'sys',
      title: 'Séquestre ouvert : ' + usd(item.price) + ' sur ' + item.title,
      meta: 'En attente de l’acceptation du vendeur', when: 'à l’instant', unread: true, route: '/wallet'
    });
    save();
    m.close();
    toast(usd(item.price) + ' séquestrés · vendeur notifié');
  });
}

function openAdmins(slug) {
  const shop = SHOPS.find((s) => s.slug === slug);
  if (!shop) return;
  const list = ADMINS.slice(0, shop.admins);
  sheet({
    title: 'Vérifié par UQ',
    lead: 'Média mis à jour ' + shop.updated + ' · ' + shop.admins + ' administrateurs suivent cette boutique.',
    body: '<div class="list" style="margin:0 -16px">' + list.map((a) =>
      '<div class="li"><span class="ico" style="background:rgba(168,85,247,.16)">' + a.e + '</span>' +
      '<span class="txt"><b>' + a.n + ' · N' + a.lvl + '</b><span>' + a.role + '</span></span></div>'
    ).join('') + '</div>'
  });
}

/* ---------------- annonces sorties du flux ---------------- */
function openOffline() {
  const dormant = state.listings
    .map((l) => ensureLifecycle(l))
    .filter((l) => !isLive(l) && l.status !== 'sold');
  if (!dormant.length) { toast('Aucune annonce sortie du flux'); return; }
  const m = modal(
    '<div class="shead2"><h2>Sorties du flux</h2><button class="x">' + icon('close') + '</button></div>' +
    '<p class="tiny" style="margin:0 0 10px">Une annonce reste 48 h dans le flux. Après, elle attend ta décision : ' +
    'republier (nouveau cycle de 48 h) ou laisser en veille. Une annonce vendue sort définitivement.</p>' +
    '<div class="list" style="margin:0 -16px">' + dormant.map((l) =>
      '<div class="li" style="cursor:default"><span class="ico">' + (l.emoji || '📦') + '</span>' +
      '<span class="txt"><b>' + esc(l.title || 'Annonce') + '</b>' +
      '<span>' + (l.status === 'offline' ? 'en veille' : 'fin des 48 h') + ' · ' + (l.place ? esc(l.place) : 'UQ') + '</span></span>' +
      '<button class="btn sm" data-repub="' + esc(l.id) + '">Republier</button></div>'
    ).join('') + '</div>',
    { actions: '' }
  );
  m.card.querySelectorAll('[data-repub]').forEach((b) => {
    b.addEventListener('click', () => {
      const l = state.listings.find((x) => x.id === b.dataset.repub);
      const r = republish(l);
      if (!r.ok) { toast(r.error); return; }
      save();
      toast('Republiée · nouveau cycle de ' + labelLeft(l));
      closePop();
      try { window.__uqRender?.(); } catch {}
    });
  });
}

/* Marque un élément comme RECHERCHÉ : il reste dans le cache des 90 et c'est
 * le suivant (le plus ancien vu) qui est purgé — règle TikTok. */
function marquerRecherche(id) {
  if (!id) return;
  try {
    const el = itemFlux(id);
    if (el) enregistrer(el, { flux: false });
    recherche(id);
  } catch {}
}

/* lecteur à la seconde */
function openVideo(id) {
  const v = VIDEOS.find((x) => x.id === id);
  if (!v) return;
  let secs = 0, charged = 0, playing = true;
  const total = v.seconds;
  /* Reversement créateur en FC : taux USD→CDF LIVE (fallback RATE si
   * le moteur est injoignable — jamais de taux en dur). */
  let cdfRate = RATE;
  liveRate('CDF').then((r) => { if (r > 0) { cdfRate = r; setRate(r); } });
  const m = modal(
    '<div class="shead2"><h2>' + esc(v.title) + '</h2><button class="x">' + icon('close') + '</button></div>' +
    '<div class="stage" style="height:170px;margin-bottom:10px">' +
      '<span class="big">' + v.emoji + '</span><span class="hud">● LECTEUR UQ</span>' +
    '</div>' +
    '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:8px">' +
      '<span class="small">' + (v.price ? v.price.toFixed(2).replace('.', ',') + ' $/s · payé à la seconde' : 'Gratuit') + '</span>' +
      '<span id="pv" style="font-weight:800">' + (v.price ? '0,00 $' : '0,00 $') + '</span>' +
    '</div>' +
    '<div class="tbar" style="margin:0 0 12px"><i id="pbar" style="width:0%"></i></div>' +
    '<div style="display:flex;gap:8px">' +
      '<button class="btn" id="pp" style="flex:1">Pause</button>' +
      '<button class="btn ghost" id="stop" style="flex:1">Arrêter</button>' +
    '</div>' +
    '<p class="tiny" style="margin:10px 0 0" id="pinfo">0 s vues · 70 % reversés au créateur</p>',
    { onClose: () => { playing = false; if (timer) clearInterval(timer); } }
  );
  const pv = m.card.querySelector('#pv');
  const bar = m.card.querySelector('#pbar');
  const info = m.card.querySelector('#pinfo');
  let timer = null;

  const tick = () => {
    if (!playing) return;
    if (secs >= total) { finish(); return; }
    secs += 1;
    /* Monétisation suspendue si le taux CDF live est inconnu — jamais
     * de crédit à un taux inventé (le débiteur paierait pour rien). */
    const moneta = v.price > 0 && cdfRate > 0;
    if (v.price > 0 && cdfRate <= 0 && secs === 1) {
      toast('Taux CDF indisponible — lecture sans monétisation');
    }
    if (moneta) {
      if (state.wallet.usd < v.price) { playing = false; toast('Solde épuisé · lecture arrêtée'); return; }
      state.wallet.usd -= v.price;
      state.wallet.cdf += Math.round(v.price * 0.7 * cdfRate);
      charged += v.price;
    }
    pv.textContent = charged ? charged.toFixed(2).replace('.', ',') + ' $' : '0,00 $';
    bar.style.width = Math.min(100, (secs / total) * 100) + '%';
    info.textContent = secs + ' s vues · ' + (moneta ? (v.price * 0.7 * cdfRate).toFixed(0) + ' FC/s au créateur' : (v.price ? 'monétisation indisponible' : 'gratuit'));
  };
  timer = setInterval(tick, 1000);

  m.card.querySelector('#pp').addEventListener('click', (e) => {
    playing = !playing;
    e.currentTarget.textContent = playing ? 'Pause' : 'Reprendre';
  });
  const finish = () => {
    playing = false;
    clearInterval(timer);
    save();
    info.textContent = 'Fin · ' + secs + ' s vues';
    if (charged) toast(charged.toFixed(2).replace('.', ',') + ' $ débités · ' + Math.round(charged * 0.7 * cdfRate) + ' FC au créateur');
    else if (v.price > 0) toast('Vidéo terminée · monétisation indisponible (taux)');
    else toast('Vidéo gratuite terminée');
  };
  m.card.querySelector('#stop').addEventListener('click', () => { m.close(); });
}