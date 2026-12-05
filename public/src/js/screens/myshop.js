import { state, findMyShop, SHOP_TYPES } from '../core/store.js?v=2';
import { icon, filled, esc, usd, on, qs } from '../core/dom.js?v=3';
import { go } from '../core/router.js';
import { toast } from '../ui/kit.js';

const typeOf = (id) => SHOP_TYPES.find((t) => t.id === id) || SHOP_TYPES[0];

export function coverHtml(shop, big = false) {
  const c = shop.cover || {};
  const g = shop.gradient || typeOf(shop.type).g;
  const img = c.poster || c.src;
  return '<div class="mscover' + (big ? ' big' : '') + '" style="--g1:' + g[0] + ';--g2:' + g[1] + '">' +
    (img ? '<img class="mscover-img" src="' + img + '" alt="Présentation de ' + esc(shop.name) + '"/>' :
      '<div class="mscover-art"><span class="mscover-emoji">' + shop.emoji + '</span></div>') +
    '<div class="mscover-shade"></div>' +
    (c.kind === 'video'
      ? '<button class="msplay" data-play aria-label="Lire la présentation">' + icon('play') + '</button>' +
        '<span class="msdur">● VIDÉO · ' + (c.duration || 30) + ' s</span>'
      : (c.kind === 'image' ? '<span class="msdur">● PHOTO</span>' : '')) +
    '<button class="mallback" data-back aria-label="Retour">' + icon('back') + '</button>' +
    '<button class="mallshare" data-share aria-label="Partager">' + icon('share') + '</button>' +
  '</div>';
}

function liveBar(shop) {
  const l = shop.live || {};
  if (!l.on) return '';
  return '<div class="mslivebar"><span class="livedot"></span>' +
    '<div class="mslivetxt"><b>EN DIRECT</b><span>' + esc(l.title || 'La boutique est en live') + ' · ' + (l.viewers || 0) + ' spectateurs</span></div>' +
    '<button data-watchlive>Regarder</button></div>';
}

function rest(shop) {
  const t = typeOf(shop.type);
  const p = shop.place || 'Kalemie';
  return '<div class="mshead">' +
      '<span class="msava" style="background:linear-gradient(150deg,' + (shop.gradient ? shop.gradient[0] : t.g[0]) + ',#12101f)">' + shop.emoji + '</span>' +
      '<div class="msid"><div class="msname">' + esc(shop.name) + '<span class="verif">' + filled('check') + '</span></div>' +
        '<div class="mstype">' + t.emoji + ' ' + esc(t.label) + ' · ' + esc(p) + '</div></div>' +
      '<button class="msfollow" data-follow>' + icon('plus') + ' Suivre</button>' +
    '</div>' +
    '<p class="mstag">' + esc(shop.tagline || 'Bienvenue dans ma boutique.') + '</p>' +
    ((shop.menu || []).length ? '<div class="msmenu">' + shop.menu.filter((m) => !m.off).map((m) =>
      '<button class="msmtab ' + (m.id === (shop._tab || 'home') ? 'on' : '') + '" data-mtab="' + m.id + '">' + esc(m.label) + '</button>').join('') + '</div>' : '');
}

function itemsFor(shop) {
  const ids = shop.items || [];
  const fromState = ids.map((id) => state.listings.find((l) => l.id === id)).filter(Boolean);
  const seed = [];
  return fromState.length ? fromState : seed;
}

function homeBody(shop) {
  const cards = shop.cards || [];
  const own = itemsFor(shop);
  const pages = shop.pages || [];
  return '<div class="msabout"><p>' + esc(shop.about || '') + '</p></div>' +
    (cards.length ? '<div class="eyebrow">À la une</div><div class="msgrid">' + cards.map((c) =>
      '<div class="mcard"><span class="me">' + c.e + '</span><b>' + esc(c.t) + '</b><span>' + esc(c.p) + '</span></div>').join('') + '</div>' : '') +
    (own.length ? '<div class="eyebrow">Boutique</div>' + own.map((l) =>
      '<button class="li" data-open="' + l.id + '"><span class="ico" style="font-size:17px">' + l.emoji + '</span>' +
      '<span class="txt"><b>' + esc(l.title) + '</b><span>' + esc(l.sub || '') + '</span></span>' +
      '<span class="val">' + usd(l.price) + '</span></button>').join('') : '') +
    (pages.length ? '<div class="eyebrow">Pages du mini-site</div>' + pages.map((pg) =>
      '<button class="li" data-page="' + pg.id + '"><span class="ico">' + icon('copy') + '</span>' +
      '<span class="txt"><b>' + esc(pg.title) + '</b><span>' + esc((pg.body || '').slice(0, 60)) + '…</span></span>' +
      icon('chev', 'chev') + '</button>').join('') : '') +
    '<div class="msinfo"><span>' + icon('pin') + ' ' + esc(shop.place || 'Kalemie') + '</span>' +
      '<span>' + icon('clock') + ' ' + esc(shop.hours || 'Sur rendez-vous') + '</span></div>' +
    '<button class="btn mscta" data-edit>' + icon('pen') + ' Gérer ma boutique</button>';
}

