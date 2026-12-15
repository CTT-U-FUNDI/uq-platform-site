import { api } from '../core/api.js?v=10';
import { icon, esc, qs } from '../core/dom.js?v=4';
import { back } from '../core/router.js';
import { toast } from '../ui/kit.js';
import { meData, loadMe } from '../core/remote.js';

/* Vérification d'identité (KYC) — 3 étapes, style UQ.
 *
 *   1. Informations : nom, prénom, date de naissance et pays viennent du
 *      compte et NE SONT PAS modifiables — le serveur refuse de les changer
 *      (/api/account/profile/update n'accepte que ville, emploi, bio,
 *      mobile money, pseudo). Seuls l'adresse et le téléphone s'éditent.
 *   2. Document : carte d'identité, passeport ou permis de conduire, avec
 *      les conditions de chaque type, puis photo recto et verso à la caméra.
 *      Chaque face part dans son propre champ (photo_base64, verso_base64).
 *   3. Vidéo de vérification : défi visuel à l'écran, 8 images, contrôle de
 *      vivacité par le moteur, puis envoi du dossier et carte de résultat.
 *
 * Aucune mesure inventée : un chiffre absent s'affiche « non mesuré ». */

const DOCUMENTS = [
  {
    id: 'cni',
    label: 'Carte d’identité',
    note: 'Recto et verso obligatoires. Nom, date de naissance, nationalité.',
    verso: true,
    conditions: 'Carte en cours de validité · les 4 coins visibles · sans reflet',
  },
  {
    id: 'passeport',
    label: 'Passeport',
    note: 'Page avec la photo et la bande de lecture (MRZ). Pas de verso.',
    verso: false,
    conditions: 'Page photo + MRZ · numéro lisible · date d’expiration visible',
  },
  {
    id: 'permis',
    label: 'Permis de conduire',
    note: 'Recto et verso obligatoires. Nom, date de naissance, catégories.',
    verso: true,
    conditions: 'Permis en cours de validité · numéro lisible · sans reflet',
  },
];

const S = {
  etape: 1,
  type: 'cni',
  recto: '',
  verso: '',
  selfie: '',
  vivacite: '',
  analyse: null,
  statut: null,
  bilan: null,
  adresse: null,
  telephone: null,
  document_number: '',
  busy: false,
  asked: false,
};

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

/* Champs figés : ils viennent du cadenas d'inscription et servent à
 * comparer le compte avec la pièce. */
function champsCompte() {
  const d = meData() || {};
  const m = d.me || {};
  const id = d.identity || {};
  const propre = (v) => String(v || '').trim();
  return {
    nom: propre(id.nom),
    prenom: propre(id.prenom),
    date_naissance: propre(id.date_naissance || m.date_naissance),
    pays: propre(id.pays) || 'RDC',
    adresse: S.adresse != null ? S.adresse : propre(m.ville_actuelle || id.lieu_naissance),
    telephone: S.telephone != null ? S.telephone : propre(m.mobile_money_number || m.recovery_phone),
    document_number: S.document_number || '',
  };
}

const docChoisi = () => DOCUMENTS.find((d) => d.id === S.type) || DOCUMENTS[0];

const POURCENT = (v) =>
  typeof v === 'number' ? Math.round(Math.max(0, Math.min(1, v)) * 100) + ' %' : 'non mesuré';

function ligne(label, valeur) {
  return '<div class="tline"><span>' + esc(label) + '</span><b>' + esc(valeur) + '</b></div>';
}

