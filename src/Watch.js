// Watch a YouTube video together. Play, pause and seek are shared through Firestore.
import React, { useEffect, useRef, useState } from 'react';
import { millis, setWatch, useSnap, watchRef } from './store';

const DRIFT = 2; // seconds apart before we correct

export function youtubeId(text) {
  const value = text.trim();
  const match = value.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/);
  if (match) return match[1];
  return /^[\w-]{11}$/.test(value) ? value : null;
}

let api;
const loadApi = () => {
  if (!api) {
    api = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => { api = null; reject(new Error('offline')); };
      document.head.appendChild(script);
    });
  }
  return api;
};

const expected = (d) => d.position + (d.playing ? Math.max(0, Date.now() - millis(d.at)) / 1000 : 0);

function Player({ shared, onChange, onError }) {
  const holder = useRef();
  const player = useRef(null);
  const latest = useRef(shared);
  const appliedAt = useRef(0);
  latest.current = shared;

  const apply = () => {
    const p = player.current;
    if (!p) return;
    const d = latest.current;
    appliedAt.current = Date.now();
    if (Math.abs(p.getCurrentTime() - expected(d)) > DRIFT) p.seekTo(expected(d), true);
    if (d.playing) p.playVideo(); else p.pauseVideo();
  };

  useEffect(() => {
    let gone = false;
    let made;
    const spot = document.createElement('div');
    holder.current.appendChild(spot);
    loadApi().then((YT) => {
      if (gone) return;
      made = new YT.Player(spot, {
        videoId: shared.videoId,
        host: 'https://www.youtube-nocookie.com',
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => { if (!gone) { player.current = made; apply(); } },
          onError: () => onError("That video can't be played here. Its owner may not allow it."),
          onStateChange: (e) => {
            if (gone || (e.data !== 1 && e.data !== 2)) return;
            const playing = e.data === 1;
            const d = latest.current;
            const position = made.getCurrentTime();
            const apart = Math.abs(position - expected(d)) > DRIFT;
            if (playing === d.playing) {
              if (!apart) return;
              // Still catching up with the others: correct ourselves, not them.
              if (Date.now() - appliedAt.current < 5000) { if (playing) made.seekTo(expected(d), true); return; }
            }
            onChange({ videoId: d.videoId, playing, position });
          },
        },
      });
    }).catch(() => onError('YouTube could not be loaded. Check your connection.'));
    return () => { gone = true; player.current = null; if (made && made.destroy) made.destroy(); };
  }, [shared.videoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = millis(shared.at);
  useEffect(apply, [shared.playing, shared.position, at]);

  return <div className="player" ref={holder} />;
}

function Watch({ me, chat, directory, onError }) {
  const { data, loading } = useSnap(() => watchRef(chat.id), [chat.id]);
  const [link, setLink] = useState('');
  const share = (state) => setWatch(me, chat, state).catch(() => onError('The video could not be shared. Please try again.'));
  const start = (e) => {
    e.preventDefault();
    const videoId = youtubeId(link);
    if (!videoId) { onError('Paste a YouTube link.'); return; }
    setLink('');
    share({ videoId, playing: false, position: 0 });
  };
  if (loading) return null;
  return (
    <section className="watch" aria-label="Watch together">
      {data && <Player key={data.videoId} shared={data} onChange={share} onError={onError} />}
      <form onSubmit={start}>
        <input className="text-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder={data ? 'Change video: paste a YouTube link' : 'Paste a YouTube link to watch together'} aria-label="YouTube link" />
        <button className="primary-btn" disabled={!link.trim()}>{data ? 'Change' : 'Start'}</button>
        {data && <button type="button" className="soft-btn" onClick={() => watchRef(chat.id).delete().catch(() => {})}>Stop</button>}
      </form>
      {data && <p className="hint">Anyone in this chat who opens Watch together is in sync. Last changed by {data.by === me.uid ? 'you' : (directory[data.by] || { name: 'a member' }).name}.</p>}
    </section>
  );
}

export default Watch;
