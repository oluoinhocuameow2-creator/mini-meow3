import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { animate, spring, stagger } from 'animejs';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { canSeeAuthor, clearStoryCache, fetchCustomerAccess, fetchHomeData, fetchRecentComments, toggleStoryFollow } from '../../services/storyService';
import MeowHomeCalendar from '../../components/MeowHomeCalendar';
import EditorModal from '../../components/EditorModal';

function LazyCover({ src, alt }) {
  const boxRef = useRef(null);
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
      { rootMargin: '60px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  return (
    <div ref={boxRef} className="h-full w-full">
      {visible && src && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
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

export default function HomePage({ onOpenGame }) {
  const { dark, toggleTheme } = useTheme();
  const { customer, balance } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => (searchParams.get('tab') === 'personal' ? 'personal' : 'public'));
  const [onlyNew, setOnlyNew] = useState(() => searchParams.get('new') === '1');
  const [showGenres, setShowGenres] = useState(false);
  const [activeGenre, setActiveGenre] = useState(() => searchParams.get('genre') || '');
  const [activeAuthor, setActiveAuthor] = useState(() => searchParams.get('author') || '');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState(() => searchParams.get('q') || '');

  useEffect(() => {
    const t = searchParams.get('tab');
    const g = searchParams.get('genre');
    const a = searchParams.get('author');
    const q = searchParams.get('q');
    const nw = searchParams.get('new');
    if (t === 'personal' || t === 'public') setTab(t);
    setOnlyNew(nw === '1');
    if (g !== null) setActiveGenre(g);
    if (a !== null) setActiveAuthor(a);
    else if (searchParams.toString() === '' && activeAuthor) setActiveAuthor('');
    if (q !== null) setSearch(q);
  }, [searchParams]);
  const [slide, setSlide] = useState(0);
  const [followedIds, setFollowedIds] = useState({});
  const [ownedIds, setOwnedIds] = useState({});
  const [userAccess, setUserAccess] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [revealId, setRevealId] = useState(false);
  const [followNotice, setFollowNotice] = useState('');

  const [loading, setLoading] = useState(true);
  const [bannerList, setBannerList] = useState([]);
  const [tags, setTags] = useState([]);
  const [stories, setStories] = useState([]);
  const [editors, setEditors] = useState([]);
  const [activeEditorId, setActiveEditorId] = useState('');
  const [viewingEditor, setViewingEditor] = useState(null);
  const [accountsCount, setAccountsCount] = useState(0);
  const [siteAssets, setSiteAssets] = useState({});
  const [recentChapters, setRecentChapters] = useState([]);
  const [recentComments, setRecentComments] = useState([]);
  const [cmtStoryFilter, setCmtStoryFilter] = useState('');
  const [cmtTypeFilter, setCmtTypeFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [bannerHover, setBannerHover] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 640 : false));
  const bannerRef = useRef(null);
  const gridRef = useRef(null);

  const ITEMS_PER_PAGE = isMobile ? 8 : 18;

  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 639px)');
    if (!mq) return undefined;
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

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
        setTags(data.tags);
        setStories(data.stories);
        setEditors(data.editors || []);
        setAccountsCount(Number(data.accountsCount) || 0);
        setSiteAssets(data.assets || {});
        setRecentChapters(data.recentChapters || []);
        fetchRecentComments(data.stories || []).then((cmts) => {
          if (active) setRecentComments(cmts);
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (bannerList.length < 2 || !bannerVisible || bannerHover) return;
    const timer = setInterval(() => {
      if (!document.hidden) {
        setSlide((prev) => (prev + 1) % bannerList.length);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [bannerList.length, bannerVisible, bannerHover]);

  useEffect(() => {
    if (!customer?.id) {
      setFollowedIds({});
      setOwnedIds({});
      setUserAccess(null);
      return;
    }
    fetchCustomerAccess(customer.id).then((acc) => {
      setUserAccess(acc);
      const fMap = {};
      Object.keys(acc.follows || {}).forEach((k) => {
        if (acc.follows[k]) fMap[k] = true;
      });
      setFollowedIds(fMap);
      const oMap = { ...(acc.books || {}) };
      Object.values(acc.purchases || {}).forEach((p) => {
        if (p?.storyId) oMap[p.storyId] = true;
      });
      setOwnedIds(oMap);
    });
  }, [customer?.id]);

  useEffect(() => {
    setPage(1);
  }, [search, activeGenre, activeAuthor, onlyNew, statusFilter, tab, activeEditorId]);

  const nowMs = Date.now();
  const filtered = stories.filter((s) => {
    const q = search.trim().toLowerCase();
    const authorUnlocked = canSeeAuthor(s.author, stories, userAccess);
    const matchSearch =
      !q ||
      s.title.toLowerCase().includes(q) ||
      (authorUnlocked && s.author.toLowerCase().includes(q));
    const matchGenre = !activeGenre || s.tags.includes(activeGenre);
    const matchAuthor =
      !activeAuthor ||
      (authorUnlocked &&
        String(s.author || '').trim().toLocaleLowerCase('vi') ===
          activeAuthor.trim().toLocaleLowerCase('vi'));
    const matchNew = !onlyNew || (s.createdAt > 0 && nowMs - s.createdAt < 7 * 24 * 3600 * 1000);
    const matchStatus = statusFilter === 'all' || s.status === statusFilter;
    const matchTab = tab === 'public' || Boolean(followedIds[s.id] || ownedIds[s.id]);
    const matchEditor = !activeEditorId || s.uploaderId === activeEditorId;
    return matchSearch && matchGenre && matchAuthor && matchNew && matchStatus && matchTab && matchEditor;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pagedStories = filtered.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || loading || pagedStories.length === 0) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const cards = Array.from(grid.children).slice(0, 12);
    if (cards.length === 0) return;
    animate(cards, {
      opacity: [0, 1],
      translateY: [10, 0],
      delay: stagger(14),
      ease: spring({ bounce: 0.14, duration: 340 }),
    });
  }, [currentPage, loading, tab, activeGenre, statusFilter, isMobile, pagedStories.length]);

  const toggleFollow = async (id) => {
    if (!customer?.id) {
      setFollowNotice('Vui lòng đăng nhập ID khách để theo dõi truyện.');
      setTimeout(() => setFollowNotice(''), 2500);
      return;
    }
    const next = !followedIds[id];
    setFollowedIds((prev) => ({ ...prev, [id]: next }));
    try {
      await toggleStoryFollow(customer.id, id, next);
    } catch {
      setFollowedIds((prev) => ({ ...prev, [id]: !next }));
    }
  };

  const handleCopy = (key, text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1200);
  };

  const activeBanner = bannerList[slide % Math.max(1, bannerList.length)];

  return (
    <div className="w-full space-y-4">
      <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
        <section
          ref={bannerRef}
          onMouseEnter={() => setBannerHover(true)}
          onMouseLeave={() => setBannerHover(false)}
          className="order-2 flex min-w-0 flex-col rounded-card border border-rimuru-200 bg-white p-2.5 sm:p-3 lg:order-1 lg:col-span-6 dark:border-rimuru-700 dark:bg-rimuru-900"
        >
          <div className="relative h-56 flex-1 overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-100/70 sm:h-64 lg:min-h-[280px] dark:border-rimuru-700 dark:bg-rimuru-800/50">
            {bannerList.length > 0 ? (
              <div
                className="flex h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ transform: `translateX(-${(slide % bannerList.length) * 100}%)` }}
              >
                {bannerList.map((b, idx) => {
                  const fullStory = stories.find((s) => s.id === b.id);
                  const rawSummary = String(fullStory?.summary || b.summary || '').trim();
                  const desc = rawSummary || 'Một câu chuyện nhỏ đang chờ nàng khám phá.';
                  const authorName = fullStory?.author || b.author || '';
                  const authorUnlocked = canSeeAuthor(authorName, stories, userAccess);
                  return (
                    <div key={b.id + idx} className="relative flex h-full w-full shrink-0 flex-col justify-end p-4 sm:p-5">
                      {b.cover && (
                        <img
                          src={b.cover}
                          alt={b.title}
                          loading={idx === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover object-[50%_22%]"
                        />
                      )}
                      <div
                        className={`absolute inset-0 transition-all duration-300 ${
                          bannerHover
                            ? 'bg-slate-950/80 backdrop-blur-[2px]'
                            : 'bg-gradient-to-t from-slate-900/85 via-slate-900/30 to-transparent'
                        }`}
                      />
                      <div
                        className={`relative z-10 text-white transition-all duration-200 ${
                          bannerHover ? 'pointer-events-none translate-y-1 opacity-0' : 'opacity-100'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="rounded-tag bg-rimuru-500 px-2 py-0.5 text-[10px] font-bold">
                            {b.status || 'NỔI BẬT'}
                          </span>
                          {b.tags?.[0] && (
                            <span className="rounded-tag bg-white/20 px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm">
                              {b.tags[0]}
                            </span>
                          )}
                        </div>
                        <h2 className="mt-2 line-clamp-1 text-lg font-bold sm:text-xl">{b.title}</h2>
                        <Link
                          to={`/story/${b.id}`}
                          className="mt-3 inline-block rounded-btn bg-rimuru-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rimuru-600"
                        >
                          Đọc thêm
                        </Link>
                      </div>

                      <div
                        className={`absolute inset-0 z-20 flex flex-col justify-center p-4 text-white transition-all duration-200 sm:p-6 ${
                          bannerHover ? 'opacity-100' : 'pointer-events-none opacity-0'
                        }`}
                      >
                        <div className="mb-1.5 text-[11px] font-bold text-rimuru-300">
                          {authorUnlocked ? authorName : '🔒 Tác giả chưa mở khóa'}
                        </div>
                        <p className="max-h-44 overflow-y-auto whitespace-pre-line pr-1 text-xs leading-relaxed text-white/95">
                          {desc}
                        </p>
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
            <div className="mt-2.5 flex justify-center gap-1.5">
              {bannerList.map((b, idx) => (
                <button
                  key={b.id + idx}
                  type="button"
                  onClick={() => setSlide(idx)}
                  aria-label={`Banner ${idx + 1}`}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    slide === idx ? 'w-6 bg-rimuru-500' : 'w-2 bg-rimuru-200 dark:bg-rimuru-800'
                  }`}
                />
              ))}
            </div>
          )}
        </section>

        <div className="order-1 flex min-w-0 flex-col gap-2 sm:gap-3 lg:order-2 lg:col-span-6">
          <section className="flex min-w-0 flex-1 flex-col justify-center rounded-card border border-rimuru-200 bg-white p-3 sm:p-5 dark:border-rimuru-700 dark:bg-rimuru-900">
            <div className="space-y-1.5 sm:space-y-2">
              <span className="inline-block rounded-tag border border-rimuru-300 bg-rimuru-100 px-2 py-0.5 text-[10px] font-bold text-rimuru-700 sm:px-2.5 sm:text-[11px] dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                Ổ LƯỜI NHỎ CỦA MEOW
              </span>
              <h1 className="text-base font-extrabold sm:text-xl">Ngôi nhà truyện nhỏ</h1>
              <p className="text-[11px] leading-snug opacity-85 sm:text-xs sm:leading-relaxed">
                Bấm vào <b>THỂ LOẠI</b> và <b>Ô TÌM</b> để tìm truyện yêu thích.<br />
                Bấm <b>HÌNH ĐẠI DIỆN</b> để vào trang <b>CÁ NHÂN</b> xem tủ truyện.<br />
                Bấm <b>VÍ</b> gần LOGO hoặc CÁ NHÂN để <b>NẠP TIỀN ĐỂ ĐỌC TRUYỆN</b>.<br />
                Web có chức năng theo dõi truyện + mua FULL BỘ + mua lẻ chương. <b>Đã mua rồi thì đọc vĩnh viễn.</b>
              </p>
            </div>
          </section>

          <section className="grid gap-2 sm:grid-cols-2 sm:gap-3">
            <div className="min-w-0 rounded-card border border-rimuru-200 bg-white p-2.5 text-[11px] sm:p-3.5 sm:text-xs dark:border-rimuru-700 dark:bg-rimuru-900">
              <div className="font-bold text-rimuru-600 dark:text-rimuru-400">Thẻ khách nhà Meow</div>
              <div className="mt-1.5 space-y-1 sm:mt-2 sm:space-y-1.5">
                <div className="flex min-w-0 items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 sm:px-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                  <span className="min-w-0 truncate">Xin chào: <strong>{customer?.name || 'Khách'}</strong></span>
                  <button
                    type="button"
                    onClick={() => handleCopy('name', customer?.name || 'Khách')}
                    className="shrink-0 rounded-tag border border-rimuru-200 bg-white px-2 py-0.5 text-[10px] font-semibold hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900"
                  >
                    {copiedKey === 'name' ? 'Đã chép' : 'Copy'}
                  </button>
                </div>
                <div className="flex min-w-0 items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 sm:px-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                  <span
                    className="min-w-0 cursor-pointer truncate select-none"
                    title="Chĩa chuột hoặc chạm để xem ID"
                    onMouseEnter={() => setRevealId(true)}
                    onMouseLeave={() => setRevealId(false)}
                    onClick={() => customer?.id && setRevealId((v) => !v)}
                  >
                    ID:{' '}
                    <strong>
                      {customer?.id
                        ? revealId
                          ? customer.id
                          : '•'.repeat(Math.min(12, Math.max(6, customer.id.length)))
                        : '—'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('id', customer?.id || '—')}
                    className="shrink-0 rounded-tag border border-rimuru-200 bg-white px-2 py-0.5 text-[10px] font-semibold hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900"
                  >
                    {copiedKey === 'id' ? 'Đã chép' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex min-w-0 items-center justify-between gap-2 rounded-card border border-rimuru-200 bg-white p-2.5 text-[11px] sm:p-3.5 sm:text-xs dark:border-rimuru-700 dark:bg-rimuru-900">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase opacity-70">SỐ DƯ NẠP</div>
                <div className="truncate text-base font-bold text-rimuru-600 sm:text-lg dark:text-rimuru-400">{balance.toLocaleString('vi-VN')}đ</div>
              </div>
              <Link to="/wallet" className="shrink-0 rounded-btn border border-rimuru-300 bg-rimuru-100 px-2.5 py-1.5 font-semibold text-rimuru-800 hover:bg-rimuru-500 hover:text-white sm:px-3 sm:py-2 dark:border-rimuru-800 dark:bg-rimuru-800 dark:text-rimuru-100">
                Ví của tui ↗
              </Link>
            </div>
          </section>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => { setTab('public'); setOnlyNew(false); setShowGenres(false); }}
            className={`rounded-btn border px-2.5 py-1.5 text-[11px] font-bold sm:px-3.5 sm:py-2 sm:text-xs ${
              tab === 'public' && !onlyNew ? 'border-rimuru-600 bg-rimuru-500 text-white' : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
            }`}
          >
            Tủ truyện Meow
          </button>
          <button
            type="button"
            onClick={() => { setTab('public'); setOnlyNew((v) => !v); setShowGenres(false); }}
            className={`rounded-btn border px-2.5 py-1.5 text-[11px] font-bold sm:px-3.5 sm:py-2 sm:text-xs ${
              onlyNew ? 'border-rimuru-600 bg-rimuru-500 text-white' : 'border-rimuru-200 bg-white hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900'
            }`}
          >
            ✨ Truyện mới
          </button>
          <button
            type="button"
            onClick={() => setShowGenres((v) => !v)}
            className="rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:border-rimuru-500 sm:px-3.5 sm:py-2 sm:text-xs dark:border-rimuru-700 dark:bg-rimuru-900"
          >
            Thể loại ⌄
          </button>
          <button
            type="button"
            onClick={() => { setTab('personal'); setShowGenres(false); }}
            className={`rounded-btn border px-2.5 py-1.5 text-[11px] font-bold sm:px-3.5 sm:py-2 sm:text-xs ${
              tab === 'personal' ? 'border-rimuru-600 bg-rimuru-500 text-white' : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
            }`}
          >
            Tủ truyện cá nhân
          </button>
        </div>

        {showGenres && (
          <div className="rounded-card border border-rimuru-200 bg-white p-3.5 dark:border-rimuru-800 dark:bg-rimuru-900">
            <div className="mb-2 text-xs font-bold text-rimuru-600 dark:text-rimuru-400">Chọn thể loại truyện</div>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => { setActiveGenre(g); setShowGenres(false); }}
                  className="rounded-tag border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 text-xs hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/60"
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-rimuru-200 bg-white px-3.5 py-2.5 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
          <span className="opacity-80">
            {followNotice || (tab === 'public' ? `Đang hiển thị ${filtered.length} truyện trong thư viện.` : 'Danh sách truyện bạn đang theo dõi hoặc đã mua.')}
          </span>
          {(activeGenre || activeEditorId || activeAuthor || onlyNew) && (
            <div className="flex flex-wrap items-center gap-2">
              {onlyNew && <span className="rounded-tag bg-rose-100 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-900/50 dark:text-rose-200">Truyện mới 7 ngày</span>}
              {activeGenre && <span className="rounded-tag bg-rimuru-100 px-2 py-0.5 font-semibold dark:bg-rimuru-800">{activeGenre}</span>}
              {activeAuthor && <span className="rounded-tag bg-rimuru-100 px-2 py-0.5 font-semibold dark:bg-rimuru-800">Tác giả: {activeAuthor}</span>}
              {activeEditorId && (
                <span className="rounded-tag bg-rimuru-100 px-2 py-0.5 font-semibold dark:bg-rimuru-800">
                  Nhà edit: {editors.find((e) => e.id === activeEditorId)?.name || activeEditorId}
                </span>
              )}
              <button
                type="button"
                onClick={() => { setActiveGenre(''); setActiveEditorId(''); setActiveAuthor(''); setOnlyNew(false); }}
                className="rounded-btn border border-rimuru-200 px-2 py-0.5 dark:border-rimuru-800"
              >
                Bỏ lọc
              </button>
            </div>
          )}
        </div>

        {editors.length > 0 && (
          <div className="rounded-card border border-rimuru-200 bg-white p-3.5 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <strong className="text-rimuru-600 dark:text-rimuru-300">Nhà edit</strong>
              <span className="text-[11px] opacity-70">{editors.length} thành viên</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {editors.map((ed) => {
                const count = stories.filter((s) => s.uploaderId === ed.id).length;
                return (
                  <button
                    key={ed.id}
                    type="button"
                    onClick={() => setViewingEditor(ed)}
                    className={`flex items-center gap-2 rounded-btn border px-2.5 py-1.5 text-left hover:border-rimuru-500 ${
                      activeEditorId === ed.id
                        ? 'border-rimuru-500 bg-rimuru-100/80 dark:bg-rimuru-800'
                        : 'border-rimuru-200 bg-rimuru-50/70 dark:border-rimuru-700 dark:bg-rimuru-800/40'
                    }`}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-tag bg-rimuru-500 text-[10px] font-bold text-white">
                      {ed.avatar ? <img src={ed.avatar} alt={ed.name} className="h-full w-full object-cover" /> : ed.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="font-bold">{ed.name}</span>
                    <span className="text-[10px] opacity-70">{count} truyện</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <svg className="h-4 w-4 text-rimuru-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <h2 className="text-sm font-bold">
              {tab === 'public' ? 'Tủ truyện Meow' : 'Tủ truyện cá nhân'}
            </h2>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center gap-1.5 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1 text-xs font-semibold hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/60"
          >
            {dark ? (
              <svg className="h-3.5 w-3.5 text-rimuru-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="M2 12h2" /><path d="M20 12h2" />
              </svg>
            ) : (
              <svg className="h-3.5 w-3.5 text-rimuru-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
            <span>{dark ? 'Chế độ sáng' : 'Chế độ tối'}</span>
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <div className="flex min-w-0 max-w-full items-center gap-1.5 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-xs dark:border-rimuru-800 dark:bg-rimuru-800/50">
              <span className="shrink-0 font-semibold opacity-75">Lọc</span>
              <select
                value={activeGenre}
                onChange={(e) => setActiveGenre(e.target.value)}
                className="min-w-0 max-w-[170px] truncate rounded-tag border border-rimuru-200 bg-white px-2 py-1 text-xs font-semibold outline-none focus:border-rimuru-500 sm:max-w-none dark:border-rimuru-800 dark:bg-rimuru-900"
              >
                <option value="">Tất cả thể loại</option>
                {tags.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-1 text-xs font-semibold">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'FULL', label: 'FULL' },
                { id: 'ĐANG RA', label: 'Đang ra' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`rounded-btn border px-2.5 py-1 ${
                    statusFilter === st.id
                      ? 'border-rimuru-500 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên truyện, tác giả..."
            className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1.5 text-xs outline-none focus:border-rimuru-500 sm:w-64 dark:border-rimuru-800 dark:bg-rimuru-800/50"
          />
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs opacity-70">Đang tải danh sách truyện...</div>
        ) : (
          <>
            <div ref={gridRef} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-6">
              {pagedStories.map((story) => {
              const isFull = story.status === 'FULL';
              const isFollowed = !!followedIds[story.id];
              const isNew = story.createdAt > 0 && Date.now() - story.createdAt < 7 * 24 * 3600 * 1000;
              const authorVisible = canSeeAuthor(story.author, stories, userAccess);
              return (
                <div
                  key={story.id}
                  className="rm-lazy-card group flex h-full flex-col rounded-card border border-rimuru-200 bg-white p-2 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-rimuru-500 hover:shadow-md dark:border-rimuru-800 dark:bg-rimuru-900"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-btn border border-rimuru-200 bg-gradient-to-b from-rimuru-50 to-rimuru-100/70 dark:border-rimuru-800 dark:from-rimuru-800/50 dark:to-rimuru-900">
                    {story.cover && <LazyCover src={story.cover} alt={story.title} />}
                    <span
                      className={`absolute left-1.5 top-1.5 rounded-tag px-1.5 py-0.5 text-[9px] font-bold text-white ${
                        isFull ? 'bg-rimuru-600' : 'bg-rimuru-400'
                      }`}
                    >
                      {story.status}
                    </span>
                    {isNew && (
                      <span className="absolute right-1.5 top-1.5 rounded-tag bg-rose-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                        MỚI
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFollow(story.id)}
                      className={`absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-tag border px-1.5 py-0.5 text-[9px] font-semibold shadow-sm transition ${
                        isFollowed
                          ? 'border-rimuru-500 bg-rimuru-500 text-white'
                          : 'border-rimuru-200 bg-white/95 text-rimuru-800 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900/95 dark:text-rimuru-100'
                      }`}
                    >
                      <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill={isFollowed ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </svg>
                      <span>{isFollowed ? 'Đã theo dõi' : 'Theo dõi'}</span>
                    </button>
                  </div>

                  <Link
                    to={`/story/${story.id}`}
                    className="mt-2 line-clamp-2 min-h-[2.1rem] text-[11px] font-bold uppercase leading-snug text-rimuru-800 hover:text-rimuru-500 dark:text-rimuru-100 dark:hover:text-rimuru-400"
                  >
                    {story.title}
                  </Link>

                  <div className="relative mt-1.5 rounded-btn border border-dashed border-rimuru-300 bg-rimuru-50/70 px-1.5 py-1 text-center text-[10px] dark:border-rimuru-800 dark:bg-rimuru-800/30">
                    {authorVisible ? (
                      <button
                        type="button"
                        onClick={() => { setTab('public'); setActiveAuthor(story.author); }}
                        title={`Xem truyện của ${story.author}`}
                        className="w-full truncate font-semibold text-rimuru-700 hover:underline dark:text-rimuru-300"
                      >
                        {story.author}
                      </button>
                    ) : (
                      <>
                        <span className="select-none opacity-45 blur-[1.5px]">Tác giả chưa mở khóa</span>
                        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-rimuru-200 bg-white p-0.5 text-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900">
                          <svg className="h-2 w-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <rect x="3" y="11" width="18" height="11" rx="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-1 text-[10px] opacity-75">
                    <svg className="h-3 w-3 text-rimuru-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    </svg>
                    <span>{story.chaptersCount} chương</span>
                  </div>

                  <Link
                    to={`/story/${story.id}`}
                    className="mt-2 flex w-full items-center justify-center gap-1 rounded-btn border border-rimuru-300 bg-rimuru-100/80 py-1 text-[11px] font-bold text-rimuru-800 transition hover:border-rimuru-500 hover:bg-rimuru-500 hover:text-white dark:border-rimuru-800 dark:bg-rimuru-800/70 dark:text-rimuru-100 dark:hover:bg-rimuru-500"
                  >
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                    </svg>
                    <span>Xem truyện</span>
                  </Link>
                </div>
              );
            })}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-xs font-semibold">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 disabled:opacity-40 dark:border-rimuru-800 dark:bg-rimuru-800/50"
                >
                  ‹
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`rounded-btn border px-3 py-1 ${
                      currentPage === p
                        ? 'border-rimuru-500 bg-rimuru-500 text-white'
                        : 'border-rimuru-200 bg-white hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 disabled:opacity-40 dark:border-rimuru-800 dark:bg-rimuru-800/50"
                >
                  ›
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="grid items-stretch gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white p-3 text-xs sm:p-4 lg:h-[448px] dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
            <h3 className="truncate text-sm font-bold text-rimuru-600 dark:text-rimuru-400">Chương mới cập nhật</h3>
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
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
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
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white p-3 text-xs sm:p-4 lg:h-[448px] dark:border-rimuru-800 dark:bg-rimuru-900">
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
          <div className="max-h-[344px] min-h-0 flex-1 space-y-2 overflow-y-auto pb-1.5 pr-0.5 lg:max-h-none">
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
        </div>
      </section>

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
              <img
                src={siteAssets.footer || 'https://i.pinimg.com/736x/29/a8/0b/29a80b9fdd5ff4cfc3eef5476d6740f1.jpg'}
                alt="Ổ Lười Nhỏ Của Meow"
                className="h-full w-full object-cover"
              />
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
            <Link to="/?tab=personal" className="hover:underline">Cá nhân</Link>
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
        onFilterStories={(id) => { setTab('public'); setActiveEditorId(id); }}
      />
    </div>
  );
}
