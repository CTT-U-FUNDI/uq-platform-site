import { state, save, findMyShop, myShops, upsertMyShop, removeMyShop, shopSlug, SHOP_TYPES, DEFAULT_MENU } from '../core/store.js?v=2';
import { icon, esc, on, qs, qsa, usd } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast, confirmDialog } from '../ui/kit.js';

const EMOJIS = ['🧵', '🏢', '⛪', '✈️', '⚓', '🅿️', '🏥', '💊', '🎓', '🍲', '🛍️', '💈', '🔧', '🌿', '📚', '🎨'];
const GRADS = [['#4a1d3a', '#0b0a16'], ['#3b2a63', '#0b0a16'], ['#213a5c', '#0b0a16'], ['#163a4a', '#0b0a16'], ['#123f3a', '#0b0a16'], ['#4a2a14', '#0b0a16']];
const TOOLS = [
  ['media', 'Média', 'studio'],
  ['text', 'Texte', 'pen'],
  ['items', 'Marchandises', 'bag'],
  ['pages', 'Pages', 'copy'],
  ['menu', 'Menu', 'grid'],
  ['infos', 'Infos', 'settings']
];

let key = null;
let draft = null;
let tool = 'media';

function blank() {
  const t = SHOP_TYPES[2];
  return {
    id: 'S-' + Date.now().toString(36), slug: '', name: '', type: t.id, emoji: t.emoji,
    gradient: t.g.slice(), tagline: '', about: '',
    cover: { kind: 'none', poster: '', src: '', duration: 0 },
    items: [], cards: [], pages: [],
    menu: DEFAULT_MENU.map((m) => ({ ...m })),
    live: { on: false, viewers: 0, allowComments: true, title: 'Live de la boutique' },
    place: 'Kalemie / Kichanga', hours: 'Lun–Sam · 8h–18h', phone: '+243 97 000 0000'
  };
}

function ensure(ctx) {
  const id = ctx.params.get('id') || '';
  if (key === id && draft) return;
  key = id;
  tool = 'media';
  if (!id) { draft = blank(); return; }
  const found = findMyShop(id);
  draft = found ? JSON.parse(JSON.stringify(found)) : blank();
  draft.live = { on: false, viewers: 0, allowComments: true, title: 'Live de la boutique', ...(draft.live || {}) };
}

const typeOf = (id) => SHOP_TYPES.find((t) => t.id === id) || SHOP_TYPES[0];

export function render(ctx) {
  ensure(ctx);
  const t = typeOf(draft.type);
  const g = draft.gradient || t.g;
  const c = draft.cover || {};
  const shot = c.poster || c.src;
  const editing = !!findMyShop(draft.id);
  return '<div class="studio sshop">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Quitter">' + icon('close') + '</button>' +
      '<div style="flex:1"><h1 style="font-size:16px">Studio boutique</h1>' +
        '<div class="tiny">Création · format TikTok 9:16</div></div>' +
      '<button class="btn sm" data-publish>Publier</button>' +
    '</div>' +
    '<div class="sbody shopb">' +
      '<div class="shopcv" style="--g1:' + g[0] + ';--g2:' + g[1] + '">' +
        (shot ? (c.kind === 'video'
          ? '<video class="shopcv-media" src="' + (c.src || '') + '" poster="' + (c.poster || '') + '" muted playsinline loop autoplay></video>'
          : '<img class="shopcv-media" src="' + shot + '" alt=""/>')
          : '<div class="shopcv-art"><span>' + draft.emoji + '</span></div>') +
        '<div class="shopcv-shade"></div>' +
        '<span class="shopcv-tag' + (draft.live && draft.live.on ? ' live' : '') + '">' + (draft.live && draft.live.on ? '<i class="livedot"></i>LIVE · 9:16' : 'APERÇU · 9:16') + '</span>' +
        (c.kind === 'video' ? '<span class="shopcv-dur">● VIDÉO · ' + (c.duration || 0) + ' s</span>' : '') +
        '<div class="shopcv-info">' +
          '<span class="shopcv-ava">' + draft.emoji + '</span>' +
          '<b id="cvname">' + esc(draft.name || 'Ta boutique') + '</b>' +
          '<span id="cvtag">' + esc(draft.tagline || t.label + ' · Kalemie') + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="toolrail">' + TOOLS.map(([id, label, ico]) =>
        '<button class="tool ' + (tool === id ? 'on' : '') + '" data-tool="' + id + '">' + icon(ico) + '<span>' + label + '</span></button>').join('') +
      '</div>' +
      '<div class="toolpanel">' + panel(editing) + '</div>' +
    '</div>' +
  '</div>';
}

