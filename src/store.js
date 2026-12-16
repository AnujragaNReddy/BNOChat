// Everything that reads from or writes to Firestore. The matching access rules are in firestore.rules.
import { useEffect, useState } from 'react';
import firebase, { firestore } from './firebase';

export const MAIN = 'main';
const { FieldValue } = firebase.firestore;
const now = () => FieldValue.serverTimestamp();

const read = (doc) => (doc.exists
  ? { ...doc.data({ serverTimestamps: 'estimate' }), id: doc.id, pending: doc.metadata.hasPendingWrites }
  : null);

// Live document or query. `make` may return null to listen to nothing.
export function useSnap(make, deps) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    const ref = make();
    if (!ref) { setState({ loading: false }); return undefined; }
    return ref.onSnapshot(
      (snap) => setState({ loading: false, data: snap.docs ? snap.docs.map(read) : read(snap) }),
      (error) => setState({ loading: false, error }),
    );
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

const chatRef = (id) => firestore.collection('chats').doc(id);
// The public room keeps using the original collection so its history is preserved.
export const messagesRef = (id) =>
  (id === MAIN ? firestore.collection('messages') : chatRef(id).collection('messages'));
const prefsRef = (uid) => firestore.collection('users').doc(uid).collection('private').doc('prefs');

export const millis = (stamp) => (stamp && stamp.toMillis ? stamp.toMillis() : 0);

// ---- Account ----

