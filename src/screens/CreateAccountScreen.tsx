import { useState, useEffect, useRef } from 'react';
import { apiFetch } from '../api/client';
import { HumanScenePuzzle } from '../app/_hors_v3/components/HumanScenePuzzle';
import { Sheet } from '../app/_hors_v3/components/Ui';
import { ZandoMark } from '../app/_hors_v3/components/ZandoMark';
import { Icon } from '../components/ui/Icon';
import {
  IconMedal, IconIdCard, IconKeypad, IconMail, IconKey,
  IconSparkle, IconEye, IconFingerprint, IconMoreVertical
} from '../components/ui/Icons';
import {
  IconUser, IconLock, IconCopy, IconCheck, IconClose
} from '../components/ui/UQIcons';
import { FixoAssistant } from '../components/ui/FixoAssistant';
import '../app/foundation/theme.css';
import { useScreen } from '../context/ScreenContext';
import {
  validatePrenom, validateNom, validateDateNaissance,
  validateCountry, validatePassword
} from '../utils/validators';
import {
  geoPaysOuverts, geoRegions, geoVilles,
  indicatifDe, type GeoPays, type GeoItem,
} from '../services/geo';
import { envoyerOtpFirebase, confirmerOtpFirebase } from '../services/phoneAuth';

interface CreateAccountScreenProps {
  onBack: () => void;
  onSuccess: (accountInfo: any) => void;
}

type Step =
  | 'welcome' | 'prenom' | 'nom' | 'date' | 'lieu' | 'pays'
  | 'adresse' | 'phone' | 'sms' | 'password' | 'password2'
  | 'sexe' | 'statut_marital' | 'ville_provenance' | 'ville_actuelle'
  | 'contacts' | 'promo' | 'creating' | 'recap' | 'success';

/** Pays ouverts a l'inscription — charges depuis /api/geo/countries (ISO3).
 *  Secours statique si l'API geo est injoignable. */
const PAYS_SECOURS: GeoPays[] = [
  { code: 'COD', code2: 'CD', nom: 'Congo-Kinshasa', phone_prefix: '+243', enabled: true, region_level: 'province', region_label_fr: 'Province' },
  { code: 'CMR', code2: 'CG', nom: 'Cameroun', phone_prefix: '+237', enabled: true, region_level: 'region', region_label_fr: 'Region' },
  { code: 'TCD', code2: 'TD', nom: 'Tchad', phone_prefix: '+235', enabled: true, region_level: 'province', region_label_fr: 'Province' },
];

