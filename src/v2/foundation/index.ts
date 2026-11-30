/**
 * Fondation UI UQ — point d'entree unique pour la refonte frontend.
 * Tout nouveau code doit importer depuis ici, jamais depuis des chemins profonds.
 */
export * from '../../app/_hors_v3/components/Ui';
export { Icon } from '../../app/_hors_v3/components/Icon';
export type { IconName } from '../../app/_hors_v3/components/Icon';
export * as api from '../lib/api';
export { useSession } from '../lib/session';
export { useAsync, usePolling, useKeyboardInset } from '../lib/hooks';
export { formatNumber, formatTime, initials, relativeDay } from '../lib/format';