function carteAnalyse(a) {
  if (!a) return '';
  const mesures = a.mesures || {};
  const ocr = a.ocr || null;
  const visage = a.visage || null;
  const coherence = a.coherence || null;
  const champs = (ocr && ocr.champs) || {};
  const lus = Object.keys(champs).filter((k) => champs[k]).slice(0, 8);
  const erreurs = Array.isArray(a.erreurs) ? a.erreurs : [];
  const qualite = ocr && ocr.qualite
    ? 'netteté ' + Math.round((ocr.qualite.sharpness || 0) * 100) +
      ' % · lumière ' + Math.round((ocr.qualite.brightness || 0) * 100) +
      ' % · contraste ' + Math.round((ocr.qualite.contrast || 0) * 100) + ' %'
    : 'non mesurée';
  return '<div class="card tight" style="margin-top:12px" id="kycResultat">' +
    '<div style="padding:12px 14px 6px;display:flex;align-items:center;gap:8px">' +
      '<span style="color:#4da3ff;display:flex">' + icon('kyc') + '</span>' +
      '<b style="font-size:12.5px">Résultat de l’analyse</b></div>' +
    '<div style="padding:0 14px 12px">' +
      ligne('Confiance OCR', POURCENT(mesures.ocr_confidence ?? (ocr && ocr.confidence))) +
      ligne('Similarité visage', POURCENT(mesures.face_similarity ?? (visage && visage.similarity))) +
      ligne('Verdict visage', (visage && visage.verdict) || 'sans verdict') +
      ligne('Cohérence document / compte', POURCENT(coherence && coherence.score)) +
      ligne('Qualité de la pièce', POURCENT(mesures.document_quality) + ' · ' + qualite) +
      ligne('Score global', POURCENT(mesures.overall)) +
      ligne('Champs lus', lus.length ? lus.join(', ') : 'aucun') +
      (erreurs.length
        ? '<p class="tiny" style="margin:8px 0 0;line-height:1.5;color:#ff9d9d">' +
          esc(erreurs.join(' · ')) + '</p>'
        : '') +
      '<p class="tiny" style="margin:8px 0 0;line-height:1.5">Ce que le serveur a lu ' +
        'sur tes images. La décision revient à la file KYC.</p>' +
    '</div></div>';
}

function etatTexte() {
  const s = S.statut;
  if (!s) return '';
  const statut = s.statut || 'AUCUN';
  if (statut === 'Verifie' || statut === 'VERIFIE') return 'Dossier vérifié';
  if (statut === 'EnAttente' || statut === 'EN_ATTENTE') return 'Dossier en attente de décision';
  if (statut === 'Refuse' || statut === 'REFUSE') return 'Dossier refusé';
  return 'Aucun dossier envoyé';
}

/* ---------- morceaux d'écran ---------- */

function filEtapes() {
  const noms = ['Informations', 'Document', 'Vidéo'];
  return '<div style="display:flex;gap:6px;padding:0 14px 12px">' +
    noms.map((n, i) => {
      const k = i + 1;
      const on = S.etape === k;
      const fait = S.etape > k;
      return '<div style="flex:1;text-align:center">' +
        '<div style="height:3px;border-radius:2px;background:' +
          (on || fait ? '#4da3ff' : 'rgba(255,255,255,.14)') + '"></div>' +
        '<div class="tiny" style="margin-top:5px;' + (on ? 'color:var(--txt)' : '') + '">' +
          k + '. ' + esc(n) + '</div></div>';
    }).join('') + '</div>';
}

function champFige(k, label, valeur) {
  return '<label class="v2-auth-field" style="display:block;margin-bottom:12px">' +
    '<span class="v2-auth-label" style="display:flex;align-items:center;gap:5px">' +
      esc(label) +
      '<span style="width:13px;height:13px;color:#7ee2a1;display:inline-flex">' + icon('lock') + '</span></span>' +
    '<input data-fige="' + k + '" value="' + esc(valeur) + '" disabled ' +
      'style="width:100%;background:rgba(255,255,255,.04);border:1px solid var(--line);' +
      'border-radius:12px;color:var(--txt);opacity:.65;padding:10px;font:inherit"/>' +
    '<div class="tiny" style="margin-top:4px">Vérifié sur ta pièce — non modifiable</div>' +
  '</label>';
}

function champLibre(k, label, valeur, ph, type) {
  return '<label class="v2-auth-field" style="display:block;margin-bottom:12px">' +
    '<span class="v2-auth-label">' + esc(label) + '</span>' +
    '<input data-k="' + k + '" type="' + (type || 'text') + '" maxlength="80" ' +
      'placeholder="' + esc(ph) + '" value="' + esc(valeur) + '" ' +
      'style="width:100%;background:var(--card);border:1px solid var(--line);' +
      'border-radius:12px;color:var(--txt);padding:10px;font:inherit"/>' +
  '</label>';
}

