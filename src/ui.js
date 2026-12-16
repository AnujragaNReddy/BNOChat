import React, { useEffect, useRef, useState } from 'react';
import { Icon, LogoMark } from './icons';

export const clock = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function dayLabel(date) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

export const shortWhen = (ms) => {
  if (!ms) return '';
  const date = new Date(ms);
  return dayLabel(date) === 'Today' ? clock(date) : dayLabel(date);
};

export function Avatar({ src, name, className = '' }) {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return <span className={`avatar initial ${className}`} aria-hidden="true">{(name || '?').charAt(0).toUpperCase()}</span>;
  }
  return (
    <img className={`avatar ${className}`} src={src} onError={() => setFailed(src)} referrerPolicy="no-referrer" alt="" />
  );
}

export function ChatAvatar({ chat, className = '' }) {
  if (chat.type === 'public' && !chat.photo) return <LogoMark className={`avatar ${className}`} />;
  return <Avatar src={chat.photo} name={chat.name} className={className} />;
}

// A button that opens a small panel. Children get a function that closes it.
export function Menu({ label, trigger, buttonClass, panelClass = '', children }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const toggle = () => {
    setUp(ref.current.getBoundingClientRect().bottom > window.innerHeight * 0.6);
    setOpen(!open);
  };
  return (
    <div className={`pop-wrap ${open ? 'open' : ''}`} ref={ref}>
      <button type="button" className={buttonClass} aria-label={label} title={label} aria-expanded={open} onClick={toggle}>{trigger}</button>
      {open && <div className={`popover ${up ? 'up' : ''} ${panelClass}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function MenuItem({ icon, danger, onClick, children }) {
  return (
    <button type="button" className={danger ? 'danger' : ''} onClick={onClick}><Icon name={icon} /><span>{children}</span></button>
  );
}

export function Modal({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => {
    const before = document.activeElement;
    const first = ref.current.querySelector('input, textarea');
    (first || ref.current).focus();
    return () => { if (before && before.focus) before.focus(); };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        {children}
      </div>
    </div>
  );
}

export function Switch({ icon, label, on, onChange }) {
  return (
    <button type="button" className="setting" role="switch" aria-checked={!!on} onClick={() => onChange(!on)}>
      <Icon name={icon} /><span>{label}</span><i className="switch" />
    </button>
  );
}
