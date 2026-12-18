import { CATEGORIES, subsOf } from '../data/seed.js';
import { state, save, addListing, pinOk } from '../core/store.js?v=2';
import { icon, esc, on, qs, usd } from '../core/dom.js?v=4';
import { refusFichier, refusTexte, refusTaille, refusType } from '../core/moderation.js';
import { PUBLISH_WINDOW_MS, ensureLifecycle } from '../core/lifecycle.js';
import { go, back } from '../core/router.js';
import { toast, sheet } from '../ui/kit.js';
import {
  zonesList, zonesNear, pinVerify, positionsSync, presenceUpdate, borbNodeTaux, ratesLiveCached
} from '../core/api.js?v=9';
import { remoteListings, refresh as refreshRemote } from '../core/remote.js';

const EMOJIS = ['📱', '🧵', '🍲', '🎸', '🌿', '⚽', '🚲', '🛵', '📺', '💻', '🎧', '🍰'];
/* Lieux de repli si l'API zones est injoignable. */
const PLACES = ['Kalemie / Kichanga', 'Kalemie / Katindo', 'Kalemie / Nyemba', 'Kalemie / Cite', 'Kalemie / Lupembe', 'Kalemie / Musosa'];
/* Zones réelles chargées depuis /api/zones (noms pour l'utilisateur). */
let zonesNoms = [];
/* Catégories triées par usage réel (les plus utilisées en premier). */
let catOrder = null;
const GRADS = [['#3b2a63', '#0b0a16'], ['#4a1d3a', '#0b0a16'], ['#4a2a14', '#0b0a16'], ['#1d3a4a', '#0b0a16'], ['#163a2c', '#0b0a16']];

/* Filtres disponibles (aperçu CSS ; pour les images ils sont cuits au canvas). */
const FILTERS = [
  { id: '', label: 'Normal', css: '' },
  { id: 'chaud', label: 'Chaud', css: 'sepia(.28) saturate(1.35) brightness(1.05)' },
  { id: 'froid', label: 'Froid', css: 'saturate(1.1) hue-rotate(-14deg) brightness(1.02)' },
  { id: 'noir', label: 'N&B', css: 'grayscale(1) contrast(1.08)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(.45) contrast(.92) brightness(1.06) saturate(.85)' },
  { id: 'vif', label: 'Vif', css: 'saturate(1.6) contrast(1.15)' }
];
const ANIMS = [
  { id: '', label: 'Aucune' },
  { id: 'fade', label: 'Fondu' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'slide', label: 'Glissement' }
];

let step = 1;
let draft = null;

function freshEdits() {
  return { texts: [], pip: null, crop: null, audio: null, filter: '', speed: 1, volume: 1, animIn: '', animOut: '', rot: 0, flip: false, noiseReduced: false };
}

function fresh() {
  return {
    type: 'produit', emoji: '📱', title: '', desc: '', price: '', promo: false,
    cat: 'tech', sub: subsOf('tech')[0], place: PLACES[0], online: true,
    condition: 'Neuf', duration: '1 h', media: null, geo: null, audioBed: null
  };
}
if (!draft) draft = fresh();

/* ------------------------------------------------------------------ */
/* Rendu des étapes                                                    */
/* ------------------------------------------------------------------ */

export function render() {
  return '<div class="studio">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Quitter">' + icon('close') + '</button>' +
      '<div style="flex:1"><h1 style="font-size:16px">Créer</h1>' +
        '<div class="tiny">Étape ' + step + ' sur 7 · ' + label(step) + '</div></div>' +
      netBadge() +
      '<button class="btn sm ghost" data-publish style="' + (step === 7 ? '' : 'display:none') + '">Publier</button>' +
    '</div>' +
    '<div class="progress">' + Array.from({ length: 7 }, (_, i) =>
      '<i class="' + (i < step ? 'on' : '') + '"></i>').join('') + '</div>' +
    '<div class="sbody">' + body() + '</div>' +
    '<div class="sfoot"><div style="display:flex;gap:8px">' +
      (step > 1 ? '<button class="btn ghost" style="flex:0 0 96px" data-prev>Retour</button>' : '') +
      '<button class="btn" style="flex:1" data-next>' + (step === 7 ? 'Publier maintenant' : 'Suivant') + icon('chev') + '</button>' +
    '</div></div>' +
  '</div>';
}

function netBadge() {
  const on = typeof navigator === 'undefined' ? true : navigator.onLine;
  const pending = (state.outbox || []).length;
  return '<span id="netbadge" class="netbadge ' + (on ? 'on' : 'off') + '" title="État de connexion">' +
    '<i></i>' + (on ? 'En ligne' : 'Hors ligne') + (pending ? ' · ' + pending + ' en attente' : '') + '</span>';
}

function label(n) {
  return ['Type', 'Média', 'Titre', 'Prix', 'Catégorie', 'Position', 'Publication'][n - 1];
}

