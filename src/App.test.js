import { fireEvent, render, screen, within } from '@testing-library/react';
import { useCollectionData } from 'react-firebase-hooks/firestore';
import Login from './Login';
import Messenger from './Messenger';

jest.mock('react-firebase-hooks/firestore');

const user = { uid: 'me', displayName: 'Test User', email: 'test@example.com', photoURL: null };
const at = (minute) => ({ toDate: () => new Date(2024, 0, 5, 10, minute) });

beforeEach(() => {
  Element.prototype.scrollIntoView = jest.fn();
  // Newest first, as the query returns them.
  useCollectionData.mockReturnValue([[
    { id: '3', uid: 'other', text: 'newest', createdAt: at(3), displayName: 'Other Person' },
    { id: '2', uid: 'me', text: 'middle', createdAt: at(2) },
    { id: '1', uid: 'other', text: 'oldest', createdAt: at(1) },
  ], false, undefined]);
});

test('login offers Google sign-in', () => {
  render(<Login />);
  expect(screen.getByRole('button', { name: /sign in with google/i })).toBeEnabled();
});

test('messages are shown oldest to newest with the sender name', () => {
  render(<Messenger user={user} onExit={() => {}} />);
  const log = screen.getByRole('log');
  expect(log.textContent).toMatch(/oldest.*middle.*newest/);
  expect(within(log).getAllByText('Other Person')).toHaveLength(2);
});

test('search finds messages', () => {
  render(<Messenger user={user} onExit={() => {}} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'midd' } });
  const results = screen.getByRole('region', { name: 'Search results' });
  expect(within(results).getAllByRole('button')).toHaveLength(1);
  expect(results).toHaveTextContent('middle');
});

test('a permission error is explained', () => {
  useCollectionData.mockReturnValue([undefined, false, { code: 'permission-denied' }]);
  render(<Messenger user={user} onExit={() => {}} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/permission/);
});
