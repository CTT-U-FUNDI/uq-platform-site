// KycFlow — Orchestrateur principal du KYC
import { VerificationPage } from '../../profile/pages/VerificationPage';
import '../styles/kyc-flow.css';

interface KycFlowProps {
  onComplete?: (result: any) => void;
  onCancel?: () => void;
}

export function KycFlow({ onComplete, onCancel }: KycFlowProps) {
  const uqNumber = localStorage.getItem('uq_number') || '';

  return (
    <div className="kyc-flow-container uq-modal-layer">
      <section className="uq-modal">
        <header className="uq-modal__header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Vérification KYC</strong>
          <button type="button" className="zs-btn-secondary" onClick={onCancel}>Fermer</button>
        </header>
        <div className="uq-modal__body">
          <VerificationPage uqNumber={uqNumber} />
        </div>
      </section>
    </div>
  );
}

export default KycFlow;
