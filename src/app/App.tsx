import { useEffect, useState } from 'react';
import { StudioScreen } from './screens/StudioScreen';
import { FeedScreen, bindFeedChat } from './screens/FeedScreen';
import { ItemScreen } from './screens/ItemScreen';
import { AuthScreen } from './screens/AuthScreen';
import { CreateAccountScreen } from '../screens/CreateAccountScreen';
import './foundation/theme.css';
import { Icon, type IconName } from '../components/ui/Icon';
import { KycScreen } from './_hors_v3/screens/KycScreen';
import { ZandoMark } from './_hors_v3/components/ZandoMark';
import { SessionProvider } from '../v2/lib/session';
import { HelpHost, HelpProvider } from '../v2/lib/help';
import '../v2/styles/v2.css';

/**
 * UQ App — nouvelle base from zero (mobile-first, dark RVB).
 * Shell : ecran courant + dock de navigation flottant.
 */

type Tab = 'home' | 'studio' | 'market' | 'chat' | 'profile';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Accueil', icon: 'house' },
  { id: 'market', label: 'Trading', icon: 'trendingUp' },
  { id: 'studio', label: 'ZANDO', icon: 'plus' },
  { id: 'chat', label: 'Chat', icon: 'message' },
  { id: 'profile', label: 'Profil', icon: 'user' },
];

export default function App() {
  const [authed, setAuthed] = useState(() => Boolean(localStorage.getItem('uq_token')));
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [itemId, setItemId] = useState<string | null>(null);

  useEffect(() => { bindFeedChat(() => setTab('chat')); }, []);

  if (!authed) {
    return (
      <div className="uq-app uq-shell">
        {creatingAccount ? (
          <CreateAccountScreen onBack={() => setCreatingAccount(false)} onSuccess={() => setCreatingAccount(false)} />
        ) : (
          <AuthScreen onLogin={() => setAuthed(true)} onCreate={() => setCreatingAccount(true)} />
        )}
      </div>
    );
  }

  return (
    <SessionProvider>
      <HelpProvider>
        <div className="uq-app">
      {tab === 'studio' && <StudioScreen onClose={() => setTab('home')} onPublish={() => setTab('home')} />}
      {tab === 'home' && <FeedScreen onOpenItem={(id) => setItemId(id)} />}
      {tab === 'profile' && <KycScreen onBack={() => setTab('home')} />}
      {itemId && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: '#0e0a23' }}>
          <ItemScreen itemId={itemId} onBack={() => setItemId(null)} />
        </div>
      )}

      {tab !== 'studio' && tab !== 'home' && tab !== 'profile' && (
        <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: 90 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ marginBottom: 10, color: 'var(--uq-primary)' }}>
              <Icon name={TABS.find((t) => t.id === tab)?.icon ?? 'house'} size={40} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{TABS.find((t) => t.id === tab)?.label}</div>
            <div style={{ fontSize: 12, color: '#9aa0aa', marginTop: 6 }}>Écran en cours de construction</div>
          </div>
        </div>
      )}

      {/* Dock flottant */}
      {tab !== 'studio' && (
        <nav className="uq-dock" style={{
          position: 'fixed', bottom: 'calc(14px + env(safe-area-inset-bottom,0px))', left: '50%', transform: 'translateX(-50%)',
          width: 'min(390px, calc(100% - 24px))', height: 68, borderRadius: 24,
          background: 'rgba(18,18,26,0.82)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 15px 35px rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '0 8px', zIndex: 100,
        }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: 1, background: 'none', border: 'none', cursor: 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                color: tab === t.id ? '#007AFF' : '#9aa0aa', fontSize: 10, fontWeight: 600,
              }}
            >
              {t.id === 'studio' ? (
                <span
                  aria-hidden
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 13,
                    background: 'linear-gradient(135deg,#e63946,#8a2be2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 12px rgba(138,43,226,.3)',
                  }}
                >
                  <ZandoMark size={24} />
                </span>
              ) : (
                <Icon name={t.icon} size={18} strokeWidth={t.id === tab ? 2.3 : 1.8} />
              )}
              <span style={t.id === 'studio' ? { color: '#e63946', fontWeight: 800 } : undefined}>{t.label}</span>
            </button>
          ))}
        </nav>
      )}
        <HelpHost />
        </div>
      </HelpProvider>
    </SessionProvider>
  );
}
