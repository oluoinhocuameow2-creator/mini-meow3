import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';
import { workerApi } from '../services/api';

export const WEB_BG_COLORS = [
  { id: 'default', label: 'Mặc định', light: '', dark: '', accent: '#2684c4', tintLight: 'rgba(240, 247, 253, 0.72)', tintDark: 'rgba(12, 25, 39, 0.78)' },
  { id: 'pink', label: 'Hồng pastel', light: '#ffcce2', dark: '#3d1f2e', accent: '#d9386a', tintLight: 'rgba(255, 214, 232, 0.74)', tintDark: 'rgba(61, 31, 46, 0.8)' },
  { id: 'lavender', label: 'Tím lavender', light: '#d6c6ff', dark: '#2d2144', accent: '#7546d6', tintLight: 'rgba(220, 206, 255, 0.74)', tintDark: 'rgba(45, 33, 68, 0.8)' },
  { id: 'blue', label: 'Xanh pastel', light: '#c4e2ff', dark: '#1a3248', accent: '#1d72b8', tintLight: 'rgba(202, 229, 255, 0.74)', tintDark: 'rgba(26, 50, 72, 0.8)' },
  { id: 'cream', label: 'Kem', light: '#ffe1b0', dark: '#3d2e1e', accent: '#c97114', tintLight: 'rgba(255, 228, 184, 0.74)', tintDark: 'rgba(61, 46, 30, 0.8)' },
  { id: 'mint', label: 'Xanh mint', light: '#bfead9', dark: '#1b382f', accent: '#0d9468', tintLight: 'rgba(200, 238, 223, 0.74)', tintDark: 'rgba(27, 56, 47, 0.8)' },
  { id: 'dark', label: 'Tím đậm', light: '#3b2b4a', dark: '#241d2d', accent: '#684499', tintLight: 'rgba(59, 43, 74, 0.76)', tintDark: 'rgba(36, 29, 45, 0.84)' },
];

export const WEB_FONTS = [
  { id: 'default', label: 'Font mặc định', css: '' },
  { id: 'be', label: 'Be Vietnam Pro', css: "'Be Vietnam Pro', system-ui, sans-serif" },
  { id: 'comfortaa', label: 'Comfortaa', css: "'Comfortaa', system-ui, sans-serif" },
  { id: 'arial', label: 'Arial', css: 'Arial, sans-serif' },
  { id: 'georgia', label: 'Georgia', css: 'Georgia, serif' },
  { id: 'times', label: 'Times New Roman', css: "'Times New Roman', serif" },
];