function panel(editing) {
  if (tool === 'media') return mediaPanel();
  if (tool === 'text') return textPanel();
  if (tool === 'items') return itemsPanel();
  if (tool === 'pages') return pagesPanel();
  if (tool === 'menu') return menuPanel();
  return infosPanel(editing);
}

function mediaPanel() {
  const c = draft.cover || {};
  return '<h3>Média de présentation</h3>' +
    '<p class="tiny">Une photo ou une vidéo de 60 s maximum. Elle s’affiche en haut de ta boutique et dans le flux.</p>' +
    '<div class="medbtns">' +
      '<label class="medbtn" for="sh-photo">' + icon('studio') + '<b>Photo</b><span>appareil</span></label>' +
      '<label class="medbtn" for="sh-video">' + icon('play') + '<b>Vidéo ≤ 60 s</b><span>caméra</span></label>' +
      '<label class="medbtn" for="sh-gallery">' + icon('grid') + '<b>Galerie</b><span>déjà enregistré</span></label>' +
    '</div>' +
    '<input id="sh-photo" type="file" accept="image/*" capture="environment" hidden/>' +
    '<input id="sh-video" type="file" accept="video/*" capture="environment" hidden/>' +
    '<input id="sh-gallery" type="file" accept="image/*,video/*" hidden/>' +
    (c.kind !== 'none' && (c.poster || c.src || c.kind === 'video')
      ? '<button class="btn ghost sm" data-delmedia style="margin-top:10px">Retirer le média</button>' : '') +
    '<div class="eyebrow" style="margin-top:16px">Couleur de la boutique</div>' +
    '<div class="swatches">' + GRADS.map((g, i) =>
      '<button class="swatch ' + (draft.gradient && draft.gradient[0] === g[0] ? 'on' : '') + '" data-grad="' + i + '" style="background:linear-gradient(140deg,' + g[0] + ',' + g[1] + ')" aria-label="Couleur ' + (i + 1) + '"></button>').join('') + '</div>' +
    '<div class="eyebrow" style="margin-top:14px">Icône</div>' +
    '<div class="emojis">' + EMOJIS.map((e) =>
      '<button class="' + (draft.emoji === e ? 'on' : '') + '" data-emoji="' + e + '">' + e + '</button>').join('') + '</div>';
}

function textPanel() {
  return '<h3>Textes de la boutique</h3>' +
    '<label class="fld"><span>Nom de la boutique</span>' +
      '<input class="inp" data-bind="name" maxlength="34" placeholder="Atelier Kalémie" value="' + esc(draft.name) + '"/></label>' +
    '<label class="fld"><span>Accroche</span>' +
      '<input class="inp" data-bind="tagline" maxlength="60" placeholder="Couture et retouches à Kalemie" value="' + esc(draft.tagline) + '"/></label>' +
    '<label class="fld"><span>Présentation</span>' +
      '<textarea class="inp" data-bind="about" rows="4" maxlength="360" placeholder="Raconte ton activité, tes horaires, ce qui te distingue…">' + esc(draft.about) + '</textarea></label>' +
    '<p class="tiny">Astuce : le nom et l’accroche s’affichent sur la vidéo de présentation dans le flux.</p>';
}

