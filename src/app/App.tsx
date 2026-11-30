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

export default function App() {
  const [authed, setAuthed] = useState(() => Boolean(localStorage.getItem('uq_token')));
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [itemId, setItemId] = useState<string | null>(null);
  const [soloOpen, setSoloOpen] = useState(false);
  const [siteEditorOpen, setSiteEditorOpen] = useState(false);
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
            onClose={() => setSiteEditorOpen(false)}
            onSave={(site) => { void saveSite(site); }}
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
