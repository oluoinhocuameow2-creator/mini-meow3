import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Music, Pause, Play, Volume2, X } from 'lucide-react';
import { useAudio } from '../contexts/AudioContext';

const BGM_PROMPT_STORAGE_KEY = 'meow_bgm_prompted_v1';

export default function MusicPlayer({ gateReady = true }) {
  const { src, playing, play, pause, togglePlay } = useAudio();
  const [expanded, setExpanded] = useState(false);
  const [askFirstVisit, setAskFirstVisit] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!gateReady || !src) return;
    try {
      if (localStorage.getItem(BGM_PROMPT_STORAGE_KEY) !== null) return;
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      setAskFirstVisit(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [gateReady, src]);

  useEffect(() => {
    if (!expanded) return undefined;
    const onOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [expanded]);

  const dismissPrompt = async (enableMusic) => {
    try {
      localStorage.setItem(BGM_PROMPT_STORAGE_KEY, enableMusic ? '1' : '0');
    } catch {}
    setAskFirstVisit(false);
    if (enableMusic) {
      await play();
    } else {
      pause();
    }
  };

  return (
    <>
      {askFirstVisit && (
        <div
          role="dialog"
          aria-label="Hỏi bật nhạc nền"
          className="animate-rm-pop fixed bottom-16 left-3 right-3 z-30 max-w-xs rounded-[10px] border border-rimuru-200 bg-white/95 p-3.5 text-xs shadow-lg backdrop-blur sm:bottom-16 sm:left-4 sm:right-auto dark:border-rimuru-700 dark:bg-rimuru-900/95"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-btn bg-rimuru-100 text-rimuru-600 dark:bg-rimuru-800 dark:text-rimuru-300">
                <Music className="h-4 w-4" strokeWidth={2} />
              </span>
              <div className="min-w-0 font-bold text-rimuru-800 dark:text-rimuru-100">
                Bạn có muốn bật nhạc không?
              </div>
            </div>
            <button
              type="button"
              aria-label="Đóng gợi ý nhạc nền"
              onClick={() => dismissPrompt(false)}
              className="shrink-0 rounded-btn p-1 text-rimuru-500 hover:bg-rimuru-100 dark:text-rimuru-300 dark:hover:bg-rimuru-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => dismissPrompt(false)}
              className="min-h-[36px] rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1.5 font-semibold text-rimuru-700 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800/70 dark:text-rimuru-200"
            >
              Để sau
            </button>
            <button
              type="button"
              onClick={() => dismissPrompt(true)}
              className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-btn bg-rimuru-500 px-3 py-1.5 font-bold text-white hover:bg-rimuru-600"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Bật nhạc</span>
            </button>
          </div>
        </div>
      )}

      <div ref={rootRef} className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3 z-20 sm:bottom-4 sm:left-4">
        {expanded && (
          <div className="animate-rm-pop mb-2 w-56 max-w-[calc(100vw-24px)] rounded-[10px] border border-rimuru-200 bg-white/95 p-2.5 text-xs shadow-lg backdrop-blur dark:border-rimuru-700 dark:bg-rimuru-900/95">
            <div className="flex items-center justify-between gap-2 border-b border-rimuru-100 pb-2 dark:border-rimuru-800">
              <div className="flex min-w-0 items-center gap-1.5 font-bold text-rimuru-800 dark:text-rimuru-100">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-rimuru-500" />
                <span className="truncate">Nhạc nền</span>
              </div>
              <button
                type="button"
                aria-label="Thu gọn trình phát nhạc"
                onClick={() => setExpanded(false)}
                className="rounded-btn border border-rimuru-200 p-1 text-rimuru-600 hover:bg-rimuru-50 dark:border-rimuru-700 dark:text-rimuru-300 dark:hover:bg-rimuru-800"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[11px] opacity-75">
                {!src ? 'Chưa có nhạc nền' : playing ? 'Đang phát nhạc' : 'Đang tạm dừng'}
              </span>
              <button
                type="button"
                disabled={!src}
                onClick={togglePlay}
                className={`flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-btn px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-45 ${
                  playing
                    ? 'border border-rimuru-300 bg-rimuru-50 text-rimuru-700 hover:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-100'
                    : 'bg-rimuru-500 text-white hover:bg-rimuru-600'
                }`}
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{playing ? 'Tắt nhạc' : 'Bật nhạc'}</span>
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          aria-label={expanded ? 'Thu gọn nhạc nền' : 'Mở điều khiển nhạc nền'}
          title={!src ? 'Chưa có nhạc nền' : playing ? 'Đang phát nhạc (nhấn để mở)' : 'Nhạc nền (nhấn để mở)'}
          onClick={() => setExpanded((v) => !v)}
          className={`relative grid h-9 w-9 place-items-center rounded-full border shadow-md backdrop-blur transition-colors sm:h-10 sm:w-10 ${
            playing
              ? 'border-rimuru-500 bg-rimuru-500 text-white hover:bg-rimuru-600'
              : 'border-rimuru-200 bg-white/95 text-rimuru-600 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900/95 dark:text-rimuru-300'
          }`}
        >
          <Music className="h-4 w-4" strokeWidth={2} />
          {playing && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400 dark:border-rimuru-900" />
          )}
        </button>
      </div>
    </>
  );
}
