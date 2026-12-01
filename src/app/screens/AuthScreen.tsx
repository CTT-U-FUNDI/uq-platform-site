import { useState } from 'react';
import apiClient from '../../api/client';
import { Icon } from '../../components/ui/Icon';
import { ZandoMark } from '../_hors_v3/components/ZandoMark';
import { AuthAiSheet } from '../_hors_v3/components/AuthAiSheet';
import { PhoneLoginSheet } from './PhoneLoginSheet';
import '../foundation/theme.css';

type AuthStep = 'account' | 'password' | 'pin';

type AuthSession = {
  sessionId: string;
  tfaToken: string;
  isOwner?: boolean;
};

const unwrap = <T,>(p: Promise<{ data: T }>) => p.then((r) => r.data);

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
  const [info, setInfo] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);

  const sendStep1 = async () => {
    const num = uq.trim().toUpperCase();
    if (!/^UQ-[A-Z0-9-]+$/.test(num)) { setError('Saisissez un numéro UQ valide.'); return; }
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
      if (!data.session_id || !data.tfa_token) throw new Error('Réponse de connexion incomplète.');
      setSession({ sessionId: data.session_id, tfaToken: data.tfa_token, isOwner: Boolean(data.is_owner) });
      setUq(num);
      setStep('password');
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Compte introuvable.');
    } finally { setBusy(false); }
  };

  const finalize = async (isOwner: boolean, authSession: AuthSession) => {
    const endpoint = isOwner ? '/api/secure/finalize-owner' : '/api/secure/finalize-user';
    const data = await unwrap<any>(apiClient.post(endpoint, {
      session_id: authSession.sessionId,
      tfa_token: authSession.tfaToken,
    }));
    if (data.status !== 'success' || !data.token) throw new Error(data.message || 'La session n’a pas pu être finalisée.');
    localStorage.setItem('uq_token', data.token);
    if (data.uq_number) localStorage.setItem('uq_number', data.uq_number);
    if (data.uq_email) localStorage.setItem('uq_email', data.uq_email);
    if (data.uq_pseudo) localStorage.setItem('uq_pseudo', data.uq_pseudo);
    if (data.display_name) localStorage.setItem('uq_name', data.display_name);
    if (data.account) localStorage.setItem('uq_account', JSON.stringify(data.account));
    onLogin();
  };

  const sendPassword = async () => {
    if (!password) { setError('Mot de passe requis.'); return; }
    setBusy(true); setError('');
    try {
      let current: AuthSession | null = null;
      let owner = false;
      let needsPin = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const first = attempt === 0 && session
          ? { session_id: session.sessionId, tfa_token: session.tfaToken, is_owner: session.isOwner }
          : await unwrap<any>(apiClient.post('/api/secure/step1', { uq_number: uq }));
        if (!first.session_id || !first.tfa_token) throw new Error('Session de connexion indisponible.');
        const second = await unwrap<any>(apiClient.post('/api/secure/step2', {
          session_id: first.session_id,
          tfa_token: first.tfa_token,
          password,
        }));
        if (second.status === 'attempt_required') continue;
        if (second.status !== 'step_required' && second.status !== 'success') throw new Error(second.message || 'Identifiants incorrects.');
        owner = Boolean(second.is_owner ?? first.is_owner);
        current = { sessionId: first.session_id, tfaToken: second.tfa_token || first.tfa_token };
        needsPin = owner && Number(second.step) === 3;
        break;
      }
      if (!current) throw new Error('La vérification n’a pas abouti. Réessayez.');
      setPassword('');
      if (needsPin) {
        setSession(current);
        setStep('pin');
        return;
      }
      await finalize(owner, current);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Connexion impossible.');
    } finally { setBusy(false); }
  };

  const sendPin = async () => {
    if (!session || pin.length < 4) { setError('Code PIN requis.'); return; }
    setBusy(true); setError('');
    try {
      const data = await unwrap<any>(apiClient.post('/api/secure/step-login-pin', {
        session_id: session.sessionId,
        tfa_token: session.tfaToken,
        login_pin: pin,
      }));
      if (data.status !== 'step_required' && data.status !== 'success') throw new Error(data.message || 'Code PIN incorrect.');
      await finalize(true, { ...session, tfaToken: data.tfa_token || session.tfaToken });
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Code PIN incorrect.');
    } finally { setBusy(false); }
  };

  const goBack = () => {
    setError('');
    setPassword('');
    setPin('');
    setSession(null);
    setStep(step === 'pin' ? 'password' : 'account');
  };

  return (
    <div className="zs-root uq-auth-shell">
      {/* Logo */}
      <div style={{ textAlign: 'center', marginTop: 48, marginBottom: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
          <ZandoMark size={56} zoom={1.08} />
        </div>
        <div style={{ fontSize: 11, color: '#ffffff', marginTop: 4, fontWeight: 500 }}>
          {step === 'account' ? 'Saisis ton numéro UQZ' : step === 'password' ? 'Mot de passe' : 'Vérification PIN'}
        </div>
      </div>

      {step === 'account' && (
        <div className="uq-auth-form">
          <input
            className="zs-field-box"
            value={uq}
            onChange={(e) =>
              setUq(
                'UQ-' +
                  e.target.value
                    .replace(/^UQ-/i, '')
                    .toUpperCase()
                    .replace(/[^A-Z0-9-]/g, ''),
              )
            }
            placeholder="UQ-00000000"
            inputMode="text"
            autoComplete="username"
            autoFocus
            style={{ textAlign: 'center', letterSpacing: 1 }}
          />
          <button className="zs-btn-primary" disabled={busy} onClick={sendStep1} style={{ minHeight: 50 }}>
            {busy ? 'Vérification…' : 'Continuer'}
          </button>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
            <button
              type="button"
              aria-label="Plus d'options"
              onClick={() => setMenuOpen(true)}
              style={{
                width: 34,
                height: 34,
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
              <Icon name="moreHorizontal" size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 'password' && (
        <div className="uq-auth-form">
          <input
            className="zs-field-box" type="password" autoComplete="current-password" placeholder="Mot de passe"
            value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
          />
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
            value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus
            style={{ textAlign: 'center', letterSpacing: 8, fontSize: 20 }}
          />
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="zs-btn-secondary" style={{ flex: 1 }} onClick={goBack}>Retour</button>
            <button className="zs-btn-primary" style={{ flex: 2 }} disabled={busy} onClick={sendPin}>{busy ? 'Vérification…' : 'Finaliser'}</button>
          </div>
        </div>
      )}

      {error && <p style={{ color: '#f43f5e', fontSize: 12.5, marginTop: 14, textAlign: 'center' }}>{error}</p>}
      {info && <p style={{ color: '#8CD4FF', fontSize: 12.5, marginTop: 14, textAlign: 'center' }}>{info}</p>}
      <p style={{ color: '#5a5a6a', fontSize: 11, marginTop: 30, textAlign: 'center' }}>UQZ · ton marché de poche</p>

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
              width: 'min(340px,100%)',
              borderRadius: 20,
              background: 'rgba(22,19,38,.97)',
              border: '1px solid rgba(255,255,255,.12)',
              boxShadow: '0 24px 60px rgba(0,0,0,.55)',
              padding: 10,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.1em', color: '#9aa0aa', padding: '8px 12px 10px' }}>
              UQZ · OPTIONS
            </div>
            {(
              [
                { icon: 'smartphone' as const, label: 'Connexion avec mon numéro de téléphone', act: () => setPhoneOpen(true) },
                { icon: 'shield' as const, label: 'Lire la politique de confidentialité avec l’IA aide', act: () => setAiOpen(true) },
                { icon: 'user' as const, label: 'Créer un compte', act: () => onCreate?.() },
              ]
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => { setMenuOpen(false); setInfo(''); opt.act(); }}
                style={{
                  width: '100%',
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '13px 12px', borderRadius: 14, border: 'none',
                  background: 'transparent', color: '#eef1f7',
                  fontSize: 14, fontWeight: 600, textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: 36, height: 36, borderRadius: 11, flex: 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'linear-gradient(135deg,rgba(230,57,70,.2),rgba(138,43,226,.2))',
                    border: '1px solid rgba(255,255,255,.1)',
                  }}
                >
                  <Icon name={opt.icon} size={17} />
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
