/* Navigation à 2 niveaux — comme l'app v2 : 2 menus principaux
 * (Boutique / Marché), chacun avec ses sous-icônes. Chaque sous-menu
 * est une page entière dans #shopbody, aucune popup.
 *   Boutique : vitrine + conversion + P2P + compte + protection.
 *   Marché   : cours + carnets (bourses) + publications + earn + perf. */
import { icon } from '../../../core/dom.js?v=3';

export const GROUPS = {
  boutique: {
    ic: 'bag', t: 'Boutique', home: 'accueil',
    subs: [
      { id: 'accueil', ic: 'bag', t: 'Accueil' },
      { id: 'conversion', ic: 'arrows', t: 'Conversion' },
      { id: 'p2p', ic: 'p2p', t: 'P2P' },
      { id: 'trading', ic: 'wallet', t: 'Portefeuille' },
      { id: 'escrow', ic: 'shield', t: 'Séquestre' },
      { id: 'guide', ic: 'gradcap', t: 'Guide' }
    ]
  },
  marche: {
    ic: 'chart', t: 'Marché', home: 'cours',
    subs: [
      { id: 'cours', ic: 'chart', t: 'Cours' },
      { id: 'carnets', ic: 'file', t: 'Carnets' },
      { id: 'publications', ic: 'bell', t: 'Publications' },
      { id: 'earn', ic: 'gift', t: 'Earn' },
      { id: 'perf', ic: 'trendup', t: 'Performance' }
    ]
  }
};
export const SUB_GROUP = {};
Object.keys(GROUPS).forEach((g) => GROUPS[g].subs.forEach((s) => { SUB_GROUP[s.id] = g; }));

/* Rangée de sous-icônes du groupe donné — reconstruite au switch.
 * Pastilles SVG + label (rail d'icônes, pas une liste). */
export function subBarHTML(main, tab) {
  return '<div class="mi-bar acc-' + main + '" id="subbar">' +
    GROUPS[main].subs.map((s) =>
      '<button class="mi' + (tab === s.id ? ' on' : '') + '" data-sub="' + s.id + '">' +
        '<span class="mi-ico">' + icon(s.ic) + '</span>' +
        '<span class="mi-txt">' + s.t + '</span></button>').join('') + '</div>';
}