function contentFor(shop, tab, pageId) {
  const items = itemsFor(shop);
  const cards = shop.cards || [];
  const pages = shop.pages || [];
  if (pageId) {
    const pg = pages.find((p) => p.id === pageId);
    if (!pg) return '<div class="empty">Page introuvable.</div>';
    return '<div class="msarticle"><button class="mbacklink" data-pages>' + icon('back') + ' Toutes les pages</button>' +
      '<h2>' + esc(pg.title) + '</h2><p>' + esc(pg.body || '') + '</p>' +
      '<button class="btn ghost" data-chat>Écrire à la boutique</button></div>';
  }
  if (tab === 'boutique' || tab === 'items') {
    return (items.length || cards.length)
      ? '<div class="card tight">' + items.map((l) =>
          '<button class="li" data-open="' + l.id + '"><span class="ico" style="font-size:17px">' + l.emoji + '</span>' +
          '<span class="txt"><b>' + esc(l.title) + '</b><span>' + esc(l.sub || '') + '</span></span>' +
          '<span class="val">' + usd(l.price) + '</span></button>').join('') +
        cards.map((c) => '<div class="li"><span class="ico" style="font-size:17px">' + c.e + '</span>' +
          '<span class="txt"><b>' + esc(c.t) + '</b><span>Service de la maison</span></span>' +
          '<span class="val">' + esc(c.p) + '</span></div>').join('') + '</div>' +
        '<p class="tiny" style="padding:0 16px">Paiement protégé par UQ · séquestre et remise en main propre.</p>'
      : '<div class="empty"><span class="e">🛍️</span>Aucune marchandise alignée.<br/>Ajoute-les depuis le studio.</div>';
  }
  if (tab === 'pages') {
    return pages.length ? '<div class="card tight">' + pages.map((pg) =>
      '<button class="li" data-page="' + pg.id + '"><span class="ico">' + icon('copy') + '</span>' +
      '<span class="txt"><b>' + esc(pg.title) + '</b><span>' + esc((pg.body || '').slice(0, 52)) + '…</span></span>' +
      icon('chev', 'chev') + '</button>').join('') + '</div>'
      : '<div class="empty">Aucune page. Ajoutes-en depuis le studio.</div>';
  }
  if (tab === 'contact') {
    return '<div class="card tight">' +
      '<div class="li"><span class="ico">' + icon('pin') + '</span><span class="txt"><b>Adresse</b><span>' + esc(shop.place || 'Kalemie') + '</span></span></div>' +
      '<div class="li"><span class="ico">' + icon('clock') + '</span><span class="txt"><b>Horaires</b><span>' + esc(shop.hours || 'Sur rendez-vous') + '</span></span></div>' +
      '<div class="li"><span class="ico">' + icon('chat') + '</span><span class="txt"><b>Téléphone</b><span>' + esc(shop.phone || '+243 97 000 0000') + '</span></span></div>' +
    '</div><div style="padding:12px 16px"><button class="btn" style="width:100%" data-chat>Ouvrir le chat</button></div>' +
    '<div class="shieldrow"><span>' + icon('shield') + '</span><span><span class="b">Paiement protégé UQ</span><br/>' +
    '<span class="s">Séquestre · remise confirmée par code</span></span></div>';
  }
  return homeBody(shop);
}

const LIVE_COMMENTS = [
  { e: '👩🏽', n: 'Marie K.', t: 'Cette coupe est incroyable 👏' },
  { e: '🧑🏽', n: 'Joseph M.', t: 'Tu livres à Katindo cette semaine ?' },
  { e: '👩🏾', n: 'Amina S.', t: 'J’adore la nouvelle collection 😍' },
  { e: '🧔🏽', n: 'David T.', t: 'Le live est clair, merci !' }
];