function itemsPanel() {
  const own = state.listings || [];
  return '<h3>Aligner mes marchandises</h3>' +
    '<p class="tiny">Coche les annonces à montrer dans ta boutique. Tu peux aussi ajouter une ligne libre.</p>' +
    (own.length ? '<div class="card tight" style="margin:0 0 10px">' + own.map((l) => {
      const on = draft.items.includes(l.id);
      return '<button class="li pick ' + (on ? 'on' : '') + '" data-item="' + l.id + '">' +
        '<span class="ico" style="font-size:17px">' + l.emoji + '</span>' +
        '<span class="txt"><b>' + esc(l.title) + '</b><span>' + esc(l.kind === 'service' ? 'Service' : 'Produit') + ' · ' + usd(l.price) + '</span></span>' +
        '<span class="check">' + (on ? '✓' : '+') + '</span></button>';
    }).join('') + '</div>'
      : '<div class="empty" style="padding:16px">Aucune annonce publiée.<br/><button class="btn sm ghost" data-gostudio>Publier un produit</button></div>') +
    '<div class="eyebrow">Lignes libres</div>' +
    (draft.cards || []).map((c, i) =>
      '<div class="cardrow">' +
        '<input class="inp mini" data-card="e" data-i="' + i + '" value="' + esc(c.e) + '" maxlength="3"/>' +
        '<input class="inp" data-card="t" data-i="' + i + '" placeholder="Retouches" value="' + esc(c.t) + '"/>' +
        '<input class="inp mini2" data-card="p" data-i="' + i + '" placeholder="2,00 $" value="' + esc(c.p) + '"/>' +
        '<button class="iconbtn sm" data-cardup="' + i + '" aria-label="Monter">↑</button>' +
        '<button class="iconbtn sm" data-carddel="' + i + '" aria-label="Supprimer">' + icon('close') + '</button>' +
      '</div>').join('') +
    '<button class="btn ghost sm" data-addcard style="margin-top:8px">+ Ajouter une ligne</button>';
}

function pagesPanel() {
  return '<h3>Pages du mini-site</h3>' +
    '<p class="tiny">Des pages web simples : réalisations, tarifs, histoire, contact…</p>' +
    (draft.pages || []).map((pg, i) =>
      '<div class="pageedit"><div class="pagetop"><b>Page ' + (i + 1) + '</b>' +
        '<button class="iconbtn sm" data-pagedel="' + i + '" aria-label="Supprimer">' + icon('close') + '</button></div>' +
        '<input class="inp" data-page="title" data-i="' + i + '" placeholder="Titre de la page" value="' + esc(pg.title) + '"/>' +
        '<textarea class="inp" data-page="body" data-i="' + i + '" rows="3" placeholder="Contenu de la page…">' + esc(pg.body) + '</textarea></div>').join('') +
    '<button class="btn ghost sm" data-addpage>+ Ajouter une page</button>';
}

function menuPanel() {
  return '<h3>Menu de la boutique</h3>' +
    '<p class="tiny">Choisis les entrées visibles et renomme-les. Les pages restent accessibles via « Pages ».</p>' +
    (draft.menu || []).map((m, i) =>
      '<div class="cardrow menur">' +
        '<button class="switch ' + (m.off ? '' : 'on') + '" data-menuon="' + i + '" aria-label="Afficher ' + esc(m.label) + '"></button>' +
        '<input class="inp" data-menulabel="' + i + '" value="' + esc(m.label) + '" maxlength="16"/>' +
      '</div>').join('') +
    '<p class="tiny">Exemple : Accueil · Boutique · Pages · Contact.</p>';
}

function infosPanel(editing) {
  return '<h3>Type d’activité</h3>' +
    '<p class="tiny">Entreprise, église, atelier, aéroport, port, parking, hôpital, pharmacie…</p>' +
    '<div class="typegrid">' + SHOP_TYPES.map((t) =>
      '<button class="typebtn ' + (draft.type === t.id ? 'on' : '') + '" data-type="' + t.id + '"><span>' + t.emoji + '</span>' + t.label + '</button>').join('') + '</div>' +
    '<div class="fldrow"><label class="fld"><span>Lieu</span><input class="inp" data-bind="place" value="' + esc(draft.place) + '"/></label>' +
    '<label class="fld"><span>Horaires</span><input class="inp" data-bind="hours" value="' + esc(draft.hours) + '"/></label></div>' +
    '<label class="fld"><span>Téléphone</span><input class="inp" data-bind="phone" value="' + esc(draft.phone) + '"/></label>' +
    '<h3 style="margin-top:16px">Live de la boutique</h3>' +
    '<p class="tiny">En direct, un badge lumineux s’affiche sur ta présentation dans le flux. Le live s’ouvre en haut de la boutique, jamais comme une vidéo séparée.</p>' +
    '<div class="livecfg">' +
      '<div class="liverow"><span><b>Je suis en direct</b><small>Les spectateurs peuvent regarder et commenter.</small></span>' +
        '<button class="switch ' + (draft.live && draft.live.on ? 'on' : '') + '" data-liveon aria-label="Activer le live"></button></div>' +
      '<div class="liverow"><span><b>Autoriser les commentaires</b><small>Sinon, le live reste en lecture seule.</small></span>' +
        '<button class="switch ' + (draft.live && draft.live.allowComments !== false ? 'on' : '') + '" data-liveallow aria-label="Autoriser les commentaires"></button></div>' +
    '</div>' +
    '<label class="fld" style="margin-top:10px"><span>Titre du live</span><input class="inp" data-live-title value="' + esc((draft.live && draft.live.title) || '') + '" placeholder="Coupe et retouches en direct"/></label>' +
    (editing ? '<button class="btn ghost sm" data-delshop style="margin-top:12px;color:#ff8b84">Supprimer cette boutique</button>' : '') +
    '<p class="tiny" style="margin-top:12px">Tu peux avoir jusqu’à 3 boutiques personnelles.</p>';
}