export function useAccount(user) {
  const profile = useSnap(() => firestore.collection('users').doc(user.uid), [user.uid]);
  const prefs = useSnap(() => prefsRef(user.uid), [user.uid]);
  const missing = !profile.loading && !profile.error && !profile.data;

  useEffect(() => {
    if (!missing) return;
    firestore.collection('users').doc(user.uid).set({
      name: (user.displayName || 'New member').slice(0, 60),
      photo: user.photoURL || null,
      about: '',
    }).catch(() => {});
  }, [missing, user]);

  // Tell others we're here, once a minute while the tab is visible.
  useEffect(() => {
    const beat = () => {
      if (!document.hidden) firestore.collection('presence').doc(user.uid).set({ lastSeen: now() }).catch(() => {});
    };
    beat();
    const timer = setInterval(beat, 60000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', beat); };
  }, [user.uid]);

  return {
    me: {
      uid: user.uid,
      email: user.email,
      name: user.displayName || 'You',
      photo: user.photoURL || null,
      about: '',
      ...profile.data,
    },
    prefs: prefs.data || {},
    error: profile.error,
  };
}

export const saveProfile = (me, { name, about }) =>
  firestore.collection('users').doc(me.uid).set({ name, about, photo: me.photo });

// key: pinned | muted | archived | starred
export const setPref = (uid, key, id, value) =>
  prefsRef(uid).set({ [key]: { [id]: value || FieldValue.delete() } }, { merge: true });

export const ONLINE_MS = 130000;
export function usePresence(uid) {
  const { data } = useSnap(() => (uid ? firestore.collection('presence').doc(uid) : null), [uid]);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const lastSeen = data ? millis(data.lastSeen) : 0;
  return { lastSeen, online: Date.now() - lastSeen < ONLINE_MS };
}

// ---- Chats ----

const blankChat = (me, fields) => ({
  name: '', about: '', photo: null, members: [], admins: [], blockedBy: [],
  reads: {}, typing: {}, count: 0, last: null, vanish: false,
  createdBy: me.uid, createdAt: now(), updatedAt: now(),
  ...fields,
});

export function useChats(me) {
  const people = useSnap(() => firestore.collection('users').orderBy('name').limit(500), []);
  const mine = useSnap(() => firestore.collection('chats').where('members', 'array-contains', me.uid), [me.uid]);
  const main = useSnap(() => chatRef(MAIN), []);
  const noMain = !main.loading && !main.error && !main.data;

  // The first person to sign in creates the public room and becomes its admin.
  useEffect(() => {
    if (!noMain) return;
    chatRef(MAIN).set(blankChat(me, {
      type: 'public', name: 'YOU&ME Group', about: 'The shared room for everyone signed in to YOU&ME.', admins: [me.uid],
    })).catch(() => {});
  }, [noMain]); // eslint-disable-line react-hooks/exhaustive-deps

  const directory = {};
  (people.data || []).forEach((p) => { directory[p.id] = { ...p, uid: p.id }; });
  directory[me.uid] = me;

  const chats = [...(main.data ? [main.data] : []), ...(mine.data || [])]
    // An empty chat someone else opened with you stays hidden until they write.
    .filter((c) => c.type !== 'direct' || c.count > 0 || c.createdBy === me.uid || (c.reads || {})[me.uid])
    .map((c) => {
      const readState = (c.reads || {})[me.uid];
      const baseline = readState ? readState.count : (c.id === MAIN ? c.count : 0);
      const view = { ...c, unread: Math.max(0, c.count - baseline), isAdmin: c.admins.includes(me.uid) };
      if (c.type !== 'direct') return view;
      const peerId = c.members.find((uid) => uid !== me.uid);
      const peer = directory[peerId] || { uid: peerId, name: 'Member', about: '' };
      return { ...view, peer, name: peer.name, photo: peer.photo, about: peer.about };
    })
    .sort((a, b) => millis(b.updatedAt) - millis(a.updatedAt));

  return {
    directory,
    chats,
    loading: main.loading || mine.loading,
    error: main.error || mine.error || people.error,
  };
}

export async function openDirect(me, peerId, chats) {
  const members = [me.uid, peerId].sort();
  const id = members.join('_');
  if (!chats.some((c) => c.id === id)) {
    try {
      await chatRef(id).set(blankChat(me, { type: 'direct', members }));
    } catch (e) {
      // Already opened by the other person but still empty, so it isn't in our list. Sending works.
      if (e.code !== 'permission-denied') throw e;
      await chatRef(id).update({ [`reads.${me.uid}`]: { at: now(), count: 0 } });
    }
  }
  return id;
}

export async function createGroup(me, { name, about, photo }, memberIds) {
  const ref = firestore.collection('chats').doc();
  await ref.set(blankChat(me, {
    type: 'group', name, about, photo, members: [me.uid, ...memberIds], admins: [me.uid],
  }));
  await announce(me, { id: ref.id, count: 0 }, 'created the group');
  return ref.id;
}

export async function updateGroup(me, chat, info) {
  await chatRef(chat.id).update(info);
  if (info.name !== chat.name) await announce(me, chat, `renamed the group to "${info.name}"`);
  else await announce(me, chat, 'updated the group info');
}

export async function addMembers(me, chat, people) {
  await chatRef(chat.id).update({ members: FieldValue.arrayUnion(...people.map((p) => p.uid)) });
  await announce(me, chat, `added ${people.map((p) => p.name).join(', ')}`);
}

export async function removeMember(me, chat, person) {
  await chatRef(chat.id).update({
    members: FieldValue.arrayRemove(person.uid), admins: FieldValue.arrayRemove(person.uid),
  });
  await announce(me, chat, `removed ${person.name}`);
}

export async function setAdmin(me, chat, person, on) {
  await chatRef(chat.id).update({
    admins: on ? FieldValue.arrayUnion(person.uid) : FieldValue.arrayRemove(person.uid),
  });
  await announce(me, chat, on ? `made ${person.name} an admin` : `removed ${person.name} as admin`);
}

export async function leaveGroup(me, chat) {
  const others = chat.members.filter((uid) => uid !== me.uid);
  if (others.length === 0) { await deleteChat(chat); return; }
  await announce(me, chat, 'left the group');
  // Never leave a group without an admin.
  if (chat.isAdmin && chat.admins.length === 1) {
    await chatRef(chat.id).update({ members: others, admins: [others[0]] });
  } else {
    await chatRef(chat.id).update({
      members: FieldValue.arrayRemove(me.uid), admins: FieldValue.arrayRemove(me.uid),
    });
  }
}

// Removes the chat and every message in it from the database, for everyone.
export async function deleteChat(chat) {
  for (;;) {
    const page = await messagesRef(chat.id).limit(300).get();
    if (page.docs.length === 0) break;
    const batch = firestore.batch();
    page.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  await watchRef(chat.id).delete();
  await chatRef(chat.id).delete();
}

export async function setVanish(me, chat, on) {
  await chatRef(chat.id).update({ vanish: on });
  await announce(me, chat, `turned ${on ? 'on' : 'off'} vanish mode`);
}

export const setBlocked = (me, chat, on) => chatRef(chat.id).update({
  blockedBy: on ? FieldValue.arrayUnion(me.uid) : FieldValue.arrayRemove(me.uid),
});

export const markRead = (me, chat) =>
  chatRef(chat.id).update({ [`reads.${me.uid}`]: { at: now(), count: chat.count } });

export const setTyping = (me, chat, on) =>
  chatRef(chat.id).update({ [`typing.${me.uid}`]: on ? now() : null });

// ---- Messages ----

export const preview = (m) => {
  if (m.deleted) return 'Message deleted';
  if (m.viewOnce) return 'View-once message';
  if (m.vanish) return 'Disappearing message';
  if (m.text) return m.text.slice(0, 120);
  if (!m.file) return '';
  if (m.file.type.startsWith('image/')) return '📷 Photo';
  if (m.file.type.startsWith('audio/')) return '🎤 Voice message';
  return `📎 ${m.file.name}`;
};

export function sendMessage(me, chat, { text = '', kind = 'text', replyTo, file, forwarded, viewOnce }) {
  const ref = messagesRef(chat.id).doc();
  const message = {
    uid: me.uid, text, kind, createdAt: now(), photoURL: me.photo || null, displayName: me.name,
  };
  if (replyTo) message.replyTo = replyTo;
  if (file) message.file = file;
  if (forwarded) message.forwarded = true;
  if (viewOnce) message.viewOnce = true;
  if (chat.vanish && kind !== 'system') message.vanish = true;
  const batch = firestore.batch();
  batch.set(ref, message);
  batch.update(chatRef(chat.id), {
    last: { id: ref.id, uid: me.uid, text: preview(message), kind, at: now() },
    count: FieldValue.increment(1),
    updatedAt: now(),
    [`reads.${me.uid}`]: { at: now(), count: (chat.count || 0) + 1 },
    [`typing.${me.uid}`]: null,
  });
  return batch.commit();
}

const announce = (me, chat, text) => sendMessage(me, chat, { text, kind: 'system' });

async function refreshLast(chat, message) {
  if (chat.last && chat.last.id === message.id) {
    await chatRef(chat.id).update({ last: { ...chat.last, text: preview(message) } });
  }
}

export async function editMessage(chat, message, text) {
  await messagesRef(chat.id).doc(message.id).update({ text, editedAt: now() });
  await refreshLast(chat, { ...message, text });
}

export async function deleteMessage(chat, message) {
  await messagesRef(chat.id).doc(message.id).update({
    text: '', deleted: true, file: FieldValue.delete(), replyTo: FieldValue.delete(), reactions: {},
  });
  await refreshLast(chat, { id: message.id, deleted: true });
}

// The content leaves the database as soon as the recipient opens it.
export const openOnce = (chat, message) => messagesRef(chat.id).doc(message.id).update({
  text: '', file: FieldValue.delete(), opened: true,
});

export function removeVanished(chat, messages) {
  if (messages.length === 0) return Promise.resolve();
  const batch = firestore.batch();
  messages.forEach((m) => batch.delete(messagesRef(chat.id).doc(m.id)));
  return batch.commit();
}

export const react = (me, chat, message, emoji) => {
  const same = (message.reactions || {})[me.uid] === emoji;
  return messagesRef(chat.id).doc(message.id).update({
    [`reactions.${me.uid}`]: same ? FieldValue.delete() : emoji,
  });
};

// ---- Watch together ----

export const watchRef = (chatId) => chatRef(chatId).collection('watch').doc('now');
export const setWatch = (me, chat, { videoId, playing, position }) =>
  watchRef(chat.id).set({ videoId, playing, position, at: now(), by: me.uid });

// ---- Calls ----

export const callsRef = () => firestore.collection('calls');
export const useIncomingCall = (me) => {
  const { data } = useSnap(
    () => callsRef().where('to', '==', me.uid).where('status', '==', 'ringing'), [me.uid],
  );
  return (data || []).find((c) => Date.now() - millis(c.createdAt) < 45000) || null;
};
export const startCallDoc = (ref, fields) => ref.set({ ...fields, status: 'ringing', createdAt: now() });
