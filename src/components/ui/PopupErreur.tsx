import { useEffect } from 'react';
import { Icon } from './Icon';
import type { MessageErreur } from '../../lib/messagesErreur';

/* PopupErreur — popup d'erreur lisible, utilisée partout où l'app affiche
 * une erreur importante (connexion, saisie, données refusées).
 *
 * Structure obligatoire : titre court, texte simple, action à faire.
 * Teinte selon le type : connexion/serveur en rouge, saisie en orange,
 * le reste en rouge doux. Fermeture par le fond, la croix ou le bouton.
 */
const TEINTES: Record<string, { fond: string; bordure: string; icone: string }> = {
  connexion: { fond: 'rgba(246,70,93,.14)', bordure: 'rgba(246,70,93,.45)', icone: '#ff8aa4' },
  attente: { fond: 'rgba(245,197,66,.13)', bordure: 'rgba(245,197,66,.45)', icone: '#ffd166' },
  serveur: { fond: 'rgba(246,70,93,.14)', bordure: 'rgba(246,70,93,.45)', icone: '#ff8aa4' },
  saisie: { fond: 'rgba(245,197,66,.13)', bordure: 'rgba(245,197,66,.45)', icone: '#ffd166' },
  donnees: { fond: 'rgba(246,70,93,.12)', bordure: 'rgba(246,70,93,.4)', icone: '#ff8aa4' },
  session: { fond: 'rgba(245,197,66,.12)', bordure: 'rgba(245,197,66,.4)', icone: '#ffd166' },
  acces: { fond: 'rgba(246,70,93,.12)', bordure: 'rgba(246,70,93,.4)', icone: '#ff8aa4' },
  introuvable: { fond: 'rgba(59,157,255,.12)', bordure: 'rgba(59,157,255,.4)', icone: '#7db8ff' },
  conflit: { fond: 'rgba(245,197,66,.12)', bordure: 'rgba(245,197,66,.4)', icone: '#ffd166' },
  limite: { fond: 'rgba(245,197,66,.13)', bordure: 'rgba(245,197,66,.45)', icone: '#ffd166' },
  inconnu: { fond: 'rgba(246,70,93,.12)', bordure: 'rgba(246,70,93,.4)', icone: '#ff8aa4' },
};

interface Props {
  erreur: MessageErreur | null;
  onClose: () => void;
}

export function PopupErreur({ erreur, onClose }: Props) {
  useEffect(() => {
    if (!erreur) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [erreur, onClose]);

  if (!erreur) return null;
  const teinte = TEINTES[erreur.type] || TEINTES.inconnu;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 700,
        background: 'rgba(0,0,0,.55)',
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
        aria-label={erreur.titre}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(320px,100%)',
          borderRadius: 18,
          background: 'rgba(14,12,24,.97)',
          border: `1px solid ${teinte.bordure}`,
          boxShadow: `0 20px 50px rgba(0,0,0,.6), 0 0 24px ${teinte.fond}`,
          padding: '18px 18px 16px',
          textAlign: 'center',
          animation: 'uqPop .22s cubic-bezier(.2,.9,.3,1.2)',
        }}
      >
        <div
          style={{
            width: 44, height: 44, borderRadius: '50%', margin: '0 auto 10px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: teinte.fond,
            border: `1px solid ${teinte.bordure}`,
            color: teinte.icone,
          }}
        >
          <Icon name="alertTriangle" size={22} />
        </div>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 6 }}>
          {erreur.titre}
        </div>
        <div style={{ fontSize: 13, color: '#c5cad6', lineHeight: 1.55, marginBottom: 6 }}>
          {erreur.texte}
        </div>
        {erreur.action && (
          <div style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.5, marginBottom: 14 }}>
            {erreur.action}
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          autoFocus
          style={{
            width: '100%', minHeight: 44, borderRadius: 12, border: 'none', cursor: 'pointer',
            background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
            color: '#fff', fontSize: 13.5, fontWeight: 700,
          }}
        >
          J’ai compris
        </button>
      </div>
    </div>
  );
}

export default PopupErreur;