function etapeInfos() {
  const c = champsCompte();
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Tes informations</b>' +
      '<div class="tiny" style="margin-top:2px">Nom, prénom, naissance et pays viennent ' +
      'de ton compte. Ils ne changent pas : ils servent à comparer avec ta pièce.</div></div>' +
    '<div style="padding:10px 14px 2px">' +
      champFige('nom', 'Nom', c.nom) +
      champFige('prenom', 'Prénom', c.prenom) +
      champFige('date_naissance', 'Date de naissance', c.date_naissance) +
      champFige('pays', 'Pays', c.pays) +
      champLibre('adresse', 'Adresse / ville', c.adresse, 'Ex. Kalemie') +
      champLibre('telephone', 'Téléphone', c.telephone, 'Ex. +243…') +
    '</div></div>' +
    '<button class="btn" data-suivant style="width:calc(100% - 28px);margin:0 14px">Continuer</button>';
}

function vignette(data, forme) {
  return '<span style="width:' + (forme === 'ronde' ? '60px' : '96px') + ';height:60px;' +
    (forme === 'ronde' ? 'height:60px;border-radius:50%;' : 'border-radius:10px;') +
    'overflow:hidden;display:grid;place-items:center;background:rgba(255,255,255,.06);' +
    'border:1px solid var(--line2)">' +
    (data ? '<img src="' + esc(data) + '" alt="" style="width:100%;height:100%;object-fit:cover"/>'
      : icon(forme === 'ronde' ? 'user' : 'image')) + '</span>';
}

function etapeDocument() {
  const d = docChoisi();
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Type de document</b>' +
      '<div class="tiny" style="margin-top:2px">Choisis la pièce que tu vas photographier.</div></div>' +
    '<div style="padding:0 14px 12px">' +
      DOCUMENTS.map((doc) =>
        '<button class="li" data-doc="' + doc.id + '" style="border-radius:12px;margin-bottom:6px;' +
          'border:1px solid ' + (S.type === doc.id ? '#4da3ff' : 'var(--line)') + '">' +
          '<span class="ico" style="color:' + (S.type === doc.id ? '#4da3ff' : 'inherit') + '">' +
            icon('kyc') + '</span>' +
          '<span class="txt"><b>' + esc(doc.label) + '</b><span>' + esc(doc.note) + '</span></span>' +
          (S.type === doc.id ? '<span class="val" style="color:#4da3ff">choisi</span>' : '') +
        '</button>').join('') +
      '<p class="tiny" style="margin:6px 0 0;line-height:1.5">' + esc(d.conditions) + '</p>' +
    '</div></div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Numéro du document</b>' +
        '<div class="tiny" style="margin-top:2px">Il doit être identique à celui écrit sur la pièce.</div></div>' +
      '<div style="padding:4px 14px 12px">' +
        '<input data-k="document_number" maxlength="40" placeholder="Ex. numéro de la carte" ' +
          'value="' + esc(S.document_number || '') + '" ' +
          'style="width:100%;background:var(--card);border:1px solid var(--line);' +
          'border-radius:12px;color:var(--txt);padding:10px;font:inherit"/></div></div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Photos de la pièce</b>' +
        '<div class="tiny" style="margin-top:2px">Pose la pièce à plat, les quatre coins visibles.</div></div>' +
      '<div style="display:flex;align-items:center;gap:12px;padding:4px 14px 8px">' +
        vignette(S.recto) +
        '<div style="flex:1"><b style="font-size:12.5px">Recto</b>' +
          '<div class="tiny">' + (S.recto ? 'photo ajoutée' : 'obligatoire') + '</div></div>' +
        '<button class="btn ghost" data-recto>' + (S.recto ? 'Refaire' : 'Photographier') + '</button>' +
        '<input type="file" id="kycRecto" accept="image/*" capture="environment" style="display:none"/>' +
      '</div>' +
      (d.verso
        ? '<div style="display:flex;align-items:center;gap:12px;padding:4px 14px 12px">' +
            vignette(S.verso) +
            '<div style="flex:1"><b style="font-size:12.5px">Verso</b>' +
              '<div class="tiny">' + (S.verso ? 'photo ajoutée' : 'obligatoire') + '</div></div>' +
            '<button class="btn ghost" data-verso>' + (S.verso ? 'Refaire' : 'Photographier') + '</button>' +
            '<input type="file" id="kycVerso" accept="image/*" capture="environment" style="display:none"/>' +
          '</div>'
        : '<p class="tiny" style="margin:0 14px 12px">Le passeport n’a pas de verso : ' +
          'la page photo suffit.</p>') +
    '</div>' +

    '<div style="display:flex;gap:8px;padding:0 14px">' +
      '<button class="btn ghost" data-precedent style="flex:1">Retour</button>' +
      '<button class="btn" data-suivant style="flex:1">Continuer</button>' +
    '</div>';
}

