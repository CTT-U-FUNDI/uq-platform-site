/* messagesErreur.ts — textes d'erreur affichés à l'utilisateur.
 *
 * Un seul endroit pour écrire les messages : titre court, texte simple,
 * action à faire. L'écran ne montre jamais le texte technique brut du
 * navigateur (« Network Error », « HTTP 503 »…) : il montre ce module.
 *
 * Types :
 *  - connexion : le téléphone n'a pas pu joindre le serveur UQ.
 *  - attente   : le serveur met trop de temps à répondre.
 *  - serveur   : le serveur UQ répond mal en ce moment (5xx).
 *  - saisie    : un champ est vide ou incomplet (détecté avant l'envoi).
 *  - donnees   : une donnée saisie est refusée par le serveur.
 *  - session   : la session de connexion a expiré, recommencer.
 *  - acces     : accès refusé (403).
 *  - introuvable : la ressource demandée n'existe pas (404).
 *  - conflit   : l'opération entre en conflit avec l'état actuel (409).
 *  - limite    : trop de tentatives, attendre (429).
 *  - inconnu   : autre cas, on garde le message utile s'il existe.
 */

export type TypeErreur =
  | 'connexion'
  | 'attente'
  | 'serveur'
  | 'saisie'
  | 'donnees'
  | 'session'
  | 'acces'
  | 'introuvable'
  | 'conflit'
  | 'limite'
  | 'inconnu';

export interface MessageErreur {
  type: TypeErreur;
  titre: string;
  texte: string;
  action: string;
}

export type ContexteErreur = 'compte' | 'motdepasse' | 'pin' | 'general';

/** Message pour un champ vide ou incomplet, détecté localement avant l'envoi. */
export function erreurSaisie(titre: string, texte: string, action = 'Corriger et réessayer'): MessageErreur {
  return { type: 'saisie', titre, texte, action };
}

const CONNEXION: MessageErreur = {
  type: 'connexion',
  titre: 'Connexion impossible',
  texte: 'Ton téléphone n’a pas pu joindre le serveur UQ.',
  action: 'Vérifie tes données mobiles ou ton Wi-Fi, puis réessaie.',
};

const ATTENTE: MessageErreur = {
  type: 'attente',
  titre: 'Le serveur met du temps à répondre',
  texte: 'Le serveur UQ est peut-être en train de démarrer. Cela peut prendre une minute.',
  action: 'Attends un instant, puis réessaie.',
};

const SERVEUR: MessageErreur = {
  type: 'serveur',
  titre: 'Serveur momentanément indisponible',
  texte: 'Le serveur UQ ne répond pas bien en ce moment. Ce n’est pas un problème de ta saisie.',
  action: 'Réessaie dans quelques minutes.',
};

const SESSION: MessageErreur = {
  type: 'session',
  titre: 'Session expirée',
  texte: 'Ta session de connexion a expiré.',
  action: 'Recommence la connexion depuis ton numéro UQ.',
};

const LIMITE: MessageErreur = {
  type: 'limite',
  titre: 'Trop de tentatives',
  texte: 'Tu as fait trop d’essais en peu de temps. Ton compte est protégé.',
  action: 'Attends quelques minutes, puis réessaie.',
};

const ACCES: MessageErreur = {
  type: 'acces',
  titre: 'Accès refusé',
  texte: 'Le serveur a refusé cette action pour ton compte.',
  action: 'Vérifie que tu es bien connecté, puis réessaie.',
};

const INTROUVABLE: MessageErreur = {
  type: 'introuvable',
  titre: 'Introuvable',
  texte: 'Ce que tu cherches n’existe pas ou plus.',
  action: 'Vérifie l’information saisie, puis réessaie.',
};

const CONFLIT: MessageErreur = {
  type: 'conflit',
  titre: 'Opération impossible',
  texte: 'Cette action n’est plus possible dans l’état actuel.',
  action: 'Actualise l’écran, puis réessaie.',
};

