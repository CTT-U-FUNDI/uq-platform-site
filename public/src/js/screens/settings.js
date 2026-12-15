import { state, save, resetAll, fmtUsd, RATE } from '../core/store.js?v=2';
import { cachedRate, ratesLiveCached, rateValue } from '../core/api.js?v=9';
import { clearSession, setToken } from '../core/api.js?v=9';
import { meData, loadMe } from '../core/remote.js';
import { icon, esc, on, qs } from '../core/dom.js?v=4';
import { back, go } from '../core/router.js';
import { toast, sheet, confirmDialog } from '../ui/kit.js';
import { THEMES, setTheme } from '../core/theme.js';
import { preferencesGet, preferencesSet, pinSet, pinStatus, chatV2Contacts, get as apiGet, post as apiPost } from '../core/api.js?v=9';
import { VISIBILITE, NIVEAUX } from './profileEdit.js';

const OWNER_UQ = 'UQ-00000001';
const switchStateOf = (uq) => {
  const cur = String(uq || '').toUpperCase();
  if (cur === OWNER_UQ) return 'profil2';
  /* Session ouverte par bascule : le terminal connaît son propriétaire. */
  let from = '';
  try { from = (localStorage.getItem('uq_switched_from') || '').toUpperCase(); } catch {}
  if (from === OWNER_UQ && cur) return 'owner';
  /* Un compte normal ne voit jamais le bouton, même si des clés persistent. */
  return null;
};

function accountLine() {
  const d = meData();
  const m = d && d.me;
  const uq = (m && m.uq_number) || localStorage.getItem('uq_number') || '—';
  const pseudo = (m && m.pseudo) || localStorage.getItem('uq_pseudo') || '';
  const ville = (m && (m.ville_actuelle || m.ville_provenance)) || '';
  return { uq, pseudo, ville };
}

