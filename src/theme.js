// Appearance choices, kept on this device.
import { useEffect, useState } from 'react';

export const ACCENTS = {
  Purple: '#6f55d3',
  Blue: '#2563c9',
  Teal: '#0f766e',
  Green: '#2f7a3a',
  Pink: '#c02c74',
  Orange: '#b8500f',
};
const KEY = 'appearance';
const dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches: false };

const load = () => {
  try {
    return { mode: 'auto', accent: 'Purple', ...JSON.parse(localStorage.getItem(KEY)) };
  } catch (e) {
    return { mode: 'auto', accent: 'Purple' };
  }
};

const apply = ({ mode, accent }) => {
  const root = document.documentElement;
  root.dataset.theme = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode;
  root.style.setProperty('--accent', ACCENTS[accent] || ACCENTS.Purple);
};

export function initTheme() {
  apply(load());
  if (dark.addEventListener) dark.addEventListener('change', () => apply(load()));
}

export function useTheme() {
  const [theme, setTheme] = useState(load);
  useEffect(() => {
    apply(theme);
    try { localStorage.setItem(KEY, JSON.stringify(theme)); } catch (e) { /* lasts until reload */ }
  }, [theme]);
  return [theme, (change) => setTheme((t) => ({ ...t, ...change }))];
}