function etapeVideo() {
  return '<div class="card tight" style="margin-bottom:12px">' +
    '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Vidéo de vérification</b>' +
      '<div class="tiny" style="margin-top:2px">La caméra s’ouvre. Un défi s’affiche : ' +
      'il change à chaque essai. Garde le visage dans le cadre, puis bouge légèrement.</div></div>' +
    '<div style="display:flex;align-items:center;gap:12px;padding:4px 14px 12px">' +
      vignette(S.selfie, 'ronde') +
      '<div style="flex:1"><b style="font-size:12.5px">' +
        (S.vivacite ? 'Vivacité confirmée' : 'Pas encore fait') + '</b>' +
        '<div class="tiny">' + (S.vivacite ? 'session validée par le moteur' : 'environ 5 secondes') + '</div></div>' +
      '<button class="btn ghost" data-selfie>' + (S.vivacite ? 'Refaire' : 'Démarrer') + '</button>' +
    '</div>' +
    (!S.vivacite && S.bilan && Array.isArray(S.bilan.reasons) && S.bilan.reasons.length
      ? '<p class="tiny" style="margin:0 14px 12px;line-height:1.5;color:#ff9d9d">' +
        esc('Refusé : ' + S.bilan.reasons.join(', ')) + '</p>'
      : '') +
    '</div>' +

    '<button class="btn" data-envoi style="width:calc(100% - 28px);margin:0 14px' +
      (S.vivacite && !S.busy ? '' : ';opacity:.45') + '"' +
      (S.vivacite && !S.busy ? '' : ' disabled') + '>' +
      (S.busy ? 'Envoi et analyse…' : 'Envoyer le dossier') + '</button>' +
    '<div style="display:flex;gap:8px;padding:12px 14px 0">' +
      '<button class="btn ghost" data-precedent style="flex:1">Retour</button></div>' +
    carteAnalyse(S.analyse);
}

export function render() {
  const uq = myUq();
  return '<div class="screen" style="padding-bottom:110px">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Vérification d’identité</h1><div style="width:34px"></div>' +
    '</div>' +

    '<div class="shieldrow"><span>' + icon('shield') + '</span><span>' +
      '<span class="b">' + esc(etatTexte() || 'Dossier KYC') + '</span><br/>' +
      '<span class="s">' + esc(uq || 'compte non connecté') + '</span></span></div>' +

    filEtapes() +
    (S.etape === 1 ? etapeInfos() : S.etape === 2 ? etapeDocument() : etapeVideo()) +
  '</div>';
}

/* ---------- utilitaires ---------- */

function compresser(file, maxPx, cb) {
  const img = new Image();
  const rd = new FileReader();
  rd.onload = () => {
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * scale);
      cv.height = Math.round(img.height * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      cb(cv.toDataURL('image/jpeg', 0.82));
    };
    img.src = rd.result;
  };
  rd.readAsDataURL(file);
}

const sansEntete = (dataUrl) => String(dataUrl || '').split(',')[1] || '';

function chargerImage(src) {
  return new Promise((r) => {
    const img = new Image();
    img.onload = () => r(img);
    img.onerror = () => r(null);
    img.src = src;
  });
}

