import { loginStep1, loginStep2, loginPin, loginFinalize } from '../core/api.js';
import { icon, esc, qs } from '../core/dom.js';
import { toast } from '../ui/kit.js';

/* Écran de connexion UQ — branché sur /api/secure/* (vraie API).
 * Parcours : UQ → mot de passe → (PIN si owner) → token → feed. */

let step = 'uq'; // 'uq' | 'password' | 'pin'
let session = null;
let uqNumber = '';
let busy = false;

function shell(inner) {
  return '<div class="screen" style="display:flex;flex-direction:column;min-height:100%;padding:0 20px">' +
    '<div style="flex:1;display:flex;flex-direction:column;justify-content:center;max-width:420px;margin:0 auto;width:100%">' +
      '<div style="text-align:center;margin-bottom:26px">' +
        '<div style="font-size:34px;font-weight:800;letter-spacing:-.5px">UQ</div>' +
        '<div class="tiny" style="margin-top:4px">Ton marché de poche</div>' +
      '</div>' + inner +
    '</div></div>';
}

function renderUq() {
  return shell(
    '<h1 style="font-size:20px;text-align:center;margin-bottom:6px">Connexion</h1>' +
    '<p class="small" style="text-align:center;margin:0 0 20px">Saisis ton numéro UQ pour continuer.</p>' +
    '<div class="fld"><label>Numéro UQ</label>' +
      '<div style="display:flex;align-items:center;gap:8px">' +
        '<span style="font-weight:800;letter-spacing:1px">UQ-</span>' +
        '<input id="uqnum" class="inp" inputmode="numeric" autocomplete="username" placeholder="00000000" maxlength="15" style="flex:1;letter-spacing:1px"/>' +
      '</div></div>' +
    '<button class="btn" id="next" style="width:100%">Continuer</button>' +
    '<p class="tiny" style="text-align:center;margin-top:14px">Pas encore de compte ? La création arrive bientôt.</p>' +
    '<div id="err" class="tiny" style="color:#ff8aa4;text-align:center;margin-top:8px"></div>'
  );
}

function renderPassword() {
  return shell(
    '<h1 style="font-size:20px;text-align:center;margin-bottom:6px">Mot de passe</h1>' +
    '<p class="small" style="text-align:center;margin:0 0 20px">Compte <b>' + esc(uqNumber) + '</b></p>' +
    '<div class="fld"><label>Mot de passe</label>' +
      '<input id="pwd" class="inp" type="password" autocomplete="current-password" placeholder="Ton mot de passe" maxlength="64"/></div>' +
    '<button class="btn" id="next" style="width:100%">Connexion</button>' +
    '<button class="btn ghost" id="back" style="width:100%;margin-top:8px">Retour</button>' +
    '<div id="err" class="tiny" style="color:#ff8aa4;text-align:center;margin-top:8px"></div>'
  );
}

function renderPin() {
  return shell(
    '<h1 style="font-size:20px;text-align:center;margin-bottom:6px">Code PIN</h1>' +
    '<p class="small" style="text-align:center;margin:0 0 20px">Vérification finale pour ton compte owner.</p>' +
    '<div class="fld"><label>Code PIN</label>' +
      '<input id="pin" class="inp" type="password" inputmode="numeric" autocomplete="one-time-code" placeholder="••••" maxlength="6" style="letter-spacing:6px;text-align:center"/></div>' +
    '<button class="btn" id="next" style="width:100%">Finaliser</button>' +
    '<button class="btn ghost" id="back" style="width:100%;margin-top:8px">Retour</button>' +
    '<div id="err" class="tiny" style="color:#ff8aa4;text-align:center;margin-top:8px"></div>'
  );
}

export function render() {
  if (step === 'uq') return renderUq();
  if (step === 'password') return renderPassword();
  return renderPin();
}

function errText(root, m) { const e = qs('#err', root); if (e) e.textContent = m || ''; }

export function mount(root) {
  const go = (s) => { step = s; window.__uqRender?.(); };

  if (step === 'uq') {
    const inp = qs('#uqnum', root);
    inp?.focus();
    inp?.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 15); });
    qs('#next', root)?.addEventListener('click', async () => {
      const digits = (inp?.value || '').replace(/\D/g, '');
      if (!digits) { errText(root, 'Saisis ton numéro UQ.'); return; }
      uqNumber = 'UQ-' + digits;
      const btn = qs('#next', root);
      if (btn) btn.textContent = 'Vérification…';
      try {
        session = await loginStep1(uqNumber);
        go('password');
      } catch (e) {
        errText(root, e.message || 'Compte introuvable.');
        if (btn) btn.textContent = 'Continuer';
      }
    });
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') qs('#next', root)?.click(); });
  }

  if (step === 'password') {
    const inp = qs('#pwd', root);
    inp?.focus();
    qs('#next', root)?.addEventListener('click', async () => {
      const pwd = inp?.value || '';
      if (!pwd) { errText(root, 'Mot de passe requis.'); return; }
      const btn = qs('#next', root);
      if (btn) btn.textContent = 'Vérification…';
      try {
        const email = String(session.uq_email || '').trim();
        if (!email) throw new Error('Email du compte indisponible — recommence.');
        let current = null, owner = false, needsPin = false;
        for (let i = 0; i < 3; i++) {
          const s = i === 0 ? session : await loginStep1(uqNumber);
          const second = await loginStep2(s, email, pwd);
          if (second.status === 'attempt_required') continue;
          if (second.status !== 'step_required' && second.status !== 'success') {
            throw new Error(second.message || 'Identifiants incorrects.');
          }
          owner = Boolean(second.is_owner ?? s.is_owner);
          current = { session_id: s.session_id, tfa_token: second.tfa_token || s.tfa_token };
          needsPin = owner && Number(second.step) === 3;
          break;
        }
        if (!current) throw new Error('La vérification n’a pas abouti.');
        if (needsPin) { session = current; go('pin'); return; }
        await loginFinalize(owner, current);
        toast('Bienvenue sur UQ');
        location.hash = '/feed';
        window.__uqRender?.();
      } catch (e) {
        const m = e.message || '';
        errText(root, m === 'Mauvaise donnée' ? 'Identifiants incorrects ou session expirée.' : (m || 'Connexion impossible.'));
        if (btn) btn.textContent = 'Connexion';
      }
    });
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') qs('#next', root)?.click(); });
    qs('#back', root)?.addEventListener('click', () => go('uq'));
  }

  if (step === 'pin') {
    const inp = qs('#pin', root);
    inp?.focus();
    inp?.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 6); });
    const submit = async () => {
      const pin = inp?.value || '';
      if (pin.length < 4) { errText(root, 'Code PIN requis (4 à 6 chiffres).'); return; }
      const btn = qs('#next', root);
      if (btn) btn.textContent = 'Vérification…';
      try {
        const d = await loginPin(session, pin);
        if (d.status !== 'step_required' && d.status !== 'success') throw new Error(d.message || 'Code PIN incorrect.');
        session.tfa_token = d.tfa_token || session.tfa_token;
        await loginFinalize(true, session);
        toast('Bienvenue sur UQ');
        location.hash = '/feed';
        window.__uqRender?.();
      } catch (e) {
        errText(root, e.message || 'Code PIN incorrect.');
        if (btn) btn.textContent = 'Finaliser';
      }
    };
    qs('#next', root)?.addEventListener('click', submit);
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    qs('#back', root)?.addEventListener('click', () => go('password'));
  }
}
