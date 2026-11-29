import { useEffect, useRef, useState } from 'react';

export const READER_PRESETS = {
  white: { label: 'Trắng', bg: '#ffffff', text: '#1f2937' },
  cream: { label: 'Kem', bg: '#f7f0df', text: '#3b2f24' },
  pink: { label: 'Hồng', bg: '#fff0f6', text: '#4b2a3c' },
  blue: { label: 'Xanh', bg: '#edf6ff', text: '#1e3b54' },
  night: { label: 'Đêm', bg: '#211f29', text: '#eee8f0' },
};

function ParagraphCanvas({ text, fontSize, lineHeight, fontFamily, preset }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [wrapWidth, setWrapWidth] = useState(0);
  const theme = READER_PRESETS[preset] || READER_PRESETS.blue;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setVisible(true);
      },
      { rootMargin: '260px 0px' }
    );
    obs.observe(el);

    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect?.width || 0);
      if (w > 0) setWrapWidth(w);
    });
    ro.observe(el);

    return () => {
      obs.disconnect();
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!visible || !wrapWidth) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = wrapWidth;
    const ctx = canvas.getContext('2d');
    const font = `${fontSize}px ${fontFamily}`;
    ctx.font = font;

    const words = text.split(' ');
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > width - 16 && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);

    const step = Math.round(fontSize * lineHeight);
    const height = Math.max(step, lines.length * step + 8);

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
    lines.forEach((line, idx) => ctx.fillText(line, 8, 4 + idx * step));
  }, [visible, wrapWidth, text, fontSize, lineHeight, fontFamily, theme.bg, theme.text]);

  return (
    <div ref={wrapRef} className="min-h-[32px] w-full overflow-hidden">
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
  const theme = READER_PRESETS[preset] || READER_PRESETS.blue;
  return (
    <div
      className="rounded-card border border-rimuru-200 p-4 sm:p-6 dark:border-rimuru-800"
      style={{ backgroundColor: theme.bg, color: theme.text }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {paragraphs.map((p, i) => {
        const count = Number(paragraphCounts[String(i)] || 0);
        return (
          <div key={i} className="group relative flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <ParagraphCanvas
                text={p}
                fontSize={fontSize}
                lineHeight={lineHeight}
                fontFamily={fontFamily}
                preset={preset}
              />
            </div>
            {onOpenParagraphComment && (
              <button
                type="button"
                onClick={() => onOpenParagraphComment(String(i))}
                title={`Bình luận đoạn ${i + 1}`}
                aria-label={`Bình luận đoạn ${i + 1}${count > 0 ? ` · ${count} bình luận` : ''}`}
                className={`mt-1 inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-bold transition ${
                  count > 0
                    ? 'border-rimuru-400 bg-rimuru-500 text-white shadow-sm opacity-95'
                    : 'border-current/20 bg-white/75 text-inherit opacity-50 hover:opacity-100 dark:bg-rimuru-900/75'
                }`}
              >
                <span>💬</span>
                {count > 0 && <span>{count}</span>}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
