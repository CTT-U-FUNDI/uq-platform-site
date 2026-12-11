import { useEffect, useRef, useState } from 'react';
import { FeedScreen, bindFeedChat } from './screens/FeedScreen';
import { ChatScreen } from './_hors_v3/screens/ChatScreen';
import { MarketScreen } from './_hors_v3/screens/MarketScreen';
import { ProfileScreen } from './_hors_v3/screens/ProfileScreen';
import { WalletScreen } from './_hors_v3/screens/WalletScreen';
import { TradingScreen } from './_hors_v3/screens/TradingScreen';
import { OwnerVaultScreen } from './_hors_v3/screens/OwnerVaultScreen';
import { ProfileAnalyticsScreen } from './_hors_v3/screens/ProfileAnalyticsScreen';
import { PolitiquesScreen } from './_hors_v3/screens/PolitiquesScreen';
import { MailScreen } from './_hors_v3/screens/MailScreen';
import { SmsScreen } from './_hors_v3/screens/SmsScreen';
import { PlayerScreen } from './_hors_v3/screens/PlayerScreen';
import { NotificationsProvider } from '../v2/lib/notifications';
import { listShops, updateShop, createShop, type ZandoItem } from '../v2/lib/api';
import { parseMediaUrls } from '../v2/lib/format';
import type { MiniSite } from '../v2/lib/site-model';
import { versApiSite, vitrineDepuisApi } from '../v2/lib/vitrine-pont';
import { AuthScreen } from './screens/AuthScreen';
import { CreateAccountScreen } from '../screens/CreateAccountScreen';
import { ScreenProvider } from '../context/ScreenContext';
import { useSession } from '../v2/lib/session';
import './foundation/theme.css';
import { Icon, type IconName } from '../components/ui/Icon';
import { KycScreen } from './_hors_v3/screens/KycScreen';
import { SoloSaleFlow, type SoloDraft } from './_hors_v3/components/SoloSaleFlow';
import { SiteEditor } from './_hors_v3/components/SiteEditor';
import { ItemScreen } from './screens/ItemScreen';
import { ZandoMark } from './_hors_v3/components/ZandoMark';
import { SessionProvider } from '../v2/lib/session';
import { HelpHost, HelpProvider } from '../v2/lib/help';
import '../v2/styles/v2.css';

/**
 * UQ App — nouvelle base from zero (mobile-first, dark RVB).
 * Shell : ecran courant + dock de navigation flottant.
 */

type Tab = 'home' | 'studio' | 'market' | 'chat' | 'profile';
type Overlay = 'kyc' | 'owner' | 'analytics' | 'politiques' | 'mail' | 'sms' | 'player' | 'wallet' | 'trading' | null;

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Accueil', icon: 'house' },
  { id: 'market', label: 'Trading', icon: 'trendingUp' },
  { id: 'studio', label: 'ZANDO', icon: 'plus' },
  { id: 'chat', label: 'Chat', icon: 'message' },
  { id: 'profile', label: 'Profil', icon: 'user' },
];

/* Pont auth v2 : les ecrans _hors_v3 gerent la session via useSession ;
 * des que le serveur valide, on remonte au shell qui redirige vers la sim. */