function body() {
  if (step === 1) {
    return '<h2 style="font-size:16px;margin-bottom:4px">Que veux-tu publier ?</h2>' +
      '<p class="small" style="margin:0 0 14px">Le Studio solo publie un produit ou un service. Le reste vit dans sa boutique.</p>' +
      '<div class="optgrid">' +
        opt('produit', '📦', 'Produit', 'objet à vendre') +
        opt('service', '🛠️', 'Service', 'cours, réparation, livraison') +
      '</div>' +
      '<div class="stage" style="margin-top:14px"><div class="reticle"></div>' +
        '<span class="big">' + (draft.type === 'service' ? '🛠️' : '📦') + '</span>' +
        '<span class="hud">● UQ STUDIO</span></div>' +
      '<div class="card tight" style="margin-top:14px">' +
        '<div class="eyebrow" style="padding:12px 14px 4px">Boutique & mini-site</div>' +
        '<button class="li" data-shop="create">' +
          '<span class="ico" style="font-size:16px">🏪</span>' +
          '<span class="txt"><b>Créer une boutique</b><span>mini-site UQ avec vitrine, pages et contact</span></span>' +
          icon('chev', 'chev') + '</button>' +
      '</div>' +
      '<p class="tiny" style="text-align:center;margin-top:10px">✦ Guides animés : chaque étape t’explique quoi faire.</p>';
  }
  if (step === 2) {
    const m = draft.media;
    const edits = m && m.edits ? m.edits : null;
    const badges = edits ? editBadges(edits) : '';
    const preview = m
      ? mediaPreview(m, edits, true) +
        '<span class="hud">● ' + (m.type === 'video' ? 'VIDÉO ' + m.duration + ' s' : 'PHOTO') + '</span>' +
        '<button class="delmedia" data-delmedia aria-label="Retirer le média">' + icon('close') + '</button>' +
        badges
      : '<div class="reticle"></div><span class="big" id="bigemoji">' + draft.emoji + '</span><span class="hud">● APERÇU</span>';
    return '<h2 style="font-size:16px;margin-bottom:4px">Photo ou vidéo</h2>' +
      '<p class="small" style="margin:0 0 12px">Photo, ou vidéo de <b>90 secondes maximum</b>. Après la capture, l’éditeur s’ouvre tout seul.</p>' +
      '<div class="stage ' + (m ? 'filled' : '') + '" id="mediastage">' + preview + '</div>' +
      '<div class="medbtns">' +
        '<button class="btn ghost" type="button" data-cam="photo">' + icon('studio') + ' Photo</button>' +
        '<button class="btn ghost" type="button" data-cam="video">' + icon('play') + ' Vidéo ≤ 90 s</button>' +
        '<label class="btn ghost" for="f-gallery">' + icon('plus') + ' Galerie</label>' +
        (m ? '<button class="btn ghost" type="button" data-edit="1" style="border-color:#a855f7;color:#d9bcff">' + icon('sparkle') + ' Modifier</button>' : '') +
      '</div>' +
      '<input id="f-gallery" type="file" accept="image/*,video/*" hidden/>' +
      (m ? '<p class="tiny" style="text-align:center;margin-top:8px">' + esc(m.name || '') + (edits && edits.audio ? ' · 🎵 ' + esc(edits.audio.name) : '') + '</p>' : '') +
      '<div class="or">ou choisis un visuel de démonstration</div>' +
      '<div class="emojis">' + EMOJIS.map((e) =>
        '<button class="' + (!m && draft.emoji === e ? 'on' : '') + '" data-emoji="' + e + '">' + e + '</button>').join('') + '</div>';
  }
  if (step === 3) {
    return '<h2 style="font-size:16px;margin-bottom:10px">Titre et description</h2>' +
      '<div class="fld"><label>Titre</label><input class="inp" id="title" maxlength="60" placeholder="' +
        (draft.type === 'service' ? 'Ex : Réparation écran iPhone' : 'Ex : iPhone 17 Air') + '" value="' + esc(draft.title) + '"/></div>' +
      '<div class="fld"><label>Description</label><textarea class="inp" id="desc" rows="4" maxlength="240" placeholder="' +
        (draft.type === 'service' ? 'Ce que tu fais, délai, garantie…' : 'État, accessoires, conditions…') + '">' + esc(draft.desc) + '</textarea></div>' +
      '<p class="tiny">Un titre court et concret augmente les vues de 32 %.</p>';
  }
  if (step === 4) {
    return '<h2 style="font-size:16px;margin-bottom:4px">' + (draft.type === 'service' ? 'Tarif ou promotion' : 'Prix ou promotion') + '</h2>' +
      '<p class="small" style="margin:0 0 14px">En USD. UQ affiche l’équivalent en FC.</p>' +
      '<div class="li promo-row" style="background:var(--card2);border-radius:14px;border:1px solid var(--line2);margin-bottom:12px">' +
        '<span class="ico">' + icon('sparkle') + '</span>' +
        '<span class="txt"><b>Publication promotionnelle / pub</b><span>Coché : pas de prix, l’annonce sert à promouvoir</span></span>' +
        '<button class="switch ' + (draft.promo ? 'on' : '') + '" data-promo></button></div>' +
      (draft.promo ? '' :
        '<div class="fld"><label>' + (draft.type === 'service' ? 'Tarif' : 'Prix') + '</label>' +
        '<input class="inp" id="price" inputmode="decimal" placeholder="0,00" value="' + esc(draft.price) + '" style="font-size:20px;font-weight:800;padding:14px"/></div>' +
        '<div class="row2">' +
          (draft.type === 'service'
            ? '<div class="fld"><label>Durée</label><select class="inp" id="duration"><option>30 min</option><option>1 h</option><option>2 h</option><option>À la journée</option></select></div>'
            : '<div class="fld"><label>État</label><select class="inp" id="cond"><option>Neuf</option><option>Occasion</option><option>Reconditionné</option></select></div>') +
          '<div class="fld"><label>Devise</label><select class="inp"><option>USD ($)</option><option disabled>CDF (FC)</option></select></div>' +
        '</div>') +
      '<div class="shieldrow" style="margin:8px 0 0"><span>' + icon('shield') + '</span><span><span class="b">Paiement séquestré</span><br/>' +
        '<span class="s">' + (draft.promo ? 'annonce libre, sans transaction' : (draft.type === 'service' ? 'le prestataire est payé après la prestation' : 'le vendeur est payé après remise')) + '</span></span></div>' +
      '<p class="tiny" style="margin-top:10px">Frais UQ 0,60 % · reversement 24 h.</p>';
  }
  if (step === 5) {
    const cats = sortedCategories();
    return '<h2 style="font-size:16px;margin-bottom:10px">Catégorie</h2>' +
      '<p class="tiny" style="margin:-6px 0 10px">Les plus utilisées par la communauté apparaissent en premier.</p>' +
      '<div class="chips" style="padding:0 0 10px;flex-wrap:wrap">' + cats.map((c) =>
        '<button class="chip ' + (draft.cat === c.id ? 'on' : '') + '" data-cat="' + c.id + '">' + c.emoji + ' ' + c.name +
        (c.uses ? ' <span style="opacity:.55">' + c.uses + '</span>' : '') + '</button>').join('') + '</div>' +
      '<div class="fld"><label>Sous-catégorie</label><select class="inp" id="sub">' +
        subsOf(draft.cat).map((s) => '<option ' + (draft.sub === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select></div>' +
      '<div class="fld"><label>Référence interne</label><input class="inp" value="L-' + (1000 + Math.floor(Math.random() * 9000)) + '" readonly/></div>' +
      '<p class="tiny">La catégorie sert au ciblage : les acheteurs proches reçoivent une alerte.</p>';
  }
  if (step === 6) {
    const g = draft.geo;
    return '<h2 style="font-size:16px;margin-bottom:4px">' + (draft.type === 'service' ? 'Où interviens-tu ?' : 'Où se trouve l’article ?') + '</h2>' +
      '<p class="small" style="margin:0 0 12px">La position exacte reste verrouillée jusqu’à l’achat. Elle alimente la carte des mini-villes UQ.</p>' +
      '<button class="btn ghost" type="button" data-geo style="width:100%;margin-bottom:12px;justify-content:center">' + icon('pin') +
        ' Utiliser ma position actuelle</button>' +
      (g ? '<div class="li" style="background:var(--card2);border-radius:14px;border:1px solid var(--line2);margin-bottom:12px"><span class="ico">' + icon('check') + '</span>' +
        '<span class="txt"><b>Position trouvée</b><span>' + g.lat.toFixed(5) + ', ' + g.lon.toFixed(5) + ' · ±' + Math.round(g.acc || 0) + ' m</span></span></div>' :
        '<p class="tiny" style="margin:-6px 0 12px">Aucune position pour l’instant — choisis une zone manuellement.</p>') +
      '<div class="fld"><label>Quartier / zone</label><select class="inp" id="place">' +
        (zonesNoms.length ? zonesNoms : PLACES).map((p) =>
          '<option ' + (draft.place === p ? 'selected' : '') + '>' + esc(p) + '</option>').join('') + '</select></div>' +
      '<div class="stage" style="height:160px"><div class="reticle"></div><span class="big">📍</span>' +
        '<span class="hud">● LOCALISATION FLOUTÉE</span></div>' +
      '<div class="li" style="background:var(--card2);border-radius:14px;border:1px solid var(--line2)"><span class="ico">' + icon('eye') + '</span>' +
        '<span class="txt"><b>Afficher la distance</b><span>« à 2,1 km » sans l’adresse</span></span>' +
        '<button class="switch ' + (draft.online ? 'on' : '') + '" data-online></button></div>';
  }
  const m = draft.media;
  const edits = m && m.edits ? m.edits : null;
  return '<h2 style="font-size:16px;margin-bottom:10px">Prêt à publier</h2>' +
    '<div class="stage ' + (m ? 'filled' : '') + '" style="height:150px">' +
      (m ? mediaPreview(m, edits, false) : '<div class="reticle"></div><span class="big">' + draft.emoji + '</span>') +
      '<span class="hud">● APERÇU</span></div>' +
    '<div class="card tight" style="margin:0">' +
      line('Type', draft.type === 'service' ? 'Service' : 'Produit') +
      line('Titre', draft.title || '—') +
      line('Prix', draft.promo ? 'Promotion / pub · sans prix' : (draft.price ? usd(Number(draft.price)) : '—')) +
      line('Catégorie', (CATEGORIES.find((c) => c.id === draft.cat) || {}).name + ' · ' + draft.sub) +
      line('Position', draft.place + (draft.geo ? ' · 📍 gps' : '')) +
      line('Média', m ? (m.type === 'video' ? 'Vidéo ' + m.duration + ' s' : 'Photo') + editBadges(edits || {}) : 'Visuel emoji') +
      line('Paiement', draft.promo ? 'libre · sans séquestre' : 'séquestre UQ · 0,60 %') +
    '</div>' +
    '<div class="medbtns" style="margin-top:12px">' +
      '<label class="btn ghost" for="f-bed" style="flex:1">' + icon('plus') + ' Son de fond</label>' +
      '<input id="f-bed" type="file" accept="audio/*" hidden/>' +
      '<button class="btn ghost" type="button" data-discard style="flex:1;color:#fb7185">' + icon('close') + ' Supprimer</button>' +
    '</div>' +
    (draft.audioBed ? '<p class="tiny" style="text-align:center;margin-top:8px">🎵 ' + esc(draft.audioBed.name) + '</p>' : '') +
    '<div class="shieldrow" style="margin:12px 0 0"><span>' + icon('check') + '</span><span><span class="b">Prêt</span><br/>' +
      '<span class="s">ton annonce entre dans le flux immédiatement</span></span></div>';
}

function editBadges(edits) {
  const b = [];
  if (edits.crop) b.push('crop');
  if (edits.texts && edits.texts.length) b.push('✎' + edits.texts.length);
  if (edits.pip) b.push('🖼');
  if (edits.audio) b.push('🎵');
  if (edits.filter) b.push('fx');
  if (edits.speed && edits.speed !== 1) b.push(edits.speed + '×');
  if (edits.animIn || edits.animOut) b.push('anim');
  return b.length ? '<span class="edbadges">' + b.map((x) => '<i>' + x + '</i>').join('') + '</span>' : '';
}

/* Aperçu média : image/vidéo + calques (textes, PiP, filtre, animation). */
function mediaPreview(m, edits, interactive) {
  const ed = edits || {};
  const filterCss = FILTERS.find((f) => f.id === (ed.filter || '') )?.css || '';
  const layers = '';
  const base = m.type === 'image'
    ? '<img class="stageimg" src="' + m.src + '" alt="" style="filter:' + filterCss + '"/>'
    : '<video class="stagevideo" src="' + m.src + '" poster="' + (m.poster || '') + '" muted playsinline ' +
      (interactive ? 'autoplay loop' : '') + ' style="filter:' + filterCss + '"></video>';
  const txts = (ed.texts || []).map((t) =>
    '<span class="edtext" style="left:' + t.x + '%;top:' + t.y + '%;font-size:' + t.size + 'px;color:' + t.color + '">' + esc(t.text) + '</span>').join('');
  const pip = ed.pip
    ? '<span class="edpip" style="left:' + ed.pip.x + '%;top:' + ed.pip.y + '%;width:' + ed.pip.w + '%' +
      (ed.pip.rot ? ';transform:translate(-50%,-50%) rotate(' + ed.pip.rot + 'deg)' : ';transform:translate(-50%,-50%)') + '">' +
      (ed.pip.type === 'video'
        ? '<video src="' + ed.pip.src + '" poster="' + (ed.pip.poster || '') + '" muted playsinline loop autoplay></video>'
        : '<img src="' + ed.pip.src + '" alt=""/>') + '</span>'
    : '';
  const animCls = ed.animIn || ed.animOut ? ' edanim-' + (ed.animIn || 'fade') : '';
  return '<div class="mediaprev' + animCls + '" style="position:absolute;inset:0;overflow:hidden">' +
    base + txts + pip + layers + '</div>';
}

function line(k, v) {
  return '<div class="li"><span class="txt"><b>' + k + '</b><span>' + esc(v) + '</span></span></div>';
}

function opt(id, e, t, sub) {
  return '<button class="opt ' + (draft.type === id ? 'on' : '') + '" data-type="' + id + '">' +
    '<span style="font-size:20px">' + e + '</span><br/>' + t + '<small>' + sub + '</small></button>';
}

function sortedCategories() {
  const counts = {};
  (remoteListings() || []).forEach((l) => { if (l && l.cat) counts[l.cat] = (counts[l.cat] || 0) + 1; });
  catOrder = CATEGORIES.slice().sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
  catOrder.forEach((c) => { c.uses = counts[c.id] || 0; });
  return catOrder;
}

function capture(root) {
  const g = (id) => qs('#' + id, root);
  if (g('title')) draft.title = g('title').value;
  if (g('desc')) draft.desc = g('desc').value;
  if (g('price')) draft.price = g('price').value.replace(',', '.');
  if (g('cond')) draft.condition = g('cond').value;
  if (g('duration')) draft.duration = g('duration').value;
  if (g('sub')) draft.sub = g('sub').value;
  if (g('place')) draft.place = g('place').value;
}

function valid(next) {
  const rt = refusTexte(draft.title, draft.sub, draft.desc);
  if (rt) { toast(rt); return false; }
  if (next > 3 && !draft.title.trim()) { toast('Ajoute un titre'); return false; }
  if (next > 4 && !draft.promo && !(Number(draft.price) > 0)) { toast('Ajoute un prix ou passe en promotion'); return false; }
  return true;
}

export function mount(root) {
  /* Zones réelles pour le choix du quartier (silencieux si hors-ligne). */
  zonesList().then((d) => {
    const list = (d && (d.zones || d.data)) || [];
    const noms = list.map((z) => z.nom || z.name || z.label).filter(Boolean);
    if (noms.length) {
      zonesNoms = noms;
      window.__uqRender?.();
    }
  }).catch(() => {});
  /* Catégories : les plus utilisées en premier (cache remote déjà chargé
   * par le feed ; sinon on déclenche un refresh silencieux). */
  sortedCategories();
  refreshRemote(false).then(() => { catOrder = null; window.__uqRender?.(); }).catch(() => {});

  /* Badge réseau : repaint à chaque render + écoute online/offline. */
  const paintNet = () => {
    const b = qs('#netbadge', root);
    if (!b) return;
    const on = navigator.onLine;
    b.className = 'netbadge ' + (on ? 'on' : 'off');
    const pending = (state.outbox || []).length;
    b.innerHTML = '<i></i>' + (on ? 'En ligne' : 'Hors ligne') + (pending ? ' · ' + pending + ' en attente' : '');
  };
  paintNet();
  window.addEventListener('online', paintNet);
  window.addEventListener('offline', paintNet);

  qs('[data-back]', root)?.addEventListener('click', () => {
    if (step > 1) { step -= 1; window.__uqRender?.(); }
    else back();
  });
  qs('[data-prev]', root)?.addEventListener('click', () => { capture(root); step = Math.max(1, step - 1); window.__uqRender?.(); });

  qs('[data-next]', root)?.addEventListener('click', () => {
    capture(root);
    if (!valid(step + 1)) return;
    if (step === 7) { requestPublish(root); return; }
    step = Math.min(7, step + 1);
    window.__uqRender?.();
  });
  qs('[data-publish]', root)?.addEventListener('click', () => { capture(root); requestPublish(root); });
  qs('[data-discard]', root)?.addEventListener('click', () => {
    draft = fresh();
    step = 1;
    toast('Brouillon supprimé');
    window.__uqRender?.();
  });

  on(root, '[data-type]', 'click', (el) => { draft.type = el.dataset.type; window.__uqRender?.(); });
  on(root, '[data-shop]', 'click', (el) => {
    go(el.dataset.shop === 'create' ? '/create-shop' : '/b/' + el.dataset.shop);
  });
  on(root, '[data-emoji]', 'click', (el) => {
    draft.emoji = el.dataset.emoji;
    draft.media = null;
    root.querySelectorAll('[data-emoji]').forEach((b) => b.classList.toggle('on', b.dataset.emoji === draft.emoji));
    const big = qs('#bigemoji', root);
    if (big) big.textContent = draft.emoji;
  });
  on(root, '[data-cat]', 'click', (el) => {
    draft.cat = el.dataset.cat;
    draft.sub = subsOf(draft.cat)[0];
    window.__uqRender?.();
  });
  on(root, '[data-promo]', 'click', () => {
    draft.promo = !draft.promo;
    window.__uqRender?.();
  });
  qs('[data-online]', root)?.addEventListener('click', (e) => {
    draft.online = !draft.online;
    e.currentTarget.classList.toggle('on', draft.online);
  });
  qs('[data-geo]', root)?.addEventListener('click', () => locateUser(root));
  on(root, '[data-edit]', 'click', () => { if (draft.media) openEditor(); });

  const bed = qs('#f-bed', root);
  bed?.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) attachAudioFile(f, true);
  });

  on(root, '[data-cam]', 'click', (el) => openCamera(el.dataset.cam));
  const gal = qs('#f-gallery', root);
  gal?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) ingest(file);
  });
  on(root, '[data-delmedia]', 'click', () => {
    draft.media = null;
    toast('Média retiré');
    window.__uqRender?.();
  });
}

