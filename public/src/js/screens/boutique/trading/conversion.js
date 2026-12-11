/* Conversion BORB ⇄ devise : soldes de la paire, sens, aperçu
 * live au taux officiel, PIN demandé à la confirmation (feuille). */

import { icon, esc, qs } from '../../../core/dom.js?v=3';
import { toast, sheet, pinShake } from '../../../ui/kit.js';
import { snapshotAgeLabel } from '../../../core/rates.js';
import { loadWallet, walletBalances, borbPriceUsd, fiatRate, convertAssets, CATALOG_FIAT } from '../../wallet.js?v=12';

export function paintConversionTab(root) {
  const balBox = qs('#convbal', root), dirBox = qs('#convdir', root),
    curPick = qs('#ccurpick', root), curLabel = qs('#ccur-label', root),
    amtInp = qs('#camt', root), getEl = qs('#cget', root), infoEl = qs('#cinfo', root);
  if (!balBox || !dirBox || !curPick || !curLabel) return;
  let dir = 'sell', cur = 'USD'; // sell = BORB→devise · buy = devise→BORB
  const fmtN = (n, d = 2) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
  const fmtR = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 6 });
  /* Soldes : uniquement la paire concernée (BORB + devise choisie) —
   * le portefeuille complet vit dans l'onglet Portefeuille. */
  const paintBal = () => {
    const b = walletBalances();
    const c = b.currencies.find((x) => x.code === cur);
    balBox.innerHTML =
      '<span class="cb-chip borb">' + icon('shield') + '<b>' + (b.borbConvertible != null ? fmtN(b.borbConvertible, 4) : '—') + '</b> BORB</span>' +
      '<span class="cb-chip fiat"><b>' + fmtN(c ? c.balance : 0) + '</b> ' + esc(cur) + '</span>';
  };
  const preview = () => {
    const amt = Number(amtInp.value || 0);
    const borbUsd = borbPriceUsd(), fx = fiatRate(cur);
    /* Aperçu bloqué : même règles que le bouton Convertir.
     * Solde BORB inconnu (null) ou trop petit → aucun montant annoncé,
     * un message clair à la place — on ne promet pas ce que le
     * bouton va refuser. */
    const blockMsg = (() => {
      if (dir === 'sell' && amt > 0) {
        const dispo = walletBalances().borbConvertible;
        if (dispo == null) return 'Solde BORB indisponible — reconnecte-toi pour convertir';
        if (amt > dispo + 1e-9) return 'Solde BORB convertible insuffisant (' + fmtN(dispo, 4) + ' BORB)';
      }
      if (dir === 'buy' && amt > 0) {
        const b = walletBalances();
        const c = b.currencies.find((x) => x.code === cur);
        const held = c ? Number(c.balance) || 0 : 0;
        if (amt > held + 1e-9) return 'Solde ' + cur + ' insuffisant';
      }
      return null;
    })();
    if (blockMsg) {
      getEl.textContent = blockMsg;
      if (infoEl) infoEl.textContent = '';
      return;
    }
    if (!(amt > 0) || !(borbUsd > 0) || !(fx > 0)) {
      getEl.textContent = amt > 0 ? 'Taux indisponible' : '≈ —';
      if (infoEl) infoEl.textContent = '';
      return;
    }
    /* sell : BORB→devise = amt × prixUSD × taux fiat · buy : devise→BORB */
    const got = dir === 'sell' ? amt * borbUsd * fx : amt / (fx * borbUsd);
    getEl.textContent = '≈ ' + fmtR(got) + (dir === 'sell' ? ' ' + cur : ' BORB');
    if (infoEl) {
      const age = snapshotAgeLabel();
      infoEl.textContent = 'Taux ' + (age || 'live') + ' · 1 BORB ≈ ' + fmtR(borbUsd * fx) + ' ' + cur;
    }
  };
  dirBox.querySelectorAll('[data-cd]').forEach((b) => b.addEventListener('click', () => {
    dir = b.dataset.cd;
    dirBox.querySelectorAll('[data-cd]').forEach((x) => x.classList.toggle('on', x === b));
    preview();
  }));
  /* Sélecteur de devise : petit bouton → feuille listant les 41
   * devises du catalogue avec solde détenu + taux de référence. */
  curPick.addEventListener('click', () => {
    const b = walletBalances();
    const held = {};
    b.currencies.forEach((c) => { held[c.code] = Number(c.balance) || 0; });
    const m = sheet({
      title: 'Choisir la devise',
      lead: CATALOG_FIAT.length + ' devises · solde affiché si détenu',
      wide: true,
      body: '<div class="list" style="margin:0 -16px">' + CATALOG_FIAT.map((c) => {
        const h = held[c];
        const ref = fiatRate(c);
        return '<button class="li" data-curpick="' + c + '" style="width:100%;text-align:left;' +
          (c === cur ? 'background:rgba(168,85,247,.1)' : '') + '">' +
          '<span class="ico" style="background:rgba(168,85,247,.14);color:#d9bcff"><b style="font-size:9px">' + c + '</b></span>' +
          '<span class="txt"><b>' + esc(c) + '</b><span>' +
          (h > 0 ? 'solde ' + fmtN(h) + ' ' + c : 'rien détenu') +
          (ref > 0 ? ' · 1 USD ≈ ' + fmtR(ref) + ' ' + c : '') + '</span></span>' +
          (c === cur ? '<span class="go">' + icon('check') + '</span>' : '') + '</button>';
      }).join('') + '</div>'
    });
    m.card.querySelectorAll('[data-curpick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cur = btn.dataset.curpick;
        curLabel.textContent = cur;
        m.close();
        paintBal();
        preview();
      });
    });
  });
  amtInp.addEventListener('input', preview);
  loadWallet().then(() => { paintBal(); preview(); });
  /* Confirmation = événement : la feuille récapitule l'opération et
   * demande le PIN à ce moment-là (plus de champ PIN dans la page). */
  qs('#cdogo', root)?.addEventListener('click', () => {
    const amt = Number(amtInp.value || 0);
    if (!(amt > 0)) { toast('Montant invalide'); return; }
    /* Vente BORB : le montant doit tenir dans le solde que le serveur
     * débite réellement (plateforme, hors gelés) — pas le total nœud. */
    if (dir === 'sell') {
      const dispo = walletBalances().borbConvertible;
      if (dispo == null) { toast('Solde BORB indisponible — reconnexion requise'); return; }
      if (amt > dispo + 1e-9) { toast('Solde BORB convertible insuffisant (' + fmtN(dispo, 4) + ' BORB)'); return; }
    }
    const from = dir === 'sell' ? 'BORB' : cur;
    const to = dir === 'sell' ? cur : 'BORB';
    /* Si l'aperçu montre un blocage, ne pas ouvrir la confirmation
     * avec ce message comme « montant reçu ». */
    if (!/^≈\s*.+/.test(getEl.textContent) && getEl.textContent !== '≈ —') {
      toast(getEl.textContent || 'Conversion impossible'); return;
    }
    const gotTxt = getEl.textContent.replace(/^≈\s*/, '');
    const m = sheet({
      title: 'Confirmer la conversion',
      lead: 'Vérifie le récapitulatif puis entre ton PIN.',
      body:
        '<div class="conv-recap" style="margin-bottom:10px">' +
          '<div class="li" style="cursor:default"><span class="txt"><b>' + fmtN(amt) + ' ' + from + '</b>' +
            '<span>devise source</span></span></div>' +
          '<div class="li" style="cursor:default"><span class="txt"><b>' + gotTxt + '</b>' +
            '<span>tu recevras (≈)</span></span></div>' +
        '</div>' +
        '<div class="fld"><label>Code PIN</label>' +
          '<input class="inp pin-input" id="cpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"/></div>'
    });
    const btn = document.createElement('button');
    btn.className = 'btn'; btn.style.width = '100%'; btn.textContent = 'Confirmer ' + fmtN(amt) + ' ' + from;
    btn.addEventListener('click', async () => {
      if (btn.dataset.done) {
        m.close();
        amtInp.value = '';
        loadWallet(true).then(() => { paintBal(); preview(); });
        return;
      }
      const pin = m.card.querySelector('#cpin').value || '';
      const pinEl = m.card.querySelector('#cpin');
      if (!/^\d{4,6}$/.test(pin)) { toast('Code PIN requis (4 à 6 chiffres)'); pinShake(pinEl); return; }
      btn.disabled = true;
      try {
        const uq = localStorage.getItem('uq_number') || '';
        const r = await convertAssets(uq, from, to, amt, pin);
        if (r.ok) {
          /* Confirme le résultat AVANT de clore : montant reçu réel
           * (réponse serveur), pas l'aperçu (« ≈ » retiré en ligne).
           * got=null = serveur a confirmé sans renvoyer le montant :
           * on affiche « confirmé, montant inconnu » et on recharge
           * les soldes — jamais un échec qui pousserait à réessayer.
           * uncertain = coupure sans réponse claire : la conversion a
           * pu passer. On affiche « à vérifier » et on recharge les
           * soldes — surtout pas un échec qui lancerait un doublon. */
          const unknownAmt = r.got == null && !r.local && !r.uncertain;
          const uncertain = !!r.uncertain;
          const gotTxt2 = r.got != null ? fmtR(r.got) + ' ' + to
            : (uncertain ? 'montant à vérifier' : (unknownAmt ? 'montant inconnu' : '— ' + to));
          const recap = m.card.querySelector('.conv-recap');
          if (recap) {
            const second = recap.querySelectorAll('.li')[1];
            if (second) {
              const bEl = second.querySelector('b');
              const sEl = second.querySelector('span span') || second.querySelectorAll('span')[1];
              if (bEl) bEl.textContent = gotTxt2;
              if (sEl) sEl.textContent = r.local
                ? 'tu recevras (hors-ligne, synchro en attente)'
                : (uncertain ? 'réponse perdue — soldes rechargés pour vérifier (ne réessaie pas)'
                  : (unknownAmt ? 'conversion confirmée par le serveur — soldes rechargés' : 'reçu confirmé par le serveur'));
            }
          }
          btn.disabled = false;
          btn.textContent = uncertain
            ? 'Terminé — vérifie tes soldes (ne réessaie pas)'
            : (unknownAmt
              ? 'Terminé — conversion confirmée (montant rechargé)'
              : 'Terminé — ' + gotTxt2 + ' reçus');
          /* Le bouton d'origine (async, ce handler) est toujours actif :
           * on marque le succès pour qu'un nouveau tap ferme au lieu
           * de relancer une conversion. */
          btn.dataset.done = '1';
          /* Recharge immédiate des soldes : c'est elle qui donnera le
           * vrai montant quand le serveur ne l'a pas renvoyé, ou qui
           * dira si la conversion coupée est bien passée. */
          loadWallet(true).then(() => { paintBal(); preview(); });
          return;
        } else { toast(r.error || 'Conversion refusée'); if (/pin|code/i.test(r.error || '')) pinShake(pinEl); }
      } catch (e) { toast(e && e.message ? e.message : 'Conversion impossible'); }
      btn.disabled = false;
    });
    m.card.querySelector('.sbody')?.appendChild(btn);
  });
  preview();
}
