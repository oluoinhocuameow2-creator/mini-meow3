import { createContext, useContext, useEffect, useRef, useState } from 'react';

const DB =
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';

const AudioContext = createContext(null);

export function AudioProvider({ children }) {
  const audioRef = useRef(null);
  const [src, setSrc] = useState('');
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = new Audio();
    el.loop = true;
    el.preload = 'none';
    audioRef.current = el;

    fetch(`${DB}/miniMeowAdminConfig/bgm.json`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.url) setSrc(String(d.url));
      })
      .catch(() => {});

    return () => {
      el.pause();
      el.src = '';
    };
  }, []);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.src = src || '';
    if (src && playing) {
      audioRef.current.play().catch(() => setPlaying(false));
    }
  }, [src]);

  const play = async () => {
    const el = audioRef.current;
    if (!el || !src) return false;
    try {
      await el.play();
      setPlaying(true);
      return true;
    } catch {
      setPlaying(false);
      return false;
    }
  };

  const pause = () => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    setPlaying(false);
  };

  const togglePlay = async () => {
    if (playing) {
      pause();
    } else {
      await play();
    }
  };

  return (
    <AudioContext.Provider value={{ src, setSrc, playing, play, pause, togglePlay }}>
      {children}
    </AudioContext.Provider>
  );
}

export const useAudio = () => useContext(AudioContext);