/* ------------------------------------------------------------------ */
/* Géolocalisation (étape 6)                                           */
/* ------------------------------------------------------------------ */

function locateUser(root) {
  if (!navigator.geolocation) { toast('Géolocalisation indisponible'); return; }
  toast('Localisation en cours…');
  navigator.geolocation.getCurrentPosition(async (p) => {
    const { latitude: lat, longitude: lon, accuracy } = p.coords;
    draft.geo = { lat, lon, acc: accuracy || 0 };
    /* Mini ville UQ : on enregistre le point (meilleure zone la plus proche
     * devient la zone affichée si elle existe dans la liste). */
    try {
      const uq = localStorage.getItem('uq_number') || '';
      await positionsSync([{ uq, latitude: lat, longitude: lon, precision_m: accuracy || 0 }]);
      await presenceUpdate(lat, lon).catch(() => {});
    } catch {}
    try {
      const near = await zonesNear(lat, lon);
      const zones = (near && (near.zones || near.data)) || [];
      const nom = zones[0] && (zones[0].nom || zones[0].name || zones[0].label);
      if (nom && zonesNoms.includes(nom)) draft.place = nom;
    } catch {}
    toast('Position trouvée · ajoutée à la carte UQ');
    window.__uqRender?.();
  }, () => toast('Position refusée · choisis une zone manuellement'), { timeout: 8000 });
}

/* ------------------------------------------------------------------ */
/* Caméra                                                             */
/* ------------------------------------------------------------------ */
function nativeCamera() {
  try {
    const cap = window.Capacitor;
    return cap && cap.isNativePlatform && cap.isNativePlatform() ? cap.Plugins?.Camera : null;
  } catch (e) { return null; }
}

function dataUrlToFile(dataUrl, name, type) {
  const [head, b64] = String(dataUrl || '').split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || type || 'image/jpeg';
  const bin = atob(b64 || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new File([arr], name, { type: mime });
}

async function openCamera(kind) {
  const cam = nativeCamera();
  if (cam) {
    try {
      if (kind === 'photo') {
        const r = await cam.getPhoto({
          quality: 85, allowEditing: false, resultType: 'dataUrl',
          source: 'CAMERA', width: 1600
        });
        if (r && r.dataUrl) { await ingest(dataUrlToFile(r.dataUrl, 'photo.jpg', 'image/jpeg')); return; }
      } else {
        openNativeFilePicker('video/*');
        return;
      }
      toast('Aucun média récupéré');
    } catch (err) {
      const m = String((err && err.message) || err || '');
      if (/cancel/i.test(m)) return;
      toast('Caméra indisponible : ' + m.slice(0, 80));
    }
    return;
  }
  openNativeFilePicker(kind === 'photo' ? 'image/*' : 'video/*');
}

function openNativeFilePicker(accept) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = accept;
  inp.setAttribute('capture', 'environment');
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (f) ingest(f);
  };
  inp.click();
}

/* ------------------------------------------------------------------ */
/* Médias (90 s max)                                                   */
/* ------------------------------------------------------------------ */
function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      /* Qualité HD (type TikTok) : 1920 px sur le plus grand côté et JPEG 0,9.
       * L'ancien réglage 1000 px / 0,72 transformait les photos de téléphone
       * en vignettes molles dès l'envoi — la compression n'a plus besoin
       * d'être agressive, le média part sur R2 (serveur) et non en base64. */
      const max = 1920;
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s));
      c.height = Math.max(1, Math.round(img.height * s));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      /* Redimensionnement lissé : une seule passe haute qualité. */
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

function videoMeta(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    let duration = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      const max = 480; /* affiche légère : charge vite, la vidéo reste HD */
      const s = Math.min(1, max / Math.max(v.videoWidth || 1, v.videoHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((v.videoWidth || 320) * s));
      c.height = Math.max(1, Math.round((v.videoHeight || 240) * s));
      try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); } catch (e) {}
      resolve({ url, duration: Math.round(duration), poster: c.toDataURL('image/jpeg', 0.7) });
    };
    v.onloadedmetadata = () => {
      const demarrer = (d) => {
        duration = d;
        /* 90 s maximum, marge de 0,5 s pour l'arrondi. */
        if (!isFinite(duration) || duration <= 0 || duration > 90.5) {
          URL.revokeObjectURL(url);
          reject(new Error(!isFinite(duration) || duration <= 0 ? 'video' : 'long'));
          return;
        }
        try { v.currentTime = Math.min(0.4, duration / 2); } catch (e) { finish(); }
        setTimeout(finish, 1800);
      };
      if (isFinite(v.duration) && v.duration > 0) { demarrer(v.duration); return; }
      /* WebM MediaRecorder annonce souvent Infinity : un saut force le
       * navigateur a calculer la vraie duree (durationchange/seeked). */
      let force = false;
      const surDuree = () => {
        if (force) return;
        if (isFinite(v.duration) && v.duration > 0) { force = true; demarrer(v.duration); }
      };
      v.addEventListener('durationchange', surDuree);
      v.addEventListener('seeked', surDuree);
      try { v.currentTime = 1e7; } catch (e) { demarrer(v.duration); }
      setTimeout(() => {
        if (!force) {
          URL.revokeObjectURL(url);
          reject(new Error(!isFinite(v.duration) || v.duration <= 0 ? 'video' : 'long'));
        }
      }, 1600);
    };
    v.onseeked = finish;
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('video')); };
    v.src = url;
  });
}

/* Compresse une video avant l'envoi : fichier WebM plus leger, image
 * jusqu'a 960 px de grand cote, debit adapte a la duree pour rester
 * sous ~10 Mo. Le son d'origine est conserve si le navigateur le permet.
 * Retourne un nouveau File seulement s'il est plus leger que l'original. */
const VIDEO_MAX_SECS = 90;
const VIDEO_MAX_DIM = 960;
const VIDEO_TARGET_BYTES = 10_000_000;

function recorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidats = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return candidats.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
}