export const WEB_PRESET_IMAGES = [
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEigouLGp86Xr9sSXONIs6ByaiuZqHw2zM2lBSHIRt7sKvGR4_z_pIHTyy7yO1jtoWbvehzK7G25RqFq_t84q3X0B-XbBFQXJJxH5PoVSq21s3DOtRPfYq8iJ35d44Noq2z2eGxLrFDwEW-gxBhuY98Wf2SDVZc9e5oKcgnFyTJeJV-7aTSnEz80Ed3qpfJc/s450-rw/cn-11134207-7ras8-ma3uc0g7ir6l63@resize_w450_nl.webp',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiERbvoli6zAvC_R3zJg6qstkxcZ8YuMGOsfXZ0WeqLvS0JTKXLgZHoyE1FDuTiVbFfv3OdL0Cxa9UwxTZULs1Oe-f_C-oN8a0HeOmJjAWpTNrSz8_YclaVSou3xV2_QYMuurwzyJGnSyUgH-4ZP84Shoim-tJrPJ9GGz9q8zTCz2Ke99sPd3JJnbpNWWjn/s1200-rw/6154661223551fd0272881f0f3dc6ca0.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgZHnYQUPpwU0GHDAY3MzN7hssjVkn_K9Op6QhtQA1XjYFHwk0RxIQKcsST7-h_IRCG9rA5IHAg2DUNrJNHsw6ixUEOmA_-1NTcFUksLLA0lKz6y6LxnS5DN-W8EL5d8Ntjus_IERBCnfgz8-MBNdHX6FZBO3snWdz88qPNezJmBIeSmyz_ChfOSLdILijf/s1200-rw/e4724c19c58d43bcaed2fedec507f878.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEi5Rf2js9GPLKheRa9YkaPw0s7Lbfl82eHsW4PN4LVBNT33YEOml7XkNOChObr12LFa2FsyINcfMpFhqb1m1F3w_m4Keof_Vg3A63PeQxYsZbn6tJEI3UeDasbyoDGmwGs41KVXv9_9YuR_mqb8NZC5Vkh962eEuxKm_1r8TEAQQsKGxC-1BbftdniwuDjI/s1110-rw/74f20e6b703a033e453c1eb7a0bf6321.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEj4wDut-ql2awFnQZNGqR6_FdWigWCr_d5wEONiyIcNG3wRREzRcPxfYP_RRCQbDLXy1LRt92K5b6QBJss9h7xq3Y-UhlXCxDEsjzeG4Yyr-6v0pw18EJSby6GN1zYL_e82hsvYz1ej3HsAU71C4-0O_pbVxENI4ZjEyAx5YnYWkvEeE2_mnsgpmqD-AtYd/s1200-rw/36ab7f14f52a5be391d549dea9bc9e12.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjaOzKoV005-piIFoM_D-AKfl5aC4tlecbJILOKJCqJs-hMqNYBbL23UFHgX4IycAjeFpFongR05NB3L0SeR_E4Jsrqo2Lf_OIvqO8Lm-QJdFxatiE7G_XwKmSLgD9v4asY6YfMfg_Y8tM10w9t6UZOyDCRas9Lhif_-Sxoi4BDhAMtykTrZ7z2MG_bvndK/s1104-rw/befd78483f283203588971379f6cfbe8.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjjw4_6BFDZNeOT3Nlygyl9GkdTbhF9IocgH8gdUNRQWbVFM6gn1VGQhMv1PM3_JClKM2j6WrRunm5Jf8WuIW_pKGvIR9GfmPeerSa5AnRTX4W7a7nFkhfxsuZdwn27uDh1dsylu_B6H4UEdmRgcf70bSVdUlWttZPlHAHA52C36WP3LzZUauCbQJtXtxdC/s1200-rw/3ee273e3f740c81d45072033ccaaf318.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiBriZ0OKKS-vZje2nDb5uDEe2TzVkCM0rEd0XuE8icqHI2EBaJQDj-hFB_1nfZ-NUlIAlEmjm5HBrSRK3cbCK0OzPYrxsFcF7l-HpgD9NZhRiuN3Qu77_zJtSQcgceImxN1MtTfsv_CYlqiV6Ytwk2mcICMZ3LuLcah0yORAFEm_rS4qdDmr7xpINH1JUt/s1200-rw/84f3f12ded9027964c5cb651240608f2.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjp-8GMowbs3NKnBolvPwpaPkiQOGQNwfkvzZDEetw7TMFw_1H8zCLm-uv9cCo1NxA9xvL0vx8Do5NVIqEUSmlHEpScoyGXDQICipWZvQ6M8Usc3jHunt9sdfgueegTQDsjdki6vwMRlQHaUc1gAx-6N_5KjzlSfjEN2ubYcR-YKNIoI3M6tTRPAOZadnOn/s1200-rw/ff835d6ab36eb65a00344fef5f298210.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh47CaW09U6HI-mGQVXsV-0XpO2wUhD0e2EZLZH0e6iktoxAuY8nDW786xxuwhZXYt1Zv0O99yYZOxQJ8cXmsyDSapokeCTjsBU2H6Ck3J2WnCum0-UamDGUUpTob0ceBULuqofCjiOkkyms0lShlO0_OYVaB-mPnD1WfDjgZPe8ic-Cyi7JO9CDq3-6RjS/s1200-rw/70d52265b03da81cbb303f5b5b10c62b.jpg',
];

const DEFAULT_SETTINGS = {
  bg: 'default',
  font: 'default',
  image: '',
  readerFont: 'Be Vietnam Pro, sans-serif',
  readerSize: 18,
  readerLine: 1.9,
  readerTheme: 'blue',
  updatedAt: 0,
};

const WebSettingsContext = createContext(null);

