/* Chrome commun à toutes les boutiques : retour, suivi, partage
 * natif multi-apps, offres génériques. Chaque module ajoute sa
 * propre navigation ensuite. */
import { toggleFollow } from '../../core/store.js';
import { icon, on, qs } from '../../core/dom.js?v=3';
import { back } from '../../core/router.js';
import { toast } from '../../ui/kit.js';

export function mountChrome(root, ctx, shop) {
  qs('[data-back]', root)?.addEventListener('click', () => back());

  qs('[data-follow-shop2]', root)?.addEventListener('click', (e) => {
    const active = toggleFollow('shop:' + shop.slug);
    e.currentTarget.innerHTML = icon(active ? 'check' : 'plus');
    toast(active ? 'Boutique suivie' : 'Boutique retirée');
  });
  /* Partage réel : feuille native Android/iOS (WhatsApp, Facebook,
   * SMS, mail…) — repli presse-papiers si indisponible. */
  qs('[data-share-shop]', root)?.addEventListener('click', async () => {
    const payload = {
      title: shop.name,
      text: shop.slogan + ' — trading P2P BORB sur UQ',
      url: location.origin + location.pathname
    };
    try {
      if (navigator.share) { await navigator.share(payload); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(payload.url);
      toast('Lien copié — colle-le où tu veux');
    } catch { toast('Partage impossible sur cet appareil'); }
  });

  on(root, '[data-offer]', 'click', (el) => {
    const o = shop.offers[Number(el.dataset.offer)];
    if (!o) return;
    toast(o.t + ' · ' + o.p);
  });
}
