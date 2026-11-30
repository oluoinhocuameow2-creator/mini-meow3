import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { canSeeAuthor, clearStoryCache, fetchCustomerAccess, fetchHomeData, fetchRecentComments, getCachedSiteAssets, getCachedSync } from '../../services/storyService';
import MeowHomeCalendar from '../../components/MeowHomeCalendar';
import EditorModal from '../../components/EditorModal';
import { SmoothHeight } from '../../components/SmoothMotion';

function LazyCover({ src, alt }) {
  const boxRef = useRef(null);
  const imgRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || visible) return undefined;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  useEffect(() => {
    if (visible && imgRef.current?.complete && imgRef.current?.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [visible, src]);

  return (
    <div ref={boxRef} className="h-full w-full">
      {visible && src && (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          decoding="async"
          onLoad={() => setLoaded(true)}
          className={`h-full w-full object-cover transition-all duration-300 ease-out group-hover:scale-[1.03] ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}

function SectionTitle({ title, right }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="h-5 w-1 shrink-0 rounded-full bg-rimuru-500" aria-hidden="true" />
        <h2 className="truncate text-sm font-extrabold text-rimuru-700 sm:text-base dark:text-rimuru-300">
          {title}
        </h2>
      </div>
      {right}
    </div>
  );
}

function HorizontalStoryCard({ story, authorUnlocked }) {
  const isFull = story.status === 'FULL';
  return (
    <Link
      to={`/story/${story.id}`}
      className="group flex w-[138px] shrink-0 snap-start flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white p-2 transition hover:-translate-y-0.5 hover:border-rimuru-500 sm:w-[160px] dark:border-rimuru-800 dark:bg-rimuru-900"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-100 dark:border-rimuru-800 dark:bg-rimuru-800">
        {story.cover && <LazyCover src={story.cover} alt={story.title} />}
        <span
          className={`absolute left-1.5 top-1.5 rounded-tag px-1.5 py-0.5 text-[9px] font-bold text-white shadow ${
            isFull ? 'bg-rimuru-500' : 'bg-amber-500'
          }`}
        >
          {isFull ? 'FULL' : 'Đang ra'}
        </span>
      </div>
      <div className="mt-2 line-clamp-2 min-h-[2.1rem] text-[11px] font-extrabold uppercase leading-snug group-hover:text-rimuru-500">
        {story.title}
      </div>
      <div className="mt-0.5 truncate text-[10px] opacity-75">
        {authorUnlocked ? story.author : '🔒 Tác giả chưa mở khóa'}
      </div>
      <div className="mt-auto flex items-center justify-between pt-1.5 text-[10px] font-semibold opacity-65">
        <span>{story.chaptersCount} ch</span>
        {story.totalWords > 0 && <span>{story.totalWords.toLocaleString('vi-VN')} chữ</span>}
      </div>
    </Link>
  );
}

export default function HomePage({ onOpenGame }) {
  const { customer } = useAuth();
  const navigate = useNavigate();
  const cachedHome = getCachedSync('home_data');
  const cachedSite = getCachedSiteAssets();
  const cachedRecentCmts = getCachedSync('recent_comments');
  const cachedAccess = customer?.id ? getCachedSync(`customer_access_${customer.id}`) : null;

  const [slide, setSlide] = useState(0);
  const [rankSort, setRankSort] = useState('newest');
  const [rankLimit, setRankLimit] = useState(10);
  const [userAccess, setUserAccess] = useState(() => cachedAccess || null);

  const [loading, setLoading] = useState(() => !cachedHome);
  const [bannerList, setBannerList] = useState(() => cachedHome?.bannerList || []);
  const [stories, setStories] = useState(() => cachedHome?.stories || []);
  const [editors, setEditors] = useState(() => cachedHome?.editors || []);
  const [viewingEditor, setViewingEditor] = useState(null);
  const [accountsCount, setAccountsCount] = useState(() => Number(cachedHome?.accountsCount) || 0);
  const [siteAssets, setSiteAssets] = useState(() => cachedHome?.assets || cachedSite.assets || {});
  const [assetsReady, setAssetsReady] = useState(() => Boolean(cachedHome || cachedSite.ready));
  const [recentChapters, setRecentChapters] = useState(() => cachedHome?.recentChapters || []);
  const [recentComments, setRecentComments] = useState(() => cachedRecentCmts || []);
  const [cmtStoryFilter, setCmtStoryFilter] = useState('');
  const [cmtTypeFilter, setCmtTypeFilter] = useState('all');
  const [bannerVisible, setBannerVisible] = useState(true);
  const [bannerHover, setBannerHover] = useState(false);
  const [expandedBanner, setExpandedBanner] = useState(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const bannerRef = useRef(null);
  const touchStateRef = useRef({ x: 0, y: 0, moved: false, lockedAxis: '' });

  useEffect(() => {
    const el = bannerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => setBannerVisible(entry.isIntersecting), {
      threshold: 0.15,
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    fetchHomeData()
      .then((data) => {
        if (!active) return;
        setBannerList(data.bannerList);
        setStories(data.stories);
        setEditors(data.editors || []);
        setAccountsCount(Number(data.accountsCount) || 0);
        setSiteAssets(data.assets || {});
        setAssetsReady(true);
        setRecentChapters(data.recentChapters || []);
        fetchRecentComments(data.stories || []).then((cmts) => {
          if (active) setRecentComments(cmts);
        });
      })
      .finally(() => {
        if (active) {
          setAssetsReady(true);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (bannerList.length < 2 || !bannerVisible || bannerHover || expandedBanner || isDragging) return;
    const timer = setInterval(() => {
      if (!document.hidden) {
        setSlide((prev) => (prev + 1) % bannerList.length);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [bannerList.length, bannerVisible, bannerHover, expandedBanner, isDragging]);

  const handleBannerTouchStart = (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    touchStateRef.current = { x: t.clientX, y: t.clientY, moved: false, lockedAxis: '' };
    setBannerHover(true);
  };

  const handleBannerTouchMove = (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    const st = touchStateRef.current;
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (!st.lockedAxis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      st.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }
    if (st.lockedAxis === 'x' && bannerList.length > 1) {
      st.moved = true;
      setIsDragging(true);
      setDragOffset(dx);
    }
  };

  const handleBannerTouchEnd = () => {
    const st = touchStateRef.current;
    if (st.lockedAxis === 'x' && bannerList.length > 1) {
      if (dragOffset < -45) {
        setSlide((prev) => (prev + 1) % bannerList.length);
      } else if (dragOffset > 45) {
        setSlide((prev) => (prev - 1 + bannerList.length) % bannerList.length);
      }
    }
    setDragOffset(0);
    setIsDragging(false);
    setBannerHover(false);
  };

  useEffect(() => {
    if (!customer?.id) {
      setUserAccess(null);
      return;
    }
    fetchCustomerAccess(customer.id).then(setUserAccess).catch(() => {});
  }, [customer?.id]);

  const rankedStories = useMemo(() => {
    const arr = [...stories];
    if (rankSort === 'words') {
      arr.sort((a, b) => (b.totalWords || 0) - (a.totalWords || 0));
    } else if (rankSort === 'chapters') {
      arr.sort((a, b) => (b.chaptersCount || 0) - (a.chaptersCount || 0));
    } else {
      arr.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    }
    return arr.slice(0, 30);
  }, [stories, rankSort]);

  const newestStories = useMemo(
    () =>
      [...stories]
        .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
        .slice(0, 15),
    [stories]
  );

  const completedStories = useMemo(
    () =>
      stories
        .filter((s) => s.status === 'FULL')
        .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
        .slice(0, 15),
    [stories]
  );

  const storyMap = useMemo(() => Object.fromEntries(stories.map((s) => [s.id, s])), [stories]);

  const readingItems = useMemo(
    () =>
      Object.values(userAccess?.readingHistory || {})
        .filter((x) => x && x.storyId && x.chapterId)
        .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
        .slice(0, 12),
    [userAccess]
  );



  return (
    <div className="w-full space-y-4">
      <section
        ref={bannerRef}
        onMouseEnter={() => setBannerHover(true)}
        onMouseLeave={() => setBannerHover(false)}
        className="relative min-w-0 overflow-hidden rounded-card border border-rimuru-400/80 dark:border-rimuru-600/80"
      >
        <div
          onTouchStart={handleBannerTouchStart}
          onTouchMove={handleBannerTouchMove}
          onTouchEnd={handleBannerTouchEnd}
          onTouchCancel={handleBannerTouchEnd}
          style={{ touchAction: 'pan-y' }}
          className="relative h-64 overflow-hidden bg-rimuru-100/70 sm:h-72 lg:h-[320px] dark:bg-rimuru-800/50"
        >
          {bannerList.length > 0 ? (
            <div
              className={`flex h-full ${isDragging ? '' : 'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'}`}
              style={{
                transform: `translateX(calc(-${(slide % bannerList.length) * 100}% + ${dragOffset}px))`,
              }}
            >
              {bannerList.map((b, idx) => {
                const fullStory = stories.find((s) => s.id === b.id);
                const rawSummary = String(fullStory?.summary || b.summary || '').trim();
                const desc = rawSummary || 'Một câu chuyện nhỏ đang chờ nàng khám phá.';
                const authorName = fullStory?.author || b.author || '';
                const authorUnlocked = canSeeAuthor(authorName, stories, userAccess);
                const activeSlideIdx = bannerList.length > 0 ? slide % bannerList.length : 0;
                const nextSlideIdx = bannerList.length > 1 ? (activeSlideIdx + 1) % bannerList.length : -1;
                const shouldRenderCover = idx === activeSlideIdx || idx === nextSlideIdx;
                return (
                  <div
                    key={b.id + idx}
                    onClick={() => {
                      if (touchStateRef.current.moved) return;
                      setExpandedBanner({
                        ...b,
                        desc,
                        authorName,
                        authorUnlocked,
                      });
                    }}
                    className="relative flex h-full w-full shrink-0 cursor-pointer flex-col justify-end p-4 sm:p-6"
                  >
                    {b.cover && shouldRenderCover && (
                      <img
                        src={b.cover}
                        alt={b.title}
                        loading={idx === 0 ? 'eager' : 'lazy'}
                        fetchPriority={idx === 0 ? 'high' : 'auto'}
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover object-[50%_22%]"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/55 to-slate-900/15 transition-all duration-300" />
                    <div className="relative z-10 max-w-2xl text-white">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="line-clamp-1 text-lg font-extrabold tracking-tight drop-shadow sm:text-2xl">
                          {b.title}
                        </h2>
                        <span className="shrink-0 rounded-full bg-rimuru-500 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
                          {b.status || 'NỔI BẬT'}
                        </span>
                        {b.tags?.[0] && (
                          <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-sm">
                            {b.tags[0]}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 text-xs font-semibold text-rimuru-200">
                        {authorUnlocked ? authorName : '🔒 Tác giả chưa mở khóa'}
                      </div>

                      <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-white/90 sm:line-clamp-3 sm:text-[13px]">
                        {desc}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Link
                          to={`/story/${b.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 bg-white px-4 py-1.5 text-xs font-bold text-rimuru-700 shadow-sm transition hover:bg-rimuru-500 hover:text-white"
                        >
                          <span>Đọc thêm</span>
                          <span aria-hidden="true">♡</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-full items-end p-5 text-xs opacity-75">
              {loading ? 'Đang tải truyện nổi bật...' : 'Chưa có banner'}
            </div>
          )}
        </div>
        {bannerList.length > 1 && (
          <div className="pointer-events-auto absolute bottom-2.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1.5 backdrop-blur-md">
            {bannerList.map((b, idx) => (
              <button
                key={b.id + idx}
                type="button"
                onClick={() => setSlide(idx)}
                aria-label={`Banner ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  slide === idx ? 'w-5 bg-white shadow-sm' : 'w-1.5 bg-white/50 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        )}
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-3.5 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <SectionTitle
          title="Bảng xếp hạng"
          right={
            <Link
              to="/browse"
              className="shrink-0 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 text-[11px] font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              Lọc nâng cao →
            </Link>
          }
        />
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[
            { id: 'newest', label: 'Mới nhất' },
            { id: 'words', label: 'Nhiều chữ nhất' },
            { id: 'chapters', label: 'Nhiều chương nhất' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setRankSort(opt.id);
                setRankLimit(10);
              }}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                rankSort === opt.id
                  ? 'border-rimuru-600 bg-rimuru-500 text-white'
                  : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800/60'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="grid gap-2 sm:grid-cols-2" aria-busy="true" aria-label="Đang tải bảng xếp hạng">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="flex h-[62px] items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/60 p-2 dark:border-rimuru-800 dark:bg-rimuru-800/40"
              >
                <span className="h-6 w-6 shrink-0 rounded-full bg-rimuru-200/70 dark:bg-rimuru-700/60" />
                <div className="h-11 w-8 shrink-0 rounded-tag bg-rimuru-200/70 dark:bg-rimuru-700/60" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-3/4 rounded bg-rimuru-200/70 dark:bg-rimuru-700/60" />
                  <div className="h-2.5 w-1/2 rounded bg-rimuru-200/50 dark:bg-rimuru-700/40" />
                </div>
              </div>
            ))}
          </div>
        ) : rankedStories.length === 0 ? (
          <div className="py-4 text-center opacity-70">Chưa có dữ liệu truyện.</div>
        ) : (
          <SmoothHeight>
            <div className="grid gap-2 sm:grid-cols-2">
              {rankedStories.slice(0, rankLimit).map((s, idx) => (
                <Link
                  key={s.id}
                  to={`/story/${s.id}`}
                  className="flex min-w-0 items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/60 p-2 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                >
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${
                      idx === 0
                        ? 'bg-amber-400 text-amber-950'
                        : idx === 1
                        ? 'bg-slate-300 text-slate-800'
                        : idx === 2
                        ? 'bg-amber-600 text-white'
                        : 'bg-rimuru-100 text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded-tag bg-rimuru-100 dark:bg-rimuru-800">
                    {s.cover && <img src={s.cover} alt={s.title} loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{s.title}</div>
                    <div className="truncate text-[10px] opacity-75">
                      {s.chaptersCount} chương · {(s.totalWords || 0).toLocaleString('vi-VN')} chữ
                    </div>
                  </div>
                </Link>
              ))}
            </div>
            {rankedStories.length > 10 && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => setRankLimit((n) => (n >= rankedStories.length ? 10 : Math.min(30, n + 10)))}
                  className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-4 py-1.5 text-[11px] font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
                >
                  {rankLimit >= rankedStories.length ? 'Thu gọn' : `Xem thêm (${Math.min(30, rankedStories.length) - rankLimit} truyện)`}
                </button>
              </div>
            )}
          </SmoothHeight>
        )}
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-3.5 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <SectionTitle
          title="Truyện mới cập nhật"
          right={
            <Link to="/browse?sort=newest" className="shrink-0 text-[11px] font-bold text-rimuru-600 hover:underline dark:text-rimuru-400">
              Xem tất cả →
            </Link>
          }
        />
        <div className="rm-scroll-x flex min-h-[256px] gap-2.5 overflow-x-auto pb-2 sm:min-h-[286px] sm:gap-3">
          {loading && newestStories.length === 0
            ? Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="flex w-[138px] shrink-0 flex-col rounded-card border border-rimuru-200 bg-white p-2 sm:w-[160px] dark:border-rimuru-800 dark:bg-rimuru-900"
                >
                  <div className="aspect-[3/4] w-full rounded-btn bg-rimuru-100 dark:bg-rimuru-800" />
                  <div className="mt-2 h-3 w-4/5 rounded bg-rimuru-100 dark:bg-rimuru-800" />
                  <div className="mt-1.5 h-2.5 w-1/2 rounded bg-rimuru-100 dark:bg-rimuru-800" />
                </div>
              ))
            : newestStories.map((s) => (
                <HorizontalStoryCard key={s.id} story={s} authorUnlocked={canSeeAuthor(s.author, stories, userAccess)} />
              ))}
        </div>
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-3 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-5 w-1 shrink-0 rounded-full bg-rimuru-500" aria-hidden="true" />
            <h3 className="truncate text-sm font-extrabold text-rimuru-700 sm:text-base dark:text-rimuru-300">
              Chương mới cập nhật
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              clearStoryCache('home_data');
              fetchHomeData().then((d) => setRecentChapters(d.recentChapters || []));
            }}
            className="shrink-0 rounded-btn border border-rimuru-200 px-2.5 py-1 font-semibold hover:border-rimuru-500 dark:border-rimuru-800"
          >
            Tải lại
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {recentChapters.length === 0 ? (
            <div className="opacity-70">Chưa có chương cập nhật gần đây.</div>
          ) : (
            recentChapters.slice(0, 8).map((ch) => (
              <Link
                key={`${ch.storyId}_${ch.chapterId}`}
                to={`/read/${ch.storyId}/${ch.chapterId}`}
                className="flex min-w-0 items-center gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
              >
                <div className="h-11 w-8 shrink-0 overflow-hidden rounded-tag bg-rimuru-100 dark:bg-rimuru-800">
                  {ch.cover && <img src={ch.cover} alt={ch.storyTitle} loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{ch.storyTitle}</div>
                  <div className="truncate opacity-75">{ch.chapterTitle}</div>
                </div>
                <span className="shrink-0 text-[10px] opacity-65">
                  {new Date(ch.updatedAt).toLocaleDateString('vi-VN')}
                </span>
              </Link>
            ))
          )}
        </div>
      </section>

      {completedStories.length > 0 && (
        <section className="rounded-card border border-rimuru-200 bg-white p-3.5 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <SectionTitle
            title="Truyện hoàn thành"
            right={
              <Link to="/browse?status=full" className="shrink-0 text-[11px] font-bold text-rimuru-600 hover:underline dark:text-rimuru-400">
                Xem tất cả →
              </Link>
            }
          />
          <div className="rm-scroll-x flex gap-2.5 overflow-x-auto pb-2 sm:gap-3">
            {completedStories.map((s) => (
              <HorizontalStoryCard key={s.id} story={s} authorUnlocked={canSeeAuthor(s.author, stories, userAccess)} />
            ))}
          </div>
        </section>
      )}

      {readingItems.length > 0 && (
        <section className="rounded-card border border-rimuru-200 bg-white p-3.5 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <SectionTitle
            title="Đang đọc"
            right={
              <Link to="/profile" className="shrink-0 text-[11px] font-bold text-rimuru-600 hover:underline dark:text-rimuru-400">
                Trang cá nhân →
              </Link>
            }
          />
          <div className="rm-scroll-x flex gap-2.5 overflow-x-auto pb-2 sm:gap-3">
            {readingItems.map((r) => {
              const st = storyMap[r.storyId];
              return (
                <Link
                  key={`${r.storyId}_${r.chapterId}`}
                  to={`/read/${r.storyId}/${r.chapterId}`}
                  className="group flex w-[138px] shrink-0 snap-start flex-col overflow-hidden rounded-card border border-rimuru-200 bg-rimuru-50/50 p-2 transition hover:-translate-y-0.5 hover:border-rimuru-500 sm:w-[160px] dark:border-rimuru-800 dark:bg-rimuru-800/40"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-100 dark:border-rimuru-800 dark:bg-rimuru-800">
                    {st?.cover && <LazyCover src={st.cover} alt={r.storyTitle} />}
                    <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate rounded-tag bg-black/70 px-1.5 py-0.5 text-center text-[9px] font-bold text-white">
                      {r.chapterTitle}
                    </span>
                  </div>
                  <div className="mt-2 line-clamp-2 text-[11px] font-extrabold leading-snug group-hover:text-rimuru-500">
                    {r.storyTitle}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="flex min-w-0 flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white p-3 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
            <h3 className="truncate text-sm font-bold text-rimuru-600 dark:text-rimuru-400">Bình luận gần đây</h3>
            <button
              type="button"
              onClick={() => {
                clearStoryCache('recent_comments');
                fetchRecentComments(stories).then(setRecentComments);
              }}
              className="shrink-0 rounded-btn border border-rimuru-200 px-2.5 py-1 font-semibold hover:border-rimuru-500 dark:border-rimuru-800"
            >
              Làm mới
            </button>
          </div>
          <div className="mb-2.5 flex shrink-0 flex-wrap gap-1.5">
            <select
              value={cmtStoryFilter}
              onChange={(e) => setCmtStoryFilter(e.target.value)}
              aria-label="Lọc bình luận theo truyện"
              className="min-w-0 flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-[11px] font-semibold outline-none dark:border-rimuru-700 dark:bg-rimuru-800/60"
            >
              <option value="">Tất cả truyện</option>
              {[...stories]
                .sort((a, b) => String(a.title || a.id).localeCompare(String(b.title || b.id), 'vi'))
                .map((s) => (
                  <option key={s.id} value={s.id}>{s.title}</option>
                ))}
            </select>
            <select
              value={cmtTypeFilter}
              onChange={(e) => setCmtTypeFilter(e.target.value)}
              aria-label="Lọc bình luận theo loại"
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-[11px] font-semibold outline-none dark:border-rimuru-700 dark:bg-rimuru-800/60"
            >
              <option value="all">Tất cả loại</option>
              <option value="story">Truyện</option>
              <option value="chapter">Chương</option>
              <option value="paragraph">Đoạn</option>
            </select>
          </div>
          <SmoothHeight>
            <div className="max-h-[344px] space-y-2 overflow-y-auto pb-1.5 pr-0.5">
            {(() => {
              const typeLabels = { story: 'Truyện', chapter: 'Chương', paragraph: 'Đoạn' };
              const filteredComments = recentComments
                .filter(
                  (c) =>
                    (!cmtStoryFilter || String(c.storyId) === cmtStoryFilter) &&
                    (cmtTypeFilter === 'all' || c.type === cmtTypeFilter)
                )
                .slice(0, 12);
              if (filteredComments.length === 0) {
                return <div className="opacity-70">Chưa có bình luận nào phù hợp.</div>;
              }
              return filteredComments.map((c) => {
                const targetUrl =
                  c.type === 'paragraph' && c.chapterId
                    ? `/read/${c.storyId}/${c.chapterId}?para=${encodeURIComponent(c.paraKey || '0')}`
                    : c.chapterId
                    ? `/read/${c.storyId}/${c.chapterId}`
                    : `/story/${c.storyId}`;
                return (
                  <Link
                    key={`${c.storyId}_${c.id}`}
                    to={targetUrl}
                    className="flex min-w-0 items-start gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2.5 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                  >
                    <div className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-rimuru-200 text-xs dark:bg-rimuru-700">
                      {c.avatar ? <img src={c.avatar} alt={c.author} loading="lazy" className="h-full w-full object-cover" /> : '🐱'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <strong className="truncate text-rimuru-600 dark:text-rimuru-400">{c.author}</strong>
                          <span className="shrink-0 rounded-tag bg-rimuru-100 px-1.5 py-0 text-[9px] font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                            ✿ {typeLabels[c.type] || 'Truyện'}
                          </span>
                        </div>
                        {c.createdAt > 0 && (
                          <span className="shrink-0 text-[10px] opacity-60">
                            {new Date(c.createdAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 line-clamp-2 break-words opacity-90">{c.text}</div>
                      {Array.isArray(c.replies) && c.replies.length > 0 && (
                        <div className="mt-1 space-y-0.5 border-l-2 border-rimuru-300 pl-2 text-[10px] opacity-80 dark:border-rimuru-700">
                          {c.replies.slice(-2).map((r) => (
                            <div key={r.id} className="truncate">
                              <strong className="text-rimuru-600 dark:text-rimuru-300">↳ {r.author}:</strong> {r.text}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="mt-1 truncate text-[10px] italic opacity-70">
                        {c.storyTitle}{c.chapterId ? ` · Chương ${c.chapterId}` : ''}
                      </div>
                    </div>
                  </Link>
                );
              });
            })()}
            </div>
          </SmoothHeight>
      </section>

      {editors.length > 0 && (
        <section className="rounded-card border border-rimuru-200 bg-white p-3.5 text-xs sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <SectionTitle title={`Các Nhà edit · ${editors.length}`} />
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {editors.map((ed) => {
              const storyCount = stories.filter((s) => s.uploaderId === ed.id).length;
              return (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => setViewingEditor(ed)}
                  className="flex items-center gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2.5 text-left transition hover:border-rimuru-400 hover:bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/40 dark:hover:border-rimuru-600"
                >
                  <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-rimuru-200 bg-rimuru-100 text-sm font-extrabold text-rimuru-600 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-300">
                    {ed.avatar ? (
                      <img src={ed.avatar} alt={ed.name} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      (ed.name || 'M').slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-extrabold text-rimuru-700 dark:text-rimuru-200">{ed.name}</span>
                      <span className="shrink-0 rounded-tag bg-rimuru-100 px-1.5 py-0.5 text-[10px] font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                        {storyCount} bộ
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] opacity-75">
                      {ed.bio || 'Xem thông tin và các bộ truyện đã đăng'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <MeowHomeCalendar readingHistory={userAccess?.readingHistory || null} />

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-rimuru-300 bg-white px-4 py-3 text-xs dark:border-rimuru-700 dark:bg-rimuru-900">
        <div className="min-w-0">
          <div className="font-extrabold text-rimuru-600 dark:text-rimuru-300">🎮 Góc game Meow</div>
          <div className="mt-0.5 text-[11px] opacity-75">Giải trí cùng 3 mini game: 🐍 Rắn săn mồi · ✈️ Né bom · 🧩 Tìm hình</div>
        </div>
        <button
          type="button"
          onClick={() => onOpenGame?.()}
          className="shrink-0 rounded-btn bg-rimuru-500 px-3.5 py-1.5 font-bold text-white hover:bg-rimuru-600"
        >
          Chơi ngay
        </button>
      </section>

      <footer className="space-y-3 pt-1 text-xs">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.35fr_1fr]">
          <div className="flex flex-col items-center gap-3 rounded-card border border-rimuru-200 bg-white p-4 sm:flex-row sm:items-center dark:border-rimuru-800 dark:bg-rimuru-900">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-50 sm:h-24 sm:w-24 dark:border-rimuru-700 dark:bg-rimuru-800">
              {(assetsReady || siteAssets.footer) && (
                <img
                  src={siteAssets.footer || '/default-rimuru.webp'}
                  alt="Ổ Lười Nhỏ Của Meow"
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="w-full min-w-0 flex-1 space-y-2">
              <div className="text-center text-sm font-extrabold text-rimuru-700 sm:text-left dark:text-rimuru-200">
                Ổ Lười Nhỏ Của Meow
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-btn border border-dashed border-rimuru-200 bg-rimuru-50/80 px-2.5 py-2 text-center dark:border-rimuru-700 dark:bg-rimuru-800/50">
                  <strong className="text-rimuru-700 dark:text-rimuru-200">
                    {accountsCount > 0 ? accountsCount.toLocaleString('vi-VN') : '—'}
                  </strong>{' '}
                  <span className="text-[11px] opacity-80">tài khoản</span>
                </div>
                <div className="rounded-btn border border-dashed border-rimuru-200 bg-rimuru-50/80 px-2.5 py-2 text-center dark:border-rimuru-700 dark:bg-rimuru-800/50">
                  <strong className="text-rimuru-700 dark:text-rimuru-200">
                    {stories.reduce((acc, s) => acc + (Number(s.totalViews) || 0), 0).toLocaleString('vi-VN')}
                  </strong>{' '}
                  <span className="text-[11px] opacity-80">lượt đọc toàn web</span>
                </div>
                <div className="rounded-btn border border-dashed border-rimuru-200 bg-rimuru-50/80 px-2.5 py-2 text-center dark:border-rimuru-700 dark:bg-rimuru-800/50">
                  <strong className="text-rimuru-700 dark:text-rimuru-200">{stories.length}</strong>{' '}
                  <span className="text-[11px] opacity-80">truyện</span>
                </div>
                <div className="rounded-btn border border-dashed border-rimuru-200 bg-rimuru-50/80 px-2.5 py-2 text-center dark:border-rimuru-700 dark:bg-rimuru-800/50">
                  <strong className="text-rimuru-700 dark:text-rimuru-200">
                    {stories.reduce((acc, s) => acc + (Number(s.totalWords) || 0), 0).toLocaleString('vi-VN')}
                  </strong>{' '}
                  <span className="text-[11px] opacity-80">chữ toàn web</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-rimuru-600 dark:text-rimuru-300">
              + LIÊN HỆ
            </div>
            <div className="space-y-1.5">
              <a
                href="https://www.facebook.com/profile.php?id=61583591557663"
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full rounded-btn border border-rimuru-200 bg-rimuru-50 py-2 text-center font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200"
              >
                Facebook
              </a>
              <a
                href="mailto:oluoinhocuameow@gmail.com"
                className="block w-full rounded-btn border border-rimuru-200 bg-rimuru-50 py-2 text-center font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200"
              >
                Mail
              </a>
              <a
                href="https://www.facebook.com/profile.php?id=61582069564705"
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full rounded-btn border border-rimuru-200 bg-rimuru-50 py-2 text-center font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200"
              >
                Page
              </a>
            </div>
          </div>
        </div>

        <div className="space-y-1 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="font-extrabold text-rimuru-700 dark:text-rimuru-200">▣ Giới thiệu Web</div>
          <p className="opacity-85">Web chỉ đăng H, đa số là truyện nặng đô.</p>
          <p className="opacity-85">Truyện chỉ do một mình Meow edit, không hợp tác với bên thứ 3.</p>
        </div>

        <div className="border-t border-dashed border-rimuru-300 pt-3 text-center dark:border-rimuru-700">
          <div className="font-bold opacity-85">© 2026 Ổ Lười Nhỏ Của Meow · Khu Vườn Sắc Nữ</div>
          <div className="mt-1.5 flex items-center justify-center gap-4 text-[11px] font-semibold">
            <Link to="/" className="hover:underline">Home</Link>
            <Link to="/browse" className="hover:underline">Tủ truyện</Link>
            <Link to="/profile" className="hover:underline">Cá nhân</Link>
            <Link to="/wallet" className="hover:underline">Ví</Link>
          </div>
          <div className="mt-1.5 text-[10px] tracking-wide opacity-60">
            Designed &amp; Developed by Kinne
          </div>
        </div>
      </footer>

      <EditorModal
        editor={viewingEditor}
        stories={stories}
        onClose={() => setViewingEditor(null)}
        onFilterStories={(id) => navigate(`/browse?editor=${encodeURIComponent(id)}`)}
      />

      {expandedBanner && (
        <div
          className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5"
          onClick={() => setExpandedBanner(null)}
        >
          <div
            className="animate-rm-modal flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white text-xs shadow-2xl dark:border-rimuru-700 dark:bg-rimuru-900"
            onClick={(e) => e.stopPropagation()}
          >
            {expandedBanner.cover && (
              <div className="relative h-56 shrink-0 overflow-hidden bg-rimuru-100 sm:h-64 dark:bg-rimuru-800">
                <img
                  src={expandedBanner.cover}
                  alt={expandedBanner.title}
                  className="h-full w-full object-cover object-[50%_22%]"
                />
                <button
                  type="button"
                  onClick={() => setExpandedBanner(null)}
                  aria-label="Đóng"
                  className="absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full border border-white/60 bg-black/55 text-sm font-bold text-white backdrop-blur-sm hover:bg-black/75"
                >
                  ✕
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-rimuru-700 dark:text-rimuru-200">
                  {expandedBanner.title}
                </h3>
                <span className="rounded-tag bg-rimuru-500 px-2 py-0.5 text-[10px] font-bold text-white">
                  {expandedBanner.status || 'NỔI BẬT'}
                </span>
                {(expandedBanner.tags || []).map((t) => (
                  <span
                    key={t}
                    className="rounded-tag border border-rimuru-200 bg-rimuru-50 px-2 py-0.5 text-[10px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-800"
                  >
                    {t}
                  </span>
                ))}
              </div>
              <div className="text-xs font-semibold text-rimuru-600 dark:text-rimuru-300">
                {expandedBanner.authorUnlocked ? `Tác giả: ${expandedBanner.authorName}` : '🔒 Tác giả chưa mở khóa'}
              </div>
              <p className="whitespace-pre-line leading-relaxed opacity-90">{expandedBanner.desc}</p>
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-rimuru-200 p-3 dark:border-rimuru-800">
              <button
                type="button"
                onClick={() => setExpandedBanner(null)}
                className="rounded-btn border border-rimuru-200 px-3.5 py-2 font-semibold hover:border-rimuru-500 dark:border-rimuru-700"
              >
                Đóng
              </button>
              <Link
                to={`/story/${expandedBanner.id}`}
                onClick={() => setExpandedBanner(null)}
                className="rounded-btn bg-rimuru-500 px-4 py-2 font-bold text-white hover:bg-rimuru-600"
              >
                Đọc thêm ♡
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
