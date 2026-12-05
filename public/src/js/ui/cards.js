import { icon, filled, usd, stars, esc, compact } from '../core/dom.js?v=2';
import { ADMINS } from '../data/seed.js';
import { state } from '../core/store.js?v=2';

export function sellerRow(item, opts = {}) {
  if (item.type === 'shop') {
    return (
      '<div class="seller">' +
        '<span class="ava" style="background:linear-gradient(135deg,#007aff,#7c3aed)">' + icon('bag') + '</span>' +
        '<div class="shopline">' +
          '<button class="shopname" data-shop="' + item.slug + '">' + esc(item.name) + '</button>' +
          '<span class="verif">' + filled('check') + '</span>' +
          '<span class="bo">Boutique</span>' +
        '</div>' +
        '<button class="follow ' + (opts.following ? 'on' : '') + '" data-follow-shop="' + item.slug + '">' +
          (opts.following ? '✓ Suivi' : 'Suivre') + '</button>' +
      '</div>'
    );
  }
  /* Affiche le pseudo public (jamais le numéro UQ) + la vraie photo
   * de profil quand le backend l'a jointe à l'annonce. */
  const display = item.pseudo ? '@' + item.pseudo : 'uq@' + item.seller;
  const ava = item.photo
    ? '<span class="ava"><img src="' + esc(item.photo) + '" alt="" style="width:100%;height:100%;object-fit:cover"/></span>'
    : '<span class="ava">' + icon('user') + '</span>';
  return (
    '<div class="seller">' +
      ava +
      '<button class="who" data-profile="' + esc(item.seller) + '">' + esc(display) +
        (opts.verified ? '<span class="verif">' + filled('check') + '</span>' : '') + '</button>' +
      '<button class="follow ' + (opts.following ? 'on' : '') + '" data-follow="' + esc(item.seller) + '">' +
        (opts.following ? '✓ Réseau' : '+ Réseau') + '</button>' +
    '</div>'
  );
}

export function adminsPill(shop) {
  const list = ADMINS.slice(0, Math.min(3, shop.admins));
  return (
    '<button class="admins" data-admins="' + shop.slug + '">' +
      '<span class="stack">' + list.map((a) => '<span class="sa">' + a.e + '</span>').join('') + '</span>' +
      '<span class="txt"><b>' + shop.admins + ' admins</b><small>niv. ' + shop.level + '</small></span>' +
    '</button>'
  );
}

export function shopHero(shop) {
  return (
    '<div class="hero" style="--g1:' + shop.gradient[0] + ';--g2:' + shop.gradient[1] + '">' +
      '<div class="media">' +
        '<span class="orb" style="--g1:' + shop.gradient[0] + '"></span>' +
        (shop.media === 'video' ? '<span class="sweep"></span>' : '') +
        '<span class="hero-emoji">' + shop.emoji + '</span>' +
      '</div>' +
      '<div class="hero-grid"></div>' +
      '<div class="mediabadge"><b>● ' + (shop.media === 'video' ? 'VIDÉO' : 'PHOTO') + '</b> · MAJ ' + shop.updated + '</div>' +
      adminsPill(shop) +
    '</div>'
  );
}

