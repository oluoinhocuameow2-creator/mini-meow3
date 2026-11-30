import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { workerApi } from '../services/api';
import { clearStoryCache } from '../services/storyService';

const QUICK_DONATE = [10000, 20000, 50000, 100000];

export default function EditorModal({ editor, stories = [], onClose, onFilterStories }) {
  const { customer, balance, refreshWallet } = useAuth();
  const [amount, setAmount] = useState('20000');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  if (!editor) return null;

  const editorStories = stories.filter((s) => s.uploaderId === editor.id);
  const isSelf = customer?.id && customer.id === editor.id;

  const handleDonate = async () => {
    setErr('');
    setMsg('');
    if (!customer?.id) {
      setErr('Vui lòng đăng nhập tài khoản khách để donate từ ví.');
      return;
    }
    if (isSelf) {
      setErr('Bạn không thể tự donate cho chính mình.');
      return;
    }
    const val = Math.floor(Number(amount) || 0);
    if (!Number.isFinite(val) || val < 1000) {
      setErr('Số tiền donate tối thiểu là 1.000đ.');
      return;
    }
    setBusy(true);
    try {
      await workerApi.donateToEditor({
        customerId: customer.id,
        editorId: editor.id,
        amount: val,
        message: note.trim(),
      });
      clearStoryCache(`wallet_extra_${customer.id}`);
      await refreshWallet(customer.id);
      setNote('');
      setMsg(`Đã gửi donate ${val.toLocaleString('vi-VN')}đ cho ${editor.name}!`);
    } catch (e) {
      setErr(e.message || 'Donate thất bại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2.5 backdrop-blur-[1px] sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-rm-modal flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white text-xs dark:border-rimuru-700 dark:bg-rimuru-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-rimuru-200 px-4 py-3 dark:border-rimuru-800">
          <strong className="text-sm text-rimuru-600 dark:text-rimuru-300">Nhà edit · {editor.name}</strong>
          <button
            type="button"
            onClick={onClose}
            className="rounded-btn border border-rimuru-200 px-2.5 py-1 hover:border-rimuru-500 dark:border-rimuru-700"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="flex items-start gap-3 rounded-card border border-rimuru-200 bg-rimuru-50/70 p-3.5 dark:border-rimuru-800 dark:bg-rimuru-800/40">
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-100 text-base font-extrabold text-rimuru-600 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-300">
              {editor.avatar ? (
                <img src={editor.avatar} alt={editor.name} className="h-full w-full object-cover" />
              ) : (
                editor.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-200">{editor.name}</span>
                <span className="rounded-tag bg-rimuru-500 px-1.5 py-0.5 text-[10px] font-bold text-white">Nhà edit</span>
                <span className="rounded-tag border border-rimuru-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-900">
                  {editorStories.length} truyện
                </span>
              </div>
              <p className="whitespace-pre-line text-xs leading-relaxed opacity-85">
                {editor.bio || 'Chưa có lời giới thiệu.'}
              </p>
            </div>
          </div>

          {!isSelf && (
            <div className="space-y-2.5 rounded-card border border-rimuru-200 bg-rimuru-50/50 p-3.5 dark:border-rimuru-800 dark:bg-rimuru-800/30">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-rimuru-700 dark:text-rimuru-200">Donate ủng hộ từ ví</span>
                {customer?.id && (
                  <span className="text-[11px] opacity-80">
                    Ví của bạn: <strong className="text-rimuru-600 dark:text-rimuru-300">{balance.toLocaleString('vi-VN')}đ</strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_DONATE.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(String(v))}
                    className={`rounded-tag border px-2.5 py-1 text-[11px] font-bold ${
                      String(amount) === String(v)
                        ? 'border-rimuru-500 bg-rimuru-500 text-white'
                        : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                    }`}
                  >
                    {v.toLocaleString('vi-VN')}đ
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="number"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Số tiền donate..."
                  className="w-full rounded-btn border border-rimuru-200 bg-white px-3 py-2 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                />
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Lời nhắn gửi nhà edit..."
                  maxLength={200}
                  className="w-full rounded-btn border border-rimuru-200 bg-white px-3 py-2 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                />
              </div>

              {err && <div className="rounded-btn bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">{err}</div>}
              {msg && <div className="rounded-btn bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{msg}</div>}

              <button
                type="button"
                disabled={busy}
                onClick={handleDonate}
                className="w-full rounded-btn bg-rimuru-500 py-2 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50 sm:w-auto sm:px-5"
              >
                {busy ? 'Đang gửi...' : 'Donate từ ví'}
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-rimuru-700 dark:text-rimuru-200">
                Truyện đã đăng · {editorStories.length}
              </strong>
              {onFilterStories && editorStories.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onFilterStories(editor.id);
                    onClose();
                  }}
                  className="rounded-tag border border-rimuru-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-rimuru-50 dark:border-rimuru-700 dark:hover:bg-rimuru-800"
                >
                  Xem ngoài tủ truyện
                </button>
              )}
            </div>

            {editorStories.length === 0 ? (
              <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-4 text-center opacity-70 dark:border-rimuru-800 dark:bg-rimuru-800/30">
                Nhà edit chưa đăng truyện nào.
              </div>
            ) : (
              <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pb-1 sm:grid-cols-2">
                {editorStories.map((s) => (
                  <Link
                    key={s.id}
                    to={`/story/${s.id}`}
                    onClick={onClose}
                    className="flex items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                  >
                    <div className="h-12 w-9 shrink-0 overflow-hidden rounded-tag border border-rimuru-200 bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-800">
                      {s.cover && <img src={s.cover} alt={s.title} loading="lazy" className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-1 font-bold">{s.title}</div>
                      <div className="text-[10px] opacity-70">{s.chaptersCount} chương · {s.status}</div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
