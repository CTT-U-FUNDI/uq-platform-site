import { useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { PopupErreur } from '../../components/ui/PopupErreur';
import { classerErreur, erreurSaisie, type MessageErreur } from '../../lib/messagesErreur';
import { ZandoMark } from '../_hors_v3/components/ZandoMark';
import {
  checkPhone,
  confirmOtp,
  requestOtp,
} from '../../v2/lib/api';
import '../foundation/theme.css';

/**
 * PhoneLoginSheet — « Connexion avec ton numéro », même état visuel
 * que l'écran de connexion : plein écran, logo ZandoMark, formulaire
 * centré. RDC uniquement : indicatif +243 fixe, numéro national seul.
 * Étapes : numéro → code OTP → vérifié.
 */

type Etape = 'numero' | 'code' | 'verifie';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Normalise la saisie RDC : retire l'indicatif local 0, garde les chiffres. */
const normaliserRdc = (saisie: string): string => {
  let d = saisie.replace(/\D/g, '');
  if (d.startsWith('00243')) d = d.slice(5);
  if (d.startsWith('243')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
};

/** Numéro national RDC valide : 9 chiffres commençant par 8 ou 9. */
const estNumeroRdc = (national: string) => /^[89]\d{8}$/.test(national);

export function PhoneLoginSheet({ open, onClose }: Props) {
  const [etape, setEtape] = useState<Etape>('numero');
  const [national, setNational] = useState('');
  const [code, setCode] = useState('');
  const [jeton, setJeton] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageErreur | null>(null);
  const [popup, setPopup] = useState<MessageErreur | null>(null);
  const afficherErreur = (m: MessageErreur) => { setError(m); setPopup(m); };
  const fermerPopup = () => { setPopup(null); setError(null); };
  const [info, setInfo] = useState('');

  if (!open) return null;

  const telephoneComplet = `+243${national}`;

  const reinitialiser = () => {
    setEtape('numero');
    setNational('');
    setCode('');
    setJeton('');
    setError(null);
    setInfo('');
  };

  const fermer = () => {
    reinitialiser();
    onClose();
  };

  const envoyerCode = async () => {
    if (busy) return;
    if (!estNumeroRdc(national)) { afficherErreur(erreurSaisie('Numéro invalide', 'Ce numéro ne respecte pas le format RDC : 9 chiffres, commence par 8 ou 9.', 'Vérifie ton numéro, puis réessaie.')); return; }
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      const check = await checkPhone(telephoneComplet);
      if (check.httpStatus >= 400) {
        throw new Error(check.raison || 'Numéro invalide.');
      }
      const otp = await requestOtp('telephone', telephoneComplet);
      if (otp.httpStatus >= 400 || (otp.status !== 'success' && otp.status !== 'challenge_sent')) {
        throw new Error(otp.message || otp.raison || 'Envoi du code impossible.');
      }
      if (!otp.jeton) throw new Error('Réponse OTP incomplète.');
      setJeton(otp.jeton);
      setEtape('code');
      setInfo(
        otp.mode === 'reportee'
          ? 'Mode test : aucun SMS réel pour l’instant — le code est accepté directement.'
          : `Code envoyé par SMS au ${telephoneComplet}.`,
      );
    } catch (e) {
      afficherErreur(classerErreur(e, 'Envoi du code impossible.'));
    } finally {
      setBusy(false);
    }
  };

  const verifierCode = async () => {
    if (busy) return;
    if (code.trim().length < 4) { afficherErreur(erreurSaisie('Code trop court', 'Le code reçu par SMS fait moins de 4 chiffres.', 'Écris le code complet reçu par SMS.')); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await confirmOtp(jeton, code.trim());
      if (res.httpStatus >= 400 || res.status !== 'success' || res.verifie === false) {
        throw new Error(res.message || res.raison || 'Code incorrect ou expiré.');
      }
      setEtape('verifie');
    } catch (e) {
      afficherErreur(classerErreur(e, 'Vérification impossible.'));
    } finally {
      setBusy(false);
    }
  };

  const sousTitre =
    etape === 'numero'
      ? 'RDC · +243 uniquement'
      : etape === 'code'
        ? `Code envoyé au ${telephoneComplet}`
        : 'Ton numéro est confirmé';

  return (
    <div className="zs-root uq-auth-shell" style={{ position: 'fixed', inset: 0, zIndex: 600, background: 'var(--uq-bg, #0e0a23)' }}>
      <button
        type="button"
        aria-label="Retour à la connexion"
        onClick={fermer}
        style={{
          position: 'absolute', top: 'calc(16px + env(safe-area-inset-top,0px))', left: 16,
          width: 40, height: 40, borderRadius: 12,
          border: '1px solid rgba(255,255,255,.12)',
          background: 'rgba(255,255,255,.05)', color: '#cfd6e4',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <Icon name="arrowLeft" size={18} />
      </button>

      {/* Même en-tête que la connexion : logo + sous-titre */}
      <div style={{ textAlign: 'center', marginTop: 48, marginBottom: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
          <ZandoMark size={56} zoom={1.08} />
        </div>
        <div style={{ fontSize: 11, color: '#ffffff', marginTop: 4, fontWeight: 500 }}>{sousTitre}</div>
      </div>

      <div className="uq-auth-form">
        {etape === 'numero' && (
          <>
            <label className="zs-label-bar" style={{ justifyContent: 'flex-start' }}>
              Ton numéro UQZ
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <div
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '0 14px', borderRadius: 18, flex: 'none',
                  border: '1px solid var(--border, rgba(255,255,255,.11))',
                  background: 'var(--surface, rgba(255,255,255,.045))',
                  fontWeight: 800, fontSize: 14, color: '#fff',
                }}
              >
                <span style={{ fontSize: 13 }}>🇨🇩</span> +243
              </div>
              <input
                className="zs-field-box"
                value={national}
                onChange={(e) => setNational(normaliserRdc(e.target.value).slice(0, 9))}
                placeholder="810 000 000"
                inputMode="tel"
                autoFocus
                style={{ flex: 1, letterSpacing: 1 }}
                onKeyDown={(e) => e.key === 'Enter' && envoyerCode()}
              />
            </div>
            <div style={{ fontSize: 11, color: '#7d8598', marginTop: -4 }}>
              9 chiffres, commence par 8 ou 9 — ex. 991234567
            </div>
            <button
              className="zs-btn-primary"
              type="button"
              onClick={envoyerCode}
              disabled={busy || !estNumeroRdc(national)}
              style={{ minHeight: 50, opacity: busy || !estNumeroRdc(national) ? 0.55 : 1 }}
            >
              {busy ? 'Vérification…' : 'Recevoir le code'}
            </button>
          </>
        )}

        {etape === 'code' && (
          <>
            <label className="zs-label-bar" style={{ justifyContent: 'flex-start' }}>
              Code reçu par SMS
            </label>
            <input
              className="zs-field-box"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="••••••"
              inputMode="numeric"
              autoFocus
              style={{ textAlign: 'center', letterSpacing: 8, fontSize: 20 }}
              onKeyDown={(e) => e.key === 'Enter' && verifierCode()}
            />
            <button
              className="zs-btn-primary"
              type="button"
              onClick={verifierCode}
              disabled={busy || code.trim().length < 4}
              style={{ minHeight: 50, opacity: busy || code.trim().length < 4 ? 0.55 : 1 }}
            >
              {busy ? 'Vérification…' : 'Vérifier le code'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
              <button
                type="button"
                onClick={() => { setEtape('numero'); setCode(''); setError(null); setInfo(''); }}
                style={{ background: 'none', border: 'none', color: '#9aa0aa', fontSize: 12, cursor: 'pointer', padding: 4 }}
              >
                ← Changer de numéro
              </button>
              <button
                type="button"
                onClick={envoyerCode}
                disabled={busy}
                style={{ background: 'none', border: 'none', color: '#8CD4FF', fontSize: 12, cursor: 'pointer', padding: 4 }}
              >
                Renvoyer le code
              </button>
            </div>
          </>
        )}

        {etape === 'verifie' && (
          <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
            <div
              style={{
                width: 56, height: 56, borderRadius: '50%', margin: '0 auto 14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'linear-gradient(135deg,#e63946,#8a2be2)',
              }}
            >
              <Icon name="check" size={26} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
              {telephoneComplet} vérifié
            </div>
            <div style={{ fontSize: 12.5, color: '#9aa0aa', lineHeight: 1.5 }}>
              La connexion directe par numéro de téléphone arrive bientôt.
              En attendant, connecte-toi avec ton numéro UQ.
            </div>
            <button className="zs-btn-primary" type="button" onClick={fermer} style={{ minHeight: 50 }}>
              Compris
            </button>
          </div>
        )}

        {error && <p style={{ color: '#f43f5e', fontSize: 12.5, marginTop: 14, textAlign: 'center' }}>{error.titre}. {error.texte}</p>}
        {info && <p style={{ color: '#8CD4FF', fontSize: 11.5, marginTop: 10, textAlign: 'center', lineHeight: 1.4 }}>{info}</p>}
      </div>
      <PopupErreur erreur={popup} onClose={fermerPopup} />
    </div>
  );
}

export default PhoneLoginSheet;
