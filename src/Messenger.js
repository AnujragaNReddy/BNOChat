import React, { useEffect, useRef, useState } from 'react';
import { Icon, Logo } from './icons';
import { Avatar, ChatAvatar, Menu, MenuItem, Switch, shortWhen } from './ui';
import { ForwardDialog, NewChatDialog, ProfileForm } from './Dialogs';
import Conversation from './Conversation';
import Details from './Details';
import CallScreen, { IncomingCall } from './Call';
import { ACCENTS, useTheme } from './theme';
import {
  MAIN, createGroup, millis, openDirect, saveProfile, sendMessage, setPref, useAccount, useChats, useIncomingCall,
} from './store';
import hero from './assets/hero.jpg';
import desk from './assets/desk.png';

const NAV = [
  { id: 'chats', label: 'Chats', icon: 'chat' },
  { id: 'groups', label: 'Groups', icon: 'group' },
  { id: 'people', label: 'People', icon: 'person' },
  { id: 'starred', label: 'Starred', icon: 'star' },
  { id: 'archived', label: 'Archived', icon: 'archive' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];
const EMPTY = {
  chats: 'No chats yet.',
  groups: 'No groups yet. Start one with New Chat.',
  people: 'No one else here yet. People appear after they sign in for the first time.',
  starred: 'Star a message from its menu to keep it here.',
  archived: 'No archived chats.',
};

const canNotify = () => 'Notification' in window && Notification.permission === 'granted';

function Settings({ me, onExit, onError }) {
  const [theme, setTheme] = useTheme();
  const [notify, setNotify] = useState(canNotify() && localStorage.getItem('notify') !== 'off');
  const changeNotify = async (on) => {
    if (on && !canNotify()) {
      const answer = 'Notification' in window ? await Notification.requestPermission() : 'denied';
      if (answer !== 'granted') { onError('Allow notifications for this site in your browser settings.'); return; }
    }
    localStorage.setItem('notify', on ? 'on' : 'off');
    setNotify(on);
  };
  return (
    <div className="settings">
      <div className="account">
        <Avatar src={me.photo} name={me.name} className="big" />
        <p>{me.email}</p>
      </div>
      <ProfileForm me={me} onSave={(info) => saveProfile(me, info)} />
      <h3>Appearance</h3>
      <div className="segments" role="group" aria-label="Theme">
        {[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([mode, label]) => (
          <button key={mode} aria-pressed={theme.mode === mode} onClick={() => setTheme({ mode })}>{label}</button>
        ))}
      </div>
      <div className="swatches" role="group" aria-label="Colour">
        {Object.entries(ACCENTS).map(([accent, colour]) => (
          <button key={accent} aria-label={accent} title={accent} aria-pressed={theme.accent === accent} style={{ background: colour }} onClick={() => setTheme({ accent })} />
        ))}
      </div>
      <h3>Notifications</h3>
      <Switch icon="bell" label="Show while the app is open" on={notify} onChange={changeNotify} />
      <button className="soft-btn" onClick={onExit}><Icon name="exit" />Sign out</button>
    </div>
  );
}

function ChatRow({ chat, active, onClick }) {
  const last = chat.last || null;
  return (
    <button className={`chat-row ${active ? 'active' : ''}`} onClick={onClick}>
      <ChatAvatar chat={chat} />
      <span className="chat-row-text">
        <span className="line"><strong>{chat.name}</strong><time>{last ? shortWhen(millis(chat.updatedAt)) : ''}</time></span>
        <span className="line">
          <span className="preview">{last ? last.line : 'No messages yet'}</span>
          {chat.muted && <Icon name="bell" />}
          {chat.pinned && <Icon name="pin" />}
          {chat.unread > 0 && <b className={`badge ${chat.muted ? 'quiet' : ''}`}>{chat.unread > 99 ? '99+' : chat.unread}</b>}
        </span>
      </span>
    </button>
  );
}

function Messenger({ user, onExit }) {
  const { me, prefs } = useAccount(user);
  const { directory, chats: found, loading, error } = useChats(me);
  const incoming = useIncomingCall(me);
  const [selectedId, setSelectedId] = useState(MAIN);
  const [view, setView] = useState('chats');
  const [search, setSearch] = useState('');
  const [showInfo, setShowInfo] = useState(false);
  const [chatOpen, setChatOpen] = useState(false); // small screens show one pane at a time
  const [newChat, setNewChat] = useState(false);
  const [forward, setForward] = useState(null);
  const [target, setTarget] = useState(null); // message to scroll to
  const [media, setMedia] = useState([]);
  const [call, setCall] = useState(null);
  const [toast, setToast] = useState('');
  const previous = useRef(null);

  const flag = (key, id) => !!(prefs[key] || {})[id];
  const chats = found.map((c) => {
    let { last } = c;
    if (last) {
      const who = last.uid === me.uid ? 'You' : (directory[last.uid] || { name: 'Member' }).name;
      let line = last.text;
      if (last.kind === 'system') line = `${who} ${last.text}`;
      else if (c.type !== 'direct' || last.uid === me.uid) line = `${who}: ${last.text}`;
      last = { ...last, line };
    }
    return { ...c, last, muted: flag('muted', c.id), pinned: flag('pinned', c.id), archived: flag('archived', c.id) };
  }).sort((a, b) => b.pinned - a.pinned);
  const chat = chats.find((c) => c.id === selectedId) || chats.find((c) => c.id === MAIN) || chats[0];
  const unreadChats = chats.filter((c) => c.unread > 0 && !c.muted && !c.archived);
  const unread = unreadChats.reduce((sum, c) => sum + c.unread, 0);

  useEffect(() => {
    document.title = unread ? `(${unread}) YOU&ME` : 'YOU&ME';
    return () => { document.title = 'YOU&ME'; };
  }, [unread]);

  // Desktop notification when something arrives while the tab is in the background.
  const lastIds = chats.map((c) => `${c.id}:${c.last ? c.last.id : ''}`).join();
  useEffect(() => {
    if (loading) return;
    const seen = previous.current;
    previous.current = {};
    chats.forEach((c) => {
      previous.current[c.id] = c.last ? c.last.id : '';
      const fresh = seen && c.last && seen[c.id] !== c.last.id && c.last.uid !== me.uid;
      if (!fresh || c.muted || !document.hidden || !canNotify() || localStorage.getItem('notify') === 'off') return;
      try {
        const note = new Notification(c.name, { body: c.last.line, tag: c.id });
        note.onclick = () => { window.focus(); setSelectedId(c.id); setChatOpen(true); };
      } catch (e) { /* some mobile browsers only allow these from a service worker */ }
    });
  }, [lastIds, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // A deleted chat takes its starred copies with it.
  const starred = Object.entries(prefs.starred || {}).map(([id, s]) => ({ id, ...s }))
    .sort((a, b) => millis(b.at) - millis(a.at));
  const orphans = loading || error ? '' : starred.filter((s) => !found.some((c) => c.id === s.chatId)).map((s) => s.id).join();
  useEffect(() => {
    if (orphans) orphans.split(',').forEach((id) => setPref(me.uid, 'starred', id, null).catch(() => {}));
  }, [orphans, me.uid]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const openChat = (id, messageId) => {
    setSelectedId(id);
    setTarget(messageId ? { id: messageId } : null);
    setChatOpen(true);
    setSearch('');
  };
  const openPerson = (uid) => openDirect(me, uid, found).then((id) => openChat(id))
    .catch(() => setToast("That chat couldn't be opened. Please try again."));
  const goTo = (id) => { setView(id); setSearch(''); setChatOpen(false); };

  const forwardTo = async (targets) => {
    await Promise.all(targets.map((c) => sendMessage(me, c, { text: forward.text, file: forward.file, forwarded: true })));
    setForward(null);
    setToast('Forwarded');
  };

  const people = Object.values(directory).filter((p) => p.uid !== me.uid).sort((a, b) => a.name.localeCompare(b.name));
  const term = search.trim().toLowerCase();
  const matches = (text) => (text || '').toLowerCase().includes(term);
  const rows = (list) => list.map((c) => <ChatRow key={c.id} chat={c} active={chat && c.id === chat.id} onClick={() => openChat(c.id)} />);
  const personRows = (list) => list.map((p) => (
    <button key={p.uid} className="chat-row" onClick={() => openPerson(p.uid)}>
      <Avatar src={p.photo} name={p.name} />
      <span className="chat-row-text">
        <span className="line"><strong>{p.name}</strong></span>
        <span className="line"><span className="preview">{p.about || 'Start a private chat'}</span></span>
      </span>
    </button>
  ));

  let list;
  if (term) {
    list = [
      ...rows(chats.filter((c) => matches(c.name) || (c.last && matches(c.last.line)))),
      ...personRows(people.filter((p) => matches(p.name))),
    ];
  } else if (view === 'people') list = personRows(people);
  else if (view === 'groups') list = rows(chats.filter((c) => c.type !== 'direct' && !c.archived));
  else if (view === 'archived') list = rows(chats.filter((c) => c.archived));
  else if (view === 'starred') {
    list = starred.map((s) => (
      <button key={s.id} className="chat-row" onClick={() => openChat(s.chatId, s.id)}>
        <span className="chat-row-text">
          <span className="line"><strong>{s.name}</strong><time>{shortWhen(millis(s.at))}</time></span>
          <span className="line"><span className="preview">{s.text}</span></span>
        </span>
      </button>
    ));
  } else list = rows(chats.filter((c) => !c.archived));

  const title = term ? 'Search results' : NAV.find((n) => n.id === view).label;
  const caller = incoming && (directory[incoming.from] || { uid: incoming.from, name: 'Member' });

  return (
    <div className={`app ${chatOpen ? 'chat-open' : ''} ${showInfo ? 'info-open' : ''}`}>
      <aside className="sidebar">
        <Logo />
        <button className="primary-btn new-chat" onClick={() => setNewChat(true)}><Icon name="plus" /><span>New Chat</span></button>
        <nav aria-label="Main">
          {NAV.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? 'active' : ''}`}
              aria-label={item.label}
              title={item.label}
              aria-current={view === item.id ? 'page' : undefined}
              onClick={() => goTo(item.id)}
            >
              <Icon name={item.icon} /><span>{item.label}</span>
              {item.id === 'chats' && unread > 0 && <b className="badge">{unread > 99 ? '99+' : unread}</b>}
            </button>
          ))}
        </nav>
        <img className="sidebar-hero" src={hero} alt="" />
      </aside>

      <div className="workspace">
        <header className="topbar">
          <label className="search">
            <Icon name="search" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats and people..." aria-label="Search chats and people" />
          </label>
          <div className="topbar-right">
            <Menu
              label={`Notifications, ${unreadChats.length} unread chats`}
              buttonClass="round-btn"
              trigger={<><Icon name="bell" />{unreadChats.length > 0 && <b className="dot-count">{unreadChats.length}</b>}</>}
            >
              {(close) => (
                <>
                  <h3>Unread</h3>
                  {unreadChats.length === 0 && <p>You're all caught up.</p>}
                  {unreadChats.map((c) => (
                    <button key={c.id} onClick={() => { close(); openChat(c.id); }}>
                      <ChatAvatar chat={c} className="tiny" /><span>{c.name}</span><b className="badge">{c.unread}</b>
                    </button>
                  ))}
                </>
              )}
            </Menu>
            <Menu label="Your account" buttonClass="me-btn" trigger={<Avatar src={me.photo} name={me.name} />}>
              {(close) => (
                <>
                  <h3>{me.name}</h3>
                  <p>{me.email}</p>
                  <MenuItem icon="settings" onClick={() => { close(); goTo('settings'); }}>Settings</MenuItem>
                  <MenuItem icon="exit" onClick={onExit}>Sign out</MenuItem>
                </>
              )}
            </Menu>
          </div>
        </header>

        <section className="card chat-list" aria-label={title}>
          <div className="list-head">
            <h2>{title}</h2>
            <button className="icon-btn" aria-label="New chat" title="New chat" onClick={() => setNewChat(true)}><Icon name="plus" /></button>
          </div>
          <div className="list-scroll">
            {!term && view === 'settings' ? <Settings key={me.name + me.about} me={me} onExit={onExit} onError={setToast} /> : (
              <>
                {list}
                {list.length === 0 && <p className="empty">{term ? `Nothing matches "${search.trim()}".` : loading ? 'Loading…' : EMPTY[view]}</p>}
              </>
            )}
          </div>
        </section>

        {chat ? (
          <>
            <Conversation
              key={chat.id}
              me={me}
              chat={chat}
              directory={directory}
              prefs={prefs}
              target={target}
              onBack={() => setChatOpen(false)}
              onInfo={() => setShowInfo(true)}
              onCall={(video) => { if (!call) setCall({ key: Date.now(), peer: chat.peer, chat, chatId: chat.id, video }); }}
              onForward={setForward}
              onError={setToast}
              onMedia={setMedia}
            />
            <Details
              key={`details-${chat.id}`}
              me={me}
              chat={chat}
              directory={directory}
              prefs={prefs}
              media={media}
              onClose={() => setShowInfo(false)}
              onMessage={(id) => { setShowInfo(false); setTarget({ id }); }}
              onLeft={() => { setShowInfo(false); setChatOpen(false); setSelectedId(MAIN); }}
              onError={setToast}
            />
          </>
        ) : (
          <main className="card conversation">
            <p className={`empty ${error ? 'error' : ''}`} role={error ? 'alert' : undefined}>
              {loading && 'Loading…'}
              {error && (error.code === 'permission-denied'
                ? "The database hasn't been set up for this version yet. Publish firestore.rules to your Firebase project, then reload."
                : "Your chats couldn't be loaded. Check your connection and reload.")}
            </p>
          </main>
        )}
      </div>
      <img className="desk" src={desk} alt="" />

      {newChat && (
        <NewChatDialog
          people={people}
          onClose={() => setNewChat(false)}
          onDirect={async (uid) => { openChat(await openDirect(me, uid, found)); setNewChat(false); }}
          onGroup={async (info, members) => { openChat(await createGroup(me, info, members)); setNewChat(false); }}
        />
      )}
      {forward && <ForwardDialog chats={chats.filter((c) => c.blockedBy.length === 0)} onForward={forwardTo} onClose={() => setForward(null)} />}
      {call && (
        <CallScreen
          key={call.key}
          me={me}
          peer={call.peer}
          call={call}
          onStarted={() => sendMessage(me, call.chat, { kind: 'system', text: `started ${call.video ? 'a video' : 'an audio'} call` }).catch(() => {})}
          onClose={() => setCall(null)}
        />
      )}
      {incoming && !call && (
        <IncomingCall
          call={incoming}
          caller={caller}
          onAccept={() => setCall({ key: incoming.id, id: incoming.id, peer: caller, chatId: incoming.chatId, video: incoming.video, offer: incoming.offer })}
        />
      )}
      <div className="toast-area" role="status">{toast && <div className="toast">{toast}</div>}</div>
    </div>
  );
}

export default Messenger;
