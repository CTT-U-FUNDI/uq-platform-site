import { useEffect, type ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';

interface UqModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function UqModal({ open, title, subtitle, onClose, children, footer }: UqModalProps) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="uq-modal-layer" role="presentation" onMouseDown={(event) => {
      if (event.currentTarget === event.target) onClose();
    }}>
      <section className="uq-modal" role="dialog" aria-modal="true" aria-labelledby="uq-modal-title">
        <header className="uq-modal__header" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 id="uq-modal-title" style={{ margin: 0, fontSize: 17 }}>{title}</h2>
            {subtitle && <p style={{ margin: '4px 0 0', color: 'var(--uq-muted)', fontSize: 12 }}>{subtitle}</p>}
          </div>
          <button className="zs-icon-circle" type="button" onClick={onClose} aria-label="Fermer">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="uq-modal__body">{children}</div>
        {footer && <footer className="uq-modal__footer">{footer}</footer>}
      </section>
    </div>
  );
}