export function render() {
  const p = state.prefs;
  const acc = accountLine();
  /* Taux affiché = dernier taux LIVE connu (cachedRate) ; RATE n'est
   * qu'un repli hors-ligne. */
  const cdfLive = cachedRate('CDF') || RATE;
  return '<div class="screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Paramètres</h1>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 4px" class="eyebrow">Compte</div>' +
      '<div class="li"><span class="ico">' + icon('user') + '</span>' +
        '<span class="txt"><b>' + esc(acc.pseudo ? 'uq@' + acc.pseudo : acc.uq) + '</b><span>' + esc(acc.uq) + (acc.ville ? ' · ' + esc(acc.ville) : '') + '</span></span>' +
        '<span class="val" style="color:#7ee2a1">UQ</span></div>' +
      '<button class="li" data-entreprise><span class="ico">' + icon('building') + '</span>' +
        '<span class="txt"><b>Entreprise</b><span>microfinance, coopec : solde, prets, tontines</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
      '<button class="li" data-kyc><span class="ico">' + icon('shield') + '</span>' +
        '<span class="txt"><b>Vérification d’identité</b><span>KYC · pièce + selfie analysés par UQ</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
      '<button class="li" data-pin><span class="ico">' + icon('lock') + '</span>' +
        '<span class="txt"><b>Code du coffre</b><span>4 ou 6 chiffres · modifiable</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
      '<div class="li" data-chatpinprive><span class="ico">' + icon('chat') + '</span>' +
        '<span class="txt"><b>PIN du chat privé</b><span>verrouille la catégorie Privés · désactivé par défaut pour les nouvelles conversations</span></span>' +
        '<button class="switch ' + ((localStorage.getItem('uq.chatpinprive.' + (localStorage.getItem('uq_number') || '')) === '1') ? 'on' : '') + '" data-chatpinprive-sw aria-label="Activer le PIN du chat privé"></button></div>' +
      '<button class="li" data-privacy-open><span class="ico">' + icon('shield') + '</span>' +
        '<span class="txt"><b>Confidentialité du profil</b><span>qui voit tes infos sur ton profil public</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
      (switchStateOf(acc.uq) === 'profil2'
        ? '<button class="li" data-switch-open><span class="ico">' + icon('users') + '</span>' +
          '<span class="txt"><b>Basculer vers Profil 2</b><span>Coffre Propriétaire → Coffre Personnel</span></span>' +
          '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>'
        : switchStateOf(acc.uq) === 'owner'
          ? '<button class="li" data-switch-open><span class="ico">' + icon('users') + '</span>' +
            '<span class="txt"><b>Basculer vers Profil 1</b><span>Coffre Personnel → Coffre Propriétaire</span></span>' +
            '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>'
          : '') +
      '<button class="li" data-searchvis><span class="ico">' + icon('search') + '</span>' +
        '<span class="txt"><b>Qui peut me trouver</b><span>ta visibilité dans la recherche du chat</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 4px" class="eyebrow">Apparence</div>' +
      '<div class="li" style="padding-bottom:2px"><span class="ico">' + icon('sparkle') + '</span>' +
        '<span class="txt"><b>Thème</b><span>auto (système), clair ou sombre</span></span></div>' +
      '<div class="segs" style="margin:2px 14px 12px">' + THEMES.map((t) =>
        '<button class="seg ' + ((p.theme || 'auto') === t.id ? 'on' : '') + '" data-theme="' + t.id + '">' + t.label + '</button>').join('') + '</div>' +
      '<div class="li"><span class="ico">' + icon('play') + '</span>' +
        '<span class="txt"><b>Animations</b><span>guides animés et transitions</span></span>' +
        '<button class="switch ' + (p.animations ? 'on' : '') + '" data-sw="anim"></button></div>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 4px" class="eyebrow">Préférences</div>' +
      '<div class="li"><span class="ico">' + icon('wallet') + '</span>' +
        '<span class="txt"><b>Devise d’affichage</b><span>conversion auto · 1 $ = ' +
        (cdfLive > 0 ? cdfLive.toLocaleString('fr-FR') + ' FC' + (cachedRate('CDF') ? ' · live' : '') : 'taux indisponible') + '</span></span>' +
        '<select class="inp" data-cur style="width:86px;padding:7px 9px;font-size:11px">' +
          '<option ' + (p.devise === 'USD' ? 'selected' : '') + '>USD</option>' +
          '<option ' + (p.devise === 'CDF' ? 'selected' : '') + '>CDF</option></select></div>' +
      '<div class="li"><span class="ico">' + icon('bell') + '</span>' +
        '<span class="txt"><b>Notifications</b><span>offres, séquestres, messages</span></span>' +
        '<button class="switch ' + (p.notifs !== false ? 'on' : '') + '" data-sw="notifs"></button></div>' +
      '<div class="li"><span class="ico">' + icon('chat') + '</span>' +
        '<span class="txt"><b>Langue</b><span>Français (RDC)</span></span>' +
        '<span class="val">FR</span></div>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 4px" class="eyebrow">Session</div>' +
      '<button class="li" data-logout><span class="ico" style="background:rgba(239,68,68,.14);color:#ff9d9d">' + icon('lock') + '</span>' +
        '<span class="txt"><b style="color:#ff9d9d">Se déconnecter</b><span>retour à la connexion UQ</span></span></button>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 4px" class="eyebrow">Données locales</div>' +
      '<button class="li" data-reset><span class="ico" style="background:rgba(239,68,68,.14);color:#ff9d9d">' + icon('refresh') + '</span>' +
        '<span class="txt"><b style="color:#ff9d9d">Réinitialiser l’app</b><span>efface l’état local de ce navigateur</span></span></button>' +
    '</div>' +

    '<p class="tiny" style="text-align:center;padding:6px 20px 20px">UQ · frontend simulation branché sur l’API réelle.</p>' +
  '</div>';
}

