import { state, save } from '../core/store.js?v=2';
import { chatInbox, chatMessages, chatSend, chatMarkRead, post } from '../core/api.js?v=10';
import { icon, esc, on, qs } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast } from '../ui/kit.js';

/* Catégories de discussion — la liste par défaut montre les catégories,
 * jamais les conversations mélangées. 'prive' isole le privé. */
const CATEGORIES = [
  { id: 'tous',       label: 'Tous',        emoji: '💬' },
  { id: 'prive',      label: 'Privés',      emoji: '🔒' },
  { id: 'famille',    label: 'Famille',     emoji: '👨‍👩‍👧' },
  { id: 'eglise',     label: 'Église',      emoji: '⛪' },
  { id: 'amis',       label: 'Amis',        emoji: '😊' },
  { id: 'collegues',  label: 'Collègues',   emoji: '💼' },
  { id: 'business',   label: 'Business',    emoji: '🏢' },
  { id: 'ecole',      label: 'École',       emoji: '🎓' },
  { id: 'association',label: 'Association', emoji: '🤝' },
  { id: 'voisinage',  label: 'Voisinage',   emoji: '🏘️' },
  { id: 'autre',      label: 'Autre',       emoji: '📁' },
];

/* Vue courante : 'cats' = grille des catégories, sinon id de catégorie. */
let currentView = 'cats';

/* Cache des conversations réelles, indexé par peer_id (UQ ou pseudo). */
let threadsCache = [];
let threadsLoading = null;

function myUq() {
  return (localStorage.getItem('uq_number') || localStorage.getItem('uq_pseudo') || '').trim();
}

function timeAgo(ts) {
  const d = typeof ts === 'number' ? ts : Date.parse(ts || '');
  if (!d) return '';
  const diff = Date.now() - d;
  if (diff < 60000) return "à l'instant";
  if (diff < 3600000) return Math.floor(diff / 60000) + ' min';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' h';
  return Math.floor(diff / 86400000) + ' j';
}

async function loadThreads(force) {
  const uq = myUq();
  if (!uq) return threadsCache;
  if (threadsCache.length && !force) return threadsCache;
  if (threadsLoading) return threadsLoading;
  threadsLoading = (async () => {
    try {
      const d = await chatInbox(uq);
      const convs = (d && d.conversations) || [];
      threadsCache = convs.map((c) => ({
        id: c.peer_id || c.peer || '',
        name: c.peer_pseudo || c.peer_id || 'membre',
        emoji: '💬',
        time: timeAgo(c.timestamp),
        ts: typeof c.timestamp === 'number' ? c.timestamp : Date.parse(c.timestamp || '') || 0,
        unread: (c.non_lus || (c.unread ? 1 : 0)) || 0,
        online: !!c.en_ligne,
        categorie: c.categorie || 'prive',
        uq: true,
        messages: []
      })).filter((t) => t.id);
      return threadsCache;
    } catch {
      return threadsCache;
    } finally {
      threadsLoading = null;
    }
  })();
  return threadsLoading;
}

function toThread(t) {
  return {
    id: t.id,
    name: t.name,
    emoji: t.emoji || '💬',
    time: t.time || '',
    unread: t.unread || 0,
    online: !!t.online,
    categorie: t.categorie || 'prive',
    uq: t.uq !== false,
    messages: (t.messages || []).map((m) => ({
      me: !!m.me,
      txt: m.txt || '',
      time: m.time || '',
      sticker: !!m.sticker
    }))
  };
}

/* Tri : non-lus d'abord, puis plus récents. */
function sortThreads(list) {
  return list.slice().sort((a, b) =>
    (b.unread > 0) - (a.unread > 0) || (b.ts || 0) - (a.ts || 0));
}

/* Stats par catégorie : conversations, non-lus, dernière activité. */
function catStats(catId) {
  const list = threadsCache.filter((t) =>
    catId === 'tous' ? true : (t.categorie || 'prive') === catId);
  const unread = list.reduce((n, t) => n + (t.unread || 0), 0);
  const lastTs = list.reduce((m, t) => Math.max(m, t.ts || 0), 0);
  return { count: list.length, unread, lastTs };
}

export function render(ctx) {
  return ctx.params.get('id') ? conversation(ctx.params.get('id')) : list();
}

function list() {
  void loadThreads();
  const body = currentView === 'cats' ? catsHtml() : threadsHtml(currentView);
  const head = currentView === 'cats'
    ? '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>Chat</h1>' +
      '<button class="iconbtn" data-new aria-label="Nouveau message">' + icon('plus') + '</button>'
    : '<button class="iconbtn" data-cats aria-label="Catégories">' + icon('back') + '</button>' +
      '<h1>' + esc(catLabel(currentView)) + '</h1>' +
      '<span style="width:40px"></span>';
  return '<div class="screen">' +
    '<div class="shead">' + head + '</div>' +
    '<div id="threads">' + body + '</div>' +
    '<div class="tiny" style="text-align:center;padding:14px">Messages chiffrés de bout en bout.</div>' +
  '</div>';
}