async function compressVideo(file) {
  const mime = recorderMime();
  if (!mime) return null;
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.preload = 'auto';
  v.playsInline = true;
  v.src = url;
  let actx = null;
  let interval = null;
  let raf = 0;
  try {
    await new Promise((res, rej) => {
      v.onloadedmetadata = res;
      v.onerror = () => rej(new Error('video'));
    });
    const dur = v.duration;
    if (!isFinite(dur) || dur <= 0 || dur > VIDEO_MAX_SECS + 0.5) return null;
    const vw = v.videoWidth || 640;
    const vh = v.videoHeight || 360;
    const s = Math.min(1, VIDEO_MAX_DIM / Math.max(vw, vh));
    const cw = Math.max(2, Math.round((vw * s) / 2) * 2);
    const ch = Math.max(2, Math.round((vh * s) / 2) * 2);
    const audioBps = 64_000;
    const budget = Math.max(1_500_000, VIDEO_TARGET_BYTES - (dur * audioBps) / 8);
    const vbps = Math.min(2_200_000, Math.max(300_000, Math.floor((budget * 8) / dur / 1000) * 1000));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);

    const stream = canvas.captureStream(30);
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        actx = new AC();
        const srcNode = actx.createMediaElementSource(v);
        const dest = actx.createMediaStreamDestination();
        srcNode.connect(dest);
        if (actx.state === 'suspended') { try { await actx.resume(); } catch (e) {} }
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
    } catch (e) { actx = null; }

    const draw = () => {
      if (v.ended || v.currentTime >= dur - 0.01) return;
      ctx.drawImage(v, 0, 0, cw, ch);
      if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(draw);
    };
    v.addEventListener('playing', draw);
    /* On demarre la lecture avant l'enregistreur : si le navigateur la
     * refuse (pas de geste utilisateur), rien ne reste ouvert. */
    try { await v.play(); } catch (e) { return null; }
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: vbps, audioBitsPerSecond: audioBps });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    rec.start(1000);
    interval = setInterval(() => {
      if (!v.ended && !v.paused) ctx.drawImage(v, 0, 0, cw, ch);
    }, 33);
    await new Promise((res) => {
      let fini = false;
      const fin = () => { if (!fini) { fini = true; res(); } };
      v.addEventListener('ended', fin, { once: true });
      v.addEventListener('error', fin, { once: true });
      setTimeout(fin, (dur + 2) * 1000);
    });
    clearInterval(interval);
    cancelAnimationFrame(raf);
    if (rec.state !== 'inactive') rec.stop();
    await stopped;
    const blob = new Blob(chunks, { type: 'video/webm' });
    if (blob.size < 5000 || blob.size >= file.size) return null;
    const base = (file.name || 'video').replace(/\.[^.]+$/, '');
    return new File([blob], base + '.webm', { type: 'video/webm', lastModified: Date.now() });
  } catch (e) {
    return null;
  } finally {
    if (interval) clearInterval(interval);
    if (raf) cancelAnimationFrame(raf);
    try { v.pause(); } catch (e) {}
    try { if (actx) await actx.close(); } catch (e) {}
    URL.revokeObjectURL(url);
  }
}

async function ingest(file) {
  try {
    const rf = refusFichier(file);
    if (rf) { toast(rf); return; }
    const rt = refusTaille(file.size || 0);
    if (rt) { toast(rt); return; }
    const rty = refusType(file.type);
    if (rty) { toast(rty); return; }
    if (file.type.startsWith('video/')) {
      let m = await videoMeta(file);
      toast('Compression de la vidéo…');
      const light = await compressVideo(file).catch(() => null);
      if (light) {
        try {
          const m2 = await videoMeta(light);
          URL.revokeObjectURL(m.url);
          m = m2;
          file = light;
        } catch (e) { /* on garde l'original */ }
      }
      draft.media = { type: 'video', src: m.url, poster: m.poster, duration: m.duration, name: file.name, file, edits: freshEdits() };
      toast('Vidéo de ' + m.duration + ' s — ouverture de l’éditeur');
      openEditor();
    } else if (file.type.startsWith('image/')) {
      const src = await readImage(file);
      draft.media = { type: 'image', src, name: file.name, edits: freshEdits() };
      toast('Photo ajoutée — ouverture de l’éditeur');
      openEditor();
    } else {
      toast('Format non pris en charge');
      return;
    }
    window.__uqRender?.();
  } catch (err) {
    toast(err.message === 'long' ? 'Vidéo trop longue · 90 s maximum' : 'Impossible de lire ce fichier');
  }
}

/* ------------------------------------------------------------------ */
/* Son de fond (étape 7)                                               */
/* ------------------------------------------------------------------ */
function attachAudioFile(file, isBed) {
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name || '')) {
    toast('Format audio non pris en charge');
    return;
  }
  const url = URL.createObjectURL(file);
  const a = new Audio();
  a.preload = 'metadata';
  a.onloadedmetadata = () => {
    const item = { name: file.name || 'Son', url, file, duration: Math.round(a.duration || 0) };
    if (isBed) draft.audioBed = item;
    else if (draft.media) { draft.media.edits.audio = item; toast('Son ajouté à la vidéo'); }
    else { draft.audioBed = item; toast('Son de fond ajouté'); }
    window.__uqRender?.();
  };
  a.onerror = () => { URL.revokeObjectURL(url); toast('Audio illisible'); };
  a.src = url;
}

/* ------------------------------------------------------------------ */
/* ÉDITEUR MÉDIA (style CapCut)                                        */
/* Ouvre un overlay plein écran par-dessus le studio.                  */
/* ------------------------------------------------------------------ */

let ed = null; // session d'édition courante

function ensureEdits() {
  if (!draft.media.edits) draft.media.edits = freshEdits();
  return draft.media.edits;
}

function openEditor() {
  const m = draft.media;
  if (!m) return;
  if (!m.edits) m.edits = freshEdits();
  closeEditor();

  ed = { mode: 'move', cropStart: null, cropRect: null, pointers: new Map(), sel: null };

  const ov = document.createElement('div');
  ov.className = 'ed-ov';
  ov.id = 'ed-ov';
  ov.innerHTML =
    '<div class="ed-top">' +
      '<button class="iconbtn" data-ed-close aria-label="Fermer">' + icon('close') + '</button>' +
      '<div style="flex:1;text-align:center"><b style="font-size:14px">Éditeur</b>' +
      '<div class="tiny">' + (m.type === 'video' ? 'Vidéo ' + m.duration + ' s' : 'Photo') + ' · 90 s max</div></div>' +
      '<span style="width:38px"></span>' +
    '</div>' +
    '<div class="ed-stage" id="ed-stage"></div>' +
    '<div class="ed-panel" id="ed-panel"></div>' +
    '<div class="ed-tools" id="ed-tools"></div>' +
    '<div class="ed-foot">' +
      '<button class="btn ghost" data-ed-cancel>Annuler</button>' +
      '<button class="btn" data-ed-apply>Appliquer' + icon('check') + '</button>' +
    '</div>';

  document.body.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('on'));

  buildStage(ov);
  buildTools(ov);
  buildPanel(ov, 'main');

  ov.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ed-close],[data-ed-cancel],[data-ed-apply],[data-tool],[data-panel],[data-fx],[data-anim],[data-act]');
    if (!t) return;
    if (t.hasAttribute('data-ed-close') || t.hasAttribute('data-ed-cancel')) closeEditor();
    else if (t.hasAttribute('data-ed-apply')) applyEditor(ov);
    else if (t.hasAttribute('data-tool')) { ed.mode = t.dataset.tool; buildTools(ov); buildPanel(ov, ed.mode); }
    else if (t.hasAttribute('data-panel')) { buildPanel(ov, t.dataset.panel); }
    else if (t.hasAttribute('data-fx')) { m.edits.filter = t.dataset.fx; paintStage(ov); buildPanel(ov, 'filters'); }
    else if (t.hasAttribute('data-anim')) { handleAnimPick(ov, t.dataset.anim); }
    else if (t.hasAttribute('data-act')) handleEditorAction(ov, t.dataset.act);
  });

  /* Inputs fichier de l'éditeur (son, PiP). */
  ov.querySelector('#ed-audio')?.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) pickEditorAudio(f);
  });
  ov.querySelector('#ed-pip')?.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) pickPip(f);
  });

  bindStageGestures(ov);
  applySpeedVolume(ov);
}

function closeEditor() {
  const ov = qs('#ed-ov');
  if (ov) { ov.classList.remove('on'); setTimeout(() => ov.remove(), 180); }
  ed = null;
}

/* ---- scène : média + calques ---- */
function buildStage(ov) {
  const stage = qs('#ed-stage', ov);
  const m = draft.media;
  const e = m.edits;
  const filterCss = FILTERS.find((f) => f.id === (e.filter || ''))?.css || '';

  const base = m.type === 'image'
    ? '<img id="ed-base" class="ed-base" src="' + m.src + '" alt="" draggable="false" style="filter:' + filterCss + '"/>'
    : '<video id="ed-base" class="ed-base" src="' + m.src + '" poster="' + (m.poster || '') + '" muted playsinline autoplay loop ' +
      'style="filter:' + filterCss + '"></video>';

  stage.innerHTML =
    '<div class="ed-canvas" id="ed-canvas">' + base + '</div>' +
    '<div class="ed-croplayer" id="ed-croplayer" hidden></div>' +
    '<div class="ed-textlayer" id="ed-textlayer"></div>' +
    '<div class="ed-piplayer" id="ed-piplayer"></div>';

  paintStage(ov);
}

function paintStage(ov) {
  const m = draft.media;
  const e = m.edits;
  const canvas = qs('#ed-canvas', ov);
  const txtLayer = qs('#ed-textlayer', ov);
  const pipLayer = qs('#ed-piplayer', ov);
  if (!canvas) return;

  /* filtre */
  const base = qs('#ed-base', ov);
  const css = FILTERS.find((f) => f.id === (e.filter || ''))?.css || '';
  if (base) base.style.filter = css;

  /* rotation / flip sur le conteneur */
  canvas.style.transform =
    'rotate(' + (e.rot || 0) + 'deg)' + (e.flip ? ' scaleX(-1)' : '');

  /* textes */
  txtLayer.innerHTML = (e.texts || []).map((t, i) =>
    '<div class="ed-text" data-lid="t' + i + '" style="left:' + t.x + '%;top:' + t.y + '%;' +
    'font-size:' + t.size + 'px;color:' + t.color + '">' + esc(t.text) + '</div>').join('');

  /* PiP */
  pipLayer.innerHTML = e.pip
    ? '<div class="ed-pip" id="ed-pip-el" data-lid="pip" style="left:' + e.pip.x + '%;top:' + e.pip.y + '%;' +
      'width:' + e.pip.w + '%;transform:translate(-50%,-50%) rotate(' + (e.pip.rot || 0) + 'deg)">' +
      (e.pip.type === 'video'
        ? '<video src="' + e.pip.src + '" poster="' + (e.pip.poster || '') + '" muted playsinline loop autoplay></video>'
        : '<img src="' + e.pip.src + '" alt=""/>') +
      '<div class="ed-pip-tools"><button data-act="pip-rot" title="Pivoter">⟳</button>' +
      '<button data-act="pip-del" title="Supprimer">✕</button></div></div>'
    : '';

  /* animation d'entrée sur le média de base */
  const animIn = ANIMS.find((a) => a.id === (e.animIn || ''));
  canvas.classList.remove('anim-fade', 'anim-zoom', 'anim-slide');
  if (animIn && animIn.id) canvas.classList.add('anim-' + animIn.id);
}