/** National RDC → E.164 (+243…) ; '' si vide ou invalide (9 chiffres, 8/9). */
const rdcE164 = (national: string): string => {
  let d = national.replace(/\D/g, '');
  if (d.startsWith('00243')) d = d.slice(5);
  if (d.startsWith('243')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^[89]\d{8}$/.test(d) ? `+243${d}` : '';
};

const indicatifPays = (pays: GeoPays | undefined): string =>
  indicatifDe(pays);

export function CreateAccountScreen({ onBack, onSuccess }: CreateAccountScreenProps) {
  const { setScreen } = useScreen();

  const [step, setStep] = useState<Step>('welcome');

  // Form data
  const [prenom, setPrenom] = useState('');
  const [nom, setNom] = useState('');
  const [dateNaissance, setDateNaissance] = useState('');
  // ===== GEO VERROUILLE (backend /api/geo/* — plus de saisie libre) =====
  const [paysList, setPaysList] = useState<GeoPays[]>(PAYS_SECOURS);
  const [pays, setPays] = useState('COD');              // ISO3 — pays de residence
  const [paysNaissance, setPaysNaissance] = useState('COD'); // ISO3
  // Naissance : province/region + ville (ids backend)
  const [naissRegions, setNaissRegions] = useState<GeoItem[]>([]);
  const [naissVilles, setNaissVilles] = useState<GeoItem[]>([]);
  const [naissProvId, setNaissProvId] = useState(0);
  const [naissVilleId, setNaissVilleId] = useState(0);
  // Adresse actuelle : province/region + ville (pays de residence)
  const [adrRegions, setAdrRegions] = useState<GeoItem[]>([]);
  const [adrVilles, setAdrVilles] = useState<GeoItem[]>([]);
  const [adrProvId, setAdrProvId] = useState(0);
  const [adrVilleId, setAdrVilleId] = useState(0);
  const [adresseDetail, setAdresseDetail] = useState(''); // rue/quartier libre
  // Provenance / actuelle (profil) : memes listes geo
  const [provRegions, setProvRegions] = useState<GeoItem[]>([]);
  const [provVilles, setProvVilles] = useState<GeoItem[]>([]);
  const [provProvId, setProvProvId] = useState(0);
  const [provVilleId, setProvVilleId] = useState(0);
  const [actRegions, setActRegions] = useState<GeoItem[]>([]);
  const [actVilles, setActVilles] = useState<GeoItem[]>([]);
  const [actProvId, setActProvId] = useState(0);
  const [actVilleId, setActVilleId] = useState(0);
  const [villeProvenance, setVilleProvenance] = useState('');
  const [villeActuelle, setVilleActuelle] = useState('');
  const [consentOk, setConsentOk] = useState(false);
  const [telephone, setTelephone] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [promoCode, setPromoCode] = useState('');
  // Contacts de récupération : numéro propre (optionnel) + numéro de
  // l'aidant (celui qui a aidé à créer le compte — consentement OTP
  // vérifié après création via /api/aidant/*).
  const [recoveryPhone, setRecoveryPhone] = useState('');
  // Aidant : NUMÉRO UQ d'un compte déjà existant (pas un simple téléphone).
  const [aidantUq, setAidantUq] = useState('UQ-');
  const [aidantCheck, setAidantCheck] = useState<'idle' | 'checking' | 'ok' | 'ko'>('idle');
  const [aidantNom, setAidantNom] = useState('');
  // ===== PROFIL COMPLET (12 Oct 2026) =====
  const [sexe, setSexe] = useState('');
  const [statutMarital, setStatutMarital] = useState('');

  // ===== Verification telephone reelle (OTP a usage unique) =====
  // /api/verify/challenge envoie le code, /api/verify/confirm retourne
  // jeton_verifie — preuve presentee a /api/account/create.
  const [otpJeton, setOtpJeton] = useState('');
  const [otpMode, setOtpMode] = useState<'' | 'reel' | 'reportee'>('');
  const [otpMessage, setOtpMessage] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [preuveTel, setPreuveTel] = useState('');
  const [telephoneE164, setTelephoneE164] = useState('');
  const [otpFirebase, setOtpFirebase] = useState(false);

  // ===== Preuve humaine — exigee par /api/account/create (usage unique) =====
  const [passHumain, setPassHumain] = useState('');
  const [defiOuvert, setDefiOuvert] = useState(false);
  const [defi, setDefi] = useState<{ jeton: string; objets: number[]; cibleIdx: number } | null>(null);
  const [defiBusy, setDefiBusy] = useState(false);
  const [defiErreur, setDefiErreur] = useState('');
  const defiResolve = useRef<((pass: string) => void) | null>(null);

  // UI
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showUQAI, setShowUQAI] = useState(false);
  const [uqaiTopic, setUqaiTopic] = useState<string | undefined>(undefined);
  const [showPassword, setShowPassword] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setScreen('creation');
    geoPaysOuverts()
      .then((liste) => { if (liste.length) setPaysList(liste); })
      .catch(() => {});
  }, [setScreen]);

  const paysCourant = paysList.find((p) => p.code === pays);
  const paysNaissCourant = paysList.find((p) => p.code === paysNaissance);

  // Charge les provinces/villes quand on atteint une etape geo.
  useEffect(() => {
    if (step === 'lieu') {
      geoRegions(paysNaissance).then(setNaissRegions).catch(() => setNaissRegions([]));
    }
    if (step === 'adresse') {
      geoRegions(pays).then(setAdrRegions).catch(() => setAdrRegions([]));
    }
    if (step === 'ville_provenance') {
      geoRegions(pays).then(setProvRegions).catch(() => setProvRegions([]));
    }
    if (step === 'ville_actuelle') {
      geoRegions(pays).then(setActRegions).catch(() => setActRegions([]));
    }
  }, [step, pays, paysNaissance]);

  useEffect(() => {
    if (naissProvId > 0) geoVilles(naissProvId).then(setNaissVilles).catch(() => setNaissVilles([]));
    else setNaissVilles([]);
  }, [naissProvId]);
  useEffect(() => {
    if (adrProvId > 0) geoVilles(adrProvId).then(setAdrVilles).catch(() => setAdrVilles([]));
    else setAdrVilles([]);
  }, [adrProvId]);
  useEffect(() => {
    if (provProvId > 0) geoVilles(provProvId).then(setProvVilles).catch(() => setProvVilles([]));
    else setProvVilles([]);
  }, [provProvId]);
  useEffect(() => {
    if (actProvId > 0) geoVilles(actProvId).then(setActVilles).catch(() => setActVilles([]));
    else setActVilles([]);
  }, [actProvId]);

  /** Libelle "Ville, Province" pour les champs texte legacy. */
  const libelleGeo = (villes: GeoItem[], vid: number, regions: GeoItem[], pid: number) => {
    const v = villes.find((x) => x.id === vid);
    const r = regions.find((x) => x.id === pid);
    return [v?.nom, r?.nom].filter(Boolean).join(', ');
  };

  // Vérification en direct : le numéro UQ de l'aidant doit correspondre à
  // un compte existant (GET /api/account/{uq}/public → 404 sinon).
  useEffect(() => {
    const uq = aidantUq.trim().toUpperCase();
    if (!/^UQ-[A-Z0-9-]{4,}$/.test(uq)) {
      setAidantCheck('idle');
      setAidantNom('');
      return;
    }
    setAidantCheck('checking');
    const t = setTimeout(async () => {
      try {
        const resp = await apiFetch(`/api/account/${encodeURIComponent(uq)}/public`);
        if (resp.ok) {
          const data = await resp.json().catch(() => ({} as any));
          setAidantCheck('ok');
          setAidantNom(String(data?.name || data?.pseudo || data?.display || ''));
        } else {
          setAidantCheck('ko');
          setAidantNom('');
        }
      } catch {
        setAidantCheck('ko');
        setAidantNom('');
      }
    }, 500);
    return () => clearTimeout(t);
  }, [aidantUq]);

  // ====================
  // NAVIGATION
  // ====================

  const goBack = () => {
    const steps: Step[] = ['welcome', 'prenom', 'nom', 'date', 'lieu', 'pays', 'adresse', 'phone', 'sms', 'password', 'password2', 'sexe', 'statut_marital', 'ville_provenance', 'ville_actuelle'];
    const idx = steps.indexOf(step);
    if (idx > 0) setStep(steps[idx - 1]);
    else onBack();
  };

  const next = (nextStep: Step) => {
    setError('');
    setStep(nextStep);
  };

  // ====================
  // VALIDATIONS
  // ====================

  const submitPrenom = () => {
    const v = validatePrenom(prenom);
    if (!v.valid) { setError(v.error || 'Prenom invalide'); return; }
    next('nom');
  };

  const submitNom = () => {
    const v = validateNom(nom);
    if (!v.valid) { setError(v.error || 'Nom invalide'); return; }
    setNom(nom.toUpperCase());
    next('date');
  };

  const submitDate = () => {
    const v = validateDateNaissance(dateNaissance);
    if (!v.valid) { setError(v.error || 'Date invalide'); return; }
    next('lieu');
  };

  const submitLieu = () => {
    if (!naissProvId || !naissVilleId) {
      setError('Choisis ta province et ta ville de naissance');
      return;
    }
    next('pays');
  };

  const submitPays = () => next('adresse');

  const submitAdresse = () => {
    if (!adrProvId || !adrVilleId) {
      setError('Choisis ta province et ta ville');
      return;
    }
    next('phone');
  };

  /** E.164 du numero saisi + indicatif du pays choisi. */
  const e164DuTelephone = (): string => {
    const chiffres = telephone.replace(/\D/g, '');
    const prefixe = indicatifDe(paysCourant).replace(/\D/g, '');
    return '+' + (chiffres.startsWith(prefixe) && chiffres.length > prefixe.length + 3
      ? chiffres
      : prefixe + chiffres);
  };

  /** POST JSON via apiFetch — renvoie {ok, data}. */
  const postJson = async (path: string, body: any) => {
    const resp = await apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => ({} as any));
    return { ok: resp.ok, data };
  };

  /** Envoie le code OTP : Firebase Phone Auth d'abord (vrai SMS),
   *  repli sur /api/verify/challenge si Firebase est indisponible. */
  const envoyerOtp = async () => {
    const e164 = e164DuTelephone();
    if (e164.replace(/\D/g, '').length < 8) {
      setError('Numéro invalide (8 à 15 chiffres)');
      return;
    }
    setOtpBusy(true);
    setError('');
    try {
      // 1) Firebase Phone Auth — le SMS part vraiment.
      const fb = await envoyerOtpFirebase(e164);
      if (fb.ok) {
        setTelephoneE164(e164);
        setOtpJeton('');
        setOtpMode('reel');
        setOtpMessage('');
        setSmsCode('');
        setPreuveTel('');
        setOtpFirebase(true);
        next('sms');
        return;
      }
      // 2) Repli backend challenge/confirm.
      const { ok, data } = await postJson('/api/verify/challenge', {
        portee: 'telephone',
        valeur: e164,
      });
      if (!ok || data.status !== 'success' || !data.jeton) {
        setError(data.message || fb.error || 'Envoi du code impossible.');
        return;
      }
      setTelephoneE164(e164);
      setOtpJeton(data.jeton);
      setOtpMode(data.mode === 'reel' ? 'reel' : 'reportee');
      setOtpMessage(data.message || '');
      setSmsCode('');
      setPreuveTel('');
      setOtpFirebase(false);
      next('sms');
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setOtpBusy(false);
    }
  };

  const submitPhone = () => { void envoyerOtp(); };

  /** Confirme le code : Firebase → /api/verify/firebase, sinon
   *  /api/verify/confirm → jeton_verifie dans les deux cas. */
  const submitSms = async () => {
    if (smsCode.length !== 6 || otpBusy) return;
    if (!otpFirebase && !otpJeton) return;
    setOtpBusy(true);
    setError('');
    try {
      if (otpFirebase) {
        const r = await confirmerOtpFirebase(smsCode);
        if (!r.ok || !r.jetonVerifie) {
          setError(r.error || 'Code incorrect ou expiré.');
          return;
        }
        setPreuveTel(r.jetonVerifie);
        next('password');
        return;
      }
      const { ok, data } = await postJson('/api/verify/confirm', {
        jeton: otpJeton,
        code: smsCode,
      });
      if (!ok || data.status !== 'success' || !data.jeton_verifie) {
        setError(data.message || 'Code incorrect ou expiré.');
        return;
      }
      setPreuveTel(data.jeton_verifie);
      next('password');
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setOtpBusy(false);
    }
  };

  // ====================
  // PREUVE HUMAINE (scène) — exigée par /api/account/create
  // ====================
  const ouvrirDefi = async () => {
    setDefiErreur('');
    setDefiBusy(true);
    try {
      const resp = await apiFetch('/api/human/begin?type=scene', { method: 'POST' });
      const debut = await resp.json().catch(() => ({} as any));
      if (
        !resp.ok || debut.status !== 'success' || !debut.jeton ||
        !debut.objets || debut.objets.length < 3 || debut.cible_idx === undefined
      ) {
        setDefiErreur(debut.message || 'Défi indisponible — réessaie.');
        return;
      }
      setDefi({ jeton: debut.jeton, objets: debut.objets, cibleIdx: debut.cible_idx });
    } catch {
      setDefiErreur('Connexion au serveur impossible.');
    } finally {
      setDefiBusy(false);
    }
  };

  const reponseDefi = async (nombre: number) => {
    if (!defi || defiBusy) return;
    setDefiBusy(true);
    setDefiErreur('');
    try {
      const { ok, data } = await postJson('/api/human/verify', {
        jeton: defi.jeton,
        choix: nombre,
        interaction: {
          input_type: 'touch',
          pointer_samples: 1,
          path_length: 0,
          direction_changes: 0,
          motion_samples: 0,
          motion_variance: 0,
        },
      });
      if (ok && data.status === 'success' && data.verification_reussie && data.pass) {
        setPassHumain(data.pass);
        setDefiOuvert(false);
        setDefi(null);
        defiResolve.current?.(data.pass);
        defiResolve.current = null;
        return;
      }
      setDefiErreur(data.message || 'Mauvais numéro — réessaie.');
    } catch {
      setDefiErreur('Connexion au serveur impossible.');
    } finally {
      setDefiBusy(false);
    }
  };

  const fermerDefi = () => {
    setDefiOuvert(false);
    setDefi(null);
    defiResolve.current?.('');
    defiResolve.current = null;
  };

  /** Garantit un pass frais : le serveur l'exige à usage unique. */
  const assurerPassHumain = async (): Promise<string> => {
    if (passHumain) return passHumain;
    return await new Promise<string>((resolve) => {
      defiResolve.current = resolve;
      setDefiOuvert(true);
      void ouvrirDefi();
    });
  };

  const submitPassword = () => {
    const v = validatePassword(password);
    if (!v.valid) { setError(v.error || 'Mot de passe invalide'); return; }
    next('password2');
  };

  const submitPassword2 = () => {
    if (password !== confirmPassword) { setError('Les mots de passe ne correspondent pas'); return; }
    next('sexe');
  };

  const submitPromo = async () => {
    if (!consentOk) { setError("Accepte les conditions pour créer ton compte."); return; }
    if (!naissProvId || !naissVilleId) { setError('Lieu de naissance incomplet.'); return; }
    // L'aidant saisi à l'étape contacts sera lié après création : le backend
    // /api/aidant/ajouter exige le JWT du nouveau compte — on le garde en
    // session pour que l'app puisse reprendre la demande au premier login.
    const recoveryE164 = rdcE164(recoveryPhone);
    // Aidant : numéro UQ vérifié existant — conservé pour être lié après
    // création via /api/aidant/ajouter { uq_aidant } (JWT du nouveau compte).
    const aidantUqVal = aidantUq.trim().toUpperCase();
    if (/^UQ-[A-Z0-9-]{4,}$/.test(aidantUqVal) && aidantCheck === 'ok') {
      try { sessionStorage.setItem('uq_pending_aidant', aidantUqVal); } catch {}
    } else {
      try { sessionStorage.removeItem('uq_pending_aidant'); } catch {}
    }
    // Telephone : E.164 déjà calculé à l'envoi de l'OTP (indicatif du pays).
    const telE164 = telephoneE164 || e164DuTelephone();
    // Geo verrouillee : libelles composables pour les champs legacy.
    const naissLib = libelleGeo(naissVilles, naissVilleId, naissRegions, naissProvId);
    const adrLib = libelleGeo(adrVilles, adrVilleId, adrRegions, adrProvId);
    const adresseComplete = [adresseDetail.trim(), adrLib].filter(Boolean).join(', ');
    const provLib = libelleGeo(provVilles, provVilleId, provRegions, provProvId);
    const actLib = libelleGeo(actVilles, actVilleId, actRegions, actProvId);
    const nationalite = pays; // nationalite = pays de residence par defaut
    const neEtranger = paysNaissance !== nationalite;

    // Generer un code promo automatique base sur le prenom si vide
    let finalPromo = promoCode.trim().toUpperCase();
    if (!finalPromo) {
      const random4 = Math.floor(1000 + Math.random() * 9000);
      finalPromo = `UQ-${prenom.toUpperCase()}-${random4}`;
    }

    setStep('creating');
    setLoading(true);

    // Preuve humaine : le serveur l'exige a usage unique sur cette route.
    // On ouvre la scene AVANT l'appel pour ne pas gaspiller une tentative.
    const pass = await assurerPassHumain();
    if (!pass) {
      setLoading(false);
      setError('Vérification humaine requise pour créer le compte.');
      setStep('promo');
      return;
    }

    // Animer la progress bar
    let p = 0;
    const interval = setInterval(() => {
      p += 10;
      setProgress(p);
      if (p >= 100) clearInterval(interval);
    }, 200);

    try {
      const resp = await apiFetch('/api/account/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prenom,
          nom,
          date_naissance: dateNaissance,
          lieu_naissance: naissLib || paysNaissance,
          pays: paysCourant?.code2 || 'CD',
          adresse: adresseComplete,
          telephone: telE164,
          password,
          // ===== GEO V2 (verrouillee — /api/geo/*) =====
          nationalite,
          pays_residence: pays,
          pays_naissance: paysNaissance,
          ne_etranger: neEtranger,
          region_naissance_id: naissProvId,
          ville_naissance_id: naissVilleId,
          consentement_conditions: consentOk,
          // PROFIL COMPLET
          sexe,
          statut_marital: statutMarital,
          ville_provenance: provLib,
          ville_actuelle: actLib,
          // Code promo du parrain : uniquement s'il a été saisi par l'utilisateur
          // (le code généré automatiquement n'est PAS un code de parrainage)
          ...(promoCode.trim() ? { code_promo_parrain: promoCode.trim().toUpperCase() } : {}),
          // Contact de récupération : numéro national RDC → E.164 +243.
          ...(recoveryE164 ? { recovery_phone: recoveryE164 } : {}),
          // Preuve OTP : jeton à usage unique de /api/verify/confirm.
          ...(preuveTel ? { verification_telephone: preuveTel } : {}),
          preuve_humaine: pass,
        }),
      });

      const data = await resp.json();

      setTimeout(() => {
        setLoading(false);
        if (data.status === 'success') {
          setResult({ ...data });  // code_promo vient du backend
          setStep('recap');
        } else {
          setError(data.message || 'Erreur lors de la creation');
          setStep('promo');
        }
      }, 2500);
    } catch (err: any) {
      setLoading(false);
      setError(err.message || 'Erreur reseau');
      setStep('promo');
    }
  };

  const copyAll = () => {
    if (!result) return;
    const text = `Numero UQ : ${result.uq_number}\nEmail UQ : ${result.email}\nPseudo : ${result.pseudo}\nMot de passe : ${password}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const goToLogin = () => {
    // Sauvegarder les infos pour pre-remplir le login
    sessionStorage.setItem('uq_pending_login', JSON.stringify({
      uq_number: result?.uq_number || '',
      email: result?.email || '',
      pseudo: result?.pseudo || '',
    }));
    onSuccess(result);
  };

  // ====================
  // RENDU
  // ====================

  const stepNumber = (() => {
    const order: Step[] = ['welcome', 'prenom', 'nom', 'date', 'lieu', 'pays', 'adresse', 'phone', 'sms', 'password', 'password2', 'sexe', 'statut_marital', 'ville_provenance', 'ville_actuelle', 'contacts', 'promo'];
    const idx = order.indexOf(step);
    return idx >= 0 ? idx + 1 : 0;
  })();

  return (
    <div className="zs-root uq-spatial-background ca-wizard min-h-screen flex flex-col relative overflow-hidden text-[var(--uq-text-primary)]">
      {/* Meme etat visuel que l'ecran de connexion : boutons pleine largeur,
          titres ajustes, champs identiques (zs-field-box / zs-btn-primary). */}
      <style>{`
        .ca-wizard .zs-btn-primary,.ca-wizard .zs-btn-secondary{width:100%}
        .ca-wizard .zs-title-xl{font-size:21px;font-weight:700;letter-spacing:-.3px}
        .ca-wizard input.zs-field-box,.ca-wizard select.zs-field-box{min-height:52px;text-align:center}
      `}</style>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* HEADER                                                      */}
      {/* ═══════════════════════════════════════════════════════════ */}
      {step !== 'welcome' && step !== 'creating' && step !== 'success' && (
        <header className="relative z-10 flex items-center justify-between px-4 py-4">
          <button onClick={goBack} className="w-10 h-10 rounded-full bg-[#1A1A24] border border-[#2A2A38] flex items-center justify-center text-[#EAECEF] active:scale-90 transition-all">
            <Icon name="arrowLeft" size={20} />
          </button>
          <div className="flex flex-col items-center">
            <span className="text-xs text-[#8E8E9A] uppercase tracking-wider">CREER UN COMPTE</span>
            {stepNumber > 0 && (
              <span className="text-[10px] text-[#5A5A6A]">Etape {stepNumber}/15</span>
            )}
          </div>
          <button onClick={() => setMenuOpen(!menuOpen)} className="w-10 h-10 rounded-full bg-[#1A1A24] border border-[#2A2A38] flex items-center justify-center text-[#EAECEF] active:scale-90 transition-all">
            <IconMoreVertical size={18} />
          </button>
        </header>
      )}

      {/* Progress bar */}
      {step !== 'welcome' && step !== 'creating' && step !== 'success' && stepNumber > 0 && (
        <div className="relative z-10 px-4 pb-2">
          <div className="w-full h-1 bg-[#1A1A24] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{ width: `${(stepNumber / 15) * 100}%`, background: 'linear-gradient(90deg,#e63946,#8a2be2)' }}
            />
          </div>
        </div>
      )}

      {/* Menu ⋮ */}
      {menuOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
          <div className="absolute top-16 right-4 z-50 w-64 bg-[#1A1A24]/95 backdrop-blur-xl rounded-2xl border border-[#2A2A38] shadow-2xl overflow-hidden">
            <button
              onClick={() => { setMenuOpen(false); setUqaiTopic(undefined); setShowUQAI(true); }}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-[#252533]"
            >
              <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #E63946, #B5378C, #7B5EA7)' }}>
                <span className="text-sm"><Icon name="bot" size={16} tone="info" /></span>
              </div>
              <span className="text-sm font-semibold text-[#EAECEF]"><Icon name="bot" size={16} tone="info" /> UQ AI — Besoin d'aide ?</span>
            </button>
          </div>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* CONTENU                                                     */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 relative z-10">

        {/* ECRAN 1 : BIENVENUE */}
        {step === 'welcome' && (
          <div className="w-full max-w-sm text-center">
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
              <ZandoMark size={64} zoom={1.1} />
            </div>
            <h1 className="text-[#ffffff] text-xl font-bold mt-2 mb-2">Bienvenue dans la famille UQZ</h1>
            <p className="text-[#cfd6e4] text-[12px] mb-8" style={{fontWeight:500}}>L'argent circule là où tu vis.</p>
            <button onClick={() => next('prenom')} className="zs-btn-primary">
              CREER UN COMPTE
            </button>
            <button onClick={onBack} className="zs-btn-secondary" style={{marginTop:12}}>
              J'ai deja un compte
            </button>
          </div>
        )}

        {/* ECRAN 2 : PRENOM */}
        {step === 'prenom' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Comment doit-on t'appeler ?</h1>
            <input
              type="text"
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitPrenom()}
              placeholder="Jean"
              className="zs-field-box"
              autoFocus
            />
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {prenom.length >= 2 && (
              <button onClick={submitPrenom} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ECRAN 3 : NOM */}
        {step === 'nom' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Quel est ton nom de famille ?</h1>
            <div className="zs-field-box">
              <p className="text-[#FCD535] text-xs"><Icon name="alert" size={14} tone="warning" /> Ecris ton nom EXACTEMENT comme sur ta piece d'identite (carte, passeport).</p>
              <p className="text-[#8E8E9A] text-[10px] mt-1">Ce nom sera verifie plus tard dans ton profil.</p>
            </div>
            <input
              type="text"
              value={nom}
              onChange={(e) => setNom(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && submitNom()}
              placeholder="MUTOMBO"
              className="zs-field-box zs-upper"
              autoFocus
            />
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {nom.length >= 2 && (
              <button onClick={submitNom} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ECRAN 4 : DATE */}
        {step === 'date' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Quel est ton jour de fete ?</h1>
            <input
              type="date"
              value={dateNaissance}
              onChange={(e) => setDateNaissance(e.target.value)}
              className="zs-field-box"
              autoFocus
            />
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">Tu dois avoir au moins 13 ans.</p>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {dateNaissance && (
              <button onClick={submitDate} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}
        {/* ECRAN 4.5 : LIEU DE NAISSANCE — pays + province + ville (geo backend) */}
        {step === 'lieu' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Ou es-tu ne ?</h1>
            <select
              value={paysNaissance}
              onChange={(e) => { setPaysNaissance(e.target.value); setNaissProvId(0); setNaissVilleId(0); }}
              className="zs-field-box mb-2"
            >
              {paysList.map(p => (
                <option key={p.code} value={p.code}>{p.nom}</option>
              ))}
            </select>
            <select
              value={naissProvId || ''}
              onChange={(e) => { setNaissProvId(Number(e.target.value)); setNaissVilleId(0); }}
              className="zs-field-box mb-2"
            >
              <option value="">{paysNaissCourant?.region_label_fr || 'Province'}…</option>
              {naissRegions.map(r => (
                <option key={r.id} value={r.id}>{r.nom}</option>
              ))}
            </select>
            <select
              value={naissVilleId || ''}
              onChange={(e) => setNaissVilleId(Number(e.target.value))}
              className="zs-field-box"
              disabled={!naissProvId}
            >
              <option value="">Ville…</option>
              {naissVilles.map(v => (
                <option key={v.id} value={v.id}>{v.nom}</option>
              ))}
            </select>
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">
              Comme sur ta carte d'identite ou ton passeport.
            </p>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {naissProvId > 0 && naissVilleId > 0 && (
              <button onClick={submitLieu} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ECRAN 5 : PAYS DE RESIDENCE (liste backend /api/geo/countries) */}
        {step === 'pays' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Où résides-tu ?</h1>
            <select
              value={pays}
              onChange={(e) => { setPays(e.target.value); setAdrProvId(0); setAdrVilleId(0); }}
              className="zs-field-box"
              autoFocus
            >
              {paysList.map(p => (
                <option key={p.code} value={p.code}>{p.nom} ({p.phone_prefix})</option>
              ))}
            </select>
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">
              Ta nationalité est supposée identique à ton pays de résidence.
            </p>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            <button onClick={submitPays} className="zs-btn-primary">
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN 6 : ADRESSE — province + ville (geo backend) + detail libre */}
        {step === 'adresse' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Où habites-tu ?</h1>
            <select
              value={adrProvId || ''}
              onChange={(e) => { setAdrProvId(Number(e.target.value)); setAdrVilleId(0); }}
              className="zs-field-box mb-2"
            >
              <option value="">{paysCourant?.region_label_fr || 'Province'}…</option>
              {adrRegions.map(r => (
                <option key={r.id} value={r.id}>{r.nom}</option>
              ))}
            </select>
            <select
              value={adrVilleId || ''}
              onChange={(e) => setAdrVilleId(Number(e.target.value))}
              className="zs-field-box mb-2"
              disabled={!adrProvId}
            >
              <option value="">Ville…</option>
              {adrVilles.map(v => (
                <option key={v.id} value={v.id}>{v.nom}</option>
              ))}
            </select>
            <input
              type="text"
              value={adresseDetail}
              onChange={(e) => setAdresseDetail(e.target.value)}
              placeholder="Avenue, quartier, repere (optionnel)"
              className="zs-field-box"
            />
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">
              Province et ville sont verifiees par le serveur — pas de texte libre.
            </p>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {adrProvId > 0 && adrVilleId > 0 && (
              <button onClick={submitAdresse} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ECRAN 7 : TELEPHONE */}
        {step === 'phone' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Sur quel numero peut-on te joindre ?</h1>
            <div className="flex gap-2 mb-1">
              <div className="zs-field-box flex items-center gap-1.5" style={{width:96,flex:'none',justifyContent:'center',fontWeight:800}}>
                {indicatifDe(paysCourant)}
              </div>
              <input
                type="tel"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value.replace(/\D/g,'').slice(0,12))}
                onKeyDown={(e) => e.key === 'Enter' && telephone.replace(/\D/g,'').length >= 8 && submitPhone()}
                placeholder="810 000 000"
                className="zs-field-box flex-1"
                inputMode="tel"
                autoFocus
              />
            </div>
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">Saisis ton numero sans l'indicatif — il est ajoute automatiquement.</p>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {telephone.replace(/\D/g,'').length >= 8 && (
              <button onClick={submitPhone} disabled={otpBusy} className="zs-btn-primary">
                {otpBusy ? 'Envoi SMS...' : 'RECEVOIR LE CODE PAR SMS'}
              </button>
            )}
          </div>
        )}

        {/* ECRAN 8 : SMS — vrai code OTP (/api/verify/challenge + confirm) */}
        {step === 'sms' && (
          <div className="w-full max-w-sm text-center">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Code reçu par SMS</h1>
            <p className="text-[#8E8E9A] text-sm mb-2">Un code à 6 chiffres a été envoyé au {telephoneE164 || telephone}</p>
            {otpMessage && <p className="text-[#8E8E9A] text-[11px] mb-4">{otpMessage}</p>}
            {otpMode === 'reportee' && (
              <p className="text-[#FCD535] text-[11px] mb-4">Mode démo : aucun SMS réel n'est parti (fournisseur non configuré).</p>
            )}
            <input
              type="tel"
              maxLength={6}
              value={smsCode}
              onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => e.key === 'Enter' && smsCode.length === 6 && void submitSms()}
              placeholder="• • • • • •"
              className="zs-field-box"
              autoFocus
            />
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {smsCode.length === 6 && (
              <button onClick={() => void submitSms()} disabled={otpBusy} className="zs-btn-primary">
                {otpBusy ? 'Vérification...' : 'VÉRIFIER'}
              </button>
            )}
            <button onClick={() => void envoyerOtp()} disabled={otpBusy} className="w-full mt-3 py-2 text-[#8E8E9A] text-sm">
              {otpBusy ? 'Envoi...' : 'Renvoyer le code'}
            </button>
          </div>
        )}

        {/* ECRAN 9 : MOT DE PASSE */}
        {step === 'password' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Choisis ton mot de passe</h1>
            <div className="relative mb-3">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ caracteres"
                className="zs-field-box"
              />
              <button onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8E8E9A]">
                <IconEye size={18} />
              </button>
            </div>
            <p className="text-[#8E8E9A] text-xs mt-2">Min 8 car, 1 majuscule, 1 minuscule, 1 chiffre</p>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {password.length >= 8 && (
              <button onClick={submitPassword} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

                {/* ECRAN 9b : CONFIRMATION MOT DE PASSE */}
        {step === 'password2' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Confirme ton mot de passe</h1>
            <div className="relative mb-3">
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirmer le mot de passe"
                className="zs-field-box"
                autoFocus
              />
              <button onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8E8E9A]">
                <IconEye size={18} />
              </button>
            </div>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            {confirmPassword && (
              <button onClick={submitPassword2} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ═══ ECRAN : SEXE ═══ */}
        {step === 'sexe' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Quel est ton sexe ?</h1>
            <div className="grid grid-cols-3 gap-3">
              {[{v:'M',l:'♂️ Homme'},{v:'F',l:'♀️ Femme'},{v:'A',l:'⚧ Autre'}].map(({v,l}) => (
                <button key={v}
                  onClick={() => { setSexe(v); next('statut_marital'); }}
                  className={`zs-cat-tile ${sexe === v ? 'zs-selected' : ''}`}
                >{l}</button>
              ))}
            </div>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
          </div>
        )}

        {/* ═══ ECRAN : STATUT MARITAL ═══ */}
        {step === 'statut_marital' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Situation familiale ?</h1>
            <div className="grid grid-cols-2 gap-3">
              {[{v:'celibataire',l:'💍 Célibataire'},{v:'marie',l:'💒 Marié(e)'},{v:'divorce',l:'💔 Divorcé(e)'},{v:'veuf',l:'🕊️ Veuf(ve)'}].map(({v,l}) => (
                <button key={v}
                  onClick={() => { setStatutMarital(v); next('ville_provenance'); }}
                  className={`zs-cat-tile ${statutMarital === v ? 'zs-selected' : ''}`}
                >{l}</button>
              ))}
            </div>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
          </div>
        )}

        {/* ═══ ECRAN : VILLE PROVENANCE (geo backend) ═══ */}
        {step === 'ville_provenance' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>D'où viens-tu ?</h1>
            <select
              value={provProvId || ''}
              onChange={(e) => { setProvProvId(Number(e.target.value)); setProvVilleId(0); }}
              className="zs-field-box mb-2"
            >
              <option value="">{paysCourant?.region_label_fr || 'Province'}…</option>
              {provRegions.map(r => (
                <option key={r.id} value={r.id}>{r.nom}</option>
              ))}
            </select>
            <select
              value={provVilleId || ''}
              onChange={(e) => setProvVilleId(Number(e.target.value))}
              className="zs-field-box"
              disabled={!provProvId}
            >
              <option value="">Ville…</option>
              {provVilles.map(v => (
                <option key={v.id} value={v.id}>{v.nom}</option>
              ))}
            </select>
            {provProvId > 0 && provVilleId > 0 && (
              <button onClick={() => next('ville_actuelle')} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ═══ ECRAN : VILLE ACTUELLE (geo backend) ═══ */}
        {step === 'ville_actuelle' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Où vis-tu actuellement ?</h1>
            <select
              value={actProvId || ''}
              onChange={(e) => { setActProvId(Number(e.target.value)); setActVilleId(0); }}
              className="zs-field-box mb-2"
            >
              <option value="">{paysCourant?.region_label_fr || 'Province'}…</option>
              {actRegions.map(r => (
                <option key={r.id} value={r.id}>{r.nom}</option>
              ))}
            </select>
            <select
              value={actVilleId || ''}
              onChange={(e) => setActVilleId(Number(e.target.value))}
              className="zs-field-box"
              disabled={!actProvId}
            >
              <option value="">Ville…</option>
              {actVilles.map(v => (
                <option key={v.id} value={v.id}>{v.nom}</option>
              ))}
            </select>
            {actProvId > 0 && actVilleId > 0 && (
              <button onClick={() => next('contacts')} className="zs-btn-primary">
                CONTINUER
              </button>
            )}
          </div>
        )}

        {/* ═══ ECRAN : CONTACTS DE RECUPERATION (optionnel) ═══ */}
        {step === 'contacts' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:8}}>Et si tu perds ton compte ?</h1>
            <p className="text-[#8E8E9A] text-xs text-center mb-5" style={{lineHeight:1.5}}>
              Ajoute des contacts de récupération — tu pourras les modifier plus tard dans les paramètres.
            </p>

            <label className="zs-label-bar" style={{justifyContent:'flex-start',marginBottom:6}}>
              <Icon name="smartphone" size={13} tone="info" /> TON NUMÉRO DE RÉCUPÉRATION
            </label>
            <div className="flex gap-2 mb-1">
              <div className="zs-field-box flex items-center gap-1.5" style={{width:92,flex:'none',justifyContent:'center',fontWeight:800}}>
                🇨🇩 +243
              </div>
              <input
                type="tel"
                value={recoveryPhone}
                onChange={(e) => setRecoveryPhone(e.target.value.replace(/\D/g,'').slice(0,10))}
                placeholder="810 000 000"
                className="zs-field-box flex-1"
                inputMode="tel"
              />
            </div>
            <p className="text-[#5A5A6A] text-[10px] mb-4" style={{paddingLeft:4}}>
              Optionnel — sert à récupérer ton compte si tu perds ton UQ ou ta SIM.
            </p>

            <label className="zs-label-bar" style={{justifyContent:'flex-start',marginBottom:6}}>
              <Icon name="user" size={13} tone="brand" /> NUMÉRO UQ DE LA PERSONNE QUI T'A AIDÉ
            </label>
            <input
              type="text"
              value={aidantUq}
              onChange={(e) => setAidantUq(
                'UQ-' + e.target.value.replace(/^UQ-/i, '').toUpperCase().replace(/[^A-Z0-9-]/g, '')
              )}
              placeholder="UQ-00000000"
              className="zs-field-box"
              inputMode="text"
              autoComplete="off"
              style={{ textAlign: 'center', letterSpacing: 1 }}
            />
            <p className="text-[10px] mt-1 mb-4" style={{paddingLeft:4, minHeight: 14}}>
              {aidantCheck === 'checking' && <span className="text-[#8E8E9A]">Vérification du compte…</span>}
              {aidantCheck === 'ok' && <span className="text-[#0ECB81]">✓ {aidantNom || 'Compte UQ existant'}</span>}
              {aidantCheck === 'ko' && <span className="text-[#F6465D]">Numéro UQ introuvable — l'aidant doit déjà avoir un compte</span>}
              {aidantCheck === 'idle' && <span className="text-[#5A5A6A]"> </span>}
            </p>
            <p className="text-[#5A5A6A] text-[10px] mb-5" style={{paddingLeft:4, marginTop:-8}}>
              Optionnel — son numéro UQ doit exister. Il recevra un code SMS pour confirmer qu'il accepte d'être ton aidant.
              L'aidant gagne 1 USD quand tu achètes ton premier BORB.
            </p>

            <button onClick={() => next('promo')} className="zs-btn-primary">
              CONTINUER
            </button>
            <button onClick={() => next('promo')} className="w-full mt-3 py-2 text-[#8E8E9A] text-sm">
              Passer cette étape
            </button>
          </div>
        )}

        {/* ECRAN 10 : CODE PROMO */}
        {step === 'promo' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Ton code promo UQ</h1>
            <div className="zs-field-box">
              <p className="text-[#FCD535] text-xs mb-2"><Icon name="gift" size={14} tone="brand" /> UQ va te generer un code promo unique :</p>
              <p className="text-[#EAECEF] text-xl font-mono font-bold">UQ-{prenom.toUpperCase()}-XXXX</p>
              <p className="text-[#8E8E9A] text-[10px] mt-2">Partage-le avec tes amis. Tu gagnes 1 BORB par inscription.</p>
            </div>
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="(optionnel) Code d'un ami"
              className="zs-field-box"
            />
            <label className="flex items-start gap-2 mt-4 mb-2 cursor-pointer" style={{lineHeight:1.4}}>
              <input
                type="checkbox"
                checked={consentOk}
                onChange={(e) => setConsentOk(e.target.checked)}
                className="mt-1"
              />
              <span className="text-[#8E8E9A] text-xs">
                J'accepte les <span className="text-[#EAECEF]">conditions generales</span> et la{' '}
                <span className="text-[#EAECEF]">politique de confidentialite</span> de UQ.
              </span>
            </label>
            {error && <p className="text-[#F6465D] text-sm mt-3 text-center">{error}</p>}
            <button
              onClick={submitPromo}
              disabled={!consentOk}
              className="zs-btn-primary"
              style={{ opacity: consentOk ? 1 : 0.4 }}
            >
              CREER MON COMPTE UQ
            </button>
            <button onClick={submitPromo} className="w-full mt-3 py-2 text-[#8E8E9A] text-sm">
              Passer cette etape
            </button>
          </div>
        )}

        {/* ECRAN 11 : CREATION EN COURS */}
        {step === 'creating' && (
          <div className="w-full max-w-sm text-center">
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <ZandoMark size={56} zoom={1.1} />
            </div>
            <p className="text-[#ffffff] text-base font-semibold mt-4 mb-6">On prepare ta place au chaud...</p>
            <div className="space-y-3 text-left mb-6">
              {[
                'Prenom et nom enregistres',
                'Date de naissance verifiee',
                'Pays et adresse enregistres',
                'Telephone verifie',
                'Generation de ton UqBlackKey...',
                'Attribution de ton numero UQ...',
                'Creation de ton email UQ...',
              ].map((txt, i) => (
                <div key={i} className="flex items-center gap-3 text-sm">
                  <span className={progress > (i * 14) ? 'text-[#0ECB81]' : 'text-[#5A5A6A]'}>
                    {progress > (i * 14) ? <Icon name="checkCircle" size={16} tone="success" /> : <Icon name="hourglass" size={16} tone="muted" />}
                  </span>
                  <span className={progress > (i * 14) ? 'text-[#EAECEF]' : 'text-[#5A5A6A]'}>{txt}</span>
                </div>
              ))}
            </div>
            <div className="w-full h-2 bg-[#1A1A24] rounded-full overflow-hidden">
              <div className="h-full rounded-full"
                style={{ width: `${progress}%`, background: 'linear-gradient(90deg,#e63946,#8a2be2)' }} />
            </div>
            <p className="text-[#8E8E9A] text-sm mt-3">{progress}%</p>
          </div>
        )}

        {/* ECRAN 12 : RECAPITULATIF */}
        {step === 'recap' && result && (
          <div className="w-full max-w-sm">
            <div className="text-center mb-6">
              <div className="text-6xl mb-3"><Icon name="sparkle" size={20} tone="info" /></div>
              <h2 className="text-[#EAECEF] text-2xl font-bold">Tu es chez toi !</h2>
            </div>

            <div className="bg-[#FCD535]/10 border border-[#FCD535]/30 rounded-2xl p-4 mb-4">
              <p className="text-[#FCD535] text-xs font-bold text-center">
                <Icon name="alert" size={14} tone="warning" /> NOTE BIEN CES INFORMATIONS — tu en auras besoin pour te connecter
              </p>
            </div>

            <div className="space-y-3 mb-4">
              <div className="zs-field-box">
                <p className="text-[#8E8E9A] text-xs mb-1"><Icon name="tag" size={14} tone="warning" /> NUMERO UQ</p>
                <p className="text-[#EAECEF] font-mono text-lg">{result.uq_number}</p>
              </div>
              <div className="zs-field-box">
                <p className="text-[#8E8E9A] text-xs mb-1"><Icon name="mail" size={14} tone="info" /> EMAIL UQ</p>
                <p className="text-[#EAECEF] font-mono">{result.email}</p>
              </div>
              <div className="zs-field-box">
                <p className="text-[#8E8E9A] text-xs mb-1"><Icon name="user" size={14} /> PSEUDO UQ</p>
                <p className="text-[#EAECEF] font-mono">{result.pseudo}</p>
              </div>
              <div className="zs-field-box">
                <p className="text-[#8E8E9A] text-xs mb-1"><Icon name="key" size={14} tone="warning" /> MOT DE PASSE</p>
                <p className="text-[#EAECEF] font-mono">{'•'.repeat(password.length)}</p>
                <p className="text-[#5A5A6A] text-[10px] mt-1">Celui que tu as choisi</p>
              </div>
              <div className="bg-[#B5378C]/10 border border-[#B5378C]/30 rounded-xl p-4">
                <p className="text-[#B5378C] text-xs mb-1"><Icon name="gift" size={14} tone="brand" /> TON CODE PROMO</p>
                <p className="text-[#EAECEF] font-mono">{result.code_promo}</p>
                <p className="text-[#8E8E9A] text-[10px] mt-1">Partage-le avec tes amis</p>
              </div>
            </div>

            <button onClick={copyAll} className="w-full py-3 rounded-full border-2 font-semibold flex items-center justify-center gap-2 active:scale-95"
              style={{ borderColor: '#8a2be2', color: '#c9a6ff' }}>
              <IconCopy size={16} />
              {copied ? 'COPIE !' : 'COPIER TOUT'}
            </button>

            <button onClick={goToLogin} className="zs-btn-primary">
              ALLER A LA CONNEXION
            </button>

            <p className="text-[#8E8E9A] text-xs text-center mt-4">
              <Icon name="lightbulb" size={14} tone="warning" /> Le numero UQ sera pre-rempli pour toi
            </p>
          </div>
        )}

      </main>

      {/* FENETRE UQ AI */}
      {showUQAI && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[110] flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowUQAI(false)}
        >
          <div className="w-full max-w-md">
            <FixoAssistant
              onClose={() => { setShowUQAI(false); setUqaiTopic(undefined); }}
              initialTopic={uqaiTopic}
            />
          </div>
        </div>
      )}

      {/* PREUVE HUMAINE — scène exigée par /api/account/create */}
      <Sheet
        open={defiOuvert}
        onClose={fermerDefi}
        title="Vérification humaine"
        subtitle="Les objets se mélangent : lis le numéro de l'objet cerclé et choisis-le."
      >
        {defiBusy && !defi && (
          <p className="text-[#8E8E9A] text-sm text-center py-8">Préparation du défi…</p>
        )}
        {defi && (
          <HumanScenePuzzle
            objets={defi.objets}
            cibleIdx={defi.cibleIdx}
            desactive={defiBusy}
            onReponse={(nombre) => void reponseDefi(nombre)}
          />
        )}
        {defiErreur && (
          <p className="text-[#F6465D] text-sm text-center mt-3">{defiErreur}</p>
        )}
      </Sheet>

    </div>
  );
}

export default CreateAccountScreen;




