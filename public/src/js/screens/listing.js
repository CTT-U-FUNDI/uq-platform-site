import { state, toggleLike, save } from '../core/store.js?v=2';
import { LISTINGS } from '../data/seed.js';
import { findListing, refresh } from '../core/remote.js';
import { zandoItemInteract, zandoItemInteractions } from '../core/api.js?v=9';
import { icon, esc, stars, qs, compact, usd, slug } from '../core/dom.js?v=4';
import { go, back } from '../core/router.js';
import { toast, sheet } from '../ui/kit.js';
import { shareNatif } from '../core/native.js';
import { sellerRow } from '../ui/cards.js';
import { enregistrer, recherche, blobMedia } from '../core/uq-cache.js';
import { markSold } from '../core/lifecycle.js';

export function render(ctx) {
  /* Repeint une fois le cache distant arrivé — un lien /listing/{id}
   * direct doit trouver l'annonce même si elle n'était pas en cache. */
  if (!render._asked) { render._asked = true; void refresh().then(() => window.__uqRender?.()).catch(() => {}); }
  const item = findListing(ctx.params.get('id')) || LISTINGS.find((l) => l.id === ctx.params.get('id'));
  if (!item) return '<div class="screen"><div class="empty"><span class="e">🔎</span>Annonce introuvable.<br/><br/><button class="btn" data-back>Retour</button></div></div>';
  const liked = !!state.likes[item.id];
  return (
    '<div class="screen" style="padding-bottom:120px">' +
      '<div class="hero" style="height:250px;flex:none;--g1:' + item.gradient[0] + ';--g2:' + item.gradient[1] + '">' +
        '<div class="hero-grid"></div>' +
        (item.media && (item.media.src || item.media.poster)
          ? (item.media.type === 'video' && item.media.src
            ? '<video class="hero-photo" src="' + item.media.src + '" poster="' + (item.media.poster || '') + '" muted playsinline loop autoplay controls></video>'
            : '<img class="hero-photo" src="' + (item.media.src || item.media.poster) + '" alt=""/>')
          : '<span class="hero-emoji" style="font-size:104px">' + item.emoji + '</span>') +
        '<div style="position:absolute;top:14px;left:12px;right:12px;display:flex;gap:8px;z-index:5">' +
          '<button class="tbtn" data-back aria-label="Retour">' + icon('back') + '</button><div style="flex:1"></div>' +
          '<button class="tbtn" data-like2 aria-label="J’aime">' + icon('heart') + '</button>' +
          '<button class="tbtn" data-share aria-label="Partager">' + icon('share') + '</button>' +
        '</div>' +
        '<span class="badge" style="top:auto;bottom:16px">' + icon('pin') + esc(item.place) + ' · ' + item.distance.toFixed(1).replace('.', ',') + ' km</span>' +
      '</div>' +
      (item.media && item.media.audio ? '<div style="padding:10px 16px 0"><audio controls loop src="' + item.media.audio + '" style="width:100%"></audio></div>' : '') +
      '<div style="padding:4px 16px 0">' +
        '<div class="eyebrow">' + esc(item.sub) + ' · ' + esc(item.cat) + '</div>' +
        '<h1 style="margin:6px 0 4px;font-size:22px">' + esc(item.title) + '</h1>' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          '<span style="font-size:21px;font-weight:800">' + usd(item.price) + '</span>' +
          stars(item.rating, item.views) +
          (item.online ? '<span class="badge live" style="position:static;background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35)"><span class="dot" style="background:#22c55e"></span>en ligne</span>' : '') +
          (item.sync === 'pending' ? '<span class="badge" style="position:static;background:rgba(251,191,36,.12);border-color:rgba(251,191,36,.35);color:#fbbf24">⏳ synchro en cours</span>' : '') +
          (item.sync === 'failed' ? '<span class="badge" style="position:static;background:rgba(239,71,111,.12);border-color:rgba(239,71,111,.35);color:#fb7185">⚠ non synchronisée</span>' : '') +
        '</div>' +
        '<p class="lead" style="margin:12px 0 14px;font-size:12.5px;line-height:1.6;color:var(--muted)">' + esc(item.desc) + '</p>' +
      '</div>' +
      '<div class="card" style="padding:12px">' +
        sellerRow(item, { following: !!state.follows[item.seller], verified: true }) +
        '<div class="trust" style="margin:10px 0 0">' +
          '<div class="trustrow">' +
            '<span class="bub v">V</span><span class="bub w">B</span><span class="bub y">J</span><span class="bub r">R</span><span class="bub k">N</span>' +
            '<span class="lbl">confiance vendeur</span>' +
          '</div>' +
          '<div class="tline" style="padding-top:8px"><span>Vérifié par UQ</span><b>identité + boutique</b></div>' +
        '</div>' +
      '</div>' +
      '<div class="grid" style="grid-template-columns:1fr 1fr 1fr;padding-bottom:12px">' +
        '<div class="stat"><b>' + compact(item.likes) + '</b><span>j’aime</span></div>' +
        '<div class="stat"><b>' + compact(item.views) + '</b><span>vues</span></div>' +
        '<div class="stat"><b>24 h</b><span>litige</span></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="li" style="padding:10px 0"><span class="ico">' + icon('shield') + '</span>' +
          '<span class="txt"><b>Paiement séquestré</b><span>les fonds ne partent qu’après confirmation</span></span></div>' +
        '<div class="li" style="padding:10px 0;border-bottom:0"><span class="ico">' + icon('chat') + '</span>' +
          '<span class="txt"><b>Discute avant de payer</b><span>pose tes questions au vendeur</span></span></div>' +
      '</div>' +
      '<div style="position:absolute;left:0;right:0;bottom:0;padding:10px 14px 88px;background:linear-gradient(180deg,transparent,var(--bg) 40%);z-index:25">' +
        '<div style="display:flex;gap:8px">' +
          '<button class="btn ghost" style="flex:0 0 auto;width:48px;padding:0" data-chat aria-label="Discuter">' + icon('chat') + '</button>' +
          '<button class="btn" style="flex:1" data-buy>Payer avec séquestre</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function mount(root, ctx) {
  const item = findListing(ctx.params.get('id')) || LISTINGS.find((l) => l.id === ctx.params.get('id'));
  if (!item) { qs('[data-back]', root)?.addEventListener('click', () => back()); return; }

  /* CACHE 90 (modèle TikTok) : la fiche est un élément RECHERCHÉ — il reste
   * dans le cache et c'est le suivant (le plus ancien vu) qui est purgé. */
  try { enregistrer(item, { flux: false }); recherche(item.id); } catch {}

  /* Vidéo : lecture depuis le cache disque quand il existe (instantané,
   * offline), sinon téléchargement réseau puis mise en cache. */
  const vid = root.querySelector('video.hero-photo');
  if (vid && item.media && item.media.src) {
    blobMedia(item.media.src).then((b) => {
      if (!b || !vid.isConnected) return;
      try { vid.src = URL.createObjectURL(b); vid.load(); } catch {}
    }).catch(() => {});
  }

  /* Vue réelle : chaque ouverture de la fiche = 1 vue. Les compteurs
   * (vues/j’aime/commentaires/partages) sont relus depuis /interactions —
   * 3 passages = 3 vues, jamais de chiffre inventé. */
  if (item.remote) {
    zandoItemInteract(item.id, { type: 'view' }).catch(() => {});
    zandoItemInteractions(item.id).then((d) => {
      const arr = (d && d.data && d.data.interactions) || [];
      const c = { view: 0, like: 0, comment: 0, share: 0 };
      arr.forEach((x) => { if (c[x.type] !== undefined) c[x.type]++; });
      item.views = c.view;
      item.likes = c.like;
      item.comments = c.comment;
      item.shares = c.share;
      window.__uqRender?.();
    }).catch(() => {});
  }

  qs('[data-back]', root)?.addEventListener('click', () => back());
  qs('[data-share]', root)?.addEventListener('click', () => {
    /* Code court uq@zando.<titre> — identique au partage depuis le flux. */
    const code = 'uq@zando.' + slug(item.title || item.id);
    void shareNatif({ titre: item.title || 'UQ', texte: code, url: code }).then(() => {});
    if (item.remote) zandoItemInteract(item.id, { type: 'share' }).catch(() => {});
  });
  qs('[data-like2]', root)?.addEventListener('click', (e) => {
    const active = toggleLike(item.id);
    e.currentTarget.style.color = active ? '#ff5c7a' : '';
    if (active && item.remote) zandoItemInteract(item.id, { type: 'like' }).catch(() => {});
    toast(active ? 'Ajouté à tes favoris' : 'Retiré des favoris');
  });
  qs('[data-chat]', root)?.addEventListener('click', () => go('/chat/t1'));
  qs('[data-buy]', root)?.addEventListener('click', () => openBuy(item));
}

function openBuy(item) {
  const m = sheet({
    title: 'Paiement séquestré',
    lead: esc(item.title) + ' · ' + usd(item.price),
    body:
      '<div class="list" style="margin:0 -16px">' +
        '<div class="li"><span class="txt"><b>UQ Pay</b><span>solde ' + usd(state.wallet.usd) + '</span></span><span class="val">' + usd(item.price) + '</span></div>' +
        '<div class="li"><span class="txt"><b>Frais de protection</b><span>0,60 % · inclus</span></span><span class="val">' + usd(item.price * 0.006) + '</span></div>' +
        '<div class="li"><span class="txt"><b>Le vendeur reçoit</b><span>après confirmation de remise</span></span><span class="val">' + usd(item.price) + '</span></div>' +
      '</div>' +
      '<div class="shieldrow" style="margin:12px 0 0"><span>' + icon('shield') + '</span><span><span class="b">Protégé par UQ</span><br/>' +
      '<span class="s">Remboursé si le vendeur n’accepte pas</span></span></div>',
    actions: '<button class="btn" style="width:100%" data-pay>Payer ' + usd(item.price) + '</button>'
  });
  m.card.querySelector('[data-pay]').addEventListener('click', () => {
    if (state.wallet.usd < item.price) { toast('Solde insuffisant'); return; }
    state.wallet.usd -= item.price;
    state.wallet.history.unshift({ t: 'Séquestre · ' + item.title, a: '−' + usd(item.price), w: 'à l’instant' });
    state.notifs.unshift({
      id: 'n' + Date.now(), kind: 'sys', title: 'Séquestre ouvert : ' + usd(item.price) + ' sur ' + item.title,
      meta: 'UQ Pay · en attente du vendeur', when: 'à l’instant', unread: true, route: '/wallet'
    });
    /* Une annonce vendue sort DÉFINITIVEMENT du flux (lifecycle.js) : elle ne
     * doit plus réapparaître dans le flux, même après 48 h ou republication. */
    const live = state.listings.find((x) => x.id === item.id);
    if (live) markSold(live);
    save();
    m.close();
    toast(live ? 'Paiement séquestré · annonce sortie du flux' : 'Paiement séquestré · vendeur notifié');
  });
}
