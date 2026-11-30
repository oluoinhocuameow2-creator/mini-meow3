import { useEffect, useRef, useState } from 'react';
import { workerApi } from '../services/api';

let cachedConfig = null;
let configPromise = null;
let scriptPromise = null;

export function getSecurityConfig() {
  const envSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  if (envSiteKey) {
    return Promise.resolve({ turnstileEnabled: true, siteKey: envSiteKey });
  }
  if (cachedConfig) return Promise.resolve(cachedConfig);
  if (!configPromise) {
    configPromise = workerApi
      .securityConfig()
      .then((res) => {
        cachedConfig = {
          turnstileEnabled: Boolean(res?.turnstileEnabled && res?.siteKey),
          siteKey: String(res?.siteKey || '').trim(),
        };
        return cachedConfig;
      })
      .catch(() => ({ turnstileEnabled: false, siteKey: '' }));
  }
  return configPromise;
}

export function useTurnstileConfig() {
  const [cfg, setCfg] = useState(() => {
    const envSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
    if (envSiteKey) return { loading: false, enabled: true, siteKey: envSiteKey };
    if (cachedConfig) {
      return { loading: false, enabled: cachedConfig.turnstileEnabled, siteKey: cachedConfig.siteKey };
    }
    return { loading: true, enabled: false, siteKey: '' };
  });

  useEffect(() => {
    let active = true;
    getSecurityConfig().then((res) => {
      if (!active) return;
      setCfg({
        loading: false,
        enabled: Boolean(res?.turnstileEnabled && res?.siteKey),
        siteKey: String(res?.siteKey || ''),
      });
    });
    return () => {
      active = false;
    };
  }, []);

  return cfg;
}

function loadTurnstileScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-cf-turnstile="1"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.turnstile));
        existing.addEventListener('error', () => reject(new Error('Turnstile load failed')));
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.dataset.cfTurnstile = '1';
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error('Không tải được Cloudflare Turnstile.'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export default function TurnstileBox({ onToken, resetKey = 0, className = '' }) {
  const { enabled, siteKey } = useTurnstileConfig();
  const hostRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const [loadErr, setLoadErr] = useState('');

  onTokenRef.current = onToken;

  useEffect(() => {
    if (!enabled || !siteKey) return undefined;
    let cancelled = false;
    setLoadErr('');

    loadTurnstileScript()
      .then((ts) => {
        if (cancelled || !ts || !hostRef.current) return;
        if (widgetIdRef.current !== null) {
          try {
            ts.remove(widgetIdRef.current);
          } catch {}
          widgetIdRef.current = null;
        }
        const isDark = document.documentElement.classList.contains('dark');
        widgetIdRef.current = ts.render(hostRef.current, {
          sitekey: siteKey,
          theme: isDark ? 'dark' : 'light',
          callback: (tk) => onTokenRef.current?.(tk || ''),
          'expired-callback': () => onTokenRef.current?.(''),
          'error-callback': () => {
            onTokenRef.current?.('');
            setLoadErr('Không thể xác minh lúc này, thử bấm tải lại.');
          },
        });
      })
      .catch((e) => {
        if (!cancelled) setLoadErr(e?.message || 'Không tải được xác minh chống bot.');
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {}
        widgetIdRef.current = null;
      }
    };
  }, [enabled, siteKey]);

  useEffect(() => {
    if (!resetKey || widgetIdRef.current === null || !window.turnstile) return;
    onTokenRef.current?.('');
    try {
      window.turnstile.reset(widgetIdRef.current);
    } catch {}
  }, [resetKey]);

  if (!enabled || !siteKey) return null;

  return (
    <div className={`flex flex-col items-center gap-1 ${className}`}>
      <div ref={hostRef} className="min-h-[65px]" />
      {loadErr && <div className="text-[11px] font-semibold text-rose-500">{loadErr}</div>}
    </div>
  );
}