function applySpeedVolume(ov) {
  const m = draft.media;
  if (!m) return;
  const v = qs('#ed-base', ov);
  if (v) {
    v.playbackRate = m.edits.speed || 1;
    v.volume = m.edits.volume != null ? m.edits.volume : 1;
  }
  const au = m.edits.audio;
  if (au && au._el) { au._el.playbackRate = m.edits.speed || 1; au._el.volume = m.edits.volume != null ? m.edits.volume : 1; }
}

/* ---- barre d'outils façon CapCut : petites icônes ---- */
function buildTools(ov) {
  const tools = qs('#ed-tools', ov);
  const active = ed.mode;
  const T = [
    ['move', '✥', 'Déplacer'],
    ['crop', '⬚', 'Recadrer'],
    ['text', 'T', 'Texte'],
    ['pip', '🖼', 'Superposer'],
    ['audio', '🎵', 'Son'],
    ['fx', '◐', 'Filtres'],
    ['anim', '✦', 'Animation'],
    ['speed', '⏩', 'Vitesse']
  ];
  tools.innerHTML = T.map(([id, g, label]) =>
    '<button class="ed-tool ' + (active === id ? 'on' : '') + '" data-tool="' + id + '" title="' + label + '">' +
    '<span>' + g + '</span><em>' + label + '</em></button>').join('');
}

/* ---- panneau contextuel sous la barre ---- */
function buildPanel(ov, mode) {
  const p = qs('#ed-panel', ov);
  const m = draft.media;
  const e = m.edits;
  if (mode === 'main' || !mode) {
    p.innerHTML = '<div class="ed-hint">Choisis un outil en bas · glisse les calques avec le doigt</div>';
    return;
  }
  if (mode === 'move') { p.innerHTML = '<div class="ed-hint">Glisse un texte ou la superposition pour le placer. Pince pour agrandir.</div>'; return; }
  if (mode === 'crop') {
    p.innerHTML = '<div class="ed-hint">Glisse sur l’image pour dessiner le cadre, puis « Appliquer ».</div>' +
      '<div class="ed-row"><button class="btn sm ghost" data-act="crop-apply">Valider le recadrage</button>' +
      '<button class="btn sm ghost" data-act="crop-reset">Tout l’image</button></div>';
    return;
  }
  if (mode === 'text') {
    p.innerHTML = '<div class="ed-row"><input class="inp" id="ed-text-in" maxlength="60" placeholder="Ton texte…"/>' +
      '<button class="btn sm" data-act="text-add">Ajouter</button></div>' +
      '<div class="ed-colors">' + ['#ffffff', '#000000', '#ffd166', '#06d6a0', '#ef476f', '#118ab2'].map((c) =>
        '<button class="ed-color" data-color="' + c + '" style="background:' + c + '"></button>').join('') + '</div>' +
      '<div class="ed-hint">Touchez un texte pour le sélectionner, glisse pour le déplacer.</div>';
    const inp = qs('#ed-text-in', ov);
    inp?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { addTextLayer(ov, inp.value); } });
    p.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
      ed.selColor = b.dataset.color;
      if (ed.sel != null && e.texts[ed.sel]) { e.texts[ed.sel].color = ed.selColor; paintStage(ov); }
    }));
    return;
  }
  if (mode === 'pip') {
    p.innerHTML = '<div class="ed-hint">Ajoute une photo ou une courte vidéo par-dessus le média.</div>' +
      '<div class="ed-row"><label class="btn sm ghost" for="ed-pip" style="flex:1;text-align:center">🖼 Photo / vidéo</label>' +
      '<input id="ed-pip" type="file" accept="image/*,video/*" hidden/></div>' +
      (e.pip ? '<div class="ed-row"><button class="btn sm ghost" data-act="pip-rot">⟳ Pivoter</button>' +
        '<button class="btn sm ghost" data-act="pip-big">Agrandir</button>' +
        '<button class="btn sm ghost" data-act="pip-del" style="color:#fb7185">✕ Retirer</button></div>' : '');
    return;
  }
  if (mode === 'audio') {
    const hasVid = m.type === 'video';
    p.innerHTML =
      '<div class="ed-hint">Son de la vidéo : volume et vitesse. « Extraire » récupère la piste audio seule.</div>' +
      '<div class="ed-slider"><label>Volume</label><input type="range" id="ed-vol" min="0" max="100" value="' + Math.round((e.volume != null ? e.volume : 1) * 100) + '"/></div>' +
      '<div class="ed-slider"><label>Vitesse</label><input type="range" id="ed-speed" min="25" max="200" value="' + Math.round((e.speed || 1) * 100) + '"/></div>' +
      '<div class="ed-row">' +
        '<label class="btn sm ghost" for="ed-audio" style="flex:1;text-align:center">🎵 Fichier audio</label>' +
        '<input id="ed-audio" type="file" accept="audio/*" hidden/>' +
        '<button class="btn sm ghost" data-act="audio-record" style="flex:1">⏺ Enregistrer</button>' +
      '</div>' +
      (hasVid ? '<div class="ed-row"><button class="btn sm ghost" data-act="audio-extract" style="flex:1">⇩ Extraire le son de la vidéo</button>' +
        '<button class="btn sm ghost" data-act="audio-denoise" style="flex:1">🧹 Réduire le bruit</button></div>' : '') +
      (e.audio ? '<div class="ed-hint" style="margin-top:8px">🎵 ' + esc(e.audio.name) +
        (e.noiseReduced ? ' · bruit réduit' : '') + '</div>' : '');
    const vol = qs('#ed-vol', ov);
    vol?.addEventListener('input', () => { e.volume = vol.value / 100; applySpeedVolume(ov); });
    const spd = qs('#ed-speed', ov);
    spd?.addEventListener('input', () => { e.speed = spd.value / 100; applySpeedVolume(ov); });
    return;
  }
  if (mode === 'fx') {
    p.innerHTML = '<div class="ed-hint">Filtre appliqué à la vidéo/photo :</div><div class="ed-fxrow">' +
      FILTERS.map((f) => '<button class="ed-fx ' + ((e.filter || '') === f.id ? 'on' : '') + '" data-fx="' + f.id + '">' +
        '<span class="ed-fxprev" style="background-image:linear-gradient(135deg,#7c5cff33,#ff5c8a33)"></span>' + f.label + '</button>').join('') +
      '</div>';
    return;
  }
  if (mode === 'anim') {
    p.innerHTML = '<div class="ed-hint">Animation de début :</div><div class="ed-fxrow">' +
      ANIMS.map((a) => '<button class="ed-fx ' + ((e.animIn || '') === a.id ? 'on' : '') + '" data-anim="in:' + a.id + '">' + a.label + '</button>').join('') +
      '</div><div class="ed-hint" style="margin-top:8px">Animation de fin :</div><div class="ed-fxrow">' +
      ANIMS.map((a) => '<button class="ed-fx ' + ((e.animOut || '') === a.id ? 'on' : '') + '" data-anim="out:' + a.id + '">' + a.label + '</button>').join('') +
      '</div>';
    return;
  }
  if (mode === 'speed') {
    p.innerHTML = '<div class="ed-hint">Vitesse de lecture (aperçu instantané ; le rendu final se fait côté serveur).</div>' +
      '<div class="ed-row"><input type="range" id="ed-speed2" min="25" max="400" value="' + Math.round((e.speed || 1) * 100) + '" style="flex:1"/>' +
      '<b id="ed-speed-v">' + (e.speed || 1).toFixed(2).replace('.', ',') + '×</b></div>';
    const s2 = qs('#ed-speed2', ov);
    s2?.addEventListener('input', () => {
      e.speed = s2.value / 100;
      const lbl = qs('#ed-speed-v', ov);
      if (lbl) lbl.textContent = e.speed.toFixed(2).replace('.', ',') + '×';
      applySpeedVolume(ov);
    });
    return;
  }
  p.innerHTML = '';
}

function handleAnimPick(ov, spec) {
  const [which, id] = spec.split(':');
  const e = draft.media.edits;
  if (which === 'in') e.animIn = id;
  else e.animOut = id;
  paintStage(ov);
  buildPanel(ov, 'anim');
}

function handleEditorAction(ov, act) {
  const m = draft.media;
  const e = m.edits;
  if (act === 'text-add') {
    const inp = qs('#ed-text-in', ov);
    addTextLayer(ov, inp ? inp.value : '');
    return;
  }
  if (act === 'crop-apply') { applyCrop(ov); return; }
  if (act === 'crop-reset') { e.crop = null; ed.cropRect = null; paintStage(ov); const c = qs('#ed-croplayer', ov); if (c) c.hidden = true; return; }
  if (act === 'pip-rot') { if (e.pip) { e.pip.rot = ((e.pip.rot || 0) + 15) % 360; paintStage(ov); } return; }
  if (act === 'pip-big') { if (e.pip) { e.pip.w = Math.min(80, (e.pip.w || 30) + 10); paintStage(ov); } return; }
  if (act === 'pip-del') { e.pip = null; ed.sel = null; paintStage(ov); buildPanel(ov, 'pip'); return; }
  if (act === 'audio-record') { recordSound(ov); return; }
  if (act === 'audio-extract') { extractVideoAudio(ov); return; }
  if (act === 'audio-denoise') { denoiseAudio(ov); return; }
}

