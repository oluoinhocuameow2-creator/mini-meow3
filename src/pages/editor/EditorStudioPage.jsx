import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/api';
import {
  clearStoryCache,
  fetchCustomerAccess,
  fetchHomeData,
  fetchStoryDetail,
  fetchWalletExtra,
} from '../../services/storyService';
import { compressImageToWebp, getDataUrlKb, uploadWebpToStorage } from '../../utils/imageWebp';

const INPUT_CLS =
  'w-full rounded-btn border border-rimuru-200 bg-rimuru-50/80 px-3 py-2 text-xs outline-none focus:border-rimuru-500 focus:bg-white dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:focus:bg-rimuru-900';

const QUICK_CHAP_PRICES = [0, 1000, 2000, 3000, 5000];

export default function EditorStudioPage() {
  const { customer, balance, refreshWallet } = useAuth();
  const [checking, setChecking] = useState(true);
  const [isEditor, setIsEditor] = useState(false);
  const [tab, setTab] = useState('stories');
  const [myStories, setMyStories] = useState([]);
  const [selectedStoryId, setSelectedStoryId] = useState('');
  const [storyChapters, setStoryChapters] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  const [editingStoryId, setEditingStoryId] = useState('');
  const [storyTitle, setStoryTitle] = useState('');
  const [storyAuthor, setStoryAuthor] = useState('');
  const [storyStatus, setStoryStatus] = useState('ĐANG RA');
  const [storyFullPrice, setStoryFullPrice] = useState('');
  const [storyTags, setStoryTags] = useState('');
  const [storySummary, setStorySummary] = useState('');
  const [storyCover, setStoryCover] = useState('');

  const [chapId, setChapId] = useState('');
  const [chapTitle, setChapTitle] = useState('');
  const [chapPrice, setChapPrice] = useState('0');
  const [chapReqPoints, setChapReqPoints] = useState('0');
  const [chapContent, setChapContent] = useState('');
  const [confirmDelChapId, setConfirmDelChapId] = useState('');

  const [bulkFromChap, setBulkFromChap] = useState('1');
  const [bulkPriceVal, setBulkPriceVal] = useState('2000');

  const [edName, setEdName] = useState('');
  const [edBio, setEdBio] = useState('');
  const [donateLogs, setDonateLogs] = useState([]);

  const loadData = async () => {
    if (!customer?.id) {
      setIsEditor(false);
      setChecking(false);
      return;
    }
    setChecking(true);
    try {
      clearStoryCache();
      const [acc, home, wExtra] = await Promise.all([
        fetchCustomerAccess(customer.id),
        fetchHomeData(),
        fetchWalletExtra(customer.id).catch(() => ({ transactions: [] })),
      ]);
      const allowed = Boolean(acc?.isEditor);
      setIsEditor(allowed);
      if (acc?.editorProfile) {
        setEdName(acc.editorProfile.name || customer.name || '');
        setEdBio(acc.editorProfile.bio || '');
      } else {
        setEdName(customer.name || '');
      }
      const mine = (home?.stories || []).filter((s) => s.uploaderId === customer.id);
      setMyStories(mine);
      if (mine[0]?.id && (!selectedStoryId || !mine.some((s) => s.id === selectedStoryId))) {
        setSelectedStoryId(mine[0].id);
      }
      setDonateLogs((wExtra?.transactions || []).filter((t) => t.type === 'donate_in'));
    } catch {
      setStatusMsg('Không tải được dữ liệu Nhà edit.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [customer?.id]);

  useEffect(() => {
    if (!selectedStoryId) {
      setStoryChapters([]);
      return;
    }
    fetchStoryDetail(selectedStoryId)
      .then((d) => setStoryChapters(d?.chapters || []))
      .catch(() => setStoryChapters([]));
  }, [selectedStoryId]);

  const resetStoryForm = () => {
    setEditingStoryId('');
    setStoryTitle('');
    setStoryAuthor('');
    setStoryStatus('ĐANG RA');
    setStoryFullPrice('');
    setStoryTags('');
    setStorySummary('');
    setStoryCover('');
  };

  const handleLoadStoryEdit = async () => {
    if (!selectedStoryId) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const detail = await fetchStoryDetail(selectedStoryId);
      setEditingStoryId(selectedStoryId);
      setStoryTitle(detail.title || '');
      setStoryAuthor(detail.author || '');
      setStoryStatus(detail.status || 'ĐANG RA');
      setStoryFullPrice(detail.fullPrice ? String(detail.fullPrice) : '');
      setStoryTags((detail.tags || []).join(', '));
      setStorySummary(detail.summary || '');
      setStoryCover(detail.cover || '');
      setStatusMsg(`Đang sửa truyện "${detail.title}".`);
    } catch {
      setStatusMsg('Không tải được thông tin truyện.');
    } finally {
      setBusy(false);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    setStatusMsg('');
    try {
      const webp = await compressImageToWebp(file, 720, 0.8, 180000);
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: 'stories',
        itemId: editingStoryId || `draft_${Date.now()}`,
        customerId: customer?.id,
      });
      setStoryCover(savedUrl);
      setStatusMsg(savedUrl.startsWith('https://') ? 'Đã lưu ảnh bìa.' : `Đã tối ưu ảnh bìa · ${getDataUrlKb(webp)} KB.`);
    } catch (err) {
      setStatusMsg(err.message || 'Không xử lý được ảnh bìa.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveStory = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await workerApi.saveStory({
        storyId: editingStoryId || undefined,
        title: storyTitle,
        author: storyAuthor,
        status: storyStatus,
        fullPrice: Number(storyFullPrice) || 0,
        tags: storyTags,
        summary: storySummary,
        cover: storyCover,
      });
      clearStoryCache();
      resetStoryForm();
      setSelectedStoryId(res.storyId);
      setStatusMsg(`Đã lưu truyện "${res.info.title}".`);
      await loadData();
    } catch (e) {
      setStatusMsg(e.message || 'Lưu truyện thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadChapEdit = async (cid) => {
    if (!selectedStoryId || !cid) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await workerApi.adminGetChapter(selectedStoryId, cid);
      const ch = res?.chapter;
      setChapId(cid);
      setChapTitle(ch?.title || '');
      setChapPrice(String(ch?.price ?? 0));
      setChapReqPoints(String(ch?.requiredPoints ?? ch?.pointsRequired ?? ch?.points ?? 0));
      setChapContent(ch?.content || ch?.text || '');
      setStatusMsg(`Đang sửa chương ${cid}.`);
    } catch (e) {
      setStatusMsg(e.message || 'Không tải được nội dung chương.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChapter = async (cid) => {
    if (!selectedStoryId || !cid) return;
    setBusy(true);
    setStatusMsg('');
    try {
      await workerApi.deleteChapter(selectedStoryId, cid);
      clearStoryCache();
      setConfirmDelChapId('');
      setStoryChapters((prev) => prev.filter((c) => String(c.id) !== String(cid)));
      if (String(chapId) === String(cid)) {
        setChapId('');
        setChapTitle('');
        setChapPrice('0');
        setChapReqPoints('0');
        setChapContent('');
      }
      setStatusMsg(`Đã xóa chương ${cid}.`);
      await loadData();
    } catch (e) {
      setStatusMsg(e.message || 'Xóa chương thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveChapter = async () => {
    if (!selectedStoryId) {
      setStatusMsg('Hãy chọn hoặc đăng truyện trước.');
      return;
    }
    setBusy(true);
    setStatusMsg('');
    try {
      const priceNum = Number(chapPrice) || 0;
      const reqPtsNum = Math.max(0, Math.floor(Number(chapReqPoints) || 0));
      await workerApi.saveChapter({
        storyId: selectedStoryId,
        chapterId: chapId,
        title: chapTitle,
        price: priceNum,
        requiredPoints: reqPtsNum,
        vip: priceNum > 0 || reqPtsNum > 0,
        content: chapContent,
      });
      clearStoryCache();
      setChapId('');
      setChapTitle('');
      setChapPrice('0');
      setChapReqPoints('0');
      setChapContent('');
      setStatusMsg('Đã lưu chương thành công.');
      const detail = await fetchStoryDetail(selectedStoryId);
      setStoryChapters(detail?.chapters || []);
      await loadData();
    } catch (e) {
      setStatusMsg(e.message || 'Lưu chương thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkPrice = async () => {
    if (!selectedStoryId) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await workerApi.bulkPrice({
        storyId: selectedStoryId,
        fromChapter: Number(bulkFromChap) || 1,
        price: Number(bulkPriceVal) || 0,
      });
      clearStoryCache();
      const detail = await fetchStoryDetail(selectedStoryId);
      setStoryChapters(detail?.chapters || []);
      setStatusMsg(`Đã cập nhật giá ${res.updatedCount} chương.`);
    } catch (e) {
      setStatusMsg(e.message || 'Đặt giá thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBio = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      await workerApi.saveEditorProfile({ name: edName, bio: edBio });
      clearStoryCache();
      await refreshWallet(customer.id);
      setStatusMsg('Đã cập nhật hồ sơ Nhà edit.');
    } catch (e) {
      setStatusMsg(e.message || 'Lưu hồ sơ thất bại.');
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return <div className="py-16 text-center text-xs opacity-75">Đang kiểm tra quyền Nhà edit...</div>;
  }

  if (!customer?.id || !isEditor) {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-card border border-rimuru-200 bg-white p-6 text-center text-xs dark:border-rimuru-700 dark:bg-rimuru-900">
        <div className="text-base font-bold text-rimuru-600 dark:text-rimuru-300">Khu vực Nhà edit</div>
        <p className="opacity-80">
          {customer?.id
            ? 'Tài khoản này chưa được phân quyền Nhà edit. Liên hệ Admin để được cấp quyền đăng truyện.'
            : 'Vui lòng đăng nhập bằng tài khoản được phân quyền Nhà edit.'}
        </p>
        <Link to="/" className="inline-block rounded-btn bg-rimuru-500 px-4 py-2 font-bold text-white hover:bg-rimuru-600">
          Về trang chủ
        </Link>
      </div>
    );
  }

  const wordCountPreview = chapContent.trim() ? chapContent.trim().split(/\s+/).filter(Boolean).length : 0;

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-rimuru-200 bg-white px-4 py-3 dark:border-rimuru-700 dark:bg-rimuru-900">
        <div>
          <h1 className="text-base font-extrabold text-rimuru-600 dark:text-rimuru-300">Quản lý truyện · {edName || customer.name}</h1>
          <div className="text-[11px] opacity-75">Chỉ chỉnh sửa truyện của bạn và giá chương</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-1.5 font-bold dark:border-rimuru-700 dark:bg-rimuru-800">
            Ví: <strong className="text-rimuru-600 dark:text-rimuru-300">{balance.toLocaleString('vi-VN')}đ</strong>
          </span>
          <Link to="/" className="rounded-btn border border-rimuru-200 px-3 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700">
            Trang chủ
          </Link>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-card border border-rimuru-300 bg-white px-4 py-2.5 font-semibold dark:border-rimuru-700 dark:bg-rimuru-900">
          {statusMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'stories', label: `Truyện & Chương (${myStories.length})` },
          { id: 'pricing', label: 'Đặt giá chương' },
          { id: 'profile', label: 'Giới thiệu & Donate' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-btn border px-3.5 py-2 font-bold ${
              tab === t.id
                ? 'border-rimuru-500 bg-rimuru-500 text-white'
                : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'stories' && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-700 dark:bg-rimuru-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-rimuru-600 dark:text-rimuru-300">
                {editingStoryId ? 'Chỉnh sửa truyện của bạn' : 'Đăng truyện mới'}
              </h2>
              {editingStoryId && (
                <button type="button" onClick={resetStoryForm} className="font-bold text-rimuru-600 hover:underline dark:text-rimuru-300">
                  Tạo truyện mới
                </button>
              )}
            </div>
            <input value={storyTitle} onChange={(e) => setStoryTitle(e.target.value)} placeholder="Tên truyện..." className={INPUT_CLS} />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input value={storyAuthor} onChange={(e) => setStoryAuthor(e.target.value)} placeholder="Tác giả gốc..." className={INPUT_CLS} />
              <select value={storyStatus} onChange={(e) => setStoryStatus(e.target.value)} className={INPUT_CLS}>
                <option value="ĐANG RA">ĐANG RA</option>
                <option value="FULL">FULL</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input type="number" inputMode="numeric" value={storyFullPrice} onChange={(e) => setStoryFullPrice(e.target.value)} placeholder="Giá trọn bộ..." className={INPUT_CLS} />
              <input value={storyTags} onChange={(e) => setStoryTags(e.target.value)} placeholder="Thể loại..." className={INPUT_CLS} />
            </div>

            <div className="flex items-start gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50/60 p-2.5 dark:border-rimuru-700 dark:bg-rimuru-800/40">
              <div className="h-20 w-16 shrink-0 overflow-hidden rounded-tag border border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900">
                {storyCover ? (
                  <img src={storyCover} alt="Bìa" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-[10px] opacity-55">Chưa có</div>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <label className="inline-flex cursor-pointer rounded-btn bg-rimuru-500 px-3 py-1.5 font-bold text-white hover:bg-rimuru-600">
                  <span>{uploadingImg ? 'Đang tối ưu...' : 'Chọn ảnh bìa'}</span>
                  <input type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" disabled={uploadingImg} />
                </label>
                <input
                  value={storyCover.startsWith('data:') ? '' : storyCover}
                  onChange={(e) => setStoryCover(e.target.value)}
                  placeholder="Hoặc dán link ảnh bìa..."
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <textarea rows={3} value={storySummary} onChange={(e) => setStorySummary(e.target.value)} placeholder="Văn án truyện..." className={INPUT_CLS} />

            <button
              type="button"
              disabled={busy || uploadingImg}
              onClick={handleSaveStory}
              className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
            >
              {editingStoryId ? 'Lưu cập nhật truyện' : 'Đăng truyện mới'}
            </button>
          </div>

          <div className="space-y-3 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-700 dark:bg-rimuru-900">
            <h2 className="text-sm font-extrabold text-rimuru-600 dark:text-rimuru-300">Đăng & Sửa chương</h2>
            {myStories.length === 0 ? (
              <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-4 text-center opacity-75 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                Bạn chưa có truyện nào. Hãy tạo truyện ở khung bên cạnh trước nhé.
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <select value={selectedStoryId} onChange={(e) => setSelectedStoryId(e.target.value)} className={INPUT_CLS}>
                    {myStories.map((s) => (
                      <option key={s.id} value={s.id}>{s.title} · {s.chaptersCount} chương</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !selectedStoryId}
                    onClick={handleLoadStoryEdit}
                    className="shrink-0 rounded-btn border border-rimuru-300 px-3 py-2 font-bold hover:border-rimuru-500 dark:border-rimuru-700"
                  >
                    Sửa truyện
                  </button>
                </div>

                {storyChapters.length > 0 && (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-2 dark:border-rimuru-800 dark:bg-rimuru-800/30">
                    {storyChapters.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2 rounded-tag bg-white px-2.5 py-1.5 dark:bg-rimuru-900">
                        <span className="truncate font-semibold">{c.title}</span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[10px] opacity-70">
                            {c.price > 0 ? `${c.price.toLocaleString('vi-VN')}đ` : 'FREE'}
                            {c.requiredPoints > 0 ? ` · ${c.requiredPoints}đ` : ''}
                          </span>
                          <button type="button" onClick={() => handleLoadChapEdit(c.id)} className="font-bold text-rimuru-600 hover:underline dark:text-rimuru-300">
                            Sửa
                          </button>
                          {confirmDelChapId === c.id ? (
                            <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                              <button type="button" disabled={busy} onClick={() => handleDeleteChapter(c.id)}>Xóa ngay</button>
                              <button type="button" onClick={() => setConfirmDelChapId('')} className="text-rimuru-500">Hủy</button>
                            </span>
                          ) : (
                            <button type="button" onClick={() => setConfirmDelChapId(c.id)} className="font-bold text-rose-500 hover:underline">
                              Xóa
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input value={chapId} onChange={(e) => setChapId(e.target.value)} placeholder="Số chương..." className={INPUT_CLS} />
                  <input type="number" inputMode="numeric" value={chapPrice} onChange={(e) => setChapPrice(e.target.value)} placeholder="Giá chương · 0 là miễn phí" className={INPUT_CLS} />
                  <input type="number" inputMode="numeric" min="0" value={chapReqPoints} onChange={(e) => setChapReqPoints(e.target.value)} placeholder="Điểm VIP · 0 là tắt" className={INPUT_CLS} />
                </div>
                <input value={chapTitle} onChange={(e) => setChapTitle(e.target.value)} placeholder="Tiêu đề chương..." className={INPUT_CLS} />
                <div>
                  <div className="mb-1 flex justify-between text-[11px] opacity-75">
                    <span>Nội dung chương</span>
                    <span>{wordCountPreview.toLocaleString('vi-VN')} chữ</span>
                  </div>
                  <textarea rows={7} value={chapContent} onChange={(e) => setChapContent(e.target.value)} placeholder="Dán nội dung chương..." className={INPUT_CLS} />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveChapter}
                  className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
                >
                  Lưu chương
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'pricing' && (
        <div className="max-w-lg space-y-3 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-700 dark:bg-rimuru-900">
          <h2 className="text-sm font-extrabold text-rimuru-600 dark:text-rimuru-300">Đặt giá hàng loạt truyện của bạn</h2>
          {myStories.length === 0 ? (
            <div className="opacity-70">Bạn chưa có truyện nào.</div>
          ) : (
            <>
              <select value={selectedStoryId} onChange={(e) => setSelectedStoryId(e.target.value)} className={INPUT_CLS}>
                {myStories.map((s) => (
                  <option key={s.id} value={s.id}>{s.title} · {s.chaptersCount} chương</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" inputMode="numeric" value={bulkFromChap} onChange={(e) => setBulkFromChap(e.target.value)} placeholder="Từ chương số..." className={INPUT_CLS} />
                <input type="number" inputMode="numeric" value={bulkPriceVal} onChange={(e) => setBulkPriceVal(e.target.value)} placeholder="Giá đồng loạt..." className={INPUT_CLS} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHAP_PRICES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setBulkPriceVal(String(p))}
                    className={`rounded-tag border px-2.5 py-1 text-[11px] font-bold ${
                      String(bulkPriceVal) === String(p)
                        ? 'border-rimuru-500 bg-rimuru-500 text-white'
                        : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800'
                    }`}
                  >
                    {p === 0 ? 'Miễn phí' : `${p.toLocaleString('vi-VN')}đ`}
                  </button>
                ))}
              </div>
              <button type="button" disabled={busy} onClick={handleBulkPrice} className="rounded-btn bg-rimuru-500 px-5 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50">
                Áp dụng giá
              </button>
            </>
          )}
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-700 dark:bg-rimuru-900">
            <h2 className="text-sm font-extrabold text-rimuru-600 dark:text-rimuru-300">Giới thiệu Nhà edit</h2>
            <input value={edName} onChange={(e) => setEdName(e.target.value)} placeholder="Tên Nhà edit..." className={INPUT_CLS} />
            <textarea rows={4} value={edBio} onChange={(e) => setEdBio(e.target.value)} placeholder="Viết lời giới thiệu về bạn và lời nhắn cho độc giả..." maxLength={600} className={INPUT_CLS} />
            <button type="button" disabled={busy} onClick={handleSaveBio} className="rounded-btn bg-rimuru-500 px-5 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50">
              Lưu giới thiệu
            </button>
          </div>

          <div className="space-y-2.5 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-700 dark:bg-rimuru-900">
            <h2 className="text-sm font-extrabold text-rimuru-600 dark:text-rimuru-300">Donate đã nhận · {donateLogs.length}</h2>
            <div className="max-h-64 space-y-1.5 overflow-y-auto pb-1">
              {donateLogs.length === 0 ? (
                <div className="py-4 text-center opacity-70">Chưa có lượt donate nào.</div>
              ) : (
                donateLogs.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-3 py-2 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{tx.note || 'Nhận donate'}</div>
                      <div className="text-[10px] opacity-65">{tx.createdAt ? new Date(Number(tx.createdAt)).toLocaleString('vi-VN') : ''}</div>
                    </div>
                    <strong className="shrink-0 text-emerald-600 dark:text-emerald-400">+{Number(tx.amount || 0).toLocaleString('vi-VN')}đ</strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
