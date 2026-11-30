import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Calendar, Check, ChevronLeft, ChevronRight, Eye, FileText, Heart, MessageCircle, Share2 } from 'lucide-react';
import CanvasReader, { READER_PRESETS } from '../../components/CanvasReader';
import { SmoothCollapse } from '../../components/SmoothMotion';
import { useAuth } from '../../contexts/AuthContext';
import { useWebSettings } from '../../contexts/WebSettingsContext';
import { workerApi } from '../../services/api';
import { clearStoryCache, fetchChapterContent, fetchCustomerAccess, fetchStoryDetail } from '../../services/storyService';
import { recordCalendarRead } from '../../utils/calendarReads';

function splitShortSegments(paragraphs, maxLen = 160) {
  const out = [];
  paragraphs.forEach((p) => {
    const clean = String(p || '').trim();
    if (!clean) return;
    if (clean.length <= maxLen) {
      out.push(clean);
      return;
    }
    const parts = clean.split(/(?<=[.!?…;])\s+/);
    let buf = '';
    parts.forEach((part) => {
      if ((buf + ' ' + part).trim().length <= maxLen) {
        buf = (buf + ' ' + part).trim();
      } else {
        if (buf) out.push(buf);
        if (part.length <= maxLen) {
          buf = part;
        } else {
          for (let i = 0; i < part.length; i += maxLen) {
            out.push(part.slice(i, i + maxLen));
          }
          buf = '';
        }
      }
    });
    if (buf) out.push(buf);
  });
  return out;
}