function addTextLayer(ov, text) {
  text = String(text || '').trim();
  if (!text) { toast('Écris un texte d’abord'); return; }
  const rt = refusTexte(text);
  if (rt) { toast(rt); return; }
  const e = draft.media.edits;
  const n = (e.texts || []).length;
  e.texts = e.texts || [];
  e.texts.push({ text, x: 50, y: 50 - n * 6, size: 34, color: ed.selColor || '#ffffff' });
  ed.sel = e.texts.length - 1;
  paintStage(ov);
  ed.mode = 'move';
  buildTools(ov); buildPanel(ov, 'move');
}

/* ---- fichiers : audio & PiP ---- */
function pickEditorAudio(file) {
  const m = draft.media;
  const url = URL.createObjectURL(file);
  const a = new Audio();
  a.preload = 'metadata';
  a.onloadedmetadata = () => {
    m.edits.audio = { name: file.name || 'Son', url, file, duration: Math.round(a.duration || 0), _el: a };
    a.loop = true;
    a.play().catch(() => {});
    toast('Son ajouté · volume/vitesse réglables');
    buildPanel(ovPanel(), 'audio');
    window.__uqRender?.();
  };
  a.onerror = () => { URL.revokeObjectURL(url); toast('Audio illisible'); };
  a.src = url;
}

function ovPanel() { return qs('#ed-ov'); }

function pickPip(file) {
  const isVid = file.type.startsWith('video/');
  const url = URL.createObjectURL(file);
  const apply = (extra) => {
    draft.media.edits.pip = {
      type: isVid ? 'video' : 'image', src: url, x: 50, y: 50, w: 30, rot: 0,
      poster: extra && extra.poster, duration: extra && extra.duration
    };
    if (isVid && extra && extra.duration > 90.5) toast('PIP limité à 90 s aussi');
    paintStage(qs('#ed-ov'));
    buildPanel(qs('#ed-ov'), 'pip');
  };
  if (isVid) {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    v.onloadedmetadata = () => {
      const poster = document.createElement('canvas');
      poster.width = 160; poster.height = 90;
      try { poster.getContext('2d').drawImage(v, 0, 0, 160, 90); } catch (e) {}
      apply({ poster: poster.toDataURL('image/jpeg', 0.6), duration: v.duration });
    };
    v.onerror = () => { URL.revokeObjectURL(url); toast('Vidéo illisible'); };
    v.src = url;
  } else {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      const s = Math.min(1, 200 / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * s));
      c.height = Math.max(1, Math.round(img.height * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      apply({ poster: c.toDataURL('image/jpeg', 0.6) });
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('Image illisible'); };
    img.src = url;
  }
}

/* ---- gestes : glisser / pincer / pivoter sur les calques ---- */
function bindStageGestures(ov) {
  const stage = qs('#ed-stage', ov);
  if (!stage) return;
  const toPct = (ev) => {
    const r = stage.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * 100, y: ((ev.clientY - r.top) / r.height) * 100 };
  };

  stage.addEventListener('pointerdown', (ev) => {
    const layer = ev.target.closest('[data-lid]');
    const pipTools = ev.target.closest('.ed-pip-tools button');
    if (pipTools) return; // les boutons PiP ont leur propre handler (click)
    if (!layer) {
      if (ed.mode === 'crop') startCrop(ev, toPct(ev));
      return;
    }
    const lid = layer.dataset.lid;
    ed.sel = lid === 'pip' ? 'pip' : parseInt(lid.slice(1), 10);
    const p = toPct(ev);
    if (lid === 'pip' && draft.media.edits.pip) {
      draft.media.edits.pip._ox = draft.media.edits.pip.x - p.x;
      draft.media.edits.pip._oy = draft.media.edits.pip.y - p.y;
    } else if (lid[0] === 't') {
      const t = draft.media.edits.texts[ed.sel];
      if (t) { t._ox = t.x - p.x; t._oy = t.y - p.y; }
    }
    ed.drag = { lid, id: ev.pointerId, last: p };
    try { stage.setPointerCapture(ev.pointerId); } catch (e) {}
  });

  stage.addEventListener('pointermove', (ev) => {
    if (ed.pinch && ed.pinch.has(ev.pointerId)) {
      ed.pinch.set(ev.pointerId, toPct(ev));
      applyPinch();
      return;
    }
    if (ed.drag && ev.pointerId === ed.drag.id) {
      const p = toPct(ev);
      ed.drag.last = p;
      moveLayer(p);
    }
    if (ed.cropStart) updateCropRect(toPct(ev));
  });

  const end = (ev) => {
    if (ed.drag && ev.pointerId === ed.drag.id) { ed.drag = null; }
    if (ed.pinch) { ed.pinch.delete(ev.pointerId); if (ed.pinch.size < 2) ed.pinch = null; }
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  /* deuxième doigt = pincer (zoom + rotation) sur le PiP */
  stage.addEventListener('pointerdown', (ev) => {
    if (!ed.drag || ev.pointerId === ed.drag.id || !draft.media.edits.pip) return;
    ed.pinch = new Map();
    ed.pinch.set(ed.drag.id, ed.drag.last || toPct(ev));
    ed.pinch.set(ev.pointerId, toPct(ev));
    ed.pinch.base = { w: draft.media.edits.pip.w, rot: draft.media.edits.pip.rot || 0 };
    ed.pinch.d0 = pinchMetrics(ed.pinch);
  });

  /* boutons outils PiP */
  stage.addEventListener('click', (ev) => {
    const b = ev.target.closest('.ed-pip-tools button');
    if (!b) return;
    const e = draft.media.edits;
    if (b.dataset.act === 'pip-rot' && e.pip) { e.pip.rot = ((e.pip.rot || 0) + 15) % 360; paintStage(ov); }
    if (b.dataset.act === 'pip-del') { e.pip = null; paintStage(ov); buildPanel(ov, 'pip'); }
  });
}

function moveLayer(p) {
  const e = draft.media.edits;
  if (ed.drag.lid === 'pip' && e.pip) {
    e.pip.x = clamp(p.x + (e.pip._ox || 0), 5, 95);
    e.pip.y = clamp(p.y + (e.pip._oy || 0), 5, 95);
  } else if (ed.drag.lid && ed.drag.lid[0] === 't') {
    const t = e.texts[ed.sel];
    if (t) { t.x = clamp(p.x + (t._ox || 0), 5, 95); t.y = clamp(p.y + (t._oy || 0), 5, 95); }
  }
  paintStage(qs('#ed-ov'));
}

function pinchMetrics(map) {
  const pts = Array.from(map.values());
  if (pts.length < 2) return { d: 1, a: 0 };
  const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
  return { d: Math.hypot(dx, dy), a: Math.atan2(dy, dx) };
}

function applyPinch() {
  const e = draft.media.edits;
  if (!e.pip || !ed.pinch || !ed.pinch.d0) return;
  const cur = pinchMetrics(ed.pinch);
  if (ed.pinch.d0.d > 0) {
    e.pip.w = clamp(ed.pinch.base.w * (cur.d / ed.pinch.d0.d), 10, 80);
    let dr = (cur.a - ed.pinch.d0.a) * 180 / Math.PI;
    e.pip.rot = (ed.pinch.base.rot + dr + 360) % 360;
  }
  paintStage(qs('#ed-ov'));
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---- recadrage ---- */
function startCrop(ev, p) {
  ed.cropStart = p;
  ed.cropRect = { x: p.x, y: p.y, w: 0, h: 0 };
  const c = qs('#ed-croplayer', qs('#ed-ov'));
  if (c) { c.hidden = false; c.style.left = p.x + '%'; c.style.top = p.y + '%'; c.style.width = '0'; c.style.height = '0'; }
}

function updateCropRect(p) {
  if (!ed.cropStart || !ed.cropRect) return;
  const x0 = ed.cropStart.x, y0 = ed.cropStart.y;
  ed.cropRect = {
    x: Math.min(x0, p.x), y: Math.min(y0, p.y),
    w: Math.abs(p.x - x0), h: Math.abs(p.y - y0)
  };
  const c = qs('#ed-croplayer', qs('#ed-ov'));
  if (c) {
    c.style.left = ed.cropRect.x + '%'; c.style.top = ed.cropRect.y + '%';
    c.style.width = ed.cropRect.w + '%'; c.style.height = ed.cropRect.h + '%';
  }
}

function applyCrop(ov) {
  const r = ed.cropRect;
  if (!r || r.w < 5 || r.h < 5) { toast('Dessine d’abord un cadre'); return; }
  /* On stocke le recadrage en fractions de l’image source ; la photo est
   * recuite immédiatement, la vidéo garde le cadre pour le rendu final. */
  draft.media.edits.crop = {
    x: r.x / 100, y: r.y / 100, w: r.w / 100, h: r.h / 100
  };
  ed.cropRect = null; ed.cropStart = null;
  const c = qs('#ed-croplayer', ov);
  if (c) c.hidden = true;
  if (draft.media.type === 'image') {
    bakeImageNow(ov, 'crop').then(() => { toast('Photo recadrée'); paintStage(ov); });
  } else {
    toast('Recadrage enregistré pour la vidéo');
    paintStage(ov);
  }
}

/* ---- enregistrement micro ---- */
let recStream = null;
let recChunks = [];
let recOrder = null;

async function recordSound(ov) {
  try {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recChunks = [];
    const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
    recOrder = new MediaRecorder(recStream, mime ? { mimeType: mime } : undefined);
    recOrder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
    recOrder.onstop = () => {
      try { recStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      recStream = null;
      const blob = new Blob(recChunks, { type: recOrder.mimeType || 'audio/webm' });
      const file = new File([blob], 'Enregistrement UQ', { type: blob.type });
      pickEditorAudio(file);
      toast('Enregistrement terminé');
    };
    recOrder.start();
    toast('● Enregistrement… touche « stop » pour finir');
    /* Le panneau audio passe en mode enregistrement. */
    buildPanel(ov, 'audio');
    const stopBtn = document.createElement('button');
    stopBtn.className = 'btn sm';
    stopBtn.style.cssText = 'flex:1;background:#ef476f;color:#fff';
    stopBtn.textContent = '■ Stop';
    stopBtn.onclick = () => { try { recOrder.stop(); } catch (e) {} stopBtn.remove(); };
    const row = qs('.ed-row', qs('#ed-panel', ov));
    if (row) row.appendChild(stopBtn);
  } catch (e) {
    toast('Micro inaccessible : ' + (e.message || 'autorise le micro'));
  }
}

/* ---- extraction audio de la vidéo ---- */
async function extractVideoAudio(ov) {
  const m = draft.media;
  toast('Extraction de la piste audio…');
  try {
    const resp = await fetch(m.src);
    const buf = await resp.arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const audio = await ctx.decodeAudioData(buf);
    /* Ré-encodage WAV mono 22 kHz pour rester léger. */
    const off = new OfflineAudioContext(1, Math.ceil(audio.duration * 22050), 22050);
    const bs = off.createBufferSource();
    bs.buffer = audio;
    const g = off.createGain();
    g.gain.value = 0.5; // downmix stéréo → mono + normalisation douce
    bs.connect(g); g.connect(off.destination);
    bs.start();
    const rendered = await off.startRendering();
    const wav = audioBufferToWav(rendered);
    const blob = new Blob([wav], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    m.edits.audio = {
      name: 'Son extrait · ' + Math.round(audio.duration) + ' s', url,
      duration: Math.round(audio.duration), _el: a, extracted: true
    };
    a.loop = true;
    a.play().catch(() => {});
    toast('Son extrait — vous pouvez le couper/réduire le bruit');
    buildPanel(ov, 'audio');
  } catch (e) {
    toast('Extraction impossible : ' + (e.message || 'piste audio absente'));
  }
}

/* encodeur WAV PCM 16 bits minimal */
function audioBufferToWav(buffer) {
  const numCh = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const len = buffer.length * numCh * 2;
  const ab = new ArrayBuffer(44 + len);
  const v = new DataView(ab);
  const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, 'RIFF'); v.setUint32(4, 36 + len, true); wstr(8, 'WAVE');
  wstr(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, numCh, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * numCh * 2, true); v.setUint16(32, numCh * 2, true);
  v.setUint16(34, 16, true); wstr(36, 'data'); v.setUint32(40, len, true);
  const chans = [];
  for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      off += 2;
    }
  }
  return ab;
}

