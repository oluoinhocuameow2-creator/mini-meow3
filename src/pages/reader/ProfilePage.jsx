import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Gamepad2, LogOut, Trash2, User, Wallet } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/api';
import { fetchCustomerAccess } from '../../services/storyService';
import { compressImageToWebp, uploadWebpToStorage } from '../../utils/imageWebp';
import { SmoothCollapse, SmoothHeight } from '../../components/SmoothMotion';

export default function ProfilePage({ onOpenAuth, onOpenGame, stories = [] }) {
  const navigate = useNavigate();
  const { customer, balance, updateProfile, changeIdentity, deleteAccount, logout } = useAuth();
  const [editName, setEditName] = useState('');
  const [editNewId, setEditNewId] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [showIdentityBox, setShowIdentityBox] = useState(false);
  const [profileTab, setProfileTab] = useState('reading');
  const [profileAccess, setProfileAccess] = useState({
    readingHistory: {},
    books: {},
    follows: {},
    purchases: {},
  });
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [err, setErr] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [revealId, setRevealId] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');

  useEffect(() => {
    if (!customer?.id) return;
    setEditName(customer.name || '');
    setEditNewId(customer.id || '');
    setEditEmail(customer.mail || '');
    setShowIdentityBox(false);
    setErr('');
    setInfoMsg('');
    setLoadingAccess(true);
    fetchCustomerAccess(customer.id)
      .then((acc) => setProfileAccess(acc))
      .catch(() => {})
      .finally(() => setLoadingAccess(false));
  }, [customer?.id, customer?.name, customer?.mail]);

  const handleSaveIdentity = async () => {
    if (!editName.trim()) return;
    setErr('');
    setInfoMsg('');
    setBusy(true);
    try {
      await changeIdentity({
        newName: editName.trim(),
        newId: editNewId.trim(),
        newMail: editEmail.trim(),
      });
      setInfoMsg('Đã cập nhật thông tin tài khoản!');
      setShowIdentityBox(false);
    } catch (e) {
      setErr(e.message || 'Cập nhật thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setBusy(true);
    setErr('');
    setInfoMsg('');
    try {
      const webp = await compressImageToWebp(file, 320, 0.8);
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: 'customers',
        itemId: 'avatar',
        customerId: customer?.id,
      });
      await updateProfile({ profileAvatar: savedUrl });
      setInfoMsg('Đã cập nhật ảnh đại diện!');
    } catch (ex) {
      setErr(ex.message || 'Không đổi được ảnh đại diện');
    } finally {
      setBusy(false);
    }
  };

  const handleClearReading = async () => {
    if (!customer?.id) return;
    await workerApi.clearReadingHistory(customer.id).catch(() => {});
    setProfileAccess((p) => ({ ...p, readingHistory: {} }));
    setInfoMsg('Đã xóa danh sách chương đang đọc.');
  };

  const handleDeleteAccount = async () => {
    const cleanConfirm = deleteConfirmText.trim().toUpperCase();
    if (cleanConfirm !== 'XÓA TÀI KHOẢN' && cleanConfirm !== 'XOA TAI KHOAN') {
      setDeleteErr('Vui lòng nhập chính xác "XÓA TÀI KHOẢN" để xác nhận.');
      return;
    }
    setDeleteErr('');
    setDeleteBusy(true);
    try {
      await deleteAccount(deleteConfirmText);
      navigate('/', { replace: true });
    } catch (e) {
      setDeleteErr(e?.message || 'Không thể xóa tài khoản lúc này.');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (!customer) {
    return (
      <div className="mx-auto max-w-md rounded-card border border-rimuru-200 bg-white p-6 text-center text-xs shadow-sm dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-rimuru-100 text-rimuru-600 dark:bg-rimuru-800 dark:text-rimuru-300">
          <User className="h-7 w-7" strokeWidth={1.8} />
        </div>
        <h1 className="text-base font-extrabold text-rimuru-700 dark:text-rimuru-300">Trang cá nhân</h1>
        <p className="mt-1.5 opacity-75">
          Đăng nhập tài khoản Meow để xem tủ truyện đang đọc, truyện đã mua, theo dõi và quản lý thông tin cá nhân nhé.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => onOpenAuth?.()}
            className="rounded-btn bg-rimuru-500 px-5 py-2.5 font-bold text-white hover:bg-rimuru-600"
          >
            Đăng nhập / Đăng ký
          </button>
          <Link
            to="/"
            className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-5 py-2.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  const readingItems = Object.values(profileAccess.readingHistory || {})
    .filter((x) => x && x.storyId && x.chapterId)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  const storyLookup = Object.fromEntries((stories || []).map((s) => [s.id, s]));
  const boughtIdsMap = { ...(profileAccess.books || {}) };
  Object.values(profileAccess.purchases || {}).forEach((p) => {
    if (p?.storyId) boughtIdsMap[p.storyId] = true;
  });
  const boughtStories = Object.keys(boughtIdsMap)
    .filter((sid) => boughtIdsMap[sid])
    .map((sid) => storyLookup[sid] || { id: sid, title: sid, cover: '' });
  const followedStories = Object.keys(profileAccess.follows || {})
    .filter((sid) => profileAccess.follows[sid])
    .map((sid) => storyLookup[sid] || { id: sid, title: sid, cover: '' });
  const boughtCount = boughtStories.length;
  const followCount = followedStories.length;
  const isGoogleAccount = String(customer?.authProvider || '').toLowerCase() === 'google';
  const hasLinkedMail = Boolean(customer?.mail);

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden pb-8 text-xs">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-card border border-rimuru-200 bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex items-center gap-2 font-semibold">
          <Link to="/" className="inline-flex items-center gap-1 text-rimuru-600 hover:underline dark:text-rimuru-400">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Trang chủ</span>
          </Link>
          <span className="opacity-45">/</span>
          <span className="font-bold">Trang cá nhân</span>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-1.5 rounded-btn border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-600 hover:border-rose-400 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Đăng xuất</span>
        </button>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[360px_1fr]">
        <section className="min-w-0 w-full space-y-3.5 rounded-card border border-rimuru-200 bg-white p-3.5 sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="flex min-w-0 items-center gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/50">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-rimuru-300 bg-rimuru-100 sm:h-16 sm:w-16 dark:border-rimuru-700 dark:bg-rimuru-800">
              {customer.profileAvatar ? (
                <img src={customer.profileAvatar} alt={customer.name} className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center text-2xl">🐱</div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="truncate text-sm font-extrabold text-rimuru-700 dark:text-rimuru-200">{customer.name}</div>
              <div className="flex items-center gap-1.5 opacity-85">
                <span
                  className="cursor-pointer select-none truncate"
                  title="Chĩa chuột hoặc chạm để xem ID"
                  onMouseEnter={() => setRevealId(true)}
                  onMouseLeave={() => setRevealId(false)}
                  onClick={() => setRevealId((v) => !v)}
                >
                  ID: {revealId ? customer.id : '•'.repeat(Math.min(12, Math.max(6, customer.id.length)))}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(customer.id).catch(() => {});
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1200);
                  }}
                  className="shrink-0 rounded border border-rimuru-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-900"
                >
                  {copiedId ? 'Đã chép' : 'Copy'}
                </button>
              </div>
              <label className="inline-block cursor-pointer text-[11px] font-semibold text-rimuru-600 underline dark:text-rimuru-400">
                Đổi ảnh đại diện
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <Link
              to="/wallet"
              className="rounded-btn border border-rimuru-200 p-2.5 hover:border-rimuru-500 dark:border-rimuru-800"
            >
              <div className="opacity-70">Số dư</div>
              <strong className="text-rimuru-600 dark:text-rimuru-400">{balance.toLocaleString('vi-VN')}đ</strong>
            </Link>
            <button
              type="button"
              onClick={() => setProfileTab('bought')}
              className={`rounded-btn border p-2.5 transition ${
                profileTab === 'bought' ? 'border-rimuru-500 bg-rimuru-50 dark:bg-rimuru-800/70' : 'border-rimuru-200 dark:border-rimuru-800'
              }`}
            >
              <div className="opacity-70">Full bộ</div>
              <strong>{boughtCount}</strong>
            </button>
            <button
              type="button"
              onClick={() => setProfileTab('follows')}
              className={`rounded-btn border p-2.5 transition ${
                profileTab === 'follows' ? 'border-rimuru-500 bg-rimuru-50 dark:bg-rimuru-800/70' : 'border-rimuru-200 dark:border-rimuru-800'
              }`}
            >
              <div className="opacity-70">Theo dõi</div>
              <strong>{followCount}</strong>
            </button>
          </div>

          <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/35">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 flex-1 truncate font-bold text-rimuru-700 dark:text-rimuru-200">
                {hasLinkedMail ? `Gmail: ${customer.mail}` : 'Thông tin cá nhân'}
              </span>
              <button
                type="button"
                onClick={() => setShowIdentityBox((v) => !v)}
                className="shrink-0 rounded border border-rimuru-300 bg-white px-2.5 py-1 text-[11px] font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
              >
                {showIdentityBox ? 'Đóng' : 'Đổi tên / ID / Gmail'}
              </button>
            </div>
            <SmoothCollapse open={showIdentityBox}>
              <div className="mt-3 space-y-2.5 border-t border-rimuru-200 pt-3 dark:border-rimuru-800">
                <div>
                  <div className="mb-0.5 text-[10px] font-bold opacity-75">Tên hiển thị</div>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={45}
                    className="w-full rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none dark:border-rimuru-700 dark:bg-rimuru-900"
                  />
                </div>
                <div>
                  <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold opacity-75">
                    <span>ID tài khoản</span>
                    {(isGoogleAccount || hasLinkedMail) && <span>🔒 Cố định</span>}
                  </div>
                  <input
                    value={editNewId}
                    disabled={isGoogleAccount || hasLinkedMail}
                    onChange={(e) => setEditNewId(e.target.value)}
                    maxLength={60}
                    className="w-full rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none disabled:opacity-60 dark:border-rimuru-700 dark:bg-rimuru-900"
                  />
                </div>
                <div>
                  <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold opacity-75">
                    <span>Gmail liên kết</span>
                    {(isGoogleAccount || hasLinkedMail) && <span>🔒 Đã liên kết</span>}
                  </div>
                  <input
                    type="email"
                    value={editEmail}
                    disabled={isGoogleAccount || hasLinkedMail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Nhập Gmail để liên kết..."
                    maxLength={160}
                    className="w-full rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none disabled:opacity-60 dark:border-rimuru-700 dark:bg-rimuru-900"
                  />
                </div>
                <p className="text-[10px] leading-snug opacity-70">
                  {isGoogleAccount
                    ? 'Tài khoản Google giữ cố định ID & Gmail, vẫn có thể đổi tên hiển thị.'
                    : hasLinkedMail
                    ? 'Tài khoản đã gắn Gmail nên ID & Gmail được giữ nguyên để bảo vệ tài khoản.'
                    : 'Đổi ID sẽ tự chuyển toàn bộ số dư ví, truyện đã mua, theo dõi và lịch sử đọc sang ID mới.'}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveIdentity}
                  className="w-full rounded-btn bg-rimuru-500 py-2 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
                >
                  {busy ? 'Đang cập nhật...' : 'Lưu thay đổi'}
                </button>
              </div>
            </SmoothCollapse>
          </div>

          {err && (
            <div className="rounded-btn bg-red-50 px-3 py-2 font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-300">
              {err}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-btn bg-rimuru-100 px-3 py-2 font-semibold text-rimuru-800 dark:bg-rimuru-800 dark:text-rimuru-100">
              {infoMsg}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/wallet"
              className="inline-flex items-center justify-center gap-1.5 rounded-btn border border-rimuru-300 bg-rimuru-50 py-2.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
            >
              <Wallet className="h-4 w-4" />
              <span>Ví của tôi</span>
            </Link>
            <button
              type="button"
              onClick={() => onOpenGame?.()}
              className="inline-flex items-center justify-center gap-1.5 rounded-btn border border-dashed border-rimuru-300 bg-rimuru-50/80 py-2.5 font-semibold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/50 dark:text-rimuru-200"
            >
              <Gamepad2 className="h-4 w-4" />
              <span>Góc game</span>
            </button>
          </div>

          <div className="border-t border-rose-200/80 pt-3 dark:border-rose-900/50">
            <button
              type="button"
              onClick={() => {
                setShowDeleteBox((v) => !v);
                setDeleteErr('');
              }}
              className="flex w-full items-center justify-between rounded-btn border border-rose-200 bg-rose-50/60 px-3 py-2 text-left font-bold text-rose-600 hover:border-rose-400 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <span className="inline-flex items-center gap-1.5">
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Xóa tài khoản</span>
              </span>
              <span>{showDeleteBox ? 'Ẩn' : 'Mở'}</span>
            </button>

            <SmoothCollapse open={showDeleteBox}>
              <div className="mt-2 space-y-2.5 rounded-btn border border-rose-300 bg-rose-50/90 p-3 dark:border-rose-800 dark:bg-rose-950/45">
                <div className="flex items-start gap-2 text-rose-700 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <div className="space-y-1 text-[11px] leading-relaxed">
                    <div className="font-extrabold uppercase">Cảnh báo: Hành động không thể hoàn tác!</div>
                    <p>
                      Khi xóa tài khoản, toàn bộ hồ sơ cá nhân, số dư ví, giao dịch, chương/truyện đã mua, điểm VIP, lịch sử đọc và cài đặt sẽ bị xóa khỏi tài khoản hoạt động.
                    </p>
                    <p className="opacity-85">
                      Dữ liệu tài khoản bị xóa sẽ được chuyển sang kho lưu trữ tạm riêng biệt trong <b>120 ngày</b> để đối soát trước khi tự động hủy vĩnh viễn.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-rose-700 dark:text-rose-200">
                    Nhập chính xác <code className="rounded bg-white/80 px-1 py-0.5 dark:bg-black/30">XÓA TÀI KHOẢN</code> để xác nhận:
                  </label>
                  <input
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="XÓA TÀI KHOẢN"
                    className="w-full min-w-0 rounded-btn border border-rose-300 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500 dark:border-rose-800 dark:bg-rimuru-900"
                  />
                </div>

                {deleteErr && (
                  <div className="rounded-btn bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:bg-black/30 dark:text-rose-300">
                    {deleteErr}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => {
                      setShowDeleteBox(false);
                      setDeleteConfirmText('');
                      setDeleteErr('');
                    }}
                    className="rounded-btn border border-rimuru-200 bg-white py-2 font-semibold text-rimuru-700 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={handleDeleteAccount}
                    className="rounded-btn bg-rose-600 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {deleteBusy ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
                  </button>
                </div>
              </div>
            </SmoothCollapse>
          </div>
        </section>

        <section className="min-w-0 w-full space-y-3 rounded-card border border-rimuru-200 bg-white p-3.5 sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Tủ truyện cá nhân</h2>
            {profileTab === 'reading' && readingItems.length > 0 && (
              <button
                type="button"
                onClick={handleClearReading}
                className="text-[11px] font-semibold text-rose-500 hover:underline"
              >
                Xóa lịch sử đọc
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
            {[
              { id: 'reading', label: `Đang đọc (${readingItems.length})` },
              { id: 'bought', label: `Đã mua (${boughtCount})` },
              { id: 'follows', label: `Theo dõi (${followCount})` },
            ].map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => setProfileTab(pt.id)}
                className={`rounded-btn border py-2 ${
                  profileTab === pt.id
                    ? 'border-rimuru-500 bg-rimuru-500 text-white'
                    : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-400 dark:border-rimuru-800 dark:bg-rimuru-800/50'
                }`}
              >
                {pt.label}
              </button>
            ))}
          </div>

          <SmoothHeight>
            <div key={profileTab} className="animate-rm-tab">
            {loadingAccess && <div className="py-4 text-center opacity-65">Đang tải tủ truyện...</div>}

            {!loadingAccess && profileTab === 'reading' && (
              <div className="space-y-2">
                {readingItems.length === 0 ? (
                  <div className="rounded-btn border border-dashed border-rimuru-200 p-6 text-center opacity-70 dark:border-rimuru-800">
                    Chưa có lịch sử đọc gần đây.
                  </div>
                ) : (
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    {readingItems.map((r) => (
                      <Link
                        key={`${r.storyId}_${r.chapterId}`}
                        to={`/read/${r.storyId}/${r.chapterId}`}
                        className="flex min-w-0 items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50/50 px-3 py-2.5 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/35"
                      >
                        <span className="min-w-0 flex-1 truncate font-bold">{r.storyTitle}</span>
                        <span className="max-w-[45%] shrink-0 truncate rounded-tag bg-rimuru-100 px-2 py-0.5 text-[10px] font-semibold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                          {r.chapterTitle}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!loadingAccess && profileTab === 'bought' && (
              <div>
                {boughtStories.length === 0 ? (
                  <div className="rounded-btn border border-dashed border-rimuru-200 p-6 text-center opacity-70 dark:border-rimuru-800">
                    Bạn chưa mua truyện nào.
                  </div>
                ) : (
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    {boughtStories.map((s) => (
                      <Link
                        key={s.id}
                        to={`/story/${s.id}`}
                        className="flex min-w-0 items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-2.5 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/35"
                      >
                        <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-rimuru-100 dark:bg-rimuru-800">
                          {s.cover && <img src={s.cover} alt={s.title} className="h-full w-full object-cover" />}
                        </div>
                        <span className="min-w-0 flex-1 line-clamp-2 font-bold">{s.title}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!loadingAccess && profileTab === 'follows' && (
              <div>
                {followedStories.length === 0 ? (
                  <div className="rounded-btn border border-dashed border-rimuru-200 p-6 text-center opacity-70 dark:border-rimuru-800">
                    Bạn chưa theo dõi truyện nào.
                  </div>
                ) : (
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    {followedStories.map((s) => (
                      <Link
                        key={s.id}
                        to={`/story/${s.id}`}
                        className="flex min-w-0 items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-2.5 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/35"
                      >
                        <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-rimuru-100 dark:bg-rimuru-800">
                          {s.cover && <img src={s.cover} alt={s.title} className="h-full w-full object-cover" />}
                        </div>
                        <span className="min-w-0 flex-1 line-clamp-2 font-bold">{s.title}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
            </div>
          </SmoothHeight>
        </section>
      </div>
    </div>
  );
}
