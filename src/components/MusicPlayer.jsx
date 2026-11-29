import { useAudio } from '../contexts/AudioContext';

export default function MusicPlayer() {
  const { src, playing, togglePlay } = useAudio();

  return (
    <button
      type="button"
      onClick={togglePlay}
      disabled={!src}
      title={src ? 'Bật hoặc tắt nhạc nền' : 'Chưa có nhạc nền'}
      className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-btn border border-rimuru-200 bg-white/95 px-3 py-2 text-xs font-semibold text-rimuru-800 shadow-sm backdrop-blur hover:border-rimuru-500 disabled:opacity-50 dark:border-rimuru-800 dark:bg-rimuru-900/95 dark:text-rimuru-100"
    >
      <svg className="h-4 w-4 text-rimuru-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
      <span>{playing ? 'Đang phát nhạc' : 'Nhạc nền'}</span>
    </button>
  );
}