const DONNEES: MessageErreur = {
  type: 'donnees',
  titre: 'Données à corriger',
  texte: 'Une information saisie n’est pas valide.',
  action: 'Vérifie les informations et corrige-les.',
};

function avecTexte(base: MessageErreur, texteServeur: string): MessageErreur {
  const t = texteServeur.trim();
  // On garde le message du serveur seulement s'il ressemble à une phrase
  // pour l'utilisateur : ni technique, ni trop longue.
  const technique =
    /network error|failed to fetch|load failed|http \d{3}|status code|undefined|null\s*$|stack|syntaxerror|typeerror/i.test(t);
  if (!t || t.length > 180 || technique) return base;
  return { ...base, texte: t };
}

export function classerErreur(error: unknown, fallback = '', contexte: ContexteErreur = 'general'): MessageErreur {
  const e = (error ?? {}) as {
    response?: { status?: number; data?: { message?: string; error?: string; code?: string } };
    status?: number;
    code?: string;
    message?: string;
    __uqQueued?: boolean;
  };
  const statut = e.response?.status ?? e.status ?? (error as { httpStatus?: number })?.httpStatus;
  const messageServeur = String(e.response?.data?.message || e.response?.data?.error || '');
  const codeServeur = String(e.response?.data?.code || e.code || '');
  const brut = String(e.message || '');
  const bas = (messageServeur + ' ' + brut + ' ' + codeServeur).toLowerCase();

  // Demande mise en file hors-ligne (client.ts) : pas un échec, un attente.
  if (e.__uqQueued || bas.includes('requête mise en file') || bas.includes('requete mise en file')) {
    return {
      type: 'connexion',
      titre: 'Pas de connexion',
      texte: 'Ton téléphone n’a pas de connexion. Ta demande est gardée sur l’appareil.',
      action: 'Reconnecte-toi au réseau : l’envoi se fera automatiquement.',
    };
  }

  // Délai dépassé.
  if (e.code === 'ECONNABORTED' || bas.includes('timeout') || bas.includes('délai dépassé') || bas.includes('delai depasse')) {
    return ATTENTE;
  }

  // Pas de réponse HTTP : réseau coupé, domaine injoignable, page HTML d'erreur.
  if (!e.response && statut == null) {
    if (
      bas.includes('network error') ||
      bas.includes('failed to fetch') ||
      bas.includes('load failed') ||
      bas.includes('serveur injoignable') ||
      bas.includes('hors ligne') ||
      bas.includes('hors-ligne') ||
      !brut
    ) {
      return CONNEXION;
    }
    // Erreur métier levée localement (message déjà écrit pour l'utilisateur).
    if (contexte !== 'general') return messageParContexte(brut, fallback, contexte);
    return { type: 'donnees', titre: 'Opération refusée', texte: brut.trim(), action: 'Vérifie l’information saisie, puis réessaie.' };
  }

  // Le serveur a répondu.
  if (typeof statut === 'number' && statut >= 500) return avecTexte(SERVEUR, '');
  if (statut === 429 || bas.includes('trop de tentative') || bas.includes('too many')) return LIMITE;
  if (statut === 404 || bas.includes('introuvable') || bas.includes('inexistant') || bas.includes('not found')) {
    if (contexte === 'compte') {
      return {
        type: 'introuvable',
        titre: 'Aucun compte trouvé',
        texte: 'Aucun compte UQ avec ce numéro.',
        action: 'Vérifie les chiffres de ton numéro UQ, puis réessaie.',
      };
    }
    return avecTexte(INTROUVABLE, messageServeur);
  }
  if (statut === 409) return avecTexte(CONFLIT, messageServeur);
  if (statut === 403) return avecTexte(ACCES, messageServeur);
  if (statut === 401) {
    if (contexte === 'pin') return messageParContexte('pin incorrect', fallback, contexte);
    if (
      codeServeur.includes('invalid_token') ||
      codeServeur.includes('missing_authorization') ||
      bas.includes('token') ||
      bas.includes('session')
    ) {
      return SESSION;
    }
    if (contexte === 'motdepasse' || bas.includes('mot de passe') || bas.includes('password') || bas.includes('identifiant')) {
      return {
        type: 'donnees',
        titre: 'Identifiants incorrects',
        texte: 'Le mot de passe ne correspond pas à ce compte UQ.',
        action: 'Vérifie ton mot de passe, puis réessaie. Attention aux espaces.',
      };
    }
    return avecTexte(DONNEES, messageServeur || fallback);
  }
  if (statut === 400 || statut === 422) {
    if (contexte === 'compte' && (bas.includes('invalide') || bas.includes('invalid') || bas.includes('malform'))) {
      return {
        type: 'donnees',
        titre: 'Numéro UQ invalide',
        texte: 'Ce numéro n’est pas accepté. Il commence par UQ- et continue avec des chiffres.',
        action: 'Vérifie les chiffres de ton numéro UQ, puis réessaie.',
      };
    }
    if (contexte === 'pin') return messageParContexte('pin incorrect', fallback, contexte);
    return avecTexte(DONNEES, messageServeur || fallback);
  }

  if (bas.includes('expir') || bas.includes('session')) return SESSION;
  if (bas.includes('bloqu') || bas.includes('lock') || bas.includes('tentative') || bas.includes('attempt')) return LIMITE;
  if (contexte !== 'general') return messageParContexte(brut || messageServeur, fallback, contexte);
  return avecTexte({ ...DONNEES, titre: 'Une erreur est survenue' }, messageServeur || brut || fallback);
}

