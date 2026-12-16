import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { ChatAvatar, Avatar, Menu, MenuItem, Modal, clock, dayLabel, shortWhen } from './ui';
import { toAttachment, toDataUrl } from './media';
import Watch from './Watch';
import {
  MAIN, deleteMessage, editMessage, markRead, messagesRef, millis, openOnce, preview,
  react, removeVanished, sendMessage, setPref, setTyping, usePresence, useSnap,
} from './store';

const PAGE = 50;
const EMOJI = ['😊', '😂', '😍', '👍', '👋', '🙏', '🎉', '🔥', '❤️', '😮', '😢', '🤔', '☕', '🚀', '✅', '👀'];
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const VOICE_SECONDS = 120;

function Attachment({ file, once }) {
  // Only ever use embedded data, never a link someone else supplied.
  if (typeof file.data !== 'string' || !file.data.startsWith('data:')) return null;
  if (once && file.data.startsWith('data:image/')) return <img src={file.data} alt={file.name} />;
  if (file.data.startsWith('data:image/')) {
    return <a className="photo" href={file.data} download={file.name} title="Download photo"><img src={file.data} alt={file.name} /></a>;
  }
  if (file.data.startsWith('data:audio/')) return <audio controls src={file.data} />; // eslint-disable-line jsx-a11y/media-has-caption
  return <a className="file" href={file.data} download={file.name}><Icon name="clip" /><span>{file.name}</span></a>;
}

function Message({ m, chat, me, name, photo, showName, starred, highlight, seen, actions }) {
  const mine = m.uid === me.uid;
  const counts = {};
  Object.values(m.reactions || {}).forEach((emoji) => { counts[emoji] = (counts[emoji] || 0) + 1; });
  const blocked = chat.type === 'direct' && chat.blockedBy.length > 0;
  const keepable = !m.vanish && !m.viewOnce;
  return (
    <div id={`message-${m.id}`} className={`row ${mine ? 'mine' : ''} ${highlight ? 'found' : ''}`}>
      <Avatar src={photo} name={name} />
      <div className="bubble-wrap">
        <div className={`bubble ${m.deleted ? 'deleted' : ''}`}>
          {showName && <strong className="sender">{name}</strong>}
          {m.replyTo && (
            <button type="button" className="quote" onClick={() => actions.jump(m.replyTo.id)}>
              <strong>{m.replyTo.name}</strong>{m.replyTo.text}
            </button>
          )}
          {m.forwarded && <em className="forwarded">Forwarded</em>}
          {m.viewOnce && !m.deleted ? (
            <button type="button" className="once" disabled={mine || m.opened || m.pending} onClick={() => actions.open(m)}>
              <Icon name="once" />{m.opened ? 'Opened' : mine ? 'View-once message' : 'Tap to view once'}
            </button>
          ) : (
            <>
              {m.file && <Attachment file={m.file} />}
              {m.deleted ? 'Message deleted' : m.text}
            </>
          )}
          <span className="meta">
            {starred && <Icon name="star" />}
            {m.vanish && <span title="Disappears after reading"><Icon name="ghost" /></span>}
            {m.editedAt && !m.deleted && 'Edited · '}
            {m.pending ? 'Sending…' : clock(new Date(millis(m.createdAt)))}
            {mine && !m.pending && !m.deleted && <span title={seen ? 'Read' : 'Sent'}><Icon name={seen ? 'checks' : 'check'} /></span>}
          </span>
        </div>
        {Object.keys(counts).length > 0 && (
          <div className="reactions">
            {Object.entries(counts).map(([emoji, n]) => (
              <button
                type="button"
                key={emoji}
                className={(m.reactions || {})[me.uid] === emoji ? 'on' : ''}
                aria-label={`${emoji} ${n}`}
                onClick={() => actions.react(m, emoji)}
              >
                {emoji} {n > 1 && n}
              </button>
            ))}
          </div>
        )}
      </div>
      {!m.deleted && !m.pending && (
        <Menu label="Message options" trigger={<Icon name="more" />} buttonClass="icon-btn message-menu" panelClass={mine ? '' : 'left'}>
          {(close) => (
            <>
              <div className="react-row">
                {REACTIONS.map((emoji) => (
                  <button type="button" key={emoji} aria-label={`React ${emoji}`} onClick={() => { close(); actions.react(m, emoji); }}>{emoji}</button>
                ))}
              </div>
              {!blocked && <MenuItem icon="reply" onClick={() => { close(); actions.reply(m); }}>Reply</MenuItem>}
              {keepable && <MenuItem icon="forward" onClick={() => { close(); actions.forward(m); }}>Forward</MenuItem>}
              {keepable && m.text && <MenuItem icon="copy" onClick={() => { close(); actions.copy(m); }}>Copy text</MenuItem>}
              {keepable && <MenuItem icon="star" onClick={() => { close(); actions.star(m); }}>{starred ? 'Remove star' : 'Star'}</MenuItem>}
              {mine && m.text && !m.viewOnce && <MenuItem icon="edit" onClick={() => { close(); actions.edit(m); }}>Edit</MenuItem>}
              {(mine || (chat.type !== 'direct' && chat.isAdmin)) && (
                <MenuItem icon="trash" danger onClick={() => { close(); actions.remove(m); }}>Delete for everyone</MenuItem>
              )}
            </>
          )}
        </Menu>
      )}
    </div>
  );
}

