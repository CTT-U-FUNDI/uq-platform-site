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
import '../app/foundation/auth.css';
import { useScreen } from '../context/ScreenContext';
import { setSecureScreen } from '../lib/secureScreen';
import {
  validatePrenom, validateNom, validateDateNaissance,
  validateCountry, validatePassword
} from '../utils/validators';
import {
  geoPaysOuverts, geoRegions, geoVilles,
  indicatifDe, type GeoPays, type GeoItem,
} from '../services/geo';
import { COUNTRIES } from '../data/countries';
import { envoyerOtpFirebase, confirmerOtpFirebase } from '../services/phoneAuth';

interface CreateAccountScreenProps {
  onBack: () => void;
  onSuccess: (accountInfo: any) => void;
}

type Step =
  | 'welcome' | 'prenom' | 'naissance' | 'contact' | 'localisation'
  | 'profil' | 'securite' | 'final'
  | 'creating' | 'recap' | 'success';

/** Ordre des ecrans du wizard (champs regroupes par theme). */
const WIZARD_ORDER: Step[] = [
  'welcome', 'prenom', 'naissance', 'contact',
  'localisation', 'profil', 'securite', 'final',
];

/** Pays ouverts a l'inscription — charges depuis /api/geo/countries (ISO3).
 *  Secours statique si l'API geo est injoignable. */
