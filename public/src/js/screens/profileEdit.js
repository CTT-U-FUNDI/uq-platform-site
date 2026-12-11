import { meData, loadMe } from '../core/remote.js';
import { profileUpdate, avatarSet, coverSet, preferencesGet, preferencesSet } from '../core/api.js?v=9';
import { icon, esc, qs } from '../core/dom.js?v=3';
import { back } from '../core/router.js';
import { toast } from '../ui/kit.js';

/* Édition du profil — tout est réel :
 *  - champs publics  → POST /api/account/profile/update
 *  - photo            → dataURL → POST /api/account/avatar/set (≤ 1,5 Mo)
 *  - visibilités      → POST /api/account/preferences (privacy_*)
 * La couverture (cover_url) arrive avec la route backend dédiée. */

const CHAMPS = [
  { k: 'pseudo', label: 'Pseudo public', ph: 'ex. mara_kin', note: 'Visible partout (flux, chat, wallet) — modifiable 1 fois tous les 7 jours.' },
  { k: 'description', label: 'Bio', ph: 'Décris-toi en quelques mots…', long: true },
  { k: 'emploi', label: 'Métier / activité', ph: 'Ex. couturière, mécanicien…' },
  { k: 'ville_actuelle', label: 'Ville actuelle', ph: 'Ex. Kinshasa' },
  { k: 'ville_provenance', label: 'Ville d’origine', ph: 'Ex. Lubumbashi' },
];

export const VISIBILITE = [
  { k: 'privacy_real_name', label: 'Nom réel' },
  { k: 'privacy_description', label: 'Bio' },
  { k: 'privacy_city', label: 'Ville actuelle' },
  { k: 'privacy_origin_city', label: 'Ville d’origine' },
  { k: 'privacy_occupation', label: 'Métier' },
  { k: 'privacy_marital_status', label: 'Situation' },
  { k: 'privacy_mobile_money_number', label: 'Numéro mobile money' },
  { k: 'privacy_trading_currency', label: 'Devise de trading' },
];

export const NIVEAUX = [['private', 'Privé'], ['friends', 'Amis'], ['public', 'Public']];

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

export function render() {
  const d = meData();
  const m = (d && d.me) || {};
  const st = (window.__uqStats || null);
  /* Couverture : reglage du compte lu par /api/me (settings.cover_url).
   * window.__uqStats n'existe plus : ne jamais dependre d'une variable
   * globale non remplie. */
  const settingsMap = {};
  (((d && d.settings) || [])).forEach((x) => { if (x && x.key) settingsMap[x.key] = x.value || ''; });
  const meCover = settingsMap.cover_url || (m && m.cover_url) || '';

  const fields = CHAMPS.map((c) =>
    '<label class="v2-auth-field" style="display:block;margin-bottom:12px">' +
      '<span class="v2-auth-label">' + esc(c.label) + '</span>' +
      (c.long
        ? '<textarea data-f="' + c.k + '" rows="3" maxlength="500" placeholder="' + esc(c.ph) + '" ' +
          'style="width:100%;background:var(--card);border:1px solid var(--line);border-radius:12px;color:var(--txt);padding:10px;font:inherit;resize:vertical">' + esc(m[c.k] || (c.k === 'pseudo' ? (localStorage.getItem('uq_pseudo') || '') : '')) + '</textarea>'
        : '<input data-f="' + c.k + '" maxlength="80" placeholder="' + esc(c.ph) + '" value="' + esc(m[c.k] || (c.k === 'pseudo' ? (localStorage.getItem('uq_pseudo') || '') : '')) + '" ' +
          'style="width:100%;background:var(--card);border:1px solid var(--line);border-radius:12px;color:var(--txt);padding:10px;font:inherit"/>') +
      (c.note ? '<div class="tiny" style="margin-top:4px">' + esc(c.note) + '</div>' : '') +
    '</label>').join('');

  const vis = VISIBILITE.map((v) =>
    '<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line)">' +
      '<span style="font-size:12.5px">' + esc(v.label) + '</span>' +
      '<select data-vis="' + v.k + '" style="background:var(--card);border:1px solid var(--line);border-radius:8px;color:var(--txt);padding:5px 8px;font-size:12px">' +
        NIVEAUX.map(([val, lab]) => '<option value="' + val + '">' + lab + '</option>').join('') +
      '</select>' +
    '</div>').join('');

  const coverUrl = meCover || (st && st.cover_url) || '';

  return '<div class="screen" style="padding-bottom:110px">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Modifier le profil</h1><div style="width:34px"></div>' +
    '</div>' +
    '<div class="card" style="margin-bottom:12px;overflow:hidden">' +
      '<div id="covPrev" style="height:110px;background:' + (coverUrl ? 'center/cover no-repeat url(' + esc(coverUrl) + ')' : 'linear-gradient(135deg,#2a3b5c,#1a2332)') + ';position:relative">' +
        '<button class="btn ghost" data-cover style="position:absolute;right:10px;bottom:10px;font-size:12px">Couverture</button>' +
        '<input type="file" id="covFile" accept="image/*" style="display:none">' +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:12px;padding:12px 14px">' +
        '<span id="avaPrev" style="width:56px;height:56px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:rgba(255,255,255,.06);font-size:24px;margin-top:-38px;border:3px solid var(--card)">' +
          (m.photo_url ? '<img src="' + esc(m.photo_url) + '" style="width:100%;height:100%;object-fit:cover"/>' : '🧑🏽') +
        '</span>' +
        '<div style="flex:1"><b style="font-size:13px">Photo de profil</b>' +
          '<div class="tiny">JPG/PNG, compressée automatiquement</div></div>' +
        '<button class="btn ghost" data-avatar>Choisir</button>' +
        '<input type="file" id="avaFile" accept="image/*" style="display:none">' +
      '</div>' +
      fields +
    '</div>' +
    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Visibilité</b>' +
        '<div class="tiny" style="margin-top:2px">Qui voit chaque information sur ton profil public</div></div>' +
      '<div style="padding:0 14px 10px">' + vis + '</div>' +
    '</div>' +
    '<button class="btn" data-save style="width:calc(100% - 28px);margin:0 14px">Enregistrer</button>' +
  '</div>';
}