export default function ChapterReadPage() {
  const { storyId, chapterId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { customer, refreshWallet } = useAuth();
  const { settings: webSettings, updateSettings: updateWebSettings } = useWebSettings();
  const preset = webSettings?.readerTheme || 'blue';
  const fontSize = Number(webSettings?.readerSize) || 18;
  const lineHeight = Number(webSettings?.readerLine) || 1.9;
  const fontFamily = webSettings?.readerFont || 'Be Vietnam Pro, sans-serif';
  const setPreset = (v) => updateWebSettings({ readerTheme: v });
  const setFontSize = (v) => updateWebSettings({ readerSize: v });
  const setLineHeight = (v) => updateWebSettings({ readerLine: v });
  const setFontFamily = (v) => updateWebSettings({ readerFont: v });
  const [autoNext, setAutoNext] = useState(() => {
    try {
      return localStorage.getItem('MEOW_READER_AUTO_NEXT') === '1';
    } catch {
      return false;
    }
  });
  const [autoNextConfirmOpen, setAutoNextConfirmOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [showTts, setShowTts] = useState(false);
  const [ttsRate, setTtsRate] = useState(1);
  const [ttsState, setTtsState] = useState('idle');
  const [ttsIdx, setTtsIdx] = useState(0);
  const [ttsTotal, setTtsTotal] = useState(0);
  const [tabHidden, setTabHidden] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [copiedShare, setCopiedShare] = useState(false);

  const [chapter, setChapter] = useState({ title: `Chương ${chapterId}`, paragraphs: ['Đang tải nội dung chương...'] });
  const [storyDetail, setStoryDetail] = useState(null);
  const [staffRole, setStaffRole] = useState('');
  const [unlocked, setUnlocked] = useState(true);
  const [unpublishedChap, setUnpublishedChap] = useState(false);
  const [chapPrice, setChapPrice] = useState(0);
  const [buyBusy, setBuyBusy] = useState(false);
  const [buyMsg, setBuyMsg] = useState('');

  const [communityLikes, setCommunityLikes] = useState({ count: 0, liked: false });
  const [communityThreads, setCommunityThreads] = useState({});
  const [activeParaKey, setActiveParaKey] = useState(null);
  const [paraDraft, setParaDraft] = useState('');
  const [paraReplyTo, setParaReplyTo] = useState(null);
  const [chapterDraft, setChapterDraft] = useState('');
  const [chapterReplyTo, setChapterReplyTo] = useState(null);
  const [commBusy, setCommBusy] = useState(false);
  const [commMsg, setCommMsg] = useState('');

  const viewedRef = useRef('');
  const ttsStoppedRef = useRef(false);
  const ttsSegmentsRef = useRef([]);
  const countdownDoneRef = useRef(false);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    const onKey = (e) => {
      const k = String(e.key || '').toLowerCase();
      if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && ['u', 's', 'p', 'c'].includes(k)) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k))
      ) {
        e.preventDefault();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    return () => {
      ttsStoppedRef.current = true;
      window.speechSynthesis?.cancel();
    };
  }, [storyId, chapterId]);

  useEffect(() => {
    let active = true;
    setBuyMsg('');
    setCountdown(0);
    countdownDoneRef.current = false;
    setTtsState('idle');
    setTtsIdx(0);
    setTtsTotal(0);
    setActiveParaKey(null);
    setParaDraft('');
    setParaReplyTo(null);
    setChapterDraft('');
    setChapterReplyTo(null);
    setCommMsg('');
    ttsStoppedRef.current = true;
    window.speechSynthesis?.cancel();

    Promise.all([
      fetchStoryDetail(storyId).catch(() => null),
      customer?.id ? fetchCustomerAccess(customer.id).catch(() => null) : Promise.resolve(null),
      workerApi.getChapterCommunity(storyId, chapterId, customer?.id).catch(() => null),
    ]).then(([detail, access, comm]) => {
      if (!active) return;
      setStoryDetail(detail);
      setStaffRole(access?.staffRole || '');
      if (comm?.ok) {
        setCommunityLikes({ count: Number(comm.likesCount) || 0, liked: Boolean(comm.liked) });
        setCommunityThreads(comm.threads || {});
      } else {
        setCommunityLikes({ count: 0, liked: false });
        setCommunityThreads({});
      }

      const currentChap = detail?.chapters?.find((c) => String(c.id) === String(chapterId));
      const price = Number(currentChap?.price || 0);
      const reqPts = Number(currentChap?.requiredPoints || 0);
      const isUnpublished = Boolean(currentChap?.vip) && price <= 0 && reqPts <= 0;
      setChapPrice(price);
      setUnpublishedChap(isUnpublished);

      const isStaff =
        Boolean(access?.staffRole) || (Boolean(customer?.id) && detail?.uploaderId === customer.id);
      const hasFull = Boolean(access?.books?.[storyId] || access?.purchases?.[`full_${storyId}`]);
      const hasChap = Boolean(access?.chapterVip?.[storyId]?.[chapterId] || access?.purchases?.[`chap_${storyId}_${chapterId}`]);
      const hasPoints = reqPts > 0 && (access?.earnedPoints || 0) >= reqPts;
      const isFree = !(currentChap?.vip && (price > 0 || reqPts > 0 || isUnpublished));
      const canRead = isUnpublished ? isStaff : isStaff || hasFull || hasChap || hasPoints || isFree;
      setUnlocked(canRead);

      if (canRead) {
        fetchChapterContent(storyId, chapterId, customer?.id)
          .then((data) => {
            if (active) setChapter(data);
          })
          .catch(() => {
            if (active) setChapter({ id: chapterId, title: currentChap?.title || '', content: '', paragraphs: [] });
          });
      }
    });

    return () => {
      active = false;
    };
  }, [storyId, chapterId, customer?.id]);

  const paraParam = searchParams.get('para');
  useEffect(() => {
    if (unlocked && paraParam !== null && /^\d+$/.test(paraParam)) {
      setActiveParaKey(paraParam);
    }
  }, [unlocked, paraParam]);

  useEffect(() => {
    const viewKey = `${storyId}:${chapterId}:${customer?.id || 'guest'}`;
    if (!unlocked || !storyDetail || viewedRef.current === viewKey) return;
    viewedRef.current = viewKey;
    const chapTitle = chapter.title || `Chương ${chapterId}`;
    workerApi
      .recordView({
        storyId,
        chapterId,
        storyTitle: storyDetail.title || storyId,
        chapterTitle: chapTitle,
        customerId: customer?.id || '',
      })
      .catch(() => {});
    if (customer?.id) {
      recordCalendarRead({
        customerId: customer.id,
        storyId,
        chapterId,
        storyTitle: storyDetail.title || storyId,
        chapterTitle: chapTitle,
      });
    }
  }, [unlocked, storyDetail, storyId, chapterId, customer?.id, chapter.title]);

  const chapters = storyDetail?.chapters || [];
  const sortedChapters = [...chapters].sort((a, b) => Number(a.id) - Number(b.id));
  const curIdx = sortedChapters.findIndex((c) => String(c.id) === String(chapterId));
  const curChapMeta = curIdx >= 0 ? sortedChapters[curIdx] : null;
  const prevChap = curIdx > 0 ? sortedChapters[curIdx - 1] : null;
  const nextChap = curIdx >= 0 && curIdx < sortedChapters.length - 1 ? sortedChapters[curIdx + 1] : null;

  const displayWordCount =
    Number(chapter.wordCount || curChapMeta?.wordCount || 0) ||
    (Array.isArray(chapter.paragraphs)
      ? chapter.paragraphs
          .filter((p) => typeof p === 'string' && !p.startsWith('__MEOW_IMG__:'))
          .join(' ')
          .trim()
          .split(/\s+/)
          .filter(Boolean).length
      : 0);
  const displayViews = Number(chapter.views ?? curChapMeta?.views ?? 0) || 0;
  const displayDate = Number(chapter.updatedAt || curChapMeta?.updatedAt || 0) || 0;
  const totalChapterComments = (communityThreads.chapter || []).length;

  useEffect(() => {
    if (!autoNext || !nextChap || !unlocked) {
      setCountdown(0);
      return;
    }
    const onScroll = () => {
      if (countdownDoneRef.current || countdown > 0) return;
      const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120;
      if (nearBottom) {
        countdownDoneRef.current = true;
        setCountdown(3);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [autoNext, nextChap, unlocked, countdown]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => {
      if (countdown === 1) {
        setCountdown(0);
        if (nextChap) navigate(`/read/${storyId}/${nextChap.id}`);
      } else {
        setCountdown((c) => c - 1);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [countdown, nextChap, navigate, storyId]);

  const startTts = (fromIdx = 0) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    ttsStoppedRef.current = false;
    const segments = splitShortSegments([chapter.title, ...chapter.paragraphs], 160);
    if (segments.length === 0) return;
    ttsSegmentsRef.current = segments;
    setTtsTotal(segments.length);

    const voices = window.speechSynthesis.getVoices();
    const viVoice = voices.find((v) => String(v.lang).toLowerCase().includes('vi'));
    let idx = Math.max(0, Math.min(segments.length - 1, Number(fromIdx) || 0));

    const speakNext = () => {
      if (ttsStoppedRef.current || idx >= segments.length) {
        setTtsState('idle');
        setTtsIdx(0);
        return;
      }
      setTtsIdx(idx);
      const u = new SpeechSynthesisUtterance(segments[idx]);
      u.lang = 'vi-VN';
      if (viVoice) u.voice = viVoice;
      u.rate = ttsRate;
      u.onend = () => {
        idx++;
        speakNext();
      };
      u.onerror = () => setTtsState('idle');
      window.speechSynthesis.speak(u);
    };

    setTtsState('playing');
    speakNext();
  };

  const pauseOrResumeTts = () => {
    const ss = window.speechSynthesis;
    if (!ss) return;
    if (ttsState === 'playing') {
      ss.pause();
      setTtsState('paused');
    } else if (ttsState === 'paused') {
      ss.resume();
      setTtsState('playing');
    }
  };

  const stopTts = () => {
    ttsStoppedRef.current = true;
    window.speechSynthesis?.cancel();
    setTtsState('idle');
    setTtsIdx(0);
  };

  const handleToggleChapterLike = async () => {
    if (!customer?.id) {
      setCommMsg('Vui lòng đăng nhập để thích chương nha ♡');
      return;
    }
    try {
      const res = await workerApi.toggleChapterLike(storyId, chapterId, customer.id);
      setCommunityLikes({ count: Number(res.likesCount) || 0, liked: Boolean(res.liked) });
    } catch (e) {
      setCommMsg(e?.message || 'Chưa cập nhật được lượt thích.');
    }
  };

  const handleSendCommunityComment = async (paraKey, textVal, replyObj, resetFn) => {
    if (!customer?.id) {
      setCommMsg('Vui lòng đăng nhập để bình luận nha ♡');
      return;
    }
    const clean = String(textVal || '').trim();
    if (!clean) return;
    setCommBusy(true);
    setCommMsg('');
    try {
      const res = await workerApi.postChapterComment({
        storyId,
        chapterId,
        paraKey,
        text: clean,
        replyTo: replyObj?.id || '',
        customerId: customer.id,
        author: customer.name || customer.id,
      });
      if (res?.item) {
        setCommunityThreads((prev) => ({
          ...prev,
          [paraKey]: [...(prev[paraKey] || []), res.item],
        }));
      }
      resetFn?.();
      clearStoryCache('recent_comments');
    } catch (e) {
      setCommMsg(e?.message || 'Chưa gửi được bình luận.');
    } finally {
      setCommBusy(false);
    }
  };

  const handleDeleteCommunityComment = async (paraKey, item) => {
    const commentId = typeof item === 'object' ? item.id : item;
    const rawThreadKey = typeof item === 'object' ? item.rawThreadKey || paraKey : paraKey;
    if (!customer?.id && !staffRole) return;
    setCommMsg('');
    try {
      await workerApi.deleteChapterComment({
        storyId,
        chapterId,
        paraKey,
        rawThreadKey,
        commentId,
        customerId: customer?.id || '',
      });
      setCommunityThreads((prev) => ({
        ...prev,
        [paraKey]: (prev[paraKey] || []).filter((entry) => entry.id !== commentId),
      }));
      clearStoryCache('recent_comments');
    } catch (e) {
      setCommMsg(e?.message || 'Không xóa được bình luận.');
    }
  };

  const handleShareChapter = () => {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1500);
  };

  const toggleAutoNext = (checked) => {
    if (checked) {
      setAutoNextConfirmOpen(true);
      return;
    }
    setAutoNext(false);
    setCountdown(0);
    try {
      localStorage.removeItem('MEOW_READER_AUTO_NEXT');
    } catch {}
  };

  const confirmEnableAutoNext = () => {
    setAutoNextConfirmOpen(false);
    setAutoNext(true);
    countdownDoneRef.current = false;
    try {
      localStorage.setItem('MEOW_READER_AUTO_NEXT', '1');
    } catch {}
  };

  const handleUnlockChapter = async () => {
    if (!customer?.id) {
      setBuyMsg('Vui lòng đăng nhập tài khoản khách để mở khóa chương.');
      return;
    }
    setBuyBusy(true);
    setBuyMsg('');
    try {
      await workerApi.purchaseStory({
        customerId: customer.id,
        storyId,
        type: 'chapter',
        chapterId,
      });
      setUnlocked(true);
      clearStoryCache(`chap_${storyId}_${chapterId}`);
      clearStoryCache(`wallet_extra_${customer.id}`);
      const unlockedChap = await fetchChapterContent(storyId, chapterId, customer.id).catch(() => null);
      if (unlockedChap) setChapter(unlockedChap);
      await refreshWallet(customer.id);
    } catch (e) {
      setBuyMsg(e.message || 'Mở khóa chương thất bại.');
    } finally {
      setBuyBusy(false);
    }
  };

  const activeTheme = READER_PRESETS[preset] || READER_PRESETS.blue;

  const resetReaderSettings = () => {
    updateWebSettings({
      readerTheme: 'blue',
      readerSize: 18,
      readerLine: 1.9,
      readerFont: 'Be Vietnam Pro, sans-serif',
    });
    setAutoNext(false);
    try {
      localStorage.removeItem('MEOW_READER_AUTO_NEXT');
    } catch {}
  };

  const paragraphCounts = Object.fromEntries(
    Object.entries(communityThreads || {})
      .filter(([k]) => k !== 'chapter')
      .map(([k, list]) => [k, Array.isArray(list) ? list.length : 0])
  );

  const renderThreadTree = (paraKey, items = [], onPickReply) => {
    if (!items.length) {
      return <div className="py-3 text-center text-[11px] opacity-70">Chưa có bình luận. Hãy mở đầu cuộc trò chuyện nha ♡</div>;
    }
    const byId = Object.fromEntries(items.map((x) => [x.id, x]));
    const children = new Map();
    items.forEach((it) => {
      if (it.replyTo && byId[it.replyTo]) {
        if (!children.has(it.replyTo)) children.set(it.replyTo, []);
        children.get(it.replyTo).push(it);
      }
    });
    const roots = items.filter((it) => !it.replyTo || !byId[it.replyTo]);
    const renderNode = (it, depth = 0, seen = new Set()) => {
      if (seen.has(it.id)) return null;
      const nextSeen = new Set(seen);
      nextSeen.add(it.id);
      const canDel = Boolean(staffRole || (customer?.id && String(it.uid) === String(customer.id)));
      const childNodes = children.get(it.id) || [];
      return (
        <div key={it.id} className={depth > 0 ? 'mt-1.5 border-l-2 border-rimuru-300 pl-2.5 dark:border-rimuru-700' : 'rounded-btn border border-rimuru-200 bg-rimuru-50/75 p-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/40'}>
          <div className="flex items-start gap-2">
            <div className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full bg-rimuru-200 text-[11px] dark:bg-rimuru-700">
              {it.avatar ? <img src={it.avatar} alt={it.name} className="h-full w-full object-cover" /> : '🐱'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold text-rimuru-600 dark:text-rimuru-300">{it.name}</span>
                {it.at > 0 && (
                  <span className="text-[10px] opacity-60">
                    {new Date(it.at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
              <div className="mt-0.5 whitespace-pre-line break-words text-xs opacity-90">{it.text}</div>
              <div className="mt-1 flex items-center gap-2.5 text-[10px] opacity-75">
                <button type="button" onClick={() => onPickReply?.(it)} className="font-semibold hover:text-rimuru-500">
                  ↩ Trả lời
                </button>
                {canDel && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCommunityComment(paraKey, it)}
                    className="font-semibold text-rose-500 hover:underline"
                  >
                    Xóa
                  </button>
                )}
              </div>
            </div>
          </div>
          {childNodes.length > 0 && (
            <div className="mt-2 space-y-1.5">{childNodes.map((ch) => renderNode(ch, depth + 1, nextSeen))}</div>
          )}
        </div>
      );
    };
    return <div className="space-y-2">{roots.map((r) => renderNode(r, 0))}</div>;
  };

  return (
    <div
      className="relative -mx-3 -my-4 min-h-[calc(100vh-56px)] select-none space-y-4 px-4 py-5 pb-24 transition-colors duration-200 sm:-mx-6 sm:space-y-5 sm:px-6 lg:-mx-10 lg:px-10"
      style={{ backgroundColor: activeTheme.bg, color: activeTheme.text }}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
    >
      {tabHidden && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rimuru-900/95 text-center text-sm font-bold text-white">
          Mini Meow đang bảo vệ màn hình
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-card border border-rimuru-200 bg-white/90 p-3.5 text-rimuru-800 backdrop-blur sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900/90 dark:text-rimuru-100">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold">
          <Link to="/" className="text-rimuru-600 hover:underline dark:text-rimuru-400">Trang chủ</Link>
          <span className="opacity-45">/</span>
          <Link to={`/story/${storyId}`} className="truncate text-rimuru-600 hover:underline dark:text-rimuru-400">
            {storyDetail?.title || storyId}
          </Link>
          <span className="opacity-45">/</span>
          <span className="truncate">{chapter.title}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleShareChapter}
            className="inline-flex items-center gap-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/60"
          >
            {copiedShare ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Đã chép link</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                <span>Chia sẻ</span>
              </>
            )}
          </button>
          <button type="button" onClick={() => setShowSettings((v) => !v)} className="rounded-btn bg-rimuru-500 px-3 py-1.5 font-semibold text-white">
            Aa Cài đặt đọc
          </button>
        </div>
      </div>

      <SmoothCollapse open={showSettings}>
        <div className="min-w-0 space-y-3 rounded-card border border-rimuru-200 bg-white p-3.5 text-xs text-rimuru-800 sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
          <div className="flex items-center justify-between gap-2 border-b border-rimuru-100 pb-2 dark:border-rimuru-800">
            <strong className="text-xs font-bold">Cài đặt đọc truyện</strong>
            <button type="button" onClick={resetReaderSettings} className="rounded-btn border border-rimuru-200 px-2.5 py-1 text-[11px] font-semibold text-rimuru-600 hover:border-rimuru-400 dark:border-rimuru-700 dark:text-rimuru-300">
              Mặc định
            </button>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <div className="mb-1.5 font-semibold">Font chữ</div>
              <select
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                className="min-h-[38px] w-full min-w-0 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 dark:border-rimuru-800 dark:bg-rimuru-800"
              >
                <option value="Be Vietnam Pro, sans-serif">Be Vietnam Pro</option>
                <option value="Arial, sans-serif">Arial</option>
                <option value="Georgia, serif">Georgia</option>
                <option value="Times New Roman, serif">Times New Roman</option>
                <option value="Verdana, sans-serif">Verdana</option>
                <option value="Comfortaa, sans-serif">Comfortaa</option>
              </select>
            </div>
            <div className="min-w-0">
              <div className="mb-1.5 flex items-center justify-between font-semibold">
                <span>Cỡ chữ</span>
                <span className="text-rimuru-600 dark:text-rimuru-300">{fontSize}px</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFontSize(Math.max(14, fontSize - 1))}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 font-bold dark:border-rimuru-700 dark:bg-rimuru-800"
                >
                  A-
                </button>
                <input type="range" min="14" max="32" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="min-w-0 flex-1" />
                <button
                  type="button"
                  onClick={() => setFontSize(Math.min(32, fontSize + 1))}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 font-bold dark:border-rimuru-700 dark:bg-rimuru-800"
                >
                  A+
                </button>
              </div>
            </div>
            <div className="min-w-0">
              <div className="mb-1.5 flex items-center justify-between font-semibold">
                <span>Cách dòng</span>
                <span className="text-rimuru-600 dark:text-rimuru-300">{lineHeight}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLineHeight(Math.max(1.4, Number((lineHeight - 0.1).toFixed(1))))}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 font-bold dark:border-rimuru-700 dark:bg-rimuru-800"
                >
                  −
                </button>
                <input type="range" min="1.4" max="2.8" step="0.1" value={lineHeight} onChange={(e) => setLineHeight(Number(e.target.value))} className="min-w-0 flex-1" />
                <button
                  type="button"
                  onClick={() => setLineHeight(Math.min(2.8, Number((lineHeight + 0.1).toFixed(1))))}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 font-bold dark:border-rimuru-700 dark:bg-rimuru-800"
                >
                  +
                </button>
              </div>
            </div>
            <div className="min-w-0 sm:col-span-2 lg:col-span-1">
              <div className="mb-1.5 font-semibold">Tự động</div>
              <label className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-2 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                <input type="checkbox" checked={autoNext} onChange={(e) => toggleAutoNext(e.target.checked)} className="shrink-0" />
                <span className="leading-snug">Tự chuyển chương cuối trang (3s)</span>
              </label>
            </div>
          </div>
          <div className="min-w-0">
            <div className="mb-1.5 font-semibold">Màu trang đọc</div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {Object.entries(READER_PRESETS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPreset(key)}
                  style={{ backgroundColor: item.bg, color: item.text }}
                  className={`min-w-0 truncate rounded-btn border px-2 py-2 text-[11px] font-semibold ${
                    preset === key ? 'border-rimuru-500 ring-2 ring-rimuru-500' : 'border-rimuru-200 dark:border-rimuru-700'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SmoothCollapse>

      {unlocked ? (
        <div className="relative">
          <header className="mx-auto max-w-5xl space-y-2 border-b border-current/10 px-2 pb-4 pt-2 text-center sm:px-6 sm:pb-5 sm:pt-3">
            <Link
              to={`/story/${storyId}`}
              className="block text-xs font-medium italic opacity-75 hover:underline sm:text-sm"
            >
              {storyDetail?.title || storyId}
            </Link>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              {chapter.title}
            </h1>
            <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 pt-0.5 text-[11px] font-medium opacity-70 sm:text-xs">
              {displayWordCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5 opacity-80" />
                  <span>{displayWordCount.toLocaleString('vi-VN')} chữ</span>
                </span>
              )}
              {displayDate > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 opacity-80" />
                  <span>
                    {new Date(displayDate).toLocaleDateString('vi-VN', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    })}
                  </span>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5 opacity-80" />
                <span>{displayViews.toLocaleString('vi-VN')} lượt xem</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Heart className="h-3.5 w-3.5 opacity-80" />
                <span>{communityLikes.count.toLocaleString('vi-VN')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="h-3.5 w-3.5 opacity-80" />
                <span>{totalChapterComments.toLocaleString('vi-VN')}</span>
              </span>
            </div>
          </header>
          <CanvasReader
            preset={preset}
            fontSize={fontSize}
            lineHeight={lineHeight}
            fontFamily={fontFamily}
            paragraphs={chapter.paragraphs}
            paragraphCounts={paragraphCounts}
            onOpenParagraphComment={(pIdx) => {
              setActiveParaKey(pIdx);
              setParaDraft('');
              setParaReplyTo(null);
            }}
          />
        </div>
      ) : unpublishedChap ? (
        <div className="rounded-card border border-rimuru-200 bg-white p-8 text-center text-xs text-rimuru-800 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
          <div className="mx-auto max-w-md space-y-3">
            <div className="text-base font-bold text-amber-600 dark:text-amber-400">Chương chưa xuất bản</div>
            <p className="opacity-80">
              Chương này hiện đang ở chế độ nháp / chưa xuất bản. Vui lòng quay lại sau nhé!
            </p>
            <Link
              to={`/story/${storyId}`}
              className="inline-block rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white hover:bg-rimuru-600"
            >
              Quay về trang truyện
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-card border border-rimuru-200 bg-white p-8 text-center text-xs text-rimuru-800 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
          <div className="mx-auto max-w-md space-y-3">
            <div className="text-base font-bold text-rimuru-600 dark:text-rimuru-400">Chương VIP đang khóa</div>
            <p className="opacity-80">
              Mở khóa chương này với giá <strong>{chapPrice.toLocaleString('vi-VN')}đ</strong> để đọc ngay.
            </p>
            {buyMsg && (
              <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-2 font-semibold dark:border-rimuru-800 dark:bg-rimuru-800/40">
                {buyMsg}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={buyBusy}
                onClick={handleUnlockChapter}
                className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50"
              >
                {buyBusy ? 'Đang mở khóa...' : `Mở khóa (${chapPrice.toLocaleString('vi-VN')}đ)`}
              </button>
              <Link
                to={`/story/${storyId}`}
                className="rounded-btn border border-rimuru-200 px-4 py-2 font-semibold hover:border-rimuru-500 dark:border-rimuru-800"
              >
                Xem mua full bộ
              </Link>
            </div>
          </div>
        </div>
      )}

      {countdown > 0 && nextChap && (
        <div className="flex items-center justify-center gap-3 rounded-card border border-rimuru-400 bg-white/95 p-3 text-xs font-semibold text-rimuru-800 shadow dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-100">
          <span>Tự chuyển sang <strong>{nextChap.title}</strong> sau {countdown} giây...</span>
          <button type="button" onClick={() => setCountdown(0)} className="rounded-btn border border-rimuru-300 px-2.5 py-1 dark:border-rimuru-700">
            Hủy
          </button>
        </div>
      )}

      <SmoothCollapse open={showTts}>
        <div className="rounded-card border border-rimuru-200 bg-white p-4 text-xs text-rimuru-800 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <strong className="font-bold">Meow kể chuyện (Audio vi-VN)</strong>
            <select
              value={ttsRate}
              onChange={(e) => setTtsRate(Number(e.target.value))}
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 dark:border-rimuru-700 dark:bg-rimuru-800"
            >
              <option value="0.75">Tốc độ 0.75x</option>
              <option value="1">Tốc độ 1.0x</option>
              <option value="1.25">Tốc độ 1.25x</option>
              <option value="1.5">Tốc độ 1.5x</option>
              <option value="2">Tốc độ 2.0x</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => startTts(0)} className="rounded-btn bg-rimuru-500 px-3 py-1.5 font-semibold text-white">
              {ttsState === 'playing' ? 'Đọc lại từ đầu' : 'Bắt đầu nghe'}
            </button>
            <button
              type="button"
              disabled={ttsState === 'idle'}
              onClick={pauseOrResumeTts}
              className="rounded-btn border border-rimuru-200 px-3 py-1.5 disabled:opacity-45 dark:border-rimuru-800"
            >
              {ttsState === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}
            </button>
            <button type="button" onClick={stopTts} className="rounded-btn border border-rimuru-200 px-3 py-1.5 dark:border-rimuru-800">
              Dừng
            </button>
          </div>
          {ttsTotal > 0 && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] opacity-75">
                <span>Tiến độ đọc</span>
                <span>Đoạn {Math.min(ttsIdx + 1, ttsTotal)} / {ttsTotal}</span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, ttsTotal - 1)}
                value={Math.min(ttsIdx, Math.max(0, ttsTotal - 1))}
                onChange={(e) => startTts(Number(e.target.value))}
                className="w-full cursor-pointer"
                aria-label="Tua tiến độ đọc"
              />
            </div>
          )}
        </div>
      </SmoothCollapse>

      <SmoothCollapse open={showChapters}>
        <div className="rounded-card border border-rimuru-200 bg-white p-4 text-xs text-rimuru-800 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
          <div className="mb-2 flex items-center justify-between">
            <strong>Chọn nhanh chương · {sortedChapters.length}</strong>
            <button type="button" onClick={() => setShowChapters(false)} className="rounded-btn border border-rimuru-200 px-2 py-0.5 dark:border-rimuru-700">Đóng</button>
          </div>
          <div className="grid max-h-64 gap-1.5 overflow-y-auto pb-1.5 sm:grid-cols-2">
            {sortedChapters.map((c) => (
              <Link
                key={c.id}
                to={`/read/${storyId}/${c.id}`}
                onClick={() => setShowChapters(false)}
                className={`flex items-center justify-between rounded-btn border px-2.5 py-1.5 ${
                  String(c.id) === String(chapterId)
                    ? 'border-rimuru-500 bg-rimuru-500 text-white'
                    : 'border-rimuru-200 hover:border-rimuru-500 dark:border-rimuru-800'
                }`}
              >
                <span className="truncate">{c.title}</span>
                {c.vip && (
                  <span className="ml-2 shrink-0 text-[10px] opacity-80">
                    {c.price > 0
                      ? `${c.price.toLocaleString('vi-VN')}đ`
                      : Number(c.requiredPoints || 0) > 0
                        ? `${c.requiredPoints} điểm`
                        : 'Chưa XB'}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </div>
      </SmoothCollapse>

      {unlocked && (
        <section className="space-y-3.5 rounded-card border border-rimuru-200 bg-white p-4 text-xs text-rimuru-800 sm:p-5 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-sm text-rimuru-600 dark:text-rimuru-300">💗 Cảm nhận về chương này</strong>
              <div className="text-[11px] opacity-70">Bấm biểu tượng 💬 cạnh mỗi đoạn để bình luận riêng từng đoạn</div>
            </div>
            <button
              type="button"
              onClick={handleToggleChapterLike}
              className={`inline-flex items-center gap-1.5 rounded-btn border px-3 py-1.5 font-bold transition ${
                communityLikes.liked
                  ? 'border-rose-500 bg-rose-500 text-white'
                  : 'border-rimuru-200 bg-rimuru-50 text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-100'
              }`}
            >
              <Heart className="h-3.5 w-3.5" fill={communityLikes.liked ? 'currentColor' : 'none'} strokeWidth={2} />
              <span>{communityLikes.liked ? 'Đã thích' : 'Thích chương'} · {communityLikes.count}</span>
            </button>
          </div>

          {commMsg && (
            <div className="rounded-btn bg-rimuru-100 px-3 py-1.5 font-semibold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
              {commMsg}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto pr-1">
            {renderThreadTree('chapter', communityThreads.chapter || [], (item) => {
              setChapterReplyTo(item);
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendCommunityComment('chapter', chapterDraft, chapterReplyTo, () => {
                setChapterDraft('');
                setChapterReplyTo(null);
              });
            }}
            className="space-y-1.5 border-t border-rimuru-200 pt-2.5 dark:border-rimuru-800"
          >
            {chapterReplyTo && (
              <div className="flex items-center justify-between rounded-btn bg-rimuru-100 px-2.5 py-1 text-[11px] dark:bg-rimuru-800">
                <span className="truncate">Đang trả lời <strong>{chapterReplyTo.name}</strong></span>
                <button type="button" onClick={() => setChapterReplyTo(null)} className="font-bold">✕</button>
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={chapterDraft}
                onChange={(e) => setChapterDraft(e.target.value)}
                maxLength={1000}
                placeholder={customer?.id ? 'Viết bình luận về chương này...' : 'Đăng nhập để bình luận chương...'}
                className="flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
              />
              <button
                type="submit"
                disabled={commBusy || !chapterDraft.trim()}
                className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50"
              >
                Gửi
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-card border border-rimuru-200 bg-white/90 p-3.5 text-xs font-semibold text-rimuru-800 backdrop-blur sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900/90 dark:text-rimuru-100">
        <Link to={`/story/${storyId}`} className="rounded-btn border border-rimuru-200 px-3 py-1.5 dark:border-rimuru-800">Về truyện</Link>
        <button type="button" onClick={() => setShowChapters((v) => !v)} className="rounded-btn border border-rimuru-200 px-3 py-1.5 dark:border-rimuru-800">Chương</button>
        <button
          type="button"
          disabled={!prevChap}
          onClick={() => prevChap && navigate(`/read/${storyId}/${prevChap.id}`)}
          className="rounded-btn border border-rimuru-200 px-3 py-1.5 disabled:opacity-40 dark:border-rimuru-800"
        >
          Chương trước
        </button>
        <button type="button" onClick={() => setShowTts((v) => !v)} className="rounded-btn bg-rimuru-500 px-3 py-1.5 text-white">Nghe audio</button>
        <button
          type="button"
          disabled={!nextChap}
          onClick={() => nextChap && navigate(`/read/${storyId}/${nextChap.id}`)}
          className="rounded-btn border border-rimuru-200 px-3 py-1.5 disabled:opacity-40 dark:border-rimuru-800"
        >
          Chương sau
        </button>
      </div>

      {/* Nút chuyển chương trước/sau lơ lửng cùng hàng nút nhạc */}
      <div className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-[56px] z-20 flex items-center gap-1.5 sm:bottom-4 sm:left-[64px]">
        <button
          type="button"
          disabled={!prevChap}
          onClick={() => prevChap && navigate(`/read/${storyId}/${prevChap.id}`)}
          title={prevChap ? `Chương trước: ${prevChap.title}` : 'Không có chương trước'}
          aria-label="Chương trước"
          className="grid h-9 w-9 place-items-center rounded-full border border-rimuru-200/90 bg-white/90 text-rimuru-700 shadow-md backdrop-blur transition hover:border-rimuru-500 hover:bg-rimuru-500 hover:text-white disabled:pointer-events-none disabled:opacity-35 sm:h-10 sm:w-10 dark:border-rimuru-700 dark:bg-rimuru-900/90 dark:text-rimuru-200"
        >
          <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>
        <button
          type="button"
          disabled={!nextChap}
          onClick={() => nextChap && navigate(`/read/${storyId}/${nextChap.id}`)}
          title={nextChap ? `Chương sau: ${nextChap.title}` : 'Đã đến chương cuối'}
          aria-label="Chương sau"
          className="grid h-9 w-9 place-items-center rounded-full border border-rimuru-200/90 bg-white/90 text-rimuru-700 shadow-md backdrop-blur transition hover:border-rimuru-500 hover:bg-rimuru-500 hover:text-white disabled:pointer-events-none disabled:opacity-35 sm:h-10 sm:w-10 dark:border-rimuru-700 dark:bg-rimuru-900/90 dark:text-rimuru-200"
        >
          <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>
      </div>

      {activeParaKey !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[1px]"
            onClick={() => setActiveParaKey(null)}
          >
            <div
              className="animate-rm-modal flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white text-xs text-rimuru-800 shadow-2xl dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-rimuru-200 px-4 py-3 dark:border-rimuru-800">
                <strong className="text-sm text-rimuru-600 dark:text-rimuru-300">
                  💬 Bình luận đoạn {Number(activeParaKey) + 1}
                </strong>
                <button
                  type="button"
                  onClick={() => setActiveParaKey(null)}
                  className="rounded-btn border border-rimuru-200 px-2.5 py-1 dark:border-rimuru-800"
                >
                  Đóng
                </button>
              </div>
              {chapter.paragraphs[Number(activeParaKey)] && (
                <div className="border-b border-rimuru-100 bg-rimuru-50/70 px-4 py-2 text-[11px] italic opacity-80 dark:border-rimuru-800 dark:bg-rimuru-800/30">
                  “{chapter.paragraphs[Number(activeParaKey)].slice(0, 120)}
                  {chapter.paragraphs[Number(activeParaKey)].length > 120 ? '…' : ''}”
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {renderThreadTree(activeParaKey, communityThreads[activeParaKey] || [], (item) => setParaReplyTo(item))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendCommunityComment(activeParaKey, paraDraft, paraReplyTo, () => {
                    setParaDraft('');
                    setParaReplyTo(null);
                  });
                }}
                className="space-y-1.5 border-t border-rimuru-200 p-3 dark:border-rimuru-800"
              >
                {paraReplyTo && (
                  <div className="flex items-center justify-between rounded-btn bg-rimuru-100 px-2.5 py-1 text-[11px] dark:bg-rimuru-800">
                    <span className="truncate">Trả lời <strong>{paraReplyTo.name}</strong></span>
                    <button type="button" onClick={() => setParaReplyTo(null)} className="font-bold">✕</button>
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    value={paraDraft}
                    onChange={(e) => setParaDraft(e.target.value)}
                    maxLength={1000}
                    placeholder={customer?.id ? 'Viết bình luận dễ thương...' : 'Đăng nhập để bình luận nha ♡'}
                    className="flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
                  />
                  <button
                    type="submit"
                    disabled={commBusy || !paraDraft.trim()}
                    className="rounded-btn bg-rimuru-500 px-3.5 py-1.5 font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50"
                  >
                    Gửi
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {autoNextConfirmOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]"
            onClick={() => setAutoNextConfirmOpen(false)}
          >
            <div
              className="animate-rm-modal w-full max-w-md space-y-3 rounded-card border border-rimuru-200 bg-white p-5 text-xs text-rimuru-800 shadow-2xl dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-center text-lg">🌸 📖 ✨</div>
              <h3 className="text-center text-base font-extrabold text-rimuru-600 dark:text-rimuru-300">
                Bật tự chuyển chương?
              </h3>
              <p className="leading-relaxed opacity-85">
                Khi đọc đến <strong>cuối chương</strong>, hệ thống sẽ đếm ngược 3 giây rồi tự mở sang chương kế tiếp.
              </p>
              <div className="rounded-btn border border-dashed border-rimuru-300 bg-rimuru-50 p-3 text-[11px] leading-relaxed dark:border-rimuru-700 dark:bg-rimuru-800/50">
                💗 <strong>Lưu ý chương VIP:</strong> Nếu chương tiếp theo là VIP chưa mở khóa, web sẽ dừng ở khung hỏi mua chương chứ không tự ý trừ tiền ví của bạn.
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAutoNextConfirmOpen(false)}
                  className="rounded-btn border border-rimuru-200 bg-rimuru-50 py-2 font-semibold dark:border-rimuru-700 dark:bg-rimuru-800"
                >
                  Để sau
                </button>
                <button
                  type="button"
                  onClick={confirmEnableAutoNext}
                  className="rounded-btn bg-rimuru-500 py-2 font-bold text-white hover:bg-rimuru-600"
                >
                  💖 Đồng ý bật
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
