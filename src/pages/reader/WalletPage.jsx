import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileText, PlusCircle, ShoppingBag, Star, Tag, Ticket } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/api';
import { clearStoryCache, fetchCustomerAccess, fetchHomeData, fetchWalletExtra } from '../../services/storyService';
import { compressImageToWebp, uploadWebpToStorage } from '../../utils/imageWebp';
import TurnstileBox, { useTurnstileConfig } from '../../components/TurnstileBox';
import { SmoothHeight } from '../../components/SmoothMotion';

const DB =
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';

const VALID_TABS = ['topup', 'voucher', 'points', 'history', 'bought', 'prices'];
const TX_CATEGORY_META = {
  topup: { label: 'Nạp tiền / Nạp hộ', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' },
  purchase: { label: 'Mua truyện / VIP', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300' },
  voucher: { label: 'Mã nạp (Voucher)', cls: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300' },
  checkin: { label: 'Điểm danh', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300' },
  points_redeem: { label: 'Đổi điểm tích', cls: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/50 dark:text-fuchsia-300' },
  donate: { label: 'Ủng hộ (Donate)', cls: 'bg-pink-100 text-pink-700 dark:bg-pink-900/50 dark:text-pink-300' },
  admin_adjust: { label: 'Điều chỉnh ví', cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  other: { label: 'Khác', cls: 'bg-rimuru-100 text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200' },
};

function getTxCategory(tx) {
  const t = String(tx?.type || '').toLowerCase();
  const source = String(tx?.source || '').toLowerCase();
  const note = String(tx?.note || '').toLowerCase();
  if (
    t === 'deposit' ||
    t === 'topup' ||
    t === 'topup_approved' ||
    t === 'admin_proxy_deposit' ||
    source === 'topup_request' ||
    source === 'admin_proxy' ||
    note.includes('nạp hộ') ||
    note.includes('nạp chuyển khoản')
  ) {
    return 'topup';
  }
  if (t.includes('voucher') || note.includes('voucher') || note.includes('mã nạp')) return 'voucher';
  if (t.includes('checkin') || note.includes('điểm danh')) return 'checkin';
  if (t.includes('point') || t.includes('redeem') || note.includes('đổi điểm')) return 'points_redeem';
  if (t.includes('donate') || note.includes('donate') || note.includes('ủng hộ')) return 'donate';
  if (t.includes('purchase') || t.includes('buy') || t.includes('unlock') || t.includes('vip') || note.includes('mở khóa')) return 'purchase';
  if (t.includes('adjust') || t.includes('admin')) return 'admin_adjust';
  return 'other';
}
const WALLET_TAB_ITEMS = [
  { id: 'topup', label: 'Nạp tiền', icon: PlusCircle },
  { id: 'voucher', label: 'Mã voucher', icon: Ticket },
  { id: 'points', label: 'Điểm tích', icon: Star },
  { id: 'prices', label: 'Bảng giá', icon: Tag },
  { id: 'history', label: 'Sao kê', icon: FileText },
  { id: 'bought', label: 'Truyện đã mua', icon: ShoppingBag },
];

export default function WalletPage() {
  const { customer, balance, refreshWallet } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const [tab, setTab] = useState(VALID_TABS.includes(urlTab) ? urlTab : 'topup');
  const [voucherCode, setVoucherCode] = useState('');
  const [topupAmount, setTopupAmount] = useState('');
  const [billPreview, setBillPreview] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [tsToken, setTsToken] = useState('');
  const [tsReset, setTsReset] = useState(0);
  const turnstileCfg = useTurnstileConfig();

  const [transactions, setTransactions] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('all');

  const [pointsInfo, setPointsInfo] = useState({ availablePoints: 0, earnedPoints: 0, eligibleAmount: 0 });
  const [redeemCount, setRedeemCount] = useState('1');

  const [catalogStories, setCatalogStories] = useState([]);
  const [ownedBooks, setOwnedBooks] = useState({});
  const [selectedBookIds, setSelectedBookIds] = useState({});

  useEffect(() => {
    if (VALID_TABS.includes(urlTab)) {
      setTab(urlTab);
    }
  }, [urlTab]);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setMsg('');
    setSearchParams({ tab: nextTab });
  };

  const reloadCustomerWalletData = async () => {
    if (!customer?.id) {
      setTransactions([]);
      setPurchases([]);
      setOwnedBooks({});
      setPointsInfo({ availablePoints: 0, earnedPoints: 0, eligibleAmount: 0 });
      return;
    }
    const [extra, acc] = await Promise.all([
      fetchWalletExtra(customer.id),
      fetchCustomerAccess(customer.id),
    ]);
    setTransactions(extra.transactions || []);
    setPurchases(extra.purchases || []);
    setOwnedBooks(acc.books || {});
    setPointsInfo({
      availablePoints: acc.availablePoints || 0,
      earnedPoints: acc.earnedPoints || 0,
      eligibleAmount: acc.eligibleAmount || 0,
    });
  };

  useEffect(() => {
    reloadCustomerWalletData();
  }, [customer?.id]);

  useEffect(() => {
    if (tab !== 'prices') return;
    fetchHomeData().then(async (home) => {
      const list = home.stories || [];
      const priced = await Promise.all(
        list.map(async (s) => {
          if (Number(s.fullPrice) > 0) return s;
          const info = await fetch(`${DB}/stories/${encodeURIComponent(s.id)}/info.json`).then((r) => r.json()).catch(() => null);
          const fp = Number(info?.fullPrice ?? info?.price ?? 0);
          return fp > 0 ? { ...s, fullPrice: fp } : null;
        })
      );
      setCatalogStories(priced.filter(Boolean));
    });
  }, [tab]);

  const transferContent = customer?.id ? `MEOW ${customer.id}` : 'MEOW';
  const qrAmount = Math.max(0, Math.floor(Number(topupAmount) || 0));
  const vietQrUrl = `https://img.vietqr.io/image/BIDV-8817159793-compact2.png?amount=${qrAmount}&addInfo=${encodeURIComponent(transferContent)}&accountName=LE%20HONG%20TRANG`;

  const handleBillFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg('');
    try {
      const webp = await compressImageToWebp(file, 900, 0.78);
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: 'meowTopupRequests',
        customerId: customer?.id,
      });
      setBillPreview(savedUrl);
    } catch (err) {
      setMsg(err.message || 'Không xử lý được ảnh bill.');
    }
  };

  const handleSubmitTopup = async () => {
    if (!customer?.id) {
      setMsg('Vui lòng đăng nhập tài khoản khách trước khi gửi yêu cầu.');
      return;
    }
    const amt = Number(topupAmount);
    if (!Number.isFinite(amt) || amt < 1000) {
      setMsg('Vui lòng nhập số tiền nạp từ 1.000đ trở lên.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      await workerApi.submitTopup({
        customerId: customer.id,
        customerName: customer.name,
        amount: amt,
        billImage: billPreview,
      });
      setTopupAmount('');
      setBillPreview('');
      setMsg('Đã gửi yêu cầu nạp chuyển khoản! Quản trị viên sẽ kiểm tra và duyệt cộng ví cho bạn.');
    } catch (e) {
      setMsg(e.message || 'Gửi yêu cầu nạp thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async () => {
    if (!customer?.id) {
      setMsg('Vui lòng đăng nhập tài khoản khách trước khi nạp mã.');
      return;
    }
    if (turnstileCfg.enabled && !tsToken) {
      setMsg('Vui lòng hoàn thành xác minh chống bot trước khi đổi mã.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const res = await workerApi.redeemVoucher(customer.id, voucherCode, tsToken);
      setVoucherCode('');
      setTsReset((r) => r + 1);
      clearStoryCache(`wallet_extra_${customer.id}`);
      await refreshWallet(customer.id);
      await reloadCustomerWalletData();
      setMsg(`Nạp thành công +${Number(res.amount).toLocaleString('vi-VN')}đ! Số dư mới: ${Number(res.balance).toLocaleString('vi-VN')}đ`);
    } catch (e) {
      setMsg(e.message || 'Nạp mã thất bại.');
      setTsReset((r) => r + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemPoints = async () => {
    if (!customer?.id) {
      setMsg('Vui lòng đăng nhập trước khi đổi điểm.');
      return;
    }
    const count = Math.floor(Number(redeemCount) || 0);
    if (count <= 0) {
      setMsg('Số điểm đổi phải lớn hơn 0.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const res = await workerApi.redeemPoints(customer.id, count);
      clearStoryCache(`wallet_extra_${customer.id}`);
      await refreshWallet(customer.id);
      await reloadCustomerWalletData();
      setMsg(`Đổi ${res.pointsRedeemed} điểm thành công +${Number(res.bonus).toLocaleString('vi-VN')}đ vào ví!`);
    } catch (e) {
      setMsg(e.message || 'Đổi điểm thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const pickedIds = Object.keys(selectedBookIds).filter((id) => selectedBookIds[id] && !ownedBooks[id]);
  const comboSubtotal = catalogStories
    .filter((s) => pickedIds.includes(s.id))
    .reduce((sum, s) => sum + (s.fullPrice || 0), 0);
  const comboDiscount = comboSubtotal >= 1000000 ? 0.1 : comboSubtotal >= 500000 ? 0.05 : 0;
  const comboTotal = Math.round(comboSubtotal * (1 - comboDiscount));

  const handleBuyCombo = async () => {
    if (!customer?.id) {
      setMsg('Vui lòng đăng nhập trước khi thanh toán combo.');
      return;
    }
    if (pickedIds.length === 0) {
      setMsg('Vui lòng chọn ít nhất 1 bộ truyện.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const res = await workerApi.purchaseBulk({
        customerId: customer.id,
        mode: 'full_books',
        storyIds: pickedIds,
      });
      setSelectedBookIds({});
      clearStoryCache(`wallet_extra_${customer.id}`);
      await refreshWallet(customer.id);
      await reloadCustomerWalletData();
      setMsg(`Thanh toán thành công ${res.boughtCount} bộ truyện (${Number(res.total).toLocaleString('vi-VN')}đ)!`);
    } catch (e) {
      setMsg(e.message || 'Thanh toán combo thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const filteredTx = transactions.filter((tx) => {
    if (txTypeFilter !== 'all' && getTxCategory(tx) !== txTypeFilter) return false;
    if (!tx.createdAt) return !dateFrom && !dateTo;
    const d = new Date(Number(tx.createdAt));
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (dateFrom && ymd < dateFrom) return false;
    if (dateTo && ymd > dateTo) return false;
    return true;
  });

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center gap-1.5 rounded-card border border-rimuru-200 bg-white px-4 py-2.5 text-xs font-semibold dark:border-rimuru-800 dark:bg-rimuru-900">
        <Link to="/" className="text-rimuru-600 hover:underline dark:text-rimuru-400">Trang chủ</Link>
        <span className="opacity-45">/</span>
        <span>Ví của tôi</span>
        <span className="opacity-45">/</span>
        <span className="opacity-80">{WALLET_TAB_ITEMS.find((x) => x.id === tab)?.label || tab}</span>
      </div>

      <div className="rounded-card border border-rimuru-200 bg-white p-5 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs opacity-70">{customer ? `Ví của ${customer.name}` : 'Ví của khách'}</div>
            <div className="text-2xl font-bold text-rimuru-600 dark:text-rimuru-400">{balance.toLocaleString('vi-VN')}đ</div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            {WALLET_TAB_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-btn border px-3 py-1.5 ${
                    active ? 'border-rimuru-500 bg-rimuru-500 text-white' : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/50'
                  }`}
                >
                  <Icon key={active ? `${item.id}-on` : `${item.id}-off`} className={`h-3.5 w-3.5 ${active ? 'animate-rm-ico-pop' : ''}`} strokeWidth={2} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-card border border-rimuru-200 bg-white p-5 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
        <SmoothHeight>
          <div key={tab} className="animate-rm-tab">
        {tab === 'topup' && (
          <div className="grid items-start gap-5 md:grid-cols-2">
            <div className="space-y-3">
              <div className="font-bold">Thông tin chuyển khoản Meow</div>
              <div className="space-y-1.5 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                <div>Ngân hàng: <strong>BIDV</strong></div>
                <div className="flex items-center justify-between gap-2">
                  <span>Số tài khoản: <strong>8817159793</strong></span>
                  <button type="button" onClick={() => navigator.clipboard?.writeText('8817159793')} className="rounded-tag border border-rimuru-300 bg-white px-2 py-0.5 text-[11px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-900">Copy STK</button>
                </div>
                <div>Chủ tài khoản: <strong>LE HONG TRANG</strong></div>
                <div className="flex items-center justify-between gap-2">
                  <span>Nội dung CK: <strong>{transferContent}</strong></span>
                  <button type="button" onClick={() => navigator.clipboard?.writeText(transferContent)} className="rounded-tag border border-rimuru-300 bg-white px-2 py-0.5 text-[11px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-900">Copy ND</button>
                </div>
              </div>

              <input
                type="number"
                min="1000"
                step="1000"
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                placeholder="Số tiền đã chuyển, ví dụ 100000"
                className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
              />
              <div className="space-y-1">
                <div className="font-semibold">Tải ảnh chuyển khoản</div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBillFile}
                  className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 dark:border-rimuru-800 dark:bg-rimuru-800/50"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSubmitTopup}
                className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Đang gửi...' : 'Gửi Admin duyệt'}
              </button>
              {msg && <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 font-semibold dark:border-rimuru-800 dark:bg-rimuru-800/50">{msg}</div>}
            </div>

            <div className="flex flex-col items-center justify-center gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/40">
              {billPreview ? (
                <>
                  <img src={billPreview} alt="Bill chuyển khoản" className="max-h-64 w-full object-contain" />
                  <button type="button" onClick={() => setBillPreview('')} className="text-[11px] font-semibold text-rimuru-600 underline dark:text-rimuru-400">
                    Xem lại mã QR chuyển khoản
                  </button>
                </>
              ) : (
                <>
                  <img src={vietQrUrl} alt="Mã QR BIDV" className="max-h-64 rounded-btn bg-white p-1.5 object-contain shadow-sm" />
                  <span className="text-[11px] opacity-75">Quét mã VietQR tự động điền số tiền & nội dung</span>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'voucher' && (
          <div className="max-w-md space-y-3">
            <div className="font-bold">Nạp bằng mã voucher</div>
            <input
              value={voucherCode}
              onChange={(e) => setVoucherCode(e.target.value)}
              placeholder="Nhập mã voucher..."
              className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
            />
            <TurnstileBox onToken={setTsToken} resetKey={tsReset} />
            <button
              type="button"
              disabled={busy || (turnstileCfg.enabled && !tsToken)}
              onClick={handleRedeem}
              className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Đang kiểm tra...' : 'Xác nhận đổi mã'}
            </button>
            {msg && <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 font-semibold dark:border-rimuru-800 dark:bg-rimuru-800/50">{msg}</div>}
          </div>
        )}

        {tab === 'points' && (
          <div className="max-w-lg space-y-3">
            <div className="space-y-0.5">
              <div className="font-bold">Điểm tích của bạn</div>
              <div className="text-[11px] opacity-75">
                100.000đ = 1 điểm · Chỉ tính khi nạp chuyển khoản được duyệt, Admin nạp hộ hoặc được cấp VIP có tích điểm (không tính điểm danh, voucher, cộng xu thường).
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                <div className="opacity-70">Điểm hiện có</div>
                <strong className="text-base text-rimuru-600 dark:text-rimuru-400">{pointsInfo.availablePoints}</strong>
              </div>
              <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                <div className="opacity-70">Quy đổi được</div>
                <strong className="text-base">{(pointsInfo.availablePoints * 10000).toLocaleString('vi-VN')}đ</strong>
              </div>
              <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/40">
                <div className="opacity-70">Tổng điểm tích</div>
                <strong className="text-base">{pointsInfo.earnedPoints}</strong>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                value={redeemCount}
                onChange={(e) => setRedeemCount(e.target.value)}
                placeholder="Số điểm muốn đổi..."
                className="w-40 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
              />
              <button
                type="button"
                disabled={busy || pointsInfo.availablePoints <= 0}
                onClick={handleRedeemPoints}
                className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Đang đổi...' : 'Đổi điểm thành tiền'}
              </button>
            </div>
            {msg && <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 font-semibold dark:border-rimuru-800 dark:bg-rimuru-800/50">{msg}</div>}
          </div>
        )}

        {tab === 'prices' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-bold">Bảng giá truyện</div>
                <div className="text-[11px] opacity-75">Giảm 5% đơn từ 500k · Giảm 10% từ 1 triệu</div>
                <div className="opacity-80">Đã chọn {pickedIds.length} bộ · Tổng thanh toán: <strong>{comboTotal.toLocaleString('vi-VN')}đ</strong> {comboDiscount > 0 ? `· Đã giảm ${comboDiscount * 100}%` : ''}</div>
              </div>
              <button
                type="button"
                disabled={busy || pickedIds.length === 0}
                onClick={handleBuyCombo}
                className="rounded-btn bg-rimuru-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Đang thanh toán...' : 'Thanh toán combo'}
              </button>
            </div>
            {msg && <div className="rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 font-semibold dark:border-rimuru-800 dark:bg-rimuru-800/50">{msg}</div>}
            <div className="grid max-h-[420px] gap-2 overflow-y-auto pb-1.5 sm:grid-cols-2">
              {catalogStories.map((s) => {
                const owned = Boolean(ownedBooks[s.id]);
                const checked = Boolean(selectedBookIds[s.id]);
                return (
                  <label
                    key={s.id}
                    className={`flex items-center justify-between gap-2 rounded-btn border p-2.5 ${
                      owned ? 'opacity-60 border-rimuru-200 dark:border-rimuru-800' : 'cursor-pointer border-rimuru-200 hover:border-rimuru-500 dark:border-rimuru-800'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={owned}
                        checked={owned || checked}
                        onChange={() => setSelectedBookIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                      />
                      <span className="truncate font-semibold">{s.title}</span>
                    </div>
                    <span className="shrink-0 font-bold text-rimuru-600 dark:text-rimuru-400">
                      {owned ? 'Đã mua' : `${s.fullPrice.toLocaleString('vi-VN')}đ`}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 dark:border-rimuru-800 dark:bg-rimuru-800/50" />
              <span>→</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 dark:border-rimuru-800 dark:bg-rimuru-800/50" />
              <select
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                aria-label="Lọc loại giao dịch"
                className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 font-semibold dark:border-rimuru-800 dark:bg-rimuru-800/50"
              >
                <option value="all">Tất cả loại</option>
                <option value="topup">Nạp tiền / Nạp hộ</option>
                <option value="purchase">Mua truyện / VIP</option>
                <option value="voucher">Mã nạp (Voucher)</option>
                <option value="checkin">Điểm danh</option>
                <option value="points_redeem">Đổi điểm tích</option>
                <option value="donate">Ủng hộ (Donate)</option>
                <option value="admin_adjust">Điều chỉnh ví</option>
              </select>
              <button
                type="button"
                onClick={() => { setDateFrom(''); setDateTo(''); setTxTypeFilter('all'); }}
                className="rounded-btn border border-rimuru-200 px-2.5 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-800"
              >
                Đặt lại
              </button>
              <span className="ml-auto text-[11px] font-semibold opacity-70">{filteredTx.length} giao dịch</span>
            </div>
            <div className="space-y-2">
              {filteredTx.length === 0 ? (
                <div className="opacity-75">Chưa có giao dịch ví nào khớp bộ lọc.</div>
              ) : (
                filteredTx.map((tx) => {
                  const cat = TX_CATEGORY_META[getTxCategory(tx)] || TX_CATEGORY_META.other;
                  return (
                    <div key={tx.id} className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 p-2.5 dark:border-rimuru-800">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{tx.note || tx.type || tx.id}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className={`rounded-tag px-1.5 py-0.5 font-bold ${cat.cls}`}>{cat.label}</span>
                          {tx.createdAt ? (
                            <span className="opacity-65">
                              {new Date(Number(tx.createdAt)).toLocaleString('vi-VN')}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <strong className={`shrink-0 ${Number(tx.amount) >= 0 ? 'text-rimuru-600 dark:text-rimuru-400' : 'text-rose-500'}`}>
                        {Number(tx.amount) > 0 ? `+${Number(tx.amount).toLocaleString('vi-VN')}đ` : `${Number(tx.amount || 0).toLocaleString('vi-VN')}đ`}
                      </strong>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === 'bought' && (
          <div className="space-y-2">
            {purchases.length === 0 ? (
              <div className="opacity-75">Chưa có truyện đã mua.</div>
            ) : (
              purchases.map((p) => (
                <Link
                  key={p.id}
                  to={p.storyId ? `/story/${p.storyId}` : '/wallet?tab=bought'}
                  className="block rounded-btn border border-rimuru-200 p-2.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-800"
                >
                  {p.title || p.storyId || p.id} {p.chapterTitle ? `· ${p.chapterTitle}` : ''}
                </Link>
              ))
            )}
          </div>
        )}
          </div>
        </SmoothHeight>
      </div>
    </div>
  );
}
