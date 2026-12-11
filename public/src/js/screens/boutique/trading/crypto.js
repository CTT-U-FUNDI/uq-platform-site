/* Crypto : achat en Boutique Trading — catalogue à taux
 * officiels, achat en BORB via convertAssets (même moteur que la
 * conversion : local + file de synchro hors-ligne). */

import { icon, esc, on, qs } from '../../../core/dom.js?v=3';
import { toast, sheet, pinShake } from '../../../ui/kit.js';
import { loadWallet, walletBalances, cryptoAssets, cryptoHeld, convertAssets } from '../../wallet.js?v=12';

export function paintCryptoBox(root) {
  const box = qs('#cryptobox', root);
  if (!box) return;
  loadWallet().then(() => {
    if (!qs('#cryptobox', root)) return;
    const assets = cryptoAssets();
    const held = cryptoHeld();
    if (!assets.length) {
      box.innerHTML = '<div class="empty" style="padding:14px">Taux crypto indisponibles pour le moment.</div>';
      return;
    }
    box.innerHTML = assets.map((a) => {
      const h = held[a.code] || 0;
      const fmtUsd = Math.round(a.usd).toLocaleString('fr-FR');
      const fmtBorb = a.borbUsd > 0
        ? (a.usd / a.borbUsd).toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : '—';
      return '<div class="li"><span class="ico" style="background:rgba(251,191,36,.13);color:#fcd34d">' +
          '<b style="font-size:10px">' + a.code + '</b></span>' +
        '<span class="txt"><b>' + esc(a.name) + ' · ' + a.code + '</b><span>' +
        '1 ' + a.code + ' = ' + fmtUsd + ' USD ≈ ' + fmtBorb + ' BORB' +
        (h > 0 ? ' · solde ' + h.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) : '') +
        '</span></span>' +
        '<button class="btn sm ghost" data-buycrypto="' + a.code + '">Acheter</button></div>';
    }).join('');
    on(root, '[data-buycrypto]', 'click', (el) => openBuyCrypto(el.dataset.buycrypto));
  });
}

/* Feuille d'achat crypto : montant en BORB → aperçu crypto → PIN.
 * Même moteur que la conversion (convertAssets) : local + file de
 * synchro hors-ligne, API wallets/convert en ligne. */
function openBuyCrypto(code) {
  const uq = (localStorage.getItem('uq_number') || '').trim();
  if (!uq) { toast('Connecte-toi pour acheter'); return; }
  const asset = cryptoAssets().find((a) => a.code === code);
  if (!asset || !(asset.usd > 0) || !(asset.borbUsd > 0)) { toast('Taux ' + code + ' indisponible'); return; }
  const off = walletBalances().online === false;
  const m = sheet({
    title: 'Acheter ' + asset.name,
    lead: 'Paie en BORB au taux officiel — tu reçois du ' + code + ' sur ton portefeuille trading.',
    body:
      '<div class="wz-recap"><span class="conv-cur borb">' + icon('shield') + ' BORB</span>' +
      '<span class="wz-arrow">' + icon('refresh') + '</span>' +
      '<span class="conv-cur crypto">' + code + '</span></div>' +
      '<label class="wz-amt"><input id="cyamt" inputmode="decimal" placeholder="0" autocomplete="off"/>' +
      '<span class="wz-unit">BORB</span></label>' +
      '<div class="conv-res off" id="cyprev"><span>Tu recevras</span><b>—</b></div>' +
      '<p class="tiny" style="margin:8px 0 10px">1 ' + code + ' ≈ ' +
        (asset.usd / asset.borbUsd).toLocaleString('fr-FR', { maximumFractionDigits: 6 }) +
        ' BORB' + (off ? ' · mode hors-ligne' : '') + '</p>' +
      '<div class="conv-pin"><input class="inp" id="cypin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/>' +
      '<span class="lock">' + icon('lock') + '</span></div>',
    actions: '<button class="btn" style="width:100%" data-go>Acheter</button>'
  });
  const inp = m.card.querySelector('#cyamt');
  const pinEl = m.card.querySelector('#cypin');
  const prev = m.card.querySelector('#cyprev');
  const amtOf = () => Number(String(inp.value).replace(',', '.')) || 0;
  const qtyOf = () => { const a = amtOf(); return a > 0 ? (a * asset.borbUsd) / asset.usd : 0; };
  const paint = () => {
    const a = amtOf(), q = qtyOf();
    const ok = q > 0 && a <= walletBalances().borb + 1e-9;
    prev.classList.toggle('off', !ok);
    prev.querySelector('b').textContent = ok
      ? '≈ ' + q.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) + ' ' + code : '—';
    prev.querySelector('span').textContent = ok ? 'Tu recevras'
      : (a > 0 ? 'Montant indisponible' : 'Tu recevras');
  };
  inp.addEventListener('input', paint);
  paint();
  m.card.querySelector('[data-go]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const amt = amtOf(), pin = pinEl.value.trim();
    if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); pinShake(pinEl); return; }
    btn.disabled = true;
    const r = await convertAssets(uq, 'BORB', code, amt, pin);
    if (!r.ok) { btn.disabled = false; toast(r.error || 'Achat impossible'); if (/pin|code/i.test(r.error || '')) pinShake(pinEl); return; }
    toast(r.got != null
      ? r.got.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) + ' ' + code + ' achetés' + (r.local ? ' (synchro en attente)' : '')
      : (r.uncertain ? 'Réponse perdue — soldes rechargés pour vérifier (ne réessaie pas)'
        : (r.local ? 'Achat enregistré hors-ligne (synchro en attente)' : 'Achat confirmé par le serveur — solde rechargé')));
    loadWallet(true).then(() => window.__uqRender?.());
    window.__uqRender?.();
  });
}
