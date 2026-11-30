import { useEffect, useState } from 'react';
import { Check, Download, FileArchive, FileText, X } from 'lucide-react';
import { workerApi } from '../services/api';
import { EXPORT_FORMATS, exportChaptersToFile } from '../utils/chapterExport';

export default function ChapterExportModal({
  open,
  onClose,
  storyId,
  storyTitle = '',
  chapters = [],
  token = '',
}) {
  const [scope, setScope] = useState('all');
  const [selectedMap, setSelectedMap] = useState({});
  const [rangeText, setRangeText] = useState('');
  const [format, setFormat] = useState('docx');
  const [packageMode, setPackageMode] = useState('single');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setMsg('');
    setErr('');
  }, [open, storyId]);

  if (!open) return null;

  const fmtInfo = EXPORT_FORMATS.find((f) => f.id === format) || EXPORT_FORMATS[0];
  const selectedIds =
    scope === 'all'
      ? chapters.map((c) => String(c.id))
      : chapters.filter((c) => selectedMap[c.id]).map((c) => String(c.id));

  const applyRange = () => {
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
    chapters.forEach((c) => {
      const idStr = String(c.id);
      const numMatch = idStr.match(/\d+/);
      if (wanted.has(idStr) || (numMatch && wanted.has(numMatch[0]))) {
        next[c.id] = true;
      }
    });
    setSelectedMap(next);
  };

  const handleExport = async () => {
    if (!storyId) return;
    if (selectedIds.length === 0) {
      setErr('Vui lòng chọn ít nhất 1 chương để xuất.');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await workerApi.exportChapters(storyId, token);
      const wantedSet = new Set(selectedIds);
      const exportChaps = (res?.chapters || []).filter((c) => wantedSet.has(String(c.id)));
      if (exportChaps.length === 0) {
        setErr('Không tìm thấy nội dung chương đã chọn.');
        return;
      }
      const out = exportChaptersToFile({
        story: res.story || { id: storyId, title: storyTitle || storyId },
        chapters: exportChaps,
        format,
        packageMode: fmtInfo.canSplitZip ? packageMode : 'single',
      });
      setMsg(`Đã xuất ${out.count} chương → ${out.filename}`);
    } catch (e) {
      setErr(e?.message || 'Xuất file thất bại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="animate-rm-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-rm-modal flex max-h-[90dvh] w-full min-w-0 max-w-lg flex-col overflow-hidden rounded-t-[10px] border border-rimuru-200 bg-white text-xs shadow-xl sm:rounded-[10px] dark:border-rimuru-700 dark:bg-rimuru-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rimuru-200 bg-rimuru-50/70 px-4 py-3 sm:px-5 dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-rimuru-500" />
            <div className="min-w-0">
              <strong className="block truncate text-sm text-rimuru-800 dark:text-rimuru-100">
                Xuất file chương
              </strong>
              <span className="block truncate text-[11px] opacity-70">{storyTitle || storyId}</span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="shrink-0 rounded-btn border border-rimuru-200 bg-white p-1.5 text-rimuru-600 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain px-3.5 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
          <div className="space-y-2 rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/30">
            <div className="font-bold">1. Chọn chương muốn xuất</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`min-h-[36px] rounded-btn border px-2.5 py-1.5 font-bold ${
                  scope === 'all'
                    ? 'border-rimuru-500 bg-rimuru-500 text-white'
                    : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                }`}
              >
                Xuất hết ({chapters.length})
              </button>
              <button
                type="button"
                onClick={() => setScope('pick')}
                className={`min-h-[36px] rounded-btn border px-2.5 py-1.5 font-bold ${
                  scope === 'pick'
                    ? 'border-rimuru-500 bg-rimuru-500 text-white'
                    : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                }`}
              >
                Chọn chương ({Object.values(selectedMap).filter(Boolean).length})
              </button>
            </div>

            {scope === 'pick' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  <input
                    value={rangeText}
                    onChange={(e) => setRangeText(e.target.value)}
                    placeholder="Nhập khoảng nhanh: vd 1-10, 15..."
                    className="min-w-0 flex-1 rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                  />
                  <button
                    type="button"
                    onClick={applyRange}
                    className="shrink-0 rounded-btn border border-rimuru-300 bg-white px-2.5 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                  >
                    Chọn khoảng
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedMap(Object.fromEntries(chapters.map((c) => [c.id, true])))
                    }
                    className="shrink-0 rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 font-semibold dark:border-rimuru-700 dark:bg-rimuru-900"
                  >
                    Tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMap({})}
                    className="shrink-0 rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 font-semibold dark:border-rimuru-700 dark:bg-rimuru-900"
                  >
                    Bỏ chọn
                  </button>
                </div>

                <div className="max-h-44 space-y-1 overflow-y-auto rounded-btn border border-rimuru-200 bg-white p-2 dark:border-rimuru-700 dark:bg-rimuru-900">
                  {chapters.length === 0 ? (
                    <div className="py-4 text-center opacity-65">Truyện chưa có chương nào.</div>
                  ) : (
                    chapters.map((c) => {
                      const checked = Boolean(selectedMap[c.id]);
                      const isUnpub = Boolean(c.vip) && Number(c.price || 0) <= 0 && Number(c.requiredPoints || 0) <= 0;
                      return (
                        <label
                          key={c.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-tag px-2 py-1.5 ${
                            checked ? 'bg-rimuru-50 dark:bg-rimuru-800/60' : 'hover:bg-rimuru-50/50 dark:hover:bg-rimuru-800/30'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedMap((prev) => ({ ...prev, [c.id]: e.target.checked }))
                              }
                            />
                            <span className="truncate font-semibold">
                              {c.id} · {c.title}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] opacity-65">
                            {isUnpub ? 'Chưa XB' : c.vip ? 'VIP' : 'Free'}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/30">
            <div className="font-bold">2. Chọn định dạng file</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {EXPORT_FORMATS.map((f) => {
                const active = format === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={`flex flex-col items-start rounded-btn border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-rimuru-500 bg-rimuru-500 text-white'
                        : 'border-rimuru-200 bg-white hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-900'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between font-extrabold">
                      <span>.{f.label}</span>
                      {active && <Check className="h-3.5 w-3.5" />}
                    </div>
                    <span className={`mt-0.5 text-[10px] ${active ? 'text-white/90' : 'opacity-70'}`}>
                      {f.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedIds.length > 1 && fmtInfo.canSplitZip && (
            <div className="space-y-1.5 rounded-btn border border-rimuru-200 bg-rimuru-50/50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/30">
              <div className="font-bold">3. Cách đóng gói ({selectedIds.length} chương)</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPackageMode('single')}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-btn border px-2.5 py-1.5 font-bold ${
                    packageMode === 'single'
                      ? 'border-rimuru-500 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Gộp 1 file</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPackageMode('zip')}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-btn border px-2.5 py-1.5 font-bold ${
                    packageMode === 'zip'
                      ? 'border-rimuru-500 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                  }`}
                >
                  <FileArchive className="h-3.5 w-3.5" />
                  <span>Tách từng file (.zip)</span>
                </button>
              </div>
            </div>
          )}

          {err && (
            <div className="rounded-btn bg-rose-50 px-3 py-2 font-semibold text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
              {err}
            </div>
          )}
          {msg && (
            <div className="rounded-btn bg-emerald-50 px-3 py-2 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              {msg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || chapters.length === 0}
            onClick={handleExport}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-btn bg-rimuru-500 px-4 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>
              {busy
                ? 'Đang tải và đóng gói...'
                : `Xuất ${selectedIds.length} chương (.${fmtInfo.canSplitZip && packageMode === 'zip' && selectedIds.length > 1 ? 'zip' : fmtInfo.id})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
