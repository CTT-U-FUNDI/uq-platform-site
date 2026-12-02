// ============================================================
// UQ Phone Auth — OTP par numero via Firebase Phone Auth.
// Firebase envoie le SMS, retourne un ID token (JWT) que le
// backend verifie via /api/verify/firebase (meme preuve
// Portee::Telephone qu'un code OTP -> account/create inchange).
// Fallback : /api/verify/challenge cote backend si Firebase
// est indisponible (ex. WebView sans reCAPTCHA).
// ============================================================
import {
  signInWithPhoneNumber,
  RecaptchaVerifier,
  type ConfirmationResult,
} from 'firebase/auth';
import { fbAuth } from './firestore';
import { apiFetch } from '../api/client';

let confirmation: ConfirmationResult | null = null;
let verifier: RecaptchaVerifier | null = null;

export interface FirebaseOtpDebut {
  ok: boolean;
  /** true = SMS reel envoye par Firebase ; false = fallback backend. */
  firebase: boolean;
  /** jeton challenge backend quand firebase=false */
  jeton?: string;
  mode?: string;
  message?: string;
  error?: string;
}

function assurerVerificatif(): RecaptchaVerifier {
  if (verifier) return verifier;
  verifier = new RecaptchaVerifier(fbAuth, 'uq-firebase-recaptcha', {
    size: 'invisible',
    callback: () => {},
    'expired-callback': () => { verifier = null; },
  });
  return verifier;
}

/** Demande l'envoi du SMS Firebase pour un numero E.164. */
export async function envoyerOtpFirebase(e164: string): Promise<FirebaseOtpDebut> {
  try {
    await fbAuth.authStateReady?.();
    const res = await signInWithPhoneNumber(fbAuth, e164, assurerVerificatif());
    confirmation = res;
    verifier = null; // consommé — le prochain envoi recreera un verifier
    return { ok: true, firebase: true };
  } catch (e: any) {
    // Repli backend : le serveur garde son propre flux challenge/confirm.
    return { ok: false, firebase: false, error: e?.message || 'firebase_indisponible' };
  }
}

/** Confirme le code Firebase -> ID token -> preuve backend. */
export async function confirmerOtpFirebase(code: string): Promise<{
  ok: boolean; jetonVerifie?: string; error?: string;
}> {
  if (!confirmation) return { ok: false, error: 'Aucune verification en cours.' };
  try {
    const cred = await confirmation.confirm(code);
    confirmation = null;
    const idToken = await cred.user.getIdToken();
    const resp = await apiFetch('/api/verify/firebase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: idToken }),
    });
    const data = await resp.json().catch(() => ({} as any));
    if (!resp.ok || data.status !== 'success' || !data.jeton_verifie) {
      return { ok: false, error: data.message || 'Verification refusee par le serveur.' };
    }
    return { ok: true, jetonVerifie: data.jeton_verifie };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Code incorrect ou expire.' };
  }
}
