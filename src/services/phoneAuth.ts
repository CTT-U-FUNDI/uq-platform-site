// ============================================================
// UQ Phone Auth — OTP par numero via Firebase Phone Auth.
//
// Sur Android (Capacitor) : plugin natif @capacitor-firebase/authentication
//   → Firebase envoie le VRAI SMS, le code est verifie cote appareil.
// Sur le web : SDK JS + reCAPTCHA invisible (souvent bloque en WebView).
//
// Dans les deux cas l'ID token Firebase part vers /api/verify/firebase
// (meme preuve Portee::Telephone qu'un code OTP -> account/create
// inchange). Repli final : /api/verify/challenge cote backend.
// ============================================================
import { Capacitor } from '@capacitor/core';
import {
  signInWithPhoneNumber,
  RecaptchaVerifier,
  type ConfirmationResult,
} from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { fbAuth } from './firestore';
import { apiFetch } from '../api/client';

const estNatif = () => Capacitor.isNativePlatform();

// ---- Etat natif ----
let natifVerificationId: string | null = null;
let natifTokenPret: string | null = null; // auto-retrieval SMS : déjà connecté
let natifEcouteursPret = false;
let natifEnAttente: ((id: string) => void) | null = null;
let natifEnEchec: ((msg: string) => void) | null = null;

function brancherEcouteursNatifs() {
  if (natifEcouteursPret) return;
  natifEcouteursPret = true;
  void FirebaseAuthentication.addListener('phoneCodeSent', (e) => {
    natifVerificationId = e.verificationId;
    natifEnAttente?.(e.verificationId);
  });
  void FirebaseAuthentication.addListener('phoneVerificationCompleted', () => {
    // SMS auto-lu par Android : l'utilisateur est déjà connecté,
    // on récupère l'ID token tout de suite.
    void FirebaseAuthentication.getIdToken()
      .then((r) => { natifTokenPret = r.token; })
      .catch(() => {});
    natifEnAttente?.('auto');
  });
  void FirebaseAuthentication.addListener('phoneVerificationFailed', (e: any) => {
    natifEnEchec?.(e?.message || 'verification_echouee');
  });
}

// ---- Etat web (repli) ----
let confirmation: ConfirmationResult | null = null;
let verifier: RecaptchaVerifier | null = null;

export interface FirebaseOtpDebut {
  ok: boolean;
  /** true = SMS reel envoye par Firebase ; false = fallback backend. */
  firebase: boolean;
  /** vrai si le SMS a été envoyé par le canal NATIF (Android). */
  natif?: boolean;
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

/** Envoie le SMS : natif Android d'abord, SDK web en repli. */
export async function envoyerOtpFirebase(e164: string): Promise<FirebaseOtpDebut> {
  // 1) Natif : vrai SMS Firebase sans reCAPTCHA.
  if (estNatif()) {
    try {
      brancherEcouteursNatifs();
      natifVerificationId = null;
      natifTokenPret = null;
      const envoi = new Promise<string>((resolve, reject) => {
        natifEnAttente = resolve;
        natifEnEchec = reject;
        window.setTimeout(() => reject(new Error('delai_sms_depasse')), 90_000);
      });
      await FirebaseAuthentication.signInWithPhoneNumber({ phoneNumber: e164 });
      await envoi; // attend phoneCodeSent (ou auto-retrieval)
      natifEnAttente = null;
      natifEnEchec = null;
      return { ok: true, firebase: true, natif: true };
    } catch {
      natifEnAttente = null;
      natifEnEchec = null;
      // On tente quand même le SDK web avant de tomber sur le backend.
    }
  }

  // 2) Web : SDK JS + reCAPTCHA (souvent KO en WebView).
  try {
    await fbAuth.authStateReady?.();
    const res = await signInWithPhoneNumber(fbAuth, e164, assurerVerificatif());
    confirmation = res;
    verifier = null; // consommé — le prochain envoi recreera un verifier
    return { ok: true, firebase: true, natif: false };
  } catch (e: any) {
    // Repli backend : le serveur garde son propre flux challenge/confirm.
    return { ok: false, firebase: false, error: e?.message || 'firebase_indisponible' };
  }
}

/** Echange un ID token Firebase contre la preuve backend. */
async function echangerIdToken(idToken: string): Promise<{
  ok: boolean; jetonVerifie?: string; error?: string;
}> {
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
}

/** Confirme le code : natif → web → preuve backend. */
export async function confirmerOtpFirebase(code: string): Promise<{
  ok: boolean; jetonVerifie?: string; error?: string;
}> {
  // 1) Natif : auto-retrieval déjà connecté → token direct.
  if (natifTokenPret) {
    const token = natifTokenPret;
    natifTokenPret = null;
    try {
      return await echangerIdToken(token);
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Verification refusee.' };
    }
  }
  // 2) Natif : code saisi par l'utilisateur.
  if (natifVerificationId) {
    try {
      await FirebaseAuthentication.confirmVerificationCode({
        verificationId: natifVerificationId,
        verificationCode: code,
      });
      natifVerificationId = null;
      const { token } = await FirebaseAuthentication.getIdToken();
      return await echangerIdToken(token);
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Code incorrect ou expire.' };
    }
  }

  // 3) Web SDK.
  if (!confirmation) return { ok: false, error: 'Aucune verification en cours.' };
  try {
    const cred = await confirmation.confirm(code);
    confirmation = null;
    const idToken = await cred.user.getIdToken();
    return await echangerIdToken(idToken);
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Code incorrect ou expire.' };
  }
}