function Composer({ me, chat, reply, editing, onDone, onError }) {
  const [draft, setDraft] = useState('');
  const [recording, setRecording] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [once, setOnce] = useState(false);
  const inputRef = useRef();
  const lastTyping = useRef(0);
  const recorder = useRef(null);

  useEffect(() => {
    if (editing) setDraft(editing.text);
    if (editing || reply) inputRef.current.focus();
  }, [editing, reply]);

  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(() => {
    if (seconds >= VOICE_SECONDS && recorder.current) recorder.current.stop();
  }, [seconds]);
  // Leaving the chat discards an unfinished recording.
  useEffect(() => () => {
    if (recorder.current) { recorder.current.cancelled = true; recorder.current.stop(); }
  }, []);

  const replyInfo = reply ? { id: reply.id, name: reply.senderName, text: preview(reply) } : undefined;
  const deliver = async (content) => {
    onDone();
    setOnce(false);
    try {
      await sendMessage(me, chat, { ...content, replyTo: replyInfo, viewOnce: once });
      return true;
    } catch (e) {
      onError(e.code === 'permission-denied' ? "You can't send messages here." : 'Your message was not sent. Please try again.');
      return false;
    }
  };

  const type = (text) => {
    setDraft(text);
    if (!editing && text && Date.now() - lastTyping.current > 4000) {
      lastTyping.current = Date.now();
      setTyping(me, chat, true).catch(() => {});
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    lastTyping.current = 0;
    if (editing) {
      onDone();
      try {
        if (text !== editing.text) await editMessage(chat, editing, text);
      } catch (err) {
        onError('Your change was not saved. Please try again.');
      }
      return;
    }
    // Put the text back if it failed, unless something new has been typed meanwhile.
    if (!(await deliver({ text }))) setDraft((current) => current || text);
  };

  const attach = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const attachment = await toAttachment(file);
      setBusy(false);
      await deliver({ file: attachment });
    } catch (e) {
      setBusy(false);
      onError(e.message);
    }
  };

  const record = async () => {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      onError('Allow microphone access to record a voice message.');
      return;
    }
    const rec = new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      if (rec.cancelled) return;
      setRecording(null);
      const blob = new Blob(parts, { type: rec.mimeType || 'audio/webm' });
      await deliver({ file: { name: 'Voice message', type: blob.type, data: await toDataUrl(blob) } });
    };
    recorder.current = rec;
    setSeconds(0);
    setRecording(true);
    rec.start();
  };
  const cancelRecording = () => {
    recorder.current.cancelled = true;
    recorder.current.stop();
    setRecording(null);
  };

  if (recording) {
    return (
      <div className="composer recording">
        <button type="button" className="icon-btn" aria-label="Discard recording" onClick={cancelRecording}><Icon name="trash" /></button>
        <span className="rec-dot" /><span className="grow">Recording {Math.floor(seconds / 60)}:{`${seconds % 60}`.padStart(2, '0')}</span>
        <button type="button" className="fab" aria-label="Send voice message" onClick={() => recorder.current.stop()}><Icon name="send" /></button>
      </div>
    );
  }

  return (
    <form className="composer" onSubmit={submit}>
      {(reply || editing) && (
        <div className="context">
          <span><strong>{editing ? 'Editing message' : `Replying to ${reply.senderName}`}</strong>{preview(editing || reply)}</span>
          <button type="button" className="icon-btn" aria-label="Cancel" onClick={() => { if (editing) setDraft(''); onDone(); }}><Icon name="close" /></button>
        </div>
      )}
      <label className={`fab ${busy ? 'busy' : ''}`} title="Attach a photo or file">
        <Icon name="clip" />
        <input type="file" aria-label="Attach a photo or file" disabled={busy || !!editing} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; attach(f); }} />
      </label>
      <div className="field">
        <input ref={inputRef} value={draft} maxLength={4000} onChange={(e) => type(e.target.value)} placeholder={once ? 'View-once message...' : 'Type a message...'} aria-label="Type a message" />
        {chat.type === 'direct' && !editing && (
          <button type="button" className={`icon-btn ${once ? 'on' : ''}`} aria-label="View once" title="View once: deleted after it is opened" aria-pressed={once} onClick={() => setOnce(!once)}><Icon name="once" /></button>
        )}
        <Menu label="Add emoji" trigger={<Icon name="smile" />} buttonClass="icon-btn" panelClass="emoji">
          {(close) => EMOJI.map((emoji) => (
            <button type="button" key={emoji} aria-label={`Insert ${emoji}`} onClick={() => { type(draft + emoji); close(); inputRef.current.focus(); }}>{emoji}</button>
          ))}
        </Menu>
      </div>
      {draft.trim() || !window.MediaRecorder
        ? <button type="submit" className="fab" aria-label="Send" disabled={!draft.trim()}><Icon name="send" /></button>
        : <button type="button" className="fab" aria-label="Record a voice message" title="Record a voice message" disabled={!!editing} onClick={record}><Icon name="mic" /></button>}
    </form>
  );
}

