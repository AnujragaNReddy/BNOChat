import React, { useEffect, useRef, useState } from 'react';
import { Avatar, ChatAvatar, Modal } from './ui';
import { shrinkImage } from './media';

const byName = (a, b) => a.name.localeCompare(b.name);

function PeoplePicker({ people, selected, onToggle }) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const shown = people.filter((p) => p.name.toLowerCase().includes(term)).sort(byName);
  return (
    <>
      <input className="text-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people..." aria-label="Search people" />
      <div className="picker">
        {shown.map((p) => (
          <label key={p.uid} className="pick">
            <Avatar src={p.photo} name={p.name} className="tiny" />
            <span>{p.name}</span>
            <input type="checkbox" checked={selected.includes(p.uid)} onChange={() => onToggle(p.uid)} />
          </label>
        ))}
        {shown.length === 0 && (
          <p className="empty">{term ? 'No one by that name.' : 'No one else here yet. People appear after they sign in for the first time.'}</p>
        )}
      </div>
    </>
  );
}

function GroupFields({ value, onChange, onError }) {
  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      onChange({ ...value, photo: await shrinkImage(file, { size: 192, square: true, maxChars: 60000 }) });
    } catch (err) {
      onError(err.message);
    }
  };
  return (
    <div className="group-fields">
      <label className="photo-pick">
        <Avatar src={value.photo} name={value.name} className="big" />
        <span>{value.photo ? 'Change photo' : 'Add photo'}</span>
        <input type="file" accept="image/*" onChange={pick} />
      </label>
      <label>Group name
        <input className="text-input" value={value.name} maxLength={60} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </label>
      <label>Description
        <input className="text-input" value={value.about} maxLength={300} onChange={(e) => onChange({ ...value, about: e.target.value })} placeholder="Optional" />
      </label>
    </div>
  );
}

// Runs an async action, showing progress and failures.
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      if (!mounted.current) return;
      setError(e.code === 'permission-denied' ? "You don't have permission to do that." : 'That did not work. Please try again.');
    }
    if (mounted.current) setBusy(false);
  };
  return { busy, error, setError, run };
}

const clean = (info) => ({ name: info.name.trim(), about: info.about.trim(), photo: info.photo || null });

export function NewChatDialog({ people, onDirect, onGroup, onClose }) {
  const [selected, setSelected] = useState([]);
  const [group, setGroup] = useState(false);
  const [info, setInfo] = useState({ name: '', about: '', photo: null });
  const { busy, error, setError, run } = useAction();
  const isGroup = group || selected.length > 1;
  const toggle = (uid) => setSelected((all) => (all.includes(uid) ? all.filter((x) => x !== uid) : [...all, uid]));
  const submit = (e) => {
    e.preventDefault();
    run(() => (isGroup ? onGroup(clean(info), selected) : onDirect(selected[0])));
  };
  return (
    <Modal title="New chat" onClose={onClose}>
      <form onSubmit={submit}>
        <PeoplePicker people={people} selected={selected} onToggle={toggle} />
        <label className="check">
          <input type="checkbox" checked={isGroup} disabled={selected.length > 1} onChange={(e) => setGroup(e.target.checked)} />
          Make this a private group
        </label>
        {isGroup && <GroupFields value={info} onChange={setInfo} onError={setError} />}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy || selected.length === 0 || (isGroup && !info.name.trim())}>
          {isGroup ? 'Create group' : 'Start chat'}
        </button>
      </form>
    </Modal>
  );
}

export function EditGroupDialog({ chat, onSave, onClose }) {
  const [info, setInfo] = useState({ name: chat.name, about: chat.about || '', photo: chat.photo });
  const { busy, error, setError, run } = useAction();
  return (
    <Modal title="Edit group" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => onSave(clean(info))); }}>
        <GroupFields value={info} onChange={setInfo} onError={setError} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy || !info.name.trim()}>Save</button>
      </form>
    </Modal>
  );
}

export function AddMembersDialog({ people, onAdd, onClose }) {
  const [selected, setSelected] = useState([]);
  const { busy, error, run } = useAction();
  const toggle = (uid) => setSelected((all) => (all.includes(uid) ? all.filter((x) => x !== uid) : [...all, uid]));
  return (
    <Modal title="Add members" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => onAdd(people.filter((p) => selected.includes(p.uid)))); }}>
        <PeoplePicker people={people} selected={selected} onToggle={toggle} />
        <p className="hint">New members can read earlier messages in this group.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy || selected.length === 0}>Add</button>
      </form>
    </Modal>
  );
}

export function ForwardDialog({ chats, onForward, onClose }) {
  const [selected, setSelected] = useState([]);
  const { busy, error, run } = useAction();
  const toggle = (id) => setSelected((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));
  return (
    <Modal title="Forward to" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => onForward(chats.filter((c) => selected.includes(c.id)))); }}>
        <div className="picker">
          {chats.map((c) => (
            <label key={c.id} className="pick">
              <ChatAvatar chat={c} className="tiny" />
              <span>{c.name}</span>
              <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
            </label>
          ))}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy || selected.length === 0}>Forward</button>
      </form>
    </Modal>
  );
}

export function ProfileForm({ me, onSave }) {
  const [name, setName] = useState(me.name);
  const [about, setAbout] = useState(me.about || '');
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const submit = (e) => {
    e.preventDefault();
    setSaved(false);
    run(async () => { await onSave({ name: name.trim(), about: about.trim() }); setSaved(true); });
  };
  const unchanged = name.trim() === me.name && about.trim() === (me.about || '');
  return (
    <form className="profile-form" onSubmit={submit}>
      <label>Your name<input className="text-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
      <label>About you<input className="text-input" value={about} maxLength={300} onChange={(e) => setAbout(e.target.value)} placeholder="Optional" /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary-btn" disabled={busy || !name.trim() || unchanged}>{saved && unchanged ? 'Saved' : 'Save'}</button>
    </form>
  );
}
