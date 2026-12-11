import { useState, useEffect } from 'react';
import apiClient from '../../api/client';
import { setSecureScreen } from '../../lib/secureScreen';
import { enregistrerPasskey, etatBiometrie } from '../../v2/lib/webauthn';
import { Icon } from '../../components/ui/Icon';
import { ZandoMark } from '../_hors_v3/components/ZandoMark';
import { AuthAiSheet } from '../_hors_v3/components/AuthAiSheet';
import { PhoneLoginSheet } from './PhoneLoginSheet';
import '../foundation/theme.css';
import '../foundation/auth.css';

type AuthStep = 'account' | 'password' | 'pin';

type AuthSession = {
  sessionId: string;
  tfaToken: string;
  isOwner?: boolean;
  /** Email UQ du compte, renvoyé par step1 — step2 l'exige. */
  uqEmail?: string;
};

const unwrap = <T,>(p: Promise<{ data: T }>) => p.then((r) => r.data);

/* REEL APP — textes d'erreur EXACTS de l'app reelle (APK 1.3, bundle index-BWRJoatR.js,
 * fonction Sv + messages inline). Affichage : petit texte sous le champ, comme dans
 * l'app reelle. Ne pas remplacer par une grande popup. */
const classerErreurReel = (e: any, fallback: string, contexte: 'compte' | 'motdepasse' | 'pin'): string => {
  const brut = String(e?.response?.data?.message || e?.message || '');
  const bas = brut.toLowerCase();
  if (e?.code === 'ECONNABORTED' || bas.includes('timeout')) return 'Serveur en amélioration — réessaie dans un instant.';
  if (!e?.response || brut === 'Network Error') return 'Souci côté serveur — on l’améliore. Vérifie tes données mobiles ou le Wi-Fi, puis réessaie.';
  if (contexte === 'compte' && (bas.includes('introuvable') || bas.includes('inexistant') || bas.includes('not found') || bas.includes('no such'))) return 'Aucun compte trouvé avec ce numéro UQ. Vérifie les chiffres et réessaie.';
  if (contexte === 'compte' && (bas.includes('invalide') || bas.includes('invalid') || bas.includes('malform'))) return 'Numéro UQ invalide — il doit commencer par UQ- suivi de chiffres.';
  if (contexte === 'motdepasse' && (bas.includes('invalide') || bas.includes('invalid') || bas.includes('malform'))) return 'Identifiants incorrects — vérifie et réessaie.';
  if (bas.includes('expir') || bas.includes('session')) return 'Session expirée — recommence depuis le numéro UQ.';
  if (bas.includes('bloqu') || bas.includes('lock') || bas.includes('tentative') || bas.includes('attempt')) return 'Trop de tentatives — attends quelques minutes avant de réessayer.';
  if (contexte === 'pin') return 'Code PIN incorrect — vérifie et réessaie.';
  if (bas.includes('mauvaise') || bas.includes('incorrect') || bas.includes('wrong') || bas.includes('identifiant') || bas.includes('credential')) return 'Identifiants incorrects — vérifie et réessaie.';
  return brut || fallback;
};

interface Props {
  onLogin: () => void;
  onCreate?: () => void;
}

