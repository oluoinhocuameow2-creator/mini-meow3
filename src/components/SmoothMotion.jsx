import { useEffect, useRef } from 'react';

export function SmoothHeight({ children, className = '', duration = 340 }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const lastHeightRef = useRef(null);
  const timerRef = useRef(0);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || typeof ResizeObserver === 'undefined') return undefined;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    const ro = new ResizeObserver(() => {
      const nextH = Math.ceil(inner.getBoundingClientRect().height);
      const curOuterH =
        outer.style.height && outer.style.height !== 'auto'
          ? Math.ceil(outer.getBoundingClientRect().height)
          : lastHeightRef.current;

      if (curOuterH === null || curOuterH === undefined) {
        lastHeightRef.current = nextH;
        return;
      }

      if (Math.abs(nextH - curOuterH) < 2) {
        lastHeightRef.current = nextH;
        return;
      }

      if (reduced || nextH === 0 && curOuterH === 0) {
        lastHeightRef.current = nextH;
        return;
      }

      clearTimeout(timerRef.current);

      outer.style.transition = 'none';
      outer.style.overflow = 'hidden';
      outer.style.height = `${curOuterH}px`;
      void outer.offsetHeight;

      outer.style.transition = `height ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      outer.style.height = `${nextH}px`;
      lastHeightRef.current = nextH;

      timerRef.current = setTimeout(() => {
        outer.style.height = 'auto';
        outer.style.overflow = '';
        outer.style.transition = '';
      }, duration + 40);
    });

    ro.observe(inner);
    return () => {
      clearTimeout(timerRef.current);
      ro.disconnect();
    };
  }, [duration]);

  return (
    <div ref={outerRef} className={className}>
      <div ref={innerRef} className="flow-root">
        {children}
      </div>
    </div>
  );
}

export function SmoothCollapse({ open, children, className = '' }) {
  return (
    <div
      aria-hidden={!open}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'
      } ${className}`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
