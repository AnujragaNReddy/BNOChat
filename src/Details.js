import React, { useState } from 'react';
import { Icon } from './icons';
import { Avatar, ChatAvatar, Menu, MenuItem, Switch } from './ui';
import { AddMembersDialog, EditGroupDialog } from './Dialogs';
import {
  MAIN, addMembers, deleteChat, leaveGroup, removeMember, setAdmin, setBlocked, setPref, setVanish, updateGroup,
} from './store';

function Details({ me, chat, directory, prefs, media, onClose, onMessage, onLeft, onError }) {
  const [dialog, setDialog] = useState(null);
  const isPublic = chat.id === MAIN;
  const canManage = chat.type !== 'direct' && chat.isAdmin;
  const members = (isPublic ? Object.keys(directory) : chat.members)
    .map((uid) => directory[uid] || { uid, name: 'Member' })
    .sort((a, b) => chat.admins.includes(b.uid) - chat.admins.includes(a.uid) || a.name.localeCompare(b.name));
  const outsiders = Object.values(directory).filter((p) => !chat.members.includes(p.uid));
  const iBlocked = chat.blockedBy.includes(me.uid);
  const theyBlocked = chat.blockedBy.some((uid) => uid !== me.uid);

  const attempt = (promise) => promise.catch(() => onError('That did not work. Please try again.'));
  const pref = (key) => !!(prefs[key] || {})[chat.id];
  const toggle = (key) => (on) => attempt(setPref(me.uid, key, chat.id, on));

  const leave = () => {
    if (window.confirm(`Leave "${chat.name}"?`)) attempt(leaveGroup(me, chat).then(onLeft));
  };
  const remove = () => {
    const what = chat.type === 'direct' ? `your chat with ${chat.name}` : `"${chat.name}"`;
    if (window.confirm(`Delete ${what} and all its messages for everyone? This can't be undone.`)) {
      attempt(deleteChat(chat).then(onLeft));
    }
  };
  const kick = (person) => {
    if (window.confirm(`Remove ${person.name} from the group?`)) attempt(removeMember(me, chat, person));
  };

  return (
    <aside className="info" aria-label="Chat details">
      <div className="card profile">
        <button className="icon-btn info-close" aria-label="Close details" onClick={onClose}><Icon name="close" /></button>
        <ChatAvatar chat={chat} className="portrait" />
        <h2>{chat.name}</h2>
        <p>{chat.type === 'direct' ? 'Private chat' : isPublic ? 'Public room' : 'Private group'}</p>
        {canManage && <button className="soft-btn" onClick={() => setDialog('edit')}><Icon name="edit" />Edit group</button>}
      </div>

      {chat.about && <div className="card block"><h3>About</h3><p>{chat.about}</p></div>}

      {media.length > 0 && (
        <div className="card block">
          <h3>Shared photos</h3>
          <div className="media">
            {media.map((p) => <button key={p.id} aria-label="Show this photo in the chat" onClick={() => onMessage(p.id)}><img src={p.src} alt={p.name} /></button>)}
          </div>
        </div>
      )}

      {chat.type !== 'direct' && (
        <div className="card block">
          <h3>{members.length} {members.length === 1 ? 'member' : 'members'}</h3>
          {!isPublic && canManage && <button className="soft-btn wide" onClick={() => setDialog('add')}><Icon name="plus" />Add members</button>}
          {members.map((p) => {
            const admin = chat.admins.includes(p.uid);
            return (
              <div className="person" key={p.uid}>
                <Avatar src={p.photo} name={p.name} className="tiny" />
                <span>{p.name}{p.uid === me.uid && ' (you)'}</span>
                {admin && <em className="tag">Admin</em>}
                {canManage && p.uid !== me.uid && (
                  <Menu label={`Manage ${p.name}`} trigger={<Icon name="more" />} buttonClass="icon-btn">
                    {(close) => (
                      <>
                        <MenuItem icon="star" onClick={() => { close(); attempt(setAdmin(me, chat, p, !admin)); }}>{admin ? 'Remove as admin' : 'Make admin'}</MenuItem>
                        {!isPublic && <MenuItem icon="trash" danger onClick={() => { close(); kick(p); }}>Remove from group</MenuItem>}
                      </>
                    )}
                  </Menu>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="card block">
        <h3>Settings</h3>
        <Switch icon="bell" label="Mute notifications" on={pref('muted')} onChange={toggle('muted')} />
        <Switch icon="pin" label="Pin chat" on={pref('pinned')} onChange={toggle('pinned')} />
        <Switch icon="archive" label="Archive chat" on={pref('archived')} onChange={toggle('archived')} />
        {(chat.type === 'direct' || (chat.type === 'group' && canManage)) && (
          <>
            <Switch icon="ghost" label="Vanish mode" on={chat.vanish} onChange={(on) => attempt(setVanish(me, chat, on))} />
            <p className="hint">New messages are deleted once everyone has read them and the chat is closed.</p>
          </>
        )}
        {chat.type === 'direct' && (
          <button className="setting danger" onClick={() => attempt(setBlocked(me, chat, !iBlocked))}><Icon name="block" /><span>{iBlocked ? 'Unblock' : 'Block'} {chat.name}</span></button>
        )}
        {chat.type === 'group' && <button className="setting danger" onClick={leave}><Icon name="exit" /><span>Leave group</span></button>}
        {((chat.type === 'group' && canManage) || (chat.type === 'direct' && !theyBlocked)) && (
          <button className="setting danger" onClick={remove}><Icon name="trash" /><span>{chat.type === 'direct' ? 'Delete chat for both' : 'Delete group'}</span></button>
        )}
      </div>

      {dialog === 'edit' && (
        <EditGroupDialog chat={chat} onClose={() => setDialog(null)} onSave={async (info) => { await updateGroup(me, chat, info); setDialog(null); }} />
      )}
      {dialog === 'add' && (
        <AddMembersDialog people={outsiders} onClose={() => setDialog(null)} onAdd={async (people) => { await addMembers(me, chat, people); setDialog(null); }} />
      )}
    </aside>
  );
}

export default Details;