const PAYS_SECOURS: GeoPays[] = [
  { code: 'COD', code2: 'CD', nom: 'Congo-Kinshasa', phone_prefix: '+243', enabled: true, region_level: 'province', region_label_fr: 'Province' },
  { code: 'CMR', code2: 'CM', nom: 'Cameroun', phone_prefix: '+237', enabled: true, region_level: 'region', region_label_fr: 'Region' },
  { code: 'TCD', code2: 'TD', nom: 'Tchad', phone_prefix: '+235', enabled: true, region_level: 'province', region_label_fr: 'Province' },
  { code: 'BDI', code2: 'BI', nom: 'Burundi', phone_prefix: '+257', enabled: true, region_level: 'province', region_label_fr: 'Province' },
  { code: 'TZA', code2: 'TZ', nom: 'Tanzanie', phone_prefix: '+255', enabled: true, region_level: 'region', region_label_fr: 'Region' },
  { code: 'KEN', code2: 'KE', nom: 'Kenya', phone_prefix: '+254', enabled: true, region_level: 'region', region_label_fr: 'Comté' },
  { code: 'RWA', code2: 'RW', nom: 'Rwanda', phone_prefix: '+250', enabled: true, region_level: 'region', region_label_fr: 'District' },
  { code: 'UGA', code2: 'UG', nom: 'Ouganda', phone_prefix: '+256', enabled: true, region_level: 'region', region_label_fr: 'Region' },
  // Zone FCFA — XOF (UEMOA)
  { code: 'BEN', code2: 'BJ', nom: 'Bénin', phone_prefix: '+229', enabled: true, region_level: 'region', region_label_fr: 'Département' },
  { code: 'BFA', code2: 'BF', nom: 'Burkina Faso', phone_prefix: '+226', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'CIV', code2: 'CI', nom: "Côte d'Ivoire", phone_prefix: '+225', enabled: true, region_level: 'region', region_label_fr: 'District' },
  { code: 'GNB', code2: 'GW', nom: 'Guinée-Bissau', phone_prefix: '+245', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'MLI', code2: 'ML', nom: 'Mali', phone_prefix: '+223', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'NER', code2: 'NE', nom: 'Niger', phone_prefix: '+227', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'SEN', code2: 'SN', nom: 'Sénégal', phone_prefix: '+221', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'TGO', code2: 'TG', nom: 'Togo', phone_prefix: '+228', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  // Zone FCFA — XAF (CEMAC)
  { code: 'CAF', code2: 'CF', nom: 'Centrafrique', phone_prefix: '+236', enabled: true, region_level: 'region', region_label_fr: 'Préfecture' },
  { code: 'COG', code2: 'CG', nom: 'Congo-Brazzaville', phone_prefix: '+242', enabled: true, region_level: 'region', region_label_fr: 'Département' },
  { code: 'GAB', code2: 'GA', nom: 'Gabon', phone_prefix: '+241', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'GNQ', code2: 'GQ', nom: 'Guinée équatoriale', phone_prefix: '+240', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'AGO', code2: 'AO', nom: 'Angola', phone_prefix: '+244', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'STP', code2: 'ST', nom: 'São Tomé-et-Principe', phone_prefix: '+239', enabled: true, region_level: 'region', region_label_fr: 'Île' },
  // Afrique du Nord
  { code: 'MAR', code2: 'MA', nom: 'Maroc', phone_prefix: '+212', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'DZA', code2: 'DZ', nom: 'Algérie', phone_prefix: '+213', enabled: true, region_level: 'region', region_label_fr: 'Wilaya' },
  { code: 'TUN', code2: 'TN', nom: 'Tunisie', phone_prefix: '+216', enabled: true, region_level: 'region', region_label_fr: 'Gouvernorat' },
  { code: 'LBY', code2: 'LY', nom: 'Libye', phone_prefix: '+218', enabled: true, region_level: 'region', region_label_fr: 'District' },
  { code: 'EGY', code2: 'EG', nom: 'Égypte', phone_prefix: '+20', enabled: true, region_level: 'region', region_label_fr: 'Gouvernorat' },
  // Afrique de l'Ouest
  { code: 'NGA', code2: 'NG', nom: 'Nigeria', phone_prefix: '+234', enabled: true, region_level: 'region', region_label_fr: 'État' },
  { code: 'GHA', code2: 'GH', nom: 'Ghana', phone_prefix: '+233', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'SLE', code2: 'SL', nom: 'Sierra Leone', phone_prefix: '+232', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'LBR', code2: 'LR', nom: 'Libéria', phone_prefix: '+231', enabled: true, region_level: 'region', region_label_fr: 'Comté' },
  { code: 'GIN', code2: 'GN', nom: 'Guinée', phone_prefix: '+224', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'GMB', code2: 'GM', nom: 'Gambie', phone_prefix: '+220', enabled: true, region_level: 'region', region_label_fr: 'Division' },
  { code: 'MRT', code2: 'MR', nom: 'Mauritanie', phone_prefix: '+222', enabled: true, region_level: 'region', region_label_fr: 'Wilaya' },
  { code: 'CPV', code2: 'CV', nom: 'Cap-Vert', phone_prefix: '+238', enabled: true, region_level: 'region', region_label_fr: 'Île' },
  // Afrique de l'Est
  { code: 'COM', code2: 'KM', nom: 'Comores', phone_prefix: '+269', enabled: true, region_level: 'region', region_label_fr: 'Île' },
  { code: 'DJI', code2: 'DJ', nom: 'Djibouti', phone_prefix: '+253', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'ERI', code2: 'ER', nom: 'Érythrée', phone_prefix: '+291', enabled: true, region_level: 'region', region_label_fr: 'Zoba' },
  { code: 'ETH', code2: 'ET', nom: 'Éthiopie', phone_prefix: '+251', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'SDN', code2: 'SD', nom: 'Soudan', phone_prefix: '+249', enabled: true, region_level: 'region', region_label_fr: 'Wilaya' },
  { code: 'SOM', code2: 'SO', nom: 'Somalie', phone_prefix: '+252', enabled: true, region_level: 'region', region_label_fr: 'État' },
  { code: 'SSD', code2: 'SS', nom: 'Soudan du Sud', phone_prefix: '+211', enabled: true, region_level: 'region', region_label_fr: 'État' },
  // Afrique australe
  { code: 'BWA', code2: 'BW', nom: 'Botswana', phone_prefix: '+267', enabled: true, region_level: 'region', region_label_fr: 'District' },
  { code: 'LSO', code2: 'LS', nom: 'Lesotho', phone_prefix: '+266', enabled: true, region_level: 'region', region_label_fr: 'District' },
  { code: 'SWZ', code2: 'SZ', nom: 'Eswatini', phone_prefix: '+268', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'MUS', code2: 'MU', nom: 'Maurice', phone_prefix: '+230', enabled: true, region_level: 'region', region_label_fr: 'District' },
  { code: 'MWI', code2: 'MW', nom: 'Malawi', phone_prefix: '+265', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'MOZ', code2: 'MZ', nom: 'Mozambique', phone_prefix: '+258', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'NAM', code2: 'NA', nom: 'Namibie', phone_prefix: '+264', enabled: true, region_level: 'region', region_label_fr: 'Région' },
  { code: 'SYC', code2: 'SC', nom: 'Seychelles', phone_prefix: '+248', enabled: true, region_level: 'region', region_label_fr: 'Île' },
  { code: 'ZAF', code2: 'ZA', nom: 'Afrique du Sud', phone_prefix: '+27', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'ZMB', code2: 'ZM', nom: 'Zambie', phone_prefix: '+260', enabled: true, region_level: 'region', region_label_fr: 'Province' },
  { code: 'ZWE', code2: 'ZW', nom: 'Zimbabwe', phone_prefix: '+263', enabled: true, region_level: 'region', region_label_fr: 'Province' },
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
  const [paysNaissance, setPaysNaissance] = useState('COD'); // ISO3 (pays ouverts) ou ISO2 (monde)
  // Case « nationalité = pays de naissance » : cochée = liste geo ouverte
  // (tous les pays pris en charge + province/ville), décochée = tous les
  // pays du monde (pas de geo seed).
  const [naissanceCon, setNaissanceCon] = useState(true);
  // Dernier pays geo choisi — restaure la selection si l'utilisateur
  // decoche puis re-coche la nationalite.
  const [dernierGeoNaiss, setDernierGeoNaiss] = useState('COD');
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
  // Ville actuelle = adresse actuelle (pas de doublon) — provLib/adrLib suffisent.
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
  // Erreurs inline par champ — affichees sous chaque input des que
  // l'utilisateur a touche le champ ou tente de continuer.
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const setFieldError = (champ: string, msg: string) =>
    setFieldErr((f) => ({ ...f, [champ]: msg }));
  const clearFieldError = (champ: string) =>
    setFieldErr((f) => {
      if (!f[champ]) return f;
      const { [champ]: _drop, ...rest } = f;
      return rest;
    });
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
    // Anti-capture : creation de compte = ecran sensible.
    void setSecureScreen(true);
    return () => { void setSecureScreen(false); };
  }, [setScreen]);

  const paysCourant = paysList.find((p) => p.code === pays);
  const paysNaissCourant = paysList.find((p) => p.code === paysNaissance);
  // Pays de naissance choisi dans la liste mondiale (ISO2) — pour le libelle.
  const paysNaissMonde = COUNTRIES.find((c) => c.code === paysNaissance);
  // Vrai si le pays de naissance a des provinces/villes geo (pays ouvert).
  const naissGeoOk = !!paysNaissCourant;

  // Charge les provinces/villes quand on atteint une etape geo.
  useEffect(() => {
    if (step === 'naissance' && naissGeoOk) {
      geoRegions(paysNaissance).then(setNaissRegions).catch(() => setNaissRegions([]));
    } else if (step === 'naissance') {
      setNaissRegions([]);
    }
    if (step === 'localisation') {
      geoRegions(pays).then(setAdrRegions).catch(() => setAdrRegions([]));
      geoRegions(pays).then(setProvRegions).catch(() => setProvRegions([]));
    }
  }, [step, pays, paysNaissance, naissGeoOk]);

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
  // Ville actuelle = adresse actuelle (pas de doublon) — provLib/adrLib suffisent.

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
    const idx = WIZARD_ORDER.indexOf(step);
    if (idx > 0) setStep(WIZARD_ORDER[idx - 1]);
    else onBack();
  };

  const next = (nextStep: Step) => {
    setError('');
    setStep(nextStep);
  };

  // ====================
  // VALIDATIONS
  // ====================

  /** Nettoie une saisie de nom : lettres, espaces, apostrophe, tiret. */
  const cleanNomInput = (v: string) =>
    v.replace(/[^a-zA-ZÀ-ÖØ-öø-ÿ'’\- ]/g, '');

  const submitPrenom = () => {
    const errs: Record<string, string> = {};
    const v = validatePrenom(prenom);
    if (!v.valid) errs.prenom = v.error || 'Prénom invalide';
    const vn = validateNom(nom);
    if (!vn.valid) errs.nom = vn.error || 'Nom invalide';
    if (!sexe) errs.sexe = 'Choisis ton sexe.';
    setFieldErr(errs);
    if (Object.keys(errs).length) return;
    setNom(nom.trim());
    next('naissance');
  };

  /** Naissance : date + pays + province/ville si le pays a du geo. */
  const submitNaissance = () => {
    const v = validateDateNaissance(dateNaissance);
    if (!v.valid) { setError(v.error || 'Date invalide'); return; }
    if (!paysNaissance) { setError('Choisis ton pays de naissance'); return; }
    if (naissGeoOk && (!naissProvId || !naissVilleId)) {
      setError('Choisis ta province et ta ville de naissance');
      return;
    }
    next('contact');
  };

  /** Contact : pays de residence + telephone (indicatif auto). */
  const submitContact = () => {
    const e164 = e164DuTelephone();
    const chiffres = telephone.replace(/\D/g, '');
    if (chiffres.length < 8) {
      setFieldError('telephone', 'Numéro trop court — 8 chiffres minimum.');
      return;
    }
    if (chiffres.length > 12) {
      setFieldError('telephone', 'Numéro trop long — 12 chiffres maximum.');
      return;
    }
    setTelephoneE164(e164);
    next('localisation');
  };

  /** Localisation : adresse actuelle + provenance. */
  const submitLocalisation = () => {
    if (!adrProvId || !adrVilleId || !provProvId || !provVilleId) {
      setError('Choisis la province et la ville pour chaque section.');
      return;
    }
    next('profil');
  };

  const submitProfil = () => {
    if (!statutMarital) { setError('Choisis ta situation familiale.'); return; }
    next('securite');
  };

  const submitSecurite = () => {
    const errs: Record<string, string> = {};
    const v = validatePassword(password);
    if (!v.valid) errs.password = v.error || 'Mot de passe invalide';
    if (confirmPassword && password !== confirmPassword) errs.confirm = 'Les mots de passe ne correspondent pas.';
    else if (!confirmPassword) errs.confirm = 'Confirme ton mot de passe.';
    setFieldErr(errs);
    if (Object.keys(errs).length) return;
    next('final');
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
    const chiffres = telephone.replace(/\D/g, '');
    if (chiffres.length < 8) {
      setFieldError('telephone', 'Numéro trop court — 8 chiffres minimum.');
      setStep('contact');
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
        next('securite');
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
      next('securite');
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setOtpBusy(false);
    }
  };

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
        next('securite');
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
      next('securite');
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

  const submitPromo = async () => {
    if (!consentOk) { setError("Accepte les conditions pour créer ton compte."); return; }
    if (!paysNaissance) { setError('Choisis ton pays de naissance.'); return; }
    if (naissGeoOk && (!naissProvId || !naissVilleId)) { setError('Lieu de naissance incomplet.'); return; }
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
    const nomNaiss = paysNaissCourant?.nom || paysNaissMonde?.nom || paysNaissance;
    const adrLib = libelleGeo(adrVilles, adrVilleId, adrRegions, adrProvId);
    const adresseComplete = [adresseDetail.trim(), adrLib].filter(Boolean).join(', ');
    const provLib = libelleGeo(provVilles, provVilleId, provRegions, provProvId);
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
      setStep('final');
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
          lieu_naissance: naissLib || nomNaiss,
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
          ville_actuelle: adrLib,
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
          setStep('final');
        }
      }, 2500);
    } catch (err: any) {
      setLoading(false);
      setError(err.message || 'Erreur reseau');
      setStep('final');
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
    const idx = WIZARD_ORDER.indexOf(step);
    return idx >= 0 ? idx + 1 : 0;
  })();

  return (
    <div className="zs-root ca-wizard uq-auth min-h-screen flex flex-col relative overflow-hidden text-[var(--uq-text-primary)]">
      <div className="uq-auth-aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="uq-auth-card" style={{ flex: '1 1 auto', width: 'min(100%,430px)', margin: '12px auto' }}>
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
        <header className="au-top" style={{ padding: '14px 22px 4px' }}>
          <button type="button" onClick={goBack} className="au-iconbtn" aria-label="Retour">
            <Icon name="arrowLeft" size={18} />
          </button>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <span className="au-eyebrow">Créer un compte</span>
            {stepNumber > 0 && (
              <span className="au-count">Étape {stepNumber}/{WIZARD_ORDER.length}</span>
            )}
          </div>
          <button type="button" onClick={() => setMenuOpen(!menuOpen)} className="au-iconbtn" aria-label="Options">
            <IconMoreVertical size={18} />
          </button>
        </header>
      )}

      {/* Progress bar */}
      {step !== 'welcome' && step !== 'creating' && step !== 'success' && stepNumber > 0 && (
        <div className="relative z-10 px-[22px] pb-2">
          <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,.14)' }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${(stepNumber / WIZARD_ORDER.length) * 100}%`, background: 'linear-gradient(90deg,#7c3aed,#db2777)', transition: 'width .4s' }}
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
      <div className="uq-auth-stage" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <main className="flex-1 flex flex-col items-center justify-center px-6 relative z-10" style={{ minHeight: '100%' }}>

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

        {/* ECRAN 2 : IDENTITE — prenom + nom de famille */}
        {step === 'prenom' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Comment doit-on t'appeler ?</h1>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="au-eyebrow" style={{display:'block',marginBottom:6}}>Prénom</label>
                <input
                  type="text"
                  value={prenom}
                  onChange={(e) => { setPrenom(cleanNomInput(e.target.value).slice(0, 50)); clearFieldError('prenom'); }}
                  onKeyDown={(e) => e.key === 'Enter' && submitPrenom()}
                  onBlur={() => { if (prenom.trim()) { const v = validatePrenom(prenom); if (!v.valid) setFieldError('prenom', v.error || 'Prénom invalide'); } }}
                  placeholder="Ton prénom"
                  className="zs-field-box"
                  autoFocus
                  maxLength={50}
                  autoComplete="given-name"
                />
                {fieldErr.prenom && <p className="au-err" style={{marginTop:5}}>{fieldErr.prenom}</p>}
              </div>
              <div>
                <label className="au-eyebrow" style={{display:'block',marginBottom:6}}>Nom de famille</label>
                <input
                  type="text"
                  value={nom}
                  onChange={(e) => { setNom(cleanNomInput(e.target.value).slice(0, 50)); clearFieldError('nom'); }}
                  onKeyDown={(e) => e.key === 'Enter' && submitPrenom()}
                  onBlur={() => { if (nom.trim()) { const v = validateNom(nom); if (!v.valid) setFieldError('nom', v.error || 'Nom invalide'); } }}
                  placeholder="Ton nom de famille"
                  className="zs-field-box"
                  maxLength={50}
                  autoComplete="family-name"
                />
                {fieldErr.nom && <p className="au-err" style={{marginTop:5}}>{fieldErr.nom}</p>}
              </div>
            </div>
            <p className="au-eyebrow" style={{margin:'16px 0 8px'}}>Sexe</p>
            <div className="grid grid-cols-3 gap-3">
              {[{v:'M',l:'♂️ Homme'},{v:'F',l:'♀️ Femme'},{v:'A',l:'⚧ Autre'}].map(({v,l}) => (
                <button key={v} type="button"
                  onClick={() => { setSexe(v); clearFieldError('sexe'); }}
                  className={`zs-cat-tile ${sexe === v ? 'zs-selected' : ''}`}
                >{l}</button>
              ))}
            </div>
            {fieldErr.sexe && <p className="au-err" style={{textAlign:"center",marginTop:6}}>{fieldErr.sexe}</p>}
            <p className="text-[#8E8E9A]" style={{fontSize:11,textAlign:'center',margin:'14px 0 4px',lineHeight:1.5}}>
              Si tu as un nom de famille, écris-le exactement comme sur ta pièce d'identité.
            </p>
            <button onClick={submitPrenom} className="zs-btn-primary" style={{marginTop:10}}>
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN 4 : DATE */}
        {/* ECRAN : NAISSANCE — date + lieu (geo backend) */}
        {step === 'naissance' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Ton jour de fête et ton lieu de naissance ?</h1>
            <input
              type="date"
              value={dateNaissance}
              onChange={(e) => setDateNaissance(e.target.value)}
              className="zs-field-box"
              autoFocus
            />
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">Tu dois avoir au moins 13 ans.</p>
            <div className="mt-3">
              <select
                value={paysNaissance}
                onChange={(e) => {
                  const v = e.target.value;
                  setPaysNaissance(v);
                  if (naissanceCon && paysList.some((p) => p.code === v)) setDernierGeoNaiss(v);
                  setNaissProvId(0); setNaissVilleId(0);
                }}
                className="zs-field-box mb-2"
              >
                {naissanceCon ? (
                  paysList.map(p => (
                    <option key={p.code} value={p.code}>{p.nom}</option>
                  ))
                ) : (
                  <>
                    <option value="" disabled>🌍 Choisis ton pays…</option>
                    {COUNTRIES.map(c => (
                      <option key={c.code} value={c.code}>{c.flag} {c.nom}</option>
                    ))}
                  </>
                )}
              </select>
              {naissGeoOk && (
                <>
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
                </>
              )}
            </div>
            <label className="flex items-center gap-2 mt-3 mb-1 cursor-pointer" style={{lineHeight:1.4}}>
              <input
                type="checkbox"
                checked={naissanceCon}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setNaissanceCon(checked);
                  setPaysNaissance(checked ? dernierGeoNaiss : '');
                  setNaissProvId(0); setNaissVilleId(0);
                }}
                className="mt-0.5"
              />
              <span className="text-[#8E8E9A] text-xs">Ma nationalité correspond à mon pays de naissance</span>
            </label>
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">
              {naissanceCon
                ? 'Pays pris en charge — choisis le tien.'
                : 'Nationalité ou origine hors liste — choisis ton pays dans le monde.'}
            </p>
            {error && <p className="au-err" style={{textAlign:"center",marginTop:12}}>{error}</p>}
            <button onClick={submitNaissance} className="zs-btn-primary" style={{marginTop:14}}>
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN : CONTACT — pays de residence + telephone */}
        {step === 'contact' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Où résides-tu, et sur quel numéro ?</h1>
            <select
              value={pays}
              onChange={(e) => {
                setPays(e.target.value);
                // Reset TOUTES les selections geo : province/ville d'adresse
                // ET de provenance dependent du pays de residence.
                setAdrProvId(0); setAdrVilleId(0);
                setProvProvId(0); setProvVilleId(0);
              }}
              className="zs-field-box mb-3"
            >
              {paysList.map(p => (
                <option key={p.code} value={p.code}>{p.nom} ({p.phone_prefix})</option>
              ))}
            </select>
            <div className="flex gap-2 mb-1">
              <div className="zs-field-box flex items-center gap-1.5" style={{width:96,flex:'none',justifyContent:'center',fontWeight:800}}>
                {indicatifDe(paysCourant)}
              </div>
              <input
                type="tel"
                value={telephone}
                onChange={(e) => { setTelephone(e.target.value.replace(/\D/g,'').slice(0,12)); clearFieldError('telephone'); }}
                onKeyDown={(e) => e.key === 'Enter' && submitContact()}
                placeholder="810 000 000"
                className="zs-field-box flex-1"
                inputMode="tel"
                autoComplete="tel-national"
                autoFocus
              />
            </div>
            {fieldErr.telephone && <p className="au-err" style={{marginTop:5}}>{fieldErr.telephone}</p>}
            <p className="text-[#8E8E9A] text-xs mt-2 text-center">Sans indicatif — ajouté automatiquement.</p>
            <button onClick={submitContact} className="zs-btn-primary" style={{marginTop:14}}>
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN : LOCALISATION — adresse + provenance + actuelle (geo backend) */}
        {step === 'localisation' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Où habites-tu, et d'où viens-tu ?</h1>

            <p className="au-eyebrow" style={{marginBottom:6}}>Adresse actuelle</p>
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
              className="zs-field-box mb-4"
            />

            <p className="au-eyebrow" style={{marginBottom:6}}>Ville de provenance</p>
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
              className="zs-field-box mb-4"
              disabled={!provProvId}
            >
              <option value="">Ville…</option>
              {provVilles.map(v => (
                <option key={v.id} value={v.id}>{v.nom}</option>
              ))}
            </select>

            {error && <p className="au-err" style={{textAlign:"center",marginTop:12}}>{error}</p>}
            <button onClick={submitLocalisation} className="zs-btn-primary" style={{marginTop:14}}>
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN : PROFIL — sexe + situation familiale */}
        {step === 'profil' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:18}}>Ta situation familiale ?</h1>
            <div className="grid grid-cols-2 gap-3">
              {[{v:'celibataire',l:'💍 Célibataire'},{v:'marie',l:'💒 Marié(e)'},{v:'divorce',l:'💔 Divorcé(e)'},{v:'veuf',l:'🕊️ Veuf(ve)'}].map(({v,l}) => (
                <button key={v} type="button"
                  onClick={() => setStatutMarital(v)}
                  className={`zs-cat-tile ${statutMarital === v ? 'zs-selected' : ''}`}
                >{l}</button>
              ))}
            </div>
            {error && <p className="au-err" style={{textAlign:"center",marginTop:12}}>{error}</p>}
            <button onClick={submitProfil} className="zs-btn-primary" style={{marginTop:14}}>
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN : SECURITE — mot de passe + confirmation */}
        {step === 'securite' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:14}}>Sécurise ton compte</h1>
            <div className="relative mb-1">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value.slice(0,64)); clearFieldError('password'); }}
                placeholder="Mot de passe"
                className="zs-field-box"
                autoComplete="new-password"
                style={{ paddingRight: 48 }}
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Masquer' : 'Afficher'} className="absolute right-1 top-1/2 -translate-y-1/2 text-[#8E8E9A]" style={{width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'none',cursor:'pointer'}}>
                <IconEye size={19} />
              </button>
            </div>
            <p className="text-[#8E8E9A] text-xs mt-1 mb-2">8+ caractères, 1 majuscule, 1 minuscule, 1 chiffre</p>
            {fieldErr.password && <p className="au-err" style={{marginTop:2}}>{fieldErr.password}</p>}
            <div className="relative mb-1">
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value.slice(0,64)); clearFieldError('confirm'); }}
                onKeyDown={(e) => e.key === 'Enter' && submitSecurite()}
                placeholder="Confirme ton mot de passe"
                className="zs-field-box"
                autoComplete="new-password"
                autoFocus
                style={{ paddingRight: 48 }}
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Masquer' : 'Afficher'} className="absolute right-1 top-1/2 -translate-y-1/2 text-[#8E8E9A]" style={{width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',border:'none',background:'none',cursor:'pointer'}}>
                <IconEye size={19} />
              </button>
            </div>
            {confirmPassword && password !== confirmPassword && (
              <p className="au-err" style={{marginTop:4}}>Les mots de passe ne correspondent pas.</p>
            )}
            {fieldErr.confirm && <p className="au-err" style={{marginTop:2}}>{fieldErr.confirm}</p>}
            {error && <p className="au-err" style={{textAlign:"center",marginTop:12}}>{error}</p>}
            <button onClick={submitSecurite} className="zs-btn-primary" style={{marginTop:14}}>
              CONTINUER
            </button>
          </div>
        )}

        {/* ECRAN : FINAL — recuperation + aidant + promo + consentement */}
        {step === 'final' && (
          <div className="w-full max-w-sm">
            <h1 className="zs-title-xl" style={{textAlign:"center",marginBottom:8}}>Dernière étape</h1>
            <p className="text-[#8E8E9A] text-xs text-center mb-5" style={{lineHeight:1.5}}>
              Contacts de récupération, aidant et code promo — tout est optionnel.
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
            <p className="text-[10px] mt-1 mb-2" style={{paddingLeft:4, minHeight: 14}}>
              {aidantCheck === 'checking' && <span className="text-[#8E8E9A]">Vérification du compte…</span>}
              {aidantCheck === 'ok' && <span className="text-[#0ECB81]">✓ {aidantNom || 'Compte UQ existant'}</span>}
              {aidantCheck === 'ko' && <span className="text-[#F6465D]">Numéro UQ introuvable — l'aidant doit déjà avoir un compte</span>}
              {aidantCheck === 'idle' && <span className="text-[#5A5A6A]"> </span>}
            </p>
            <p className="text-[#5A5A6A] text-[10px] mb-4" style={{paddingLeft:4, marginTop:-6}}>
              Optionnel — son numéro UQ doit exister. Il recevra un code SMS pour confirmer qu'il accepte d'être ton aidant.
              L'aidant gagne 1 USD quand tu achètes ton premier BORB.
            </p>

            <label className="zs-label-bar" style={{justifyContent:'flex-start',marginBottom:6}}>
              <Icon name="gift" size={13} tone="brand" /> CODE PROMO (OPTIONNEL)
            </label>
            <div className="zs-field-box" style={{textAlign:'left'}}>
              <p className="text-[#FCD535] text-xs mb-2">UQ va te generer un code promo unique :</p>
              <p className="text-[#EAECEF] text-xl font-mono font-bold">UQ-{prenom.toUpperCase()}-XXXX</p>
              <p className="text-[#8E8E9A] text-[10px] mt-2">Partage-le avec tes amis. Tu gagnes 1 BORB par inscription.</p>
            </div>
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="Code d'un ami (optionnel)"
              className="zs-field-box mt-2"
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
            {error && <p className="au-err" style={{textAlign:"center",marginTop:12}}>{error}</p>}
            <button
              onClick={submitPromo}
              disabled={!consentOk}
              className="zs-btn-primary"
              style={{ opacity: consentOk ? 1 : 0.4 }}
            >
              CREER MON COMPTE UQ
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
      </div>
      </div>{/* /uq-auth-card */}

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




