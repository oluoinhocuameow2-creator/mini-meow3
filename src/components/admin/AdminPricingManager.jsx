import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Coins, EyeOff, Lock, RefreshCw, RotateCcw, Save, Search, Unlock } from 'lucide-react';
import { workerApi } from '../../services/api';
import { clearStoryCache } from '../../services/storyService';

const QUICK_UNIFORM_PRICES = [500, 900, 1000, 1500, 2000, 3000, 5000];

const INPUT_CLS =
  'w-full min-w-0 max-w-full rounded-btn border border-rimuru-200 bg-rimuru-50/80 px-3 py-2 text-xs outline-none transition-colors focus:border-rimuru-500 focus:bg-white dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:focus:bg-rimuru-900';

const CARD_CLS =
  'min-w-0 w-full max-w-full overflow-hidden space-y-3 rounded-card border border-rimuru-200/90 bg-rimuru-50/35 p-3 sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-800/25';

function buildDraftMap(chapters) {
  const map = {};
  (chapters || []).forEach((c) => {
    const numPrice = Math.max(0, Math.floor(Number(c.price) || 0));
    map[c.id] = {
      vip: Boolean(c.vip || numPrice > 0 || (Number(c.requiredPoints) || 0) > 0),
      price: numPrice > 0 ? String(numPrice) : '',
      uniformChecked: false,
      preUniform: null,
    };
  });
  return map;
}

function resolveEffectiveState(chap, draft) {
  const reqPts = Number(chap?.requiredPoints) || 0;
  const priceNum = Math.max(0, Math.floor(Number(draft?.price) || 0));
  const vip = priceNum > 0 || reqPts > 0 ? true : Boolean(draft?.vip);
  const unpublished = vip && priceNum <= 0 && reqPts <= 0;
  return { vip, priceNum, reqPts, unpublished };
}

