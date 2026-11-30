import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';

export const READER_PRESETS = {
  white: { label: 'Trắng', bg: '#ffffff', text: '#1f2937' },
  cream: { label: 'Kem', bg: '#f7f0df', text: '#3b2f24' },
  pink: { label: 'Hồng', bg: '#fff0f6', text: '#4b2a3c' },
  blue: { label: 'Xanh', bg: '#edf6ff', text: '#1e3b54' },
  night: { label: 'Đêm', bg: '#211f29', text: '#eee8f0' },
};

function wrapCanvasParagraph(ctx, text, maxWidth) {
  const safeMax = Math.max(80, maxWidth);
  const blocks = String(text || '').split('\n');
  const lines = [];

  for (const block of blocks) {
    const words = block.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= safeMax) {
        current = test;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      // Break unusually long unbroken tokens (such as URLs) by character width.
      if (ctx.measureText(word).width > safeMax) {
        let chunk = '';
        for (const ch of word) {
          const next = chunk + ch;
          if (ctx.measureText(next).width > safeMax && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = next;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length ? lines : [''];
}

function drawJustifiedLine(ctx, line, x, y, maxWidth, shouldJustify) {
  if (!shouldJustify) {
    ctx.fillText(line, x, y);
    return;
  }
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) {
    ctx.fillText(line, x, y);
    return;
  }
  let wordsWidth = 0;
  for (const w of words) wordsWidth += ctx.measureText(w).width;
  if (wordsWidth < maxWidth * 0.58 || wordsWidth >= maxWidth) {
    ctx.fillText(line, x, y);
    return;
  }
  const gap = (maxWidth - wordsWidth) / (words.length - 1);
  let curX = x;
  for (const w of words) {
    ctx.fillText(w, curX, y);
    curX += ctx.measureText(w).width + gap;
  }
}

function ParagraphCanvas({
  text,
  fontSize,
  lineHeight,
  fontFamily,
  preset,
  resizeTick,
  containerWidth,
  fontReadyTick,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const theme = READER_PRESETS[preset] || READER_PRESETS.blue;

  const estimatedHeight = useMemo(() => {
    const step = Math.round(fontSize * lineHeight);
    const padY = Math.max(6, Math.round(fontSize * 0.28));
    const approxWidth = Math.max(200, (containerWidth || 640) - 48);
    const charsPerLine = Math.max(18, Math.floor(approxWidth / (fontSize * 0.52)));
    const lines = Math.max(1, Math.ceil(String(text || '').length / charsPerLine));
    return Math.max(step + padY * 2, lines * step + padY * 2);
  }, [text, fontSize, lineHeight, containerWidth]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || visible) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '420px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const el = wrapRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    const width = Math.floor(el.clientWidth || containerWidth || 0);
    if (width <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const font = `${fontSize}px ${fontFamily}`;
    const padX = 4;
    const padY = Math.max(6, Math.round(fontSize * 0.28));
    const step = Math.round(fontSize * lineHeight);
    const availWidth = Math.max(80, width - padX * 2);

    ctx.font = font;
    const lines = wrapCanvasParagraph(ctx, text, availWidth);
    const height = Math.max(step + padY * 2, lines.length * step + padY * 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.font = font;
    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'top';
    lines.forEach((line, idx) => {
      const nextLine = lines[idx + 1];
      const shouldJustify = idx < lines.length - 1 && Boolean(line.trim()) && nextLine !== '';
      drawJustifiedLine(ctx, line, padX, padY + idx * step, availWidth, shouldJustify);
    });

    setMeasuredHeight(height);
  }, [visible, resizeTick, containerWidth, fontReadyTick, text, fontSize, lineHeight, fontFamily, theme.bg, theme.text]);

  return (
    <div
      ref={wrapRef}
      className="w-full overflow-hidden"
      style={{ minHeight: `${measuredHeight || estimatedHeight}px` }}
    >
      {visible && <canvas ref={canvasRef} className="block select-none" />}
    </div>
  );
}

export default function CanvasReader({
  paragraphs = [],
  fontSize = 18,
  lineHeight = 1.9,
  fontFamily = 'Be Vietnam Pro, sans-serif',
  preset = 'blue',
  paragraphCounts = {},
  onOpenParagraphComment,
}) {
  const containerRef = useRef(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [resizeTick, setResizeTick] = useState(0);
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const theme = READER_PRESETS[preset] || READER_PRESETS.blue;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let rafId = 0;
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect?.width || 0);
      if (w <= 0) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setContainerWidth(w);
        setResizeTick((t) => t + 1);
      });
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontReadyTick((t) => t + 1);
      });
    }
    return () => {
      active = false;
    };
  }, [fontFamily, fontSize]);

  return (
    <div
      ref={containerRef}
      className="mx-auto w-full max-w-5xl space-y-4 px-1 py-2 sm:space-y-5 sm:px-6"
      style={{ backgroundColor: theme.bg, color: theme.text }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {paragraphs.map((p, i) => {
        const count = Number(paragraphCounts[String(i)] || 0);
        const isImg = typeof p === 'string' && p.startsWith('__MEOW_IMG__:');
        const imgSrc = isImg ? p.slice('__MEOW_IMG__:'.length).trim() : '';
        return (
          <div key={i} className="group relative flex items-start gap-2 sm:pl-8">
            <div className="min-w-0 flex-1">
              {isImg ? (
                <img
                  src={imgSrc}
                  alt={`Minh họa đoạn ${i + 1}`}
                  loading="lazy"
                  draggable={false}
                  className="mx-auto my-2 max-h-[75vh] max-w-full rounded-btn object-contain shadow-sm"
                />
              ) : (
                <ParagraphCanvas
                  text={p}
                  fontSize={fontSize}
                  lineHeight={lineHeight}
                  fontFamily={fontFamily}
                  preset={preset}
                  resizeTick={resizeTick}
                  containerWidth={containerWidth}
                  fontReadyTick={fontReadyTick}
                />
              )}
            </div>
            {onOpenParagraphComment && (
              <button
                type="button"
                onClick={() => onOpenParagraphComment(String(i))}
                title={`Bình luận đoạn ${i + 1}`}
                aria-label={`Bình luận đoạn ${i + 1}${count > 0 ? ` · ${count} bình luận` : ''}`}
                className={`mt-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-bold transition ${
                  count > 0
                    ? 'border-rimuru-400 bg-rimuru-500 text-white shadow-sm opacity-95'
                    : 'border-current/20 bg-white/75 text-inherit opacity-50 hover:opacity-100 dark:bg-rimuru-900/75'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.9} />
                {count > 0 && <span>{count}</span>}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}