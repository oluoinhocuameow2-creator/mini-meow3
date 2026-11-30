import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { compressImageToWebp, uploadWebpToStorage } from '../utils/imageWebp';
import { isRichHtmlEmpty, sanitizeRichHtml } from '../utils/richHtml';

const TEXT_COLORS = [
  { label: 'Mặc định', value: '' },
  { label: 'Đen', value: '#1e293b' },
  { label: 'Xanh dương', value: '#2684c4' },
  { label: 'Đỏ hồng', value: '#e11d48' },
  { label: 'Tím', value: '#7c3aed' },
  { label: 'Xanh lá', value: '#059669' },
  { label: 'Cam', value: '#d97706' },
  { label: 'Xám', value: '#64748b' },
];

export default function RichTextEditor({
  value = '',
  onChange,
  placeholder = 'Nhập hoặc dán nội dung...',
  minHeight = 200,
  uploadFolder = 'chapters',
  customerId = '',
  token = '',
}) {
  const editorRef = useRef(null);
  const lastEmittedRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const savedRangeRef = useRef(null);

  const [empty, setEmpty] = useState(() => isRichHtmlEmpty(value));
  const [isFocused, setIsFocused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showImgBox, setShowImgBox] = useState(false);
  const [imgUrl, setImgUrl] = useState('');
  const [imgBusy, setImgBusy] = useState(false);
  const [imgErr, setImgErr] = useState('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const incoming = String(value || '');
    if (incoming === lastEmittedRef.current) return;
    if (el.innerHTML !== incoming) {
      el.innerHTML = incoming;
    }
    lastEmittedRef.current = incoming;
    setEmpty(isRichHtmlEmpty(incoming));
  }, [value]);

  useEffect(() => () => clearTimeout(debounceTimerRef.current), []);

  const emitNow = () => {
    clearTimeout(debounceTimerRef.current);
    const el = editorRef.current;
    if (!el) return;
    const cleaned = isRichHtmlEmpty(el.innerHTML) ? '' : sanitizeRichHtml(el.innerHTML);
    lastEmittedRef.current = cleaned;
    setEmpty(cleaned === '');
    onChange?.(cleaned);
  };

  const scheduleEmit = () => {
    const el = editorRef.current;
    if (!el) return;
    setEmpty(isRichHtmlEmpty(el.innerHTML));
    clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(emitNow, 120);
  };

  const saveSelection = () => {
    const sel = window.getSelection?.();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current?.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection?.();
    if (!sel || !savedRangeRef.current) return;
    try {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } catch {}
  };

  const execCmd = (cmd, arg = null) => {
    restoreSelection();
    try {
      document.execCommand(cmd, false, arg);
    } catch {}
    emitNow();
  };

  const insertImageAtCursor = (src) => {
    restoreSelection();
    const cleanSrc = String(src || '').trim();
    if (!cleanSrc) return;
    const imgHtml = `<p><img src="${cleanSrc.replace(/"/g, '&quot;')}" alt="Ảnh minh họa" /></p><p><br/></p>`;
    try {
      document.execCommand('insertHTML', false, imgHtml);
    } catch {
      if (editorRef.current) {
        editorRef.current.innerHTML += imgHtml;
      }
    }
    setShowImgBox(false);
    setImgUrl('');
    setImgErr('');
    emitNow();
  };

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImgErr('Vui lòng chọn tệp ảnh hợp lệ.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setImgErr('Ảnh vượt quá 15 MB.');
      return;
    }
    setImgErr('');
    setImgBusy(true);
    try {
      let webp = await compressImageToWebp(file, 1400, 0.8);
      if (webp.length > 750000) {
        webp = await compressImageToWebp(file, 1080, 0.65);
      }
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: uploadFolder,
        itemId: `inline_${Date.now()}`,
        customerId,
        token,
      });
      insertImageAtCursor(savedUrl);
    } catch (err) {
      setImgErr(err?.message || 'Không chèn được ảnh.');
    } finally {
      setImgBusy(false);
    }
  };

  const handlePaste = (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        saveSelection();
        handleUploadImage({ target: { files: [file], value: '' } });
        return;
      }
    }
    const html = e.clipboardData?.getData('text/html');
    if (html) {
      e.preventDefault();
      const safe = sanitizeRichHtml(html);
      try {
        document.execCommand('insertHTML', false, safe);
      } catch {}
      emitNow();
    }
  };

  const tbBtn =
    'grid h-8 min-w-[32px] shrink-0 place-items-center rounded-btn border border-transparent px-1.5 text-rimuru-700 hover:border-rimuru-300 hover:bg-white active:bg-rimuru-100 dark:text-rimuru-200 dark:hover:border-rimuru-700 dark:hover:bg-rimuru-800';

  const keepFocus = (e) => e.preventDefault();

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-white p-2 sm:p-4 dark:bg-rimuru-900'
          : 'min-w-0 max-w-full overflow-hidden rounded-btn border border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
      }
    >
      <div className="flex flex-col border-b border-rimuru-200 bg-rimuru-50/90 dark:border-rimuru-700 dark:bg-rimuru-800/70">
        <div className="rm-scroll-x flex items-center gap-1 overflow-x-auto px-2 py-1.5">
          <button type="button" title="Hoàn tác" onMouseDown={keepFocus} onClick={() => execCmd('undo')} className={tbBtn}>
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Làm lại" onMouseDown={keepFocus} onClick={() => execCmd('redo')} className={tbBtn}>
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <select
            aria-label="Kiểu đoạn văn"
            defaultValue="P"
            onChange={(e) => {
              execCmd('formatBlock', e.target.value);
              e.target.value = 'P';
            }}
            className="h-8 shrink-0 rounded-btn border border-rimuru-200 bg-white px-2 text-[11px] font-semibold text-rimuru-800 outline-none dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-100"
          >
            <option value="P">Văn bản thường</option>
            <option value="H2">Tiêu đề lớn</option>
            <option value="H3">Tiêu đề nhỏ</option>
            <option value="BLOCKQUOTE">Trích dẫn</option>
          </select>

          <button type="button" title="In đậm" onMouseDown={keepFocus} onClick={() => execCmd('bold')} className={tbBtn}>
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="In nghiêng" onMouseDown={keepFocus} onClick={() => execCmd('italic')} className={tbBtn}>
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Gạch chân" onMouseDown={keepFocus} onClick={() => execCmd('underline')} className={tbBtn}>
            <Underline className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Gạch ngang" onMouseDown={keepFocus} onClick={() => execCmd('strikeThrough')} className={tbBtn}>
            <Strikethrough className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Màu chữ"
            onMouseDown={keepFocus}
            onClick={() => {
              saveSelection();
              setShowColorMenu((v) => !v);
              setShowImgBox(false);
            }}
            className={tbBtn}
          >
            <Palette className="h-3.5 w-3.5" />
          </button>

          <button type="button" title="Căn trái" onMouseDown={keepFocus} onClick={() => execCmd('justifyLeft')} className={tbBtn}>
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Căn giữa" onMouseDown={keepFocus} onClick={() => execCmd('justifyCenter')} className={tbBtn}>
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Căn phải" onMouseDown={keepFocus} onClick={() => execCmd('justifyRight')} className={tbBtn}>
            <AlignRight className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Căn đều" onMouseDown={keepFocus} onClick={() => execCmd('justifyFull')} className={tbBtn}>
            <AlignJustify className="h-3.5 w-3.5" />
          </button>

          <button type="button" title="Danh sách chấm" onMouseDown={keepFocus} onClick={() => execCmd('insertUnorderedList')} className={tbBtn}>
            <List className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Danh sách số" onMouseDown={keepFocus} onClick={() => execCmd('insertOrderedList')} className={tbBtn}>
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Đường kẻ ngang" onMouseDown={keepFocus} onClick={() => execCmd('insertHorizontalRule')} className={tbBtn}>
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Xóa định dạng" onMouseDown={keepFocus} onClick={() => execCmd('removeFormat')} className={tbBtn}>
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Chèn ảnh"
            onMouseDown={keepFocus}
            onClick={() => {
              saveSelection();
              setShowImgBox((v) => !v);
              setShowColorMenu(false);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-btn border border-rimuru-300 bg-white px-2 text-[11px] font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-600 dark:bg-rimuru-900 dark:text-rimuru-200"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Chèn ảnh</span>
          </button>

          <button
            type="button"
            title={fullscreen ? 'Thu nhỏ khung soạn' : 'Phóng to toàn màn hình'}
            onClick={() => setFullscreen((v) => !v)}
            className="ml-auto grid h-8 min-w-[32px] shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-white px-2 text-rimuru-700 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        {showColorMenu && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-rimuru-200 bg-white px-2.5 py-2 dark:border-rimuru-700 dark:bg-rimuru-900">
            <span className="text-[11px] font-bold opacity-75">Màu chữ:</span>
            {TEXT_COLORS.map((c) => (
              <button
                key={c.label}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  execCmd('foreColor', c.value || 'inherit');
                  setShowColorMenu(false);
                }}
                className="inline-flex items-center gap-1 rounded-btn border border-rimuru-200 px-2 py-1 text-[11px] font-semibold hover:border-rimuru-500 dark:border-rimuru-700"
              >
                {c.value && <span style={{ backgroundColor: c.value }} className="h-2.5 w-2.5 rounded-full" />}
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        )}

        {showImgBox && (
          <div className="space-y-2 border-t border-rimuru-200 bg-white p-2.5 dark:border-rimuru-700 dark:bg-rimuru-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-btn bg-rimuru-500 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rimuru-600">
                <Upload className="h-3.5 w-3.5" />
                <span>{imgBusy ? 'Đang tải ảnh lên...' : 'Chọn ảnh từ máy'}</span>
                <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" disabled={imgBusy} />
              </label>
              <button
                type="button"
                onClick={() => setShowImgBox(false)}
                className="rounded-btn border border-rimuru-200 p-1 text-rimuru-600 dark:border-rimuru-700 dark:text-rimuru-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-col gap-1.5 sm:flex-row">
              <input
                type="url"
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                placeholder="Hoặc dán link ảnh https://..."
                className="min-h-[34px] min-w-0 flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-2.5 py-1.5 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800"
              />
              <button
                type="button"
                onClick={() => {
                  const u = imgUrl.trim();
                  if (!u.startsWith('https://') && !u.startsWith('http://')) {
                    setImgErr('Link ảnh cần bắt đầu bằng https://');
                    return;
                  }
                  insertImageAtCursor(u);
                }}
                className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-btn border border-rimuru-300 bg-white px-3 py-1.5 text-[11px] font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Chèn link</span>
              </button>
            </div>
            {imgErr && <div className="text-[11px] font-semibold text-rose-500">{imgErr}</div>}
          </div>
        )}
      </div>

      <div className={`relative ${fullscreen ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>
        {isFocused && !fullscreen && (
          <div className="flex items-center justify-between border-b border-rimuru-100 bg-rimuru-50/70 px-3 py-1 text-[10px] font-semibold text-rimuru-600 dark:border-rimuru-800 dark:bg-rimuru-800/50 dark:text-rimuru-300">
            <span>Đang nhập liệu · Khóa cuộn trang</span>
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => {
                setIsFocused(false);
                editorRef.current?.blur();
              }}
              className="rounded-tag border border-rimuru-300 bg-white px-2 py-0.5 font-bold text-rimuru-700 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
            >
              Xong
            </button>
          </div>
        )}
        <div className="relative">
          {empty && (
            <div className="pointer-events-none absolute left-3 top-2.5 text-xs opacity-50">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onFocus={() => setIsFocused(true)}
            onInput={scheduleEmit}
            onBlur={() => {
              setIsFocused(false);
              saveSelection();
              emitNow();
            }}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            onPaste={handlePaste}
            style={{ minHeight: fullscreen ? '100%' : `${minHeight}px` }}
            className={`rm-rich-content w-full min-w-0 max-w-full px-3 py-2.5 text-xs leading-relaxed outline-none sm:text-[13px] ${
              fullscreen
                ? 'h-full max-h-none overflow-y-auto overscroll-contain'
                : isFocused
                  ? 'max-h-[54vh] overflow-y-auto overscroll-contain ring-1 ring-inset ring-rimuru-400/60'
                  : 'overflow-visible max-h-none [touch-action:pan-y]'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