function catLabel(id) {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? c.label : 'Chat';
}

/* Grille des catégories : prioritaire en haut = non-lus + activité récente. */
function catsHtml() {
  const cats = CATEGORIES
    .map((c) => ({ ...c, ...catStats(c.id) }))
    .filter((c) => c.id === 'tous' || c.count > 0)
    .sort((a, b) => (b.unread > 0) - (a.unread > 0) || b.lastTs - a.lastTs);
  if (!cats.length) {
    return '<div class="empty">Aucune discussion pour le moment.<br/>Ouvre une conversation depuis un profil ou un article.</div>';
  }
  return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:6px 2px">' +
    cats.map((c) =>
      '<button class="cat-tile" data-cat="' + c.id + '" style="' +
        'display:flex;flex-direction:column;align-items:flex-start;gap:8px;' +
        'background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);' +
        'border-radius:16px;padding:14px 12px;text-align:left;cursor:pointer;' +
        (c.unread ? 'border-color:rgba(0,122,255,.5)' : '') + '">' +
        '<span style="font-size:22px">' + c.emoji + '</span>' +
        '<span style="flex:1"><b style="font-size:13px;color:#fff;display:block">' + esc(c.label) + '</b>' +
        '<span class="tiny">' + c.count + ' discussion' + (c.count > 1 ? 's' : '') + '</span></span>' +
        (c.unread ? '<span class="un" style="position:static">' + c.unread + '</span>' : '') +
      '</button>').join('') +
    '</div>';
}

function threadsHtml(catId) {
  const list = sortThreads(threadsCache.filter((t) =>
    catId === 'tous' ? true : (t.categorie || 'prive') === catId));
  if (!list.length) return '<div class="empty">Aucune conversation dans ' + esc(catLabel(catId).toLowerCase()) + '.</div>';
  return list.map((t) =>
    '<button class="thread" data-thread="' + esc(t.id) + '">' +
      '<span class="av">' + t.emoji + '</span>' +
      '<span class="in"><span class="nm">' + esc(t.name) +
        (t.uq ? ' <span class="verif">' + icon('check') + '</span>' : '') +
        (t.online ? ' <span style="color:#7ee2a1;font-size:10px">●</span>' : '') +
        '<time>' + esc(t.time) + '</time></span>' +
        '<span class="ms">' + esc(t.messages.length ? t.messages[t.messages.length - 1].txt : '…') + '</span></span>' +
      (t.unread ? '<span class="un">' + t.unread + '</span>' : '') +
    '</button>').join('');
}

/* Cache des fils ouverts : peer_id → messages normalisés. */
const threadMsgs = {};

async function loadThread(peer) {
  const me = myUq();
  if (!me || !peer) return [];
  try {
    const d = await chatMessages(peer, me);
    const raw = (d && (d.messages || d.data)) || [];
    const arr = Array.isArray(raw) ? raw : (raw.messages || []);
    threadMsgs[peer] = arr.map((m) => {
      const sender = m.sender || m.from || '';
      const content = m.content || m.text || m.txt || '';
      const ts = m.timestamp || m.created_at || '';
      const t = typeof ts === 'number' ? new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      return { me: sender === me, txt: content, time: t, sticker: !!m.sticker };
    });
    return threadMsgs[peer];
  } catch {
    return threadMsgs[peer] || [];
  }
}

function conversation(id) {
  const peer = decodeURIComponent(id);
  const t = threadsCache.find((x) => x.id === peer);
  const name = t ? (t.name || peer) : peer;
  const cat = (t && t.categorie) || 'prive';
  const catDef = CATEGORIES.find((c) => c.id === cat);
  const msgs = threadMsgs[peer] || [];
  return '<div class="screen" style="padding-bottom:0;display:flex;flex-direction:column;overflow:hidden">' +
    '<div class="shead" style="gap:8px">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<span style="width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.07);font-size:16px">💬</span>' +
      '<div style="flex:1;min-width:0"><b style="font-size:13.5px;display:block">' + esc(name) + '</b>' +
        (t && t.online ? '<span class="tiny" style="color:#7ee2a1">● en ligne</span>' : '<span class="tiny">UQ</span>') + '</div>' +
      '<button class="iconbtn" data-catpick aria-label="Catégorie de discussion" title="' + esc(catDef ? catDef.label : cat) + '">' +
        '<span style="font-size:15px">' + (catDef ? catDef.emoji : '📁') + '</span></button>' +
    '</div>' +
    '<div class="msgs" id="msgs">' + msgs.map((m) =>
      '<div class="msg ' + (m.me ? 'me' : '') + (m.sticker ? ' emoji' : '') + '">' + esc(m.txt) + '<time>' + esc(m.time) + '</time></div>').join('') + '</div>' +
    '<div class="composer">' +
      '<div class="stk">' +
        ['👍🏽', '🔥', '🙏🏽', '😄', '💜', '🤝'].map((e) =>
          '<button data-sticker="' + e + '" aria-label="Sticker ' + e + '">' + e + '</button>').join('') +
      '</div>' +
      '<div class="cbar">' +
        '<input class="inp" id="msg" placeholder="Écrire un message…" autocomplete="off"/>' +
        '<button class="send" id="send" aria-label="Envoyer">' + icon('send') + '</button>' +
      '</div>' +
    '</div>' +
    '<div id="catpick" style="display:none;position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.6);align-items:flex-end">' +
      '<div style="width:100%;background:#14141c;border-radius:20px 20px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px))">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
          '<b style="color:#fff;font-size:14px">Catégorie de discussion</b>' +
          '<button class="iconbtn" id="catpick-close" aria-label="Fermer">' + icon('close') + '</button></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          CATEGORIES.filter((c) => c.id !== 'tous').map((c) =>
            '<button data-setcat="' + c.id + '" style="' +
              'display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;cursor:pointer;' +
              'background:' + (c.id === cat ? 'rgba(0,122,255,.18)' : 'rgba(255,255,255,.05)') + ';' +
              'border:1px solid ' + (c.id === cat ? 'rgba(0,122,255,.55)' : 'rgba(255,255,255,.09)') + ';color:#fff;font-size:12.5px">' +
              '<span>' + c.emoji + '</span><span>' + esc(c.label) + '</span></button>').join('') +
        '</div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