export function mount(root) {
  loadMe().then(() => window.__uqRender?.());
  /* Précharge le taux live partagé — met à jour l'affichage au retour. */
  ratesLiveCached().then((d) => {
    const cdf = rateValue(d && d.rates && d.rates.CDF);
    if (cdf) window.__uqRender?.();
  });
  qs('[data-back]', root)?.addEventListener('click', () => back());

  /* Vérification d'identité : écran de la sim (/kyc), même style que
   * le reste de l'app. */
  qs('[data-kyc]', root)?.addEventListener('click', () => go('/kyc'));

  qs('[data-logout]', root)?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Se déconnecter ?',
      text: 'Tu seras ramené à l’écran de connexion UQ.',
      ok: 'Déconnexion',
      danger: true
    });
    if (!ok) return;
    clearSession();
    try { localStorage.removeItem('uq_token'); } catch {}
    location.href = '/';
  });

  on(root, '[data-theme]', 'click', (el) => {
    const id = el.dataset.theme;
    setTheme(id);
    window.__uqRender?.();
    toast('Thème : ' + (THEMES.find((t) => t.id === id) || {}).label);
  });

  on(root, '[data-sw]', 'click', (el) => {
    const key = el.dataset.sw;
    if (key === 'anim') {
      state.prefs.animations = !state.prefs.animations;
      document.documentElement.classList.toggle('still', !state.prefs.animations);
      el.classList.toggle('on', state.prefs.animations);
    } else if (key === 'notifs') {
      state.prefs.notifs = state.prefs.notifs === false;
      el.classList.toggle('on', state.prefs.notifs !== false);
    }
    save();
  });

  /* Confidentialité réelle : les 8 clés privacy_* du backend,
   * sauvegardées via POST /api/account/preferences. */
  qs('[data-privacy-open]', root)?.addEventListener('click', async () => {
    const uq = localStorage.getItem('uq_number') || '';
    let prefs = {};
    try {
      const d = await preferencesGet(uq);
      prefs = (d && (d.preferences || d.settings || d)) || {};
    } catch {}
    const m = sheet({
      title: 'Confidentialité du profil',
      lead: 'Qui peut voir chaque information sur ton profil public.',
      body: VISIBILITE.map((v) =>
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)">' +
          '<span style="font-size:12.5px">' + esc(v.label) + '</span>' +
          '<select data-vis="' + v.k + '" style="background:var(--card);border:1px solid var(--line);border-radius:8px;color:var(--txt);padding:5px 8px;font-size:12px">' +
            NIVEAUX.map(([val, lab]) => {
              const cur = prefs[v.k] || 'public';
              return '<option value="' + val + '"' + (cur === val ? ' selected' : '') + '>' + lab + '</option>';
            }).join('') +
          '</select></div>').join('')
    });
    m.card.querySelectorAll('[data-vis]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          await preferencesSet({ uq_number: uq, [sel.dataset.vis]: sel.value });
          toast('Visibilité enregistrée');
        } catch (err) {
          toast(err && err.message ? err.message : 'Enregistrement impossible');
        }
      });
    });
  });

  /* Qui peut me trouver dans la recherche : search_visibility
   * (all|none|friends|all_except|friends_except) + exceptions CSV. */
  /* Basculer vers Profil 2 / Profil 1 : copie du bouton v2
   * (ProfileSwitchSheet) dans les réglages actuels.
   * - Le numéro visé vient de l'API owner (/distribution/delis pour
   *   profil 2, /distribution/treasury pour propriétaire), sinon de la
   *   mémoire du terminal ; saisie manuelle en dernier recours.
   * - L'email visé vient de la même API ou de la mémoire. Il n'est
   *   demandé que s'il est inconnu.
   * - Le mot de passe tapé est celui de l'autre compte. Il n'est jamais
   *   gardé.
   * - Trois temps comme une connexion : step1 (avec l'en-tête
   *   X-Switch-From = numéro de la session actuelle), step2 (email +
   *   mot de passe, jusqu'à 3 tours si « attempt_required »), finalize.
   *   Le nouveau jeton remplace l'ancien.
   * - Bouton visible seulement : session propriétaire (vers profil 2),
   *   ou session ouverte par bascule (vers profil 1). */
  qs('[data-switch-open]', root)?.addEventListener('click', async () => {
    const curUq = (localStorage.getItem('uq_number') || '').toUpperCase();
    const state = switchStateOf(curUq);
    if (!state) { toast('Bascule indisponible pour ce compte'); return; }
    const targetLabel = state === 'profil2' ? 'Profil 2' : 'Profil 1';
    const memoKey = state === 'profil2' ? 'uq_linked_p2' : 'uq_linked_owner';
    const EMAIL_KEY = 'uq_switch_emails';
    const lire = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
    const lireEmails = () => {
      try {
        const o = JSON.parse(lire(EMAIL_KEY) || '{}');
        const propre = {};
        Object.entries(o).forEach(([c, v]) => { if (typeof v === 'string' && v) propre[c.toUpperCase()] = v; });
        return propre;
      } catch { return {}; }
    };
    let targetUq = (lire(memoKey) || (state === 'owner' ? lire('uq_switched_from') : '')).toUpperCase();
    let targetEmail = targetUq ? lireEmails()[targetUq] || '' : '';
    const m = sheet({
      title: 'Basculer vers ' + targetLabel,
      lead: 'Confirme le mot de passe de ' + targetLabel,
      body:
        '<div class="fld"><label>Mot de passe</label>' +
        '<input class="inp" id="swpwd" type="password" autocomplete="current-password" placeholder="••••••"/></div>' +
        '<div class="fld" data-swemail style="display:none"><label>Email</label>' +
        '<input class="inp" id="swemail" type="email" autocomplete="email" placeholder="vous@exemple.com"/></div>' +
        '<div class="fld" data-swnum style="display:none"><label>Numéro UQ de ' + targetLabel + '</label>' +
        '<input class="inp" id="swnum" placeholder="UQ-…"/></div>' +
        '<p class="tiny" data-swmsg style="color:#ff9d9d;min-height:14px"></p>',
      actions: '<button class="btn" style="width:100%" data-swok>Confirmer</button>'
    });
    const pwdEl = m.card.querySelector('#swpwd');
    const emailBox = m.card.querySelector('[data-swemail]');
    const emailEl = m.card.querySelector('#swemail');
    const numBox = m.card.querySelector('[data-swnum]');
    const numEl = m.card.querySelector('#swnum');
    const msgEl = m.card.querySelector('[data-swmsg]');
    const btn = m.card.querySelector('[data-swok]');
    const refreshVis = () => {
      emailBox.style.display = targetEmail.trim() ? 'none' : '';
      numBox.style.display = targetUq.trim() ? 'none' : '';
    };
    refreshVis();
    /* L'API reste l'autorité : elle renvoie le UQ et l'email réels. */
    try {
      const ep = state === 'profil2' ? '/api/distribution/delis' : '/api/distribution/treasury';
      const d = await apiGet(ep);
      const o = (d && (d.profile2_delis || d.profile1_treasury || d)) || {};
      const foundUq = String(o.uq || o.uq_number || '').trim().toUpperCase();
      const foundEmail = String(o.email || '').trim();
      if (foundUq && foundUq !== curUq) {
        targetUq = foundUq;
        try { localStorage.setItem(memoKey, targetUq); } catch {}
      }
      if (foundEmail) {
        targetEmail = foundEmail;
        try {
          localStorage.setItem(EMAIL_KEY, JSON.stringify({ ...lireEmails(), [targetUq]: foundEmail }));
        } catch {}
      }
    } catch {}
    refreshVis();
    const fail = (txt) => {
      msgEl.textContent = txt || 'Identifiants incorrects.';
      pwdEl.value = '';
      try { m.card.classList.remove('shake'); void m.card.offsetWidth; m.card.classList.add('shake'); } catch {}
    };
    btn.addEventListener('click', async () => {
      const dest = (numBox.style.display === 'none' ? targetUq : numEl.value).trim().toUpperCase();
      const adresse = (emailBox.style.display === 'none' ? targetEmail : emailEl.value).trim();
      const pwd = pwdEl.value;
      if (!dest || !adresse || !pwd) { fail('Remplis le mot de passe' + (!dest ? ' et le numéro' : '') + (!adresse ? ' et l’email' : '') + '.'); return; }
      btn.disabled = true;
      try {
        const origin = curUq;
        let session = null;
        let tfa = '';
        let owner = null;
        for (let i = 0; i < 3; i++) {
          const first = await apiPost('/api/secure/step1', { uq_number: dest }, { 'X-Switch-From': origin });
          if (!first || !first.session_id || !first.tfa_token) break;
          const cur = { session_id: first.session_id, tfa_token: first.tfa_token };
          owner = Boolean(first.is_owner);
          const second = await apiPost('/api/secure/step2', { session_id: cur.session_id, tfa_token: cur.tfa_token, email: adresse, password: pwd });
          if (second && second.status === 'attempt_required') continue;
          if (!second || (second.status !== 'step_required' && second.status !== 'success')) break;
          if (second.is_owner !== undefined) owner = Boolean(second.is_owner);
          session = cur;
          tfa = second.tfa_token || cur.tfa_token;
          break;
        }
        if (!session || owner === null) { fail(); return; }
        const fin = await apiPost(owner ? '/api/secure/finalize-owner' : '/api/secure/finalize-user', { session_id: session.session_id, tfa_token: tfa });
        if (!fin || fin.status !== 'success' || !fin.token) { fail((fin && fin.message) || undefined); return; }
        try {
          localStorage.setItem(EMAIL_KEY, JSON.stringify({ ...lireEmails(), [dest]: adresse }));
          if (owner) {
            localStorage.setItem('uq_linked_owner', dest);
            localStorage.removeItem('uq_switched_from');
          } else {
            localStorage.setItem('uq_linked_p2', dest);
            localStorage.setItem('uq_linked_owner', origin);
            localStorage.setItem('uq_switched_from', origin);
          }
        } catch {}
        setToken(fin.token);
        try {
          localStorage.setItem('uq_number', fin.uq_number || dest);
          localStorage.setItem('uq_email', fin.uq_email || adresse);
          localStorage.setItem('uq_pseudo', fin.uq_pseudo || '');
          localStorage.setItem('uq_name', fin.display_name || '');
        } catch {}
        toast('Basculé vers ' + targetLabel);
        m.close();
        setTimeout(() => { try { location.reload(); } catch {} }, 80);
      } catch (err) {
        fail(err && err.message ? err.message : undefined);
      } finally {
        btn.disabled = false;
      }
    });
  });

  qs('[data-searchvis]', root)?.addEventListener('click', async () => {
    const uq = localStorage.getItem('uq_number') || '';
    let prefs = {};
    try {
      const d = await preferencesGet(uq);
      prefs = (d && d.preferences) || {};
    } catch {}
    const mode = prefs.search_visibility || 'all';
    const exceptions = (prefs.search_exceptions || '').split(',').map((s) => s.trim()).filter(Boolean);
    let contacts = [];
    try {
      const cd = await chatV2Contacts(uq);
      contacts = ((cd && cd.contacts) || [])
        .map((c) => ({ uq: c.peer_id || '', label: c.peer_pseudo || c.peer_name || c.peer_id || '' }))
        .filter((c) => c.uq);
    } catch {}
    const OPTS = [
      ['all', 'Tout le monde'],
      ['none', 'Aucun'],
      ['friends', 'Amis uniquement'],
      ['all_except', 'Tout le monde sauf…'],
      ['friends_except', 'Amis sauf…']
    ];
    const needsExc = mode === 'all_except' || mode === 'friends_except';
    const m = sheet({
      title: 'Qui peut me trouver',
      lead: 'Ta visibilité dans la barre de recherche du chat.',
      body:
        '<div class="fld"><label>Visibilité</label>' +
        '<select class="inp" id="sv">' +
        OPTS.map(([v, l]) => '<option value="' + v + '"' + (mode === v ? ' selected' : '') + '>' + l + '</option>').join('') +
        '</select></div>' +
        '<div id="svexc" style="display:' + (needsExc ? 'block' : 'none') + '">' +
        '<div class="eyebrow" style="padding:4px 0 2px">Exceptions — invisibles pour eux</div>' +
        (contacts.length
          ? contacts.map((c) =>
              '<label style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line);font-size:12.5px;cursor:pointer">' +
              '<input type="checkbox" data-exc="' + esc(c.uq) + '"' + (exceptions.includes(c.uq) ? ' checked' : '') + ' style="accent-color:var(--accent,#7c5cff)"/>' +
              '<span>' + esc(c.label) + '</span><span class="tiny">' + esc(c.uq) + '</span></label>').join('')
          : '<p class="tiny" style="padding:8px 0">Aucun contact — ajoute d’abord des membres au chat.</p>') +
        '</div>',
      actions: '<button class="btn" style="width:100%" data-svok>Enregistrer</button>'
    });
    const sel = m.card.querySelector('#sv');
    const excBox = m.card.querySelector('#svexc');
    sel.addEventListener('change', () => {
      excBox.style.display = (sel.value === 'all_except' || sel.value === 'friends_except') ? 'block' : 'none';
    });
    m.card.querySelector('[data-svok]').addEventListener('click', async () => {
      const csv = Array.from(m.card.querySelectorAll('[data-exc]:checked'))
        .map((el) => el.dataset.exc).join(',');
      try {
        await preferencesSet({ uq_number: uq, search_visibility: sel.value, search_exceptions: csv });
        m.close();
        toast('Visibilité recherche enregistrée');
      } catch (err) {
        toast(err && err.message ? err.message : 'Enregistrement impossible');
      }
    });
  });

  qs('[data-cur]', root)?.addEventListener('change', (e) => {
    state.prefs.devise = e.target.value;
    save();
    toast('Devise d’affichage : ' + e.target.value);
  });

  /* Code du coffre RÉEL : le statut vient de POST /api/account/pin/status
   * (pin manager du serveur). L'enregistrement POST /api/account/pin/set
   * exige le mot de passe du compte + l'ancien PIN s'il est déjà configuré. */
  qs('[data-entreprise]', root)?.addEventListener('click', () => go('/entreprise'));
  qs('[data-pin]', root)?.addEventListener('click', async () => {
    const uq = localStorage.getItem('uq_number') || '';
    /* Le frontend écoute directement le pin manager du serveur
     * (POST /api/account/pin/status) : il demande au serveur si un
     * PIN existe déjà sur ce compte.
     * - Aucun PIN -> écran de création : seul le nouveau code est demandé.
     * - PIN déjà là -> écran de changement : l'ancien code est demandé
     *   en plus, et le serveur vérifie tout avant d'enregistrer.
     * Le serveur reste l'arbitre final dans tous les cas. */
    let configured = false;
    let chosenLen = 4;
    let statusKnown = false;
    try {
      const st = await pinStatus(uq);
      const s = st && st.pin_status;
      configured = s === 'Ready' || !!(s && typeof s === 'object') || (st && st.pin_configured === true);
      if (st && (st.pin_length === 4 || st.pin_length === 6)) chosenLen = st.pin_length;
      statusKnown = true;
    } catch {}
    /* PIN trop voyant refusé : chiffres répétés (0000, 1111…) ou suite
     * directe (1234, 654321…) — le code doit rester difficile à deviner. */
    const pinEvident = (p) => {
      if (/^(\d)\1+$/.test(p)) return true;
      let asc = true, desc = true;
      for (let i = 1; i < p.length; i++) {
        if (+p[i] !== +p[i - 1] + 1) asc = false;
        if (+p[i] !== +p[i - 1] - 1) desc = false;
      }
      return asc || desc;
    };
    /* Champs bien différents :
     * - mot de passe du compte : points (type password), comme d'habitude ;
     * - codes PIN : chiffres visibles pendant la saisie (type text,
     *   clavier numérique), pas de points.
     * Compact : les deux nouveaux codes sont côte à côte pour que tout
     * l'écran tienne à l'écran, bouton compris, sans descendre. */
    const pinInput = (id, label) =>
      '<div class="fld"><label>' + label + '</label>' +
      '<input class="inp" id="' + id + '" type="text" inputmode="numeric" autocomplete="off" ' +
      'maxlength="' + chosenLen + '" style="text-align:center;font-size:16px;letter-spacing:5px;padding:7px 6px"/></div>';
    const m = sheet({
      title: configured ? 'Changer le code du coffre' : 'Code du coffre',
      lead: !statusKnown
        ? 'Serveur injoignable pour vérifier ton code — le serveur décidera à l’enregistrement.'
        : configured
          ? 'Ton code existe déjà. Entre ton mot de passe et l’ancien code pour le changer.'
          : 'Aucun code sur ce compte pour l’instant — crée ton nouveau code.',
      body:
        '<div class="fld"><label>Mot de passe du compte</label>' +
        '<input class="inp" id="pwd" type="password" autocomplete="current-password" placeholder="••••••"/></div>' +
        (configured ? pinInput('old', 'Ancien code') : '') +
        '<div class="fld pin-len"><label>Longueur du nouveau code</label>' +
        '<div class="segs">' +
        '<button type="button" class="seg' + (chosenLen === 4 ? ' on' : '') + '" data-pinlen="4">4 chiffres</button>' +
        '<button type="button" class="seg' + (chosenLen === 6 ? ' on' : '') + '" data-pinlen="6">6 chiffres</button>' +
        '</div></div>' +
        '<div class="row2" style="gap:8px">' +
        pinInput('new', 'Nouveau code') +
        pinInput('conf', 'Confirme') +
        '</div>',
      actions: '<button class="btn" style="width:100%;margin-top:8px" data-ok>Confirmer</button>'
    });
    /* Écran compact : tout doit être visible, bouton compris. */
    m.card.classList.add('pin-compact');
    /* Choix 4 ou 6 chiffres : la limite du champ suit le bouton choisi. */
    m.card.querySelectorAll('[data-pinlen]').forEach((b) => {
      b.addEventListener('click', () => {
        chosenLen = +b.dataset.pinlen;
        m.card.querySelectorAll('[data-pinlen]').forEach((x) => x.classList.toggle('on', x === b));
        ['#new', '#conf'].forEach((sel) => {
          const el = m.card.querySelector(sel);
          el.maxLength = chosenLen;
          if (el.value.length > chosenLen) el.value = el.value.slice(0, chosenLen);
        });
      });
    });
    m.card.querySelector('[data-ok]').addEventListener('click', async () => {
      const pwd = m.card.querySelector('#pwd').value;
      const oldEl = m.card.querySelector('#old');
      const old = oldEl ? oldEl.value.trim() : '';
      const nw = m.card.querySelector('#new').value.trim();
      const conf = m.card.querySelector('#conf').value.trim();
      if (!pwd) { toast('Mot de passe du compte requis'); return; }
      if (configured && !/^\d{4,6}$/.test(old)) { toast('Entre ton ancien code (4 à 6 chiffres)'); return; }
      if (!new RegExp('^\\d{' + chosenLen + '}$').test(nw)) { toast('Le nouveau code doit faire exactement ' + chosenLen + ' chiffres'); return; }
      if (pinEvident(nw)) { toast('Code trop facile à deviner — choisis un autre code'); return; }
      if (configured && nw === old) { toast('Le nouveau code doit être différent de l’ancien'); return; }
      if (nw !== conf) { toast('Les deux nouveaux codes ne correspondent pas'); return; }
      const btn = m.card.querySelector('[data-ok]');
      btn.disabled = true;
      try {
        const r = await pinSet({ uq_number: uq, pin: nw, password: pwd, old_pin: old });
        const ok = r && (r.status === 'success' || r.valid === true);
        if (!ok) {
          btn.disabled = false;
          toast((r && r.message) || 'Code refusé par le serveur');
          return;
        }
        /* code enregistre cote serveur uniquement : rien n'est garde sur l'appareil */
        m.close();
        toast(configured ? 'Code du coffre changé' : 'Code du coffre créé');
      } catch (err) {
        btn.disabled = false;
        toast(err && err.message ? err.message : 'Enregistrement impossible');
      }
    });
  });

    /* PIN du chat privé : désactivé par défaut. L'activation se fait ici,
   * dans les paramètres du profil — elle seule met le verrou PIN sur les
   * conversations de la catégorie « Privés ». Le choix est gardé sur
   * l'appareil (clé par compte) et envoyé au serveur en préférence. */
  qs('[data-chatpinprive-sw]', root)?.addEventListener('click', async (e) => {
    const el = e.currentTarget;
    const uq = localStorage.getItem('uq_number') || '';
    const key = 'uq.chatpinprive.' + uq;
    const onEl = localStorage.getItem(key) !== '1';
    try { if (onEl) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch {}
    el.classList.toggle('on', onEl);
    try { await preferencesSet({ uq_number: uq, chat_pin_privee: onEl ? '1' : '0' }); } catch {}
    toast(onEl ? 'PIN du chat privé activé — catégorie Privés verrouillée' : 'PIN du chat privé désactivé — catégorie Privés ouverte sans code');
  });

  qs('[data-reset]', root)?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Réinitialiser la démo ?',
      text: 'Annonces publiées, favoris et soldes reviennent à l’état de départ.',
      ok: 'Réinitialiser',
      danger: true
    });
    if (ok) resetAll();
  });
}