/* ---- réduction de bruit (filtre passe-haut + compresseur) ---- */
async function denoiseAudio(ov) {
  const m = draft.media;
  if (!m.edits.audio && m.type !== 'video') { toast('Ajoute d’abord un son'); return; }
  toast('Réduction du bruit…');
  try {
    let buf;
    if (m.edits.audio && m.edits.audio.url) {
      const r = await fetch(m.edits.audio.url);
      buf = await r.arrayBuffer();
    } else {
      const r = await fetch(m.src);
      buf = await r.arrayBuffer();
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const audio = await ctx.decodeAudioData(buf.slice(0));
    const off = new OfflineAudioContext(audio.numberOfChannels, audio.length, audio.sampleRate);
    const src = off.createBufferSource();
    src.buffer = audio;
    const hp = off.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 120; // coupe le ronflement
    const comp = off.createDynamicsCompressor();
    comp.threshold.value = -30; comp.ratio.value = 8; // nappe le souffle
    src.connect(hp); hp.connect(comp); comp.connect(off.destination);
    src.start();
    const rendered = await off.startRendering();
    const wav = audioBufferToWav(rendered);
    const blob = new Blob([wav], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    const old = m.edits.audio;
    m.edits.audio = {
      name: (old ? old.name : 'Son') + ' · débruité', url,
      duration: old ? old.duration : Math.round(rendered.duration),
      _el: a, extracted: true, noiseReduced: true
    };
    m.edits.noiseReduced = true;
    a.loop = true; a.play().catch(() => {});
    applySpeedVolume(ov);
    toast('Bruit réduit');
    buildPanel(ov, 'audio');
  } catch (e) {
    toast('Réduction impossible : ' + (e.message || 'audio illisible'));
  }
}

/* ---- application des édits ---- */
/* mode 'full' : cuit tout et remet les calques à zéro.
 * mode 'crop' : ne cuit que le recadrage (les autres calques restent éditables). */
async function bakeImageNow(ov, mode = 'full') {
  const m = draft.media;
  const e = m.edits;
  const onlyCrop = mode === 'crop';
  try {
    const img = await loadImage(m.src);
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (e.crop) {
      sx = e.crop.x * img.width; sy = e.crop.y * img.height;
      sw = e.crop.w * img.width; sh = e.crop.h * img.height;
    }
    const rot = onlyCrop ? 0 : (((e.rot || 0) % 360 + 360) % 360);
    const swap = rot === 90 || rot === 270;
    const c = document.createElement('canvas');
    c.width = Math.min(1920, Math.max(1, Math.round(swap ? sh : sw)));
    c.height = Math.min(1920, Math.max(1, Math.round(swap ? sw : sh)));
    const ctx = c.getContext('2d');
    const fcss = onlyCrop ? '' : (FILTERS.find((f) => f.id === (e.filter || ''))?.css || '');
    if (fcss) ctx.filter = fcss;
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    if (!onlyCrop && e.flip) ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, -c.width / 2, -c.height / 2, c.width, c.height);
    ctx.restore();
    ctx.filter = 'none';
    if (!onlyCrop) {
      /* textes */
      (e.texts || []).forEach((t) => {
        ctx.font = '800 ' + Math.round(c.height * 0.055) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = t.color || '#fff';
        ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3;
        const x = (t.x / 100) * c.width, y = (t.y / 100) * c.height;
        ctx.strokeText(t.text, x, y); ctx.fillText(t.text, x, y);
      });
      /* PiP image (la vidéo PiP est figurée par son poster) */
      const pipSrc = e.pip && (e.pip.type === 'image' ? e.pip.src : e.pip.poster);
      if (e.pip && pipSrc) {
        const pimg = await loadImage(pipSrc);
        const pw = (e.pip.w / 100) * c.width;
        const ph = pw * (pimg.height / pimg.width);
        const px = (e.pip.x / 100) * c.width, py = (e.pip.y / 100) * c.height;
        ctx.save();
        ctx.translate(px, py); ctx.rotate(((e.pip.rot || 0) * Math.PI) / 180);
        ctx.drawImage(pimg, -pw / 2, -ph / 2, pw, ph);
        ctx.restore();
      }
    }
    m.src = c.toDataURL('image/jpeg', 0.9);
    /* les calques sont cuits : on les retire pour ne pas doubler à l'affichage */
    e.crop = null;
    if (!onlyCrop) { e.texts = []; e.pip = null; e.rot = 0; e.flip = false; e.filter = ''; }
  } catch (err) { /* on garde l'original */ }
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

async function applyEditor(ov) {
  const m = draft.media;
  const e = m.edits;
  /* image : tout est cuit dans le canvas (sauf le son, gardé à part) */
  if (m.type === 'image') await bakeImageNow(ov);
  else {
    /* vidéo : on cuit les calques + filtre sur l'affiche (poster) ;
     * le fichier vidéo garde ses métadonnées d'édition pour le lecteur. */
    try {
      const poster = await bakePoster(m.poster, e);
      if (poster) m.poster = poster;
    } catch (err) {}
    e._applied = true;
  }
  closeEditor();
  window.__uqRender?.();
  toast('Édition appliquée');
}

async function bakePoster(posterSrc, e) {
  if (!posterSrc) return null;
  try {
    const img = await loadImage(posterSrc);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    const fcss = FILTERS.find((f) => f.id === (e.filter || ''))?.css || '';
    if (fcss) ctx.filter = fcss;
    ctx.drawImage(img, 0, 0);
    ctx.filter = 'none';
    /* Seul le filtre est cuit dans l'affiche : textes/PiP restent des
     * calques DOM (le lecteur les rejoue sans les doubler). */
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return null; }
}

/* ------------------------------------------------------------------ */
/* Publication : code PIN → local d'abord → synchro fond            */
/* ------------------------------------------------------------------ */

function requestPublish() {
  capture(document.querySelector('.studio') || document);
  const rt = refusTexte(draft.title, draft.sub, draft.desc);
  if (rt) { toast(rt); return; }
  if (!draft.title.trim()) { toast('Ajoute un titre'); return; }
  if (!draft.promo && !(Number(draft.price) > 0)) { toast('Ajoute un prix ou passe en promotion'); return; }
  askPublishPin((ok) => { if (ok) void publish(); });
}

function askPublishPin(cb) {
  let code = '';
  const m = sheet({
    title: 'Code de publication',
    lead: 'Saisis ton code PIN pour publier. 4 à 6 chiffres.',
    body:
      '<div class="pindots" id="pd"><span class="pindot"></span><span class="pindot"></span><span class="pindot"></span><span class="pindot"></span><span class="pindot"></span><span class="pindot"></span></div>' +
      '<div class="keypad" id="pk">' +
      ['1','2','3','4','5','6','7','8','9','','0','del'].map((k) =>
        k === '' ? '<span></span>' : '<button class="key" data-k="' + k + '">' + (k === 'del' ? '⌫' : k) + '</button>').join('') +
      '</div>',
    actions: '<button class="btn ghost" style="width:100%" data-cancel>Annuler</button>'
  });
  const card = m.card || m;
  const dots = card.querySelectorAll('#pd .pindot');
  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < code.length));
  const shake = () => {
    const w = card.querySelector('.sheet') || card;
    w.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(0)' }], { duration: 240 });
  };
  card.querySelector('#pk').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const k = b.dataset.k;
    if (k === 'del') { code = code.slice(0, -1); paint(); return; }
    if (code.length >= 6) return;
    code += k;
    paint();
    if (code.length >= 4) {
      const ok = await verifyPublishPin(code);
      if (ok) { m.close(); cb(true); }
      else { toast('Code incorrect'); code = ''; paint(); shake(); }
    }
  });
  card.querySelector('[data-cancel]')?.addEventListener('click', () => { m.close(); cb(false); });
}

async function verifyPublishPin(code) {
  /* En ligne : le serveur vérifie le vrai PIN du compte. Hors ligne :
   * repli sur le code local du coffre. */
  if (!navigator.onLine) return pinOk(code);
  try {
    const uq = localStorage.getItem('uq_number') || '';
    const r = await pinVerify(uq, code);
    if (r && (r.valid === true || r.pin_configured === false)) return true;
    return false;
  } catch {
    return pinOk(code);
  }
}

/* Refus définitif du serveur (4xx) : inutile de réessayer.
 * 408 (délai) et 429 (trop de requêtes) restent temporaires. */