export function mount(root, ctx) {
  qs('[data-back]', root)?.addEventListener('click', () => back('/profile'));
  qs('[data-publish]', root)?.addEventListener('click', publish);
  on(root, '[data-tool]', 'click', (el) => { tool = el.dataset.tool; window.__uqRender?.(); });
  on(root, '[data-grad]', 'click', (el) => { draft.gradient = GRADS[Number(el.dataset.grad)].slice(); window.__uqRender?.(); });
  on(root, '[data-emoji]', 'click', (el) => { draft.emoji = el.dataset.emoji; window.__uqRender?.(); });
  on(root, '[data-item]', 'click', (el) => {
    const id = el.dataset.item;
    draft.items = draft.items.includes(id) ? draft.items.filter((x) => x !== id) : draft.items.concat(id);
    window.__uqRender?.();
  });
  on(root, '[data-gostudio]', 'click', () => go('/studio'));
  on(root, '[data-addcard]', 'click', () => { draft.cards.push({ e: '✨', t: '', p: '' }); window.__uqRender?.(); });
  on(root, '[data-carddel]', 'click', (el) => { draft.cards.splice(Number(el.dataset.carddel), 1); window.__uqRender?.(); });
  on(root, '[data-cardup]', 'click', (el) => {
    const i = Number(el.dataset.cardup); if (i > 0) { const a = draft.cards[i - 1]; draft.cards[i - 1] = draft.cards[i]; draft.cards[i] = a; window.__uqRender?.(); }
  });
  on(root, '[data-addpage]', 'click', () => { draft.pages.push({ id: 'p' + Date.now().toString(36), title: 'Nouvelle page', body: '' }); window.__uqRender?.(); });
  on(root, '[data-pagedel]', 'click', (el) => { draft.pages.splice(Number(el.dataset.pagedel), 1); window.__uqRender?.(); });
  on(root, '[data-menuon]', 'click', (el) => { const m = draft.menu[Number(el.dataset.menuon)]; m.off = !m.off; window.__uqRender?.(); });
  on(root, '[data-liveon]', 'click', () => {
    const l = draft.live;
    l.on = !l.on;
    if (l.on && !l.viewers) l.viewers = 120 + Math.floor(Math.random() * 180);
    toast(l.on ? 'Live activé · badge lumineux dans le flux' : 'Live désactivé');
    window.__uqRender?.();
  });
  on(root, '[data-liveallow]', 'click', () => { draft.live.allowComments = draft.live.allowComments === false; window.__uqRender?.(); });
  on(root, '[data-type]', 'click', (el) => {
    const t = SHOP_TYPES.find((x) => x.id === el.dataset.type);
    draft.type = t.id; draft.emoji = t.emoji; draft.gradient = t.g.slice();
    window.__uqRender?.();
  });
  on(root, '[data-delshop]', 'click', async () => {
    if (!(await confirmDialog({ title: 'Supprimer la boutique ?', text: 'La boutique et ses pages seront retirées de ton profil.', ok: 'Supprimer', danger: true }))) return;
    removeMyShop(draft.id); key = null; draft = null; toast('Boutique supprimée'); go('/profile');
  });
  on(root, '[data-delmedia]', 'click', () => { draft.cover = { kind: 'none', poster: '', src: '', duration: 0 }; toast('Média retiré'); window.__uqRender?.(); });

  qsa('input,textarea', root).forEach((inp) => {
    inp.addEventListener('input', () => {
      if (inp.dataset.bind) {
        draft[inp.dataset.bind] = inp.value;
        const name = qs('#cvname', root), tag = qs('#cvtag', root);
        if (inp.dataset.bind === 'name' && name) name.textContent = inp.value || 'Ta boutique';
        if (inp.dataset.bind === 'tagline' && tag) tag.textContent = inp.value || 'Ta boutique · Kalemie';
      }
      if (inp.dataset.card) draft.cards[Number(inp.dataset.i)][inp.dataset.card] = inp.value;
      if (inp.dataset.page) draft.pages[Number(inp.dataset.i)][inp.dataset.page] = inp.value;
      if (inp.dataset.menulabel != null) draft.menu[Number(inp.dataset.menulabel)].label = inp.value;
      if (inp.dataset.liveTitle != null) draft.live.title = inp.value;
    });
  });
  qsa('input[type="file"]', root).forEach((inp) => {
    inp.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) ingest(file);
    });
  });
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1000;
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s));
      c.height = Math.max(1, Math.round(img.height * s));
      const x = c.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