export function productPanel(item) {
  const liked = !!state.likes[item.id];
  return (
    '<div class="panel">' +
      sellerRow(item, { following: !!state.follows[item.seller] }) +
      '<div class="prow">' +
        '<span class="tag">Produit</span>' +
        '<h2 class="title">' + esc(item.title) + '</h2>' +
        '<span class="price">' + usd(item.price) + '</span>' +
      '</div>' +
      '<div class="sub">' + esc(item.desc) + '</div>' +
      '<div class="rowacts">' +
        '<button class="more" data-open="' + item.id + '">Voir +</button>' +
        '<button class="loc" data-loc="' + item.id + '">' + icon('pin') + esc(item.place) + '</button>' +
        '<div class="acts">' +
          '<button class="act ' + (liked ? 'on' : '') + '" data-like="' + item.id + '" aria-label="J’aime">' + icon('heart') + '</button>' +
          (item.remote ? '<button class="act" data-comment="' + item.id + '" aria-label="Commentaires">' + icon('chat') + '</button>' : '') +
          '<button class="act" data-share="' + item.id + '" aria-label="Partager">' + icon('share') + '</button>' +
          '<button class="act" data-buy="' + item.id + '" aria-label="Panier">' + icon('cart') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function shopPanel(shop) {
  const following = !!state.follows['shop:' + shop.slug];
  return (
    '<div class="panel">' +
      sellerRow({ type: 'shop', name: shop.name, slug: shop.slug }, { following }) +
      '<div class="prow" style="align-items:center">' +
        '<h2 class="title">' + esc(shop.name) + '</h2>' +
        stars(shop.rating, shop.ratingCount) +
      '</div>' +
      '<div class="sub">' + esc(shop.subtitle) + '</div>' +
      '<div class="rowacts">' +
        '<div class="acts">' +
          '<button class="act" data-share="' + shop.slug + '">' + icon('heart') + '</button>' +
          '<button class="act" data-share="' + shop.slug + '">' + icon('share') + '</button>' +
          '<button class="act" data-share="' + shop.slug + '">' + icon('cart') + '</button>' +
        '</div>' +
        '<button class="cta" style="width:auto;margin:0 0 0 auto;padding:0 22px" data-shop="' + shop.slug + '">Ouvrir</button>' +
      '</div>' +
    '</div>'
  );
}

export function videoPanel(v, mine) {
  return (
    '<div class="panel">' +
      sellerRow(v, { following: !!state.follows[v.seller] }) +
      '<div class="prow">' +
        '<span class="tag">Vidéo' + (v.price ? ' · ' + v.price.toFixed(2).replace('.', ',') + ' $/s' : '') + '</span>' +
        '<h2 class="title">' + esc(v.title) + '</h2>' +
        '<span class="price">' + (v.price ? v.price.toFixed(2).replace('.', ',') + ' $/s' : 'Gratuit') + '</span>' +
      '</div>' +
      '<div class="sub">' + (mine
        ? 'Vue propriétaire · ' + compact(v.views) + ' vues · RPM ' + usd(v.price * v.avg * 1000)
        : 'Lecteur UQ · ' + v.seconds + ' s · 70 % reversés au créateur') + '</div>' +
      '<div class="rowacts">' +
        '<button class="more" data-' + (mine ? 'owner' : 'watch') + '="' + v.id + '">' + (mine ? 'Stats' : 'Voir +') + '</button>' +
        '<button class="loc">' + icon('play') + 'Lecteur UQ</button>' +
        '<div class="acts">' +
          '<button class="act" data-share="' + v.id + '">' + icon('heart') + '</button>' +
          '<button class="act" data-share="' + v.id + '">' + icon('share') + '</button>' +
          '<button class="act" data-share="' + v.id + '">' + icon('cart') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function adSlide(ad) {
  return (
    '<div class="slide ad">' +
      '<div class="hero" style="--g1:' + ad.g[0] + ';--g2:' + ad.g[1] + '">' +
        '<div class="media"><span class="orb" style="--g1:' + ad.g[0] + '"></span><span class="sweep"></span>' +
          '<span class="hero-emoji">' + ad.emoji + '</span></div>' +
        '<div class="hero-grid"></div>' +
        '<span class="hero-pub">PUB</span>' +
        '<button class="play-fab" data-watch-ad="' + ad.id + '" aria-label="Lire la publicité">' + icon('play') + '</button>' +
        '<div class="adlabel"><span class="pub">PUB</span> ' + ad.dur + ' · ' + ad.views + ' vues · Publicité · ' + esc(ad.shop) + '</div>' +
      '</div>' +
    '</div>'
  );
}