async function setCategorie(peer, catId) {
  const uq = myUq();
  if (!uq || !peer) return;
  try {
    await post('/api/chat/contacts', { uq, peer_id: peer, categorie: catId });
    const t = threadsCache.find((x) => x.id === peer);
    if (t) { t.categorie = catId; save(); }
    toast('Discussion rangée dans ' + catLabel(catId));
  } catch (e) {
    toast(e && e.message ? e.message : 'Catégorie impossible à enregistrer');
  }
}

export function mount(root, ctx) {
  const id = ctx.params.get('id');
  qs('[data-back]', root)?.addEventListener('click', () => back());

  if (!id) {
    const paintList = () => {
      const box = qs('#threads', root);
      if (box) box.innerHTML = currentView === 'cats' ? catsHtml() : threadsHtml(currentView);
    };
    loadThreads(true).then(paintList);
    on(root, '[data-cat]', 'click', (el) => {
      currentView = el.dataset.cat;
      go('/chat');
    });
    on(root, '[data-cats]', 'click', () => { currentView = 'cats'; go('/chat'); });
    on(root, '[data-thread]', 'click', (el) => {
      const t = threadsCache.find((x) => x.id === el.dataset.thread);
      if (t && t.unread) { t.unread = 0; save(); }
      go('/chat/' + encodeURIComponent(el.dataset.thread));
    });
    qs('[data-new]', root)?.addEventListener('click', () => toast('Choisis un membre dans le profil pour discuter'));
    return;
  }

  const peer = decodeURIComponent(id);
  const me = myUq();
  const box = qs('#msgs', root);
  const paint = () => {
    const msgs = threadMsgs[peer] || [];
    if (box) {
      box.innerHTML = msgs.map((m) =>
        '<div class="msg ' + (m.me ? 'me' : '') + (m.sticker ? ' emoji' : '') + '">' + esc(m.txt) + '<time>' + esc(m.time) + '</time></div>').join('');
      box.scrollTop = box.scrollHeight;
    }
  };

  loadThread(peer).then(() => {
    paint();
    chatMarkRead({ user_id: me, peer_id: peer }).catch(() => {});
  });

  /* Sélecteur de catégorie dans la conversation. */
  const sheet = qs('#catpick', root);
  qs('[data-catpick]', root)?.addEventListener('click', () => { if (sheet) sheet.style.display = 'flex'; });
  qs('#catpick-close', root)?.addEventListener('click', () => { if (sheet) sheet.style.display = 'none'; });
  if (sheet) sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.style.display = 'none'; });
  on(root, '[data-setcat]', 'click', async (el) => {
    if (sheet) sheet.style.display = 'none';
    await setCategorie(peer, el.dataset.setcat);
    const t = threadsCache.find((x) => x.id === peer);
    const catDef = CATEGORIES.find((c) => c.id === (t ? t.categorie : 'prive'));
    const btn = qs('[data-catpick]', root);
    if (btn && catDef) btn.title = catDef.label;
  });

  const send = async (txt, sticker) => {
    const v = (txt || '').trim();
    if (!v || !me) return;
    const n = new Date();
    const time = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
    (threadMsgs[peer] = threadMsgs[peer] || []).push({ me: true, txt: v, sticker: !!sticker, time });
    paint();
    const inp = qs('#msg', root);
    if (inp) inp.value = '';
    try {
      await chatSend({ sender: me, recipient: peer, content: v });
      loadThreads(true);
    } catch (e) {
      toast(e && e.message ? e.message : 'Envoi impossible');
    }
  };

  qs('#send', root)?.addEventListener('click', () => send(qs('#msg', root).value));
  qs('#msg', root)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(e.currentTarget.value); });
  on(root, '[data-sticker]', 'click', (el) => send(el.dataset.sticker, true));
}