function V2AuthGate({
  creating, onAuthed, onCreate, onBackCreate, onGoLogin,
}: {
  creating: boolean;
  onAuthed: () => void;
  onCreate: () => void;
  onBackCreate: () => void;
  onGoLogin: () => void;
}) {
  const session = useSession();
  useEffect(() => {
    if (session.authenticated) onAuthed();
  }, [session.authenticated, onAuthed]);
  if (!session.ready) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#0e0a23' }}>
        <ZandoMark size={72} zoom={1.1} />
      </div>
    );
  }
  return creating ? (
    <ScreenProvider>
      <CreateAccountScreen onBack={onBackCreate} onSuccess={() => onGoLogin()} />
    </ScreenProvider>
  ) : (
    <ScreenProvider>
      <AuthScreen onLogin={onAuthed} onCreate={onCreate} />
    </ScreenProvider>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(() => Boolean(localStorage.getItem('uq_token')));
  /* Déverrouillage appareil : une passkey enregistrée sur CET appareil
   * (uq_passkey_credential_id en local) verrouille l'app au démarrage —
   * la biométrie/PIN système sert de clé, pas le KYC. */
  const [locked, setLocked] = useState(() => {
    if (!localStorage.getItem('uq_token')) return false;
    const cred = localStorage.getItem('uq_passkey_credential_id');
    return Boolean(cred);
  });
  const [unlockError, setUnlockError] = useState('');
  const unlockApp = async () => {
    setUnlockError('');
    const { authentifierParPasskey } = await import('../v2/lib/webauthn');
    const uqNum = localStorage.getItem('uq_number') || '';
    const r = await authentifierParPasskey(uqNum);
    if (r.ok && r.token) {
      localStorage.setItem('uq_token', r.token);
      setLocked(false);
    } else {
      setUnlockError(r.message || 'Déverrouillage impossible.');
    }
  };
  const urlCreation = typeof window !== 'undefined'
    && (new URLSearchParams(window.location.search).get('creation') === '1'
      || /(^|\/)creation$/.test(window.location.pathname)
      || window.location.hash.includes('creation')
      || window.location.hash.includes('/create'));
  const [creatingAccount, setCreatingAccount] = useState(urlCreation);
  const goCreateCompte = () => { setCreatingAccount(true); try { window.history.replaceState(null, '', '?creation=1'); } catch {} };
  const goLoginCompte = () => { setCreatingAccount(false); try { window.history.replaceState(null, '', window.location.pathname); } catch {} };
  /* La sim (UQ FRONTEND vanilla) ouvre le studio mini-site v2 via
   * /index.html?site=edit — on garde React monté, on ouvre SiteEditor,
   * et on revient à la sim à la fermeture/enregistrement. */
  const siteEditRequested = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('site') === 'edit';
  /* /index.html?kyc=1 — la sim (UQ FRONTEND) n'a pas d'écran KYC :
   * elle ouvre la vérification d'identité React ici, puis revient.
   * Même principe que ?site=edit : pas de redirection vers la sim. */
  const kycRequested = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('kyc') === '1';
  const backToSim = (hash = '') => window.location.replace('sim/index.html' + hash);
  const [tab, setTab] = useState<Tab>('home');
  const [itemId, setItemId] = useState<string | null>(null);
  const [soloOpen, setSoloOpen] = useState(false);
  const [siteEditorOpen, setSiteEditorOpen] = useState(siteEditRequested);
  const [siteInitial, setSiteInitial] = useState<MiniSite | null>(null);
  const [feedRefresh, setFeedRefresh] = useState(0);
  const zandoTaps = useRef(0);
  const zandoTimer = useRef<number | null>(null);

  const [chatPeer, setChatPeer] = useState<string | null>(null);
  const [chatItem, setChatItem] = useState<ZandoItem | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [playItem, setPlayItem] = useState<ZandoItem | null>(null);
  const [soloInitial, setSoloInitial] = useState<SoloDraft | null>(null);
  const [soloItemId, setSoloItemId] = useState<string | null>(null);

  /* Création/édition via le studio solo (bouton ZANDO ×2, « + » du profil). */
  const openSolo = () => { setSoloInitial(null); setSoloItemId(null); setSoloOpen(true); };
  const editZando = (item: ZandoItem) => {
    setSoloInitial({
      etape: 5, type: 'vente',
      photo: parseMediaUrls(item.media_urls)[0] || '',
      titre: item.title || '', description: item.description || '',
      categorie: item.category || 'Autre objet', prix: item.price_borb || 0,
      devise: 'CDF', position: null,
      type_produit: item.type_produit || 'physique', etat: 'stock',
    });
    setSoloItemId(item.id);
    setSoloOpen(true);
  };

  useEffect(() => {
    bindFeedChat((peer, item) => {
      setChatPeer(peer || null);
      setChatItem(item || null);
      setTab('chat');
    });
  }, []);

  /* Après auth + déverrouillage biométrique, toute l'app = frontend
   * simulation (UQ FRONTEND) branché sur l'API réelle. React ne garde
   * que la porte d'entrée : connexion, création de compte, verrou. */
  useEffect(() => {
    if (authed && !locked && !siteEditRequested) {
      const m = window.location.search.match(/[?&]item=([^&]+)/) || window.location.hash.match(/#\/(?:item|listing)\/([^/?#]+)/);
      window.location.replace(m ? `sim/index.html#/listing/${m[1]}` : 'sim/index.html');
    }
  }, [authed, locked, siteEditRequested]);

  /* ?site=edit : charger la boutique existante du compte dans
   * l'éditeur dès que la session est prête. */
  useEffect(() => {
    if (!siteEditRequested || !authed || locked) return;
    void listShops().then((shops) => {
      const uq = (localStorage.getItem('uq_number') || localStorage.getItem('uq_pseudo') || '').toUpperCase();
      const mine = shops.find((s) => s.owner.toUpperCase() === uq);
      setSiteInitial(mine ? vitrineDepuisApi(mine.site, mine) : null);
    }).catch(() => setSiteInitial(null));
  }, [siteEditRequested, authed, locked]);

  /* Gestes ZANDO (comme la référence) :
   * 1 clic = actualiser le flux · 2 clics = studio solo · 3 clics = mini-site. */
  const onZandoTap = () => {
    zandoTaps.current += 1;
    if (zandoTimer.current !== null) window.clearTimeout(zandoTimer.current);
    zandoTimer.current = window.setTimeout(() => {
      const taps = zandoTaps.current;
      zandoTaps.current = 0;
      zandoTimer.current = null;
      if (taps >= 3) {
        /* Mini-site : recharge le site existant de la boutique du compte. */
        const uq = (localStorage.getItem('uq_number') || localStorage.getItem('uq_pseudo') || '').toUpperCase();
        void listShops().then((shops) => {
          const mine = shops.find((s) => s.owner.toUpperCase() === uq);
          setSiteInitial(mine ? vitrineDepuisApi(mine.site, mine) : null);
        }).catch(() => setSiteInitial(null));
        setSiteEditorOpen(true);
        return;
      }
      if (taps === 2) { setSoloOpen(true); return; }
      setFeedRefresh((n) => n + 1);
      if (tab !== 'home') setTab('home');
    }, 280);
  };

  /* Sauvegarde du mini-site : met à jour la boutique du compte,
   * ou la crée si le vendeur n'en a pas encore. */
  const saveSite = async (site: MiniSite) => {
    try {
      const uq = (localStorage.getItem('uq_number') || localStorage.getItem('uq_pseudo') || '').toUpperCase();
      const shops = await listShops().catch(() => []);
      const mine = shops.find((s) => s.owner.toUpperCase() === uq);
      const apiSite = versApiSite(site);
      if (mine) {
        await updateShop(mine.id, { name: mine.name, description: mine.description, category: mine.category, site: apiSite });
      } else {
        await createShop({ name: 'Ma boutique', site: apiSite, owner: uq });
      }
      setFeedRefresh((n) => n + 1);
    } catch { /* sauvegarde silencieuse */ }
    setSiteEditorOpen(false);
  };

  if (!authed) {
    return (
      <SessionProvider>
        <div className="uq-app uq-shell">
          <V2AuthGate
            creating={creatingAccount}
            onAuthed={() => { setAuthed(true); setLocked(Boolean(localStorage.getItem('uq_passkey_credential_id'))); }}
            onCreate={goCreateCompte}
            onBackCreate={goLoginCompte}
            onGoLogin={goLoginCompte}
          />
        </div>
      </SessionProvider>
    );
  }

  /* Écran de verrouillage biométrique (appareil enrôlé). */
  if (locked) {
    return (
      <div className="uq-app uq-shell" style={{ display: 'grid', placeItems: 'center', padding: 28 }}>
        <div style={{ width: '100%', maxWidth: 340, textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <ZandoMark size={64} zoom={1.1} />
          </div>
          <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, margin: '0 0 6px' }}>UQ verrouillé</h2>
          <p style={{ color: 'rgba(255,255,255,.6)', fontSize: 12.5, margin: '0 0 20px' }}>
            Déverrouille avec la biométrie ou le PIN de cet appareil.
          </p>
          {unlockError && <p style={{ color: '#fb7185', fontSize: 12, margin: '0 0 12px' }}>{unlockError}</p>}
          <button
            className="zs-btn-primary"
            style={{ width: '100%', minHeight: 50 }}
            onClick={unlockApp}
          >
            Déverrouiller
          </button>
          <button
            className="zs-btn-secondary"
            style={{ width: '100%', marginTop: 10 }}
            onClick={() => { localStorage.removeItem('uq_token'); setAuthed(false); setLocked(false); }}
          >
            Se reconnecter
          </button>
        </div>
      </div>
    );
  }

  /* ?kyc=1 : vérification d'identité plein écran, ouverte depuis la sim. */
  if (authed && kycRequested) {
    return (
      <SessionProvider>
        <HelpProvider>
          <div className="uq-app uq-shell">
            <KycScreen onBack={() => backToSim('#/settings')} />
          </div>
        </HelpProvider>
      </SessionProvider>
    );
  }

  /* Redirection vers la sim (UQ FRONTEND) — le useEffect plus haut navigue
   * vers sim/index.html ; on affiche un loader le temps de la transition. */
  if (authed) {
    return (
      <div className="uq-app uq-shell" style={{ display: 'grid', placeItems: 'center' }}>
        <ZandoMark size={72} zoom={1.1} />
      </div>
    );
  }

  return (
    <SessionProvider>
      <NotificationsProvider>
      <HelpProvider>
        <div className="uq-app">
      {/* ---- overlays plein écran (profil → sous-pages) ---- */}
      {overlay === 'kyc' && <KycScreen onBack={() => setOverlay(null)} />}
      {overlay === 'owner' && <OwnerVaultScreen onBack={() => setOverlay(null)} />}
      {overlay === 'analytics' && <ProfileAnalyticsScreen onBack={() => setOverlay(null)} />}
      {overlay === 'politiques' && <PolitiquesScreen onBack={() => setOverlay(null)} />}
      {overlay === 'mail' && <MailScreen onBack={() => setOverlay(null)} />}
      {overlay === 'sms' && <SmsScreen onBack={() => setOverlay(null)} />}
      {overlay === 'player' && (
        <PlayerScreen initialItem={playItem} onBack={() => { setPlayItem(null); setOverlay(null); }} />
      )}
      {overlay === 'wallet' && (
        <WalletScreen
          onBack={() => setOverlay(null)}
          onOpenSecurity={() => setOverlay(null)}
          onOpenOwner={() => setOverlay('owner')}
          onGoTrading={() => setOverlay('trading')}
        />
      )}
      {overlay === 'trading' && (
        <TradingScreen
          onBack={() => setOverlay(null)}
          onOpenItem={(item) => { setOverlay(null); setItemId((item as ZandoItem).id); }}
          onOpenWallet={() => setOverlay('wallet')}
          onOpenProfile={() => setTab('profile')}
          onOpenChat={() => setTab('chat')}
          onOpenFeed={() => { setOverlay(null); setTab('home'); }}
          onMessage={(pseudo) => { setChatPeer(pseudo); setChatItem(null); setTab('chat'); }}
        />
      )}

      {!overlay && tab === 'home' && <FeedScreen onOpenItem={(id) => setItemId(id)} refreshSignal={feedRefresh} />}
      {!overlay && tab === 'market' && (
        <MarketScreen
          onOpenItem={(item) => setItemId(item.id)}
          onGoStudio={openSolo}
          onBack={() => setTab('home')}
        />
      )}
      {!overlay && tab === 'profile' && (
        <ProfileScreen
          onBack={() => setTab('home')}
          onGoKyc={() => setOverlay('kyc')}
          onGoStudio={openSolo}
          onGoPlayer={() => setOverlay('player')}
          onGoOwner={() => setOverlay('owner')}
          onGoAnalytics={() => setOverlay('analytics')}
          onGoPolitiques={() => setOverlay('politiques')}
          onGoMail={() => setOverlay('mail')}
          onGoSms={() => setOverlay('sms')}
          onGoWallet={() => setOverlay('wallet')}
          onEditZando={editZando}
          onCreateZando={openSolo}
        />
      )}
      {!overlay && tab === 'chat' && (
        <ChatScreen
          initialPeer={chatPeer}
          initialItem={chatItem}
          onPeerConsumed={() => { setChatPeer(null); setChatItem(null); }}
          onOpenItem={(item) => setItemId(item.id)}
          onBack={() => setTab('home')}
        />
      )}
      {itemId && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: '#0e0a23' }}>
          <ItemScreen itemId={itemId} onBack={() => setItemId(null)} />
        </div>
      )}

      {/* Dock flottant */}
      {/* Studio solo (2 clics ZANDO) */}
      {soloOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 250, background: '#0e0a23' }}>
          <SoloSaleFlow
            onClose={() => { setSoloOpen(false); setSoloInitial(null); setSoloItemId(null); }}
            onPublish={async () => { setSoloOpen(false); setSoloInitial(null); setSoloItemId(null); setFeedRefresh((n) => n + 1); }}
            initial={soloInitial}
            itemId={soloItemId}
          />
        </div>
      )}

      {/* Studio mini-site (3 clics ZANDO) */}
      {siteEditorOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 250, background: '#0e0a23' }}>
          <SiteEditor
            initial={siteInitial}
            shopName="Ma boutique"
            onClose={() => { setSiteEditorOpen(false); if (siteEditRequested) backToSim(); }}
            onSave={(site) => {
              void saveSite(site).then(() => { if (siteEditRequested) backToSim(); });
            }}
          />
        </div>
      )}

      {!overlay && (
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
              onClick={() => (t.id === 'studio' ? onZandoTap() : setTab(t.id))}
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
      </NotificationsProvider>
    </SessionProvider>
  );
}
