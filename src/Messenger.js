import React, { useEffect, useRef, useState } from 'react';
import { useCollectionData } from 'react-firebase-hooks/firestore';
import firebase, { firestore } from './firebase';
import { Icon, Logo, LogoMark } from './icons';
import hero from './assets/hero.jpg';
import desk from './assets/desk.png';

const ROOM = 'YOU&ME Group';
const HISTORY = 50;
const EMOJI = ['😊', '😂', '😍', '👍', '👋', '🙏', '🎉', '🔥', '❤️', '😮', '😢', '🤔', '☕', '🚀', '✅', '👀'];

const NAV = [
  { id: 'chats', label: 'Chats', icon: 'chat', title: 'Chats' },
  { id: 'people', label: 'People', icon: 'group', title: 'People' },
  { id: 'settings', label: 'Settings', icon: 'settings', title: 'Settings' },
];

const clock = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function dayLabel(date) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

const when = (m) => (m.day === 'Today' ? m.time : m.day);

function useRoom(user) {
  // Newest first so the limit keeps the latest messages, then flipped for display.
  const query = firestore.collection('messages').orderBy('createdAt', 'desc').limit(HISTORY);
  const [docs, loading, error] = useCollectionData(query, { idField: 'id' });
  const ordered = (docs || []).slice().reverse();

  // Messages sent before names were stored have none, so reuse the sender's name if it is known.
  const names = { };
  ordered.forEach((doc) => { if (doc.displayName) names[doc.uid] = doc.displayName; });
  names[user.uid] = user.displayName || 'You';

  const messages = ordered.map((doc) => {
    // createdAt is empty until the server confirms the message.
    const date = doc.createdAt ? doc.createdAt.toDate() : new Date();
    return {
      id: doc.id,
      uid: doc.uid,
      text: doc.text || '',
      name: names[doc.uid] || 'Member',
      photo: doc.uid === user.uid ? user.photoURL : doc.photoURL,
      mine: doc.uid === user.uid,
      time: clock(date),
      day: dayLabel(date),
      pending: !doc.createdAt,
    };
  });
  return { messages, loading, error };
}

function Avatar({ src, name, className = '' }) {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return <span className={`avatar initial ${className}`} aria-hidden="true">{(name || '?').charAt(0).toUpperCase()}</span>;
  }
  return (
    <img className={`avatar ${className}`} src={src} onError={() => setFailed(src)} referrerPolicy="no-referrer" alt="" />
  );
}

