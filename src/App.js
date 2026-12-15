import React from 'react';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth } from './firebase';
import Login from './Login';
import Messenger from './Messenger';
import './App.css';

function App() {
  const [user, loading] = useAuthState(auth);

  if (loading) return <div className="splash" role="status">Loading…</div>;

  if (user) return <Messenger key={user.uid} user={user} onExit={() => auth.signOut()} />;
  return <Login />;
}

export default App;