/* ---------- vidéo de vérification ---------- */
async function lancerSelfie() {
  const layer = qs('#layer');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('Caméra indisponible sur cet appareil');
    return;
  }
  let session = null;
  try {
    session = await api('/api/kyc/live/session', { method: 'POST', body: '{}' });
  } catch (err) {
    toast(err && err.message ? err.message : 'Moteur de vérification indisponible');
    return;
  }
  const s = (session && (session.data || session)) || null;
  if (!s || !s.session || !s.template) {
    toast('Session de vérification impossible');
    return;
  }

  layer.innerHTML =
    '<div class="scrim" style="padding:0"><div style="position:relative;width:100%;height:100%;background:#000">' +
      '<video id="kycVideo" playsinline autoplay muted style="width:100%;height:100%;object-fit:cover"></video>' +
      '<img id="kycDefi" src="data:image/jpeg;base64,' + s.template + '" alt="" ' +
        'style="position:absolute;left:' + (s.rect.cx * 100) + '%;top:' + (s.rect.cy * 100) + '%;' +
        'width:' + (s.rect.w * 100) + '%;transform:translate(-50%,-50%)"/>' +
      '<div style="position:absolute;left:0;right:0;top:calc(16px + env(safe-area-inset-top,0px));' +
        'text-align:center;color:#fff;font-size:13px;padding:0 24px">' +
        esc(s.texte || 'Regarde la caméra') + '</div>' +
      '<div id="kycCompte" style="position:absolute;left:0;right:0;bottom:24px;text-align:center;' +
        'color:#fff;font-weight:800;font-size:15px"></div>' +
      '<button class="btn ghost" id="kycAnnule" style="position:absolute;left:14px;bottom:14px">Annuler</button>' +
    '</div></div>';

  const video = qs('#kycVideo');
  const compte = qs('#kycCompte');
  let stream = null;
  let arret = false;
  const stop = () => {
    arret = true;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    layer.innerHTML = '';
  };
  qs('#kycAnnule')?.addEventListener('click', stop);

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch {
    stop();
    toast('Accès caméra refusé');
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => {});

  /* Le défi doit être DANS l'image : on dessine le gabarit sur chaque photo. */
  const gabarit = await chargerImage('data:image/jpeg;base64,' + s.template);

  const cv = document.createElement('canvas');
  const frames = [];
  const prises = 8;
  for (let i = 0; i < prises; i++) {
    if (arret) return;
    compte.textContent = String(prises - i);
    const w = video.videoWidth || 480;
    const h = video.videoHeight || 480;
    const scale = Math.min(1, 480 / Math.max(w, h));
    cv.width = Math.round(w * scale);
    cv.height = Math.round(h * scale);
    const ctx = cv.getContext('2d');
    ctx.drawImage(video, 0, 0, cv.width, cv.height);
    if (gabarit && gabarit.naturalWidth) {
      const largeur = cv.width * (s.rect.w || 0.88);
      const hauteur = s.ratio > 0 ? largeur / s.ratio : largeur * 0.2;
      ctx.drawImage(
        gabarit,
        cv.width * (s.rect.cx || 0.5) - largeur / 2,
        cv.height * (s.rect.cy || 0.82) - hauteur / 2,
        largeur,
        hauteur
      );
    }
    frames.push(sansEntete(cv.toDataURL('image/jpeg', 0.75)));
    await new Promise((r) => setTimeout(r, 220));
  }
  compte.textContent = 'Vérification…';

  let bilan = null;
  try {
    bilan = await api('/api/kyc/live/check', {
      method: 'POST',
      body: JSON.stringify({ session: s.session, frames }),
    });
  } catch (err) {
    stop();
    toast(err && err.message ? err.message : 'Contrôle de vivacité refusé');
    return;
  }
  stop();
  const d = (bilan && (bilan.data || bilan)) || null;
  if (!d || d.ok !== true) {
    S.bilan = d || {};
    toast('Vivacité non confirmée');
    window.__uqRender?.();
    return;
  }
  S.bilan = null;
  S.vivacite = s.session;
  S.selfie = 'data:image/jpeg;base64,' + frames[Math.floor(frames.length / 2)];
  toast('Vivacité confirmée');
  window.__uqRender?.();
}

