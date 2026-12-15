import React, { useState } from 'react';
import firebase, { auth } from './firebase';
import { Icon, Logo } from './icons';
import hero from './assets/hero.jpg';
import desk from './assets/desk.png';

const ERRORS = {
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'Could not reach Google. Check your connection and try again.',
  'auth/unauthorized-domain': 'This web address is not allowed to sign in. Add it in the Firebase console.',
};
const DISMISSED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];

function Login() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const signIn = async () => {
    setBusy(true);
    setError('');
    try {
      await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    } catch (e) {
      setBusy(false);
      if (!DISMISSED.includes(e.code)) {
        setError(ERRORS[e.code] || 'Sign-in did not work. Please try again.');
      }
    }
  };

  return (
    <div className="login">
      <div className="login-frame">
        <section className="login-art">
          <img className="login-hero" src={hero} alt="" />
          <p className="login-tagline">One room.<br />Everyone together.</p>
        </section>

        <main className="login-panel">
          <Logo />
          <div className="login-card">
            <h1>Welcome</h1>
            <p>Sign in to join the conversation.</p>
            <button className="google-btn" onClick={signIn} disabled={busy}>
              <Icon name="google" />
              {busy ? 'Waiting for Google…' : 'Sign in with Google'}
            </button>
            {error && <p className="error" role="alert">{error}</p>}
          </div>
          <p className="login-note">Please be kind. No abusive language.</p>
          <img className="login-desk" src={desk} alt="" />
        </main>
      </div>
    </div>
  );
}

export default Login;
