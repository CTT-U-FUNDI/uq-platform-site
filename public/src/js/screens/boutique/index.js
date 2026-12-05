/* Registre des boutiques — chaque kind a son module.
 * Aujourd'hui : modules locaux (trading = UI complète, les autres
 * kinds partagent le rendu générique). Demain : un module peut être
 * chargé à distance depuis un repo GitHub via import() dynamique —
 * même interface { render(ctx, shop), mount(root, ctx, shop) }. */
import { SHOPS } from '../../data/seed.js';
import * as generic from './generic.js?v=1';
import * as trading from './trading/index.js?v=1';

/* kind → module. Les kinds sans UI dédiée tombent sur generic. */
const MODULES = { trading };

const findShop = (ctx) => SHOPS.find((s) => s.slug === ctx.params.get('slug'));

export function render(ctx) {
  const shop = findShop(ctx);
  if (!shop) {
    return '<div class="screen"><div class="empty"><span class="e">🛍️</span>Boutique introuvable.<br/><br/>' +
      '<button class="btn" data-back>Retour au flux</button></div></div>';
  }
  return (MODULES[shop.kind] || generic).render(ctx, shop);
}

export function mount(root, ctx) {
  const shop = findShop(ctx);
  if (!shop) return;
  (MODULES[shop.kind] || generic).mount(root, ctx, shop);
}
