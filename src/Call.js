// One-to-one audio and video calls. Firestore only carries the connection details;
// sound and picture travel directly between the two browsers.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { Avatar } from './ui';
import { callsRef, startCallDoc } from './store';

// STUN finds a direct route. Some strict networks also need a paid TURN relay added here.
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const RING_MS = 40000;

const gathered = (pc) => new Promise((resolve) => {
  if (pc.iceGatheringState === 'complete') { resolve(); return; }
  const timer = setTimeout(resolve, 3000);
  pc.addEventListener('icegatheringstatechange', () => {
    if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
  });
});
const plain = (description) => ({ type: description.type, sdp: description.sdp });

export function IncomingCall({ call, caller, onAccept }) {
  const decline = () => callsRef().doc(call.id).update({ status: 'declined' }).catch(() => {});
  return (
    <div className="incoming" role="alertdialog" aria-label="Incoming call">
      <Avatar src={caller.photo} name={caller.name} />
      <div className="grow"><strong>{caller.name}</strong><p>Incoming {call.video ? 'video' : 'audio'} call</p></div>
      <button className="fab hang" aria-label="Decline" onClick={decline}><Icon name="phone" /></button>
      <button className="fab answer" aria-label="Accept" onClick={onAccept}><Icon name={call.video ? 'video' : 'phone'} /></button>
    </div>
  );
}

// call: { id?, chatId, video, offer? }. With an offer we are answering, otherwise calling.
function CallScreen({ me, peer, call, onStarted, onClose }) {
  const [status, setStatus] = useState(call.offer ? 'Connecting…' : 'Calling…');
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const localRef = useRef();
  const remoteRef = useRef();
  const session = useRef({});

  useEffect(() => {
    const s = { over: false };
    session.current = s;
    const ref = call.id ? callsRef().doc(call.id) : callsRef().doc();

    // Shows why the call ended for a moment, then closes.
    const finish = (message, tell) => {
      if (s.over) return;
      s.over = true;
      clearTimeout(s.timer);
      if (s.unsubscribe) s.unsubscribe();
      if (s.stream) s.stream.getTracks().forEach((t) => t.stop());
      if (s.pc) s.pc.close();
      if (s.saved) {
        // Tell the other side, then remove the connection details.
        const told = tell ? ref.update({ status: 'ended' }).catch(() => {}) : Promise.resolve();
        told.then(() => setTimeout(() => ref.delete().catch(() => {}), 2000));
      }
      if (s.gone) return;
      setStatus(message);
      s.closeTimer = setTimeout(onClose, 1500);
    };
    s.finish = finish;

    const run = async () => {
      s.saved = !!call.id;
      try {
        s.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.video });
      } catch (e) {
        finish(`Allow ${call.video ? 'camera and microphone' : 'microphone'} access to call.`, true);
        return;
      }
      if (s.over) { s.stream.getTracks().forEach((t) => t.stop()); return; }
      if (localRef.current) localRef.current.srcObject = s.stream;

      const pc = new RTCPeerConnection(ICE);
      s.pc = pc;
      s.stream.getTracks().forEach((t) => pc.addTrack(t, s.stream));
      pc.ontrack = (e) => { if (remoteRef.current) [remoteRef.current.srcObject] = e.streams; };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') setStatus('Connected');
        if (pc.connectionState === 'failed') finish("Couldn't connect. One of your networks may block calls.", true);
      };

      if (call.offer) {
        await pc.setRemoteDescription(call.offer);
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        if (s.over) return;
        await ref.update({ status: 'active', answer: plain(pc.localDescription) });
      } else {
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        if (s.over) return;
        await startCallDoc(ref, {
          from: me.uid, to: peer.uid, chatId: call.chatId, video: call.video, offer: plain(pc.localDescription),
        });
        s.saved = true;
        if (s.over) { ref.update({ status: 'ended' }).catch(() => {}); return; }
        onStarted();
        s.timer = setTimeout(() => finish('No answer', true), RING_MS);
      }
      if (s.over) return;
      s.unsubscribe = ref.onSnapshot((snap) => {
        const d = snap.data();
        if (!d) { finish('Call ended'); return; }
        if (d.status === 'declined') finish('Call declined');
        else if (d.status === 'ended') finish('Call ended');
        else if (d.status === 'active' && !call.offer && !s.answered) {
          s.answered = true;
          clearTimeout(s.timer);
          setStatus('Connecting…');
          pc.setRemoteDescription(d.answer).catch(() => finish("Couldn't connect.", true));
        }
      }, () => finish('Call ended'));
    };
    run().catch(() => finish("Couldn't start the call.", true));

    const bye = () => finish('Call ended', true);
    window.addEventListener('pagehide', bye);
    return () => {
      window.removeEventListener('pagehide', bye);
      s.gone = true;
      finish('', true);
      clearTimeout(s.closeTimer);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const switchTracks = (kind, on) =>
    ((session.current.stream && session.current.stream.getTracks()) || [])
      .filter((t) => t.kind === kind).forEach((t) => { t.enabled = on; });

  return (
    <div className={`call ${call.video ? 'video' : ''}`} role="dialog" aria-label={`Call with ${peer.name}`}>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video className="remote" ref={remoteRef} autoPlay playsInline />
      <div className="call-info">
        <Avatar src={peer.photo} name={peer.name} className="big" />
        <h2>{peer.name}</h2>
        <p role="status">{status}</p>
      </div>
      {call.video && <video className="local" ref={localRef} autoPlay playsInline muted />}
      <div className="call-controls">
        <button className={`fab ${muted ? 'off' : ''}`} aria-label="Mute microphone" aria-pressed={muted} onClick={() => { switchTracks('audio', muted); setMuted(!muted); }}><Icon name="mic" /></button>
        {call.video && <button className={`fab ${camOff ? 'off' : ''}`} aria-label="Turn camera off" aria-pressed={camOff} onClick={() => { switchTracks('video', camOff); setCamOff(!camOff); }}><Icon name="video" /></button>}
        <button className="fab hang" aria-label="Hang up" onClick={() => session.current.finish('Call ended', true)}><Icon name="phone" /></button>
      </div>
    </div>
  );
}

export default CallScreen;