export function AuthScreen({ onLogin, onCreate }: Props) {
  const [step, setStep] = useState<AuthStep>('account');
  const [uq, setUq] = useState('UQ-');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const afficherErreur = (m: string) => setError(m);
  const [info, setInfo] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);

  // Anti-capture : login = ecran sensible (FLAG_SECURE sur Android).
  useEffect(() => {
    void setSecureScreen(true);
    return () => { void setSecureScreen(false); };
  }, []);

  const sendStep1 = async () => {
    const num = uq.trim().toUpperCase();
    if (!/^UQ-\d{8,15}$/.test(num)) { afficherErreur('Numéro incomplet — il faut entre 8 et 15 chiffres après UQ-.'); return; }
    setBusy(true); setError('');
    try {
      // Le serveur Render peut être en veille (cold start ~50 s) : une
      // erreur réseau est retentée une fois après quelques secondes.
      let data: any;
      try {
        data = await unwrap<any>(apiClient.post('/api/secure/step1', { uq_number: num }));
      } catch (first) {
        const estReseau = !(first as any)?.response;
        if (!estReseau) throw first;
        await new Promise((r) => setTimeout(r, 4000));
        data = await unwrap<any>(apiClient.post('/api/secure/step1', { uq_number: num }));
      }
      if (!data.session_id || !data.tfa_token) throw new Error('Réponse du serveur incomplète — réessaie.');
      setSession({
        sessionId: data.session_id,
        tfaToken: data.tfa_token,
        isOwner: Boolean(data.is_owner),
        uqEmail: data.uq_email || '',
      });
      setUq(num);
      setStep('password');
    } catch (e: any) {
      afficherErreur(classerErreurReel(e, 'Aucun compte trouvé avec ce numéro UQ. Vérifie les chiffres et réessaie.', 'compte'));
    } finally { setBusy(false); }
  };

  const finalize = async (isOwner: boolean, authSession: AuthSession) => {
    const endpoint = isOwner ? '/api/secure/finalize-owner' : '/api/secure/finalize-user';
    const data = await unwrap<any>(apiClient.post(endpoint, {
      session_id: authSession.sessionId,
      tfa_token: authSession.tfaToken,
    }));
    if (data.status !== 'success' || !data.token) throw new Error(data.message || 'La session n’a pas pu aboutir — réessaie.');
    localStorage.setItem('uq_token', data.token);
    if (data.uq_number) localStorage.setItem('uq_number', data.uq_number);
    if (data.uq_email) localStorage.setItem('uq_email', data.uq_email);
    if (data.uq_pseudo) localStorage.setItem('uq_pseudo', data.uq_pseudo);
    if (data.display_name) localStorage.setItem('uq_name', data.display_name);
    if (data.account) localStorage.setItem('uq_account', JSON.stringify(data.account));
    /* Déverrouillage appareil : après un contrôle complet réussi, on enrôle
     * la passkey de cet appareil (biométrie/PIN système) — silencieux si
     * WebAuthn est indisponible (WebView Android sans pont). */
    const uqNum = data.uq_number || localStorage.getItem('uq_number') || '';
    if (uqNum && etatBiometrie().disponible && !localStorage.getItem('uq_passkey_credential_id')) {
      void enregistrerPasskey(uqNum).catch(() => {});
    }
    onLogin();
  };

  const sendPassword = async () => {
    const pwd = password.trim();
    if (!pwd) { afficherErreur('Entre ton mot de passe pour continuer.'); return; }
    if (pwd.length < 4) { afficherErreur('Mot de passe trop court — 4 caractères minimum.'); return; }
    if (pwd.length > 128) { afficherErreur('Mot de passe trop long — 128 caractères maximum.'); return; }
    setBusy(true); setError('');
    try {
      let current: AuthSession | null = null;
      let owner = false;
      let needsPin = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const first = attempt === 0 && session
          ? { session_id: session.sessionId, tfa_token: session.tfaToken, is_owner: session.isOwner, uq_email: session.uqEmail }
          : await unwrap<any>(apiClient.post('/api/secure/step1', { uq_number: uq }));
        if (!first.session_id || !first.tfa_token) throw new Error('Session de connexion indisponible — recommence.');
        // step2 exige email + password : l'email vient de step1 (uq_email).
        const email = String(first.uq_email || session?.uqEmail || '').trim();
        if (!email) throw new Error('Email du compte introuvable — reconnecte-toi depuis le début.');
        const second = await unwrap<any>(apiClient.post('/api/secure/step2', {
          session_id: first.session_id,
          tfa_token: first.tfa_token,
          email,
          password: pwd,
        }));
        if (second.status === 'attempt_required') continue;
        if (second.status !== 'step_required' && second.status !== 'success') throw new Error(second.message || 'Identifiants incorrects — vérifie l’email et le mot de passe.');
        owner = Boolean(second.is_owner ?? first.is_owner);
        current = { sessionId: first.session_id, tfaToken: second.tfa_token || first.tfa_token };
        needsPin = owner && Number(second.step) === 3;
        break;
      }
      if (!current) throw new Error('La vérification n’a pas abouti — réessaie.');
      setPassword('');
      if (needsPin) {
        setSession(current);
        setStep('pin');
        return;
      }
      await finalize(owner, current);
    } catch (e: any) {
      afficherErreur(classerErreurReel(e, 'Connexion impossible pour le moment. Vérifie ta connexion et réessaie.', 'motdepasse'));
    } finally { setBusy(false); }
  };

  const sendPin = async () => {
    if (!session || pin.length < 4) { afficherErreur('Entre ton code PIN pour finaliser la connexion.'); return; }
    setBusy(true); setError('');
    try {
      const data = await unwrap<any>(apiClient.post('/api/secure/step-login-pin', {
        session_id: session.sessionId,
        tfa_token: session.tfaToken,
        login_pin: pin,
      }));
      if (data.status !== 'step_required' && data.status !== 'success') throw new Error(data.message || 'Code PIN incorrect — vérifie et réessaie.');
      await finalize(true, { ...session, tfaToken: data.tfa_token || session.tfaToken });
    } catch (e: any) {
      afficherErreur(classerErreurReel(e, 'Code PIN incorrect — vérifie et réessaie.', 'pin'));
    } finally { setBusy(false); }
  };

  /* Mode démo : VRAIE connexion avec le compte démo du serveur
   * (UQ-230775381370 / mot de passe fixe). Même parcours secure que le
   * login normal — step1 → step2 → finalize → token réel. */
  const DEMO_UQ = 'UQ-230775381370';
  const DEMO_PASS = 'Demo@2026!Uq';
  const demoLogin = async () => {
    setBusy(true); setError('');
    try {
      const s1 = await unwrap<any>(apiClient.post('/api/secure/step1', { uq_number: DEMO_UQ }));
      if (!s1.session_id || !s1.tfa_token) throw new Error('Réponse de connexion incomplète.');
      const email = String(s1.uq_email || '').trim();
      if (!email) throw new Error('Email du compte démo indisponible.');
      const s2 = await unwrap<any>(apiClient.post('/api/secure/step2', {
        session_id: s1.session_id,
        tfa_token: s1.tfa_token,
        email,
        password: DEMO_PASS,
      }));
      if (s2.status !== 'step_required' && s2.status !== 'success') {
        throw new Error(s2.message || 'Identifiants du compte démo incorrects.');
      }
      const owner = Boolean(s2.is_owner ?? s1.is_owner);
      const needsPin = owner && Number(s2.step) === 3;
      if (needsPin) {
        setSession({ sessionId: s1.session_id, tfaToken: s2.tfa_token || s1.tfa_token, isOwner: true, uqEmail: email });
        setStep('pin');
        return;
      }
      const cur = { sessionId: s1.session_id, tfaToken: s2.tfa_token || s1.tfa_token };
      const ep = owner ? '/api/secure/finalize-owner' : '/api/secure/finalize-user';
      const fin = await unwrap<any>(apiClient.post(ep, {
        session_id: cur.sessionId,
        tfa_token: cur.tfaToken,
      }));
      if (fin.status !== 'success' || !fin.token) throw new Error(fin.message || 'Session démo non finalisée.');
      localStorage.setItem('uq_token', fin.token);
      if (fin.uq_number) localStorage.setItem('uq_number', fin.uq_number);
      if (fin.uq_email) localStorage.setItem('uq_email', fin.uq_email);
      if (fin.uq_pseudo) localStorage.setItem('uq_pseudo', fin.uq_pseudo);
      if (fin.display_name) localStorage.setItem('uq_name', fin.display_name);
      if (fin.account) localStorage.setItem('uq_account', JSON.stringify(fin.account));
      onLogin();
    } catch (e: any) {
      afficherErreur(classerErreurReel(e, 'Mode démo indisponible pour le moment.', 'motdepasse'));
    } finally { setBusy(false); }
  };

  const goBack = () => {
    setError('');
    setPassword('');
    setPin('');
    setSession(null);
    setStep(step === 'pin' ? 'password' : 'account');
  };

  const hasPinStep = Boolean(session?.isOwner);
  const accountDigits = uq.replace(/^UQ-/i, '');
  const accountFieldSize = Math.min(Math.max(accountDigits.length, 8), 15);

  return (
    <div className="zs-root uq-auth uq-auth-shell" style={{ paddingBottom: 'calc(clamp(20px,6vh,48px) + env(safe-area-inset-bottom, 0px))' }}>
      <div className="uq-auth-aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="uq-auth-card">
      {/* En-tête : retour + segments sur les étapes 2 et 3 */}
      {step !== 'account' && (
        <div className="au-top">
          <button type="button" className="au-iconbtn" onClick={goBack} aria-label="Retour">
            <Icon name="arrowLeft" size={18} />
          </button>
          <div className="au-segs" aria-hidden="true">
            <span className={"au-seg " + (step === 'password' ? 'cur' : 'done')} />
            <span className={"au-seg " + (step === 'pin' ? 'done' : step === 'password' && !hasPinStep ? 'cur' : '')} />
            {hasPinStep && <span className={"au-seg " + (step === 'pin' ? 'cur' : '')} />}
          </div>
          <span className="au-count">{step === 'password' ? (hasPinStep ? '2/3' : '2/2') : '3/3'}</span>
        </div>
      )}
      <div className="uq-auth-stage">
      {/* Logo + titre */}
      <div style={{ textAlign: 'center', marginBottom: 26 }}>
        <div className="au-mark">
          <div style={{ position: 'relative', borderRadius: '24%', overflow: 'hidden', boxShadow: '0 12px 32px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.06)' }}>
            <ZandoMark size={64} zoom={1.08} />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute', inset: 0, borderRadius: 'inherit', pointerEvents: 'none',
                background: 'radial-gradient(circle at 50% 42%, rgba(0,0,0,0) 40%, rgba(0,0,0,.38) 100%)',
                mixBlendMode: 'multiply',
              }}
            />
          </div>
        </div>
        <h1 className="au-title" style={{ fontSize: step === 'account' ? '1.45rem' : '1.3rem' }}>
          {step === 'account' ? <>Saisis ton ID <span style={{ color: 'var(--au-v)', fontWeight: 800 }}>UQ</span></> : step === 'password' ? 'Mot de passe' : 'Vérification PIN'}
        </h1>
        <p className="au-sub">
          {step === 'account' ? 'Entre ton numéro UQ pour continuer.' : step === 'password' ? 'Le mot de passe de ton compte UQ.' : 'Saisis le code PIN de connexion.'}
        </p>
      </div>

      {step === 'account' && (
        <div className="uq-auth-form">
          <div className="zs-field-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0, padding: '0 14px', minHeight: 52, width: '100%' }}>
            <span style={{ fontWeight: 800, letterSpacing: 1, color: 'var(--au-v)', flex: 'none' }}>UQ-</span>
            <input
              value={accountDigits}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 15);
                setUq(digits ? 'UQ-' + digits : '');
                setError('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && accountDigits.length >= 8 && sendStep1()}
              placeholder="00000000"
              aria-label="Numéro de compte UQ"
              aria-invalid={Boolean(error && step === 'account')}
              aria-describedby={error && step === 'account' ? 'auth-account-error' : undefined}
              inputMode="numeric"
              autoComplete="username"
              autoFocus
              maxLength={15}
              style={{ flex: '0 1 auto', width: `${accountFieldSize}ch`, maxWidth: 'calc(100% - 44px)', minWidth: 0, boxSizing: 'border-box', border: 'none', outline: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 'max(1rem, 1em)', fontVariantNumeric: 'tabular-nums', textAlign: 'left' }}
            />
          </div>
          {(() => {
            const ready = accountDigits.length >= 8;
            return (
              <button
                className="zs-btn-primary"
                disabled={busy || !ready}
                onClick={sendStep1}
                style={{ display: 'block', width: '100%', margin: '14px auto 0' }}
              >
                {busy ? 'Vérification…' : 'Continuer'}
              </button>
            );
          })()}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 12.5 }}>
            <a href="?creation=1" onClick={(e) => { e.preventDefault(); onCreate?.(); }} style={{ color: 'var(--au-v)', fontWeight: 700, textDecoration: 'none' }}>Créer un compte</a>
            <button type="button" onClick={() => setPhoneOpen(true)} style={{ background: 'none', border: 'none', color: '#cfd6e4', fontWeight: 600, cursor: 'pointer', fontSize: 12.5, padding: 0 }}>Connexion par téléphone</button>
          </div>
          {error && step === 'account' && (
            <p id="auth-account-error" className="au-err" role="alert" style={{ textAlign: 'center', marginTop: 12 }}>{error}</p>
          )}
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
            <button
              type="button"
              aria-label="Plus d'options"
              onClick={() => setMenuOpen(true)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,.12)',
                background: 'rgba(20,17,35,.85)',
                color: '#cfd6e4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Icon name="moreHorizontal" size={18} />
            </button>
          </div>
        </div>
      )}

      {step === 'password' && (
        <div className="uq-auth-form">
          <input
            className="zs-field-box" type="password" autoComplete="current-password" placeholder="Mot de passe"
            aria-label="Mot de passe UQ"
            aria-invalid={Boolean(error && step === 'password')}
            aria-describedby={error && step === 'password' ? 'auth-password-error' : undefined}
            value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }}
            onKeyDown={(e) => e.key === 'Enter' && sendPassword()}
            autoFocus maxLength={128}
            style={{ width: '100%', boxSizing: 'border-box', textAlign: 'center', fontSize: 'max(1rem, 1em)' }}
          />
          {error && step === 'password' && <p id="auth-password-error" className="au-err" role="alert" style={{ textAlign: 'center', marginTop: 10 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="zs-btn-secondary" style={{ flex: 1 }} onClick={goBack}>Retour</button>
            <button className="zs-btn-primary" style={{ flex: 2 }} disabled={busy} onClick={sendPassword}>{busy ? 'Vérification…' : 'Connexion'}</button>
          </div>
        </div>
      )}

      {step === 'pin' && (
        <div className="uq-auth-form">
          <input
            className="zs-field-box" type="password" inputMode="numeric" autoComplete="one-time-code" placeholder="Code PIN de connexion"
            aria-label="Code PIN de connexion"
            aria-invalid={Boolean(error && step === 'pin')}
            aria-describedby={error && step === 'pin' ? 'auth-pin-error' : undefined}
            value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} autoFocus maxLength={6}
            onKeyDown={(e) => e.key === 'Enter' && sendPin()}
            style={{ width: '100%', boxSizing: 'border-box', textAlign: 'center', letterSpacing: 6, fontSize: 'max(1rem, 1.125em)' }}
          />
          {error && step === 'pin' && <p id="auth-pin-error" className="au-err" role="alert" style={{ textAlign: 'center', marginTop: 10 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="zs-btn-secondary" style={{ flex: 1 }} onClick={goBack}>Retour</button>
            <button className="zs-btn-primary" style={{ flex: 2 }} disabled={busy} onClick={sendPin}>{busy ? 'Vérification…' : 'Finaliser'}</button>
          </div>
        </div>
      )}

      <p className="au-sub" style={{ textAlign: 'center', fontSize: 10, marginTop: 26, letterSpacing: '.04em', color: '#5a5470' }}>UQZ · ton marché de poche · REEL APP</p>
      </div>
      </div>

      {(() => {
        const isInfo = Boolean(info);
        const accent = '#3b9dff';
        const accentSoft = 'rgba(59,157,255,.14)';
        const accentBorder = 'rgba(59,157,255,.4)';
        return info ? (
        <div
          onClick={() => { setError(''); setInfo(''); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 600,
            background: 'rgba(0,0,0,.5)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24,
            animation: 'uqFadeIn .18s ease',
          }}
        >
          <style>{`@keyframes uqFadeIn{from{opacity:0}to{opacity:1}}@keyframes uqPop{from{opacity:0;transform:scale(.92) translateY(8px)}to{opacity:1;transform:scale(1) translateY(0)}}`}</style>
          <div
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(262px,100%)',
              borderRadius: 16,
              background: 'rgba(14,12,24,.95)',
              border: `1px solid ${accentBorder}`,
              boxShadow: `0 20px 50px rgba(0,0,0,.6), 0 0 24px ${accentSoft}`,
              padding: '16px 16px 14px',
              textAlign: 'center',
              animation: 'uqPop .22s cubic-bezier(.2,.9,.3,1.2)',
            }}
          >
            <div
              style={{
                width: 40, height: 40, borderRadius: '50%', margin: '0 auto 10px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: accentSoft,
                border: `1px solid ${accentBorder}`,
                color: accent,
              }}
            >
              <Icon name="alertTriangle" size={20} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', marginBottom: 5 }}>
              Info
            </div>
            <div style={{ fontSize: 12.5, color: '#aab0bd', lineHeight: 1.5, marginBottom: 14 }}>
              {info}
            </div>
            <button
              type="button"
              onClick={() => { setError(''); setInfo(''); }}
              style={{
                width: '100%', minHeight: 40, borderRadius: 11, border: 'none', cursor: 'pointer',
                background: 'linear-gradient(135deg,#3b9dff,#8a2be2)',
                color: '#fff', fontSize: 13.5, fontWeight: 700,
              }}
            >
              Super
            </button>
          </div>
        </div>
        ) : null;
      })()}
      {/* Menu 3 points : options d'accès centrées */}

      {menuOpen && (
        <div
          onClick={() => setMenuOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 400,
            background: 'rgba(0,0,0,.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Options de connexion"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(320px,100%)',
              borderRadius: 16,
              background: 'rgba(0,0,0,.68)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              border: '1px solid rgba(255,255,255,.08)',
              boxShadow: '0 18px 44px rgba(0,0,0,.5)',
              padding: 8,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.1em', color: '#9aa0aa', padding: '6px 10px 8px' }}>
              UQZ · OPTIONS
            </div>
            {(
              [
                { icon: 'smartphone' as const, label: 'Connexion avec mon numéro de téléphone', act: () => setPhoneOpen(true) },
                { icon: 'shield' as const, label: 'Lire la politique de confidentialité avec l’IA aide', act: () => setAiOpen(true) },
                { icon: 'user' as const, label: 'Créer un compte', act: () => onCreate?.() },
                { icon: 'sparkle' as const, label: 'Essayer en mode démo', act: demoLogin },
              ]
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => { setMenuOpen(false); setInfo(''); opt.act(); }}
                style={{
                  width: '100%',
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '10px 10px', borderRadius: 12, border: 'none',
                  background: 'transparent', color: '#eef1f7',
                  fontSize: 12.5, fontWeight: 600, textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: 30, height: 30, borderRadius: 9, flex: 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'linear-gradient(135deg,rgba(230,57,70,.2),rgba(138,43,226,.2))',
                    border: '1px solid rgba(255,255,255,.1)',
                  }}
                >
                  <Icon name={opt.icon} size={15} />
                </span>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <AuthAiSheet open={aiOpen} onClose={() => setAiOpen(false)} />
      <PhoneLoginSheet open={phoneOpen} onClose={() => setPhoneOpen(false)} />
    </div>
  );
}

export default AuthScreen;