function messageParContexte(brut: string, fallback: string, contexte: ContexteErreur): MessageErreur {
  const bas = brut.toLowerCase();
  if (contexte === 'pin') {
    return {
      type: 'donnees',
      titre: 'Code PIN incorrect',
      texte: 'Ce code PIN ne correspond pas.',
      action: 'Vérifie les chiffres du PIN, puis réessaie.',
    };
  }
  if (contexte === 'motdepasse') {
    if (bas.includes('email') && bas.includes('introuvable')) {
      return {
        type: 'session',
        titre: 'Session incomplète',
        texte: 'L’email de ton compte n’a pas été récupéré.',
        action: 'Recommence la connexion depuis ton numéro UQ.',
      };
    }
    return {
      type: 'donnees',
      titre: 'Identifiants incorrects',
      texte: 'Le mot de passe ne correspond pas à ce compte UQ.',
      action: 'Vérifie ton mot de passe, puis réessaie. Attention aux espaces.',
    };
  }
  if (contexte === 'compte') {
    if (bas.includes('introuvable') || bas.includes('inexistant') || bas.includes('not found')) {
      return {
        type: 'introuvable',
        titre: 'Aucun compte trouvé',
        texte: 'Aucun compte UQ avec ce numéro.',
        action: 'Vérifie les chiffres de ton numéro UQ, puis réessaie.',
      };
    }
    if (bas.includes('invalide') || bas.includes('invalid') || bas.includes('incomplet') || bas.includes('malform')) {
      return {
        type: 'donnees',
        titre: 'Numéro UQ invalide',
        texte: 'Ce numéro n’est pas accepté. Il commence par UQ- et continue avec des chiffres.',
        action: 'Vérifie les chiffres de ton numéro UQ, puis réessaie.',
      };
    }
    if (brut.trim() && !/network error|failed to fetch/i.test(brut)) {
      return { type: 'donnees', titre: 'Connexion impossible', texte: brut.trim(), action: 'Vérifie l’information saisie, puis réessaie.' };
    }
  }
  const t = (fallback || brut).trim();
  return { type: 'inconnu', titre: 'Une erreur est survenue', texte: t || 'La demande n’a pas abouti.', action: 'Vérifie l’information saisie, puis réessaie.' };
}
