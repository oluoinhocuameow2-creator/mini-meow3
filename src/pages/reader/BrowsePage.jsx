import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LayoutGrid, List, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { canSeeAuthor, fetchCustomerAccess, fetchHomeData, getCachedSync, toggleStoryFollow } from '../../services/storyService';

export default function BrowsePage() {
  const { customer } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const cachedHome = getCachedSync('home_data');
  const cachedAccess = customer?.id ? getCachedSync(`customer_access_${customer.id}`) : null;
  const [stories, setStories] = useState(() => cachedHome?.stories || []);
  const [allTags, setAllTags] = useState(() => cachedHome?.tags || []);
  const [editors, setEditors] = useState(() => cachedHome?.editors || []);
  const [userAccess, setUserAccess] = useState(() => cachedAccess || null);
  const [loading, setLoading] = useState(() => !cachedHome);

  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [selectedEditor, setSelectedEditor] = useState(() => searchParams.get('editor') || '');
  const [selectedAuthor, setSelectedAuthor] = useState(() => searchParams.get('author') || '');
  const [selectedStatus, setSelectedStatus] = useState(() => searchParams.get('status') || 'all');
  const [sortBy, setSortBy] = useState(() => searchParams.get('sort') || 'newest');
  const [selectedTags, setSelectedTags] = useState(() => {
    const raw = searchParams.get('tag') || '';
    return raw ? raw.split(',').map((t) => t.trim()).filter(Boolean) : [];
  });
  const [viewMode, setViewMode] = useState('grid');

  useEffect(() => {
    let active = true;
    if (!getCachedSync('home_data')) setLoading(true);
    fetchHomeData()
      .then((data) => {
        if (!active) return;
        setStories(data.stories || []);
        setAllTags(data.tags || []);
        setEditors(data.editors || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!customer?.id) {
      setUserAccess(null);
      return;
    }
    fetchCustomerAccess(customer.id).then(setUserAccess).catch(() => {});
  }, [customer?.id]);

  // Sync URL query params when navigated from Tag/Author links.
  useEffect(() => {
    const nextQ = searchParams.get('q') || '';
    const nextEd = searchParams.get('editor') || '';
    const nextAuthor = searchParams.get('author') || '';
    const nextStatus = searchParams.get('status') || 'all';
    const nextSort = searchParams.get('sort') || 'newest';
    const nextTag = searchParams.get('tag') || '';
    setQ(nextQ);
    setSelectedEditor(nextEd);
    setSelectedAuthor(nextAuthor);
    setSelectedStatus(nextStatus);
    setSortBy(nextSort);
    setSelectedTags(nextTag ? nextTag.split(',').map((t) => t.trim()).filter(Boolean) : []);
  }, [searchParams]);

  const editorOptions = useMemo(() => {
    const map = new Map();
    editors.forEach((e) => {
      if (e?.id) map.set(String(e.id), String(e.name || e.id));
    });
    stories.forEach((s) => {
      if (s.uploaderId && !map.has(s.uploaderId)) {
        map.set(s.uploaderId, s.uploaderName || s.uploaderId);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [editors, stories]);

  const unlockedAuthors = useMemo(() => {
    const set = new Set();
    stories.forEach((s) => {
      if (s.author && canSeeAuthor(s.author, stories, userAccess)) {
        set.add(s.author);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [stories, userAccess]);

  const tagOptions = useMemo(() => {
    const set = new Set(allTags);
    stories.forEach((s) => (s.tags || []).forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [allTags, stories]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    const list = stories.filter((s) => {
      if (selectedEditor && s.uploaderId !== selectedEditor) return false;
      if (selectedAuthor && s.author !== selectedAuthor) return false;
      if (selectedStatus === 'full' && s.status !== 'FULL') return false;
      if (selectedStatus === 'ongoing' && s.status === 'FULL') return false;
      if (selectedTags.length > 0) {
        const sTags = s.tags || [];
        if (!selectedTags.every((t) => sTags.includes(t))) return false;
      }
      if (kw) {
        const authorVisible = canSeeAuthor(s.author, stories, userAccess);
        const hay = [
          s.title,
          authorVisible ? s.author : '',
          s.uploaderName,
          ...(s.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'chapters') {
      sorted.sort((a, b) => (b.chaptersCount || 0) - (a.chaptersCount || 0));
    } else if (sortBy === 'words') {
      sorted.sort((a, b) => (b.totalWords || 0) - (a.totalWords || 0));
    } else if (sortBy === 'views') {
      sorted.sort((a, b) => (b.totalViews || 0) - (a.totalViews || 0));
    } else if (sortBy === 'az') {
      sorted.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'vi'));
    } else {
      sorted.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    }
    return sorted;
  }, [stories, q, selectedEditor, selectedAuthor, selectedStatus, selectedTags, sortBy, userAccess]);

  const hasActiveFilters = Boolean(
    q.trim() || selectedEditor || selectedAuthor || selectedStatus !== 'all' || selectedTags.length > 0
  );

  const resetAll = () => {
    setQ('');
    setSelectedEditor('');
    setSelectedAuthor('');
    setSelectedStatus('all');
    setSortBy('newest');
    setSelectedTags([]);
    setSearchParams({});
  };

  const handleToggleFollow = async (e, storyId) => {
    e.preventDefault();
    e.stopPropagation();
    if (!customer?.id) return;
    const isFollowed = Boolean(userAccess?.follows?.[storyId]);
    setUserAccess((prev) => ({
      ...(prev || {}),
      follows: { ...(prev?.follows || {}), [storyId]: !isFollowed },
    }));
    await toggleStoryFollow(customer.id, storyId, !isFollowed).catch(() => {});
  };

  const editorNameById = Object.fromEntries(editorOptions.map((e) => [e.id, e.name]));

  return (
    <div className="space-y-4 pb-10 text-xs">
      <section className="space-y-4 rounded-card border border-rimuru-200 bg-white p-4 sm:p-5 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-rimuru-500" />
            <h1 className="text-base font-extrabold text-rimuru-700 dark:text-rimuru-300">Tìm kiếm nâng cao</h1>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Đặt lại bộ lọc</span>
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-55" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nhập tên truyện, tác giả, tên tag..."
            className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/60"
          />
        </div>

        {editorOptions.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-65">Nhà gõ chữ</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedEditor('')}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  !selectedEditor
                    ? 'border-rimuru-600 bg-rimuru-500 text-white'
                    : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800/60'
                }`}
              >
                Tất cả
              </button>
              {editorOptions.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => setSelectedEditor((prev) => (prev === ed.id ? '' : ed.id))}
                  className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    selectedEditor === ed.id
                      ? 'border-rimuru-600 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800/60'
                  }`}
                >
                  {ed.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider opacity-65">Tác giả</div>
            <select
              value={selectedAuthor}
              onChange={(e) => setSelectedAuthor(e.target.value)}
              className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-2 text-xs font-semibold outline-none dark:border-rimuru-700 dark:bg-rimuru-800/60"
            >
              <option value="">Tất cả tác giả</option>
              {unlockedAuthors.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider opacity-65">Trạng thái</div>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-2 text-xs font-semibold outline-none dark:border-rimuru-700 dark:bg-rimuru-800/60"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="full">Đã hoàn (FULL)</option>
              <option value="ongoing">Đang ra</option>
            </select>
          </div>

          <div>
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider opacity-65">Sắp xếp theo</div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-2 text-xs font-semibold outline-none dark:border-rimuru-700 dark:bg-rimuru-800/60"
            >
              <option value="newest">Mới cập nhật</option>
              <option value="chapters">Nhiều chương nhất</option>
              <option value="words">Nhiều chữ nhất</option>
              <option value="views">Nhiều lượt đọc nhất</option>
              <option value="az">Tên A → Z</option>
            </select>
          </div>

          <div>
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider opacity-65">
              Tags ({tagOptions.length})
            </div>
            <select
              value=""
              onChange={(e) => {
                const val = e.target.value;
                if (val && !selectedTags.includes(val)) {
                  setSelectedTags((prev) => [...prev, val]);
                }
              }}
              className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-2 text-xs font-semibold outline-none dark:border-rimuru-700 dark:bg-rimuru-800/60"
            >
              <option value="">+ Chọn tag để lọc...</option>
              {tagOptions.map((t) => (
                <option key={t} value={t} disabled={selectedTags.includes(t)}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="font-semibold opacity-80">
          {loading ? 'Đang tải thư viện...' : `${filtered.length} truyện phù hợp với bộ lọc`}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            aria-label="Xem dạng lưới"
            className={`rounded-btn border p-1.5 ${
              viewMode === 'grid'
                ? 'border-rimuru-500 bg-rimuru-500 text-white'
                : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-label="Xem dạng danh sách"
            className={`rounded-btn border p-1.5 ${
              viewMode === 'list'
                ? 'border-rimuru-500 bg-rimuru-500 text-white'
                : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
            }`}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-card border border-rimuru-200 bg-white px-3.5 py-2.5 dark:border-rimuru-800 dark:bg-rimuru-900">
          <span className="text-[10px] font-extrabold uppercase opacity-65">Đang lọc theo:</span>
          {selectedEditor && (
            <button
              type="button"
              onClick={() => setSelectedEditor('')}
              className="inline-flex items-center gap-1 rounded-full bg-rimuru-100 px-2.5 py-0.5 text-[11px] font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              <span>{editorNameById[selectedEditor] || selectedEditor}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {selectedAuthor && (
            <button
              type="button"
              onClick={() => setSelectedAuthor('')}
              className="inline-flex items-center gap-1 rounded-full bg-rimuru-100 px-2.5 py-0.5 text-[11px] font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              <span>Tác giả: {selectedAuthor}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {selectedStatus !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedStatus('all')}
              className="inline-flex items-center gap-1 rounded-full bg-rimuru-100 px-2.5 py-0.5 text-[11px] font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              <span>{selectedStatus === 'full' ? 'Đã hoàn' : 'Đang ra'}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {selectedTags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTags((prev) => prev.filter((x) => x !== t))}
              className="inline-flex items-center gap-1 rounded-full bg-rimuru-100 px-2.5 py-0.5 text-[11px] font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              <span>#{t}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={resetAll}
            className="ml-auto text-[11px] font-bold text-rose-500 hover:underline"
          >
            Xóa tất cả
          </button>
        </div>
      )}

      {!loading && filtered.length === 0 ? (
        <div className="rounded-card border border-dashed border-rimuru-300 bg-white p-10 text-center opacity-75 dark:border-rimuru-700 dark:bg-rimuru-900">
          Không tìm thấy truyện nào khớp với bộ lọc hiện tại.
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filtered.map((s) => {
            const authorUnlocked = canSeeAuthor(s.author, stories, userAccess);
            const isFollowed = Boolean(userAccess?.follows?.[s.id]);
            return (
              <Link
                key={s.id}
                to={`/story/${s.id}`}
                className="group flex flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white transition hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-rimuru-100 dark:bg-rimuru-800">
                  {s.cover && (
                    <img
                      src={s.cover}
                      alt={s.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  )}
                  <span
                    className={`absolute left-2 top-2 rounded-tag px-2 py-0.5 text-[10px] font-extrabold text-white shadow ${
                      s.status === 'FULL' ? 'bg-rimuru-500' : 'bg-amber-500'
                    }`}
                  >
                    {s.status === 'FULL' ? 'FULL' : 'Đang ra'}
                  </span>
                  {customer?.id && (
                    <button
                      type="button"
                      onClick={(e) => handleToggleFollow(e, s.id)}
                      className={`absolute bottom-2 right-2 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-sm ${
                        isFollowed
                          ? 'border-rose-400 bg-rose-500 text-white'
                          : 'border-white/80 bg-white/90 text-rimuru-700 dark:bg-rimuru-900/90 dark:text-rimuru-200'
                      }`}
                    >
                      {isFollowed ? '♥ Đã theo dõi' : '♡ Theo dõi'}
                    </button>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-2.5">
                  {s.uploaderName && (
                    <span className="mb-1 inline-block w-fit max-w-full truncate rounded-full bg-rimuru-50 px-2 py-0.5 text-[10px] font-semibold text-rimuru-600 dark:bg-rimuru-800 dark:text-rimuru-300">
                      {s.uploaderName}
                    </span>
                  )}
                  <h3 className="line-clamp-2 text-xs font-extrabold leading-snug">{s.title}</h3>
                  <div className="mt-1 truncate text-[11px] opacity-75">
                    {authorUnlocked ? s.author : '🔒 Tác giả chưa mở khóa'}
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-2 text-[10px] font-semibold opacity-70">
                    <span>{s.chaptersCount} chương</span>
                    {s.totalWords > 0 && <span>{s.totalWords.toLocaleString('vi-VN')} chữ</span>}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((s) => {
            const authorUnlocked = canSeeAuthor(s.author, stories, userAccess);
            return (
              <Link
                key={s.id}
                to={`/story/${s.id}`}
                className="flex items-start gap-3 rounded-card border border-rimuru-200 bg-white p-3 transition hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-900"
              >
                <div className="h-24 w-16 shrink-0 overflow-hidden rounded-btn bg-rimuru-100 dark:bg-rimuru-800">
                  {s.cover && <img src={s.cover} alt={s.title} loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate text-sm font-extrabold">{s.title}</h3>
                    <span
                      className={`rounded-tag px-1.5 py-0.5 text-[10px] font-bold text-white ${
                        s.status === 'FULL' ? 'bg-rimuru-500' : 'bg-amber-500'
                      }`}
                    >
                      {s.status === 'FULL' ? 'FULL' : 'Đang ra'}
                    </span>
                  </div>
                  <div className="text-[11px] opacity-75">
                    {authorUnlocked ? s.author : '🔒 Tác giả chưa mở khóa'}
                    {s.uploaderName ? ` · ${s.uploaderName}` : ''}
                  </div>
                  {s.summary && <p className="line-clamp-2 text-[11px] opacity-80">{s.summary}</p>}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] font-semibold opacity-70">
                    <span>{s.chaptersCount} chương</span>
                    {s.totalWords > 0 && <span>· {s.totalWords.toLocaleString('vi-VN')} chữ</span>}
                    {s.tags?.slice(0, 4).map((t) => (
                      <span key={t} className="rounded-tag bg-rimuru-50 px-1.5 py-0.5 text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
