import { icon, esc, on, qs } from '../core/dom.js?v=4';
import { back } from '../core/router.js';
import { toast } from '../ui/kit.js';
import {
  entLireLien, entEnregistrerLien, entOublierLien,
  entDossier, entDepot, entRetrait, entRembourser, entCotiser,
} from '../core/api.js?v=10';

/* Espace Entreprise (microfinance / coopec) : routes /ent/client/* du noeud
 * BORB, authentifiees par le jeton client defini par le siege. */

const S = { dossier: null, loading: false, err: '', asked: false };

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

function charger(force) {
  const lien = entLireLien(myUq());
  if (!lien || S.loading || (S.asked && !force)) return;
  S.asked = true;
  S.loading = true;
  S.err = '';
  entDossier(lien)
    .then((d) => { S.dossier = d; })
    .catch((e) => { S.err = (e && e.message) || 'Erreur'; })
    .finally(() => { S.loading = false; window.__uqRender?.(); });
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const fmt = (v) => num(v).toLocaleString('fr-FR', { maximumFractionDigits: 6 });

function liste(titre, items, ligne) {
  if (!Array.isArray(items) || !items.length) return '';
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 4px" class="eyebrow">' + esc(titre) + '</div>' +
    items.map(ligne).join('') + '</div>';
}

export function render() {
  const lien = entLireLien(myUq());
  const head = '<div class="shead">' +
    '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
    '<h1>Entreprise</h1><div style="width:34px"></div></div>';

  if (!lien) {
    return '<div class="screen" style="padding-bottom:110px">' + head +
      '<div class="card" style="padding:14px;display:grid;gap:10px">' +
        '<div class="eyebrow">Relier mon compte</div>' +
        '<span style="opacity:.7;font-size:13px">Saisis les informations remises par ton entreprise (microfinance, coopec).</span>' +
        '<input class="input" data-f="entreprise" placeholder="Identifiant entreprise" autocomplete="off"/>' +
        '<input class="input" data-f="client" placeholder="Numero client" autocomplete="off"/>' +
        '<input class="input" data-f="jeton" type="password" placeholder="Jeton client (8 caracteres min.)" autocomplete="off"/>' +
        '<button class="btn" data-lier>Relier</button>' +
      '</div></div>';
  }

  charger(false);
  const d = S.dossier;
  const corps = S.err
    ? '<div class="empty">' + esc(S.err) + '</div>'
    : !d
      ? '<div class="empty">Chargement...</div>'
      : '<div class="card" style="padding:14px;margin-bottom:12px">' +
          '<div class="eyebrow">Solde</div>' +
          '<div style="font-size:26px;font-weight:700">' + fmt(d.solde) + '</div>' +
          '<div style="display:flex;gap:8px;margin-top:10px">' +
            '<button class="btn" data-depot style="flex:1">Depot</button>' +
            '<button class="btn ghost" data-retrait style="flex:1">Retrait</button>' +
          '</div></div>' +
        liste('Prets', d.prets, (p) =>
          '<div class="li"><span class="txt"><b>' + esc(p.id || '') + '</b><span>reste ' + fmt(p.restant ?? p.solde ?? p.montant) + '</span></span>' +
          '<button class="btn ghost" data-pret="' + esc(p.id || '') + '">Rembourser</button></div>') +
        liste('Tontines', d.tontines, (t) =>
          '<div class="li"><span class="txt"><b>' + esc(t.nom || t.id || '') + '</b><span>' + esc(t.id || '') + '</span></span>' +
          '<button class="btn ghost" data-tontine="' + esc(t.id || '') + '">Cotiser</button></div>') +
        liste('Depots a terme', d.dats, (t) =>
          '<div class="li"><span class="txt"><b>' + fmt(t.montant) + '</b><span>' + esc(t.statut || t.echeance || '') + '</span></span></div>') +
        liste('Historique', (d.historique || []).slice(-15).reverse(), (h) =>
          '<div class="li"><span class="txt"><b>' + esc(h.type || h.libelle || 'Operation') + '</b><span>' + esc(h.date || h.timestamp || '') + '</span></span>' +
          '<span class="val">' + fmt(h.montant) + '</span></div>');

  return '<div class="screen" style="padding-bottom:110px">' + head + corps +
    '<button class="btn ghost" data-delier style="margin:0 14px;width:calc(100% - 28px)">Delier cette entreprise</button></div>';
}

async function action(fn, ok) {
  try {
    await fn();
    toast(ok);
    charger(true);
  } catch (e) {
    toast((e && e.message) || 'Operation refusee');
  }
}

function demanderMontant(titre) {
  const v = window.prompt(titre);
  const n = Number(String(v || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function mount(root) {
  qs('[data-back]', root)?.addEventListener('click', () => back());
  const uq = myUq();

  qs('[data-lier]', root)?.addEventListener('click', () => {
    const v = (k) => (qs('[data-f="' + k + '"]', root)?.value || '').trim();
    if (!v('entreprise') || !v('client') || v('jeton').length < 8) {
      toast('Champs incomplets (jeton : 8 caracteres min.)');
      return;
    }
    entEnregistrerLien(uq, { entreprise: v('entreprise'), client: v('client'), jeton: v('jeton') });
    S.asked = false;
    S.dossier = null;
    window.__uqRender?.();
  });

  const lien = entLireLien(uq);
  if (!lien) return;

  qs('[data-delier]', root)?.addEventListener('click', () => {
    entOublierLien(uq);
    S.dossier = null;
    S.asked = false;
    window.__uqRender?.();
  });
  qs('[data-depot]', root)?.addEventListener('click', () => {
    const m = demanderMontant('Montant du depot');
    if (m) action(() => entDepot(lien, m), 'Depot enregistre');
  });
  qs('[data-retrait]', root)?.addEventListener('click', () => {
    const m = demanderMontant('Montant du retrait');
    if (m) action(() => entRetrait(lien, m), 'Retrait enregistre');
  });
  on(root, '[data-pret]', 'click', (el) => {
    const m = demanderMontant('Montant a rembourser');
    if (m) action(() => entRembourser(lien, el.dataset.pret, m), 'Remboursement enregistre');
  });
  on(root, '[data-tontine]', 'click', (el) => {
    action(() => entCotiser(lien, el.dataset.tontine), 'Cotisation enregistree');
  });
}
