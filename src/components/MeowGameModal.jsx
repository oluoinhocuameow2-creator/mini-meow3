import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useWebSettings } from '../contexts/WebSettingsContext';
import { workerApi } from '../services/api';

const GAME_TABS = [
  { id: 'snake', icon: '🐍', label: 'Rắn săn mồi' },
  { id: 'plane', icon: '✈️', label: 'Né bom' },
  { id: 'match', icon: '🧩', label: 'Tìm hình' },
];

const GAME_MODES = [
  { id: 'easy', label: '🌷 Dễ' },
  { id: 'normal', label: '🎀 Bình thường' },
  { id: 'hard', label: '🔥 Khó' },
  { id: 'zen', label: '🫧 Thư giãn' },
];

const CANVAS_W = 360;
const CANVAS_H = 300;
const SNAKE_COLS = 18;
const SNAKE_ROWS = 15;
const SNAKE_CELL = 20;
const MATCH_SYMBOLS = ['🐱', '🌸', '⭐', '🍓', '🎀', '🐾'];

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function readThemePalette(isDark) {
  const cs = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const getRgb = (token, fallback) => {
    const raw = cs?.getPropertyValue(token)?.trim();
    if (!raw) return fallback;
    const parts = raw.split(/\s+/).map(Number);
    return parts.length === 3 && parts.every((v) => !Number.isNaN(v)) ? parts : fallback;
  };
  const c50 = getRgb('--rm-50', [240, 247, 253]);
  const c100 = getRgb('--rm-100', [222, 238, 250]);
  const c200 = getRgb('--rm-200', [177, 212, 238]);
  const c300 = getRgb('--rm-300', [124, 182, 224]);
  const c400 = getRgb('--rm-400', [72, 152, 206]);
  const c500 = getRgb('--rm-500', [38, 132, 196]);
  const c600 = getRgb('--rm-600', [29, 104, 156]);
  const c700 = getRgb('--rm-700', [22, 76, 116]);
  const c800 = getRgb('--rm-800', [18, 48, 74]);
  const c900 = getRgb('--rm-900', [12, 25, 39]);
  const rgb = (arr, a = 1) => (a < 1 ? `rgba(${arr[0]}, ${arr[1]}, ${arr[2]}, ${a})` : `rgb(${arr[0]}, ${arr[1]}, ${arr[2]})`);
  return {
    isDark,
    rgb,
    c50,
    c100,
    c200,
    c300,
    c400,
    c500,
    c600,
    c700,
    c800,
    c900,
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function createInitialState(game) {
  if (game === 'snake') {
    return {
      snake: [
        [8, 7],
        [7, 7],
        [6, 7],
      ],
      dir: [1, 0],
      dirQueue: [],
      food: [13, 7],
    };
  }
  if (game === 'plane') {
    return {
      x: 180,
      bombs: [],
      tick: 0,
    };
  }
  return {
    deck: shuffleArray([...MATCH_SYMBOLS, ...MATCH_SYMBOLS]),
    open: [],
    done: [],
  };
}

function isValidSavedGame(game, saved) {
  if (!saved || typeof saved !== 'object' || !saved.state) return false;
  const st = saved.state;
  if (game === 'snake') {
    return Array.isArray(st.snake) && st.snake.length > 0 && Array.isArray(st.food) && st.food.length === 2;
  }
  if (game === 'plane') {
    return typeof st.x === 'number' && Array.isArray(st.bombs);
  }
  if (game === 'match') {
    return Array.isArray(st.deck) && st.deck.length === 12 && Array.isArray(st.done) && st.done.length < 12;
  }
  return false;
}

function spawnFood(snake) {
  if (snake.length >= SNAKE_COLS * SNAKE_ROWS) return null;
  const occupied = new Set(snake.map(([x, y]) => `${x},${y}`));
  const free = [];
  for (let y = 0; y < SNAKE_ROWS; y += 1) {
    for (let x = 0; x < SNAKE_COLS; x += 1) {
      if (!occupied.has(`${x},${y}`)) free.push([x, y]);
    }
  }
  if (free.length === 0) return null;
  return free[Math.floor(Math.random() * free.length)];
}

export default function MeowGameModal({ open, onClose }) {
  const { customer } = useAuth();
  const { dark, themeColor } = useTheme();
  const { settings } = useWebSettings();

  const uid = String(customer?.id || 'guest');
  const saveKeyFor = useCallback((g) => `meow_game_save_${uid}_${g}`, [uid]);
  const bestKey = `meow_game_best_${uid}`;

  const [game, setGame] = useState('snake');
  const [mode, setMode] = useState('normal');
  const [score, setScore] = useState(0);
  const [bestScores, setBestScores] = useState({ snake: 0, plane: 0, match: 0 });
  const [status, setStatus] = useState('ready'); // ready | playing | paused | over | won
  const [hint, setHint] = useState('Bấm Bắt đầu để chơi nha 🐱');

  const canvasRef = useRef(null);
  const stateRef = useRef(createInitialState('snake'));
  const scoreRef = useRef(0);
  const statusRef = useRef('ready');
  const modeRef = useRef('normal');
  const gameRef = useRef('snake');
  const timerRef = useRef(null);
  const touchStartRef = useRef(null);
  const keyHoldRef = useRef({ left: false, right: false });
  const roundIdRef = useRef(0);
  const darkRef = useRef(dark);
  const paletteRef = useRef(readThemePalette(dark));

  useEffect(() => {
    darkRef.current = dark;
    paletteRef.current = readThemePalette(dark);
  }, [dark, themeColor, settings.bg]);

  useEffect(() => {
    let parsed = {};
    try {
      parsed = JSON.parse(localStorage.getItem(bestKey) || '{}') || {};
    } catch {
      parsed = {};
    }
    const localBests = {
      snake: Number(parsed?.snake) || 0,
      plane: Number(parsed?.plane) || 0,
      match: Number(parsed?.match) || 0,
    };
    setBestScores(localBests);

    if (!open || !customer?.id) return;
    let active = true;
    workerApi
      .getMiniGames()
      .then((res) => {
        if (!active || !res?.miniGames) return;
        const mg = res.miniGames;
        const merged = {
          snake: Math.max(localBests.snake, Number(mg?.snake?.best) || 0),
          plane: Math.max(localBests.plane, Number(mg?.plane?.best) || 0),
          match: Math.max(localBests.match, Number(mg?.match?.best) || 0),
        };
        setBestScores(merged);
        try {
          localStorage.setItem(bestKey, JSON.stringify(merged));
          ['snake', 'plane', 'match'].forEach((g) => {
            if (mg?.[g]?.state && !localStorage.getItem(saveKeyFor(g))) {
              localStorage.setItem(saveKeyFor(g), JSON.stringify(mg[g]));
            }
          });
        } catch {}
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [bestKey, open, customer?.id, saveKeyFor]);

  const stopLoop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const updateBestIfNeeded = useCallback(
    (g, nextScore) => {
      setBestScores((prev) => {
        if (nextScore <= (prev[g] || 0)) return prev;
        const next = { ...prev, [g]: nextScore };
        try {
          localStorage.setItem(bestKey, JSON.stringify(next));
        } catch {}
        if (customer?.id) {
          workerApi.saveMiniGame(g, { game: g, best: nextScore }).catch(() => {});
        }
        return next;
      });
    },
    [bestKey, customer?.id]
  );

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== CANVAS_W * dpr || canvas.height !== CANVAS_H * dpr) {
      canvas.width = CANVAS_W * dpr;
      canvas.height = CANVAS_H * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    const pal = readThemePalette(darkRef.current);
    paletteRef.current = pal;
    const g = gameRef.current;
    const st = stateRef.current;

    if (g === 'snake') {
      const cellA = pal.isDark ? pal.rgb(pal.c900) : '#ffffff';
      const cellB = pal.isDark ? pal.rgb(pal.c800, 0.72) : pal.rgb(pal.c50);
      for (let y = 0; y < SNAKE_ROWS; y += 1) {
        for (let x = 0; x < SNAKE_COLS; x += 1) {
          ctx.fillStyle = (x + y) % 2 ? cellB : cellA;
          ctx.fillRect(x * SNAKE_CELL, y * SNAKE_CELL, SNAKE_CELL, SNAKE_CELL);
        }
      }

      if (st.food) {
        const fx = st.food[0] * SNAKE_CELL + SNAKE_CELL / 2;
        const fy = st.food[1] * SNAKE_CELL + SNAKE_CELL / 2;
        ctx.fillStyle = pal.rgb(pal.c400, 0.22);
        ctx.beginPath();
        ctx.arc(fx, fy, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🍓', fx, fy + 1);
      }

      const snakeList = st.snake || [];
      for (let i = snakeList.length - 1; i >= 0; i -= 1) {
        const [sx, sy] = snakeList[i];
        const isHead = i === 0;
        const pad = isHead ? 1.5 : 2.5;
        drawRoundedRect(
          ctx,
          sx * SNAKE_CELL + pad,
          sy * SNAKE_CELL + pad,
          SNAKE_CELL - pad * 2,
          SNAKE_CELL - pad * 2,
          isHead ? 6 : 5
        );
        ctx.fillStyle = isHead
          ? pal.rgb(pal.c500)
          : i % 2
          ? pal.rgb(pal.isDark ? pal.c400 : pal.c400, 0.92)
          : pal.rgb(pal.isDark ? pal.c300 : pal.c300, 0.92);
        ctx.fill();

        if (isHead) {
          const [dx, dy] = st.dir || [1, 0];
          const cx = sx * SNAKE_CELL + SNAKE_CELL / 2;
          const cy = sy * SNAKE_CELL + SNAKE_CELL / 2;
          const exOffset = dx * 3;
          const eyOffset = dy * 3;
          const pxOffset = dy !== 0 ? 3.5 : 0;
          const pyOffset = dx !== 0 ? 3.5 : 0;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx + exOffset - pxOffset, cy + eyOffset - pyOffset, 2.1, 0, Math.PI * 2);
          ctx.arc(cx + exOffset + pxOffset, cy + eyOffset + pyOffset, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (g === 'plane') {
      const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      if (pal.isDark) {
        grad.addColorStop(0, pal.rgb(pal.c900));
        grad.addColorStop(1, pal.rgb(pal.c800));
      } else {
        grad.addColorStop(0, pal.rgb(pal.c100));
        grad.addColorStop(1, pal.rgb(pal.c50));
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle decorative clouds / dots matching theme
      ctx.fillStyle = pal.isDark ? pal.rgb(pal.c500, 0.14) : 'rgba(255, 255, 255, 0.65)';
      [
        [56, 48, 18],
        [72, 46, 14],
        [290, 74, 20],
        [308, 72, 13],
        [170, 128, 14],
      ].forEach(([cx, cy, r]) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Horizon guide line
      ctx.strokeStyle = pal.rgb(pal.c400, 0.28);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(12, 264);
      ctx.lineTo(CANVAS_W - 12, 264);
      ctx.stroke();
      ctx.setLineDash([]);

      // Plane halo + icon
      const px = clamp(Number(st.x) || 180, 20, CANVAS_W - 20);
      ctx.fillStyle = pal.rgb(pal.c500, 0.18);
      ctx.beginPath();
      ctx.arc(px, 264, 17, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✈️', px, 264);

      (st.bombs || []).forEach((b) => {
        ctx.font = '21px sans-serif';
        ctx.fillText('💣', b.x, b.y);
      });
      return;
    }

    // Match 4x3 memory grid
    ctx.fillStyle = pal.isDark ? pal.rgb(pal.c900) : pal.rgb(pal.c50);
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    for (let i = 0; i < 12; i += 1) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 8 + col * 88;
      const y = 12 + row * 94;
      const isDone = st.done?.includes(i);
      const isOpen = st.open?.includes(i);
      const shown = isDone || isOpen;

      drawRoundedRect(ctx, x, y, 80, 84, 8);
      if (isDone) {
        ctx.fillStyle = pal.isDark ? 'rgba(16, 185, 129, 0.22)' : '#dcfce7';
        ctx.strokeStyle = pal.isDark ? '#34d399' : '#22c55e';
      } else if (isOpen) {
        ctx.fillStyle = pal.isDark ? pal.rgb(pal.c700) : '#ffffff';
        ctx.strokeStyle = pal.rgb(pal.c500);
      } else {
        ctx.fillStyle = pal.isDark ? pal.rgb(pal.c800) : pal.rgb(pal.c100);
        ctx.strokeStyle = pal.rgb(pal.isDark ? pal.c600 : pal.c300);
      }
      ctx.lineWidth = isOpen || isDone ? 2 : 1.5;
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (shown) {
        ctx.font = '30px sans-serif';
        ctx.fillText(st.deck?.[i] || '🐱', x + 40, y + 43);
      } else {
        ctx.fillStyle = pal.rgb(pal.isDark ? pal.c300 : pal.c500, 0.75);
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('✿', x + 40, y + 43);
      }
    }
  }, []);

  useEffect(() => {
    if (open) drawCanvas();
  }, [open, dark, themeColor, settings.bg, game, drawCanvas]);

  const setStatusSync = useCallback((next) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const resetBoard = useCallback(
    (targetGame = gameRef.current, targetMode = modeRef.current) => {
      stopLoop();
      roundIdRef.current += 1;
      scoreRef.current = 0;
      setScore(0);
      stateRef.current = createInitialState(targetGame);
      gameRef.current = targetGame;
      modeRef.current = targetMode;
      setStatusSync('ready');
      setHint(
        targetGame === 'match'
          ? '🧩 Chạm hai thẻ bất kỳ để ghép 6 cặp hình giống nhau!'
          : targetGame === 'plane'
          ? '✈️ Bấm Bắt đầu rồi kéo hoặc bấm trái/phải để né bom!'
          : '🐍 Bấm Bắt đầu rồi dùng mũi tên / vuốt / WASD để ăn dâu!'
      );
      requestAnimationFrame(drawCanvas);
    },
    [drawCanvas, setStatusSync, stopLoop]
  );

  const loadGameOrRestore = useCallback(
    (targetGame) => {
      stopLoop();
      roundIdRef.current += 1;
      gameRef.current = targetGame;
      setGame(targetGame);

      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(saveKeyFor(targetGame)) || 'null');
        if (!saved) {
          saved = JSON.parse(localStorage.getItem(`meowGameSave:${targetGame}`) || 'null');
        }
      } catch {
        saved = null;
      }

      if (isValidSavedGame(targetGame, saved)) {
        const nextMode = GAME_MODES.some((m) => m.id === saved.mode) ? saved.mode : 'normal';
        const nextScore = Math.max(0, Number(saved.score) || 0);
        modeRef.current = nextMode;
        setMode(nextMode);
        scoreRef.current = nextScore;
        setScore(nextScore);
        stateRef.current = {
          ...createInitialState(targetGame),
          ...saved.state,
          dirQueue: [],
          open: targetGame === 'match' ? [] : saved.state.open,
        };
        setStatusSync('paused');
        setHint('💾 Đã khôi phục bàn đã lưu · Bấm Tiếp tục để chơi nhé');
        requestAnimationFrame(drawCanvas);
        return;
      }

      resetBoard(targetGame, modeRef.current);
    },
    [drawCanvas, resetBoard, saveKeyFor, setStatusSync, stopLoop]
  );

  const stepTick = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const g = gameRef.current;
    const st = stateRef.current;
    const m = modeRef.current;

    if (g === 'snake') {
      if (st.dirQueue && st.dirQueue.length > 0) {
        st.dir = st.dirQueue.shift();
      }
      const snake = st.snake || [];
      if (snake.length === 0) return;
      const head = [snake[0][0] + st.dir[0], snake[0][1] + st.dir[1]];
      const hitWall = head[0] < 0 || head[0] >= SNAKE_COLS || head[1] < 0 || head[1] >= SNAKE_ROWS;
      const willEat = Boolean(st.food && head[0] === st.food[0] && head[1] === st.food[1]);
      const bodyToCheck = willEat ? snake : snake.slice(0, -1);
      const hitSelf = bodyToCheck.some((p) => p[0] === head[0] && p[1] === head[1]);

      if (hitWall || hitSelf) {
        stopLoop();
        setStatusSync('over');
        setHint(`🐍 Hết lượt rồi! Điểm của bạn: ${scoreRef.current}`);
        drawCanvas();
        return;
      }

      snake.unshift(head);
      if (willEat) {
        const nextScore = scoreRef.current + 10;
        scoreRef.current = nextScore;
        setScore(nextScore);
        updateBestIfNeeded('snake', nextScore);
        const nextFood = spawnFood(snake);
        st.food = nextFood;
        if (!nextFood) {
          stopLoop();
          setStatusSync('won');
          setHint('🎉 Siêu đỉnh! Bạn đã lấp đầy cả bàn rắn!');
          drawCanvas();
          return;
        }
      } else {
        snake.pop();
      }
      drawCanvas();
      return;
    }

    if (g === 'plane') {
      if (keyHoldRef.current.left) st.x = clamp(st.x - 6, 20, CANVAS_W - 20);
      if (keyHoldRef.current.right) st.x = clamp(st.x + 6, 20, CANVAS_W - 20);

      st.tick = (st.tick || 0) + 1;
      const cfg =
        m === 'hard'
          ? { fall: 4.8, spawnEvery: 10 }
          : m === 'easy'
          ? { fall: 2.2, spawnEvery: 18 }
          : m === 'zen'
          ? { fall: 1.6, spawnEvery: 22 }
          : { fall: 3.3, spawnEvery: 14 };

      if (st.tick % cfg.spawnEvery === 0) {
        st.bombs.push({ x: Math.random() * (CANVAS_W - 36) + 18, y: -14 });
      }

      let hit = false;
      let dodged = 0;
      st.bombs = st.bombs.filter((b) => {
        b.y += cfg.fall;
        if (b.y > CANVAS_H + 14) {
          dodged += 1;
          return false;
        }
        if (Math.abs(b.x - st.x) < 22 && b.y > 240 && b.y < 284) {
          hit = true;
        }
        return true;
      });

      if (dodged > 0) {
        const nextScore = scoreRef.current + dodged;
        scoreRef.current = nextScore;
        setScore(nextScore);
        updateBestIfNeeded('plane', nextScore);
      }

      if (hit) {
        stopLoop();
        setStatusSync('over');
        setHint(`💥 Trúng bom rồi! Điểm của bạn: ${scoreRef.current}`);
        drawCanvas();
        return;
      }

      drawCanvas();
    }
  }, [drawCanvas, setStatusSync, stopLoop, updateBestIfNeeded]);

  const startLoop = useCallback(() => {
    const g = gameRef.current;
    if (g === 'match') {
      if (statusRef.current === 'won') {
        resetBoard('match', modeRef.current);
      }
      setStatusSync('playing');
      setHint('🧩 Chạm từng thẻ để tìm đủ 6 cặp hình nhé!');
      return;
    }

    if (statusRef.current === 'over' || statusRef.current === 'won') {
      stateRef.current = createInitialState(g);
      scoreRef.current = 0;
      setScore(0);
    }

    stopLoop();
    setStatusSync('playing');
    setHint(
      g === 'snake'
        ? '🐍 Dùng mũi tên, WASD hoặc vuốt màn hình để ăn dâu!'
        : '✈️ Kéo trên khung hình hoặc dùng phím trái/phải để né bom!'
    );

    const m = modeRef.current;
    const interval =
      g === 'plane'
        ? 33
        : m === 'easy'
        ? 210
        : m === 'hard'
        ? 95
        : m === 'zen'
        ? 250
        : 150;

    timerRef.current = setInterval(stepTick, interval);
    drawCanvas();
  }, [drawCanvas, resetBoard, setStatusSync, stepTick, stopLoop]);

  const pauseLoop = useCallback(() => {
    stopLoop();
    if (statusRef.current === 'playing') {
      setStatusSync('paused');
      setHint('⏸ Đã tạm dừng · Bấm Tiếp tục khi sẵn sàng');
    }
  }, [setStatusSync, stopLoop]);

  const turnSnake = useCallback(
    (dx, dy) => {
      if (gameRef.current !== 'snake') return;
      const st = stateRef.current;
      const last = st.dirQueue?.length ? st.dirQueue[st.dirQueue.length - 1] : st.dir || [1, 0];
      if (dx === -last[0] && dy === -last[1]) return;
      if (dx === last[0] && dy === last[1]) return;
      if (!st.dirQueue) st.dirQueue = [];
      if (st.dirQueue.length < 2) {
        st.dirQueue.push([dx, dy]);
      }
      if (statusRef.current === 'ready' || statusRef.current === 'paused') {
        startLoop();
      }
    },
    [startLoop]
  );

  const handleSave = () => {
    const g = gameRef.current;
    const data = {
      game: g,
      mode: modeRef.current,
      score: scoreRef.current,
      state: {
        ...stateRef.current,
        dirQueue: [],
        open: g === 'match' ? [] : stateRef.current.open,
      },
      at: Date.now(),
    };
    try {
      localStorage.setItem(saveKeyFor(g), JSON.stringify(data));
      if (customer?.id) {
        const bestVal = Math.max(Number(bestScores[g]) || 0, Number(scoreRef.current) || 0);
        workerApi.saveMiniGame(g, { ...data, best: bestVal }).catch(() => {});
        setHint('💾 Đã lưu bàn chơi lên tài khoản Meow');
      } else {
        setHint('💾 Đã lưu bàn chơi trên thiết bị');
      }
    } catch {
      setHint('Không lưu được bàn vào trình duyệt.');
    }
  };

  const handleModeChange = (nextMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
    resetBoard(gameRef.current, nextMode);
  };

  const movePlaneToClientX = (clientX) => {
    const canvas = canvasRef.current;
    if (!canvas || gameRef.current !== 'plane') return;
    if (statusRef.current === 'over' || statusRef.current === 'won') return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    stateRef.current.x = clamp(((clientX - rect.left) * CANVAS_W) / rect.width, 20, CANVAS_W - 20);
    drawCanvas();
  };

  const handleMatchTap = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas || gameRef.current !== 'match') return;
    const st = stateRef.current;
    if ((st.open?.length || 0) >= 2) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const x = ((clientX - rect.left) * CANVAS_W) / rect.width;
    const y = ((clientY - rect.top) * CANVAS_H) / rect.height;
    const col = Math.floor((x - 8) / 88);
    const row = Math.floor((y - 12) / 94);
    const inCardX = (x - 8) % 88 <= 80;
    const inCardY = (y - 12) % 94 <= 84;
    if (col < 0 || col > 3 || row < 0 || row > 2 || !inCardX || !inCardY) return;

    const idx = row * 4 + col;
    if (st.open.includes(idx) || st.done.includes(idx)) return;

    if (statusRef.current === 'ready' || statusRef.current === 'paused') {
      setStatusSync('playing');
    }

    st.open.push(idx);
    drawCanvas();

    if (st.open.length === 2) {
      const [first, second] = st.open;
      if (st.deck[first] === st.deck[second]) {
        st.done.push(first, second);
        st.open = [];
        const nextScore = scoreRef.current + 10;
        scoreRef.current = nextScore;
        setScore(nextScore);
        updateBestIfNeeded('match', nextScore);
        drawCanvas();
        if (st.done.length === 12) {
          setStatusSync('won');
          setHint('🎉 Tìm hết 6 cặp hình rồi! Bấm Chơi lại để chơi tiếp nha');
        }
      } else {
        const currentRound = roundIdRef.current;
        const pairKey = `${first},${second}`;
        setTimeout(() => {
          if (roundIdRef.current !== currentRound || gameRef.current !== 'match') return;
          if (stateRef.current.open.join(',') === pairKey) {
            stateRef.current.open = [];
            drawCanvas();
          }
        }, 680);
      }
    }
  };

  useEffect(() => {
    if (!open) {
      pauseLoop();
      keyHoldRef.current = { left: false, right: false };
      return undefined;
    }

    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const keyMap = {
        ArrowUp: [0, -1],
        w: [0, -1],
        W: [0, -1],
        ArrowDown: [0, 1],
        s: [0, 1],
        S: [0, 1],
        ArrowLeft: [-1, 0],
        a: [-1, 0],
        A: [-1, 0],
        ArrowRight: [1, 0],
        d: [1, 0],
        D: [1, 0],
      };

      if (gameRef.current === 'snake' && keyMap[e.key]) {
        e.preventDefault();
        turnSnake(...keyMap[e.key]);
      } else if (gameRef.current === 'plane') {
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          e.preventDefault();
          keyHoldRef.current.left = true;
          if (statusRef.current === 'ready' || statusRef.current === 'paused') startLoop();
          if (statusRef.current === 'playing') {
            stateRef.current.x = clamp(stateRef.current.x - 14, 20, CANVAS_W - 20);
            drawCanvas();
          }
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          e.preventDefault();
          keyHoldRef.current.right = true;
          if (statusRef.current === 'ready' || statusRef.current === 'paused') startLoop();
          if (statusRef.current === 'playing') {
            stateRef.current.x = clamp(stateRef.current.x + 14, 20, CANVAS_W - 20);
            drawCanvas();
          }
        }
      }
    };

    const onKeyUp = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyHoldRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyHoldRef.current.right = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [open, drawCanvas, pauseLoop, startLoop, turnSnake]);

  useEffect(() => {
    loadGameOrRestore(gameRef.current);
    return () => stopLoop();
  }, [uid, loadGameOrRestore, stopLoop]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(drawCanvas);
    } else {
      pauseLoop();
    }
  }, [open, drawCanvas, pauseLoop]);

  const currentBest = Math.max(score, bestScores[game] || 0);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2.5 backdrop-blur-[1px] transition-opacity duration-200 sm:p-4 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Góc game Meow"
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white text-xs transition-all duration-300 ease-[cubic-bezier(0.34,1.22,0.64,1)] dark:border-rimuru-800 dark:bg-rimuru-900 ${
          open ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-2 scale-95 opacity-0'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rimuru-200 px-4 py-3 dark:border-rimuru-800">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-rimuru-600 sm:text-base dark:text-rimuru-300">
              🎮 Góc game Meow
            </h2>
            <p className="truncate text-[11px] opacity-70">Chơi vui · lưu bàn trên thiết bị · thư giãn cùng Meow</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleSave}
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1 text-[11px] font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
            >
              💾 Lưu bàn
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-btn border border-rimuru-200 px-2.5 py-1 text-[11px] font-semibold hover:border-rimuru-500 dark:border-rimuru-800"
            >
              Đóng
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 sm:px-4">
          <div className="grid grid-cols-3 gap-1.5" role="tablist">
            {GAME_TABS.map((t) => {
              const active = game === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => loadGameOrRestore(t.id)}
                  className={`flex items-center justify-center gap-1 rounded-btn border px-1.5 py-2 text-[11px] font-bold transition ${
                    active
                      ? 'border-rimuru-500 bg-rimuru-500 text-white shadow-sm'
                      : 'border-rimuru-200 bg-rimuru-50 text-rimuru-700 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200'
                  }`}
                >
                  <span>{t.icon}</span>
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-2.5 py-1.5 dark:border-rimuru-800 dark:bg-rimuru-800/40">
            <label className="flex items-center gap-1.5 font-bold text-rimuru-700 dark:text-rimuru-200">
              <span className="text-[11px]">Chế độ</span>
              <select
                value={mode}
                onChange={(e) => {
                  e.currentTarget.blur();
                  handleModeChange(e.target.value);
                }}
                className="rounded-btn border border-rimuru-200 bg-white px-2 py-1 text-[11px] font-bold outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
              >
                {GAME_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-tag border border-rimuru-200 bg-white px-2 py-0.5 text-rimuru-700 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200">
                Điểm: {score}
              </span>
              <span className="rounded-tag border border-rimuru-300 bg-rimuru-100/80 px-2 py-0.5 text-rimuru-700 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
                Kỷ lục: {currentBest}
              </span>
            </div>
          </div>

          <div className="relative flex flex-col items-center rounded-btn border border-rimuru-200 bg-rimuru-50/60 p-2 dark:border-rimuru-800 dark:bg-rimuru-800/30">
            <div className="relative w-full max-w-[360px] overflow-hidden rounded-btn border border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900">
              <canvas
                ref={canvasRef}
                role="img"
                aria-label="Khu vực chơi mini game Meow"
                onPointerDown={(e) => {
                  if (game === 'plane') {
                    if (statusRef.current === 'ready' || statusRef.current === 'paused') startLoop();
                    movePlaneToClientX(e.clientX);
                  } else if (game === 'match') {
                    handleMatchTap(e.clientX, e.clientY);
                  }
                }}
                onPointerMove={(e) => {
                  if (game === 'plane' && e.buttons) {
                    movePlaneToClientX(e.clientX);
                  }
                }}
                onTouchStart={(e) => {
                  const t = e.changedTouches?.[0];
                  if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchEnd={(e) => {
                  const t = e.changedTouches?.[0];
                  const start = touchStartRef.current;
                  touchStartRef.current = null;
                  if (!t || !start) return;
                  const dx = t.clientX - start.x;
                  const dy = t.clientY - start.y;
                  if (game === 'snake' && Math.max(Math.abs(dx), Math.abs(dy)) > 14) {
                    if (Math.abs(dx) > Math.abs(dy)) turnSnake(dx > 0 ? 1 : -1, 0);
                    else turnSnake(0, dy > 0 ? 1 : -1);
                  } else if (game === 'plane') {
                    if (statusRef.current === 'ready' || statusRef.current === 'paused') startLoop();
                    movePlaneToClientX(t.clientX);
                  }
                }}
                className="block aspect-[6/5] w-full touch-none select-none"
              />

              {(status === 'over' || status === 'won') && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-rimuru-900/55 p-3 text-center text-white backdrop-blur-[2px]">
                  <div className="text-base font-extrabold">
                    {status === 'won' ? '🎉 Hoàn thành xuất sắc!' : game === 'plane' ? '💥 Trúng bom rồi!' : '🐍 Hết lượt rồi!'}
                  </div>
                  <div className="text-xs font-semibold opacity-95">Điểm đạt được: {score}</div>
                  <button
                    type="button"
                    onClick={() => {
                      resetBoard(game, mode);
                      setTimeout(() => startLoop(), 20);
                    }}
                    className="rounded-btn bg-rimuru-500 px-4 py-1.5 text-xs font-bold text-white shadow hover:bg-rimuru-600"
                  >
                    ↻ Chơi lại ngay
                  </button>
                </div>
              )}
            </div>

            {game === 'snake' && (
              <div className="mt-2.5 flex flex-col items-center gap-1.5 select-none">
                <button
                  type="button"
                  aria-label="Đi lên"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    turnSnake(0, -1);
                  }}
                  className="grid h-10 w-14 place-items-center rounded-btn border border-rimuru-200 bg-white text-base font-bold text-rimuru-700 shadow-sm hover:border-rimuru-500 active:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                >
                  ▲
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-label="Rẽ trái"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      turnSnake(-1, 0);
                    }}
                    className="grid h-10 w-14 place-items-center rounded-btn border border-rimuru-200 bg-white text-base font-bold text-rimuru-700 shadow-sm hover:border-rimuru-500 active:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    aria-label="Đi xuống"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      turnSnake(0, 1);
                    }}
                    className="grid h-10 w-14 place-items-center rounded-btn border border-rimuru-200 bg-white text-base font-bold text-rimuru-700 shadow-sm hover:border-rimuru-500 active:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    aria-label="Rẽ phải"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      turnSnake(1, 0);
                    }}
                    className="grid h-10 w-14 place-items-center rounded-btn border border-rimuru-200 bg-white text-base font-bold text-rimuru-700 shadow-sm hover:border-rimuru-500 active:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                  >
                    ▶
                  </button>
                </div>
              </div>
            )}

            {game === 'plane' && (
              <div className="mt-2.5 flex items-center justify-center gap-3 select-none">
                <button
                  type="button"
                  aria-label="Sang trái"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    keyHoldRef.current.left = true;
                    if (statusRef.current === 'ready' || statusRef.current === 'paused') startLoop();
                    stateRef.current.x = clamp(stateRef.current.x - 20, 20, CANVAS_W - 20);
                    drawCanvas();
                  }}
                  onPointerUp={() => { keyHoldRef.current.left = false; }}
                  onPointerLeave={() => { keyHoldRef.current.left = false; }}
                  onPointerCancel={() => { keyHoldRef.current.left = false; }}
                  className="rounded-btn border border-rimuru-200 bg-white px-5 py-2 font-bold text-rimuru-700 shadow-sm hover:border-rimuru-500 active:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                >
                  ◀ Trái
                </button>
                <button
                  type="button"
                  aria-label="Sang phải"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    keyHoldRef.current.right = true;
                    if (statusRef.current === 'ready' || statusRef.current === 'paused') startLoop();
                    stateRef.current.x = clamp(stateRef.current.x + 20, 20, CANVAS_W - 20);
                    drawCanvas();
                  }}
                  onPointerUp={() => { keyHoldRef.current.right = false; }}
                  onPointerLeave={() => { keyHoldRef.current.right = false; }}
                  onPointerCancel={() => { keyHoldRef.current.right = false; }}
                  className="rounded-btn border border-rimuru-200 bg-white px-5 py-2 font-bold text-rimuru-700 shadow-sm hover:border-rimuru-500 active:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                >
                  Phải ▶
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 font-bold">
            <button
              type="button"
              onClick={startLoop}
              disabled={status === 'playing'}
              className="rounded-btn bg-rimuru-500 py-2 text-white hover:bg-rimuru-600 disabled:opacity-50"
            >
              {status === 'paused' ? '▶ Tiếp tục' : '▶ Bắt đầu'}
            </button>
            <button
              type="button"
              onClick={pauseLoop}
              disabled={status !== 'playing' || game === 'match'}
              className="rounded-btn border border-rimuru-200 bg-rimuru-50 py-2 text-rimuru-700 hover:border-rimuru-500 disabled:opacity-45 dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200"
            >
              ⏸ Tạm dừng
            </button>
            <button
              type="button"
              onClick={() => resetBoard(game, mode)}
              className="rounded-btn border border-rimuru-200 bg-white py-2 text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
            >
              ↻ Chơi lại
            </button>
          </div>

          <p className="text-center text-[11px] font-medium opacity-80">{hint}</p>
        </div>
      </section>
    </div>
  );
}
