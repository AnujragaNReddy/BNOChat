import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { firestore } from './firebase';
import Login from './Login';
import Messenger from './Messenger';
import { youtubeId } from './Watch';
import {
  createGroup, deleteChat, editMessage, leaveGroup, messagesRef, openDirect, openOnce, removeVanished, sendMessage, setVanish,
} from './store';

jest.mock('./firebase', () => require('./testing/fakeFirebase'));

const ann = { uid: 'ann', name: 'Ann', photo: null };
const bob = { uid: 'bob', name: 'Bob', photo: null };
const asUser = (p) => ({ uid: p.uid, displayName: p.name, email: `${p.uid}@example.com`, photoURL: null });
const chatDoc = async (id) => { const d = await firestore.collection('chats').doc(id).get(); return { ...d.data(), id, isAdmin: true }; };
const messagesIn = async (id) => (await messagesRef(id).orderBy('createdAt').get()).docs.map((d) => ({ ...d.data(), id: d.id }));

beforeEach(async () => {
  localStorage.clear();
  Element.prototype.scrollIntoView = jest.fn();
  await firestore.collection('users').doc('ann').set({ name: 'Ann', photo: null, about: '' });
  await firestore.collection('users').doc('bob').set({ name: 'Bob', photo: null, about: '' });
});

test('login offers Google sign-in', () => {
  render(<Login />);
  expect(screen.getByRole('button', { name: /sign in with google/i })).toBeEnabled();
});

test('the public room is created and its admin can rename it', async () => {
  render(<Messenger user={asUser(ann)} onExit={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit group' }));
  fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Family' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(/renamed the group to "Family"/, { selector: '.system' });
  expect(screen.getByRole('log', { name: 'Messages in Family' })).toBeInTheDocument();
});

test('a private chat can be opened and written to', async () => {
  render(<Messenger user={asUser(ann)} onExit={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'People' }));
  fireEvent.click(await screen.findByRole('button', { name: /Bob/ }));
  const log = await screen.findByRole('log', { name: 'Messages in Bob' });
  fireEvent.change(screen.getByLabelText('Type a message'), { target: { value: 'hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(within(log).getByText('hello')).toBeInTheDocument());
  const chat = await chatDoc('ann_bob');
  expect(chat.members).toEqual(['ann', 'bob']);
  expect(chat.count).toBe(1);
});

test('deleting a chat removes every message from the database', async () => {
  const id = await openDirect(ann, 'bob', []);
  await sendMessage(ann, await chatDoc(id), { text: 'one' });
  await sendMessage(bob, await chatDoc(id), { text: 'two' });
  await deleteChat(await chatDoc(id));
  expect(await messagesIn(id)).toHaveLength(0);
  expect((await firestore.collection('chats').doc(id).get()).exists).toBe(false);
});

test('view-once content is erased when opened', async () => {
  const id = await openDirect(ann, 'bob', []);
  await sendMessage(ann, await chatDoc(id), { text: 'secret', viewOnce: true });
  expect((await chatDoc(id)).last.text).toBe('View-once message');
  const [m] = await messagesIn(id);
  await openOnce({ id }, m);
  expect((await messagesIn(id))[0]).toMatchObject({ text: '', opened: true });
});

test('vanish mode marks messages and they can be removed', async () => {
  const id = await openDirect(ann, 'bob', []);
  await setVanish(ann, await chatDoc(id), true);
  await sendMessage(ann, await chatDoc(id), { text: 'gone soon' });
  expect((await chatDoc(id)).last.text).toBe('Disappearing message');
  const marked = (await messagesIn(id)).filter((m) => m.vanish);
  expect(marked).toHaveLength(1);
  await removeVanished({ id }, marked);
  expect((await messagesIn(id)).some((m) => m.text === 'gone soon')).toBe(false);
});

test('a group always keeps an admin, and edits update the chat list', async () => {
  const id = await createGroup(ann, { name: 'Trip', about: '', photo: null }, ['bob']);
  await sendMessage(ann, await chatDoc(id), { text: 'helo' });
  const m = (await messagesIn(id)).find((x) => x.text === 'helo');
  await editMessage(await chatDoc(id), m, 'hello');
  expect((await chatDoc(id)).last.text).toBe('hello');
  await leaveGroup(ann, await chatDoc(id));
  expect(await chatDoc(id)).toMatchObject({ members: ['bob'], admins: ['bob'] });
});

test('YouTube links are recognised', () => {
  expect(youtubeId('https://www.youtube.com/watch?v=M7lc1UVf-VE&t=3')).toBe('M7lc1UVf-VE');
  expect(youtubeId('https://youtu.be/M7lc1UVf-VE')).toBe('M7lc1UVf-VE');
  expect(youtubeId('https://example.com/')).toBeNull();
});