export function mount(root) {
  const uq = myUq();
  void loadMe(true);

  qs('[data-back]', root)?.addEventListener('click', () => back());

  /* Images → dataURL compressé → avatar_set / cover_set */
  let avatarData = null;
  let coverData = null;

  const pickImage = (inputId, maxPx, onReady, onPreview) => {
    const input = qs('#' + inputId, root);
    if (!input) return;
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const img = new Image();
      const rd = new FileReader();
      rd.onload = () => {
        img.onload = () => {
          const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.width * scale);
          cv.height = Math.round(img.height * scale);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          const data = cv.toDataURL('image/jpeg', 0.82);
          onReady(data);
          onPreview(data);
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    });
  };

  qs('[data-avatar]', root)?.addEventListener('click', () => qs('#avaFile', root)?.click());
  qs('[data-cover]', root)?.addEventListener('click', () => qs('#covFile', root)?.click());

  pickImage('avaFile', 512, (d) => { avatarData = d; }, (data) => {
    const prev = qs('#avaPrev', root);
    if (prev) prev.innerHTML = '<img src="' + data + '" style="width:100%;height:100%;object-fit:cover"/>';
  });
  pickImage('covFile', 1200, (d) => { coverData = d; }, (data) => {
    const prev = qs('#covPrev', root);
    if (prev) prev.style.background = 'center/cover no-repeat url(' + data + ')';
  });

  qs('[data-save]', root)?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const m = (meData() && meData().me) || {};
    const payload = { uq_number: uq };
    root.querySelectorAll('[data-f]').forEach((el) => {
      const v = (el.value || '').trim();
      const cur = ((m[el.dataset.f] || '') + '').trim();
      if (el.dataset.f === 'pseudo') {
        if (v && v !== cur) payload.pseudo = v;
      } else if (v !== cur) {
        payload[el.dataset.f] = v;
      }
    });
    const prefs = {};
    root.querySelectorAll('[data-vis]').forEach((el) => { prefs[el.dataset.vis] = el.value; });
    try {
      if (Object.keys(payload).length > 1) {
        try {
          await profileUpdate(payload);
          if (payload.pseudo) localStorage.setItem('uq_pseudo', payload.pseudo);
        } catch (err) {
          if (payload.pseudo && Object.keys(payload).length > 2) {
            const rest = { ...payload };
            delete rest.pseudo;
            await profileUpdate(rest);
            toast('Pseudo refusé, autres champs enregistrés');
          } else {
            throw err;
          }
        }
      }
      if (avatarData) await avatarSet(uq, avatarData);
      if (coverData) await coverSet(uq, coverData);
      if (Object.keys(prefs).length) {
        try { await preferencesSet({ uq_number: uq, ...prefs }); }
        catch (err) { console.warn('[profil] preferences', err); }
      }
      await loadMe(true);
      toast('Profil enregistré');
      back();
    } catch (err) {
      btn.disabled = false;
      toast(err && err.message ? err.message : 'Enregistrement impossible');
    }
  });

  /* Pré-remplit les visibilités actuelles. */
  preferencesGet(uq).then((d) => {
    const prefs = (d && (d.preferences || d.settings || d)) || {};
    root.querySelectorAll('[data-vis]').forEach((el) => {
      const cur = prefs[el.dataset.vis];
      if (cur && NIVEAUX.some(([v]) => v === cur)) el.value = cur;
    });
  }).catch(() => {});
}