function Messenger({ user, onExit }) {
  const { messages, loading, error } = useRoom(user);
  const [view, setView] = useState('chats');
  const [search, setSearch] = useState('');
  const [popover, setPopover] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const [chatOpen, setChatOpen] = useState(false); // small screens show one pane at a time
  const [draft, setDraft] = useState('');
  const [toast, setToast] = useState('');
  const [found, setFound] = useState(null); // message to scroll to and highlight
  const listRef = useRef();
  const inputRef = useRef();

  const myName = user.displayName || 'You';
  const last = messages[messages.length - 1];
  const lastId = last ? last.id : '';

  // Everyone who wrote one of the loaded messages, most recent first.
  const people = [];
  messages.slice().reverse().forEach((m) => {
    if (!people.some((p) => p.uid === m.uid)) people.push(m);
  });

  const term = search.trim().toLowerCase();
  const matches = term
    ? messages.filter((m) => m.text.toLowerCase().includes(term) || m.name.toLowerCase().includes(term)).reverse()
    : [];

  useEffect(() => {
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [lastId, chatOpen]);

  useEffect(() => {
    if (!found) return undefined;
    const el = document.getElementById(`message-${found.id}`);
    if (el) el.scrollIntoView({ block: 'center' });
    const timer = setTimeout(() => setFound(null), 2000);
    return () => clearTimeout(timer);
  }, [found]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest('.pop-wrap')) setPopover(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  const togglePop = (name) => setPopover((open) => (open === name ? null : name));
  const goTo = (id) => { setView(id); setSearch(''); setChatOpen(false); };
  const showMessage = (id) => { setChatOpen(true); setFound({ id }); };

  const send = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    setPopover(null);
    try {
      await firestore.collection('messages').add({
        text,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        uid: user.uid,
        photoURL: user.photoURL,
        displayName: user.displayName,
      });
    } catch (err) {
      // Put the text back, unless something new has been typed meanwhile.
      setDraft((current) => current || text);
      setToast('Your message was not sent. Please try again.');
    }
  };

  const title = term ? 'Search results' : NAV.find((n) => n.id === view).title;
  let status = 'Group chat';
  if (people.length) status = `Group chat · ${people.length} recently active`;

  const personRow = (m, detail) => (
    <button key={m.id} className="chat-row" onClick={() => showMessage(m.id)}>
      <Avatar src={m.photo} name={m.name} />
      <span className="chat-row-text">
        <span className="line"><strong>{m.name}{m.mine && m.name !== 'You' ? ' (you)' : ''}</strong><time>{when(m)}</time></span>
        <span className="line"><span className="preview">{detail}</span></span>
      </span>
    </button>
  );

  let list;
  if (term) {
    list = matches.length
      ? matches.map((m) => personRow(m, m.text))
      : <p className="empty">Nothing in the latest {HISTORY} messages matches "{search.trim()}".</p>;
  } else if (view === 'people') {
    list = people.length
      ? people.map((m) => personRow(m, m.text))
      : <p className="empty">{loading ? 'Loading…' : 'People appear here once they send a message.'}</p>;
  } else if (view === 'settings') {
    list = (
      <div className="account">
        <Avatar src={user.photoURL} name={myName} className="big" />
        <h3>{myName}</h3>
        <p>{user.email}</p>
        <button className="soft-btn" onClick={onExit}><Icon name="exit" />Sign out</button>
      </div>
    );
  } else {
    list = (
      <button className="chat-row active" onClick={() => setChatOpen(true)}>
        <LogoMark className="avatar" />
        <span className="chat-row-text">
          <span className="line"><strong>{ROOM}</strong><time>{last ? when(last) : ''}</time></span>
          <span className="line">
            <span className="preview">{last ? `${last.mine ? 'You' : last.name}: ${last.text}` : 'No messages yet'}</span>
          </span>
        </span>
      </button>
    );
  }

  return (
    <div className={`app ${chatOpen ? 'chat-open' : ''} ${showInfo ? 'info-open' : ''}`}>
      <aside className="sidebar">
        <Logo />
        <nav aria-label="Main">
          {NAV.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? 'active' : ''}`}
              aria-label={item.label}
              aria-current={view === item.id ? 'page' : undefined}
              onClick={() => goTo(item.id)}
            >
              <Icon name={item.icon} /><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <img className="sidebar-hero" src={hero} alt="" />
      </aside>

      <div className="workspace">
        <header className="topbar">
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search messages and people..."
              aria-label="Search messages and people"
            />
          </label>
          <div className="pop-wrap">
            <button className="me-btn" aria-label="Your account" aria-expanded={popover === 'me'} onClick={() => togglePop('me')}>
              <Avatar src={user.photoURL} name={myName} />
            </button>
            {popover === 'me' && (
              <div className="popover">
                <h3>{myName}</h3>
                <p>{user.email}</p>
                <button onClick={onExit}><Icon name="exit" /><span>Sign out</span></button>
              </div>
            )}
          </div>
        </header>

        <section className="card chat-list" aria-label={title}>
          <div className="list-head"><h2>{title}</h2></div>
          <div className="list-scroll">{list}</div>
        </section>

        <main className="card conversation">
          <header className="conv-head">
            <button className="icon-btn back" aria-label="Back to chats" onClick={() => setChatOpen(false)}><Icon name="back" /></button>
            <LogoMark className="avatar" />
            <div className="conv-title">
              <h2>{ROOM}</h2>
              <p>{status}</p>
            </div>
            <button className="round-btn info-toggle" aria-label="Chat details" onClick={() => setShowInfo(true)}><Icon name="more" /></button>
          </header>

          <div className="messages" ref={listRef} role="log" aria-label={`Messages in ${ROOM}`}>
            {loading && <p className="empty">Loading messages…</p>}
            {error && (
              <p className="empty error" role="alert">
                {error.code === 'permission-denied'
                  ? "Your account doesn't have permission to read this chat. Check the Firestore rules."
                  : "Messages couldn't be loaded. Check your connection and reload."}
              </p>
            )}
            {!loading && !error && messages.length === 0 && <p className="empty">No messages yet. Say hello 👋</p>}
            {messages.map((m, i) => {
              const before = messages[i - 1];
              const newDay = !before || before.day !== m.day;
              return (
                <React.Fragment key={m.id}>
                  {newDay && <div className="day"><span>{m.day}</span></div>}
                  <div id={`message-${m.id}`} className={`row ${m.mine ? 'mine' : ''} ${found && found.id === m.id ? 'found' : ''}`}>
                    <Avatar src={m.photo} name={m.name} />
                    <div className="bubble">
                      {!m.mine && (newDay || before.uid !== m.uid) && <strong className="sender">{m.name}</strong>}
                      {m.text}
                      <span className="meta">
                        {m.pending ? 'Sending…' : m.time}
                        {m.mine && !m.pending && <Icon name="check" />}
                      </span>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          <form className="composer" onSubmit={send}>
            <div className="field">
              <input
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a message..."
                aria-label="Type a message"
              />
              <div className="pop-wrap">
                <button type="button" className="icon-btn" aria-label="Add emoji" aria-expanded={popover === 'emoji'} onClick={() => togglePop('emoji')}><Icon name="smile" /></button>
                {popover === 'emoji' && (
                  <div className="popover emoji">
                    {EMOJI.map((emoji) => (
                      <button
                        type="button"
                        key={emoji}
                        aria-label={`Insert ${emoji}`}
                        onClick={() => { setDraft(draft + emoji); setPopover(null); inputRef.current.focus(); }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button type="submit" className="fab" aria-label="Send" disabled={!draft.trim()}><Icon name="send" /></button>
          </form>
        </main>

        <aside className="info" aria-label="Chat details">
          <div className="card profile">
            <button className="icon-btn info-close" aria-label="Close details" onClick={() => setShowInfo(false)}><Icon name="close" /></button>
            <LogoMark className="portrait" />
            <h2>{ROOM}</h2>
            <p>Group chat</p>
          </div>
          <div className="card block">
            <h3>About</h3>
            <p>The shared room for everyone signed in to YOU&amp;ME.</p>
          </div>
          {people.length > 0 && (
            <div className="card block">
              <h3>Recently active</h3>
              {people.slice(0, 6).map((p) => (
                <div className="person" key={p.uid}>
                  <Avatar src={p.photo} name={p.name} className="tiny" />
                  <span>{p.name}</span>
                  <time>{when(p)}</time>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
      <img className="desk" src={desk} alt="" />
      <div className="toast-area" role="status">{toast && <div className="toast">{toast}</div>}</div>
    </div>
  );
}

export default Messenger;
