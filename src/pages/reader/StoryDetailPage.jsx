import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/api';
import EditorModal from '../../components/EditorModal';
import {
  canSeeAuthor,
  clearStoryCache,
  deleteStoryComment,
  deleteStoryReply,
  fetchCustomerAccess,
  fetchHomeData,
  fetchStoryCommunity,
  fetchStoryDetail,
  postStoryComment,
  postStoryReply,
  setStoryReaction,
  toggleStoryFollow,
} from '../../services/storyService';

const REACTIONS = ['❤️', '🔥', '😭', '😂', '😻', '👏', '⭐', '🤯', '🥰', '🥺', '🤔', '💀', '😍', '😱'];

function getEndingBadge(endBadge) {
  const key = String(endBadge || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s_-]+/g, '');
  if (['het', 'end', 'ended', 'complete', 'completed'].includes(key)) return { label: 'Hết', kind: 'end' };
  if (['ngangraw', 'raw', 'pauseatraw'].includes(key)) return { label: 'Ngang raw', kind: 'raw' };
  return null;
}

export default function StoryDetailPage() {
  const { storyId } = useParams();
  const { customer, refreshWallet } = useAuth();
  const [story, setStory] = useState(null);
  const [comments, setComments] = useState([]);
  const [reactions, setReactions] = useState({});
  const [loading, setLoading] = useState(true);
  const [followed, setFollowed] = useState(false);
  const [ownedFull, setOwnedFull] = useState(false);
  const [ownedChapters, setOwnedChapters] = useState({});
  const [staffRole, setStaffRole] = useState('');
  const [earnedPoints, setEarnedPoints] = useState(0);
  const [continueChapId, setContinueChapId] = useState('');
  const [order, setOrder] = useState('newest');
  const [chapterQuery, setChapterQuery] = useState('');
  const [commentText, setCommentText] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [busyBuy, setBusyBuy] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedChaps, setSelectedChaps] = useState({});
  const [rangeText, setRangeText] = useState('');
  const [userAccess, setUserAccess] = useState(null);
  const [allStories, setAllStories] = useState([]);
  const [editors, setEditors] = useState([]);
  const [viewingEditor, setViewingEditor] = useState(null);
  const [replyOpenId, setReplyOpenId] = useState('');
  const [replyText, setReplyText] = useState('');
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchStoryDetail(storyId),
      fetchStoryCommunity(storyId).catch(() => ({ comments: [], reactions: {} })),
      fetchHomeData().catch(() => ({ stories: [], editors: [] })),
    ])
      .then(([d, comm, home]) => {
        if (!active) return;
        setStory(d);
        setComments(comm.comments || []);
        setReactions(comm.reactions || {});
        setAllStories(home.stories || []);
        setEditors(home.editors || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [storyId]);

  const reloadAccess = async () => {
    if (!customer?.id) {
      setFollowed(false);
      setOwnedFull(false);
      setOwnedChapters({});
      setStaffRole('');
      setEarnedPoints(0);
      setContinueChapId('');
      setUserAccess(null);
      return;
    }
    const acc = await fetchCustomerAccess(customer.id);
    setUserAccess(acc);
    setFollowed(Boolean(acc.follows?.[storyId]));
    const hasFull = Boolean(acc.books?.[storyId] || acc.purchases?.[`full_${storyId}`]);
    setOwnedFull(hasFull);
    setOwnedChapters(acc.chapterVip?.[storyId] || {});
    setStaffRole(acc.staffRole || '');
    setEarnedPoints(acc.earnedPoints || 0);
    setContinueChapId(String(acc.readingHistory?.[storyId]?.chapterId || ''));
  };

  useEffect(() => {
    reloadAccess();
  }, [customer?.id, storyId]);

  const handleToggleFollow = async () => {
    if (!customer?.id) {
      setActionMsg('Vui lòng đăng nhập để theo dõi truyện.');
      return;
    }
    const next = !followed;
    setFollowed(next);
    try {
      await toggleStoryFollow(customer.id, storyId, next);
      setActionMsg(next ? 'Đã thêm vào danh sách theo dõi.' : 'Đã bỏ theo dõi truyện.');
    } catch {
      setFollowed(!next);
      setActionMsg('Không cập nhật được trạng thái theo dõi.');
    }
  };

  const handleBuyFull = async () => {
    if (!customer?.id) {
      setActionMsg('Vui lòng đăng nhập trước khi mua full bộ.');
      return;
    }
    setBusyBuy(true);
    setActionMsg('');
    try {
      await workerApi.purchaseStory({ customerId: customer.id, storyId, type: 'full' });
      setOwnedFull(true);
      clearStoryCache(`wallet_extra_${customer.id}`);
      await refreshWallet(customer.id);
      setActionMsg('Mua full bộ thành công! Chúc bạn đọc truyện vui vẻ.');
    } catch (e) {
      setActionMsg(e.message || 'Mua full bộ thất bại.');
    } finally {
      setBusyBuy(false);
    }
  };

  const handleReaction = async (emoji) => {
    const userKey = customer?.id || 'guest_reader';
    setReactions((prev) => ({ ...prev, [emoji]: (prev[emoji] || 0) + 1 }));
    try {
      await setStoryReaction(storyId, userKey, emoji);
      const comm = await fetchStoryCommunity(storyId);
      setReactions(comm.reactions || {});
    } catch {
      setActionMsg('Không lưu được cảm xúc.');
    }
  };

  const handlePostComment = async (e) => {
    e.preventDefault();
    const txt = commentText.trim();
    if (!txt) return;
    if (!customer?.id) {
      setActionMsg('Vui lòng đăng nhập để gửi bình luận.');
      return;
    }
    setCommentText('');
    try {
      const res = await postStoryComment(storyId, {
        customerId: customer.id,
        author: customer.name,
        text: txt,
      });
      setComments((prev) => [
        {
          id: res?.name || String(Date.now()),
          customerId: customer.id,
          author: customer.name,
          avatar: customer.profileAvatar || '',
          text: txt,
          replies: [],
          createdAt: Date.now(),
        },
        ...prev,
      ]);
    } catch {
      setActionMsg('Gửi bình luận thất bại.');
    }
  };

  const handleSendReply = async (commentId) => {
    const txt = replyText.trim();
    if (!txt) return;
    if (!customer?.id) {
      setActionMsg('Vui lòng đăng nhập để trả lời.');
      return;
    }
    setReplyText('');
    setReplyOpenId('');
    try {
      await postStoryReply(storyId, commentId, {
        customerId: customer.id,
        author: customer.name,
        text: txt,
      });
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                replies: [
                  ...(c.replies || []),
                  { id: String(Date.now()), customerId: customer.id, author: customer.name, text: txt, createdAt: Date.now() },
                ],
              }
            : c
        )
      );
    } catch {
      setActionMsg('Không gửi được trả lời.');
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await deleteStoryComment(storyId, commentId, customer?.id || '');
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch {
      setActionMsg('Xóa bình luận thất bại.');
    }
  };

  const handleDeleteReply = async (commentId, replyId) => {
    try {
      await deleteStoryReply(storyId, commentId, replyId, customer?.id || '');
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, replies: (c.replies || []).filter((r) => r.id !== replyId) }
            : c
        )
      );
    } catch {
      setActionMsg('Xóa câu trả lời thất bại.');
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-xs opacity-70">Đang tải thông tin truyện...</div>;
  }

  const chapters = story?.chapters || [];
  const isStaff = Boolean(staffRole) || (Boolean(customer?.id) && story?.uploaderId === customer.id);
  const uploaderEditor =
    editors.find((e) => e.id === story?.uploaderId) ||
    (story?.uploaderId
      ? { id: story.uploaderId, name: story.uploaderName || story.uploaderId, avatar: '', bio: '' }
      : null);
  const isChapUnlocked = (c) => {
    if (isStaff || ownedFull || Boolean(ownedChapters[c.id])) return true;
    if (c.requiredPoints > 0 && earnedPoints >= c.requiredPoints) return true;
    return !(c.vip && c.price > 0);
  };

  const buyableChaps = chapters.filter((c) => !isChapUnlocked(c) && c.price > 0);
  const pickedChapList = buyableChaps.filter((c) => selectedChaps[c.id]);
  const bulkTotal = pickedChapList.reduce((s, c) => s + (c.price || 0), 0);

  const applyRangeSelect = () => {
    const wanted = new Set();
    rangeText
      .split(/[\s,;]+/)
      .filter(Boolean)
      .forEach((part) => {
        const m = part.match(/^(\d+)-(\d+)$/);
        if (m) {
          const a = Number(m[1]);
          const b = Number(m[2]);
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) wanted.add(String(i));
        } else {
          wanted.add(part.trim());
        }
      });
    const next = {};
    buyableChaps.forEach((c) => {
      const numMatch = String(c.id).match(/\d+/);
      if (wanted.has(String(c.id)) || (numMatch && wanted.has(numMatch[0]))) {
        next[c.id] = true;
      }
    });
    setSelectedChaps(next);
  };

  const handleBuySelectedChaps = async () => {
    if (!customer?.id) {
      setActionMsg('Vui lòng đăng nhập trước khi mua chương.');
      return;
    }
    if (pickedChapList.length === 0) return;
    setBusyBuy(true);
    setActionMsg('');
    try {
      const res = await workerApi.purchaseBulk({
        customerId: customer.id,
        mode: 'chapters',
        storyId,
        chapterIds: pickedChapList.map((c) => c.id),
      });
      setSelectedChaps({});
      setBulkMode(false);
      clearStoryCache(`wallet_extra_${customer.id}`);
      await Promise.all([refreshWallet(customer.id), reloadAccess()]);
      setActionMsg(`Đã mở khóa ${res.boughtCount} chương (${Number(res.total).toLocaleString('vi-VN')}đ)!`);
    } catch (e) {
      setActionMsg(e.message || 'Mua chương thất bại.');
    } finally {
      setBusyBuy(false);
    }
  };

  const list = [...chapters]
    .filter((c) => c.title.toLowerCase().includes(chapterQuery.toLowerCase()))
    .sort((a, b) => (order === 'newest' ? Number(b.id) - Number(a.id) : Number(a.id) - Number(b.id)));

  const firstChapId = chapters[0]?.id || '1';
  const totalWords = chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0);
  const totalViews = chapters.reduce((sum, c) => sum + (c.views || 0), 0);
  const retailTotal = chapters.reduce((sum, c) => sum + (c.vip ? c.price : 0), 0);

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-rimuru-200 bg-white px-4 py-2.5 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-semibold">
          <Link to="/" className="text-rimuru-600 hover:underline dark:text-rimuru-400">Trang chủ</Link>
          <span className="opacity-45">/</span>
          <span className="truncate">{story?.title || storyId}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(window.location.href).catch(() => {});
            setCopiedShare(true);
            setTimeout(() => setCopiedShare(false), 1500);
          }}
          className="shrink-0 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/50"
        >
          {copiedShare ? '✓ Đã chép link' : '🔗 Chia sẻ'}
        </button>
      </div>

      {actionMsg && (
        <div className="rounded-card border border-rimuru-300 bg-rimuru-100 px-4 py-2.5 text-xs font-semibold dark:border-rimuru-800 dark:bg-rimuru-800">
          {actionMsg}
        </div>
      )}

      <section className="rounded-card border border-rimuru-200 bg-white p-5 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="grid gap-5 md:grid-cols-12">
          <div className="space-y-2 md:col-span-3">
            <div className="aspect-[3/4] w-full overflow-hidden rounded-card border border-rimuru-200 bg-rimuru-100/70 dark:border-rimuru-800 dark:bg-rimuru-800/50">
              {story?.cover && (
                <img src={story.cover} alt={story.title} className="h-full w-full object-cover" />
              )}
            </div>
            <button
              type="button"
              onClick={handleToggleFollow}
              className={`w-full rounded-btn border py-2 text-xs font-semibold ${
                followed ? 'border-rimuru-500 bg-rimuru-500 text-white' : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/50'
              }`}
            >
              {followed ? 'Đang theo dõi' : 'Theo dõi'}
            </button>
          </div>

          <div className="space-y-3 md:col-span-9">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold">{story?.title || storyId}</h1>
              {story?.blogUrl && (
                <a
                  href={story.blogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-tag border border-rimuru-300 bg-rimuru-50 px-2 py-0.5 text-[11px] font-semibold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
                >
                  ↗ Link gốc
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs opacity-85">
              <span>
                Tác giả:{' '}
                {canSeeAuthor(story?.author, allStories, userAccess) ? (
                  <Link
                    to={`/?author=${encodeURIComponent(story.author)}`}
                    className="font-bold text-rimuru-600 hover:underline dark:text-rimuru-300"
                  >
                    {story.author}
                  </Link>
                ) : (
                  'Tác giả chưa mở khóa (mua truyện để xem)'
                )}
              </span>
              {uploaderEditor && (
                <span>
                  Người đăng:{' '}
                  <button
                    type="button"
                    onClick={() => setViewingEditor(uploaderEditor)}
                    className="font-bold text-rimuru-600 hover:underline dark:text-rimuru-300"
                  >
                    {uploaderEditor.name}
                  </button>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 text-xs sm:grid-cols-4 dark:border-rimuru-800 dark:bg-rimuru-800/40">
              <div>Trạng thái: <strong>{story?.status || 'ĐANG RA'}</strong></div>
              <div>Số chương: <strong>{chapters.length}</strong></div>
              <div>Tổng số chữ: <strong>{totalWords.toLocaleString('vi-VN')}</strong></div>
              <div>Lượt đọc: <strong>{totalViews.toLocaleString('vi-VN')}</strong></div>
            </div>

            <div className="grid gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 text-xs sm:grid-cols-3 dark:border-rimuru-800 dark:bg-rimuru-800/40">
              <div>
                <div className="opacity-70">Tổng giá chương lẻ</div>
                <strong>{retailTotal ? `${retailTotal.toLocaleString('vi-VN')}đ` : 'Chưa cập nhật'}</strong>
              </div>
              <div>
                <div className="opacity-70">Giá full bộ</div>
                <strong>{story?.fullPrice ? `${story.fullPrice.toLocaleString('vi-VN')}đ` : 'Chưa cập nhật'}</strong>
              </div>
              <button
                type="button"
                disabled={busyBuy || ownedFull || isStaff || !story?.fullPrice}
                onClick={handleBuyFull}
                className="rounded-btn bg-rimuru-500 px-3 py-2 font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50"
              >
                {ownedFull || isStaff ? 'Đã có Full bộ' : busyBuy ? 'Đang mua...' : 'Mua full bộ'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(story?.tags || []).map((t) => (
                <span key={t} className="rounded-tag border border-rimuru-200 bg-rimuru-100 px-2 py-0.5 text-[11px] dark:border-rimuru-800 dark:bg-rimuru-800">
                  {t}
                </span>
              ))}
            </div>

            {story?.summary && (
              <div className="space-y-1">
                <p
                  className={`whitespace-pre-line text-xs leading-relaxed opacity-85 ${
                    !summaryExpanded && story.summary.length > 260 ? 'line-clamp-4' : ''
                  }`}
                >
                  {story.summary}
                </p>
                {story.summary.length > 260 && (
                  <button
                    type="button"
                    onClick={() => setSummaryExpanded((v) => !v)}
                    className="text-[11px] font-bold text-rimuru-600 hover:underline dark:text-rimuru-400"
                  >
                    {summaryExpanded ? 'Thu gọn ⌃' : 'Xem thêm ⌄'}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <Link to={`/read/${storyId}/${firstChapId}`} className="rounded-btn bg-rimuru-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rimuru-600">
                Đọc từ đầu
              </Link>
              {continueChapId && (
                <Link to={`/read/${storyId}/${continueChapId}`} className="rounded-btn border border-rimuru-400 bg-rimuru-100 px-4 py-2 text-xs font-semibold text-rimuru-700 hover:bg-rimuru-200 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                  Đọc tiếp (Chương {continueChapId})
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-4 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="mb-2 font-bold">BẠN CẢM THẤY THẾ NÀO?</div>
        <div className="flex flex-wrap gap-1.5">
          {REACTIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleReaction(r)}
              className="flex items-center gap-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 text-sm hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
            >
              <span>{r}</span>
              {reactions[r] ? <span className="text-[11px] font-semibold">{reactions[r]}</span> : null}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-card border border-rimuru-200 bg-white p-4 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="mb-3 font-bold">Góc nhỏ tâm sự · {comments.length}</div>
        <div className="max-h-80 space-y-2 overflow-y-auto pb-1.5">
          {comments.length === 0 ? (
            <div className="opacity-70">Chưa có bình luận nào.</div>
          ) : (
            comments.map((c) => {
              const canDel = Boolean(staffRole || (customer?.id && c.customerId === customer.id));
              return (
                <div key={c.id} className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {c.avatar && <img src={c.avatar} alt={c.author} className="h-5 w-5 shrink-0 rounded-full object-cover" />}
                      <div className="truncate font-bold text-rimuru-600 dark:text-rimuru-400">{c.author}</div>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] opacity-75">
                      <button type="button" onClick={() => { setReplyOpenId(replyOpenId === c.id ? '' : c.id); setReplyText(''); }} className="hover:text-rimuru-500">
                        Trả lời
                      </button>
                      {canDel && (
                        <button type="button" onClick={() => handleDeleteComment(c.id)} className="text-rose-500 hover:underline">
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 opacity-90">{c.text}</div>

                  {(c.replies || []).length > 0 && (
                    <div className="mt-2 space-y-1.5 border-l-2 border-rimuru-300 pl-2.5 dark:border-rimuru-700">
                      {c.replies.map((r) => {
                        const canDelReply = Boolean(staffRole || (customer?.id && r.customerId === customer.id));
                        return (
                          <div key={r.id} className="flex items-start justify-between gap-2 rounded bg-white/80 px-2 py-1 dark:bg-rimuru-900/70">
                            <div className="min-w-0">
                              <span className="font-bold text-rimuru-600 dark:text-rimuru-400">{r.author}: </span>
                              <span className="break-words">{r.text}</span>
                            </div>
                            {canDelReply && (
                              <button
                                type="button"
                                onClick={() => handleDeleteReply(c.id, r.id)}
                                className="shrink-0 text-[10px] font-semibold text-rose-500 hover:underline"
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {replyOpenId === c.id && (
                    <div className="mt-2 flex gap-1.5">
                      <input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        maxLength={700}
                        placeholder="Nhập câu trả lời..."
                        className="flex-1 rounded-btn border border-rimuru-200 bg-white px-2.5 py-1 outline-none dark:border-rimuru-700 dark:bg-rimuru-900"
                      />
                      <button type="button" onClick={() => handleSendReply(c.id)} className="rounded-btn bg-rimuru-500 px-3 py-1 font-semibold text-white">
                        Gửi
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        <form onSubmit={handlePostComment} className="mt-3 flex gap-2">
          <input
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            maxLength={1000}
            placeholder="Viết vài dòng cảm nhận dễ thương..."
            className="flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
          />
          <button type="submit" className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white hover:bg-rimuru-600">
            Gửi
          </button>
        </form>
      </section>

      {(() => {
        const authorOpen = canSeeAuthor(story?.author, allStories, userAccess);
        const related = allStories
          .filter((s) => s.id !== storyId && ((authorOpen && story?.author && s.author === story.author) || (s.tags || []).some((t) => (story?.tags || []).includes(t))))
          .slice(0, 6);
        if (related.length === 0) return null;
        return (
          <section className="rounded-card border border-rimuru-200 bg-white p-4 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
            <div className="mb-3 font-bold">Truyện liên quan</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
              {related.map((s) => (
                <Link key={s.id} to={`/story/${s.id}`} className="group space-y-1.5 rounded-btn border border-rimuru-200 p-2 hover:border-rimuru-500 dark:border-rimuru-800">
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-btn bg-rimuru-100 dark:bg-rimuru-800">
                    {s.cover && <img src={s.cover} alt={s.title} loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                  <div className="line-clamp-2 font-bold group-hover:text-rimuru-500">{s.title}</div>
                </Link>
              ))}
            </div>
          </section>
        );
      })()}

      <section className="rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Danh sách chương · {chapters.length}</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {buyableChaps.length > 0 && (
              <button
                type="button"
                onClick={() => { setBulkMode((v) => !v); setSelectedChaps({}); }}
                className={`rounded-btn border px-2.5 py-1.5 font-semibold ${bulkMode ? 'border-rimuru-500 bg-rimuru-500 text-white' : 'border-rimuru-300 bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800'}`}
              >
                {bulkMode ? 'Đóng mua nhiều' : 'Mua chương lẻ'}
              </button>
            )}
            <input
              value={chapterQuery}
              onChange={(e) => setChapterQuery(e.target.value)}
              placeholder="Tìm số chương hoặc tên chương..."
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1.5 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
            />
            <button type="button" onClick={() => setOrder('newest')} className={`rounded-btn border px-2.5 py-1.5 ${order === 'newest' ? 'border-rimuru-500 bg-rimuru-500 text-white' : 'border-rimuru-200 dark:border-rimuru-800'}`}>Mới nhất</button>
            <button type="button" onClick={() => setOrder('oldest')} className={`rounded-btn border px-2.5 py-1.5 ${order === 'oldest' ? 'border-rimuru-500 bg-rimuru-500 text-white' : 'border-rimuru-200 dark:border-rimuru-800'}`}>Cũ nhất</button>
          </div>
        </div>

        {bulkMode && (
          <div className="mb-3 space-y-2 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 text-xs dark:border-rimuru-800 dark:bg-rimuru-800/40">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={rangeText}
                onChange={(e) => setRangeText(e.target.value)}
                placeholder="Nhập dãy chương, ví dụ 1-10, 15"
                className="flex-1 rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none dark:border-rimuru-700 dark:bg-rimuru-900"
              />
              <button type="button" onClick={applyRangeSelect} className="rounded-btn border border-rimuru-300 bg-white px-2.5 py-1.5 font-semibold dark:border-rimuru-700 dark:bg-rimuru-900">
                Chọn dãy
              </button>
              <button
                type="button"
                onClick={() => {
                  const all = {};
                  buyableChaps.forEach((c) => { all[c.id] = true; });
                  setSelectedChaps(all);
                }}
                className="rounded-btn border border-rimuru-300 bg-white px-2.5 py-1.5 font-semibold dark:border-rimuru-700 dark:bg-rimuru-900"
              >
                Chọn hết · {buyableChaps.length}
              </button>
              <button
                type="button"
                disabled={busyBuy || pickedChapList.length === 0}
                onClick={handleBuySelectedChaps}
                className="rounded-btn bg-rimuru-500 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                {busyBuy ? 'Đang mua...' : `Mua ${pickedChapList.length} chương · ${bulkTotal.toLocaleString('vi-VN')}đ`}
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          {list.map((c) => {
            const unlocked = isChapUnlocked(c);
            const canCheck = bulkMode && !unlocked && c.price > 0;
            return canCheck ? (
              <label
                key={c.id}
                className="flex cursor-pointer items-center justify-between rounded-btn border border-rimuru-300 bg-rimuru-50 px-3 py-2.5 text-xs dark:border-rimuru-700 dark:bg-rimuru-800/50"
              >
                <span className="flex min-w-0 items-center gap-2 pr-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedChaps[c.id])}
                    onChange={() => setSelectedChaps((prev) => ({ ...prev, [c.id]: !prev[c.id] }))}
                  />
                  <span className="truncate">{c.title}</span>
                </span>
                <span className="shrink-0 rounded-tag bg-rimuru-500 px-2 py-0.5 text-[10px] font-bold text-white">
                  {c.price.toLocaleString('vi-VN')}đ
                </span>
              </label>
            ) : (
              <Link
                key={c.id}
                to={`/read/${storyId}/${c.id}`}
                className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2.5 text-xs hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                  <span className="truncate">{c.title}</span>
                  {(() => {
                    const eb = getEndingBadge(c.endBadge);
                    if (!eb) return null;
                    return (
                      <span
                        className={`shrink-0 rounded-tag px-1.5 py-0.5 text-[9px] font-bold ${
                          eb.kind === 'end'
                            ? 'bg-emerald-500 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        {eb.label}
                      </span>
                    );
                  })()}
                </span>
                <span className={`shrink-0 rounded-tag px-2 py-0.5 text-[10px] font-bold ${!unlocked ? 'bg-rimuru-500 text-white' : 'bg-rimuru-100 text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200'}`}>
                  {!c.vip ? 'FREE' : unlocked ? 'ĐÃ MỞ' : c.requiredPoints > 0 ? `${c.requiredPoints} điểm · ${c.price.toLocaleString('vi-VN')}đ` : `${c.price.toLocaleString('vi-VN')}đ`}
                </span>
              </Link>
            );
          })}
        </div>
      </section>
      <EditorModal editor={viewingEditor} stories={allStories} onClose={() => setViewingEditor(null)} />
    </div>
  );
}