function videoMeta(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    let duration = 0, done = false;
    const finish = () => {
      if (done) return; done = true;
      const s = Math.min(1, 900 / Math.max(v.videoWidth || 1, v.videoHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((v.videoWidth || 320) * s));
      c.height = Math.max(1, Math.round((v.videoHeight || 240) * s));
      try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); } catch (e) {}
      resolve({ url, duration: Math.round(duration), poster: c.toDataURL('image/jpeg', 0.7) });
    };
    v.onloadedmetadata = () => {
      duration = v.duration;
      if (isFinite(duration) && duration > 60.6) { URL.revokeObjectURL(url); reject(new Error('long')); return; }
      if (!isFinite(duration)) duration = 0;
      try { v.currentTime = Math.min(0.4, duration ? duration / 2 : 0.1); } catch (e) { finish(); }
      setTimeout(finish, 1800);
    };
    v.onseeked = finish;
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('video')); };
    v.src = url;
  });
}

async function ingest(file) {
  try {
    if (file.type.startsWith('video/')) {
      const m = await videoMeta(file);
      draft.cover = { kind: 'video', src: m.url, poster: m.poster, duration: m.duration };
      toast('Vidéo de ' + m.duration + ' s ajoutée');
    } else if (file.type.startsWith('image/')) {
      const src = await readImage(file);
      draft.cover = { kind: 'image', src, poster: src, duration: 0 };
      toast('Photo de présentation ajoutée');
    } else { toast('Format non pris en charge'); return; }
    window.__uqRender?.();
  } catch (err) {
    toast(err.message === 'long' ? 'Vidéo trop longue · 60 s maximum' : 'Impossible de lire ce fichier');
  }
}

async function publish() {
  if (!draft.name.trim()) { tool = 'text'; toast('Donne un nom à ta boutique'); window.__uqRender?.(); return; }
  const existing = findMyShop(draft.id);
  if (!existing && myShops().length >= 3) { toast('3 boutiques maximum · limite atteinte'); return; }
  const shop = JSON.parse(JSON.stringify(draft));
  shop.name = shop.name.trim();
  shop.tagline = (shop.tagline || '').trim();
  shop.slug = existing ? existing.slug : shopSlug(shop.name);
  shop.live = { on: false, viewers: 0, allowComments: true, title: 'Live de la boutique', ...(shop.live || {}) };
  shop.updatedAt = Date.now();
  const res = upsertMyShop(shop);
  if (!res.ok) { toast(res.error); return; }
  /* La boutique rejoint aussi le backend (/api/shop/create) pour être
   * visible dans /api/shops et rattachée au compte connecté. */
  try {
    const { shopCreate } = await import('../core/api.js?v=9');
    shopCreate({
      name: shop.name,
      description: shop.about || shop.tagline || '',
      category: shop.type || 'general',
      en_ligne: true
    }).catch(() => {});
  } catch {}
  state.notifs.unshift({
    id: 'n' + Date.now(), kind: 'shop', title: 'Boutique publiée : ' + shop.name,
    meta: 'Mini-site · visible dans le flux', when: 'à l’instant', unread: true, route: '/s/' + shop.slug
  });
  save();
  key = null; draft = null;
  toast('Boutique publiée · ouvre-la depuis le flux');
  go('/s/' + shop.slug);
}