/* ---------- envoi ---------- */
async function envoyer() {
  const uq = myUq();
  const c = champsCompte();
  if (!S.document_number) {
    toast('Numéro du document obligatoire');
    S.etape = 2;
    window.__uqRender?.();
    return;
  }
  if (!S.vivacite) {
    toast('Vidéo de vérification obligatoire');
    return;
  }
  S.busy = true;
  S.analyse = null;
  window.__uqRender?.();
  try {
    const r = await api('/api/core/verify-identity', {
      method: 'POST',
      body: JSON.stringify({
        uq_number: uq,
        nom: c.nom,
        prenom: c.prenom,
        date_naissance: c.date_naissance,
        pays: c.pays,
        adresse: c.adresse,
        telephone: c.telephone,
        document_number: S.document_number,
        photo_base64: sansEntete(S.recto),
        verso_base64: sansEntete(S.verso),
        selfie_base64: sansEntete(S.selfie),
        session_vivacite: S.vivacite,
      }),
    });
    const d = (r && (r.data || r)) || {};
    S.analyse = d.analyse || null;
    S.statut = { statut: d.statut || 'EnAttente' };
    toast(d.message || 'Dossier envoyé');
    /* Une session de vivacité ne sert qu'une fois : on repart à zéro. */
    S.vivacite = '';
  } catch (err) {
    toast(err && err.message ? err.message : 'Envoi impossible');
  } finally {
    S.busy = false;
    window.__uqRender?.();
  }
}

/* ---------- montage ---------- */
function garderValeurs(root) {
  /* Le numéro est saisi à l'étape 2 : on le garde avant un re-render. */
  const el = qs('[data-k="document_number"]', root);
  if (el) S.document_number = (el.value || '').trim();
}

export function mount(root) {
  void loadMe();
  qs('[data-back]', root)?.addEventListener('click', () => back());

  if (!S.asked) {
    S.asked = true;
    const uq = myUq();
    if (uq) {
      api('/api/kyc/statut/' + encodeURIComponent(uq))
        .then((r) => {
          const d = (r && (r.data || r)) || {};
          if (d && d.statut) {
            S.statut = d;
            window.__uqRender?.();
          }
        })
        .catch(() => {});
    }
  }

  /* Étape 1 */
  qs('[data-suivant]', root)?.addEventListener('click', () => {
    if (S.etape === 1) {
      const adresse = (qs('[data-k="adresse"]', root) || {}).value;
      const telephone = (qs('[data-k="telephone"]', root) || {}).value;
      if (adresse != null) S.adresse = String(adresse).trim();
      if (telephone != null) S.telephone = String(telephone).trim();
      S.etape = 2;
      window.__uqRender?.();
      return;
    }
    garderValeurs(root);
    if (!S.document_number) { toast('Numéro du document obligatoire'); return; }
    if (!S.recto) { toast('Photo du recto obligatoire'); return; }
    if (docChoisi().verso && !S.verso) { toast('Photo du verso obligatoire'); return; }
    S.etape = 3;
    window.__uqRender?.();
  });
  qs('[data-precedent]', root)?.addEventListener('click', () => {
    garderValeurs(root);
    S.etape = Math.max(1, S.etape - 1);
    window.__uqRender?.();
  });

  /* Étape 2 */
  root.querySelectorAll('[data-doc]').forEach((b) => {
    b.addEventListener('click', () => {
      garderValeurs(root);
      S.type = b.dataset.doc;
      /* Changer de type retire un verso qui ne sert plus. */
      if (!docChoisi().verso) S.verso = '';
      window.__uqRender?.();
    });
  });
  qs('[data-recto]', root)?.addEventListener('click', () => qs('#kycRecto', root)?.click());
  qs('#kycRecto', root)?.addEventListener('change', () => {
    const f = qs('#kycRecto', root)?.files?.[0];
    if (!f) return;
    garderValeurs(root);
    compresser(f, 1400, (data) => { S.recto = data; window.__uqRender?.(); });
  });
  qs('[data-verso]', root)?.addEventListener('click', () => qs('#kycVerso', root)?.click());
  qs('#kycVerso', root)?.addEventListener('change', () => {
    const f = qs('#kycVerso', root)?.files?.[0];
    if (!f) return;
    garderValeurs(root);
    compresser(f, 1400, (data) => { S.verso = data; window.__uqRender?.(); });
  });

  /* Étape 3 */
  qs('[data-selfie]', root)?.addEventListener('click', () => { void lancerSelfie(root); });
  qs('[data-envoi]', root)?.addEventListener('click', () => { void envoyer(); });
}
