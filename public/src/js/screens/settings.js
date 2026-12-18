import { state, save, resetAll, setPin, RATE } from '../core/store.js?v=2';
import { cachedRate, ratesLiveCached, rateValue } from '../core/api.js?v=9';
import { clearSession } from '../core/api.js?v=9';
import { meData, loadMe } from '../core/remote.js';
import { icon, esc, on, qs } from '../core/dom.js?v=4';
import { back } from '../core/router.js';
import { toast, sheet, confirmDialog } from '../ui/kit.js';
import { THEMES, setTheme } from '../core/theme.js';
import { preferencesGet, preferencesSet, pinSet, chatV2Contacts } from '../core/api.js?v=9';
import { VISIBILITE, NIVEAUX } from './profileEdit.js';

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
      '<button class="li" data-pin><span class="ico">' + icon('lock') + '</span>' +
        '<span class="txt"><b>Code du coffre</b><span>4 chiffres · modifiable</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
      '<div class="li" data-chatpinprive><span class="ico">' + icon('chat') + '</span>' +
        '<span class="txt"><b>PIN du chat privé</b><span>verrouille la catégorie Privés · désactivé par défaut pour les nouvelles conversations</span></span>' +
        '<button class="switch ' + ((localStorage.getItem('uq.chatpinprive.' + (localStorage.getItem('uq_number') || '')) === '1') ? 'on' : '') + '" data-chatpinprive-sw aria-label="Activer le PIN du chat privé"></button></div>' +
      '<button class="li" data-privacy-open><span class="ico">' + icon('shield') + '</span>' +
        '<span class="txt"><b>Confidentialité du profil</b><span>qui voit tes infos sur ton profil public</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6l6 6-6 6"/></svg></button>' +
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
    location.href = '../index.html';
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

  /* Code du coffre RÉEL : POST /api/account/pin/set — le backend exige le
   * mot de passe du compte (preuve d'identité) + l'ancien PIN si configuré. */
  qs('[data-pin]', root)?.addEventListener('click', () => {
    const uq = localStorage.getItem('uq_number') || '';
    const m = sheet({
      title: 'Code du coffre',
      lead: 'Nouveau code 4 chiffres — ton mot de passe compte est requis.',
      body:
        '<div class="fld"><label>Mot de passe du compte</label><input class="inp" id="pwd" type="password" autocomplete="current-password" placeholder="••••••"/></div>' +
        '<div class="fld"><label>Ancien code (si déjà configuré)</label><input class="inp" id="old" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••"/></div>' +
        '<div class="fld"><label>Nouveau code</label><input class="inp" id="new" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••••"/></div>',
      actions: '<button class="btn" style="width:100%" data-ok>Enregistrer</button>'
    });
    m.card.querySelector('[data-ok]').addEventListener('click', async () => {
      const pwd = m.card.querySelector('#pwd').value;
      const old = m.card.querySelector('#old').value.trim();
      const nw = m.card.querySelector('#new').value.trim();
      if (!pwd) { toast('Mot de passe du compte requis'); return; }
      if (!/^\d{4}$/.test(nw)) { toast('Le nouveau code doit être 4 chiffres'); return; }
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
        setPin(nw); /* synchro le coffre local de la sim */
        m.close();
        toast('Code du coffre modifié');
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