function Conversation({ me, chat, directory, prefs, target, onBack, onInfo, onCall, onForward, onError, onMedia }) {
  const [limit, setLimit] = useState(PAGE);
  const [search, setSearch] = useState(null);
  const [reply, setReply] = useState(null);
  const [editing, setEditing] = useState(null);
  const [found, setFound] = useState(null);
  const [opened, setOpened] = useState(null); // view-once message being read
  const [watching, setWatching] = useState(false);
  const [, tick] = useState(0);
  const listRef = useRef();
  const { data, loading, error } = useSnap(
    () => messagesRef(chat.id).orderBy('createdAt', 'desc').limit(limit), [chat.id, limit],
  );
  const { online, lastSeen } = usePresence(chat.peer && chat.peer.uid);

  const messages = (data || []).slice().reverse().map((m) => ({ ...m, text: m.text || '' }));
  const nameOf = (m) => (directory[m.uid] || {}).name || m.displayName || 'Member';
  const photoOf = (m) => (directory[m.uid] ? directory[m.uid].photo : m.photoURL);

  // Typing marks expire on their own, so re-check while one is fresh.
  const typing = Object.entries(chat.typing || {})
    .filter(([uid, at]) => uid !== me.uid && at && Math.abs(Date.now() - millis(at)) < 6000)
    .map(([uid]) => (directory[uid] || { name: 'Someone' }).name);
  const someoneTyping = typing.length > 0;
  useEffect(() => {
    if (!someoneTyping) return undefined;
    const timer = setInterval(() => tick((n) => n + 1), 2000);
    return () => clearInterval(timer);
  }, [someoneTyping]);

  const last = messages[messages.length - 1];
  const lastId = last ? last.id : '';
  useEffect(() => {
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [lastId, someoneTyping, watching]);

  // Opening a chat, or receiving in an open one, marks it read.
  useEffect(() => {
    const mark = () => {
      const mineRead = (chat.reads || {})[me.uid];
      if (!document.hidden && (!mineRead || mineRead.count !== chat.count)) markRead(me, chat).catch(() => {});
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [chat.id, chat.count]); // eslint-disable-line react-hooks/exhaustive-deps

  const jump = (id) => {
    const el = document.getElementById(`message-${id}`);
    if (!el) { onError('That message is further back. Load earlier messages to see it.'); return; }
    el.scrollIntoView({ block: 'center' });
    setFound(id);
  };
  const loaded = !!data;
  useEffect(() => { if (target && loaded) jump(target.id); }, [target, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!found) return undefined;
    const timer = setTimeout(() => setFound(null), 2000);
    return () => clearTimeout(timer);
  }, [found]);

  const photos = messages.filter((m) => m.file && m.file.data && m.file.data.startsWith('data:image/'));
  const photoKey = photos.map((m) => m.id).join();
  useEffect(() => {
    onMedia(photos.slice(-6).reverse().map((m) => ({ id: m.id, src: m.file.data, name: m.file.name })));
  }, [photoKey]); // eslint-disable-line react-hooks/exhaustive-deps

  let status;
  if (someoneTyping) status = typing.length > 2 ? 'Several people are typing…' : `${typing.join(' and ')} typing…`;
  else if (chat.type === 'direct') status = online ? 'Online' : lastSeen ? `Last seen ${shortWhen(lastSeen)}` : 'Offline';
  else if (chat.type === 'group') status = `Private group · ${chat.members.length} ${chat.members.length === 1 ? 'member' : 'members'}`;
  else status = 'Public room';

  const seenByAll = (m) => chat.id !== MAIN && chat.members.length > 1
    && chat.members.filter((uid) => uid !== m.uid).every((uid) => millis(((chat.reads || {})[uid] || {}).at) >= millis(m.createdAt));

  // Vanish mode: read messages are removed when the chat is closed, or the next time it is opened.
  const sweep = useRef();
  sweep.current = () => removeVanished(chat, messages.filter((m) => m.vanish && !m.pending && seenByAll(m))).catch(() => {});
  useEffect(() => { if (loaded) sweep.current(); }, [loaded]);
  useEffect(() => () => { sweep.current(); }, []);

  const attempt = (promise) => promise.catch(() => onError('That did not work. Please try again.'));
  const actions = {
    jump,
    react: (m, emoji) => attempt(react(me, chat, m, emoji)),
    reply: (m) => { setEditing(null); setReply({ ...m, senderName: nameOf(m) }); },
    edit: (m) => { setReply(null); setEditing(m); },
    forward: onForward,
    open: (m) => { setOpened(m); attempt(openOnce(chat, m)); },
    copy: (m) => attempt(navigator.clipboard.writeText(m.text)),
    star: (m) => attempt(setPref(me.uid, 'starred', m.id, !(prefs.starred || {})[m.id] && {
      chatId: chat.id, name: nameOf(m), text: preview(m), at: m.createdAt,
    })),
    remove: (m) => {
      if (window.confirm('Delete this message for everyone?')) attempt(deleteMessage(chat, m));
    },
  };

  const term = (search || '').trim().toLowerCase();
  const shown = term
    ? messages.filter((m) => m.text.toLowerCase().includes(term) || nameOf(m).toLowerCase().includes(term))
    : messages;
  const blocked = chat.type === 'direct' && chat.blockedBy.length > 0;

  return (
    <main className="card conversation">
      <header className="conv-head">
        <button className="icon-btn back" aria-label="Back to chats" onClick={onBack}><Icon name="back" /></button>
        <ChatAvatar chat={chat} />
        <div className="conv-title">
          <h2>{chat.name}</h2>
          <p>{chat.type === 'direct' && online && <i className="presence inline" />}{status}</p>
        </div>
        {chat.type === 'direct' && !blocked && (
          <>
            <button className="round-btn" aria-label="Audio call" title="Audio call" onClick={() => onCall(false)}><Icon name="phone" /></button>
            <button className="round-btn" aria-label="Video call" title="Video call" onClick={() => onCall(true)}><Icon name="video" /></button>
          </>
        )}
        {chat.id !== MAIN && !blocked && (
          <button className="round-btn wide-only" aria-label="Watch together" title="Watch a video together" aria-pressed={watching} onClick={() => setWatching(!watching)}><Icon name="watch" /></button>
        )}
        <button className="round-btn wide-only" aria-label="Search in chat" title="Search in chat" aria-pressed={search !== null} onClick={() => setSearch(search === null ? '' : null)}><Icon name="search" /></button>
        <button className="round-btn info-toggle wide-only" aria-label="Chat details" onClick={onInfo}><Icon name="more" /></button>
        <div className="phone-only">
          <Menu label="More" trigger={<Icon name="more" />} buttonClass="round-btn">
            {(close) => (
              <>
                <MenuItem icon="person" onClick={() => { close(); onInfo(); }}>Chat details</MenuItem>
                <MenuItem icon="search" onClick={() => { close(); setSearch(search === null ? '' : null); }}>{search === null ? 'Search in chat' : 'Close search'}</MenuItem>
                {chat.id !== MAIN && !blocked && (
                  <MenuItem icon="watch" onClick={() => { close(); setWatching(!watching); }}>{watching ? 'Close video' : 'Watch together'}</MenuItem>
                )}
              </>
            )}
          </Menu>
        </div>
      </header>
      {watching && !blocked && <Watch me={me} chat={chat} directory={directory} onError={onError} />}
      {chat.vanish && <p className="vanish-bar"><Icon name="ghost" />Vanish mode is on</p>}
      {search !== null && (
        <div className="chat-search">
          <input className="text-input" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search loaded messages..." aria-label="Search loaded messages" />
        </div>
      )}

      <div className="messages" ref={listRef} role="log" aria-label={`Messages in ${chat.name}`}>
        {data && data.length >= limit && <button className="soft-btn earlier" onClick={() => setLimit(limit + PAGE)}>Load earlier messages</button>}
        {loading && !data && <p className="empty">Loading messages…</p>}
        {error && <p className="empty error" role="alert">Messages couldn't be loaded. Check your connection and reload.</p>}
        {data && messages.length === 0 && <p className="empty">No messages yet. Say hello 👋</p>}
        {term && shown.length === 0 && <p className="empty">Nothing matches "{search.trim()}".</p>}
        {shown.map((m, i) => {
          const day = dayLabel(new Date(millis(m.createdAt)));
          const before = shown[i - 1];
          const newDay = !before || dayLabel(new Date(millis(before.createdAt))) !== day;
          return (
            <React.Fragment key={m.id}>
              {newDay && <div className="day"><span>{day}</span></div>}
              {m.kind === 'system' ? (
                <p className="system" id={`message-${m.id}`}>{m.uid === me.uid ? 'You' : nameOf(m)} {m.text}</p>
              ) : (
                <Message
                  m={m}
                  chat={chat}
                  me={me}
                  name={nameOf(m)}
                  photo={photoOf(m)}
                  showName={chat.type !== 'direct' && m.uid !== me.uid && (newDay || before.uid !== m.uid || before.kind === 'system')}
                  starred={!!(prefs.starred || {})[m.id]}
                  highlight={found === m.id}
                  seen={seenByAll(m)}
                  actions={actions}
                />
              )}
            </React.Fragment>
          );
        })}
        {someoneTyping && <div className="typing" aria-hidden="true"><i /><i /><i /></div>}
      </div>
      {opened && (
        <Modal title="View once" onClose={() => setOpened(null)}>
          <div className="once-view">
            {opened.file && <Attachment file={opened.file} once />}
            {opened.text && <p>{opened.text}</p>}
            <p className="hint">This has been deleted. You won't see it again after closing.</p>
          </div>
        </Modal>
      )}

      {blocked ? (
        <div className="composer notice">
          {chat.blockedBy.includes(me.uid) ? `You blocked ${chat.name}. Unblock them in chat details to send messages.` : "You can't send messages in this chat."}
        </div>
      ) : (
        <Composer me={me} chat={chat} reply={reply} editing={editing} onDone={() => { setReply(null); setEditing(null); }} onError={onError} />
      )}
    </main>
  );
}

export default Conversation;