function cleanSettings(raw) {
  const bgValid = WEB_BG_COLORS.some((c) => c.id === raw?.bg);
  const fontValid = WEB_FONTS.some((f) => f.id === raw?.font);
  const allowedReaderThemes = ['white', 'cream', 'pink', 'blue', 'night'];
  const img =
    typeof raw?.image === 'string' &&
    (raw.image.startsWith('data:image/') || raw.image.startsWith('https://'))
      ? raw.image
      : '';
  return {
    bg: bgValid ? raw.bg : 'default',
    font: fontValid ? raw.font : 'default',
    image: img,
    readerFont: String(raw?.readerFont || 'Be Vietnam Pro, sans-serif'),
    readerSize: Math.min(32, Math.max(14, Number(raw?.readerSize) || 18)),
    readerLine: Math.min(2.8, Math.max(1.4, Number(raw?.readerLine) || 1.9)),
    readerTheme: allowedReaderThemes.includes(raw?.readerTheme) ? raw.readerTheme : 'blue',
    updatedAt: Number(raw?.updatedAt) || 0,
  };
}

export function WebSettingsProvider({ children }) {
  const { customer } = useAuth();
  const { dark, setThemeColor } = useTheme();
  const cid = String(customer?.id || '').trim();
  const storageKey = `meow_web_appearance_v2_${cid || 'guest'}`;

  const [settings, setSettings] = useState(() => {
    try {
      return cleanSettings(JSON.parse(localStorage.getItem(storageKey) || '{}'));
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [syncMsg, setSyncMsg] = useState('');
  const syncTimerRef = useRef(null);

  useEffect(() => {
    let localData = DEFAULT_SETTINGS;
    try {
      localData = cleanSettings(JSON.parse(localStorage.getItem(storageKey) || '{}'));
    } catch {
      localData = DEFAULT_SETTINGS;
    }
    setSettings(localData);

    if (!cid) {
      setSyncMsg('Đăng nhập ID khách để đồng bộ trên nhiều thiết bị.');
      return;
    }

    setSyncMsg('Đang tải cài đặt của bạn...');
    workerApi
      .getWebSettings(cid)
      .then((res) => {
        const remote = res?.settings;
        if (remote) {
          const incoming = cleanSettings(remote);
          if (incoming.updatedAt >= localData.updatedAt) {
            setSettings(incoming);
            try {
              localStorage.setItem(storageKey, JSON.stringify(incoming));
            } catch {}
          }
        }
        setSyncMsg('Cài đặt đang đồng bộ theo tài khoản của bạn.');
      })
      .catch(() => {
        setSyncMsg('Đang dùng cài đặt lưu trên thiết bị.');
      });
  }, [cid, storageKey]);

  const updateSettings = (patch) => {
    setSettings((prev) => {
      const next = cleanSettings({ ...prev, ...patch, updatedAt: Date.now() });
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}

      if (!cid) {
        setSyncMsg('Đã lưu trên thiết bị. Đăng nhập để đồng bộ nhiều máy.');
        return next;
      }

      setSyncMsg('Đang lưu cài đặt...');
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(async () => {
        try {
          await workerApi.saveWebSettings(cid, {
            ...next,
            siteTheme: dark ? 'dark' : 'light',
          });
          setSyncMsg('Đã đồng bộ cài đặt thành công.');
        } catch {
          setSyncMsg('Đã lưu trên thiết bị.');
        }
      }, 450);

      return next;
    });
  };

  const resetSettings = () => updateSettings(DEFAULT_SETTINGS);

  const fontObj = WEB_FONTS.find((f) => f.id === settings.font);
  const colorObj = WEB_BG_COLORS.find((c) => c.id === settings.bg);
  const bgColor = colorObj ? (dark ? colorObj.dark : colorObj.light) : '';

  useEffect(() => {
    setThemeColor(colorObj?.accent || '#2684c4');
  }, [colorObj?.accent, setThemeColor]);

  const rootStyle = {};
  if (fontObj?.css) rootStyle.fontFamily = fontObj.css;
  if (bgColor) rootStyle.backgroundColor = bgColor;

  let bgImageStyle = null;
  if (settings.image) {
    const tint = dark
      ? colorObj?.tintDark || 'rgba(12, 25, 39, 0.78)'
      : colorObj?.tintLight || 'rgba(240, 247, 253, 0.72)';
    bgImageStyle = {
      backgroundImage: `linear-gradient(${tint}, ${tint}), url("${settings.image}")`,
    };
  }

  return (
    <WebSettingsContext.Provider
      value={{
        settings,
        syncMsg,
        updateSettings,
        resetSettings,
        rootStyle,
        bgImageStyle,
      }}
    >
      {children}
    </WebSettingsContext.Provider>
  );
}

export const useWebSettings = () => useContext(WebSettingsContext);
