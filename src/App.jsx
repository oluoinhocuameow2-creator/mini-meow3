import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { animate, cubicBezier, spring, stagger } from 'animejs';
import { SmoothCollapse, SmoothHeight } from './components/SmoothMotion';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Gamepad2,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Palette,
  PenLine,
  PlusCircle,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  Shuffle,
  Star,
  Sun,
  Ticket,
  Trophy,
  Upload,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { AudioProvider } from './contexts/AudioContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import {
  WEB_BG_COLORS,
  WEB_FONTS,
  WEB_PRESET_IMAGES,
  WebSettingsProvider,
  useWebSettings,
} from './contexts/WebSettingsContext';
import { compressImageToWebp, registerR2ConfirmHandler, uploadWebpToStorage } from './utils/imageWebp';
import MusicPlayer from './components/MusicPlayer';
const MeowGameModal = lazy(() => import('./components/MeowGameModal'));
import TurnstileBox, { useTurnstileConfig } from './components/TurnstileBox';
import HomePage from './pages/reader/HomePage';
import { canSeeAuthor, clearStoryCache, fetchCommunityMeta, fetchCustomerAccess, fetchHomeData, fetchWealthRanking, getCachedSiteAssets, getCachedSync } from './services/storyService';
import { getHumanGateToken, setHumanGateToken, workerApi } from './services/api';
import {
  enableBrowserNotifications,
  getBrowserNotifyPermission,
  hasNotifiedId,
  isBrowserNotifyEnabled,
  isBrowserNotifySupported,
  markNotifiedId,
  setBrowserNotifyEnabled,
  showBrowserNotification,
} from './utils/browserNotify';
import { buildUpdateNotifications } from './utils/notificationsFeed';

const AVATAR_PRESETS = [
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjWeL0zU5gmUgS1JHJWx8Jlw06J91PJBFgRzhoc9jEMPzrddGsYkEqN2WpQw6IiE2IxrbI6cs4pKjKEAcJYYS2fH71lwVUiCt-EmIYQG_D00TvFi8UlXxoodIGiWfDJPLzvys5JFQROdiqdmT05Wj-zD5YrCmmn6Jlm85FY8p77UGrqsyszHZniGpJKsnwQ/s1448/df9bc5399fa231b1f0d993001c24e3dd.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgDz3qhRouWNerZ0Cegui_VMJ7MHpNG1UMd312EtolGHKcJWH9wcbSGWvEFdaf7eO0Z2WzoKF7bf_lNE0prKBsjK0LKPQv9UWZhkjorySNC4V0o6Gk67EYwLm4NVHHYcdgMYbRC6TmgcIxb7itRnN-m8hmsgRe90haNxtS4tJx-9Z5U3Qx0BrGTOXmbrrzN/s736/a3fd292d57bd439558db8c8a6c951854.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEicKjwyN-B_RTvSeu9WA9gBIBPjifbnNg-le7rx04qiKLs96KEqP4ilEyTf2vTjMkSdRPUaWO08uoRSteOUXMTNa9STnQwy2t2cXvbW4JIeguxSR_73T5mhsaq9E86h8jieB0d3bvJn6_AsHCpmDRIG-j4vWcf9MJiW_4cGLcPnFS7VzQ0bGkkTJUTA1eJ2/s902/2c8846fdd7084641c10e08aa19d0fac9.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjTtaAxbGxIH1TXwMhHasUoNUEab4GuRsk9Kbcmpp4j8vMqncsW8yQrPTlUlpCaVF9Q16-zdZ5d0vBTrbHLi_DytGmrl86spax_-3xc-QAYwjOkpbS-y2BSp5ChM2F3yYRKpfaITTrgvTfn4pFI_anVim1eXPdZF1L67cVrZLjit7MpGgECBDrsV8f32WDF/s720/822d7ab46284bfb1af427668f5f9fbd2.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgqePBjla6FQza6T7XJcLrijKye2sVlhtwyDOJjjlsvPcR914pZNus2SDQU0clcmIR5MG92hGk4SRPxVzJPqPA6wKRMat03hnuCN6JAtHsjGQRGlKwquslT-7pl3WwwkiFjveyOIHDbtj7Kz417_24Xb2tamw3KkjVxt67CItI3HR0Q9pXS3Sg8p3aQSuYM/s720/4e1a6ddd9b62bf2141e39d84fde7d372.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgh_A9RLAmTvyF4BnzjFlr1fgFfJI_oK-qOIhuX9XyVxaH0KDRmjeXR6yQWsb018OBV5ip2AxoCldtRyrZGhpNU96iyANe7h_tKIzUcJRnM4p1PzCl1QsvB6-yZO-Q8xADHeF8-z2_5so8GfsGs9ObbaGtTZo7-u-b3KeUtjCPEecY480DBjeumKELBtD4J/s600/9918344020d043fe07dafacba365819b.jpg',
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiaivhAzsg3nsKozucgsSQhbO0Ff7fzdTA7zv-XMQQ1qge2Kx4Flv3YnYKDtLsFVpeD74-juu1-bfjnQe-1x0Asx5bAYt7zSBqT7PFpr2gKzfBBa7b2nT-3U5tMWhVPBKBk868d8LG2tyfo-TAEl0aFZjzN-fRuLnygH5Lh5BeZisNV3wlh7vCdYtso1hTK/s1039/92ca00c3a228e50d37cb60b5ceaa78da.jpg',
];

const CHAT_QUICK_EMOJIS = ['❤️', '😂', '🥰', '😮', '🎉', '😭'];
const DEFAULT_SITE_LOGO = '/default-rimuru.webp';