function getNumericChapId(idStr) {
  const m = String(idStr || '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER;
}

export default function AdminPricingManager({
  stories,
  selectedStoryId,
  onSelectStory,
  token,
  onStatus,
  onSaved,
}) {
  const [storyFilter, setStoryFilter] = useState('');
  const [chapters, setChapters] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loadingChaps, setLoadingChaps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [metaInfo, setMetaInfo] = useState({ catalogOutOfSyncCount: 0, legacyPriceCount: 0 });

  const [uniformPrice, setUniformPrice] = useState('');
  const [chapSearch, setChapSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState('asc');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');

  const filteredStories = useMemo(() => {
    const q = storyFilter.trim().toLowerCase();
    return (stories || []).filter(
      (s) => !q || String(s.title || '').toLowerCase().includes(q) || String(s.id || '').toLowerCase().includes(q)
    );
  }, [stories, storyFilter]);

  const loadChaptersForStory = useCallback(
    async (sid) => {
      if (!token || !sid) {
        setChapters([]);
        setDrafts({});
        setMetaInfo({ catalogOutOfSyncCount: 0, legacyPriceCount: 0 });
        return;
      }
      setLoadingChaps(true);
      try {
        const res = await workerApi.getPricingChapters(sid, token);
        const list = Array.isArray(res?.chapters) ? res.chapters : [];
        setChapters(list);
        setDrafts(buildDraftMap(list));
        setMetaInfo({
          catalogOutOfSyncCount: Number(res?.catalogOutOfSyncCount) || 0,
          legacyPriceCount: Number(res?.legacyPriceCount) || 0,
        });
      } catch (e) {
        setChapters([]);
        setDrafts({});
        onStatus?.(e?.message || 'Không tải được danh sách chương để chỉnh giá.');
      } finally {
        setLoadingChaps(false);
      }
    },
    [token, onStatus]
  );

  useEffect(() => {
    loadChaptersForStory(selectedStoryId);
  }, [selectedStoryId, loadChaptersForStory]);

  const handleUniformPriceInput = (rawVal) => {
    const cleaned = String(rawVal || '').replace(/[^\d]/g, '');
    const num = Number(cleaned) || 0;
    const nextStr = cleaned === '' ? '' : num > 0 ? String(num) : '0';
    setUniformPrice(nextStr);

    setDrafts((prev) => {
      let changed = false;
      const next = { ...prev };
      Object.keys(next).forEach((cid) => {
        const row = next[cid];
        if (!row?.uniformChecked) return;
        changed = true;
        if (num > 0) {
          next[cid] = { ...row, price: String(num), vip: true };
        } else if (nextStr === '0') {
          next[cid] = { ...row, price: '' };
        }
      });
      return changed ? next : prev;
    });
  };

  const handlePickQuickUniformPrice = (val) => {
    handleUniformPriceInput(String(val));
  };

  const handleToggleUniformRow = (cid, checked) => {
    const rawTrim = uniformPrice.trim();
    const uNum = Number(rawTrim) || 0;
    setDrafts((prev) => {
      const cur = prev[cid];
      if (!cur) return prev;
      if (checked) {
        const savedPrev = cur.uniformChecked ? cur.preUniform : { vip: cur.vip, price: cur.price };
        let nextPrice = cur.price;
        let nextVip = cur.vip;
        if (uNum > 0) {
          nextPrice = String(uNum);
          nextVip = true;
        } else if (rawTrim === '0') {
          nextPrice = '';
        }
        return {
          ...prev,
          [cid]: {
            ...cur,
            uniformChecked: true,
            preUniform: savedPrev,
            price: nextPrice,
            vip: nextVip,
          },
        };
      }
      if (cur.preUniform) {
        return {
          ...prev,
          [cid]: {
            ...cur,
            vip: cur.preUniform.vip,
            price: cur.preUniform.price,
            uniformChecked: false,
            preUniform: null,
          },
        };
      }
      return {
        ...prev,
        [cid]: {
          ...cur,
          uniformChecked: false,
          preUniform: null,
        },
      };
    });
  };

  const handleRowPriceChange = (cid, rawVal) => {
    const cleaned = String(rawVal || '').replace(/[^\d]/g, '');
    const num = Number(cleaned) || 0;
    setDrafts((prev) => {
      const cur = prev[cid];
      if (!cur) return prev;
      return {
        ...prev,
        [cid]: {
          ...cur,
          price: num > 0 ? String(num) : '',
          vip: num > 0 ? true : cur.vip,
          uniformChecked: false,
          preUniform: null,
        },
      };
    });
  };

  const handleRowVipChange = (chap, checked) => {
    setDrafts((prev) => {
      const cur = prev[chap.id];
      if (!cur) return prev;
      if (checked) {
        return {
          ...prev,
          [chap.id]: {
            ...cur,
            vip: true,
          },
        };
      }
      if ((Number(chap.requiredPoints) || 0) > 0) {
        onStatus?.(`Chương ${chap.id} đang có điểm VIP (${chap.requiredPoints} điểm) nên vẫn giữ VIP.`);
      }
      return {
        ...prev,
        [chap.id]: {
          ...cur,
          vip: false,
          price: '',
          uniformChecked: false,
          preUniform: null,
        },
      };
    });
  };

  const isRowDirty = useCallback((chap, draft) => {
    if (!chap || !draft) return false;
    const basePrice = Math.max(0, Math.floor(Number(chap.price) || 0));
    const baseVip = Boolean(chap.vip || basePrice > 0 || (Number(chap.requiredPoints) || 0) > 0);
    const eff = resolveEffectiveState(chap, draft);
    return eff.vip !== baseVip || eff.priceNum !== basePrice;
  }, []);

  const summary = useMemo(() => {
    let free = 0;
    let paid = 0;
    let unpublished = 0;
    let uniformSelected = 0;
    const dirtyItems = [];

    chapters.forEach((c) => {
      const d = drafts[c.id];
      if (!d) return;
      if (d.uniformChecked) uniformSelected++;
      const eff = resolveEffectiveState(c, d);
      if (eff.unpublished) unpublished++;
      else if (eff.priceNum > 0) paid++;
      else if (!eff.vip) free++;

      if (isRowDirty(c, d)) {
        dirtyItems.push({
          chapterId: c.id,
          price: eff.priceNum,
          vip: eff.vip,
        });
      }
    });

    return {
      total: chapters.length,
      free,
      paid,
      unpublished,
      uniformSelected,
      dirtyItems,
    };
  }, [chapters, drafts, isRowDirty]);

  const visibleChapters = useMemo(() => {
    const q = chapSearch.trim().toLowerCase();
    const list = chapters.filter((c) => {
      const d = drafts[c.id];
      if (q) {
        const hay = `${c.id} ${c.title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === 'all') return true;
      const eff = resolveEffectiveState(c, d);
      if (statusFilter === 'paid') return eff.priceNum > 0;
      if (statusFilter === 'unpublished') return eff.unpublished;
      if (statusFilter === 'free') return !eff.vip && eff.priceNum <= 0;
      if (statusFilter === 'dirty') return isRowDirty(c, d);
      return true;
    });

    return sortOrder === 'desc' ? [...list].reverse() : list;
  }, [chapters, drafts, chapSearch, statusFilter, sortOrder, isRowDirty]);

  const applyUniformCheckToList = (targetIds, shouldCheck) => {
    const rawTrim = uniformPrice.trim();
    const uNum = Number(rawTrim) || 0;
    const idSet = new Set(targetIds);
    setDrafts((prev) => {
      const next = { ...prev };
      idSet.forEach((cid) => {
        const cur = next[cid];
        if (!cur) return;
        if (shouldCheck) {
          const savedPrev = cur.uniformChecked ? cur.preUniform : { vip: cur.vip, price: cur.price };
          let nextPrice = cur.price;
          let nextVip = cur.vip;
          if (uNum > 0) {
            nextPrice = String(uNum);
            nextVip = true;
          } else if (rawTrim === '0') {
            nextPrice = '';
          }
          next[cid] = {
            ...cur,
            uniformChecked: true,
            preUniform: savedPrev,
            price: nextPrice,
            vip: nextVip,
          };
        } else if (cur.preUniform) {
          next[cid] = {
            ...cur,
            vip: cur.preUniform.vip,
            price: cur.preUniform.price,
            uniformChecked: false,
            preUniform: null,
          };
        } else {
          next[cid] = { ...cur, uniformChecked: false, preUniform: null };
        }
      });
      return next;
    });
  };

  const handleSelectRange = () => {
    const a = Number(rangeFrom);
    const b = Number(rangeTo);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
      onStatus?.('Nhập khoảng số chương hợp lệ (ví dụ từ 1 đến 50).');
      return;
    }
    const min = Math.min(a, b);
    const max = Math.max(a, b);
    const matchedIds = chapters
      .filter((c) => {
        const n = getNumericChapId(c.id);
        return Number.isFinite(n) && n >= min && n <= max;
      })
      .map((c) => c.id);
    if (matchedIds.length === 0) {
      onStatus?.(`Không tìm thấy chương nào trong khoảng ${min}–${max}.`);
      return;
    }
    applyUniformCheckToList(matchedIds, true);
    onStatus?.(`Đã tích đồng giá ${matchedIds.length} chương từ ${min} đến ${max}.`);
  };

  const handleBatchUniformVipAction = (makeVip) => {
    const selectedIds = chapters.filter((c) => drafts[c.id]?.uniformChecked).map((c) => c.id);
    if (selectedIds.length === 0) return;
    setDrafts((prev) => {
      const next = { ...prev };
      selectedIds.forEach((cid) => {
        const cur = next[cid];
        if (!cur) return;
        if (makeVip) {
          next[cid] = { ...cur, vip: true, price: '' };
        } else {
          next[cid] = { ...cur, vip: false, price: '' };
        }
      });
      return next;
    });
  };

  const handleResetAll = () => {
    setDrafts(buildDraftMap(chapters));
    onStatus?.('Đã hoàn tác toàn bộ thay đổi chưa lưu.');
  };

  const handleSavePricing = async (syncAll = false) => {
    if (!selectedStoryId || !token) return;
    const itemsToSave = syncAll
      ? chapters.map((c) => {
          const eff = resolveEffectiveState(c, drafts[c.id]);
          return { chapterId: c.id, price: eff.priceNum, vip: eff.vip };
        })
      : summary.dirtyItems;

    if (itemsToSave.length === 0) {
      onStatus?.('Chưa có thay đổi giá chương nào để lưu.');
      return;
    }

    setSaving(true);
    onStatus?.('');
    try {
      const res = await workerApi.bulkPrice(
        {
          storyId: selectedStoryId,
          items: itemsToSave,
        },
        token
      );
      clearStoryCache();
      await loadChaptersForStory(selectedStoryId);
      onSaved?.();
      onStatus?.(
        syncAll
          ? `Đã đồng bộ và lưu giá ${res?.updatedCount || itemsToSave.length} chương thành công.`
          : `Đã lưu thay đổi giá cho ${res?.updatedCount || itemsToSave.length} chương thành công.`
      );
    } catch (e) {
      onStatus?.(e?.message || 'Lưu giá chương thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const selectedStoryObj = stories.find((s) => s.id === selectedStoryId);

  return (
    <div className={`${CARD_CLS} max-w-4xl`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
            <Coins className="h-4 w-4 shrink-0" />
            <span>Đặt giá lẻ & đồng giá từng chương</span>
          </h2>
          <p className="mt-0.5 text-[11px] opacity-75">
            Tích <b>VIP</b> + để trống giá = <b>Chưa xuất bản</b> · Tích <b>VIP</b> + điền giá = <b>Phải mua</b> · Bỏ tích <b>VIP</b> & trống giá = <b>Free</b>.
          </p>
        </div>
        <button
          type="button"
          disabled={loadingChaps || saving || !selectedStoryId}
          onClick={() => loadChaptersForStory(selectedStoryId)}
          className="flex items-center gap-1 rounded-btn border border-rimuru-300 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-rimuru-50 disabled:opacity-50 dark:border-rimuru-700 dark:bg-rimuru-900"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingChaps ? 'animate-spin' : ''}`} />
          <span>Tải lại</span>
        </button>
      </div>

      {/* Chọn truyện */}
      <div className="grid gap-2 sm:grid-cols-[220px_1fr]">
        <div>
          <div className="mb-1 text-[11px] font-bold text-rimuru-800/85 dark:text-rimuru-200">Tìm nhanh truyện</div>
          <input
            value={storyFilter}
            onChange={(e) => setStoryFilter(e.target.value)}
            placeholder="Nhập tên hoặc ID truyện..."
            className={INPUT_CLS}
          />
        </div>
        <div>
          <div className="mb-1 text-[11px] font-bold text-rimuru-800/85 dark:text-rimuru-200">
            Chọn truyện (tự hiện danh sách chương bên dưới)
          </div>
          <select
            value={selectedStoryId}
            onChange={(e) => onSelectStory(e.target.value)}
            className={INPUT_CLS}
          >
            {selectedStoryObj && !filteredStories.some((s) => s.id === selectedStoryId) && (
              <option value={selectedStoryObj.id}>
                {selectedStoryObj.title} · {selectedStoryObj.chaptersCount} chương (đang chọn)
              </option>
            )}
            {filteredStories.length === 0 ? (
              <option value="">Không tìm thấy truyện phù hợp</option>
            ) : (
              filteredStories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} · {s.chaptersCount} chương
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {storyFilter.trim() && filteredStories.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {filteredStories.slice(0, 8).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectStory(s.id)}
              className={`rounded-tag border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                s.id === selectedStoryId
                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                  : 'border-rimuru-200 bg-white hover:bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-900'
              }`}
            >
              {s.title} ({s.chaptersCount})
            </button>
          ))}
        </div>
      )}

      {/* Cảnh báo nếu phát hiện giá cũ / lệch catalog */}
      {(metaInfo.catalogOutOfSyncCount > 0 || metaInfo.legacyPriceCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200">
          <span>
            {metaInfo.legacyPriceCount > 0 && `Đã khôi phục ${metaInfo.legacyPriceCount} chương dùng định dạng giá cũ. `}
            {metaInfo.catalogOutOfSyncCount > 0 &&
              `Có ${metaInfo.catalogOutOfSyncCount} chương chưa đồng bộ giá từ dữ liệu gốc ra trang truyện.`}
          </span>
          <button
            type="button"
            disabled={saving || loadingChaps}
            onClick={() => handleSavePricing(true)}
            className="rounded-tag bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            Đồng bộ ngay ({chapters.length} chương)
          </button>
        </div>
      )}

      {/* Khu nhập giá đồng giá phía trên */}
      <div className="space-y-2.5 rounded-card border border-rimuru-200 bg-white p-3 dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex flex-wrap items-end justify-between gap-2.5">
          <div className="min-w-[200px] flex-1">
            <div className="mb-1 text-[11px] font-extrabold text-rimuru-700 dark:text-rimuru-300">
              Giá đồng giá (đồng) — nhập ở đây rồi tích ô &quot;Đồng giá&quot; ở từng chương bên dưới
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={uniformPrice}
              onChange={(e) => handleUniformPriceInput(e.target.value)}
              placeholder="Ví dụ: 900"
              className={INPUT_CLS}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={chapters.length === 0}
              onClick={() => applyUniformCheckToList(visibleChapters.map((c) => c.id), true)}
              className="rounded-btn border border-rimuru-300 bg-rimuru-50 px-2.5 py-2 text-[11px] font-bold text-rimuru-700 hover:bg-rimuru-100 disabled:opacity-45 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              Tích đồng giá ({visibleChapters.length})
            </button>
            <button
              type="button"
              disabled={summary.uniformSelected === 0}
              onClick={() => applyUniformCheckToList(chapters.map((c) => c.id), false)}
              className="rounded-btn border border-rimuru-200 bg-white px-2.5 py-2 text-[11px] font-semibold hover:bg-rimuru-50 disabled:opacity-45 dark:border-rimuru-700 dark:bg-rimuru-900"
            >
              Bỏ tích ({summary.uniformSelected})
            </button>
          </div>
        </div>

        {/* Giá gợi ý nhanh */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold opacity-70">Gợi ý nhanh:</span>
          {QUICK_UNIFORM_PRICES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handlePickQuickUniformPrice(p)}
              className={`rounded-tag border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                uniformPrice === String(p)
                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                  : 'border-rimuru-200 bg-rimuru-50/70 hover:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-800'
              }`}
            >
              {p.toLocaleString('vi-VN')}đ
            </button>
          ))}
        </div>

        {/* Tiện ích chọn theo khoảng & xử lý hàng loạt cho mục đã tích */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rimuru-100 pt-2 dark:border-rimuru-800">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold opacity-75">Chọn nhanh khoảng:</span>
            <input
              type="number"
              inputMode="numeric"
              value={rangeFrom}
              onChange={(e) => setRangeFrom(e.target.value)}
              placeholder="Từ"
              className="w-16 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
            />
            <span>–</span>
            <input
              type="number"
              inputMode="numeric"
              value={rangeTo}
              onChange={(e) => setRangeTo(e.target.value)}
              placeholder="Đến"
              className="w-16 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
            />
            <button
              type="button"
              disabled={chapters.length === 0}
              onClick={handleSelectRange}
              className="rounded-btn bg-rimuru-100 px-2.5 py-1 font-bold text-rimuru-700 hover:bg-rimuru-200 disabled:opacity-45 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              Tích khoảng này
            </button>
          </div>

          {summary.uniformSelected > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleBatchUniformVipAction(true)}
                className="flex items-center gap-1 rounded-btn border border-violet-300 bg-violet-50 px-2 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-100 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200"
              >
                <EyeOff className="h-3 w-3" />
                <span>Chưa xuất bản ({summary.uniformSelected})</span>
              </button>
              <button
                type="button"
                onClick={() => handleBatchUniformVipAction(false)}
                className="flex items-center gap-1 rounded-btn border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                <Unlock className="h-3 w-3" />
                <span>Cho Free ({summary.uniformSelected})</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Thống kê + Thanh lưu */}
      <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-card border border-rimuru-300 bg-white/95 px-3 py-2.5 text-xs shadow-sm backdrop-blur dark:border-rimuru-700 dark:bg-rimuru-900/95">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-bold text-rimuru-700 dark:text-rimuru-200">
            {selectedStoryObj?.title || selectedStoryId}
          </span>
          <span className="opacity-50">·</span>
          <span>Tổng <b>{summary.total}</b></span>
          <span className="rounded-tag bg-rimuru-100 px-1.5 py-0.5 font-semibold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
            Bán: {summary.paid}
          </span>
          <span className="rounded-tag bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-700 dark:bg-violet-900/60 dark:text-violet-200">
            Chưa XB: {summary.unpublished}
          </span>
          <span className="rounded-tag bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200">
            Free: {summary.free}
          </span>
          {summary.dirtyItems.length > 0 && (
            <span className="rounded-tag bg-amber-100 px-2 py-0.5 font-extrabold text-amber-800 dark:bg-amber-900/70 dark:text-amber-200">
              Đã sửa {summary.dirtyItems.length} chương
            </span>
          )}
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          {summary.dirtyItems.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetAll}
              className="flex items-center gap-1 rounded-btn border border-rimuru-300 bg-white px-3 py-1.5 text-[11px] font-bold hover:bg-rimuru-50 disabled:opacity-50 dark:border-rimuru-700 dark:bg-rimuru-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Hoàn tác</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || loadingChaps || summary.dirtyItems.length === 0}
            onClick={() => handleSavePricing(false)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-btn bg-rimuru-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-rimuru-600 disabled:opacity-45 sm:flex-none"
          >
            <Save className="h-3.5 w-3.5" />
            <span>
              {saving
                ? 'Đang lưu...'
                : summary.dirtyItems.length > 0
                  ? `Lưu giá (${summary.dirtyItems.length} chương)`
                  : 'Chưa có thay đổi'}
            </span>
          </button>
        </div>
      </div>

      {/* Bộ lọc danh sách chương */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
          <input
            value={chapSearch}
            onChange={(e) => setChapSearch(e.target.value)}
            placeholder="Tìm theo số hoặc tên chương..."
            className={`${INPUT_CLS} pl-8`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'all', label: 'Tất cả' },
            { id: 'paid', label: 'Có giá' },
            { id: 'unpublished', label: 'Chưa XB' },
            { id: 'free', label: 'Free' },
            { id: 'dirty', label: `Đã sửa (${summary.dirtyItems.length})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-tag border px-2 py-1 text-[11px] font-bold ${
                statusFilter === f.id
                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                  : 'border-rimuru-200 bg-white hover:bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-900'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
            className="rounded-tag border border-rimuru-200 bg-white px-2 py-1 text-[11px] font-semibold hover:bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-900"
          >
            {sortOrder === 'asc' ? '1 → Cuối' : 'Cuối → 1'}
          </button>
        </div>
      </div>

      {/* Danh sách toàn bộ chương */}
      {loadingChaps ? (
        <div className="rounded-card border border-rimuru-200 bg-white py-10 text-center text-xs opacity-70 dark:border-rimuru-800 dark:bg-rimuru-900">
          Đang tải toàn bộ danh sách chương...
        </div>
      ) : visibleChapters.length === 0 ? (
        <div className="rounded-card border border-rimuru-200 bg-white py-10 text-center text-xs opacity-70 dark:border-rimuru-800 dark:bg-rimuru-900">
          {chapters.length === 0 ? 'Truyện này chưa có chương nào.' : 'Không có chương nào khớp bộ lọc.'}
        </div>
      ) : (
        <div className="space-y-1.5">
          {/* Header cột trên desktop */}
          <div className="hidden items-center gap-3 px-3 text-[11px] font-bold opacity-65 sm:grid sm:grid-cols-[1fr_76px_150px_100px]">
            <div>Chương</div>
            <div className="text-center">VIP</div>
            <div>Giá lẻ (đ)</div>
            <div className="text-center">Đồng giá</div>
          </div>

          <div className="max-h-[65vh] space-y-1.5 overflow-y-auto pr-0.5">
            {visibleChapters.map((c) => {
              const draft = drafts[c.id] || { vip: Boolean(c.vip), price: c.price > 0 ? String(c.price) : '', uniformChecked: false };
              const eff = resolveEffectiveState(c, draft);
              const dirty = isRowDirty(c, draft);

              return (
                <div
                  key={c.id}
                  className={`grid grid-cols-1 items-center gap-2 rounded-btn border px-3 py-2 transition-colors sm:grid-cols-[1fr_76px_150px_100px] sm:gap-3 ${
                    dirty
                      ? 'border-amber-400 bg-amber-50/70 dark:border-amber-600/70 dark:bg-amber-950/30'
                      : 'border-rimuru-200 bg-white dark:border-rimuru-800 dark:bg-rimuru-900'
                  }`}
                >
                  {/* Tên chương & trạng thái hiện tại */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold">{c.id} · {c.title}</span>
                      {dirty && (
                        <span className="shrink-0 rounded-tag bg-amber-200 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-900 dark:bg-amber-800 dark:text-amber-100">
                          Đã sửa
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {eff.unpublished ? (
                        <span className="inline-flex items-center gap-0.5 rounded-tag bg-violet-100 px-1.5 py-0.5 font-bold text-violet-700 dark:bg-violet-900/60 dark:text-violet-200">
                          <EyeOff className="h-2.5 w-2.5" />
                          VIP · Chưa xuất bản
                        </span>
                      ) : eff.priceNum > 0 ? (
                        <span className="inline-flex items-center gap-0.5 rounded-tag bg-rimuru-100 px-1.5 py-0.5 font-bold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                          <Lock className="h-2.5 w-2.5" />
                          VIP · {eff.priceNum.toLocaleString('vi-VN')}đ
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-tag bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200">
                          <Check className="h-2.5 w-2.5" />
                          Miễn phí (Free)
                        </span>
                      )}
                      {eff.reqPts > 0 && (
                        <span className="rounded-tag bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {eff.reqPts} điểm VIP
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Điều khiển trên mobile / desktop */}
                  <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:contents">
                    {/* Ô tích VIP */}
                    <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-btn border border-rimuru-200/80 bg-rimuru-50/50 px-2 py-1.5 text-[11px] font-bold sm:border-0 sm:bg-transparent sm:p-0 dark:border-rimuru-700">
                      <input
                        type="checkbox"
                        checked={eff.vip}
                        onChange={(e) => handleRowVipChange(c, e.target.checked)}
                        className="h-4 w-4 accent-rimuru-500"
                      />
                      <span className="sm:hidden">VIP</span>
                    </label>

                    {/* Khung điền giá lẻ */}
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draft.price}
                        onChange={(e) => handleRowPriceChange(c.id, e.target.value)}
                        placeholder={eff.vip ? 'Trống = Chưa XB' : 'Trống = Free'}
                        className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-2.5 py-1.5 pr-6 text-xs font-bold outline-none transition-colors focus:border-rimuru-500 focus:bg-white dark:border-rimuru-700 dark:bg-rimuru-800/70 dark:focus:bg-rimuru-900"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold opacity-55">
                        đ
                      </span>
                    </div>

                    {/* Ô tích đồng giá */}
                    <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-btn border border-rimuru-200/80 bg-rimuru-50/50 px-2 py-1.5 text-[11px] font-bold sm:border-0 sm:bg-transparent sm:p-0 dark:border-rimuru-700">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.uniformChecked)}
                        onChange={(e) => handleToggleUniformRow(c.id, e.target.checked)}
                        className="h-4 w-4 accent-rimuru-500"
                      />
                      <span className="sm:hidden">Đồng giá</span>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