function openLive(shop) {
  const l = shop.live || {};
  const phone = qs('#phone');
  if (!phone) return;
  phone.querySelector('.mslivef')?.remove();
  const allow = l.allowComments !== false;
  const t = typeOf(shop.type);
  const g = shop.gradient || t.g;
  const commentRow = (c) => '<div class="lvc"><span>' + c.e + '</span><p><b>' + esc(c.n) + '</b> ' + esc(c.t) + '</p></div>';
  const ov = document.createElement('div');
  ov.className = 'mslivef';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'Live de ' + shop.name);
  ov.innerHTML =
    '<div class="lvstage" style="--g1:' + g[0] + ';--g2:' + g[1] + '">' +
      '<div class="lvart"><span class="lvring"></span><span class="hero-emoji">' + shop.emoji + '</span></div>' +
      '<div class="lvtop"><span class="lvlive"><i></i>EN DIRECT</span>' +
        '<span class="lvview">' + icon('eye') + (l.viewers || 0) + '</span>' +
        '<button class="lvclose" data-lvclose aria-label="Fermer le live">' + icon('close') + '</button></div>' +
      '<div class="lvhost"><span class="lvava">' + shop.emoji + '</span>' +
        '<div class="lvwho"><b>' + esc(shop.name) + '</b><span>' + esc(l.title || 'Live de la boutique') + '</span></div>' +
        (allow ? '<button class="lvjoin" data-lvjoin>Rejoindre</button>' : '') + '</div>' +
    '</div>' +
    '<div class="lvcomments">' +
      '<div class="lvchead"><b>Commentaires</b><span>' + (l.viewers || 0) + ' spectateurs</span></div>' +
      '<div class="lvcbody">' + LIVE_COMMENTS.map(commentRow).join('') + '</div>' +
      (allow
        ? '<div class="lvcompose"><input id="lvin" maxlength="120" placeholder="Ajouter un commentaire…" autocomplete="off"/>' +
          '<button data-lvsend aria-label="Envoyer">' + icon('send') + '</button></div>'
        : '<div class="lvlocked">L’hôte a limité les interactions sur ce live.</div>') +
    '</div>';
  phone.appendChild(ov);

  const kill = () => { ov.remove(); window.removeEventListener('hashchange', kill); };
  window.addEventListener('hashchange', kill);
  ov.querySelector('[data-lvclose]').addEventListener('click', kill);

  const send = () => {
    const inp = ov.querySelector('#lvin');
    const v = (inp && inp.value || '').trim();
    if (!v) return;
    const body = ov.querySelector('.lvcbody');
    body.insertAdjacentHTML('beforeend', commentRow({ e: '🧑🏽', n: 'Toi', t: v }));
    inp.value = '';
    body.scrollTop = body.scrollHeight;
  };
  ov.querySelector('[data-lvsend]')?.addEventListener('click', send);
  ov.querySelector('#lvin')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); send(); }
  });
  ov.querySelector('[data-lvjoin]')?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    b.classList.add('on');
    b.textContent = '✓ Rejoint';
    toast('Tu as rejoint le live de ' + shop.name);
    ov.querySelector('#lvin')?.focus();
  });
  const body = ov.querySelector('.lvcbody');
  if (body) body.scrollTop = body.scrollHeight;
}

export function render(ctx) {
  const shop = findMyShop(ctx.params.get('slug'));
  if (!shop) return '<div class="screen"><div class="empty"><span class="e">🏪</span>Boutique introuvable.<br/><br/><button class="btn" data-back>Retour</button></div></div>';
  shop._tab = ctx.params.get('tab') || 'home';
  const pageId = ctx.params.get('page') || '';
  return '<div class="msscreen">' + coverHtml(shop) +
    '<div class="msbody">' + liveBar(shop) + rest(shop) +
      '<div id="mscontent">' + contentFor(shop, shop._tab, pageId) + '</div>' +
    '</div>' +
  '</div>';
}

export function mount(root, ctx) {
  const shop = findMyShop(ctx.params.get('slug'));
  if (!shop) { qs('[data-back]', root)?.addEventListener('click', () => go('/feed')); return; }
  qs('[data-back]', root)?.addEventListener('click', () => go('/feed'));
  qs('[data-share]', root)?.addEventListener('click', () => {
    try { navigator.clipboard?.writeText(location.origin + location.pathname + '#/s/' + shop.slug); } catch (e) {}
    toast('Lien de la boutique copié');
  });
  qs('[data-play]', root)?.addEventListener('click', (e) => {
    const cov = e.currentTarget.closest('.mscover');
    const ov = document.createElement('div');
    ov.className = 'msplayer';
    ov.innerHTML = '<div class="msplayer-in"><span class="mscover-emoji">' + shop.emoji + '</span>' +
      '<b>' + esc(shop.name) + '</b><span>Vidéo de présentation · ' + ((shop.cover || {}).duration || 30) + ' s</span>' +
      '<i class="msbar"></i></div><button class="tbtn msclose" data-stop aria-label="Fermer">' + icon('close') + '</button>';
    cov.appendChild(ov);
    ov.querySelector('[data-stop]').addEventListener('click', () => ov.remove());
    setTimeout(() => ov.remove(), 5200);
  });
  const rerender = () => window.__uqRender?.();
  on(root, '[data-mtab]', 'click', (el) => {
    shop._tab = el.dataset.mtab;
    location.hash = '/s/' + shop.slug + (shop._tab === 'home' ? '' : '?tab=' + shop._tab);
    rerender();
  });
  on(root, '[data-page]', 'click', (el) => { location.hash = '/s/' + shop.slug + '/p/' + el.dataset.page; });
  on(root, '[data-pages]', 'click', () => { location.hash = '/s/' + shop.slug + '?tab=pages'; });
  on(root, '[data-open]', 'click', (el) => go('/listing/' + el.dataset.open));
  on(root, '[data-edit]', 'click', () => go('/create-shop/' + shop.id));
  on(root, '[data-watchlive]', 'click', () => openLive(shop));
  on(root, '[data-chat]', 'click', () => go('/chat/t1'));
  on(root, '[data-follow]', 'click', (el) => { el.classList.toggle('on'); toast(el.classList.contains('on') ? 'Boutique suivie' : 'Boutique retirée'); });
}