function refusDefinitif(e) {
  const s = e && e.status;
  return !!(s >= 400 && s < 500 && s !== 408 && s !== 429);
}
function messageRefus(e) {
  if (e && e.status === 413) return 'Vidéo ou son trop lourd pour le serveur · raccourcis la vidéo puis réessaie';
  return 'Publication refusée : ' + ((e && e.message) || 'erreur serveur');
}

async function publish() {
  const edits = draft.media && draft.media.edits ? draft.media.edits : null;

  /* ---- 1. Charge utile d'abord : média absent ou trop lourd = arrêt
   * net, rien n'est publié. ---- */
  const publishedAt = Date.now();
  let payload;
  try {
    payload = await buildPayload(publishedAt);
  } catch (e) {
    toast(e.message || 'Média impossible à envoyer');
    return;
  }

  /* ---- 2. Serveur si en ligne. Un refus définitif (4xx, ex. 413
   * média trop lourd pour l'ancienne limite) affiche une erreur claire,
   * ne crée aucune annonce locale et n'ajoute rien à la file. ---- */
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  let itemId = null;
  let published = false;
  if (online) {
    try {
      const { zandoItemCreate, zandoItemPublish } = await import('../core/api.js?v=9');
      const created = await zandoItemCreate(payload);
      itemId = (created && (created.item_id || created.id)) || null;
      if (itemId) {
        try { await zandoItemPublish(itemId); published = true; }
        catch { /* publication seule : reprise par la file */ }
      }
    } catch (e) {
      if (refusDefinitif(e)) { toast(messageRefus(e)); return; }
      /* réseau ou 5xx : l'annonce part en file d'attente */
    }
  }
  const synced = !!(itemId && published);

  /* ---- 3. Annonce locale (données sérialisables uniquement) ---- */
  const id = 'L-' + Date.now().toString().slice(-6);
  const cleanEdits = edits ? {
    ...edits,
    texts: (edits.texts || []).map((t) => ({ ...t })),
    pip: edits.pip ? { ...edits.pip } : null,
    audio: edits.audio ? { name: edits.audio.name, url: edits.audio.url, duration: edits.audio.duration, extracted: edits.audio.extracted, noiseReduced: edits.audio.noiseReduced } : null
  } : null;
  const mediaObj = draft.media
    ? (draft.media.type === 'video'
      ? { type: 'video', src: draft.media.src, poster: draft.media.poster, duration: draft.media.duration, edits: cleanEdits }
      : { type: 'image', src: draft.media.src, edits: cleanEdits })
    : null;
  const bed = draft.audioBed;
  const item = {
    id, remoteId: itemId, emoji: draft.emoji, title: draft.title.trim(),
    price: draft.promo ? 0 : (Number(draft.price) || 0), promo: draft.promo,
    cat: draft.cat, sub: draft.sub, seller: 'moi', mine: true, kind: draft.type,
    place: draft.place, distance: 0, online: true,
    desc: draft.desc.trim(),
    gradient: GRADS[Math.floor(Math.random() * GRADS.length)],
    rating: 5, likes: 0, views: 1,
    media: mediaObj,
    audioBed: bed ? { name: bed.name, url: bed.url, duration: bed.duration } : null,
    /* 'pending' = envoi/synchro en cours ; 'done' = confirmée par le
     * serveur ; 'failed' = refusée ou abandonnée après TTL. */
    sync: synced ? 'done' : 'pending'
  };
  /* Cycle de vie : 48 h de présence dans le flux, calculées à la lecture. */
  ensureLifecycle(item, publishedAt);
  item.publishedAt = publishedAt;
  item.expiresAt = publishedAt + PUBLISH_WINDOW_MS;
  item.status = 'active';
  addListing(item);
  state.notifs.unshift({
    id: 'n' + Date.now(), kind: 'sys',
    title: (synced ? 'Annonce publiée : ' : 'Annonce enregistrée : ') + item.title,
    meta: synced ? 'UQ · visible dans le flux' : 'Envoi au serveur en attente',
    when: 'à l’instant', unread: true, route: '/listing/' + id
  });

  /* ---- 4. File d'attente : publication seule si l'annonce existe déjà
   * côté serveur, sinon l'annonce complète. ---- */
  if (!synced) {
    state.outbox = state.outbox || [];
    state.outbox.push(itemId
      ? { remoteId: itemId, localId: id, ts: Date.now() }
      : { payload, localId: id, ts: Date.now() });
  }
  save();

  /* la position déclarée rejoint la mini ville UQ */
  if (synced && draft.geo) {
    try {
      const uq = localStorage.getItem('uq_number') || '';
      await positionsSync([{ uq, latitude: draft.geo.lat, longitude: draft.geo.lon, precision_m: draft.geo.acc || 0 }]);
      await presenceUpdate(draft.geo.lat, draft.geo.lon).catch(() => {});
    } catch {}
  }

  step = 1;
  draft = fresh();
  if (synced) toast('Publié · ton annonce est dans le flux');
  else toast(itemId ? 'Annonce enregistrée · publication en attente' : 'Annonce enregistrée · envoi au serveur en attente');
  go('/feed');
}

/* Convertit un fichier choisi dans l'appareil en data:URL envoyable au
 * serveur. Un blob: local n'est pas lisible par le serveur : avant, la
 * vidéo n'était envoyée que par son affiche et le son jamais. Le type
 * MIME vient du fichier lui-même. */
async function blobToDataUrl(blob, typeRepli) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const bloc = 0x8000;
  for (let i = 0; i < bytes.length; i += bloc) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + bloc));
  }
  return 'data:' + (blob.type || typeRepli || 'application/octet-stream') + ';base64,' + btoa(bin);
}
async function mediaToDataUrl(source, typeRepli) {
  if (!source) return '';
  if (typeof source === 'string') {
    if (source.startsWith('data:')) return source;
    if (source.startsWith('blob:')) {
      const r = await fetch(source);
      if (!r.ok) throw new Error('Média local illisible');
      return blobToDataUrl(await r.blob(), typeRepli);
    }
    return source; /* adresse distante déjà envoyable */
  }
  if (source instanceof Blob) return blobToDataUrl(source, typeRepli);
  return '';
}

/* Plafond client sous la limite serveur (20 Mo JSON), marge comprise. */
const ENVOI_MAX_CHARS = 15500000;

async function buildPayload(publishedAt = Date.now()) {
  const isService = draft.type === 'service';
  const edits = draft.media && draft.media.edits ? draft.media.edits : null;
  /* Média envoyable : la vraie vidéo, pas seulement son affiche, et le
   * son ajouté (éditeur ou fond). Le serveur garde les entrées telles
   * quelles dans media_urls et le flux les rejoue (remote.js). */
  const entries = [];
  if (draft.media) {
    if (draft.media.type === 'video') {
      const src = await mediaToDataUrl(draft.media.file || draft.media.src, 'video/webm');
      if (src) entries.push({ type: 'video', src, poster: draft.media.poster || '', duration: draft.media.duration || 0 });
    } else {
      const src = await mediaToDataUrl(draft.media.src, 'image/jpeg');
      if (src) entries.push({ type: 'image', src });
    }
  }
  const chosenAudio = (edits && edits.audio) || draft.audioBed;
  if (chosenAudio) {
    const src = await mediaToDataUrl(chosenAudio.file || chosenAudio.url, 'audio/mpeg');
    if (src) entries.push({ type: 'audio', src, name: chosenAudio.name || 'Son' });
  }

  /* État/durée/éditorial rejoignent la description pour rester visibles. */
  const extras = [
    !isService && draft.condition ? 'État : ' + draft.condition : '',
    isService && draft.duration ? 'Durée : ' + draft.duration : '',
    draft.place ? 'Zone : ' + draft.place : '',
    draft.promo ? 'Publication promotionnelle' : '',
    edits && (edits.filter || edits.speed !== 1 || edits.animIn || edits.animOut)
      ? 'Montage : ' + [edits.filter, edits.speed !== 1 ? edits.speed + '×' : '', edits.animIn ? 'intro ' + edits.animIn : '', edits.animOut ? 'outro ' + edits.animOut : ''].filter(Boolean).join(', ')
      : ''
  ].filter(Boolean).join(' · ');
  const description = [draft.desc.trim(), extras].filter(Boolean).join('\n');

  /* price_borb = entier BORB exigé par le backend (produit/service) ;
   * on convertit le prix USD saisi au taux live du nœud BORB.
   * Sans prix (promo/gratuit) → type 'solo' qui autorise price_borb = 0. */
  const usdPrice = draft.promo ? 0 : (Number(draft.price) || 0);
  let priceBorb = 0;
  if (usdPrice > 0) {
    /* Taux BORB : d'abord le nœud (/taux/live), sinon borb_usd publié
     * par le moteur /api/rates/live — jamais de taux inventé. */
    let taux = 0;
    try {
      const t = await borbNodeTaux();
      taux = Number(t && t.taux_usd) || 0;
    } catch { /* nœud injoignable */ }
    if (!(taux > 0)) {
      try {
        const d = await ratesLiveCached();
        taux = Number(d && (d.borb_usd || d.borbUsd)) || 0;
      } catch { /* moteur injoignable */ }
    }
    priceBorb = taux > 0 ? Math.max(1, Math.round(usdPrice / taux)) : Math.max(1, Math.round(usdPrice));
  }
  const typeServeur = (isService ? 'service' : 'produit');

  const payload = {
    type: usdPrice > 0 ? typeServeur : 'solo',
    title: draft.title.trim(),
    subtitle: draft.sub || '',
    description,
    price_usd: usdPrice,
    price_borb: priceBorb,
    category: draft.cat || 'general',
    media_urls: JSON.stringify(entries),
    /* Fenêtre du flux : publiée maintenant, visible 48 h (lifecycle.js). */
    published_at: new Date(publishedAt).toISOString(),
    expires_at: new Date(publishedAt + PUBLISH_WINDOW_MS).toISOString(),
    commission_enabled: false,
    commission_rate: 0,
    latitude: draft.geo ? draft.geo.lat : undefined,
    longitude: draft.geo ? draft.geo.lon : undefined,
    type_produit: isService ? 'service' : 'physique'
  };
  if (JSON.stringify(payload).length > ENVOI_MAX_CHARS) {
    throw new Error('Vidéo ou son trop lourd à envoyer · raccourcis la vidéo ou choisis un son plus court');
  }
  return payload;
}