const StoryDetailPage = lazy(() => import('./pages/reader/StoryDetailPage'));
const ChapterReadPage = lazy(() => import('./pages/reader/ChapterReadPage'));
const WalletPage = lazy(() => import('./pages/reader/WalletPage'));
const ProfilePage = lazy(() => import('./pages/reader/ProfilePage'));
const BrowsePage = lazy(() => import('./pages/reader/BrowsePage'));
const NotificationsPage = lazy(() => import('./pages/reader/NotificationsPage'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const EditorStudioPage = lazy(() => import('./pages/editor/EditorStudioPage'));

const DEMO_GENRES = ['Ngôn tình', 'Cổ đại', 'Hiện đại', 'Xuyên không', 'Huyền huyễn', 'Ngọt sủng'];
const DEMO_AUTHORS = ['Meow Edit', 'Linh Lam', 'Tiểu Bạch'];

function TopBar({ menuOpen = false, onOpenMenu, onOpenAuth, announcements, chatRooms, onRoomsChange, stories = [], recentChapters = [], headerLogo = '', assetsReady = true }) {
  const { dark, toggleTheme } = useTheme();
  const { customer, balance, logout } = useAuth();
  const [popover, setPopover] = useState('');
  const [mailTab, setMailTab] = useState('all');
  const mailReadKey = `meow_mail_read_${customer?.id || 'guest'}`;
  const [readIds, setReadIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`meow_mail_read_${customer?.id || 'guest'}`) || '{}') || {};
    } catch {
      return {};
    }
  });
  const [activeRoom, setActiveRoom] = useState('');
  const [roomMessages, setRoomMessages] = useState([]);
  const [chatRoles, setChatRoles] = useState({});
  const [chatText, setChatText] = useState('');
  const [chatImg, setChatImg] = useState('');
  const [chatErr, setChatErr] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const [editingMsgId, setEditingMsgId] = useState('');
  const [editMsgText, setEditMsgText] = useState('');
  const [reactPickerMsgId, setReactPickerMsgId] = useState('');
  const [confirmDelMsgId, setConfirmDelMsgId] = useState('');
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [roomBusy, setRoomBusy] = useState(false);
  const [showAllPins, setShowAllPins] = useState(false);
  const [topSearch, setTopSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchInputRef = useRef(null);
  const searchListRef = useRef(null);
  const chatListRef = useRef(null);
  const shouldSnapBottomRef = useRef(false);
  const hoverCloseTimerRef = useRef(null);
  const [userAccess, setUserAccess] = useState({ follows: {}, books: {}, purchases: {}, staffRole: '' });
  const [personalNotifs, setPersonalNotifs] = useState([]);
  const [notifyEnabled, setNotifyEnabled] = useState(() => isBrowserNotifyEnabled());
  const [notifyPerm, setNotifyPerm] = useState(() => getBrowserNotifyPermission());
  const [notifyHint, setNotifyHint] = useState('');
  const notifsSeededRef = useRef(false);
  const updatesSeededRef = useRef(false);
  const activeNotices = (announcements || []).filter((a) => a && a.active !== false && a.text);
  const noticeItems =
    activeNotices.length > 0
      ? activeNotices.map((a) => a.text)
      : ['Chào mừng bạn đến với Ổ Lười Nhỏ Của Meow.'];

  useEffect(() => {
    try {
      setReadIds(JSON.parse(localStorage.getItem(mailReadKey) || '{}') || {});
    } catch {
      setReadIds({});
    }
  }, [mailReadKey]);

  const DB =
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';

  useEffect(() => {
    if (!activeRoom && chatRooms.length > 0) {
      setActiveRoom(chatRooms[0].id);
    }
  }, [chatRooms, activeRoom]);

  useEffect(() => {
    if (!customer?.id) {
      setUserAccess({ follows: {}, books: {}, purchases: {}, staffRole: '' });
      return;
    }
    fetchCustomerAccess(customer.id)
      .then((acc) => setUserAccess(acc))
      .catch(() => {});
  }, [customer?.id, popover]);

  useEffect(() => {
    fetch(`${DB}/meowChat/roles.json`)
      .then((r) => r.json())
      .then((d) => setChatRoles(d || {}))
      .catch(() => {});
  }, [popover]);

  const clearHoverCloseTimer = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const scheduleHoverClose = () => {
    clearHoverCloseTimer();
    hoverCloseTimerRef.current = setTimeout(() => {
      setPopover('');
    }, 2000);
  };

  useEffect(() => () => clearHoverCloseTimer(), []);

  useEffect(() => {
    if (!customer?.id) {
      setReplyTo(null);
      setChatImg('');
      setChatErr('');
    }
  }, [customer?.id]);

  useEffect(() => {
    if (popover !== 'chat' || !activeRoom) return;
    shouldSnapBottomRef.current = true;
    setChatErr('');
    if (customer?.id) {
      localStorage.setItem(`meow_chat_last_read_${customer.id}`, String(Date.now()));
      setUnreadChat(0);
    }
    const loadMessages = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const safeRoom = encodeURIComponent(activeRoom);
      Promise.all([
        fetch(`${DB}/meowChat/messages/${safeRoom}.json?orderBy=%22$key%22&limitToLast=80`).then((r) => r.json()).catch(() => ({})),
        fetch(`${DB}/meowChat/messages/room/${safeRoom}.json?orderBy=%22$key%22&limitToLast=80`).then((r) => r.json()).catch(() => ({})),
      ])
        .then(([mainData, legacyData]) => {
          const merged = [];
          const addMap = (obj, sourcePath) => {
            Object.entries(obj || {}).forEach(([id, m]) => {
              if (!m || typeof m !== 'object' || m.deleted) return;
              const txt = m.text || m.message || m.content || '';
              const img = m.image || '';
              if (!txt && !img) return;
              const heartsMap = m.hearts && typeof m.hearts === 'object' ? m.hearts : {};
              const likesMap = m.likes && typeof m.likes === 'object' ? m.likes : {};
              merged.push({
                id,
                sourcePath,
                uid: String(m.uid || m.customerId || ''),
                sender: m.name || m.sender || m.customerName || 'Thành viên',
                text: txt,
                image: img,
                replyText: m.replyText || '',
                pinned: Boolean(m.pinned),
                editedAt: Number(m.editedAt) || 0,
                likes: { ...heartsMap, ...likesMap },
                reactions: m.reactions && typeof m.reactions === 'object' ? m.reactions : {},
                createdAt: Number(m.at || m.createdAt) || 0,
              });
            });
          };
          addMap(mainData, activeRoom);
          addMap(legacyData, `room/${activeRoom}`);
          merged.sort((a, b) => a.createdAt - b.createdAt);
          setRoomMessages(merged.slice(-100));
        })
        .catch(() => {});
    };

    loadMessages();
    const timer = setInterval(loadMessages, 3500);
    return () => clearInterval(timer);
  }, [popover, activeRoom, customer?.id]);

  useEffect(() => {
    notifsSeededRef.current = false;
    if (!customer?.id) {
      setPersonalNotifs([]);
      return undefined;
    }
    let alive = true;
    const loadPersonalNotifs = async () => {
      try {
        const res = await workerApi.customerNotifications();
        if (!alive) return;
        const items = Array.isArray(res?.notifications)
          ? res.notifications
          : Array.isArray(res?.items)
          ? res.items
          : [];
        setPersonalNotifs(items);
        if (!notifsSeededRef.current) {
          items.forEach((it) => markNotifiedId(it.id));
          notifsSeededRef.current = true;
        } else if (isBrowserNotifyEnabled() && getBrowserNotifyPermission() === 'granted') {
          items.forEach((it) => {
            if (!it.read && !hasNotifiedId(it.id)) {
              markNotifiedId(it.id);
              showBrowserNotification({
                title: it.title || 'Mini Meow',
                body: it.body || '',
                url: it.url || '/',
                tag: it.id,
              });
            }
          });
        }
      } catch {}
    };
    loadPersonalNotifs();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadPersonalNotifs();
    }, 45000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [customer?.id]);

  useEffect(() => {
    const items = buildUpdateNotifications({
      stories,
      recentChapters,
      readIds: {},
      filterMode: 'all',
      userAccess,
    });
    if (items.length === 0) return;
    if (!updatesSeededRef.current) {
      items.slice(0, 30).forEach((it) => markNotifiedId(`upd_${it.id}`));
      updatesSeededRef.current = true;
      return;
    }
    if (!notifyEnabled || notifyPerm !== 'granted') return;
    items.slice(0, 8).forEach((it) => {
      const nKey = `upd_${it.id}`;
      if (!hasNotifiedId(nKey)) {
        markNotifiedId(nKey);
        showBrowserNotification({
          title: it.title,
          body: it.desc,
          url: it.url,
          tag: nKey,
        });
      }
    });
  }, [stories, recentChapters, notifyEnabled, notifyPerm, userAccess]);

  useEffect(() => {
    if (popover !== 'notify' || !customer?.id) return;
    workerApi
      .customerNotifications()
      .then((res) => {
        const items = Array.isArray(res?.notifications)
          ? res.notifications
          : Array.isArray(res?.items)
          ? res.items
          : null;
        if (items) setPersonalNotifs(items);
      })
      .catch(() => {});
  }, [popover, customer?.id]);

  const handleToggleBrowserNotify = async () => {
    if (notifyEnabled) {
      setBrowserNotifyEnabled(false);
      setNotifyEnabled(false);
      setNotifyHint('Đã tắt thông báo trình duyệt.');
      return;
    }
    const res = await enableBrowserNotifications();
    setNotifyPerm(getBrowserNotifyPermission());
    setNotifyEnabled(Boolean(res.ok));
    if (res.ok) {
      setNotifyHint('Đã bật thông báo trình duyệt thành công!');
    } else if (res.reason === 'unsupported') {
      setNotifyHint('Trình duyệt hiện tại chưa hỗ trợ thông báo.');
    } else {
      setNotifyHint('Bạn đã chặn quyền thông báo. Hãy bật lại trong cài đặt trình duyệt.');
    }
  };

  useEffect(() => {
    if (popover !== 'chat' || !chatListRef.current) return;
    const el = chatListRef.current;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (shouldSnapBottomRef.current || nearBottom) {
      el.scrollTop = el.scrollHeight;
      shouldSnapBottomRef.current = false;
    }
  }, [roomMessages, popover]);

  useEffect(() => {
    if (!customer?.id || !activeRoom || popover === 'chat') return;
    const checkUnread = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const key = `meow_chat_last_read_${customer.id}`;
      const lastRead = Number(localStorage.getItem(key) || Date.now());
      fetch(`${DB}/meowChat/messages/${encodeURIComponent(activeRoom)}.json?orderBy=%22$key%22&limitToLast=30`)
        .then((r) => r.json())
        .then((d) => {
          let count = 0;
          Object.values(d || {}).forEach((m) => {
            if (!m || typeof m !== 'object' || m.deleted) return;
            if (String(m.uid || m.customerId || '') === String(customer.id)) return;
            if ((Number(m.at || m.createdAt) || 0) > lastRead) count++;
          });
          setUnreadChat(count);
        })
        .catch(() => {});
    };
    checkUnread();
    const timer = setInterval(checkUnread, 30000);
    return () => clearInterval(timer);
  }, [customer?.id, activeRoom, popover]);

  const currentRoomObj = chatRooms.find((r) => r.id === activeRoom);
  const canManageChat = Boolean(userAccess.staffRole);

  const handleChatImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!customer?.id || !file || !file.type.startsWith('image/')) return;
    setChatErr('');
    try {
      let webp = await compressImageToWebp(file, 850, 0.7);
      if (webp.length > 140000) webp = await compressImageToWebp(file, 520, 0.55);
      if (webp.length > 140000) webp = await compressImageToWebp(file, 360, 0.4);
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: 'meowChat',
        room: activeRoom,
        customerId: customer?.id,
      });
      setChatImg(savedUrl);
    } catch (err) {
      setChatErr(err?.message || 'Không tải được ảnh chat.');
    }
  };

  const handleSendChat = async () => {
    if (!customer?.id) {
      setChatErr('Vui lòng đăng ký hoặc đăng nhập để gửi tin nhắn.');
      return;
    }
    const txt = chatText.trim();
    if ((!txt && !chatImg) || !activeRoom || chatSending || (currentRoomObj?.locked && !canManageChat)) return;
    setChatErr('');
    setChatSending(true);
    const now = Date.now();
    const msgText = txt.slice(0, 1500);
    const msgImg = chatImg || '';
    const msgReplyId = replyTo?.id || '';
    const msgReplyText = replyTo?.text || '';
    try {
      const res = await workerApi.sendChat({
        customerId: customer?.id || '',
        room: activeRoom,
        name: customer?.name || 'Khách',
        text: msgText,
        image: msgImg,
        replyId: msgReplyId,
        replyText: msgReplyText,
      });
      setChatText('');
      setChatImg('');
      setReplyTo(null);
      shouldSnapBottomRef.current = true;
      if (res?.id) {
        setRoomMessages((prev) => [
          ...prev,
          {
            id: res.id,
            sourcePath: activeRoom,
            uid: customer?.id || '',
            sender: res.payload?.name || customer?.name || 'Khách',
            text: msgText,
            image: msgImg,
            replyText: msgReplyText,
            pinned: false,
            likes: {},
            createdAt: res.payload?.createdAt || now,
          },
        ]);
      }
    } catch (err) {
      setChatErr(err?.message || 'Gửi tin nhắn thất bại, nội dung của bạn vẫn được giữ nguyên.');
    } finally {
      setChatSending(false);
    }
  };

  const handleToggleLikeChat = async (m) => {
    if (!customer?.id) return;
    const liked = Boolean(m.likes?.[customer.id]);
    setRoomMessages((prev) =>
      prev.map((x) => {
        if (x.id !== m.id) return x;
        const nextLikes = { ...x.likes };
        if (liked) delete nextLikes[customer.id];
        else nextLikes[customer.id] = true;
        return { ...x, likes: nextLikes };
      })
    );
    await workerApi
      .likeChat({
        customerId: customer.id,
        sourcePath: m.sourcePath,
        messageId: m.id,
        liked,
      })
      .catch(() => {});
  };

  const handleTogglePinChat = async (m) => {
    if (!canManageChat) return;
    const nextPin = !m.pinned;
    setRoomMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, pinned: nextPin } : x)));
    await workerApi
      .pinChat({
        customerId: customer?.id || '',
        sourcePath: m.sourcePath,
        messageId: m.id,
        pinned: nextPin,
      })
      .catch(() => {});
  };

  const handleSaveEditChat = async (m) => {
    if (!customer?.id) return;
    const clean = editMsgText.trim();
    if (!clean && !m.image) {
      setChatErr('Tin nhắn không được để trống.');
      return;
    }
    setChatErr('');
    try {
      const res = await workerApi.editChat({
        customerId: customer.id,
        sourcePath: m.sourcePath,
        messageId: m.id,
        text: clean,
      });
      setRoomMessages((prev) =>
        prev.map((x) =>
          x.id === m.id ? { ...x, text: res.text ?? clean, editedAt: res.editedAt || Date.now() } : x
        )
      );
      setEditingMsgId('');
      setEditMsgText('');
    } catch (e) {
      setChatErr(e?.message || 'Không sửa được tin nhắn.');
    }
  };

  const handleDeleteChatMsg = async (m) => {
    if (!customer?.id) return;
    setChatErr('');
    try {
      await workerApi.deleteChatMessage({
        customerId: customer.id,
        sourcePath: m.sourcePath,
        messageId: m.id,
      });
      setRoomMessages((prev) => prev.filter((x) => x.id !== m.id));
      setConfirmDelMsgId('');
    } catch (e) {
      setChatErr(e?.message || 'Không xóa được tin nhắn.');
    }
  };

  const handleReactChat = async (m, emoji) => {
    if (!customer?.id || !emoji) return;
    setReactPickerMsgId('');
    try {
      const res = await workerApi.reactChat({
        customerId: customer.id,
        sourcePath: m.sourcePath,
        messageId: m.id,
        emoji,
      });
      if (res?.reactions) {
        setRoomMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactions: res.reactions } : x)));
      }
    } catch (e) {
      setChatErr(e?.message || 'Không thả cảm xúc được.');
    }
  };

  const handleAddChatRoom = async () => {
    if (!canManageChat || !newRoomName.trim() || roomBusy) return;
    setRoomBusy(true);
    setChatErr('');
    try {
      const res = await workerApi.addChatRoom({
        customerId: customer?.id || '',
        name: newRoomName.trim(),
      });
      if (res?.room) {
        clearStoryCache('community_meta');
        onRoomsChange?.((prev) => {
          const exists = prev.some((r) => r.id === res.room.id);
          return exists ? prev : [...prev, res.room];
        });
        setActiveRoom(res.room.id);
      }
      setNewRoomName('');
      setShowAddRoom(false);
    } catch (e) {
      setChatErr(e?.message || 'Không tạo được phòng mới.');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleToggleRoomLock = async () => {
    if (!canManageChat || !activeRoom || roomBusy) return;
    setRoomBusy(true);
    setChatErr('');
    const nextLocked = !currentRoomObj?.locked;
    try {
      await workerApi.lockChatRoom({
        customerId: customer?.id || '',
        roomId: activeRoom,
        locked: nextLocked,
      });
      clearStoryCache('community_meta');
      onRoomsChange?.((prev) =>
        prev.map((r) => (r.id === activeRoom ? { ...r, locked: nextLocked } : r))
      );
    } catch (e) {
      setChatErr(e?.message || 'Không đổi được trạng thái khóa phòng.');
    } finally {
      setRoomBusy(false);
    }
  };

  const allUpdateFeed = buildUpdateNotifications({
    stories,
    recentChapters,
    readIds,
    filterMode: mailTab === 'followed' ? 'followed' : mailTab === 'bought' ? 'bought' : 'all',
    userAccess,
  });

  const mailItems = allUpdateFeed.slice(0, 10);

  const searchQuery = topSearch.trim().toLowerCase();
  const quickSearchHits = searchQuery
    ? stories
        .filter(
          (s) =>
            s.title.toLowerCase().includes(searchQuery) ||
            (canSeeAuthor(s.author, stories, userAccess) &&
              (s.author || '').toLowerCase().includes(searchQuery)) ||
            (s.tags || []).some((t) => t.toLowerCase().includes(searchQuery))
        )
        .slice(0, 15)
    : [];

  const unreadPersonalCount = personalNotifs.filter((n) => !n.read).length;
  const baseAllFeed = buildUpdateNotifications({ stories, recentChapters, readIds, filterMode: 'all', userAccess });
  const unreadMailCount = baseAllFeed.slice(0, 10).filter((it) => it.unread).length + unreadPersonalCount;

  const markRead = (id) => {
    setReadIds((p) => {
      const next = { ...p, [id]: true };
      try {
        localStorage.setItem(mailReadKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const markAllRead = () => {
    const next = { ...readIds };
    baseAllFeed.slice(0, 10).forEach((it) => { next[it.id] = true; });
    mailItems.forEach((it) => { next[it.id] = true; });
    setReadIds(next);
    try {
      localStorage.setItem(mailReadKey, JSON.stringify(next));
    } catch {}
    if (customer?.id && personalNotifs.some((n) => !n.read)) {
      setPersonalNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
      workerApi.markNotificationsRead('').catch(() => {});
    }
  };

  useEffect(() => {
    if (!popover) return;
    const onDocClick = (e) => {
      if (!e.target.closest?.('[data-topbar-popover]')) {
        setPopover('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [popover]);

  useEffect(() => {
    if (!searchFocused || !searchQuery || !searchListRef.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const items = Array.from(searchListRef.current.children);
    if (items.length === 0) return;
    animate(items, {
      opacity: [0, 1],
      translateY: [-8, 0],
      filter: ['blur(3px)', 'blur(0px)'],
      delay: stagger(20),
      ease: spring({ bounce: 0.14, duration: 340 }),
    });
  }, [searchFocused, searchQuery, quickSearchHits.length]);

  useEffect(() => {
    if (!mobileSearchOpen) return;
    const t = setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [mobileSearchOpen]);

  return (
    <>
      <div
        onClick={() => { setSearchFocused(false); setMobileSearchOpen(false); }}
        className={`fixed inset-0 top-[52px] z-20 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          (searchFocused || mobileSearchOpen) && searchQuery
            ? 'pointer-events-auto bg-rimuru-900/25 opacity-100 backdrop-blur-[8px]'
            : 'pointer-events-none bg-transparent opacity-0 backdrop-blur-0'
        }`}
      />
      {(popover === 'chat' || popover === 'notify') && (
        <div
          onClick={() => setPopover('')}
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] transition-opacity sm:hidden"
        />
      )}
      <header className="sticky top-0 z-50 w-full border-b border-rimuru-200 bg-white/95 shadow-sm backdrop-blur dark:border-rimuru-700 dark:bg-rimuru-900/95">
        <div className="flex w-full items-center justify-between gap-2 px-3 py-2 sm:gap-2.5 sm:px-5 sm:py-2.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/70"
            >
              {menuOpen ? <X className="h-4 w-4" strokeWidth={1.9} /> : <Menu className="h-4 w-4" strokeWidth={1.9} />}
            </button>

            <Link to="/" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div className="hidden h-7 w-7 overflow-hidden rounded-btn border border-rimuru-300 bg-rimuru-100 sm:block sm:h-8 sm:w-8 dark:border-rimuru-700 dark:bg-rimuru-800">
                {(assetsReady || headerLogo) && (
                  <img src={headerLogo || DEFAULT_SITE_LOGO} alt="Mini Meow" className="h-full w-full object-cover" />
                )}
              </div>
              <span className="whitespace-nowrap text-xs font-extrabold tracking-tight text-rimuru-600 sm:text-base dark:text-rimuru-300">
                MINI MEOW
              </span>
            </Link>

            <Link
              to="/wallet"
              className="hidden items-center gap-1.5 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 text-xs font-semibold hover:border-rimuru-500 sm:inline-flex dark:border-rimuru-700 dark:bg-rimuru-800/70"
            >
              <Wallet className="h-3.5 w-3.5 text-rimuru-500" strokeWidth={1.9} />
              <span className="opacity-75">Số dư:</span>
              <strong className="text-rimuru-600 dark:text-rimuru-300">{balance.toLocaleString('vi-VN')}đ</strong>
            </Link>
          </div>

          <div
            className={`relative hidden max-w-md flex-1 items-center gap-2 rounded-btn border px-3 py-1.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex ${
              searchFocused
                ? 'border-rimuru-400 bg-white shadow-md ring-2 ring-rimuru-400/35 dark:border-rimuru-500 dark:bg-rimuru-900'
                : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/50'
            }`}
          >
            <Search className="h-4 w-4 opacity-60" strokeWidth={1.9} />
            <input
              type="search"
              value={topSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setTopSearch(e.target.value)}
              placeholder="Tìm truyện, tác giả, thể loại..."
              className="w-full bg-transparent text-xs outline-none"
            />
            <div
              className={`absolute left-0 right-0 top-full z-[55] mt-2 origin-top overflow-hidden rounded-[14px] border border-rimuru-200/90 bg-white/95 shadow-2xl backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-rimuru-700/90 dark:bg-rimuru-900/95 ${
                searchFocused && searchQuery
                  ? 'pointer-events-auto max-h-80 translate-y-0 scale-y-100 opacity-100'
                  : 'pointer-events-none max-h-0 -translate-y-2 scale-y-95 opacity-0'
              }`}
            >
              <div ref={searchListRef} className="max-h-80 space-y-1 overflow-y-auto p-2">
                {quickSearchHits.length === 0 ? (
                  <div className="p-3 text-center text-xs opacity-70">Không tìm thấy truyện phù hợp.</div>
                ) : (
                  quickSearchHits.map((s) => (
                    <Link
                      key={s.id}
                      to={`/story/${s.id}`}
                      onClick={() => { setTopSearch(''); setSearchFocused(false); }}
                      className="flex items-center gap-2.5 rounded-btn p-1.5 text-xs transition-colors hover:bg-rimuru-100/80 dark:hover:bg-rimuru-800/80"
                    >
                      <div className="h-10 w-8 shrink-0 overflow-hidden rounded-tag bg-rimuru-100 dark:bg-rimuru-800">
                        {s.cover && <img src={s.cover} alt={s.title} className="h-full w-full object-cover" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold">{s.title}</div>
                        <div className="truncate text-[10px] opacity-70">
                          {canSeeAuthor(s.author, stories, userAccess) ? s.author : 'Tác giả chưa mở khóa'} · {s.chaptersCount} chương
                        </div>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold" data-topbar-popover>
            <button
              type="button"
              onClick={() => {
                setPopover('');
                setMobileSearchOpen((v) => !v);
              }}
              aria-label="Tìm kiếm truyện"
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-btn border hover:border-rimuru-500 md:hidden ${
                mobileSearchOpen
                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                  : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/60'
              }`}
            >
              <Search className="h-4 w-4" strokeWidth={1.9} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setPopover((p) => (p === 'chat' ? '' : 'chat'))}
                aria-label="Khung chat"
                className="relative grid h-9 w-9 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/60"
              >
                <MessageCircle key={popover === 'chat' ? 'chat-on' : 'chat-off'} className={`h-4 w-4 ${popover === 'chat' ? 'animate-rm-ico-pop' : ''}`} strokeWidth={1.9} />
                {unreadChat > 0 && (
                  <span className="absolute -right-1 -top-1 rounded-tag bg-rimuru-500 px-1 text-[9px] text-white">
                    {unreadChat > 99 ? '99+' : unreadChat}
                  </span>
                )}
              </button>

              <div
                onMouseEnter={clearHoverCloseTimer}
                onMouseLeave={popover === 'chat' ? scheduleHoverClose : undefined}
                className={`fixed left-3 right-3 top-14 z-[55] rounded-card border border-rimuru-200 bg-white p-3.5 text-left shadow-lg transition-all duration-200 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 dark:border-rimuru-800 dark:bg-rimuru-900 ${
                  popover === 'chat' ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1 opacity-0'
                }`}
              >
                <div className="mb-2 flex items-center justify-between border-b border-rimuru-200 pb-2 dark:border-rimuru-800">
                  <div>
                    <strong className="text-sm text-rimuru-600 dark:text-rimuru-400">Góc trò chuyện Meow</strong>
                    <div className="text-[11px] font-normal opacity-70">Trò chuyện cùng mọi người</div>
                  </div>
                  <button type="button" onClick={() => setPopover('')} className="rounded-btn border border-rimuru-200 px-2 py-0.5 text-[11px] opacity-75 hover:opacity-100 dark:border-rimuru-800">✕</button>
                </div>

                {(chatRooms.length > 0 || canManageChat) && (
                  <div className="mb-2 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {chatRooms.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setActiveRoom(r.id)}
                          className={`rounded-btn border px-2.5 py-1 font-semibold ${
                            activeRoom === r.id
                              ? 'border-rimuru-500 bg-rimuru-500 text-white'
                              : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/50'
                          }`}
                        >
                          {r.name} {r.locked ? '🔒' : ''}
                        </button>
                      ))}
                      {canManageChat && (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowAddRoom((v) => !v)}
                            className="rounded-btn border border-dashed border-rimuru-400 px-2 py-1 text-[10px] font-bold text-rimuru-600 hover:bg-rimuru-50 dark:border-rimuru-600 dark:text-rimuru-300 dark:hover:bg-rimuru-800"
                          >
                            + Phòng
                          </button>
                          <button
                            type="button"
                            disabled={roomBusy}
                            onClick={handleToggleRoomLock}
                            className="rounded-btn border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800 hover:border-amber-500 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
                          >
                            {currentRoomObj?.locked ? '🔓 Mở phòng' : '🔒 Khóa phòng'}
                          </button>
                        </>
                      )}
                    </div>
                    <SmoothCollapse open={Boolean(canManageChat && showAddRoom)}>
                      <div className="flex gap-1.5 pt-1">
                        <input
                          value={newRoomName}
                          onChange={(e) => setNewRoomName(e.target.value)}
                          placeholder="Tên phòng mới (vd: Nạp tiền)..."
                          maxLength={55}
                          className="flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-[11px] outline-none dark:border-rimuru-700 dark:bg-rimuru-800"
                        />
                        <button
                          type="button"
                          disabled={roomBusy || !newRoomName.trim()}
                          onClick={handleAddChatRoom}
                          className="rounded-btn bg-rimuru-500 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-50"
                        >
                          Tạo
                        </button>
                      </div>
                    </SmoothCollapse>
                  </div>
                )}

                <SmoothHeight duration={320}>

                {(() => {
                  const pinnedList = roomMessages.filter((m) => m.pinned);
                  if (pinnedList.length === 0) return null;
                  const latestPin = pinnedList[pinnedList.length - 1];
                  return (
                    <div className="mb-2 space-y-1 rounded-btn border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed">
                          <strong>📌 Tin ghim:</strong> {latestPin?.text || '[Ảnh]'}
                        </div>
                        {pinnedList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setShowAllPins((v) => !v)}
                            className="shrink-0 rounded border border-amber-400 px-1.5 py-0.5 text-[9px] font-bold"
                          >
                            {showAllPins ? 'Thu gọn' : `+${pinnedList.length - 1}`}
                          </button>
                        )}
                      </div>
                      {showAllPins && pinnedList.length > 1 && (
                        <div className="max-h-24 space-y-1 overflow-y-auto border-t border-amber-200 pt-1 dark:border-amber-800">
                          {pinnedList.slice(0, -1).reverse().map((pm) => (
                            <div key={pm.id} className="whitespace-pre-wrap break-words leading-relaxed opacity-90">
                              • <strong>{pm.sender}:</strong> {pm.text || '[Ảnh]'}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div ref={chatListRef} className="h-56 space-y-2 overflow-y-auto rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 text-[11px] dark:border-rimuru-800 dark:bg-rimuru-800/40">
                  {roomMessages.length === 0 ? (
                    <div className="py-12 text-center opacity-70">Chưa có tin nhắn trong phòng này.</div>
                  ) : (
                    roomMessages.map((m) => {
                      const roleObj = chatRoles[encodeURIComponent(m.uid)] || chatRoles[m.uid];
                      const roleName = String(roleObj?.role || '').toLowerCase();
                      const likeCount = Object.keys(m.likes || {}).length;
                      const isMine = Boolean(customer?.id && String(m.uid) === String(customer.id));
                      const canDelMsg = isMine || canManageChat;
                      const reactCounts = Object.values(m.reactions || {}).reduce((acc, emo) => {
                        if (emo) acc[emo] = (acc[emo] || 0) + 1;
                        return acc;
                      }, {});
                      return (
                        <div
                          key={m.id}
                          className={`rounded-btn border px-2.5 py-1.5 ${
                            m.pinned
                              ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40'
                              : 'border-rimuru-200 bg-white dark:border-rimuru-800 dark:bg-rimuru-900'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-bold text-rimuru-600 dark:text-rimuru-400">{m.sender}</span>
                              {roleName === 'owner' && <span className="shrink-0 rounded-tag bg-amber-500 px-1 py-0 text-[9px] text-white">Chủ phòng</span>}
                              {roleName === 'admin' && <span className="shrink-0 rounded-tag bg-rimuru-500 px-1 py-0 text-[9px] text-white">Admin</span>}
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[10px] opacity-75">
                              {customer?.id && (
                                <button type="button" onClick={() => setReplyTo(m)} className="hover:text-rimuru-500">Trả lời</button>
                              )}
                              {customer?.id ? (
                                <button type="button" onClick={() => handleToggleLikeChat(m)} className="hover:text-rose-500">
                                  ♥ {likeCount > 0 ? likeCount : ''}
                                </button>
                              ) : (
                                likeCount > 0 && <span>♥ {likeCount}</span>
                              )}
                              {customer?.id && (
                                <button
                                  type="button"
                                  onClick={() => setReactPickerMsgId((id) => (id === m.id ? '' : m.id))}
                                  title="Thả cảm xúc"
                                  className="hover:text-rimuru-500"
                                >
                                  ☺
                                </button>
                              )}
                              {isMine && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(m.id);
                                    setEditMsgText(m.text || '');
                                  }}
                                  className="hover:text-rimuru-500"
                                >
                                  Sửa
                                </button>
                              )}
                              {canDelMsg &&
                                (confirmDelMsgId === m.id ? (
                                  <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                                    <button type="button" onClick={() => handleDeleteChatMsg(m)}>Xác nhận</button>
                                    <button type="button" onClick={() => setConfirmDelMsgId('')} className="text-rimuru-500">Hủy</button>
                                  </span>
                                ) : (
                                  <button type="button" onClick={() => setConfirmDelMsgId(m.id)} className="text-rose-500 hover:underline">
                                    Xóa
                                  </button>
                                ))}
                              {canManageChat && (
                                <button type="button" onClick={() => handleTogglePinChat(m)} className="hover:text-amber-600">
                                  {m.pinned ? 'Bỏ ghim' : 'Ghim'}
                                </button>
                              )}
                            </div>
                          </div>
                          {m.replyText && (
                            <div className="mt-1 rounded bg-rimuru-50 px-2 py-0.5 text-[10px] opacity-75 dark:bg-rimuru-800">
                              Trả lời: {m.replyText}
                            </div>
                          )}
                          {editingMsgId === m.id ? (
                            <div className="mt-1.5 space-y-1.5 rounded-btn border border-rimuru-300 bg-rimuru-50 p-2 dark:border-rimuru-700 dark:bg-rimuru-800/60">
                              <textarea
                                rows={2}
                                maxLength={1500}
                                value={editMsgText}
                                onChange={(e) => setEditMsgText(e.target.value)}
                                className="w-full rounded border border-rimuru-200 bg-white p-1.5 text-[11px] outline-none dark:border-rimuru-700 dark:bg-rimuru-900"
                              />
                              <div className="flex justify-end gap-1.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => { setEditingMsgId(''); setEditMsgText(''); }}
                                  className="rounded border border-rimuru-200 px-2 py-0.5 dark:border-rimuru-700"
                                >
                                  Hủy
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditChat(m)}
                                  className="rounded bg-rimuru-500 px-2.5 py-0.5 font-bold text-white"
                                >
                                  Lưu
                                </button>
                              </div>
                            </div>
                          ) : (
                            m.text && (
                              <div className="mt-0.5 font-normal opacity-90">
                                {m.text}
                                {m.editedAt > 0 && <span className="ml-1.5 text-[9px] italic opacity-60">(đã sửa)</span>}
                              </div>
                            )
                          )}
                          {m.image && <img src={m.image} alt="Ảnh chat" className="mt-1 max-h-36 rounded-btn object-contain" />}
                          {Object.keys(reactCounts).length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {Object.entries(reactCounts).map(([emo, cnt]) => (
                                <button
                                  key={emo}
                                  type="button"
                                  disabled={!customer?.id}
                                  onClick={() => handleReactChat(m, emo)}
                                  className="rounded-tag border border-rimuru-200 bg-rimuru-50 px-1.5 py-0 text-[10px] dark:border-rimuru-700 dark:bg-rimuru-800"
                                >
                                  {emo} {cnt > 1 ? cnt : ''}
                                </button>
                              ))}
                            </div>
                          )}
                          {reactPickerMsgId === m.id && customer?.id && (
                            <div className="mt-1.5 flex flex-wrap gap-1 rounded-btn border border-rimuru-200 bg-rimuru-50 p-1.5 dark:border-rimuru-700 dark:bg-rimuru-800">
                              {CHAT_QUICK_EMOJIS.map((emo) => (
                                <button
                                  key={emo}
                                  type="button"
                                  onClick={() => handleReactChat(m, emo)}
                                  className="rounded px-1.5 py-0.5 text-sm hover:bg-white dark:hover:bg-rimuru-700"
                                >
                                  {emo}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {customer?.id ? (
                  <>
                    {replyTo && (
                      <div className="mt-1.5 flex items-center justify-between rounded-btn bg-rimuru-100 px-2 py-1 text-[10px] dark:bg-rimuru-800">
                        <span className="truncate">Đang trả lời <strong>{replyTo.sender}</strong>: {replyTo.text}</span>
                        <button type="button" onClick={() => setReplyTo(null)} className="ml-2 font-bold">✕</button>
                      </div>
                    )}

                    {chatImg && (
                      <div className="mt-1.5 flex items-center justify-between rounded-btn bg-rimuru-100 px-2 py-1 text-[10px] dark:bg-rimuru-800">
                        <span>Đã đính kèm ảnh sẵn sàng gửi</span>
                        <button type="button" onClick={() => setChatImg('')} className="font-bold text-rose-500">Bỏ</button>
                      </div>
                    )}

                    {chatErr && (
                      <div className="mt-1.5 rounded-btn bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
                        {chatErr}
                      </div>
                    )}

                    <div className="mt-2 flex gap-1.5">
                      <label className="cursor-pointer rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 text-xs hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40" title="Gửi ảnh">
                        <span>Ảnh</span>
                        <input type="file" accept="image/*" onChange={handleChatImage} className="hidden" disabled={currentRoomObj?.locked && !canManageChat} />
                      </label>
                      <input
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                        disabled={currentRoomObj?.locked && !canManageChat}
                        placeholder={currentRoomObj?.locked && !canManageChat ? 'Phòng này đang khóa gửi tin...' : 'Nhập tin nhắn...'}
                        className="flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 py-1.5 text-xs outline-none disabled:opacity-60 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                      />
                      <button
                        type="button"
                        disabled={chatSending || (currentRoomObj?.locked && !canManageChat) || (!chatText.trim() && !chatImg)}
                        onClick={handleSendChat}
                        className="rounded-btn bg-rimuru-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50"
                      >
                        {chatSending ? '...' : 'Gửi'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-btn border border-dashed border-rimuru-300 bg-rimuru-50/90 px-3 py-2 text-[11px] dark:border-rimuru-700 dark:bg-rimuru-800/50">
                    <span className="font-semibold text-rimuru-700 dark:text-rimuru-200">
                      Đăng ký hoặc đăng nhập để gửi tin nhắn
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearHoverCloseTimer();
                        setPopover('');
                        onOpenAuth?.();
                      }}
                      className="shrink-0 rounded-btn bg-rimuru-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-rimuru-600"
                    >
                      Đăng nhập
                    </button>
                  </div>
                )}
                </SmoothHeight>
              </div>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setPopover((p) => (p === 'notify' ? '' : 'notify'))}
                aria-label="Thông báo"
                className="relative grid h-9 w-9 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/60"
              >
                <Bell key={popover === 'notify' ? 'bell-on' : 'bell-off'} className={`h-4 w-4 ${popover === 'notify' ? 'animate-rm-bell' : ''}`} strokeWidth={1.9} />
                {unreadMailCount > 0 && (
                  <span className="absolute -right-1 -top-1 rounded-tag bg-rimuru-500 px-1 text-[9px] text-white">
                    {unreadMailCount > 99 ? '99+' : unreadMailCount}
                  </span>
                )}
              </button>

              <div
                onMouseEnter={clearHoverCloseTimer}
                onMouseLeave={popover === 'notify' ? scheduleHoverClose : undefined}
                className={`fixed left-3 right-3 top-14 z-[55] rounded-card border border-rimuru-200 bg-white p-3.5 text-left shadow-lg transition-all duration-200 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 dark:border-rimuru-800 dark:bg-rimuru-900 ${
                  popover === 'notify' ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1 opacity-0'
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-rimuru-200 pb-2.5 dark:border-rimuru-800">
                  <div>
                    <strong className="text-sm text-rimuru-600 dark:text-rimuru-400">Hộp thư Meow</strong>
                    <div className="text-[11px] font-normal opacity-70">Những tin nhắn nhỏ xinh dành cho nàng</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isBrowserNotifySupported() && (
                      <button
                        type="button"
                        onClick={handleToggleBrowserNotify}
                        className={`rounded-btn border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                          notifyEnabled && notifyPerm === 'granted'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'border-rimuru-200 bg-rimuru-50 text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200'
                        }`}
                      >
                        {notifyEnabled && notifyPerm === 'granted' ? '🔔 Đang bật' : '🔕 Bật TB'}
                      </button>
                    )}
                    <button type="button" onClick={() => setPopover('')} className="rounded-btn border border-rimuru-200 px-2 py-0.5 text-[11px] opacity-75 hover:opacity-100 dark:border-rimuru-800">✕</button>
                  </div>
                </div>
                {notifyHint && (
                  <div className="mt-1.5 rounded-tag bg-rimuru-50 px-2 py-1 text-[10px] font-medium text-rimuru-700 dark:bg-rimuru-800/60 dark:text-rimuru-200">
                    {notifyHint}
                  </div>
                )}

                <div className="my-2.5 grid grid-cols-4 gap-1 text-[11px]">
                  {[
                    { id: 'all', label: 'Chung' },
                    { id: 'followed', label: 'Theo dõi' },
                    { id: 'personal', label: unreadPersonalCount > 0 ? `Cá nhân (${unreadPersonalCount})` : 'Cá nhân' },
                    { id: 'bought', label: 'Đã mua' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setMailTab(t.id)}
                      className={`truncate rounded-btn border px-1 py-1.5 font-semibold ${
                        mailTab === t.id
                          ? 'border-rimuru-500 bg-rimuru-500 text-white'
                          : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/50'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <SmoothHeight duration={320}>
                  <div key={mailTab} className="animate-rm-tab max-h-72 space-y-2 overflow-y-auto pb-1.5 pr-0.5 text-[11px]">
                  {mailTab === 'personal' ? (
                    !customer?.id ? (
                      <div className="py-6 text-center opacity-70">
                        Đăng nhập để nhận thông báo duyệt nạp, quà VIP và phản hồi bình luận.
                      </div>
                    ) : personalNotifs.length === 0 ? (
                      <div className="py-6 text-center opacity-70">Chưa có thông báo cá nhân nào.</div>
                    ) : (
                      personalNotifs.slice(0, 10).map((n) => (
                        <Link
                          key={n.id}
                          to={n.url || '/'}
                          onClick={() => {
                            if (!n.read) {
                              setPersonalNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                              workerApi.markNotificationsRead(n.id).catch(() => {});
                            }
                            setPopover('');
                          }}
                          className="flex items-start gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2.5 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                        >
                          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-btn bg-rimuru-500/15 text-xs text-rimuru-600 dark:text-rimuru-300">
                            {String(n.type || '').includes('vip')
                              ? '👑'
                              : String(n.type || '').includes('topup') || String(n.type || '').includes('admin')
                              ? '💎'
                              : '💬'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-1 font-bold text-rimuru-800 dark:text-rimuru-100">{n.title || 'Thông báo'}</div>
                            {n.body && <div className="mt-0.5 line-clamp-2 font-normal opacity-80">{n.body}</div>}
                            {n.createdAt ? (
                              <div className="mt-1 text-[10px] font-normal opacity-55">
                                {new Date(Number(n.createdAt)).toLocaleString('vi-VN')}
                              </div>
                            ) : null}
                          </div>
                          {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rimuru-500" />}
                        </Link>
                      ))
                    )
                  ) : mailItems.length === 0 ? (
                    <div className="py-6 text-center opacity-70">Chưa có thông báo mới.</div>
                  ) : (
                    mailItems.map((it) => (
                      <Link
                        key={it.id}
                        to={it.url}
                        onClick={() => { markRead(it.id); setPopover(''); }}
                        className="flex items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2 hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                      >
                        <div className="h-12 w-10 shrink-0 overflow-hidden rounded-tag border border-rimuru-200 bg-rimuru-100 dark:border-rimuru-800 dark:bg-rimuru-800">
                          {it.cover && <img src={it.cover} alt={it.storyTitle} loading="lazy" className="h-full w-full object-cover" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-1 font-bold text-rimuru-800 dark:text-rimuru-100">{it.title}</div>
                          <div className="line-clamp-1 font-normal opacity-75">{it.desc}</div>
                          <div className="mt-0.5 truncate text-[10px] font-normal opacity-60">{it.storyTitle}</div>
                        </div>
                        {it.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-rimuru-500" />}
                      </Link>
                    ))
                  )}
                  </div>
                </SmoothHeight>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-rimuru-200 pt-2.5 text-[11px] dark:border-rimuru-800">
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="rounded-btn border border-rimuru-200 bg-rimuru-50 py-1.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-800 dark:bg-rimuru-800/50"
                  >
                    Đánh dấu tất cả đã đọc
                  </button>
                  <Link
                    to="/notifications"
                    onClick={() => setPopover('')}
                    className="rounded-btn bg-rimuru-500 py-1.5 text-center font-semibold text-white hover:bg-rimuru-600"
                  >
                    Xem tất cả →
                  </Link>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Đổi sáng tối"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-btn border border-rimuru-200 bg-rimuru-50 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/70"
            >
              {dark ? (
                <Sun key="sun" className="h-4 w-4 animate-rm-ico-pop" strokeWidth={1.9} />
              ) : (
                <Moon key="moon" className="h-4 w-4 animate-rm-ico-pop" strokeWidth={1.9} />
              )}
            </button>

            {userAccess?.isEditor && (
              <Link
                to="/editor"
                className="hidden h-9 shrink-0 items-center rounded-btn border border-rimuru-300 bg-rimuru-100/80 px-2.5 text-rimuru-700 hover:border-rimuru-500 sm:inline-flex dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
              >
                Đăng truyện
              </Link>
            )}

            <Link
              to="/admin"
              className="hidden h-9 shrink-0 items-center rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 hover:border-rimuru-500 sm:inline-flex dark:border-rimuru-700 dark:bg-rimuru-800/70"
            >
              Quản trị
            </Link>

            {customer ? (
              <div className="flex shrink-0 items-center gap-1">
                <Link
                  to="/profile"
                  className="flex h-9 min-w-[36px] items-center justify-center gap-1.5 rounded-btn bg-rimuru-500 px-2 text-white hover:bg-rimuru-600 sm:px-2.5"
                >
                  <User className="h-4 w-4" strokeWidth={1.9} />
                  <span className="hidden max-w-[120px] truncate sm:inline">{customer.name}</span>
                </Link>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                aria-label="Tài khoản"
                className="flex h-9 min-w-[36px] shrink-0 items-center justify-center gap-1.5 rounded-btn bg-rimuru-500 px-2 text-white hover:bg-rimuru-600 sm:px-2.5"
              >
                <User className="h-4 w-4" strokeWidth={1.9} />
                <span className="hidden sm:inline">Đăng nhập</span>
              </button>
            )}
          </div>
        </div>

        {mobileSearchOpen && (
          <div className="border-t border-rimuru-200 px-2.5 pb-2.5 pt-2 md:hidden dark:border-rimuru-800">
            <div className="relative">
              <div className="flex items-center gap-2 rounded-btn border border-rimuru-300 bg-rimuru-50 px-2.5 py-1.5 focus-within:border-rimuru-500 focus-within:bg-white dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:focus-within:bg-rimuru-900">
                <Search className="h-4 w-4 shrink-0 opacity-65" strokeWidth={1.9} />
                <input
                  ref={mobileSearchInputRef}
                  type="search"
                  value={topSearch}
                  onChange={(e) => setTopSearch(e.target.value)}
                  placeholder="Tìm truyện, tác giả, thể loại..."
                  className="w-full bg-transparent text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => { setTopSearch(''); setMobileSearchOpen(false); }}
                  aria-label="Đóng tìm kiếm"
                  className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
              {searchQuery && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-72 space-y-1 overflow-y-auto rounded-[12px] border border-rimuru-200 bg-white p-2 shadow-xl dark:border-rimuru-700 dark:bg-rimuru-900">
                  {quickSearchHits.length === 0 ? (
                    <div className="p-3 text-center text-xs opacity-70">Không tìm thấy truyện phù hợp.</div>
                  ) : (
                    quickSearchHits.map((s) => (
                      <Link
                        key={s.id}
                        to={`/story/${s.id}`}
                        onClick={() => { setTopSearch(''); setMobileSearchOpen(false); }}
                        className="flex items-center gap-2.5 rounded-btn p-1.5 text-xs hover:bg-rimuru-100/80 dark:hover:bg-rimuru-800/80"
                      >
                        <div className="h-10 w-8 shrink-0 overflow-hidden rounded-tag bg-rimuru-100 dark:bg-rimuru-800">
                          {s.cover && <img src={s.cover} alt={s.title} className="h-full w-full object-cover" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold">{s.title}</div>
                          <div className="truncate text-[10px] opacity-70">
                            {canSeeAuthor(s.author, stories, userAccess) ? s.author : 'Tác giả chưa mở khóa'} · {s.chaptersCount} chương
                          </div>
                        </div>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <div className="w-full border-b border-rimuru-200 bg-rimuru-100/70 px-2.5 py-1 text-[11px] sm:px-5 sm:py-1.5 sm:text-xs lg:px-8 dark:border-rimuru-700 dark:bg-rimuru-900">
        <div className="flex w-full items-center gap-2">
          <span className="shrink-0 rounded-tag bg-rimuru-600 px-1.5 py-0.5 text-[9px] font-bold text-white sm:px-2 sm:text-[10px]">THÔNG BÁO</span>
          <div className="meow-marquee-wrap flex-1 overflow-hidden">
            <div className="meow-marquee font-medium opacity-90">
              {noticeItems.map((txt, idx) => (
                <span key={idx}>{txt}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function SideMenu({ open, onClose, onOpenRanking, onOpenAuth, onOpenCheckin, onOpenGame, onOpenWebSettings, pwaPrompt, pwaInstalled, onInstallPwa, stories = [], tags = [], headerLogo = '', assetsReady = true }) {
  const { customer, balance, logout } = useAuth();
  const navigate = useNavigate();
  const [genreOpen, setGenreOpen] = useState(false);
  const [authorOpen, setAuthorOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [menuAccess, setMenuAccess] = useState(null);

  useEffect(() => {
    if (!open) {
      setConfirmLogout(false);
      return;
    }
    if (!customer?.id) return;
    fetchCustomerAccess(customer.id).then((acc) => setMenuAccess(acc)).catch(() => {});
  }, [open, customer?.id]);

  const unlockedAuthors = [...new Set(
    stories
      .map((s) => s.author)
      .filter((a) => a && canSeeAuthor(a, stories, menuAccess))
  )];

  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : '';
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [open]);

  const go = (path) => {
    navigate(path);
    onClose();
  };

  const goRandomStory = () => {
    if (stories.length > 0) {
      const pick = stories[Math.floor(Math.random() * stories.length)];
      go(`/story/${pick.id}`);
    } else {
      go('/');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[60] transition-opacity duration-300 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div className="fixed inset-0 bg-black/40" onClick={onClose} />
      <aside
        className={`relative z-10 flex h-full w-72 flex-col border-r border-rimuru-200 bg-white transition-transform duration-300 ease-out dark:border-rimuru-800 dark:bg-rimuru-900 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-rimuru-200 px-4 py-3 dark:border-rimuru-800">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-100/70 dark:border-rimuru-800 dark:bg-rimuru-800">
              {(assetsReady || headerLogo) && (
                <img src={headerLogo || DEFAULT_SITE_LOGO} alt="Mini Meow" className="h-full w-full object-cover" />
              )}
            </div>
            <strong className="text-sm text-rimuru-600 dark:text-rimuru-400">MINI MEOW</strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-btn border border-rimuru-200 p-1.5 hover:bg-rimuru-100 dark:border-rimuru-800 dark:hover:bg-rimuru-800"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-3 py-3 text-xs font-semibold">
          <div className="mb-2 flex items-center justify-between rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/50">
            <span>Số dư ví</span>
            <strong className="text-rimuru-600 dark:text-rimuru-400">{balance.toLocaleString('vi-VN')}đ</strong>
          </div>

          <button type="button" onClick={() => go('/')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Home className="h-4 w-4" strokeWidth={1.9} />
            <span>Trang chủ</span>
          </button>
          <button type="button" onClick={() => go('/?new=1')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Star className="h-4 w-4" strokeWidth={1.9} />
            <span>Truyện mới</span>
          </button>
          <button type="button" onClick={() => { onClose(); onOpenRanking(); }} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Trophy className="h-4 w-4" strokeWidth={1.9} />
            <span>Xếp hạng truyện</span>
          </button>

          <div className="border-b border-rimuru-200 pb-1 pt-3 text-[10px] tracking-wider text-rimuru-500 dark:border-rimuru-800">TIỆN ÍCH</div>
          <button type="button" onClick={() => setGenreOpen((v) => !v)} className="flex w-full items-center justify-between rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <span className="flex items-center gap-2.5">
              <LayoutGrid className="h-4 w-4" strokeWidth={1.9} />
              Thể loại
            </span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${genreOpen ? 'rotate-180' : ''}`} />
          </button>
          {genreOpen && (
            <div className="grid grid-cols-2 gap-1 pl-6 pr-2 pb-1">
              {(tags.length ? tags : DEMO_GENRES).slice(0, 12).map((g) => (
                <button key={g} type="button" onClick={() => go(`/browse?tag=${encodeURIComponent(g)}`)} className="truncate rounded-tag border border-rimuru-200 px-2 py-1 text-left text-[11px] hover:bg-rimuru-100 dark:border-rimuru-800 dark:hover:bg-rimuru-800">
                  {g}
                </button>
              ))}
            </div>
          )}

          <button type="button" onClick={() => setAuthorOpen((v) => !v)} className="flex w-full items-center justify-between rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <span className="flex items-center gap-2.5">
              <PenLine className="h-4 w-4" strokeWidth={1.9} />
              Tác giả
            </span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${authorOpen ? 'rotate-180' : ''}`} />
          </button>
          {authorOpen && (
            <div className="flex flex-col gap-1 pl-6 pr-2 pb-1">
              {unlockedAuthors.length === 0 ? (
                <div className="px-2 py-1 text-[11px] opacity-65">Mua truyện để mở khóa tác giả</div>
              ) : (
                unlockedAuthors.map((a) => (
                  <button key={a} type="button" onClick={() => go(`/browse?author=${encodeURIComponent(a)}`)} className="rounded-tag border border-rimuru-200 px-2 py-1 text-left text-[11px] hover:bg-rimuru-100 dark:border-rimuru-800 dark:hover:bg-rimuru-800">
                    {a}
                  </button>
                ))
              )}
            </div>
          )}

          <button type="button" onClick={() => { onClose(); onOpenCheckin(); }} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Calendar className="h-4 w-4" strokeWidth={1.9} />
            <span>Góc quà Meow</span>
          </button>
          <button type="button" onClick={() => { onClose(); onOpenGame?.(); }} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Gamepad2 className="h-4 w-4" strokeWidth={1.9} />
            <span>Game</span>
          </button>

          <div className="border-b border-rimuru-200 pb-1 pt-3 text-[10px] tracking-wider text-rimuru-500 dark:border-rimuru-800">TRUYỆN</div>
          <button type="button" onClick={() => go('/browse')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <LayoutGrid className="h-4 w-4" strokeWidth={1.9} />
            <span>Tủ truyện</span>
          </button>
          <button type="button" onClick={goRandomStory} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Shuffle className="h-4 w-4" strokeWidth={1.9} />
            <span>Truyện ngẫu nhiên</span>
          </button>
          <button type="button" onClick={() => go('/wallet?tab=bought')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <ShoppingBag className="h-4 w-4" strokeWidth={1.9} />
            <span>Truyện đã mua</span>
          </button>
          <button type="button" onClick={() => go('/?tab=personal')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Bookmark className="h-4 w-4" strokeWidth={1.9} />
            <span>Truyện theo dõi</span>
          </button>

          <div className="border-b border-rimuru-200 pb-1 pt-3 text-[10px] tracking-wider text-rimuru-500 dark:border-rimuru-800">VÍ</div>
          <button type="button" onClick={() => go('/wallet?tab=topup')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <PlusCircle className="h-4 w-4" strokeWidth={1.9} />
            <span>Nạp tiền</span>
          </button>
          <button type="button" onClick={() => go('/wallet?tab=voucher')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Ticket className="h-4 w-4" strokeWidth={1.9} />
            <span>Nạp voucher</span>
          </button>
          <button type="button" onClick={() => go('/wallet?tab=points')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Star className="h-4 w-4" strokeWidth={1.9} />
            <span>Điểm tích</span>
          </button>
          <button type="button" onClick={() => go('/wallet?tab=history')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <FileText className="h-4 w-4" strokeWidth={1.9} />
            <span>Sao kê</span>
          </button>

          <div className="border-b border-rimuru-200 pb-1 pt-3 text-[10px] tracking-wider text-rimuru-500 dark:border-rimuru-800">CÁ NHÂN</div>
          <button type="button" onClick={() => { if (customer) go('/profile'); else { onClose(); onOpenAuth(); } }} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <User className="h-4 w-4" strokeWidth={1.9} />
            <span>Trang cá nhân</span>
          </button>
          <button type="button" onClick={() => { onClose(); onOpenWebSettings(); }} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Settings className="h-4 w-4" strokeWidth={1.9} />
            <span>Cài đặt web</span>
          </button>
          {pwaPrompt && !pwaInstalled && (
            <button
              type="button"
              onClick={() => { onInstallPwa?.(); onClose(); }}
              className="flex w-full items-center gap-2.5 rounded-btn bg-rimuru-50 px-3 py-2 text-rimuru-700 hover:bg-rimuru-100 dark:bg-rimuru-800/60 dark:text-rimuru-200 dark:hover:bg-rimuru-800"
            >
              <Download className="h-4 w-4" strokeWidth={1.9} />
              <span>Cài ứng dụng</span>
            </button>
          )}
          {menuAccess?.isEditor && (
            <button type="button" onClick={() => go('/editor')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 text-rimuru-600 hover:bg-rimuru-100 dark:text-rimuru-300 dark:hover:bg-rimuru-800">
              <PenLine className="h-4 w-4" strokeWidth={1.9} />
              <span>Đăng & Sửa truyện</span>
            </button>
          )}
          <button type="button" onClick={() => go('/admin')} className="flex w-full items-center gap-2.5 rounded-btn px-3 py-2 hover:bg-rimuru-100 dark:hover:bg-rimuru-800">
            <Lock className="h-4 w-4" strokeWidth={1.9} />
            <span>Quản trị</span>
          </button>
        </div>

        {customer && (
          <div className="shrink-0 border-t border-rimuru-200 p-3 text-xs dark:border-rimuru-800">
            {confirmLogout ? (
              <div className="space-y-2 rounded-btn border border-rose-300 bg-rose-50 p-2.5 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                <div className="font-bold">Xác nhận đăng xuất</div>
                <p className="text-[11px] opacity-90">
                  Bạn có chắc muốn đăng xuất khỏi tài khoản <b>{customer.name}</b> không?
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmLogout(false)}
                    className="rounded-btn border border-rimuru-200 bg-white py-1.5 font-semibold text-rimuru-800 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmLogout(false);
                      logout();
                      onClose();
                    }}
                    className="rounded-btn bg-rose-600 py-1.5 font-bold text-white hover:bg-rose-700"
                  >
                    Đăng xuất
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                className="flex w-full items-center justify-center gap-2 rounded-btn border border-rose-300 bg-rose-50 py-2 font-bold text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.9} />
                <span>Đăng xuất</span>
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

function AuthModal({ open, onClose, onOpenGame, stories = [], loginLogo = '', assetsReady = true }) {
  const { customer, balance, loginWithId, loginWithGoogle, registerCustomer, updateProfile, changeIdentity, logout } = useAuth();
  const [mode, setMode] = useState('login');
  const [identity, setIdentity] = useState('');
  const [cid, setCid] = useState('');
  const [regName, setRegName] = useState('');
  const [regId, setRegId] = useState('');
  const [regAvatarIdx, setRegAvatarIdx] = useState(0);
  const [regCustomAvatar, setRegCustomAvatar] = useState('');
  const [createdAccount, setCreatedAccount] = useState(null);
  const [copiedCard, setCopiedCard] = useState({ name: false, id: false });
  const [editName, setEditName] = useState('');
  const [editNewId, setEditNewId] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [showIdentityBox, setShowIdentityBox] = useState(false);
  const [profileTab, setProfileTab] = useState('reading');
  const [profileAccess, setProfileAccess] = useState({ readingHistory: {}, books: {}, follows: {}, purchases: {} });
  const [err, setErr] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [revealId, setRevealId] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [showInputId, setShowInputId] = useState(false);
  const [tsToken, setTsToken] = useState('');
  const [tsReset, setTsReset] = useState(0);
  const turnstileCfg = useTurnstileConfig();

  const DB =
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';

  useEffect(() => {
    if (!open || !customer?.id) return;
    setEditName(customer.name || '');
    setEditNewId(customer.id || '');
    setEditEmail(customer.mail || '');
    setShowIdentityBox(false);
    setErr('');
    setInfoMsg('');
    fetchCustomerAccess(customer.id).then((acc) => setProfileAccess(acc)).catch(() => {});
  }, [open, customer?.id, customer?.name, customer?.mail]);

  const handleLogin = async () => {
    if (turnstileCfg.enabled && !tsToken) {
      setErr('Vui lòng hoàn thành xác minh chống bot trước khi đăng nhập.');
      return;
    }
    setErr('');
    setBusy(true);
    try {
      await loginWithId(identity, cid, tsToken);
      onClose();
    } catch (e) {
      setErr(e.message || 'Đăng nhập thất bại');
      setTsReset((r) => r + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErr('');
    setBusy(true);
    try {
      const user = await loginWithGoogle();
      if (user) onClose();
    } catch (e) {
      setErr(e.message || 'Đăng nhập Google thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleRegAvatarFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setErr('');
    try {
      const webp = await compressImageToWebp(file, 320, 0.8);
      setRegCustomAvatar(webp);
    } catch {
      setErr('Không xử lý được ảnh đại diện.');
    }
  };

  const handleRegister = async () => {
    if (turnstileCfg.enabled && !tsToken) {
      setErr('Vui lòng hoàn thành xác minh chống bot trước khi tạo tài khoản.');
      return;
    }
    setErr('');
    setBusy(true);
    try {
      const chosenAvatar = regCustomAvatar || AVATAR_PRESETS[regAvatarIdx] || '';
      const created = await registerCustomer({
        name: regName,
        id: regId,
        profileAvatar: chosenAvatar,
        turnstileToken: tsToken,
      });
      setCreatedAccount({ name: created.name, id: created.id });
      setCopiedCard({ name: false, id: false });
      setRegName('');
      setRegId('');
      setRegCustomAvatar('');
    } catch (e) {
      setErr(e.message || 'Đăng ký thất bại');
      setTsReset((r) => r + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveIdentity = async () => {
    if (!editName.trim()) return;
    setErr('');
    setInfoMsg('');
    setBusy(true);
    try {
      await changeIdentity({
        newName: editName.trim(),
        newId: editNewId.trim(),
        newMail: editEmail.trim(),
      });
      setInfoMsg('Đã cập nhật thông tin tài khoản!');
      setShowIdentityBox(false);
    } catch (e) {
      setErr(e.message || 'Cập nhật thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setBusy(true);
    setErr('');
    setInfoMsg('');
    try {
      const webp = await compressImageToWebp(file, 320, 0.8);
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: 'customers',
        itemId: 'avatar',
        customerId: customer?.id,
      });
      await updateProfile({ profileAvatar: savedUrl });
      setInfoMsg('Đã cập nhật ảnh đại diện!');
    } catch (ex) {
      setErr(ex.message || 'Không đổi được ảnh đại diện');
    } finally {
      setBusy(false);
    }
  };

  const handleClearReading = async () => {
    if (!customer?.id) return;
    await workerApi.clearReadingHistory(customer.id).catch(() => {});
    setProfileAccess((p) => ({ ...p, readingHistory: {} }));
    setInfoMsg('Đã xóa danh sách chương đang đọc.');
  };

  const readingItems = Object.values(profileAccess.readingHistory || {})
    .filter((x) => x && x.storyId && x.chapterId)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .slice(0, 12);
  const storyLookup = Object.fromEntries((stories || []).map((s) => [s.id, s]));
  const boughtIdsMap = { ...(profileAccess.books || {}) };
  Object.values(profileAccess.purchases || {}).forEach((p) => {
    if (p?.storyId) boughtIdsMap[p.storyId] = true;
  });
  const boughtStories = Object.keys(boughtIdsMap)
    .filter((sid) => boughtIdsMap[sid])
    .map((sid) => storyLookup[sid] || { id: sid, title: sid, cover: '' });
  const followedStories = Object.keys(profileAccess.follows || {})
    .filter((sid) => profileAccess.follows[sid])
    .map((sid) => storyLookup[sid] || { id: sid, title: sid, cover: '' });
  const boughtCount = boughtStories.length;
  const followCount = followedStories.length;
  const isGoogleAccount = String(customer?.authProvider || '').toLowerCase() === 'google';
  const hasLinkedMail = Boolean(customer?.mail);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 transition-opacity duration-200 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      onClick={onClose}
    >
      <div
        className={`max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-card border border-rimuru-200 bg-white p-5 transition-all duration-200 dark:border-rimuru-800 dark:bg-rimuru-900 ${
          open ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {!customer && !createdAccount && (assetsReady || loginLogo) && (
              <img
                src={loginLogo || DEFAULT_SITE_LOGO}
                alt="Mini Meow"
                className="h-7 w-7 rounded-btn border border-rimuru-200 object-cover dark:border-rimuru-700"
              />
            )}
            <strong className="text-base text-rimuru-600 dark:text-rimuru-400">
              {createdAccount ? '🎉 Tạo tài khoản thành công' : customer ? 'Trang cá nhân' : 'MINI MEOW'}
            </strong>
          </div>
          {!createdAccount && (
            <button type="button" onClick={onClose} className="rounded-btn border border-rimuru-200 px-2 py-0.5 text-xs dark:border-rimuru-800">Đóng</button>
          )}
        </div>

        {createdAccount ? (
          <div className="mt-4 space-y-3 text-xs">
            <p className="opacity-85">
              Lưu lại thông tin tài khoản Meow của bạn nha. Hãy bấm <strong>Copy đủ 2 mục</strong> rồi mới tiếp tục ♡
            </p>
            {[
              { key: 'name', label: 'Tên hiển thị', val: createdAccount.name },
              { key: 'id', label: 'ID đăng nhập', val: createdAccount.id },
            ].map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-rimuru-50 p-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/50">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase opacity-65">{row.label}</div>
                  <div className="truncate font-extrabold text-rimuru-700 dark:text-rimuru-200">{row.val}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(String(row.val || '')).catch(() => {});
                    setCopiedCard((prev) => ({ ...prev, [row.key]: true }));
                  }}
                  className={`shrink-0 rounded-btn px-3 py-1.5 text-[11px] font-bold ${
                    copiedCard[row.key]
                      ? 'bg-emerald-500 text-white'
                      : 'border border-rimuru-300 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                  }`}
                >
                  {copiedCard[row.key] ? '✓ Đã copy' : '📋 Copy'}
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={!copiedCard.name || !copiedCard.id}
              onClick={() => {
                setCreatedAccount(null);
                onClose();
              }}
              className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-45"
            >
              🐾 Đã lưu đủ — Tiếp tục vào Meow
            </button>
          </div>
        ) : customer ? (
          <div className="mt-4 space-y-3 text-xs">
            <div className="flex items-center gap-3 rounded-btn border border-rimuru-200 bg-rimuru-50 p-3 dark:border-rimuru-800 dark:bg-rimuru-800/50">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-rimuru-300 bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-800">
                {customer.profileAvatar && <img src={customer.profileAvatar} alt={customer.name} className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="truncate font-bold">{customer.name}</div>
                <div className="flex items-center gap-1.5 opacity-80">
                  <span
                    className="cursor-pointer truncate select-none"
                    title="Chĩa chuột hoặc chạm để xem ID"
                    onMouseEnter={() => setRevealId(true)}
                    onMouseLeave={() => setRevealId(false)}
                    onClick={() => setRevealId((v) => !v)}
                  >
                    ID: {revealId ? customer.id : '•'.repeat(Math.min(12, Math.max(6, customer.id.length)))}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(customer.id).catch(() => {});
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 1200);
                    }}
                    className="shrink-0 rounded border border-rimuru-300 px-1.5 py-0.5 text-[10px] dark:border-rimuru-700"
                  >
                    {copiedId ? 'Đã chép' : 'Copy'}
                  </button>
                </div>
                <label className="inline-block cursor-pointer text-[11px] font-semibold text-rimuru-600 underline dark:text-rimuru-400">
                  Đổi ảnh đại diện
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-btn border border-rimuru-200 p-2 dark:border-rimuru-800">
                <div className="opacity-70">Số dư</div>
                <strong className="text-rimuru-600 dark:text-rimuru-400">{balance.toLocaleString('vi-VN')}đ</strong>
              </div>
              <button
                type="button"
                onClick={() => setProfileTab('bought')}
                className={`rounded-btn border p-2 transition ${profileTab === 'bought' ? 'border-rimuru-500 bg-rimuru-50 dark:bg-rimuru-800/70' : 'border-rimuru-200 dark:border-rimuru-800'}`}
              >
                <div className="opacity-70">Full bộ</div>
                <strong>{boughtCount}</strong>
              </button>
              <button
                type="button"
                onClick={() => setProfileTab('follows')}
                className={`rounded-btn border p-2 transition ${profileTab === 'follows' ? 'border-rimuru-500 bg-rimuru-50 dark:bg-rimuru-800/70' : 'border-rimuru-200 dark:border-rimuru-800'}`}
              >
                <div className="opacity-70">Theo dõi</div>
                <strong>{followCount}</strong>
              </button>
            </div>

            <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/35">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-rimuru-700 dark:text-rimuru-200">
                  {hasLinkedMail ? `Gmail: ${customer.mail}` : 'Thông tin cá nhân'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowIdentityBox((v) => !v)}
                  className="rounded border border-rimuru-300 bg-white px-2 py-0.5 text-[11px] font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                >
                  {showIdentityBox ? 'Đóng' : 'Đổi tên / ID / Gmail'}
                </button>
              </div>
              {showIdentityBox && (
                <div className="mt-2.5 space-y-2 border-t border-rimuru-200 pt-2.5 dark:border-rimuru-800">
                  <div>
                    <div className="mb-0.5 text-[10px] font-bold opacity-75">Tên hiển thị</div>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      maxLength={45}
                      className="w-full rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none dark:border-rimuru-700 dark:bg-rimuru-900"
                    />
                  </div>
                  <div>
                    <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold opacity-75">
                      <span>ID tài khoản</span>
                      {(isGoogleAccount || hasLinkedMail) && <span>🔒 Cố định</span>}
                    </div>
                    <input
                      value={editNewId}
                      disabled={isGoogleAccount || hasLinkedMail}
                      onChange={(e) => setEditNewId(e.target.value)}
                      maxLength={60}
                      className="w-full rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none disabled:opacity-60 dark:border-rimuru-700 dark:bg-rimuru-900"
                    />
                  </div>
                  <div>
                    <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold opacity-75">
                      <span>Gmail liên kết</span>
                      {(isGoogleAccount || hasLinkedMail) && <span>🔒 Đã liên kết</span>}
                    </div>
                    <input
                      type="email"
                      value={editEmail}
                      disabled={isGoogleAccount || hasLinkedMail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="Nhập Gmail để liên kết..."
                      maxLength={160}
                      className="w-full rounded-btn border border-rimuru-200 bg-white px-2.5 py-1.5 outline-none disabled:opacity-60 dark:border-rimuru-700 dark:bg-rimuru-900"
                    />
                  </div>
                  <p className="text-[10px] leading-snug opacity-70">
                    {isGoogleAccount
                      ? 'Tài khoản Google giữ cố định ID & Gmail, vẫn có thể đổi tên hiển thị.'
                      : hasLinkedMail
                      ? 'Tài khoản đã gắn Gmail nên ID & Gmail được giữ nguyên để bảo vệ tài khoản.'
                      : 'Đổi ID sẽ tự chuyển toàn bộ số dư ví, truyện đã mua, theo dõi và lịch sử đọc sang ID mới.'}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveIdentity}
                    className="w-full rounded-btn bg-rimuru-500 py-1.5 font-bold text-white disabled:opacity-50"
                  >
                    {busy ? 'Đang cập nhật...' : 'Lưu thay đổi'}
                  </button>
                </div>
              )}
            </div>

            {err && <div className="rounded-btn bg-red-50 px-3 py-1.5 font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-300">{err}</div>}
            {infoMsg && <div className="rounded-btn bg-rimuru-100 px-3 py-1.5 font-semibold dark:bg-rimuru-800">{infoMsg}</div>}

            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1 text-[11px] font-bold">
                {[
                  { id: 'reading', label: `Đang đọc (${readingItems.length})` },
                  { id: 'bought', label: `Đã mua (${boughtCount})` },
                  { id: 'follows', label: `Theo dõi (${followCount})` },
                ].map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setProfileTab(pt.id)}
                    className={`rounded-btn border py-1.5 ${
                      profileTab === pt.id
                        ? 'border-rimuru-500 bg-rimuru-500 text-white'
                        : 'border-rimuru-200 bg-rimuru-50 dark:border-rimuru-800 dark:bg-rimuru-800/50'
                    }`}
                  >
                    {pt.label}
                  </button>
                ))}
              </div>

              {profileTab === 'reading' && (
                <>
                  {readingItems.length > 0 && (
                    <div className="flex justify-end">
                      <button type="button" onClick={handleClearReading} className="text-[11px] font-semibold text-rose-500 hover:underline">
                        Xóa danh sách
                      </button>
                    </div>
                  )}
                  <div className="max-h-40 space-y-1 overflow-y-auto pb-1.5">
                    {readingItems.length === 0 ? (
                      <div className="opacity-70">Chưa có lịch sử đọc gần đây.</div>
                    ) : (
                      readingItems.map((r) => (
                        <Link
                          key={`${r.storyId}_${r.chapterId}`}
                          to={`/read/${r.storyId}/${r.chapterId}`}
                          onClick={onClose}
                          className="flex items-center justify-between rounded-btn border border-rimuru-200 px-2.5 py-1.5 hover:border-rimuru-500 dark:border-rimuru-800"
                        >
                          <span className="truncate pr-2 font-semibold">{r.storyTitle}</span>
                          <span className="shrink-0 text-[10px] opacity-75">{r.chapterTitle}</span>
                        </Link>
                      ))
                    )}
                  </div>
                </>
              )}

              {profileTab === 'bought' && (
                <div className="max-h-40 space-y-1 overflow-y-auto pb-1.5">
                  {boughtStories.length === 0 ? (
                    <div className="opacity-70">Bạn chưa mua truyện nào.</div>
                  ) : (
                    boughtStories.map((s) => (
                      <Link
                        key={s.id}
                        to={`/story/${s.id}`}
                        onClick={onClose}
                        className="flex items-center gap-2 rounded-btn border border-rimuru-200 px-2.5 py-1.5 hover:border-rimuru-500 dark:border-rimuru-800"
                      >
                        {s.cover && <img src={s.cover} alt={s.title} className="h-7 w-5 shrink-0 rounded object-cover" />}
                        <span className="truncate font-semibold">{s.title}</span>
                      </Link>
                    ))
                  )}
                </div>
              )}

              {profileTab === 'follows' && (
                <div className="max-h-40 space-y-1 overflow-y-auto pb-1.5">
                  {followedStories.length === 0 ? (
                    <div className="opacity-70">Bạn chưa theo dõi truyện nào.</div>
                  ) : (
                    followedStories.map((s) => (
                      <Link
                        key={s.id}
                        to={`/story/${s.id}`}
                        onClick={onClose}
                        className="flex items-center gap-2 rounded-btn border border-rimuru-200 px-2.5 py-1.5 hover:border-rimuru-500 dark:border-rimuru-800"
                      >
                        {s.cover && <img src={s.cover} alt={s.title} className="h-7 w-5 shrink-0 rounded object-cover" />}
                        <span className="truncate font-semibold">{s.title}</span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGame?.();
              }}
              className="flex w-full items-center justify-between rounded-btn border border-dashed border-rimuru-300 bg-rimuru-50/80 px-3 py-2 font-bold text-rimuru-700 hover:border-rimuru-500 hover:bg-rimuru-100/70 dark:border-rimuru-700 dark:bg-rimuru-800/50 dark:text-rimuru-200"
            >
              <span>🎮 Góc game Meow (Rắn · Né bom · Tìm hình)</span>
              <span>Chơi ↗</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <Link to="/wallet" onClick={onClose} className="rounded-btn border border-rimuru-300 bg-rimuru-50 py-2 text-center font-semibold dark:border-rimuru-700 dark:bg-rimuru-800">
                Ví của tôi
              </Link>
              <button type="button" onClick={() => { logout(); onClose(); }} className="rounded-btn border border-rimuru-200 py-2 font-semibold hover:border-rimuru-500 dark:border-rimuru-800">
                Đăng xuất
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-semibold">
              <button type="button" onClick={() => { setMode('login'); setErr(''); setTsReset((r) => r + 1); }} className={`rounded-btn py-2 ${mode === 'login' ? 'bg-rimuru-500 text-white' : 'border border-rimuru-200 dark:border-rimuru-800'}`}>Đăng nhập</button>
              <button type="button" onClick={() => { setMode('register'); setErr(''); setTsReset((r) => r + 1); }} className={`rounded-btn py-2 ${mode === 'register' ? 'bg-rimuru-500 text-white' : 'border border-rimuru-200 dark:border-rimuru-800'}`}>Đăng ký</button>
            </div>
            {err && <div className="mt-2.5 rounded-btn bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-300">{err}</div>}
            {mode === 'login' ? (
              <div className="mt-3 space-y-2.5 text-xs">
                <input value={identity} onChange={(e) => setIdentity(e.target.value)} placeholder="Tên hoặc Gmail đã đăng ký..." className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50" />
                <div className="flex gap-1.5">
                  <input
                    type={showInputId ? 'text' : 'password'}
                    value={cid}
                    onChange={(e) => setCid(e.target.value)}
                    placeholder="ID khách của bạn..."
                    className="min-w-0 flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowInputId((v) => !v)}
                    className="shrink-0 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 text-[11px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-800/50"
                  >
                    {showInputId ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
                {open && <TurnstileBox onToken={setTsToken} resetKey={tsReset} className="pt-1" />}
                <button type="button" disabled={busy || (turnstileCfg.enabled && !tsToken)} onClick={handleLogin} className="w-full rounded-btn bg-rimuru-500 py-2 font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50">
                  {busy ? 'Đang kiểm tra...' : 'Đăng nhập'}
                </button>
                <button type="button" disabled={busy} onClick={handleGoogleLogin} className="w-full rounded-btn border border-rimuru-300 bg-rimuru-50 py-2 font-semibold hover:border-rimuru-500 disabled:opacity-50 dark:border-rimuru-700 dark:bg-rimuru-800">
                  Tiếp tục với Google
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2.5 text-center dark:border-rimuru-800 dark:bg-rimuru-800/40">
                  <div className="mb-1.5 text-[11px] font-bold opacity-80">Chọn nhân vật hoặc tải ảnh đại diện</div>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRegCustomAvatar('');
                        setRegAvatarIdx((i) => (i - 1 + AVATAR_PRESETS.length) % AVATAR_PRESETS.length);
                      }}
                      className="grid h-8 w-8 place-items-center rounded-btn border border-rimuru-200 bg-white font-bold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                    >
                      ‹
                    </button>
                    <img
                      src={regCustomAvatar || AVATAR_PRESETS[regAvatarIdx]}
                      alt="Ảnh đại diện đã chọn"
                      className="h-16 w-16 rounded-2xl border-2 border-rimuru-300 object-cover shadow-sm dark:border-rimuru-600"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setRegCustomAvatar('');
                        setRegAvatarIdx((i) => (i + 1) % AVATAR_PRESETS.length);
                      }}
                      className="grid h-8 w-8 place-items-center rounded-btn border border-rimuru-200 bg-white font-bold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                    >
                      ›
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-center gap-2 text-[10px]">
                    <span className="opacity-70">{regCustomAvatar ? 'Ảnh tùy chọn' : `Nhân vật ${regAvatarIdx + 1}/${AVATAR_PRESETS.length}`}</span>
                    <label className="cursor-pointer font-bold text-rimuru-600 underline dark:text-rimuru-300">
                      Tải ảnh từ máy
                      <input type="file" accept="image/*" onChange={handleRegAvatarFile} className="hidden" />
                    </label>
                    {regCustomAvatar && (
                      <button type="button" onClick={() => setRegCustomAvatar('')} className="font-semibold text-rose-500">
                        Bỏ ảnh
                      </button>
                    )}
                  </div>
                </div>

                <input value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Tên hiển thị của bạn (>= 2 ký tự)" className="w-full rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50" />
                <div className="flex gap-1.5">
                  <input
                    type={showInputId ? 'text' : 'password'}
                    value={regId}
                    onChange={(e) => setRegId(e.target.value)}
                    placeholder="ID tự chọn (>= 8 ký tự, HOA + thường + số + ký tự đặc biệt)"
                    className="min-w-0 flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50 px-3 py-2 outline-none dark:border-rimuru-800 dark:bg-rimuru-800/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowInputId((v) => !v)}
                    className="shrink-0 rounded-btn border border-rimuru-200 bg-rimuru-50 px-2.5 text-[11px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-800/50"
                  >
                    {showInputId ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
                <p className="text-[10px] leading-snug opacity-70">
                  Ví dụ ID hợp lệ: <b>Meow@1234</b> (tối thiểu 8 ký tự, có chữ hoa, thường, số và ký tự đặc biệt; không dấu cách).
                </p>
                {open && <TurnstileBox onToken={setTsToken} resetKey={tsReset} className="pt-1" />}
                <button type="button" disabled={busy || (turnstileCfg.enabled && !tsToken)} onClick={handleRegister} className="w-full rounded-btn bg-rimuru-500 py-2 font-semibold text-white hover:bg-rimuru-600 disabled:opacity-50">
                  {busy ? 'Đang tạo...' : 'Tạo tài khoản'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const CHECKIN_ICON_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh3ZGK26Sbv_23_fiCrdUEY50GrAbaX3Ut775ygxZt1i895EIBqUytESOhRRaqcaslJiL7sQHmcyzbx0LO_apRwVGmhJhvKYMLMVKlcIfkyjtLcDq6pMKmQWorqavEh0FSdnW9_LUWcfUtE6ROsP0HnaWhfbS_1ovWW1erdW4TksGfH3oFb9WVLKtH2BEbg/s500/1000023295.png';
const CHECKIN_STAMP_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh4gbcpJZZX62U20tR1Ppju9Thz1sLYHQY8NR0s-qym9PmbvabVKQxbBGYhd9ey6u1U1CZjz78s_OGbt1ADx5LLtTq0nKHXdMrav9OAgMrrrh5NxSigF-u_e3fAj9JVSd5uINNBY6dIp8do3-TzSihJ6iyNEfjTGI56Oca4YLgh8hXIMAJOp-lrNy-v2bE5/s500/8077.png';

function getVnCheckinToday() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const dow = now.getUTCDay();
  const slot = dow === 0 ? 7 : dow;
  const mon = new Date(now);
  mon.setUTCDate(now.getUTCDate() - (slot - 1));
  const weekKey = `${mon.getUTCFullYear()}-${String(mon.getUTCMonth() + 1).padStart(2, '0')}-${String(mon.getUTCDate()).padStart(2, '0')}`;
  return { today: `${y}-${m}-${d}`, slot, weekKey };
}

function BackToTopButton() {
  const location = useLocation();
  const [showTop, setShowTop] = useState(false);
  const [showBottom, setShowBottom] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const docH = document.documentElement.scrollHeight;
      const winH = window.innerHeight;
      setShowTop(y > 240);
      setShowBottom(docH - winH > 260 && y + winH < docH - 140);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      ro = new ResizeObserver(onScroll);
      ro.observe(document.body);
    }
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      ro?.disconnect();
    };
  }, [location.pathname]);

  const posClass = 'bottom-[calc(0.75rem+env(safe-area-inset-bottom))] right-3 sm:bottom-4 sm:right-4';

  const btnCls =
    'grid h-9 w-9 place-items-center rounded-full border border-rimuru-200 bg-white/95 text-rimuru-600 shadow-md backdrop-blur transition-all duration-200 hover:border-rimuru-500 hover:bg-rimuru-500 hover:text-white sm:h-10 sm:w-10 dark:border-rimuru-800 dark:bg-rimuru-900/95 dark:text-rimuru-300';

  return (
    <div className={`fixed ${posClass} z-30 flex flex-col gap-1.5`}>
      <button
        type="button"
        aria-label="Lên đầu trang"
        title="Lên đầu trang"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        className={`${btnCls} ${
          showTop ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
        }`}
      >
        <ChevronUp className="h-4 w-4" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Xuống cuối trang"
        title="Xuống cuối trang"
        onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
        className={`${btnCls} ${
          showBottom ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
        }`}
      >
        <ChevronDown className="h-4 w-4" strokeWidth={2} />
      </button>
    </div>
  );
}

function CheckinModal({ open, onClose, onClaimed }) {
  const { customer, refreshWallet } = useAuth();
  const [record, setRecord] = useState({ count: 0, lastDate: '', days: {} });
  const [serverToday, setServerToday] = useState('');
  const [rewards, setRewards] = useState({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 10, 7: 50 });
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setMsg('');
    setLoadingStatus(true);
    workerApi
      .checkinStatus(customer?.id)
      .then((res) => {
        if (!active) return;
        if (res?.today) setServerToday(String(res.today));
        if (res?.rewards && typeof res.rewards === 'object') {
          setRewards({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 10, 7: 50, ...res.rewards });
        }
        if (customer?.id) {
          const data = res?.record;
          const vnToday = String(res?.today || getVnCheckinToday().today);
          if (data && typeof data === 'object') {
            const rawNum = Number(data.count);
            const daysObj = data.days && typeof data.days === 'object' ? data.days : {};
            const daysLen = Object.keys(daysObj).length;
            const resolvedCount =
              Number.isFinite(rawNum) && rawNum > 0
                ? rawNum
                : daysLen > 0
                ? daysLen
                : data.lastDate === vnToday
                ? 1
                : 0;
            setRecord({ count: resolvedCount, lastDate: String(data.lastDate || ''), days: daysObj });
          } else {
            setRecord({ count: 0, lastDate: '', days: {} });
          }
        } else {
          setRecord({ count: 0, lastDate: '', days: {} });
        }
      })
      .catch((e) => {
        if (!active) return;
        setMsg(e?.message || 'Không tải được trạng thái điểm danh, bà thử mở lại nha 💗');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [open, customer?.id]);

  const today = serverToday || getVnCheckinToday().today;
  const alreadyChecked = record.lastDate === today;
  const rawCount = Number(record.count || 0);
  const displayCount = alreadyChecked
    ? Math.max(1, Math.min(7, rawCount))
    : rawCount >= 7
    ? 0
    : Math.min(7, rawCount);
  const nextDay = alreadyChecked ? 0 : displayCount + 1;

  const handleCheckin = async () => {
    if (!customer?.id) {
      setMsg('Bà đăng nhập ID độc giả trước nha 💗');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const res = await workerApi.checkin(customer.id);
      if (res.record) setRecord(res.record);
      await refreshWallet(customer.id);
      onClaimed?.();
      setMsg(`🎉 Điểm danh thành công! +${Number(res.reward || 0).toLocaleString('vi-VN')}đ vào ví Meow.`);
    } catch (e) {
      const errMsg = e.message || 'Chưa lưu được điểm danh, bà thử lại nha 💗';
      if (errMsg.includes('đã điểm danh')) {
        setRecord((prev) => ({
          ...prev,
          lastDate: today,
          count: Math.max(1, Number(prev.count || 0)),
        }));
        onClaimed?.();
      }
      setMsg(errMsg);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-rimuru-900/50 p-3.5 backdrop-blur-sm"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="animate-rm-modal relative max-h-[calc(100dvh-28px)] w-full max-w-[350px] overflow-y-auto rounded-[24px] border-2 border-rimuru-300 bg-gradient-to-br from-white via-rimuru-50 to-rimuru-100 p-4 text-rimuru-800 shadow-xl dark:border-rimuru-700 dark:from-rimuru-900 dark:via-rimuru-900 dark:to-rimuru-800 dark:text-rimuru-100"
      >
        <div className="mb-0.5 text-center text-xs text-rimuru-400">✦ ♡ ✦</div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-rimuru-100 text-base font-bold text-rimuru-700 shadow dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
        >
          ×
        </button>

        <div className="mb-2 flex flex-col items-center gap-1">
          <img
            src={CHECKIN_ICON_URL}
            alt="Huy hiệu điểm danh Meow"
            className="h-14 w-14 rounded-full border-2 border-white bg-white p-1 object-contain shadow"
          />
          <h2 className="text-center text-lg font-black text-rimuru-600 dark:text-rimuru-300">
            🎀 Góc quà Meow 🎀
          </h2>
        </div>

        <p className="mb-2.5 text-center text-[11px] opacity-80">
          Điểm danh xinh xắn mỗi ngày, nhận xu vào ví nha!
        </p>

        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const done = d <= displayCount;
            const isNext = d === nextDay;
            const amount = Number(rewards[d] ?? rewards[String(d)] ?? (d === 7 ? 50 : 10));
            return (
              <div
                key={d}
                className={`relative flex min-h-[70px] flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 py-1.5 text-center text-[10px] shadow-sm ${
                  done
                    ? 'border-rimuru-500 bg-rimuru-100 dark:border-rimuru-400 dark:bg-rimuru-800'
                    : isNext
                    ? 'border-rimuru-500 bg-white ring-2 ring-rimuru-300 dark:border-rimuru-400 dark:bg-rimuru-800/80 dark:ring-rimuru-600'
                    : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-800/60'
                }`}
              >
                <span className="font-semibold">Ngày {d}</span>
                <b
                  className={`grid h-8 w-8 place-items-center rounded-full border text-[10px] ${
                    done
                      ? 'border-white bg-rimuru-500 text-white shadow'
                      : isNext
                      ? 'border-rimuru-400 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-rimuru-50 text-rimuru-600 dark:border-rimuru-600 dark:bg-rimuru-900 dark:text-rimuru-300'
                  }`}
                >
                  {amount.toLocaleString('vi-VN')}đ
                </b>
                {done && (
                  <img
                    src={CHECKIN_STAMP_URL}
                    alt="Đã nhận"
                    className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-11 w-14 -translate-x-1/2 -translate-y-1/2 object-contain drop-shadow"
                  />
                )}
              </div>
            );
          })}
        </div>

        {msg && (
          <p className="mt-2.5 rounded-xl bg-rimuru-100 p-2 text-center text-xs font-semibold text-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200">
            {msg}
          </p>
        )}

        <button
          type="button"
          disabled={loadingStatus || busy || alreadyChecked}
          onClick={handleCheckin}
          className="mt-3 w-full rounded-full border-2 border-white bg-gradient-to-r from-rimuru-500 to-rimuru-400 py-2.5 text-xs font-extrabold text-white shadow-md hover:brightness-105 disabled:opacity-60"
        >
          {loadingStatus
            ? 'Đang kiểm tra điểm danh…'
            : alreadyChecked
            ? '💗 Hôm nay đã nhận quà'
            : busy
            ? 'Đang lưu điểm danh…'
            : '🐾 Nhận quà hôm nay'}
        </button>

        <p className="mt-2 text-center text-[10px] opacity-70">
          Điểm danh mỗi ngày, tích tiểu thành đại nha!
        </p>
      </section>
    </div>
  );
}

function CheckinFloatingButton({ onOpen, claimedToday }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || claimedToday) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      title="Điểm danh mỗi ngày"
      aria-label="Mở Góc quà Meow"
      className="fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom))] right-3 z-40 flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-gradient-to-br from-rimuru-300 via-rimuru-500 to-rimuru-600 shadow-lg transition-transform hover:scale-105 sm:bottom-[104px] sm:right-4 sm:h-12 sm:w-12"
    >
      <span
        role="button"
        tabIndex={0}
        aria-label="Ẩn nút điểm danh"
        onClick={(e) => {
          e.stopPropagation();
          setHidden(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.stopPropagation();
            setHidden(true);
          }
        }}
        className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-rimuru-300 bg-white text-xs font-black text-rimuru-600 shadow"
      >
        ×
      </span>
      <img src={CHECKIN_ICON_URL} alt="Điểm danh Meow" className="h-10 w-10 rounded-full object-contain" />
      {!claimedToday && (
        <span className="absolute right-0 top-0 grid h-4 w-4 place-items-center rounded-full border-2 border-rimuru-400 bg-white text-[9px] font-black text-rimuru-600 sm:h-5 sm:w-5 sm:text-[10px]">
          !
        </span>
      )}
    </button>
  );
}

function WebSettingsModal({ open, onClose, pwaPrompt, pwaInstalled, onInstallPwa }) {
  const { customer } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const { settings, syncMsg, updateSettings, resetSettings } = useWebSettings();
  const [activeTab, setActiveTab] = useState('theme');
  const [uploadErr, setUploadErr] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [bgLinkInput, setBgLinkInput] = useState('');
  const [notifyEnabled, setNotifyEnabled] = useState(() => isBrowserNotifyEnabled());
  const [notifyPerm, setNotifyPerm] = useState(() => getBrowserNotifyPermission());
  const [notifyMsg, setNotifyMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setNotifyEnabled(isBrowserNotifyEnabled());
    setNotifyPerm(getBrowserNotifyPermission());
    setNotifyMsg('');
  }, [open]);

  const handleToggleNotifySetting = async () => {
    if (notifyEnabled) {
      setBrowserNotifyEnabled(false);
      setNotifyEnabled(false);
      setNotifyMsg('Đã tắt thông báo trình duyệt.');
      return;
    }
    const res = await enableBrowserNotifications();
    setNotifyPerm(getBrowserNotifyPermission());
    setNotifyEnabled(Boolean(res.ok));
    if (res.ok) {
      setNotifyMsg('Đã bật thông báo trình duyệt!');
    } else if (res.reason === 'unsupported') {
      setNotifyMsg('Trình duyệt không hỗ trợ Web Notification.');
    } else {
      setNotifyMsg('Quyền thông báo đang bị chặn trong cài đặt trình duyệt.');
    }
  };

  const handleTestNotify = async () => {
    if (!notifyEnabled || getBrowserNotifyPermission() !== 'granted') {
      const res = await enableBrowserNotifications();
      setNotifyPerm(getBrowserNotifyPermission());
      setNotifyEnabled(Boolean(res.ok));
      if (!res.ok) {
        setNotifyMsg('Cần cấp quyền thông báo trước khi gửi thử.');
        return;
      }
    }
    const sent = await showBrowserNotification({
      title: 'Mini Meow 🐾',
      body: 'Thông báo trình duyệt đang hoạt động mượt mà!',
      url: '/',
      tag: `meow_test_${Date.now()}`,
    });
    setNotifyMsg(sent ? 'Đã gửi thông báo thử nghiệm!' : 'Không thể hiển thị thông báo lúc này.');
  };

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadErr('Vui lòng chọn tệp ảnh hợp lệ.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setUploadErr('Vui lòng chọn ảnh dưới 12 MB.');
      return;
    }
    setUploadErr('');
    setCompressing(true);
    try {
      let webp = await compressImageToWebp(file, 1400, 0.76);
      if (webp.length > 750000) {
        webp = await compressImageToWebp(file, 1080, 0.6);
      }
      if (webp.length > 900000) {
        setUploadErr('Ảnh vẫn quá lớn, hãy chọn ảnh nhẹ hơn.');
        return;
      }
      const savedUrl = customer?.id
        ? await uploadWebpToStorage(webp, {
            folder: 'miniMeowWebSettings',
            itemId: 'bg',
            customerId: customer.id,
          })
        : webp;
      await updateSettings({ image: savedUrl });
    } catch (err) {
      setUploadErr(err?.message || 'Không xử lý được ảnh này.');
    } finally {
      setCompressing(false);
    }
  };

  const activeBgObj = WEB_BG_COLORS.find((c) => c.id === settings.bg) || WEB_BG_COLORS[0];
  const activeBgLabel = activeBgObj?.label || 'Mặc định';
  const activeFontLabel = WEB_FONTS.find((f) => f.id === settings.font)?.label || 'Font mặc định';

  const tabs = [
    { id: 'theme', label: 'Giao diện', Icon: Palette },
    { id: 'bg', label: 'Ảnh nền', Icon: ImageIcon },
    { id: 'system', label: 'Thông báo', Icon: Bell },
  ];

  return (
    <SimpleModal open={open} title="Cài đặt web" headerIcon={<Settings className="h-4 w-4 text-rimuru-500" />} onClose={onClose}>
      <div className="min-w-0 space-y-3">
        <div className="grid grid-cols-3 gap-1.5 rounded-btn border border-rimuru-200 bg-rimuru-50 p-1 dark:border-rimuru-700 dark:bg-rimuru-800/50">
          {tabs.map((t) => {
            const TabIcon = t.Icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex min-w-0 items-center justify-center gap-1.5 rounded-btn px-1.5 py-2 text-[11px] font-bold transition-colors ${
                  isActive
                    ? 'bg-rimuru-500 text-white shadow-sm'
                    : 'text-rimuru-700 hover:bg-white dark:text-rimuru-200 dark:hover:bg-rimuru-800'
                }`}
              >
                <TabIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'theme' && (
          <div className="animate-rm-tab min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-3 py-2.5 dark:border-rimuru-700 dark:bg-rimuru-800/40">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  style={{
                    backgroundColor: (dark ? activeBgObj.dark : activeBgObj.light) || (dark ? '#0c1927' : '#f0f7fd'),
                  }}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-btn border border-rimuru-300 shadow-sm dark:border-rimuru-600"
                >
                  <span
                    style={{ backgroundColor: activeBgObj.accent }}
                    className="h-3 w-3 rounded-full ring-2 ring-white/90 dark:ring-rimuru-900"
                  />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-bold text-rimuru-800 dark:text-rimuru-100">
                    {activeBgLabel} · {dark ? 'Tối' : 'Sáng'}
                  </div>
                  <div className="truncate text-[10px] opacity-70">{activeFontLabel}</div>
                </div>
              </div>
              <span className="shrink-0 rounded-tag border border-rimuru-200 bg-white px-2 py-0.5 text-[10px] font-bold text-rimuru-600 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-300">
                Đồng bộ web
              </span>
            </div>

            <div className="rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-bold">Chế độ hiển thị</span>
                <span className="text-[11px] opacity-70">{dark ? 'Nền tối dịu mắt' : 'Nền sáng rõ nét'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { if (dark) toggleTheme(); }}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-btn border px-3 py-1.5 font-bold ${
                    !dark
                      ? 'border-rimuru-500 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-rimuru-50/70 text-rimuru-700 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200'
                  }`}
                >
                  <Sun className="h-4 w-4 shrink-0" />
                  <span>Chế độ Sáng</span>
                </button>
                <button
                  type="button"
                  onClick={() => { if (!dark) toggleTheme(); }}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-btn border px-3 py-1.5 font-bold ${
                    dark
                      ? 'border-rimuru-500 bg-rimuru-500 text-white'
                      : 'border-rimuru-200 bg-rimuru-50/70 text-rimuru-700 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200'
                  }`}
                >
                  <Moon className="h-4 w-4 shrink-0" />
                  <span>Chế độ Tối</span>
                </button>
              </div>
            </div>

            <div className="rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">Màu chủ đề & nền web</span>
                <span className="text-[11px] font-semibold text-rimuru-600 dark:text-rimuru-300">{activeBgLabel}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {WEB_BG_COLORS.map((c) => {
                  const active = settings.bg === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => updateSettings({ bg: c.id })}
                      className={`flex min-w-0 items-center gap-2 rounded-btn border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-rimuru-500 bg-rimuru-50 text-rimuru-700 ring-1 ring-rimuru-500 dark:bg-rimuru-800/80 dark:text-rimuru-100'
                          : 'border-rimuru-200 bg-white hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-900/80'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: (dark ? c.dark : c.light) || (dark ? '#182433' : '#f3f9ff') }}
                        className="relative grid h-6 w-6 shrink-0 place-items-center rounded-btn border border-rimuru-200 shadow-sm dark:border-rimuru-600"
                      >
                        {active ? (
                          <Check className="h-3.5 w-3.5 text-rimuru-600 dark:text-rimuru-300" strokeWidth={2.5} />
                        ) : (
                          <span style={{ backgroundColor: c.accent }} className="h-2.5 w-2.5 rounded-full" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="font-bold" htmlFor="rm-web-font">Font chữ website</label>
                <span className="truncate text-[11px] opacity-70">{activeFontLabel}</span>
              </div>
              <select
                id="rm-web-font"
                value={settings.font}
                onChange={(e) => updateSettings({ font: e.target.value })}
                className="min-h-[40px] w-full min-w-0 rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-3 py-2 outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
              >
                {WEB_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {activeTab === 'bg' && (
          <div className="animate-rm-tab min-w-0 space-y-3">
            <div className="min-w-0 space-y-2.5 rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">Ảnh nền tùy chỉnh</span>
                {settings.image ? (
                  <span className="rounded-tag bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                    Đang bật ảnh nền
                  </span>
                ) : (
                  <span className="text-[11px] opacity-65">Đang dùng nền màu trơn</span>
                )}
              </div>

              {settings.image && (
                <div className="flex items-center gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-2 dark:border-rimuru-700 dark:bg-rimuru-900">
                  <img src={settings.image} alt="Ảnh nền hiện tại" className="h-12 w-16 shrink-0 rounded-btn object-cover" />
                  <div className="min-w-0 flex-1 text-[11px] opacity-80">Ảnh nền hiện đang áp dụng cho toàn bộ trang.</div>
                  <button
                    type="button"
                    onClick={() => {
                      setBgLinkInput('');
                      updateSettings({ image: '' });
                    }}
                    className="shrink-0 rounded-btn border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
                  >
                    Bỏ ảnh
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-btn bg-rimuru-500 px-3 py-1.5 text-center font-semibold text-white hover:bg-rimuru-600">
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>{compressing ? 'Đang xử lý ảnh...' : 'Chọn ảnh từ máy'}</span>
                  <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" disabled={compressing} />
                </label>
                <button
                  type="button"
                  disabled={!settings.image}
                  onClick={() => {
                    setBgLinkInput('');
                    updateSettings({ image: '' });
                  }}
                  className="min-h-[38px] rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-3 py-1.5 font-semibold hover:border-rimuru-500 disabled:opacity-45 dark:border-rimuru-700 dark:bg-rimuru-900"
                >
                  Dùng nền màu trơn
                </button>
              </div>

              <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row">
                <input
                  type="url"
                  value={bgLinkInput}
                  onChange={(e) => setBgLinkInput(e.target.value)}
                  placeholder="Hoặc dán link ảnh https://..."
                  className="min-h-[38px] min-w-0 flex-1 rounded-btn border border-rimuru-200 bg-rimuru-50/70 px-3 py-1.5 text-xs outline-none focus:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    const url = bgLinkInput.trim();
                    if (!url) return;
                    if (!url.startsWith('https://')) {
                      setUploadErr('Đường dẫn ảnh cần bắt đầu bằng https://');
                      return;
                    }
                    setUploadErr('');
                    updateSettings({ image: url });
                    setBgLinkInput('');
                  }}
                  className="flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-btn border border-rimuru-300 bg-white px-3.5 py-1.5 font-semibold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Áp dụng link</span>
                </button>
              </div>
              {uploadErr && <div className="text-[11px] font-semibold text-red-500">{uploadErr}</div>}
            </div>

            <div className="rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-bold">Kho ảnh nền có sẵn</span>
                <span className="text-[11px] opacity-65">{WEB_PRESET_IMAGES.length + 1} mẫu</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => updateSettings({ image: '' })}
                  className={`group relative overflow-hidden rounded-btn border bg-white text-left dark:bg-rimuru-900 ${
                    !settings.image
                      ? 'border-rimuru-500 ring-2 ring-rimuru-400'
                      : 'border-rimuru-200 dark:border-rimuru-700'
                  }`}
                >
                  <div className="grid aspect-[4/3] w-full place-items-center bg-rimuru-100 text-[11px] font-semibold text-rimuru-600 dark:bg-rimuru-800 dark:text-rimuru-300">
                    Nền trơn
                  </div>
                  <div className="truncate px-1.5 py-1 text-center text-[10px] font-semibold">Mẫu 1 (Mặc định)</div>
                </button>
                {WEB_PRESET_IMAGES.map((url, idx) => {
                  const active = settings.image === url;
                  return (
                    <button
                      key={url}
                      type="button"
                      onClick={() => updateSettings({ image: url })}
                      className={`group relative overflow-hidden rounded-btn border bg-white text-left dark:bg-rimuru-900 ${
                        active
                          ? 'border-rimuru-500 ring-2 ring-rimuru-400'
                          : 'border-rimuru-200 dark:border-rimuru-700'
                      }`}
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-rimuru-100 dark:bg-rimuru-800">
                        <img
                          src={url}
                          alt={`Ảnh nền ${idx + 2}`}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      </div>
                      <div className="truncate px-1.5 py-1 text-center text-[10px] font-semibold">Mẫu {idx + 2}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'system' && (
          <div className="animate-rm-tab min-w-0 space-y-3">
            <div className="flex flex-col justify-between gap-2.5 rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div>
                <div className="font-bold">Thông báo trình duyệt</div>
                <div className="mt-0.5 text-[11px] opacity-70">Nhận báo duyệt nạp, quà VIP, truyện/chương mới và trả lời bình luận.</div>
              </div>
              {!isBrowserNotifySupported() ? (
                <div className="text-[11px] opacity-70">Trình duyệt hiện tại chưa hỗ trợ Web Notification.</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleToggleNotifySetting}
                    className={`min-h-[38px] flex-1 rounded-btn px-3 py-1.5 text-[11px] font-bold ${
                      notifyEnabled && notifyPerm === 'granted'
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-rimuru-500 text-white hover:bg-rimuru-600'
                    }`}
                  >
                    {notifyEnabled && notifyPerm === 'granted' ? 'Đang bật (Nhấn để tắt)' : 'Bật thông báo'}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestNotify}
                    className="min-h-[38px] shrink-0 rounded-btn border border-rimuru-300 bg-rimuru-50/70 px-3 py-1.5 text-[11px] font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                  >
                    Gửi thử
                  </button>
                </div>
              )}
              {notifyMsg && <div className="text-[11px] font-semibold text-rimuru-600 dark:text-rimuru-300">{notifyMsg}</div>}
            </div>

            <div className="flex flex-col justify-between gap-2.5 rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-800/30">
              <div>
                <div className="font-bold">Cài đặt ứng dụng (PWA)</div>
                <div className="mt-0.5 text-[11px] opacity-70">Cài Mini Meow lên màn hình chính để mở nhanh và đọc mượt hơn.</div>
              </div>
              {pwaInstalled ? (
                <div className="flex items-center justify-center gap-1.5 rounded-btn border border-emerald-300 bg-emerald-50 px-3 py-2 text-center text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>Đã cài đặt ứng dụng</span>
                </div>
              ) : pwaPrompt ? (
                <button
                  type="button"
                  onClick={() => onInstallPwa?.()}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-btn bg-rimuru-500 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rimuru-600"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Cài đặt ứng dụng ngay</span>
                </button>
              ) : (
                <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/60 px-3 py-2 text-[11px] leading-relaxed opacity-85 dark:border-rimuru-700 dark:bg-rimuru-900">
                  • <b>iOS Safari:</b> bấm biểu tượng <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>.
                  <br />
                  • <b>Android / PC:</b> mở menu trình duyệt → <b>Cài đặt ứng dụng</b>.
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-rimuru-200 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-rimuru-800">
          <div className="min-w-0 text-[11px] opacity-75">
            {syncMsg || 'Thay đổi được lưu tự động.'}
          </div>
          <button
            type="button"
            onClick={resetSettings}
            className="flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-btn border border-rimuru-300 bg-rimuru-50 px-3.5 py-1.5 font-bold text-rimuru-700 hover:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Khôi phục mặc định</span>
          </button>
        </div>
      </div>
    </SimpleModal>
  );
}

function RankingModal({ open, onClose, topStories }) {
  const [tab, setTab] = useState('stories');
  const [wealth, setWealth] = useState([]);
  const [loadingWealth, setLoadingWealth] = useState(false);

  useEffect(() => {
    if (!open || tab !== 'wealth' || wealth.length > 0) return;
    setLoadingWealth(true);
    fetchWealthRanking()
      .then((list) => setWealth(list))
      .finally(() => setLoadingWealth(false));
  }, [open, tab, wealth.length]);

  const top3 = topStories.slice(0, 3);
  const restStories = topStories.slice(3);

  return (
    <SimpleModal open={open} title="Bảng xếp hạng Meow" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 font-semibold">
          <button
            type="button"
            onClick={() => setTab('stories')}
            className={`rounded-btn py-1.5 ${tab === 'stories' ? 'bg-rimuru-500 text-white' : 'border border-rimuru-200 dark:border-rimuru-800'}`}
          >
            Truyện xem nhiều nhất
          </button>
          <button
            type="button"
            onClick={() => setTab('wealth')}
            className={`rounded-btn py-1.5 ${tab === 'wealth' ? 'bg-rimuru-500 text-white' : 'border border-rimuru-200 dark:border-rimuru-800'}`}
          >
            Bảng Phú bà
          </button>
        </div>

        {tab === 'stories' ? (
          <div className="space-y-3">
            {top3.length > 0 && (
              <div className="grid grid-cols-3 gap-2 text-center">
                {top3.map((s, idx) => (
                  <Link
                    key={s.id}
                    to={`/story/${s.id}`}
                    onClick={onClose}
                    className="rounded-btn border border-rimuru-300 bg-rimuru-50 p-2 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/50"
                  >
                    <div className="text-[11px] font-bold text-rimuru-600 dark:text-rimuru-300">Top {idx + 1}</div>
                    <div className="mt-1 line-clamp-2 font-bold">{s.title}</div>
                    <div className="mt-0.5 text-[10px] opacity-70">{(s.totalViews || 0).toLocaleString('vi-VN')} lượt</div>
                  </Link>
                ))}
              </div>
            )}
            <div className="max-h-64 space-y-1.5 overflow-y-auto pb-1.5">
              {restStories.map((s, idx) => (
                <Link
                  key={s.id}
                  to={`/story/${s.id}`}
                  onClick={onClose}
                  className="flex items-center justify-between rounded-btn border border-rimuru-200 p-2 hover:border-rimuru-500 dark:border-rimuru-800"
                >
                  <span className="truncate pr-2 font-semibold">#{idx + 4} · {s.title}</span>
                  <span className="shrink-0 opacity-70">{(s.totalViews || 0).toLocaleString('vi-VN')} lượt</span>
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-h-72 space-y-1.5 overflow-y-auto pb-1.5">
            {loadingWealth ? (
              <div className="py-8 text-center opacity-70">Đang tính bảng xếp hạng Phú bà...</div>
            ) : (
              wealth.map((u, idx) => (
                <div key={u.id} className="flex items-center justify-between rounded-btn border border-rimuru-200 p-2 dark:border-rimuru-800">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-6 text-center font-bold text-rimuru-600 dark:text-rimuru-400">#{idx + 1}</span>
                    <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full bg-rimuru-100 dark:bg-rimuru-800">
                      {u.avatar && <img src={u.avatar} alt={u.name} className="h-full w-full object-cover" />}
                    </div>
                    <span className="truncate font-semibold">{u.name}</span>
                  </div>
                  <strong className="shrink-0 text-rimuru-600 dark:text-rimuru-400">{u.points.toLocaleString('vi-VN')} điểm</strong>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </SimpleModal>
  );
}

function SimpleModal({ open, title, headerIcon = null, onClose, children }) {
  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 transition-opacity duration-150 sm:items-center sm:p-4 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      onClick={onClose}
    >
      <div
        className={`flex max-h-[90dvh] w-full min-w-0 max-w-lg flex-col overflow-hidden rounded-t-[10px] border border-rimuru-200 bg-white text-xs shadow-xl transition-all duration-150 ease-out sm:rounded-[10px] dark:border-rimuru-700 dark:bg-rimuru-900 ${
          open ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-3 sm:translate-y-1 sm:scale-[0.98] opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rimuru-200 bg-rimuru-50/70 px-4 py-3 sm:px-5 dark:border-rimuru-800 dark:bg-rimuru-900">
          <div className="flex min-w-0 items-center gap-2">
            {headerIcon}
            <strong className="min-w-0 truncate text-sm text-rimuru-800 dark:text-rimuru-100">{title}</strong>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="shrink-0 rounded-btn border border-rimuru-200 bg-white p-1.5 text-rimuru-600 hover:border-rimuru-400 hover:bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3.5 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
          {children}
        </div>
      </div>
    </div>
  );
}

function getRouteTransitionMeta(pathname) {
  const path = String(pathname || '/');
  if (path === '/') return { depth: 0, chapNum: null };
  if (path.startsWith('/read/')) {
    const seg = path.split('/').pop() || '';
    const m = seg.match(/\d+(?:\.\d+)?/);
    return { depth: 3, chapNum: m ? Number(m[0]) : null };
  }
  if (path.startsWith('/story/')) return { depth: 2, chapNum: null };
  return { depth: 1, chapNum: null };
}

function AnimatedRoutes({ onOpenGame, onOpenAuth, stories = [], recentChapters = [] }) {
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const containerRef = useRef(null);
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    const el = containerRef.current;
    const prevPath = prevPathRef.current;
    prevPathRef.current = location.pathname;
    if (!el || prevPath === location.pathname) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const prevMeta = getRouteTransitionMeta(prevPath);
    const curMeta = getRouteTransitionMeta(location.pathname);
    let dir = 1;
    if (navType === 'POP') {
      dir = -1;
    } else if (curMeta.depth > prevMeta.depth) {
      dir = 1;
    } else if (curMeta.depth < prevMeta.depth) {
      dir = -1;
    } else if (
      curMeta.depth === 3 &&
      prevMeta.depth === 3 &&
      Number.isFinite(curMeta.chapNum) &&
      Number.isFinite(prevMeta.chapNum)
    ) {
      dir = curMeta.chapNum >= prevMeta.chapNum ? 1 : -1;
    }

    animate(el, {
      opacity: [0.15, 1],
      translateX: [dir * 52, 0],
      duration: 420,
      ease: cubicBezier(0.16, 1, 0.3, 1),
      onComplete: () => {
        el.style.removeProperty('transform');
        el.style.removeProperty('opacity');
      },
    });
  }, [location.pathname, navType]);

  useEffect(() => {
    const cleanRoute = location.pathname.replace(/^\/+|\/+$/g, '');
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'SYNC_ROUTE_OUT', route: cleanRoute }, '*');
      } catch {}
    }
  }, [location.pathname]);

  useEffect(() => {
    const onParentMsg = (e) => {
      if (!e.data || typeof e.data !== 'object') return;
      let incoming = '';
      if (e.data.type === 'SYNC_ROUTE_IN') {
        incoming = String(e.data.path || e.data.route || '').trim();
      } else if (e.data.type === 'SYNC_HASH_IN') {
        incoming = String(e.data.hash || '').replace(/^#\/?/, '').trim();
      } else {
        return;
      }
      const nextPath = incoming ? `/${incoming.replace(/^\/+|\/+$/g, '')}` : '/';
      if (nextPath && nextPath !== location.pathname) {
        navigate(nextPath);
      }
    };
    window.addEventListener('message', onParentMsg);
    return () => window.removeEventListener('message', onParentMsg);
  }, [location.pathname, navigate]);

  const showBackBar = location.pathname !== '/';

  return (
    <div ref={containerRef} key={location.pathname}>
      {showBackBar && (
        <div className="mb-3 flex items-center">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            className="inline-flex items-center gap-1.5 rounded-btn border border-rimuru-200 bg-white px-3 py-1.5 text-xs font-bold text-rimuru-700 hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại</span>
          </button>
        </div>
      )}
      <Suspense fallback={<div className="py-12 text-center text-xs opacity-70">Đang tải trang...</div>}>
        <Routes location={location}>
          <Route path="/" element={<HomePage onOpenGame={onOpenGame} />} />
          <Route path="/story/:storyId" element={<StoryDetailPage />} />
          <Route path="/read/:storyId/:chapterId" element={<ChapterReadPage />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/profile" element={<ProfilePage onOpenAuth={onOpenAuth} onOpenGame={onOpenGame} stories={stories} />} />
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/notifications" element={<NotificationsPage stories={stories} recentChapters={recentChapters} />} />
          <Route path="/editor" element={<EditorStudioPage />} />
          <Route path="/admin/*" element={<AdminLayout />} />
          <Route path="*" element={<HomePage onOpenGame={onOpenGame} />} />
        </Routes>
      </Suspense>
    </div>
  );
}

function AppShell() {
  const { customer } = useAuth();
  const { rootStyle, bgImageStyle } = useWebSettings();
  const [menuOpen, setMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [gameOpen, setGameOpen] = useState(false);
  const [webSettingsOpen, setWebSettingsOpen] = useState(false);
  const [gateReady, setGateReady] = useState(false);
  const [claimedToday, setClaimedToday] = useState(false);
  const cachedCommunity = getCachedSync('community_meta');
  const cachedHome = getCachedSync('home_data');
  const cachedSite = getCachedSiteAssets();
  const [announcements, setAnnouncements] = useState(() => cachedCommunity?.announcements || []);
  const [chatRooms, setChatRooms] = useState(() => cachedCommunity?.chatRooms || []);
  const [allStories, setAllStories] = useState(() => cachedHome?.stories || []);
  const [recentChapters, setRecentChapters] = useState(() => cachedHome?.recentChapters || []);
  const [allTags, setAllTags] = useState(() => cachedHome?.tags || []);
  const [topStories, setTopStories] = useState(() =>
    cachedHome?.stories ? [...cachedHome.stories].sort((a, b) => (b.totalViews || 0) - (a.totalViews || 0)).slice(0, 10) : []
  );
  const [siteAssets, setSiteAssets] = useState(() => cachedSite.assets || {});
  const [assetsReady, setAssetsReady] = useState(() => Boolean(cachedSite.ready));
  const [pwaPrompt, setPwaPrompt] = useState(null);
  const [pwaInstalled, setPwaInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone);
  });

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setPwaPrompt(e);
    };
    const onInstalled = () => {
      setPwaInstalled(true);
      setPwaPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!pwaPrompt) return false;
    try {
      pwaPrompt.prompt();
      const res = await pwaPrompt.userChoice;
      if (res?.outcome === 'accepted') {
        setPwaInstalled(true);
        setPwaPrompt(null);
        return true;
      }
    } catch {}
    return false;
  };

  useEffect(() => {
    if (!customer?.id) {
      setClaimedToday(false);
      return;
    }
    const { today } = getVnCheckinToday();
    workerApi
      .checkinStatus(customer.id)
      .then((res) => {
        const data = res?.record;
        const vnToday = String(res?.today || today);
        const done = Boolean(data && data.lastDate === vnToday);
        setClaimedToday(done);
      })
      .catch(() => {});
  }, [customer?.id]);

  useEffect(() => {
    const anyOverlayOpen = menuOpen || authOpen || rankingOpen || checkinOpen || gameOpen || webSettingsOpen;
    if (!anyOverlayOpen) return undefined;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [menuOpen, authOpen, rankingOpen, checkinOpen, gameOpen, webSettingsOpen]);

  useEffect(() => {
    fetchCommunityMeta()
      .then((d) => {
        setAnnouncements(d.announcements || []);
        setChatRooms(d.chatRooms || []);
      })
      .catch(() => {});
    const syncHome = () =>
      fetchHomeData()
        .then((d) => {
          setAllStories(d.stories || []);
          setRecentChapters(d.recentChapters || []);
          setAllTags(d.tags || []);
          setSiteAssets(d.assets || {});
          setAssetsReady(true);
          const sorted = [...(d.stories || [])].sort((a, b) => (b.totalViews || 0) - (a.totalViews || 0)).slice(0, 10);
          setTopStories(sorted);
        })
        .catch(() => {
          setAssetsReady(true);
        });
    syncHome();
    const bgTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!isBrowserNotifyEnabled() || getBrowserNotifyPermission() !== 'granted') return;
      clearStoryCache('home_data');
      syncHome();
    }, 60000);
    return () => clearInterval(bgTimer);
  }, []);

  useEffect(() => {
    if (!assetsReady) return;
    const activeLogo = siteAssets.header || siteAssets.login || DEFAULT_SITE_LOGO;
    const iconEl = document.querySelector("link[rel='icon']");
    const appleEl = document.querySelector("link[rel='apple-touch-icon']");
    const ogImgEl = document.querySelector("meta[property='og:image']");
    const twImgEl = document.querySelector("meta[name='twitter:image']");
    if (iconEl) iconEl.setAttribute('href', activeLogo);
    if (appleEl) appleEl.setAttribute('href', activeLogo);
    if (ogImgEl) ogImgEl.setAttribute('content', activeLogo);
    if (twImgEl) twImgEl.setAttribute('content', activeLogo);
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage(
          { type: 'SYNC_SITE_META', title: document.title, icon: activeLogo },
          '*'
        );
      } catch {}
    }
  }, [assetsReady, siteAssets.header, siteAssets.login]);

  return (
    <div style={rootStyle} className="relative min-h-screen w-full overflow-x-clip bg-rimuru-50 text-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-100">
      {bgImageStyle && (
        <div
          aria-hidden="true"
          style={bgImageStyle}
          className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center"
        />
      )}
      <div className="relative">
        <TopBar
          menuOpen={menuOpen}
          onOpenMenu={() => setMenuOpen((v) => !v)}
          onOpenAuth={() => setAuthOpen(true)}
          announcements={announcements}
          chatRooms={chatRooms}
          onRoomsChange={setChatRooms}
          stories={allStories}
          recentChapters={recentChapters}
          headerLogo={siteAssets.header || ''}
          assetsReady={assetsReady}
        />

        <main className="relative z-10 mx-auto w-full max-w-[1380px] px-3 py-3 pb-20 sm:px-5 sm:py-4 sm:pb-16 lg:px-8">
          <AnimatedRoutes
            onOpenGame={() => setGameOpen(true)}
            onOpenAuth={() => setAuthOpen(true)}
            stories={allStories}
            recentChapters={recentChapters}
          />
        </main>
      </div>

      <SideMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenRanking={() => setRankingOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenCheckin={() => setCheckinOpen(true)}
        onOpenGame={() => setGameOpen(true)}
        onOpenWebSettings={() => setWebSettingsOpen(true)}
        pwaPrompt={pwaPrompt}
        pwaInstalled={pwaInstalled}
        onInstallPwa={handleInstallPwa}
        stories={allStories}
        tags={allTags}
        headerLogo={siteAssets.header || ''}
        assetsReady={assetsReady}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onOpenGame={() => setGameOpen(true)}
        stories={allStories}
        loginLogo={siteAssets.login || ''}
        assetsReady={assetsReady}
      />
      <RankingModal open={rankingOpen} onClose={() => setRankingOpen(false)} topStories={topStories} />
      <CheckinModal open={checkinOpen} onClose={() => setCheckinOpen(false)} onClaimed={() => setClaimedToday(true)} />
      {gameOpen && (
        <Suspense fallback={null}>
          <MeowGameModal open={gameOpen} onClose={() => setGameOpen(false)} />
        </Suspense>
      )}
      <CheckinFloatingButton onOpen={() => setCheckinOpen(true)} claimedToday={claimedToday} />
      <BackToTopButton hasCheckin={!claimedToday} />
      <WebSettingsModal
        open={webSettingsOpen}
        onClose={() => setWebSettingsOpen(false)}
        pwaPrompt={pwaPrompt}
        pwaInstalled={pwaInstalled}
        onInstallPwa={handleInstallPwa}
      />
      <AgeGateModal logo={siteAssets.header || ''} assetsReady={assetsReady} onReadyChange={setGateReady} />
      <R2QuotaConfirmModal />
      <MusicPlayer gateReady={gateReady} />
    </div>
  );
}

function AgeGateModal({ logo = '', assetsReady = true, onReadyChange }) {
  const [verified, setVerified] = useState(() => {
    try {
      return sessionStorage.getItem('meow_age_verified_v2') === '1';
    } catch {
      return false;
    }
  });
  const [hasGate, setHasGate] = useState(() => Boolean(getHumanGateToken()));
  const [tsToken, setTsToken] = useState('');
  const [tsReset, setTsReset] = useState(0);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateErr, setGateErr] = useState('');
  const [declined, setDeclined] = useState(false);
  const turnstileCfg = useTurnstileConfig();

  const needsBotCheck = turnstileCfg.enabled && !hasGate;
  const gateOpen = !(verified && !needsBotCheck);

  useEffect(() => {
    onReadyChange?.(!gateOpen);
  }, [gateOpen, onReadyChange]);

  if (!gateOpen) return null;

  const confirmEntry = async () => {
    setGateErr('');
    if (needsBotCheck) {
      if (!tsToken) {
        setGateErr('Vui lòng đợi xác minh chống bot hoàn tất.');
        return;
      }
      setGateBusy(true);
      try {
        const res = await workerApi.verifyGate(tsToken);
        if (res?.gateToken) {
          setHumanGateToken(res.gateToken);
          setHasGate(true);
        }
      } catch (e) {
        setGateErr(e?.message || 'Xác minh chống bot thất bại, thử lại nhé.');
        setTsReset((r) => r + 1);
        setGateBusy(false);
        return;
      }
      setGateBusy(false);
    }
    try {
      sessionStorage.setItem('meow_age_verified_v2', '1');
    } catch {}
    setVerified(true);
  };

  const botOnlyMode = verified && needsBotCheck;

  return (
    <div className="animate-rm-backdrop fixed inset-0 z-[80] flex items-center justify-center bg-black/65 p-3 backdrop-blur-md">
      <div className="animate-rm-modal w-full max-w-md space-y-3.5 rounded-card border border-rimuru-200 bg-white p-5 text-center text-xs dark:border-rimuru-700 dark:bg-rimuru-900">
        <div className="relative mx-auto w-20">
          <div className="h-20 w-20 overflow-hidden rounded-btn border-2 border-rimuru-300 bg-rimuru-50 dark:border-rimuru-600 dark:bg-rimuru-800">
            {(assetsReady || logo) && (
              <img
                src={logo || DEFAULT_SITE_LOGO}
                alt="Ổ Lười Nhỏ Của Meow"
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <span className="absolute -right-2 -top-1.5 rounded-tag border border-white bg-rimuru-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow">
            {botOnlyMode ? '🛡️' : '18+'}
          </span>
        </div>

        <h2 className="text-base font-extrabold tracking-wide text-rimuru-600 dark:text-rimuru-300">
          {botOnlyMode ? 'XÁC MINH TRUY CẬP AN TOÀN' : 'CẢNH BÁO NỘI DUNG'}
        </h2>

        {declined ? (
          <div className="space-y-3 rounded-btn border border-rose-200 bg-rose-50 p-3 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
            <p className="font-semibold">
              Trang web chỉ dành cho người từ 18 tuổi trở lên. Vui lòng đóng trang hoặc quay lại khi đủ tuổi.
            </p>
            <div className="flex justify-center gap-2">
              <a
                href="https://www.google.com"
                className="rounded-btn bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700"
              >
                Rời khỏi trang
              </a>
              <button
                type="button"
                onClick={() => setDeclined(false)}
                className="rounded-btn border border-rimuru-200 bg-white px-3 py-2 font-semibold text-rimuru-700 dark:border-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
              >
                Quay lại
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="leading-relaxed opacity-85">
              {botOnlyMode
                ? 'Hoàn tất xác minh nhanh bên dưới để bảo vệ web khỏi bot spam nhé.'
                : 'Website có chứa nội dung dành cho người trưởng thành. Vui lòng xác nhận bạn đã đủ 18 tuổi trước khi tiếp tục.'}
            </p>
            <TurnstileBox onToken={setTsToken} resetKey={tsReset} />
            {gateErr && (
              <div className="rounded-btn bg-rose-50 px-3 py-1.5 font-semibold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                {gateErr}
              </div>
            )}
            <div className={`grid grid-cols-1 gap-2 ${botOnlyMode ? '' : 'sm:grid-cols-2'}`}>
              <button
                type="button"
                disabled={gateBusy || (needsBotCheck && !tsToken)}
                onClick={confirmEntry}
                className="rounded-btn bg-rimuru-500 px-4 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-55"
              >
                {gateBusy ? 'Đang xác minh...' : botOnlyMode ? 'Tiếp tục vào web' : 'Tôi đã đủ 18 tuổi'}
              </button>
              {!botOnlyMode && (
                <button
                  type="button"
                  onClick={() => setDeclined(true)}
                  className="rounded-btn border border-rimuru-200 bg-rimuru-50 px-4 py-2.5 font-semibold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-800/60"
                >
                  Chưa đủ 18 tuổi
                </button>
              )}
            </div>
            <p className="text-[11px] opacity-65">
              Nội dung được biên tập độc quyền. Vui lòng không đăng lại nơi khác.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function R2QuotaConfirmModal() {
  const [pending, setPending] = useState(null);

  useEffect(() => {
    return registerR2ConfirmHandler(
      (message) =>
        new Promise((resolve) => {
          setPending({ message, resolve });
        })
    );
  }, []);

  if (!pending) return null;

  const finish = (ok) => {
    const r = pending.resolve;
    setPending(null);
    r(ok);
  };

  return (
    <div
      className="animate-rm-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3 backdrop-blur-[1px]"
      onClick={() => finish(false)}
    >
      <div
        className="animate-rm-modal w-full max-w-md space-y-3 rounded-card border border-amber-300 bg-white p-4 text-xs shadow-xl dark:border-amber-700 dark:bg-rimuru-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-sm font-bold text-amber-600 dark:text-amber-400">
          Cảnh báo vượt hạn mức 10 GB
        </div>
        <p className="leading-relaxed text-rimuru-800 dark:text-rimuru-100">{pending.message}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => finish(false)}
            className="rounded-btn border border-rimuru-200 px-3 py-1.5 font-semibold hover:border-rimuru-400 dark:border-rimuru-700"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => finish(true)}
            className="rounded-btn bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700"
          >
            Xác nhận tiếp tục
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <WebSettingsProvider>
          <AudioProvider>
            <AppShell />
          </AudioProvider>
        </WebSettingsProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
