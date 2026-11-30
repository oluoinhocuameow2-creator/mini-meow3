import { createContext, useContext, useEffect, useState } from 'react';

export const THEME_PRESETS = [
  { id: 'sky', label: 'Xanh Rimuru', hex: '#2684c4' },
  { id: 'rose', label: 'Hồng Đào', hex: '#d9386a' },
  { id: 'violet', label: 'Tím Lavender', hex: '#7546d6' },
  { id: 'emerald', label: 'Xanh Ngọc', hex: '#0d9468' },
  { id: 'amber', label: 'Cam Hổ Phách', hex: '#d97706' },
  { id: 'slate', label: 'Xanh Chì', hex: '#3b5978' },
];

function hexToRgb(hex) {
  const clean = String(hex || '#2684c4').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [38, 132, 196];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(a, b, ratio) {
  return [
    Math.round(a[0] * (1 - ratio) + b[0] * ratio),
    Math.round(a[1] * (1 - ratio) + b[1] * ratio),
    Math.round(a[2] * (1 - ratio) + b[2] * ratio),
  ];
}

function rgbStr(rgb) {
  return `${rgb[0]} ${rgb[1]} ${rgb[2]}`;
}

function applyThemeColor(hex) {
  const base = hexToRgb(hex);
  const white = [255, 255, 255];
  const darkBase = [18, 18, 22];
  const root = document.documentElement;

  const c50 = mixRgb(base, white, 0.93);
  const c100 = mixRgb(base, white, 0.84);
  const c200 = mixRgb(base, white, 0.64);
  const c300 = mixRgb(base, white, 0.4);
  const c400 = mixRgb(base, white, 0.16);
  const c500 = base;
  const c600 = mixRgb(base, darkBase, 0.22);
  const c700 = mixRgb(base, darkBase, 0.44);
  const c800 = mixRgb(base, darkBase, 0.66);
  const c900 = mixRgb(base, darkBase, 0.84);

  root.style.setProperty('--rm-50', rgbStr(c50));
  root.style.setProperty('--rm-100', rgbStr(c100));
  root.style.setProperty('--rm-200', rgbStr(c200));
  root.style.setProperty('--rm-300', rgbStr(c300));
  root.style.setProperty('--rm-400', rgbStr(c400));
  root.style.setProperty('--rm-500', rgbStr(c500));
  root.style.setProperty('--rm-600', rgbStr(c600));
  root.style.setProperty('--rm-700', rgbStr(c700));
  root.style.setProperty('--rm-800', rgbStr(c800));
  root.style.setProperty('--rm-900', rgbStr(c900));
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [dark, setDark] = useState(() => localStorage.getItem('rm_dark') === '1');
  const [themeColor, setThemeColor] = useState(() => localStorage.getItem('rm_theme_color') || '#2684c4');

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('rm-theme-switching');
    root.classList.toggle('dark', dark);
    document.body.classList.toggle('meowSiteDark', dark);
    localStorage.setItem('rm_dark', dark ? '1' : '0');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#121216' : themeColor);
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove('rm-theme-switching');
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      root.classList.remove('rm-theme-switching');
    };
  }, [dark]);

  useEffect(() => {
    applyThemeColor(themeColor);
    localStorage.setItem('rm_theme_color', themeColor);
    if (!dark) {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', themeColor);
    }
  }, [themeColor]);

  return (
    <ThemeContext.Provider
      value={{
        dark,
        toggleTheme: () => setDark((v) => !v),
        themeColor,
        setThemeColor,
        presets: THEME_PRESETS,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
