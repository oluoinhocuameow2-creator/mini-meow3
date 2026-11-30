import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getCalendarReadsForDate, getVnDateKey, loadCalendarReadsMap } from '../utils/calendarReads';

const TZ = 'Asia/Ho_Chi_Minh';
const MONTHS = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
  'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
];
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const FIXED_HOLIDAYS = {
  '1-1': '🎉 Tết Dương lịch',
  '2-14': '💌 Valentine',
  '3-8': '🌷 Quốc tế Phụ nữ',
  '4-30': '🇻🇳 Giải phóng miền Nam',
  '5-1': '🌼 Quốc tế Lao động',
  '6-1': '🎈 Quốc tế Thiếu nhi',
  '9-2': '🇻🇳 Quốc khánh',
  '10-20': '🌷 Phụ nữ Việt Nam',
  '10-31': '🎃 Halloween',
  '11-20': '📚 Ngày Nhà giáo Việt Nam',
  '12-24': '🎄 Đêm Noel',
  '12-25': '🎄 Giáng sinh',
  '12-31': '✨ Đêm giao thừa',
};

function jdFromDate(dd, mm, yy) {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function newMoon(k) {
  const PI = Math.PI;
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let J = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  J += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mp = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  const C =
    (0.1734 - 0.000393 * T) * Math.sin(M * dr) +
    0.0021 * Math.sin(2 * dr * M) -
    0.4068 * Math.sin(Mp * dr) +
    0.0161 * Math.sin(2 * dr * Mp) -
    0.0004 * Math.sin(3 * dr * Mp) +
    0.0104 * Math.sin(2 * dr * F) -
    0.0051 * Math.sin((M + Mp) * dr) -
    0.0074 * Math.sin((M - Mp) * dr) +
    0.0004 * Math.sin((2 * F + M) * dr) -
    0.0004 * Math.sin((2 * F - M) * dr) -
    0.0006 * Math.sin((2 * F + Mp) * dr) +
    0.001 * Math.sin((2 * F - Mp) * dr) +
    0.0005 * Math.sin((2 * Mp + M) * dr);
  const dT =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return J + C - dT;
}

function sunLong(jdn) {
  const PI = Math.PI;
  const T = (jdn - 2451545) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  const DL =
    (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * dr * M) +
    0.00029 * Math.sin(3 * dr * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * Math.floor(L / (PI * 2));
  return Math.floor((L / PI) * 6);
}

function newMoonDay(k) {
  return Math.floor(newMoon(k) + 0.5 + 7 / 24);
}

function lunarMonth11(y) {
  const off = jdFromDate(31, 12, y) - 2415021;
  const k = Math.floor(off / 29.530588853);
  const nm = newMoonDay(k);
  return sunLong(nm) >= 9 ? newMoonDay(k - 1) : nm;
}

function leapOffset(a11) {
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let last = 0;
  let i = 1;
  let arc = sunLong(newMoonDay(k + i));
  do {
    last = arc;
    i += 1;
    arc = sunLong(newMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

function solarToLunar(dd, mm, yy) {
  const day = jdFromDate(dd, mm, yy);
  const k = Math.floor((day - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1);
  if (monthStart > day) monthStart = newMoonDay(k);
  let a11 = lunarMonth11(yy);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = lunarMonth11(yy - 1);
  } else {
    lunarYear = yy + 1;
    b11 = lunarMonth11(yy + 1);
  }
  const lunarDay = day - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarMonth = diff + 11;
  let leapMonth = false;
  if (b11 - a11 > 365) {
    const leapDiff = leapOffset(a11);
    if (diff >= leapDiff) {
      lunarMonth = diff + 10;
      if (diff === leapDiff) leapMonth = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: leapMonth };
}

function getLunarInfo(y, m, d) {
  const lp = solarToLunar(d, m, y);
  const shortLunar = `${lp.day}/${lp.month}${lp.leap ? 'N' : ''}`;
  const fullLunar = `ÂL ${lp.day}/${lp.month}${lp.leap ? ' nhuận' : ''}`;
  let note = '';
  if (lp.month === 1 && lp.day === 1 && !lp.leap) note = '🧧 Tết Âm lịch · Mùng 1 Tết Nguyên Đán';
  else if (lp.month === 1 && lp.day === 2 && !lp.leap) note = '🧧 Mùng 2 Tết Nguyên Đán';
  else if (lp.month === 1 && lp.day === 3 && !lp.leap) note = '🧧 Mùng 3 Tết Nguyên Đán';
  else if (lp.month === 1 && lp.day === 15 && !lp.leap) note = '🏮 Tết Nguyên Tiêu · Rằm tháng Giêng';
  else if (lp.month === 8 && lp.day === 15 && !lp.leap) note = '🥮 Tết Trung Thu';
  else note = FIXED_HOLIDAYS[`${m}-${d}`] || '';
  return { shortLunar, fullLunar, note };
}

function getVnNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.year),
    month: Number(map.month) - 1,
    day: Number(map.day),
  };
}

export default function MeowHomeCalendar({ readingHistory = null }) {
  const { customer } = useAuth();
  const today = useMemo(() => getVnNow(), []);
  const [month, setMonth] = useState(today.month);
  const [year, setYear] = useState(today.year);
  const [clockText, setClockText] = useState('--:--:--');
  const [dateText, setDateText] = useState('');
  const [selectedDay, setSelectedDay] = useState(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClockText(
        new Intl.DateTimeFormat('vi-VN', {
          timeZone: TZ,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(now)
      );
      setDateText(
        new Intl.DateTimeFormat('vi-VN', {
          timeZone: TZ,
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        }).format(now)
      );
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const years = useMemo(() => Array.from({ length: 7 }, (_, i) => today.year - 3 + i), [today.year]);

  const cells = useMemo(() => {
    const first = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    const arr = [];
    for (let i = 0; i < first; i += 1) arr.push(null);
    for (let d = 1; d <= count; d += 1) {
      const wd = new Date(year, month, d).getDay();
      const isToday = year === today.year && month === today.month && d === today.day;
      const info = getLunarInfo(year, month + 1, d);
      arr.push({ d, wd, isToday, ...info });
    }
    return arr;
  }, [year, month, today]);

  const readDaysInMonth = useMemo(() => {
    const set = new Set();
    if (!customer?.id) return set;
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const localMap = loadCalendarReadsMap(customer.id);
    Object.keys(localMap || {}).forEach((k) => {
      if (k.startsWith(prefix) && Array.isArray(localMap[k]) && localMap[k].length > 0) set.add(k);
    });
    if (readingHistory && typeof readingHistory === 'object') {
      Object.values(readingHistory).forEach((entry) => {
        if (!entry?.updatedAt) return;
        const dk = getVnDateKey(Number(entry.updatedAt));
        if (dk.startsWith(prefix)) set.add(dk);
      });
    }
    return set;
  }, [customer?.id, year, month, readingHistory]);

  return (
    <>
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="relative rounded-card border border-dashed border-rimuru-300 bg-white p-3.5 text-xs sm:p-4 dark:border-rimuru-700 dark:bg-rimuru-900">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-rimuru-600 dark:text-rimuru-300">🌸 Lịch nhỏ của Meow</h3>
            <span className="text-sm opacity-70">✿</span>
          </div>

          <div className="mb-3 flex items-center justify-between gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              aria-label="Chọn tháng"
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 text-xs font-bold text-rimuru-700 outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              {MONTHS.map((m, idx) => (
                <option key={m} value={idx}>{m}</option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              aria-label="Chọn năm"
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 text-xs font-bold text-rimuru-700 outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-rimuru-600 dark:text-rimuru-300">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">{w}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {cells.map((cell, idx) => {
              if (!cell) return <span key={`b_${idx}`} className="h-11" />;
              const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(cell.d).padStart(2, '0')}`;
              const hasReads = readDaysInMonth.has(dateKey);
              return (
                <button
                  key={cell.d}
                  type="button"
                  title={cell.note || cell.fullLunar}
                  onClick={() => {
                    const dt = new Date(year, month, cell.d, 12);
                    const fullDate = new Intl.DateTimeFormat('vi-VN', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      timeZone: TZ,
                    }).format(dt);
                    setSelectedDay({
                      dateKey,
                      shortDay: `${cell.d}/${month + 1}`,
                      fullDate,
                      lunar: cell.fullLunar,
                      note: cell.note,
                      reads: getCalendarReadsForDate(customer?.id, dateKey, readingHistory),
                    });
                  }}
                  className={`relative flex h-11 flex-col items-center justify-center rounded-btn transition-colors ${
                    cell.isToday
                      ? 'bg-rimuru-500 font-bold text-white shadow-sm'
                      : 'hover:bg-rimuru-100/80 dark:hover:bg-rimuru-800/70'
                  } ${!cell.isToday && (cell.wd === 0 || cell.wd === 6) ? 'text-rimuru-600 dark:text-rimuru-300' : ''}`}
                >
                  <b className="text-[12px] leading-none">{cell.d}</b>
                  <small className={`mt-0.5 text-[9px] leading-none ${cell.isToday ? 'text-white/90' : 'opacity-65'}`}>
                    {cell.shortLunar}
                  </small>
                  {cell.note && (
                    <span className={`absolute right-1 top-0.5 text-[8px] leading-none ${cell.isToday ? 'text-white' : 'text-rimuru-500'}`}>
                      ✦
                    </span>
                  )}
                  {hasReads && (
                    <span className={`absolute left-1 top-0.5 text-[8px] leading-none ${cell.isToday ? 'text-white' : 'text-emerald-500'}`} title="Có nhật ký đọc">
                      ●
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 text-center text-[11px] font-semibold opacity-75">
            ♡ Hôm nay vui vẻ nha nàng ♡
          </div>
        </div>

        <div className="relative flex min-h-[240px] flex-col items-center justify-center rounded-card border border-dashed border-rimuru-300 bg-white p-5 text-center text-xs dark:border-rimuru-700 dark:bg-rimuru-900">
          <span className="absolute right-4 top-3 text-sm opacity-70">✿</span>
          <div className="text-2xl">🐱🌸</div>
          <h3 className="mt-2 text-sm font-bold text-rimuru-600 dark:text-rimuru-300">Meow Time</h3>
          <div className="mt-2.5 rounded-btn border-2 border-rimuru-300 bg-rimuru-50 px-5 py-2 text-2xl font-extrabold tracking-wider text-rimuru-700 sm:text-3xl dark:border-rimuru-600 dark:bg-rimuru-800/70 dark:text-rimuru-100">
            {clockText}
          </div>
          <div className="mt-2.5 text-xs font-semibold opacity-85">{dateText || 'Đang cập nhật ngày…'}</div>
          <div className="mt-2 rounded-tag border border-rimuru-200 bg-rimuru-50 px-3 py-1 text-[10px] font-bold tracking-wide text-rimuru-600 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
            ♡ GIỜ VIỆT NAM · GMT+7 ♡
          </div>
        </div>
      </section>

      {selectedDay &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[1px]"
            onClick={() => setSelectedDay(null)}
          >
            <div
              className="animate-rm-modal w-full max-w-sm space-y-2.5 rounded-card border border-rimuru-200 bg-white p-4 text-center text-xs dark:border-rimuru-700 dark:bg-rimuru-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-2xl">🌸📅</div>
              <div className="text-sm font-bold capitalize text-rimuru-700 dark:text-rimuru-200">{selectedDay.fullDate}</div>
              <div className="inline-block rounded-tag border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 text-[11px] font-bold text-rimuru-600 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                {selectedDay.lunar}
              </div>
              <p className="text-xs font-semibold opacity-90">{selectedDay.note || '♡ Một ngày bình yên của Meow ♡'}</p>
              <div className="space-y-1.5 rounded-btn border border-dashed border-rimuru-200 bg-rimuru-50/60 p-2.5 text-left dark:border-rimuru-700 dark:bg-rimuru-800/40">
                <div className="text-[11px] font-bold text-rimuru-600 dark:text-rimuru-300">
                  📖 Nhật ký đọc truyện · {selectedDay.shortDay}
                </div>
                {!customer?.id ? (
                  <div className="text-[11px] opacity-75">Đăng nhập để ghi lại các chương đã đọc theo ngày nha ♡</div>
                ) : !selectedDay.reads?.length ? (
                  <div className="text-[11px] opacity-75">🐱 Ngày này chưa có chương nào được ghi lại.</div>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                    {selectedDay.reads.map((item) => (
                      <Link
                        key={`${item.storyId}_${item.chapterId}`}
                        to={`/read/${item.storyId}/${item.chapterId}`}
                        onClick={() => setSelectedDay(null)}
                        className="block rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                      >
                        <div className="truncate font-bold text-rimuru-700 dark:text-rimuru-200">📚 {item.storyName}</div>
                        <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                          <span className="truncate">🌸 {item.chapterName}</span>
                          {item.at > 0 && (
                            <span className="shrink-0">
                              {new Intl.DateTimeFormat('vi-VN', {
                                timeZone: TZ,
                                hour: '2-digit',
                                minute: '2-digit',
                              }).format(new Date(item.at))}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="mt-1 rounded-btn bg-rimuru-500 px-4 py-1.5 font-bold text-white hover:bg-rimuru-600"
              >
                Đóng
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
