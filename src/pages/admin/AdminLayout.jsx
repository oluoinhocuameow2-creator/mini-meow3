import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Coins, Crown, Download, Image, Settings, Users, Wallet } from 'lucide-react';
import { workerApi } from '../../services/api';
import { useAudio } from '../../contexts/AudioContext';
import { clearStoryCache, fetchCommunityMeta, fetchHomeData, fetchStoryDetail } from '../../services/storyService';
import { compressImageToWebp, getDataUrlKb, uploadWebpToStorage } from '../../utils/imageWebp';
import ChapterExportModal from '../../components/ChapterExportModal';
import AdminPricingManager from '../../components/admin/AdminPricingManager';
import RichTextEditor from '../../components/RichTextEditor';
import { stripHtmlToWordCount } from '../../utils/richHtml';

const ADMIN_TABS = [
  { id: 'wallet', label: 'Ví & Nạp tiền', icon: Wallet },
  { id: 'stories', label: 'Truyện & Chương', icon: BookOpen },
  { id: 'pricing', label: 'Giá chương', icon: Coins },
  { id: 'vip', label: 'Cấp VIP', icon: Crown },
  { id: 'banner', label: 'Banner nổi bật', icon: Image },
  { id: 'customers', label: 'Khách & Thông báo', icon: Users },
  { id: 'system', label: 'Hệ thống & Nhạc', icon: Settings },
];

const QUICK_AMOUNTS = [50000, 100000, 200000, 500000];

const TOPUP_STATUS_TEXT = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
};

const INPUT_CLS =
  'w-full min-w-0 max-w-full rounded-btn border border-rimuru-200 bg-rimuru-50/80 px-3 py-2.5 text-xs outline-none transition-colors focus:border-rimuru-500 focus:bg-white dark:border-rimuru-700 dark:bg-rimuru-800/60 dark:focus:bg-rimuru-900';

const CARD_CLS =
  'min-w-0 w-full max-w-full overflow-hidden space-y-3 rounded-card border border-rimuru-200/90 bg-rimuru-50/35 p-3 sm:p-4 dark:border-rimuru-800 dark:bg-rimuru-800/25';

function FieldLabel({ children }) {
  return <div className="mb-1 text-[11px] font-bold text-rimuru-800/85 dark:text-rimuru-200">{children}</div>;
}

export default function AdminLayout() {
  const { src: currentBgm, setSrc: setAudioSrc } = useAudio();
  const [token, setToken] = useState('');
  const [showChangePass, setShowChangePass] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [savedSnap, setSavedSnap] = useState(null);
  const [pendingOps, setPendingOps] = useState([]);
  const [confirmModal, setConfirmModal] = useState(null);
  const [dangerModal, setDangerModal] = useState(null);
  const [password, setPassword] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadingImg, setUploadingImg] = useState('');

  const [activeTab, setActiveTab] = useState('wallet');
  const [storyMobileView, setStoryMobileView] = useState('chapters');
  const [storySearch, setStorySearch] = useState('');
  const [topupFilter, setTopupFilter] = useState('pending');
  const [statusMsg, setStatusMsg] = useState('');
  const [loadingData, setLoadingData] = useState(false);

  const [stories, setStories] = useState([]);
  const [bannerIds, setBannerIds] = useState(['', '', '', '', '']);
  const [vouchers, setVouchers] = useState([]);
  const [topups, setTopups] = useState([]);
  const [chatRooms, setChatRooms] = useState([]);

  const [editingStoryId, setEditingStoryId] = useState('');
  const [storyTitle, setStoryTitle] = useState('');
  const [storyAuthor, setStoryAuthor] = useState('');
  const [storyStatus, setStoryStatus] = useState('ĐANG RA');
  const [storyFullPrice, setStoryFullPrice] = useState('');
  const [storyTags, setStoryTags] = useState('');
  const [storySummary, setStorySummary] = useState('');
  const [storyCover, setStoryCover] = useState('');
  const [storyUploaderId, setStoryUploaderId] = useState('');

  const [selectedStoryId, setSelectedStoryId] = useState('');
  const [storyChapters, setStoryChapters] = useState([]);
  const [chapId, setChapId] = useState('');
  const [chapTitle, setChapTitle] = useState('');
  const [chapPrice, setChapPrice] = useState('0');
  const [chapReqPoints, setChapReqPoints] = useState('0');
  const [chapPaid, setChapPaid] = useState(false);
  const [chapNeedPoints, setChapNeedPoints] = useState(false);
  const [chapVip, setChapVip] = useState(false);
  const [chapContent, setChapContent] = useState('');
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const [vipCustomerId, setVipCustomerId] = useState('');
  const [vipStoryId, setVipStoryId] = useState('');
  const [vipChapterId, setVipChapterId] = useState('');
  const [vipGrantPoints, setVipGrantPoints] = useState(false);
  const [vipPointAmount, setVipPointAmount] = useState('');

  const [quickAmount, setQuickAmount] = useState('100000');
  const [quickSlots, setQuickSlots] = useState('1');
  const [quickQty, setQuickQty] = useState('1');
  const [generatedCode, setGeneratedCode] = useState('');
  const [generatedCodes, setGeneratedCodes] = useState([]);
  const [voucherFilter, setVoucherFilter] = useState('all');
  const [previewBill, setPreviewBill] = useState('');
  const [adjustCid, setAdjustCid] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustProxyDeposit, setAdjustProxyDeposit] = useState(false);

  const [annList, setAnnList] = useState([]);
  const [newAnnText, setNewAnnText] = useState('');
  const [custList, setCustList] = useState([]);
  const [custQuery, setCustQuery] = useState('');
  const [custSort, setCustSort] = useState('purchases');
  const [editorsMap, setEditorsMap] = useState({});
  const [editorCid, setEditorCid] = useState('');
  const [editorNameInput, setEditorNameInput] = useState('');
  const [editorBioInput, setEditorBioInput] = useState('');

  const [bgmUrl, setBgmUrl] = useState(currentBgm || '');
  const [headerLogo, setHeaderLogo] = useState('');
  const [loginLogo, setLoginLogo] = useState('');
  const [footerLogo, setFooterLogo] = useState('');
  const [appIcon, setAppIcon] = useState('');
  const [viewingPurchases, setViewingPurchases] = useState(null);
  const [rejectTopupModal, setRejectTopupModal] = useState(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [checkinRewards, setCheckinRewards] = useState({ 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 10, 7: 50 });
  const [roleCustomerId, setRoleCustomerId] = useState('');
  const [roleValue, setRoleValue] = useState('admin');
  const [staffRolesMap, setStaffRolesMap] = useState({});
  const [lockRoomId, setLockRoomId] = useState('');
  const [lockRoomState, setLockRoomState] = useState(false);
  const [newChatRoomName, setNewChatRoomName] = useState('');
  const [siteTags, setSiteTags] = useState([]);
  const [newSiteTag, setNewSiteTag] = useState('');

  const loadAdminData = async () => {
    setLoadingData(true);
    try {
      const [home, dash, comm] = await Promise.all([
        fetchHomeData().catch(() => ({ stories: [], bannerList: [] })),
        workerApi.adminDashboard(token),
        fetchCommunityMeta().catch(() => ({ chatRooms: [] })),
      ]);
      const vRaw = dash.vouchers || {};
      const tRaw = dash.topups || {};
      const assetsRaw = dash.assets || {};
      const rewardsRaw = dash.checkinRewards || null;
      const annRaw = dash.announcements || {};
      const custRaw = dash.customers || {};
      const walletRaw = dash.wallets || {};
      setEditorsMap(dash.editors || {});
      setStaffRolesMap(dash.roles || {});

      const aList = Object.entries(annRaw || {}).map(([id, v]) => ({
        id,
        text: String(v?.title || v?.text || ''),
        active: v?.active !== false,
        order: Number(v?.order) || 1,
      }));
      setAnnList(aList);

      const cRows = Object.entries(custRaw || {}).map(([id, c]) => {
        const w = walletRaw?.[id];
        const bal = typeof w === 'number' ? w : Number(w?.balance ?? w?.amount ?? 0) || 0;
        const booksCount = Number(c?.booksCount) || 0;
        const chapVipCount = Number(c?.chapVipCount) || 0;
        const purchasesCount = Number(c?.purchasesCount) || 0;
        return {
          id,
          name: c?.name || c?.displayName || id,
          mail: c?.email || c?.mail || '',
          balance: bal,
          booksCount,
          chapVipCount,
          purchasesCount,
          unlockScore: booksCount * 10 + purchasesCount + chapVipCount,
        };
      });
      cRows.sort((a, b) => b.balance - a.balance);
      setCustList(cRows);

      const st = home.stories || [];
      setStories(st);
      setSiteTags(Array.isArray(home.tags) ? home.tags : []);
      if (st[0]?.id && !selectedStoryId) setSelectedStoryId(st[0].id);
      if (st[0]?.id && !vipStoryId) {
        setVipStoryId(st[0].id);
        if (!vipPointAmount && Number(st[0].fullPrice) > 0) {
          setVipPointAmount(String(st[0].fullPrice));
        }
      }

      const bIds = [0, 1, 2, 3, 4].map((i) => home.bannerList?.[i]?.id || '');
      setBannerIds(bIds);

      const vList = Object.entries(vRaw || {})
        .map(([k, v]) => ({ code: k, ...(typeof v === 'object' ? v : { amount: v }) }))
        .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
        .slice(0, 100);
      setVouchers(vList);

      const tList = Object.entries(tRaw || {})
        .map(([k, v]) => ({ id: k, ...(v || {}) }))
        .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
        .slice(0, 30);
      setTopups(tList);

      const rooms = comm.chatRooms || [];
      setChatRooms(rooms);
      if (rooms[0]?.id && !lockRoomId) {
        setLockRoomId(rooms[0].id);
        setLockRoomState(Boolean(rooms[0].locked));
      }

      const nextHeader = assetsRaw?.header || '';
      const nextLogin = assetsRaw?.login || '';
      const nextFooter = assetsRaw?.footer || '';
      const nextAppIcon = assetsRaw?.appIcon || '';
      const nextRewards =
        rewardsRaw && typeof rewardsRaw === 'object'
          ? { 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 10, 7: 50, ...rewardsRaw }
          : { 1: 10, 2: 10, 3: 10, 4: 10, 5: 10, 6: 10, 7: 50 };
      const nextBgm = currentBgm || '';

      setHeaderLogo(nextHeader);
      setLoginLogo(nextLogin);
      setFooterLogo(nextFooter);
      setAppIcon(nextAppIcon);
      setCheckinRewards(nextRewards);
      if (!bgmUrl && nextBgm) setBgmUrl(nextBgm);

      setSavedSnap({
        bannerIds: bIds,
        bgmUrl: bgmUrl || nextBgm,
        headerLogo: nextHeader,
        loginLogo: nextLogin,
        footerLogo: nextFooter,
        appIcon: nextAppIcon,
        checkinRewards: nextRewards,
        annList: aList,
        chatRooms: rooms,
      });
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (token) loadAdminData();
  }, [token]);

  useEffect(() => {
    if (!token || !selectedStoryId) {
      setStoryChapters([]);
      return;
    }
    fetchStoryDetail(selectedStoryId)
      .then((d) => setStoryChapters(d?.chapters || []))
      .catch(() => setStoryChapters([]));
  }, [token, selectedStoryId]);

  useEffect(() => {
    if (currentBgm && !bgmUrl) {
      setBgmUrl(currentBgm);
      setSavedSnap((prev) => (prev ? { ...prev, bgmUrl: currentBgm } : prev));
    }
  }, [currentBgm]);

  const autoDirtyItems = [];
  if (savedSnap) {
    if (JSON.stringify(bannerIds) !== JSON.stringify(savedSnap.bannerIds)) {
      autoDirtyItems.push({
        id: 'auto_banner',
        label: 'Banner 5 truyện nổi bật',
        run: async () => {
          const items = bannerIds.map((id) => stories.find((s) => s.id === id)).filter(Boolean);
          await workerApi.saveBanner(items, token);
        },
      });
    }
    if (bgmUrl.trim() !== String(savedSnap.bgmUrl || '').trim()) {
      autoDirtyItems.push({
        id: 'auto_bgm',
        label: 'Nhạc nền',
        run: async () => {
          await workerApi.saveBgm(bgmUrl, token);
          setAudioSrc(bgmUrl.trim());
        },
      });
    }
    if (
      headerLogo !== savedSnap.headerLogo ||
      loginLogo !== savedSnap.loginLogo ||
      footerLogo !== savedSnap.footerLogo ||
      appIcon !== savedSnap.appIcon
    ) {
      autoDirtyItems.push({
        id: 'auto_assets',
        label: 'Logo trang web & icon App',
        run: () =>
          workerApi.saveSystemConfig(
            { assets: { header: headerLogo, login: loginLogo, footer: footerLogo, appIcon } },
            token
          ),
      });
    }
    if (JSON.stringify(checkinRewards) !== JSON.stringify(savedSnap.checkinRewards)) {
      autoDirtyItems.push({
        id: 'auto_checkin',
        label: 'Xu điểm danh 7 ngày',
        run: () => workerApi.saveSystemConfig({ checkinRewards }, token),
      });
    }
  }

  const allPendingChanges = [...autoDirtyItems, ...pendingOps];

  useEffect(() => {
    if (allPendingChanges.length === 0) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [allPendingChanges.length]);

  const queueOp = (key, label, run) => {
    setPendingOps((prev) => [...prev.filter((x) => x.key !== key), { id: `${key}_${Date.now()}`, key, label, run }]);
  };

  const handleConfirmSaveAll = async () => {
    setConfirmModal(null);
    setStatusMsg('');
    setBusy(true);
    try {
      for (const item of allPendingChanges) {
        await item.run();
      }
      clearStoryCache();
      setPendingOps([]);
      await loadAdminData();
      setStatusMsg(`Đã lưu ${allPendingChanges.length} thay đổi thành công.`);
    } catch (e) {
      setStatusMsg(e.message || 'Có lỗi khi lưu thay đổi.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDiscardAll = () => {
    setConfirmModal(null);
    if (savedSnap) {
      setBannerIds(savedSnap.bannerIds);
      setBgmUrl(savedSnap.bgmUrl);
      setHeaderLogo(savedSnap.headerLogo);
      setLoginLogo(savedSnap.loginLogo);
      setFooterLogo(savedSnap.footerLogo);
      setAppIcon(savedSnap.appIcon || '');
      setCheckinRewards(savedSnap.checkinRewards);
      setAnnList(savedSnap.annList);
      setChatRooms(savedSnap.chatRooms);
    }
    setPendingOps([]);
    setNewAnnText('');
    setStatusMsg('Đã hủy các thay đổi chưa lưu.');
  };

  const handleLogin = async () => {
    setAuthErr('');
    setBusy(true);
    try {
      const res = await workerApi.adminLogin(password);
      sessionStorage.removeItem('rm_admin_token');
      setToken(res.token);
      setPassword('');
    } catch (e) {
      setAuthErr(e.message || 'Sai mật khẩu quản trị');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!newPass || newPass.length < 6) {
      setStatusMsg('Mật khẩu mới cần ít nhất 6 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      setStatusMsg('Xác nhận mật khẩu mới không khớp.');
      return;
    }
    setBusy(true);
    try {
      await workerApi.adminChangePassword(token, curPass, newPass);
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      setShowChangePass(false);
      setStatusMsg('Đã đổi mật khẩu quản trị thành công.');
    } catch (err) {
      setStatusMsg(err.message || 'Không thể đổi mật khẩu.');
    } finally {
      setBusy(false);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg('cover');
    setStatusMsg('');
    try {
      const webp = await compressImageToWebp(file, 720, 0.8, 180000);
      const slugTitle = String(storyTitle || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 32);
      const savedUrl = await uploadWebpToStorage(webp, {
        folder: 'stories',
        itemId: editingStoryId || slugTitle || '',
        token,
      });
      setStoryCover(savedUrl);
      setStatusMsg(savedUrl.startsWith('https://') ? 'Đã lưu ảnh bìa.' : `Đã tối ưu ảnh bìa · ${getDataUrlKb(webp)} KB.`);
    } catch (err) {
      setStatusMsg(err.message || 'Không xử lý được ảnh bìa.');
    } finally {
      setUploadingImg('');
    }
  };

  const handleLogoUpload = (target, setter) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(target);
    setStatusMsg('');
    try {
      const webp = await compressImageToWebp(file, 480, 0.82, 95000);
      const savedUrl = await uploadWebpToStorage(webp, { folder: 'assets', itemId: target, token });
      setter(savedUrl);
      setStatusMsg(savedUrl.startsWith('https://') ? 'Đã lưu ảnh logo.' : `Đã tối ưu ảnh logo · ${getDataUrlKb(webp)} KB.`);
    } catch (err) {
      setStatusMsg(err.message || 'Không xử lý được ảnh logo.');
    } finally {
      setUploadingImg('');
    }
  };

  const handleResetStoryForm = () => {
    setEditingStoryId('');
    setStoryTitle('');
    setStoryAuthor('');
    setStoryStatus('ĐANG RA');
    setStoryFullPrice('');
    setStoryTags('');
    setStorySummary('');
    setStoryCover('');
    setStoryUploaderId('');
  };

  const handleLoadStoryForEdit = async () => {
    if (!selectedStoryId) return;
    setStatusMsg('');
    setBusy(true);
    try {
      const detail = await fetchStoryDetail(selectedStoryId);
      setEditingStoryId(selectedStoryId);
      setStoryTitle(detail.title || '');
      setStoryAuthor(detail.author || '');
      setStoryStatus(detail.status || 'ĐANG RA');
      setStoryFullPrice(detail.fullPrice ? String(detail.fullPrice) : '');
      setStoryTags((detail.tags || []).join(', '));
      setStorySummary(detail.summary || '');
      setStoryCover(detail.cover || '');
      setStoryUploaderId(detail.uploaderId || '');
      setStoryMobileView('info');
      setStatusMsg(`Đã mở truyện "${detail.title}" để chỉnh sửa.`);
    } catch {
      setStatusMsg('Không tải được thông tin truyện.');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteStory = async () => {
    setDangerModal(null);
    if (!selectedStoryId) return;
    setStatusMsg('');
    setBusy(true);
    try {
      await workerApi.deleteStory(selectedStoryId, token);
      clearStoryCache();
      if (editingStoryId === selectedStoryId) handleResetStoryForm();
      setSelectedStoryId('');
      setStatusMsg('Đã xóa truyện thành công.');
      await loadAdminData();
    } catch (e) {
      setStatusMsg(e.message || 'Xóa truyện thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStory = async () => {
    setStatusMsg('');
    setBusy(true);
    try {
      const res = await workerApi.saveStory(
        {
          storyId: editingStoryId || undefined,
          title: storyTitle,
          author: storyAuthor,
          status: storyStatus,
          fullPrice: Number(storyFullPrice) || 0,
          tags: storyTags,
          summary: storySummary,
          cover: storyCover,
          uploaderId: storyUploaderId,
        },
        token
      );
      const wasEditing = Boolean(editingStoryId);
      clearStoryCache();
      handleResetStoryForm();
      setSelectedStoryId(res.storyId);
      setStatusMsg(
        wasEditing
          ? `Đã cập nhật truyện "${res.info.title}" thành công.`
          : `Đã tạo truyện mới "${res.info.title}" thành công.`
      );
      await loadAdminData();
    } catch (e) {
      setStatusMsg(e.message || 'Lưu truyện thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadChapterForEdit = async (targetChapId) => {
    if (!selectedStoryId || !targetChapId) return;
    setStatusMsg('');
    setBusy(true);
    try {
      const res = await workerApi.adminGetChapter(selectedStoryId, targetChapId, token);
      const ch = res?.chapter || null;
      const loadedPrice = Number(ch?.price ?? 0) || 0;
      const loadedPts = Number(ch?.requiredPoints ?? ch?.pointsRequired ?? ch?.points ?? 0) || 0;
      setChapId(targetChapId);
      setChapTitle(ch?.title || '');
      setChapPrice(String(loadedPrice));
      setChapReqPoints(String(loadedPts));
      setChapPaid(loadedPrice > 0);
      setChapNeedPoints(loadedPts > 0);
      setChapVip(Boolean(ch?.vip || loadedPrice > 0 || loadedPts > 0));
      setChapContent(ch?.content || ch?.text || '');
      setStatusMsg(`Đã mở chương ${targetChapId} để chỉnh sửa.`);
    } catch {
      setStatusMsg('Không tải được nội dung chương.');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteChapter = async (targetChapId) => {
    setDangerModal(null);
    if (!selectedStoryId || !targetChapId) return;
    setStatusMsg('');
    setBusy(true);
    try {
      await workerApi.deleteChapter(selectedStoryId, targetChapId, token);
      clearStoryCache();
      setStoryChapters((prev) => prev.filter((c) => String(c.id) !== String(targetChapId)));
      if (String(chapId) === String(targetChapId)) {
        setChapId('');
        setChapTitle('');
        setChapContent('');
      }
      setStatusMsg(`Đã xóa chương ${targetChapId}.`);
    } catch (e) {
      setStatusMsg(e.message || 'Xóa chương thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveChapter = async () => {
    setStatusMsg('');
    setBusy(true);
    try {
      const priceNum = chapPaid ? Math.max(0, Number(chapPrice) || 0) : 0;
      const reqPtsNum = chapNeedPoints ? Math.max(0, Math.floor(Number(chapReqPoints) || 0)) : 0;
      await workerApi.saveChapter(
        {
          storyId: selectedStoryId,
          chapterId: chapId,
          title: chapTitle,
          price: priceNum,
          requiredPoints: reqPtsNum,
          vip: Boolean(chapVip || priceNum > 0 || reqPtsNum > 0),
          content: chapContent,
        },
        token
      );
      setChapPrice('0');
      setChapReqPoints('0');
      setChapPaid(false);
      setChapNeedPoints(false);
      setChapVip(false);
      clearStoryCache();
      const savedId = chapId;
      setChapId('');
      setChapTitle('');
      setChapContent('');
      const detail = await fetchStoryDetail(selectedStoryId).catch(() => null);
      if (detail?.chapters) setStoryChapters(detail.chapters);
      setStatusMsg(`Đã lưu chương ${savedId} thành công.`);
    } catch (e) {
      setStatusMsg(e.message || 'Lưu chương thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantVip = async () => {
    setStatusMsg('');
    setBusy(true);
    try {
      const targetStory = stories.find((s) => s.id === vipStoryId);
      const chId = vipChapterId.trim();
      const res = await workerApi.grantVip(
        {
          customerId: vipCustomerId,
          storyId: vipStoryId,
          chapterId: chId || undefined,
          title: targetStory?.title || vipStoryId,
          grantPoints: vipGrantPoints,
          pointAmount: vipGrantPoints ? Number(vipPointAmount) || 0 : 0,
        },
        token
      );
      clearStoryCache('wealth_ranking');
      const scopeLabel = chId
        ? `chương ${chId} truyện "${targetStory?.title || vipStoryId}"`
        : `trọn bộ "${targetStory?.title || vipStoryId}"`;
      const ptsInfo = res.grantPoints
        ? ` · Đã tích điểm (${Number(res.pointAmount || 0).toLocaleString('vi-VN')}đ = +${Math.floor(Number(res.pointAmount || 0) / 100000)} điểm)`
        : ' · Không tích điểm';
      setStatusMsg(`Đã cấp VIP ${scopeLabel} cho khách ${vipCustomerId}${ptsInfo}.`);
      setVipCustomerId('');
      setVipChapterId('');
    } catch (e) {
      setStatusMsg(e.message || 'Cấp VIP thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeVip = async () => {
    setStatusMsg('');
    setBusy(true);
    try {
      await workerApi.revokeVip(
        {
          customerId: vipCustomerId,
          storyId: vipStoryId,
          chapterId: vipChapterId.trim() || undefined,
        },
        token
      );
      clearStoryCache('wealth_ranking');
      setStatusMsg(
        vipChapterId.trim()
          ? `Đã gỡ VIP chương ${vipChapterId} cho khách ${vipCustomerId}.`
          : `Đã gỡ VIP trọn bộ cho khách ${vipCustomerId}.`
      );
    } catch (e) {
      setStatusMsg(e.message || 'Gỡ VIP thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustWallet = async () => {
    setStatusMsg('');
    setBusy(true);
    try {
      const numDelta = Number(adjustDelta);
      const isProxy = adjustProxyDeposit && numDelta > 0;
      const res = await workerApi.adjustWallet(
        {
          customerId: adjustCid,
          delta: numDelta,
          note: adjustNote,
          proxyDeposit: isProxy,
        },
        token
      );
      clearStoryCache('wealth_ranking');
      setCustList((prev) =>
        prev.map((c) => (c.id === adjustCid.trim() ? { ...c, balance: Number(res.balance) || 0 } : c))
      );
      setStatusMsg(
        `Đã cập nhật ví ${adjustCid}: ${res.delta > 0 ? '+' : ''}${Number(res.delta).toLocaleString('vi-VN')}đ (${
          res.proxyDeposit ? 'Nạp hộ · CÓ tính điểm' : 'Không tính điểm'
        }) · Số dư mới ${Number(res.balance).toLocaleString('vi-VN')}đ.`
      );
      setAdjustDelta('');
      setAdjustNote('');
      setAdjustProxyDeposit(false);
    } catch (e) {
      setStatusMsg(e.message || 'Điều chỉnh ví thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVoucher = async () => {
    setStatusMsg('');
    setBusy(true);
    try {
      const slotsNum = Math.max(1, Math.floor(Number(quickSlots) || 1));
      const qtyNum = Math.min(50, Math.max(1, Math.floor(Number(quickQty) || 1)));
      const res = await workerApi.createQuickVoucher(Number(quickAmount), token, slotsNum, qtyNum);
      const codes = Array.isArray(res.codes) && res.codes.length > 0 ? res.codes : res.code ? [res.code] : [];
      setGeneratedCode(codes[0] || '');
      setGeneratedCodes(codes);
      const nowTs = Date.now();
      const added = codes.map((code, idx) => ({
        code,
        amount: res.amount,
        slots: slotsNum,
        usedCount: 0,
        used: false,
        createdAt: nowTs - idx,
      }));
      setVouchers((prev) => [...added, ...prev].slice(0, 150));
      setStatusMsg(
        codes.length > 1
          ? `Đã tạo ${codes.length} mã trị giá ${Number(res.amount).toLocaleString('vi-VN')}đ · ${slotsNum} lượt/mã.`
          : `Đã tạo mã ${codes[0]} trị giá ${Number(res.amount).toLocaleString('vi-VN')}đ · ${slotsNum} lượt dùng.`
      );
    } catch (e) {
      setStatusMsg(e.message || 'Tạo mã thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAnn = (payload, okMsg) => {
    if (payload.remove) {
      setAnnList((prev) => prev.filter((x) => x.id !== payload.id));
    } else if (payload.id) {
      setAnnList((prev) => prev.map((x) => (x.id === payload.id ? { ...x, active: payload.active } : x)));
    } else if (String(payload.text || '').trim()) {
      const tempId = `draft_${Date.now()}`;
      setAnnList((prev) => [...prev, { id: tempId, text: payload.text.trim(), active: true, order: prev.length + 1 }]);
      setNewAnnText('');
    }
    const opKey = payload.id ? `ann_${payload.id}` : `ann_add_${Date.now()}`;
    queueOp(opKey, okMsg || 'Cập nhật thông báo', () => workerApi.saveAnnouncement(payload, token));
    setStatusMsg(`${okMsg} · Bấm Xác nhận lưu phía trên để áp dụng.`);
  };

  const handleSaveEditorRole = async (activeFlag, targetCid = editorCid) => {
    const cid = String(targetCid || '').trim();
    if (!cid) return;
    setBusy(true);
    setStatusMsg('');
    try {
      await workerApi.adminSaveEditor(
        {
          customerId: cid,
          active: activeFlag,
          name: editorNameInput.trim() || undefined,
          bio: editorBioInput.trim(),
        },
        token
      );
      clearStoryCache();
      setStatusMsg(activeFlag ? `Đã cấp quyền Nhà edit cho ${cid}.` : `Đã gỡ quyền Nhà edit của ${cid}.`);
      await loadAdminData();
    } catch (e) {
      setStatusMsg(e.message || 'Cập nhật quyền Nhà edit thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeVoucher = async (code) => {
    setStatusMsg('');
    setBusy(true);
    try {
      await workerApi.revokeVoucher(code, token);
      setVouchers((prev) => prev.filter((v) => v.code !== code));
      setStatusMsg(`Đã thu hồi mã ${code}.`);
    } catch (e) {
      setStatusMsg(e.message || 'Thu hồi mã thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveTopup = async (requestId, approve, reason = '') => {
    setStatusMsg('');
    setBusy(true);
    try {
      const res = await workerApi.approveTopup(requestId, approve, token, reason);
      setTopups((prev) =>
        prev.map((t) =>
          t.id === requestId ? { ...t, status: res.status, rejectReason: res.rejectReason ?? t.rejectReason } : t
        )
      );
      if (approve && res.customerId) {
        clearStoryCache('wealth_ranking');
        setCustList((prev) =>
          prev.map((c) => (c.id === res.customerId ? { ...c, balance: Number(res.balance) || c.balance } : c))
        );
      }
      setStatusMsg(
        approve
          ? 'Đã duyệt nạp chuyển khoản (+ điểm tích lũy cho khách).'
          : reason?.trim()
            ? `Đã từ chối yêu cầu nạp tiền (Lý do: ${reason.trim()}).`
            : 'Đã từ chối yêu cầu nạp tiền.'
      );
    } catch (e) {
      setStatusMsg(e.message || 'Xử lý yêu cầu thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenCustomerPurchases = async (cust) => {
    setViewingPurchases({ customer: cust, loading: true, data: null, error: '' });
    try {
      const res = await workerApi.adminCustomerPurchases(cust.id, token);
      setViewingPurchases({ customer: cust, loading: false, data: res, error: '' });
    } catch (e) {
      setViewingPurchases({ customer: cust, loading: false, data: null, error: e.message || 'Không tải được dữ liệu mua hàng.' });
    }
  };

  const handleSaveSiteTags = async (nextTags) => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await workerApi.saveTags(nextTags, token);
      setSiteTags(res.tags || nextTags);
      clearStoryCache('home_data');
      setStatusMsg('Đã lưu danh sách thể loại.');
    } catch (e) {
      setStatusMsg(e.message || 'Lưu thể loại thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminCreateRoom = async () => {
    const clean = newChatRoomName.trim();
    if (!clean) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await workerApi.addChatRoom({ name: clean }, token);
      if (res?.room) {
        clearStoryCache('community_meta');
        setChatRooms((prev) => (prev.some((r) => r.id === res.room.id) ? prev : [...prev, res.room]));
        setLockRoomId(res.room.id);
        setLockRoomState(Boolean(res.room.locked));
      }
      setNewChatRoomName('');
      setStatusMsg(`Đã tạo phòng chat "${clean}".`);
    } catch (e) {
      setStatusMsg(e.message || 'Không tạo được phòng chat.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminDeleteRoom = async (rid) => {
    if (!rid || rid === 'general') return;
    setBusy(true);
    setStatusMsg('');
    try {
      await workerApi.deleteChatRoom(rid, token);
      clearStoryCache('community_meta');
      setChatRooms((prev) => {
        const next = prev.filter((r) => r.id !== rid);
        if (lockRoomId === rid) {
          setLockRoomId(next[0]?.id || 'general');
          setLockRoomState(Boolean(next[0]?.locked));
        }
        return next;
      });
      setStatusMsg(`Đã xóa phòng chat "${rid}".`);
    } catch (e) {
      setStatusMsg(e.message || 'Không xóa được phòng chat.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSystem = (payload, okText) => {
    const opKey = payload.role
      ? `sys_role_${payload.role.customerId}`
      : payload.roomLock
      ? `sys_lock_${payload.roomLock.roomId}`
      : `sys_${Object.keys(payload).join('_')}`;
    queueOp(opKey, okText, () => workerApi.saveSystemConfig(payload, token));
    setStatusMsg(`${okText} · Bấm Xác nhận lưu phía trên để áp dụng.`);
  };

  const pendingTopupsCount = topups.filter((t) => !t.status || t.status === 'pending').length;
  const activeAnnCount = annList.filter((a) => a.active).length;
  const filteredStories = stories.filter((s) => {
    const q = storySearch.trim().toLowerCase();
    return !q || s.title.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
  });
  const filteredTopups =
    topupFilter === 'pending' ? topups.filter((t) => !t.status || t.status === 'pending') : topups;
  const selectedStoryObj = stories.find((s) => s.id === selectedStoryId);
  const liveWordCount = stripHtmlToWordCount(chapContent);

  if (!token) {
    return (
      <div className="mx-auto mt-6 max-w-sm rounded-card border border-rimuru-200 bg-white p-5 shadow-sm dark:border-rimuru-800 dark:bg-rimuru-900">
        <h1 className="text-base font-extrabold text-rimuru-700 dark:text-rimuru-300">Cổng Quản trị</h1>
        <p className="mt-1 text-xs opacity-70">Nhập mật khẩu để mở bảng điều khiển.</p>
        {authErr && (
          <div className="mt-3 rounded-btn bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-300">
            {authErr}
          </div>
        )}
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
          placeholder="Nhập mật khẩu quản trị..."
          className={`${INPUT_CLS} mt-3`}
        />
        <button
          type="button"
          disabled={busy}
          onClick={handleLogin}
          className="mt-3 w-full rounded-btn bg-rimuru-500 py-2.5 text-xs font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
        >
          {busy ? 'Đang xác thực...' : 'Mở khóa Quản trị'}
        </button>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-3.5 overflow-x-hidden pb-16 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-rimuru-200 bg-white px-3.5 py-2.5 text-xs font-semibold dark:border-rimuru-800 dark:bg-rimuru-900">
        <div className="flex min-w-0 items-center gap-1.5">
          <Link to="/" className="text-rimuru-600 hover:underline dark:text-rimuru-400">Trang chủ</Link>
          <span className="opacity-45">/</span>
          <span>Quản trị</span>
          <span className="hidden opacity-45 sm:inline">/</span>
          <span className="hidden truncate opacity-80 sm:inline">
            {ADMIN_TABS.find((x) => x.id === activeTab)?.label}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loadingData}
            onClick={loadAdminData}
            className="min-h-[34px] rounded-btn border border-rimuru-200 px-2.5 py-1 hover:border-rimuru-500 disabled:opacity-50 dark:border-rimuru-700"
          >
            {loadingData ? 'Đang tải...' : 'Làm mới'}
          </button>
          <button
            type="button"
            onClick={() => setShowChangePass((v) => !v)}
            className="min-h-[34px] rounded-btn border border-rimuru-200 px-2.5 py-1 hover:border-rimuru-500 dark:border-rimuru-700"
          >
            Đổi mật khẩu
          </button>
          <button
            type="button"
            onClick={() => {
              if (allPendingChanges.length > 0) {
                setConfirmModal('lock');
              } else {
                setToken('');
                sessionStorage.removeItem('rm_admin_token');
              }
            }}
            className="min-h-[34px] rounded-btn border border-rose-300 px-2.5 py-1 text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40"
          >
            Khóa lại
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab('wallet')}
          className={`rounded-card border p-3 text-left transition-all ${
            pendingTopupsCount > 0
              ? 'border-rose-400 bg-rose-50/80 dark:border-rose-700 dark:bg-rose-950/35'
              : 'border-rimuru-200 bg-white dark:border-rimuru-800 dark:bg-rimuru-900'
          }`}
        >
          <div className="text-[11px] font-semibold opacity-70">Nạp chờ duyệt</div>
          <div className={`mt-0.5 text-xl font-extrabold ${pendingTopupsCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-rimuru-600 dark:text-rimuru-400'}`}>
            {pendingTopupsCount}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('stories')}
          className="rounded-card border border-rimuru-200 bg-white p-3 text-left transition-all hover:border-rimuru-400 dark:border-rimuru-800 dark:bg-rimuru-900"
        >
          <div className="text-[11px] font-semibold opacity-70">Tổng số truyện</div>
          <div className="mt-0.5 text-xl font-extrabold text-rimuru-600 dark:text-rimuru-400">{stories.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className="rounded-card border border-rimuru-200 bg-white p-3 text-left transition-all hover:border-rimuru-400 dark:border-rimuru-800 dark:bg-rimuru-900"
        >
          <div className="text-[11px] font-semibold opacity-70">Khách hàng</div>
          <div className="mt-0.5 text-xl font-extrabold text-rimuru-600 dark:text-rimuru-400">{custList.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className="rounded-card border border-rimuru-200 bg-white p-3 text-left transition-all hover:border-rimuru-400 dark:border-rimuru-800 dark:bg-rimuru-900"
        >
          <div className="text-[11px] font-semibold opacity-70">Thông báo đang bật</div>
          <div className="mt-0.5 text-xl font-extrabold text-rimuru-600 dark:text-rimuru-400">{activeAnnCount}</div>
        </button>
      </div>

      {allPendingChanges.length > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-card border border-amber-400 bg-amber-50/95 px-3.5 py-3 text-xs shadow-md backdrop-blur dark:border-amber-600/70 dark:bg-amber-950/90">
          <div className="min-w-0 space-y-1">
            <div className="font-bold text-amber-800 dark:text-amber-200">
              Bạn có {allPendingChanges.length} thay đổi chưa lưu
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allPendingChanges.map((item) => (
                <span key={item.id} className="rounded-tag bg-amber-200/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
                  {item.label}
                </span>
              ))}
            </div>
          </div>
          <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmModal('discard')}
              className="flex-1 rounded-btn border border-red-400 bg-white px-3 py-2 font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 sm:flex-none dark:border-red-700 dark:bg-rimuru-900 dark:text-red-300"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmModal('save')}
              className="flex-1 rounded-btn bg-rimuru-500 px-4 py-2 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50 sm:flex-none"
            >
              Xác nhận lưu · {allPendingChanges.length}
            </button>
          </div>
        </div>
      )}

      {showChangePass && (
        <form onSubmit={handleChangePassword} className="grid gap-2.5 rounded-card border border-rimuru-200 bg-white p-4 text-xs sm:grid-cols-4 dark:border-rimuru-800 dark:bg-rimuru-900">
          <input
            type="password"
            value={curPass}
            onChange={(e) => setCurPass(e.target.value)}
            placeholder="Mật khẩu hiện tại"
            className={INPUT_CLS}
            required
          />
          <input
            type="password"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="Mật khẩu mới từ 6 ký tự"
            className={INPUT_CLS}
            required
          />
          <input
            type="password"
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            placeholder="Nhập lại mật khẩu mới"
            className={INPUT_CLS}
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-btn bg-rimuru-500 px-3 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
          >
            Lưu mật khẩu
          </button>
        </form>
      )}

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
        {ADMIN_TABS.map((t) => {
          const active = activeTab === t.id;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { setActiveTab(t.id); setStatusMsg(''); }}
              className={`relative flex shrink-0 items-center gap-1.5 rounded-btn border px-3.5 py-2 text-xs font-bold transition-all ${
                active
                  ? 'border-rimuru-500 bg-rimuru-500 text-white shadow-sm'
                  : 'border-rimuru-200 bg-white text-rimuru-800 hover:border-rimuru-400 dark:border-rimuru-800 dark:bg-rimuru-900 dark:text-rimuru-200'
              }`}
            >
              <Icon key={active ? `${t.id}-on` : `${t.id}-off`} className={`h-3.5 w-3.5 ${active ? 'animate-rm-ico-pop' : ''}`} strokeWidth={2} />
              <span>{t.label}</span>
              {t.id === 'wallet' && pendingTopupsCount > 0 && (
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${active ? 'bg-white text-rose-600' : 'bg-rose-500 text-white'}`}>
                  {pendingTopupsCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div className="flex items-center justify-between gap-2 rounded-card border border-rimuru-300 bg-rimuru-100 px-3.5 py-2.5 text-xs font-semibold text-rimuru-900 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-100">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg('')} className="shrink-0 opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      <div className="min-w-0 overflow-hidden rounded-card border border-rimuru-200 bg-white p-3 text-xs sm:p-5 dark:border-rimuru-800 dark:bg-rimuru-900">
        {loadingData && <div className="mb-3 opacity-70">Đang tải dữ liệu quản trị...</div>}

        <div key={activeTab} className="animate-rm-tab min-w-0">
        {activeTab === 'wallet' && (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <div className={CARD_CLS}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                  Duyệt nạp chuyển khoản
                </h2>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setTopupFilter('pending')}
                    className={`rounded-tag px-2.5 py-1 text-[11px] font-bold ${
                      topupFilter === 'pending'
                        ? 'bg-rimuru-500 text-white'
                        : 'border border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                    }`}
                  >
                    Chờ duyệt · {pendingTopupsCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopupFilter('all')}
                    className={`rounded-tag px-2.5 py-1 text-[11px] font-bold ${
                      topupFilter === 'all'
                        ? 'bg-rimuru-500 text-white'
                        : 'border border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                    }`}
                  >
                    Tất cả · {topups.length}
                  </button>
                </div>
              </div>

              <div className="max-h-[680px] space-y-2.5 overflow-y-auto pb-1.5 pr-0.5">
                {filteredTopups.length === 0 ? (
                  <div className="rounded-btn border border-rimuru-200 bg-white p-4 text-center opacity-70 dark:border-rimuru-800 dark:bg-rimuru-900">
                    {topupFilter === 'pending' ? 'Không có yêu cầu nạp nào đang chờ duyệt.' : 'Chưa có yêu cầu nạp nào.'}
                  </div>
                ) : (
                  filteredTopups.map((t) => {
                    const statusKey = t.status || 'pending';
                    const isPending = statusKey === 'pending';
                    return (
                      <div key={t.id} className="space-y-2.5 rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-800 dark:bg-rimuru-900">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-bold">{t.customerName || t.customerId || t.id}</div>
                            {t.customerId && <div className="truncate text-[11px] opacity-65">ID: {t.customerId}</div>}
                          </div>
                          <span
                            className={`shrink-0 rounded-tag px-2 py-0.5 text-[10px] font-bold ${
                              isPending
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                                : statusKey === 'approved'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                            }`}
                          >
                            {TOPUP_STATUS_TEXT[statusKey] || statusKey}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <strong className="text-base text-rimuru-600 dark:text-rimuru-400">
                            {Number(t.amount || 0).toLocaleString('vi-VN')}đ
                          </strong>
                          {t.createdAt ? (
                            <span className="text-[10px] opacity-60">
                              {new Date(Number(t.createdAt)).toLocaleString('vi-VN')}
                            </span>
                          ) : null}
                        </div>
                        {t.rejectReason && (
                          <div className="rounded-btn border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
                            Lý do từ chối: {t.rejectReason}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {t.billImage && (
                            <button
                              type="button"
                              onClick={() => setPreviewBill(t.billImage)}
                              className="min-h-[36px] flex-1 rounded-btn border border-rimuru-300 px-3 py-1.5 font-semibold hover:bg-rimuru-50 sm:flex-none dark:border-rimuru-700 dark:hover:bg-rimuru-800"
                            >
                              Xem ảnh bill
                            </button>
                          )}
                          {isPending && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApproveTopup(t.id, true)}
                                className="min-h-[36px] flex-1 rounded-btn bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-50 sm:flex-none"
                              >
                                Duyệt cộng ví
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejectTopupModal(t);
                                  setRejectReasonInput('');
                                }}
                                className="min-h-[36px] flex-1 rounded-btn border border-rose-300 px-3 py-1.5 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 sm:flex-none dark:border-rose-800 dark:text-rose-300"
                              >
                                Từ chối
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className={CARD_CLS}>
                <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Cộng hoặc trừ xu trực tiếp</h2>
                <div>
                  <FieldLabel>ID khách hàng</FieldLabel>
                  <input value={adjustCid} onChange={(e) => setAdjustCid(e.target.value)} placeholder="Nhập ID khách hàng..." className={INPUT_CLS} />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <FieldLabel>Số tiền cộng hoặc trừ</FieldLabel>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={adjustDelta}
                      onChange={(e) => setAdjustDelta(e.target.value)}
                      placeholder="+50000 hoặc -20000"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <FieldLabel>Ghi chú</FieldLabel>
                    <input value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="Lý do điều chỉnh..." className={INPUT_CLS} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAdjustDelta(String(amt))}
                      className="rounded-tag border border-rimuru-200 bg-white px-2.5 py-1 text-[11px] font-bold hover:border-rimuru-500 dark:border-rimuru-700 dark:bg-rimuru-900"
                    >
                      +{amt / 1000}k
                    </button>
                  ))}
                </div>
                <label className="flex cursor-pointer items-start gap-2 rounded-btn border border-rimuru-200 bg-white p-2.5 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
                  <input
                    type="checkbox"
                    checked={adjustProxyDeposit && !(Number(adjustDelta) < 0)}
                    disabled={Number(adjustDelta) < 0}
                    onChange={(e) => setAdjustProxyDeposit(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-rimuru-700 dark:text-rimuru-200">Nạp hộ cho khách (có tích điểm tích lũy)</div>
                    <div className="text-[11px] opacity-75">
                      {adjustProxyDeposit && !(Number(adjustDelta) < 0)
                        ? 'Đã bật: giao dịch này sẽ tính điểm vào Bảng Phú bà và điểm mở chương VIP.'
                        : 'Đang tắt: cộng/trừ xu thường, KHÔNG tích điểm cho khách.'}
                    </div>
                  </div>
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAdjustWallet}
                  className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50 sm:w-auto sm:px-5"
                >
                  {adjustProxyDeposit && Number(adjustDelta) > 0 ? 'Xác nhận nạp hộ (+ điểm)' : 'Cập nhật ví khách'}
                </button>
              </div>

              <div className={CARD_CLS}>
                <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Tạo mã nạp nhanh</h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <FieldLabel>Mệnh giá</FieldLabel>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={quickAmount}
                      onChange={(e) => setQuickAmount(e.target.value)}
                      placeholder="100000"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <FieldLabel>Số lượt/mã</FieldLabel>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={quickSlots}
                      onChange={(e) => setQuickSlots(e.target.value)}
                      placeholder="1"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <FieldLabel>Số lượng mã (1–50)</FieldLabel>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="50"
                      value={quickQty}
                      onChange={(e) => setQuickQty(e.target.value)}
                      placeholder="1"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setQuickAmount(String(amt))}
                        className={`rounded-tag border px-2.5 py-1 text-[11px] font-bold ${
                          String(quickAmount) === String(amt)
                            ? 'border-rimuru-500 bg-rimuru-500 text-white'
                            : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                        }`}
                      >
                        {amt / 1000}k
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {['1', '5', '10', '20'].map((qty) => (
                      <button
                        key={qty}
                        type="button"
                        onClick={() => setQuickQty(qty)}
                        className={`rounded-tag border px-2 py-1 text-[11px] font-bold ${
                          String(quickQty) === qty
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                        }`}
                      >
                        ×{qty}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreateVoucher}
                  className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50 sm:w-auto sm:px-5"
                >
                  {busy ? 'Đang tạo...' : Number(quickQty) > 1 ? `Tạo ${Math.min(50, Math.max(1, Number(quickQty) || 1))} mã nạp` : 'Tạo mã nạp'}
                </button>

                {generatedCodes.length > 0 ? (
                  <div className="space-y-2 rounded-btn border border-rimuru-400 bg-rimuru-100 p-3 text-rimuru-800 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-100">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-xs">
                        {generatedCodes.length > 1 ? `Đã tạo ${generatedCodes.length} mã nạp` : generatedCodes[0]}
                      </strong>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(generatedCodes.join('\n'));
                          setStatusMsg(`Đã sao chép ${generatedCodes.length} mã nạp.`);
                        }}
                        className="shrink-0 rounded-tag bg-white px-2.5 py-1 text-[11px] font-bold text-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                      >
                        {generatedCodes.length > 1 ? 'Sao chép tất cả' : 'Sao chép'}
                      </button>
                    </div>
                    {generatedCodes.length > 1 && (
                      <div className="max-h-28 overflow-y-auto rounded-tag bg-white/80 p-2 font-mono text-[11px] leading-relaxed dark:bg-rimuru-900/70">
                        {generatedCodes.map((c) => (
                          <div key={c}>{c}</div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : generatedCode ? (
                  <div className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-400 bg-rimuru-100 px-3 py-2 font-extrabold text-rimuru-800 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-100">
                    <span className="truncate">{generatedCode}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(generatedCode);
                        setStatusMsg(`Đã sao chép mã ${generatedCode}.`);
                      }}
                      className="shrink-0 rounded-tag bg-white px-2.5 py-1 text-[11px] font-bold text-rimuru-700 dark:bg-rimuru-900 dark:text-rimuru-200"
                    >
                      Sao chép
                    </button>
                  </div>
                ) : null}

                {(() => {
                  const filteredVouchers = vouchers.filter((v) => {
                    if (voucherFilter === 'unused') return !v.used;
                    if (voucherFilter === 'used') return Boolean(v.used);
                    return true;
                  });
                  return (
                    <div className="pt-1">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold">Danh sách mã nạp · {filteredVouchers.length}/{vouchers.length}</div>
                        <div className="flex gap-1 text-[11px]">
                          {[
                            { id: 'all', label: 'Tất cả' },
                            { id: 'unused', label: 'Chưa dùng' },
                            { id: 'used', label: 'Đã hết' },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setVoucherFilter(f.id)}
                              className={`rounded-tag border px-2 py-0.5 font-semibold ${
                                voucherFilter === f.id
                                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                                  : 'border-rimuru-200 bg-white dark:border-rimuru-700 dark:bg-rimuru-900'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="max-h-64 space-y-1.5 overflow-y-auto pb-1.5 pr-0.5">
                        {filteredVouchers.map((v) => (
                          <div key={v.code} className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-white px-2.5 py-2 dark:border-rimuru-800 dark:bg-rimuru-900">
                            <div className="min-w-0">
                              <div className="truncate font-bold">{v.code}</div>
                              <div className="text-[11px] opacity-70">
                                {Number(v.amount || 0).toLocaleString('vi-VN')}đ · {Number(v.slots) > 1 ? `${v.usedCount || 0}/${v.slots} lượt · ` : ''}{v.used ? 'Đã hết' : 'Còn dùng'}
                              </div>
                            </div>
                            <div className="flex shrink-0 gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(v.code);
                                  setStatusMsg(`Đã sao chép mã ${v.code}.`);
                                }}
                                className="rounded-tag border border-rimuru-300 px-2 py-1 text-[11px] font-semibold dark:border-rimuru-700"
                              >
                                Copy
                              </button>
                              {!v.used && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRevokeVoucher(v.code)}
                                  className="rounded-tag border border-rose-300 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:border-rose-800 dark:text-rose-300"
                                >
                                  Thu hồi
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'stories' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setStoryMobileView('chapters')}
                className={`rounded-btn py-2.5 font-bold ${
                  storyMobileView === 'chapters'
                    ? 'bg-rimuru-500 text-white'
                    : 'border border-rimuru-200 bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800/50'
                }`}
              >
                Đăng & Sửa chương
              </button>
              <button
                type="button"
                onClick={() => setStoryMobileView('info')}
                className={`rounded-btn py-2.5 font-bold ${
                  storyMobileView === 'info'
                    ? 'bg-rimuru-500 text-white'
                    : 'border border-rimuru-200 bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800/50'
                }`}
              >
                {editingStoryId ? 'Đang sửa truyện' : 'Tạo truyện mới'}
              </button>
            </div>

            <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
              <div className={`${CARD_CLS} ${storyMobileView === 'info' ? 'block' : 'hidden lg:block'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                    {editingStoryId ? 'Chỉnh sửa thông tin truyện' : 'Tạo truyện mới'}
                  </h2>
                  {editingStoryId && (
                    <button type="button" onClick={handleResetStoryForm} className="text-[11px] font-bold text-rimuru-600 hover:underline dark:text-rimuru-400">
                      Chuyển sang tạo mới
                    </button>
                  )}
                </div>

                <div>
                  <FieldLabel>Tên truyện</FieldLabel>
                  <input value={storyTitle} onChange={(e) => setStoryTitle(e.target.value)} placeholder="Nhập tên truyện..." className={INPUT_CLS} />
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <FieldLabel>Tác giả</FieldLabel>
                    <input value={storyAuthor} onChange={(e) => setStoryAuthor(e.target.value)} placeholder="Nhập tên tác giả..." className={INPUT_CLS} />
                  </div>
                  <div>
                    <FieldLabel>Trạng thái</FieldLabel>
                    <select value={storyStatus} onChange={(e) => setStoryStatus(e.target.value)} className={INPUT_CLS}>
                      <option value="ĐANG RA">ĐANG RA</option>
                      <option value="FULL">FULL</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="min-w-0">
                    <FieldLabel>Giá trọn bộ</FieldLabel>
                    <input type="number" inputMode="numeric" value={storyFullPrice} onChange={(e) => setStoryFullPrice(e.target.value)} placeholder="Nhập số tiền..." className={INPUT_CLS} />
                  </div>
                  <div className="min-w-0">
                    <FieldLabel>Thể loại (ngăn cách bởi dấu phẩy)</FieldLabel>
                    <input value={storyTags} onChange={(e) => setStoryTags(e.target.value)} placeholder="Ngôn tình, Hiện đại..." className={INPUT_CLS} />
                  </div>
                </div>

                {(() => {
                  const pool = Array.from(
                    new Set([
                      ...(siteTags || []),
                      ...stories.flatMap((s) => (Array.isArray(s.tags) ? s.tags : [])),
                    ])
                  )
                    .map((t) => String(t || '').trim())
                    .filter(Boolean);
                  if (pool.length === 0) return null;
                  const currentList = String(storyTags || '')
                    .split(/[,|]/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const currentLower = new Set(currentList.map((t) => t.toLowerCase()));
                  const toggleTag = (tag) => {
                    const low = tag.toLowerCase();
                    const next = currentLower.has(low)
                      ? currentList.filter((t) => t.toLowerCase() !== low)
                      : [...currentList, tag];
                    setStoryTags(next.join(', '));
                  };
                  return (
                    <div className="space-y-1.5 rounded-btn border border-rimuru-200 bg-white p-2.5 dark:border-rimuru-700 dark:bg-rimuru-900">
                      <div className="text-[11px] font-bold opacity-75">Chọn nhanh từ thể loại hiện có:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {pool.map((tag) => {
                          const picked = currentLower.has(tag.toLowerCase());
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => toggleTag(tag)}
                              className={`rounded-tag border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                picked
                                  ? 'border-rimuru-500 bg-rimuru-500 text-white'
                                  : 'border-rimuru-200 bg-rimuru-50 hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800'
                              }`}
                            >
                              {picked ? `✓ ${tag}` : `+ ${tag}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <FieldLabel>Nhà edit phụ trách</FieldLabel>
                  <select value={storyUploaderId} onChange={(e) => setStoryUploaderId(e.target.value)} className={INPUT_CLS}>
                    <option value="">Admin chính</option>
                    {Object.values(editorsMap || {})
                      .filter((e) => e && e.active !== false)
                      .map((e) => (
                        <option key={e.id} value={e.id}>{e.name} · {e.id}</option>
                      ))}
                  </select>
                </div>

                <div className="space-y-2 rounded-btn border border-rimuru-200 bg-white p-3 dark:border-rimuru-700 dark:bg-rimuru-900">
                  <div className="flex items-center justify-between">
                    <FieldLabel>Ảnh bìa truyện</FieldLabel>
                    {storyCover && (
                      <button type="button" onClick={() => setStoryCover('')} className="text-[11px] font-semibold text-rose-500 hover:underline">
                        Xóa ảnh
                      </button>
                    )}
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="h-24 w-[72px] shrink-0 overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800">
                      {storyCover ? (
                        <img src={storyCover} alt="Xem trước ảnh bìa" className="h-full w-full object-cover" />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-[10px] opacity-55">Chưa có ảnh</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-btn bg-rimuru-500 px-3 py-2 font-bold text-white hover:bg-rimuru-600">
                        <span>{uploadingImg === 'cover' ? 'Đang tối ưu ảnh...' : 'Chọn ảnh từ máy'}</span>
                        <input type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" disabled={Boolean(uploadingImg)} />
                      </label>
                      {storyCover.startsWith('data:image/webp') && (
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Đã tối ưu ảnh · {getDataUrlKb(storyCover)} KB
                        </div>
                      )}
                      <input
                        value={storyCover.startsWith('data:') ? '' : storyCover}
                        onChange={(e) => setStoryCover(e.target.value)}
                        placeholder="Hoặc dán đường dẫn ảnh..."
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <FieldLabel>Văn án</FieldLabel>
                  <RichTextEditor
                    value={storySummary}
                    onChange={setStorySummary}
                    minHeight={130}
                    placeholder="Nhập văn án / giới thiệu truyện (hỗ trợ định dạng & chèn ảnh)..."
                    uploadFolder="stories"
                    token={token}
                  />
                </div>

                <button
                  type="button"
                  disabled={busy || Boolean(uploadingImg)}
                  onClick={handleSaveStory}
                  className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50 sm:w-auto sm:px-5"
                >
                  {editingStoryId ? 'Lưu cập nhật truyện' : 'Đăng truyện mới'}
                </button>
              </div>

              <div className={`${CARD_CLS} ${storyMobileView === 'chapters' ? 'block' : 'hidden lg:block'}`}>
                <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                  Quản lý truyện & chương · {stories.length} bộ
                </h2>

                <div className="space-y-2">
                  <input
                    value={storySearch}
                    onChange={(e) => setStorySearch(e.target.value)}
                    placeholder="Lọc nhanh tên truyện..."
                    className={INPUT_CLS}
                  />
                  <select
                    value={selectedStoryId}
                    onChange={(e) => setSelectedStoryId(e.target.value)}
                    className={INPUT_CLS}
                  >
                    {filteredStories.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} · {s.chaptersCount} chương
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={busy || !selectedStoryId}
                      onClick={handleLoadStoryForEdit}
                      className="min-h-[38px] rounded-btn border border-rimuru-300 bg-white px-3 py-2 font-bold hover:bg-rimuru-50 disabled:opacity-50 dark:border-rimuru-700 dark:bg-rimuru-900"
                    >
                      Sửa thông tin truyện
                    </button>
                    <button
                      type="button"
                      disabled={busy || !selectedStoryId || storyChapters.length === 0}
                      onClick={() => setExportModalOpen(true)}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-btn border border-rimuru-300 bg-rimuru-50 px-3 py-2 font-bold text-rimuru-700 hover:bg-rimuru-100 disabled:opacity-50 dark:border-rimuru-700 dark:bg-rimuru-800 dark:text-rimuru-200"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>Xuất file chương</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || !selectedStoryId}
                      onClick={() =>
                        setDangerModal({
                          title: 'Xác nhận xóa truyện',
                          text: `Bạn có chắc muốn xóa bộ "${selectedStoryObj?.title || selectedStoryId}" cùng toàn bộ chương của truyện này không?`,
                          onConfirm: executeDeleteStory,
                        })
                      }
                      className="min-h-[38px] rounded-btn border border-rose-300 bg-white px-3 py-2 font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-rimuru-900 dark:text-rose-300"
                    >
                      Xóa truyện
                    </button>
                  </div>
                </div>

                <div>
                  <FieldLabel>Số chương</FieldLabel>
                  <input value={chapId} onChange={(e) => setChapId(e.target.value)} placeholder="Ví dụ: 12" className={INPUT_CLS} />
                </div>

                <div className="space-y-2">
                  <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-3 dark:border-rimuru-700 dark:bg-rimuru-800/45">
                    <label className="flex cursor-pointer items-center justify-between gap-2 font-bold text-rimuru-800 dark:text-rimuru-100">
                      <span>Thu phí chương</span>
                      <input
                        type="checkbox"
                        checked={chapPaid}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setChapPaid(on);
                          if (on) {
                            if (Number(chapPrice) <= 0) setChapPrice('2000');
                            setChapVip(true);
                          } else {
                            setChapPrice('0');
                          }
                        }}
                      />
                    </label>
                    {chapPaid && (
                      <div className="mt-2">
                        <FieldLabel>Giá chương (đồng)</FieldLabel>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          value={chapPrice}
                          onChange={(e) => setChapPrice(e.target.value)}
                          placeholder="Ví dụ: 2000"
                          className={INPUT_CLS}
                        />
                      </div>
                    )}
                  </div>

                  <div className="rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-3 dark:border-rimuru-700 dark:bg-rimuru-800/45">
                    <label className="flex cursor-pointer items-center justify-between gap-2 font-bold text-rimuru-800 dark:text-rimuru-100">
                      <span>Yêu cầu điểm VIP mở khóa</span>
                      <input
                        type="checkbox"
                        checked={chapNeedPoints}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setChapNeedPoints(on);
                          if (on) {
                            if (Number(chapReqPoints) <= 0) setChapReqPoints('1');
                            setChapVip(true);
                          } else {
                            setChapReqPoints('0');
                          }
                        }}
                      />
                    </label>
                    {chapNeedPoints && (
                      <div className="mt-2">
                        <FieldLabel>Số điểm VIP tối thiểu</FieldLabel>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          value={chapReqPoints}
                          onChange={(e) => setChapReqPoints(e.target.value)}
                          placeholder="Ví dụ: 1"
                          className={INPUT_CLS}
                        />
                      </div>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-btn border border-rimuru-200 bg-rimuru-50/70 p-3 dark:border-rimuru-700 dark:bg-rimuru-800/45">
                    <input
                      type="checkbox"
                      checked={chapVip}
                      onChange={(e) => setChapVip(e.target.checked)}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-rimuru-800 dark:text-rimuru-100">
                        Chương VIP {chapVip && !chapPaid && !chapNeedPoints ? '· Chưa xuất bản' : ''}
                      </div>
                      <div className="text-[11px] leading-snug opacity-75">
                        {chapVip && !chapPaid && !chapNeedPoints
                          ? 'Đang ở chế độ Chưa xuất bản: chỉ Admin và Nhà edit xem được.'
                          : chapVip
                            ? 'Độc giả cần mua chương hoặc đạt đủ điểm VIP để đọc.'
                            : 'Tích để khóa VIP. Nếu chưa bật thu phí và điểm VIP, chương sẽ ở trạng thái Chưa xuất bản.'}
                      </div>
                    </div>
                  </label>
                </div>

                <div>
                  <FieldLabel>Tên chương</FieldLabel>
                  <input value={chapTitle} onChange={(e) => setChapTitle(e.target.value)} placeholder="Nhập tên chương..." className={INPUT_CLS} />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-rimuru-800/85 dark:text-rimuru-200">Nội dung chương</span>
                    <span className="text-[11px] opacity-65">{liveWordCount.toLocaleString('vi-VN')} chữ</span>
                  </div>
                  <RichTextEditor
                    value={chapContent}
                    onChange={setChapContent}
                    minHeight={260}
                    placeholder="Dán hoặc soạn nội dung chương (hỗ trợ định dạng & chèn ảnh)..."
                    uploadFolder="chapters"
                    token={token}
                  />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveChapter}
                  className="w-full rounded-btn bg-rimuru-500 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50 sm:w-auto sm:px-5"
                >
                  Lưu chương
                </button>

                {storyChapters.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <div className="font-bold">Danh sách chương · {storyChapters.length}</div>
                    <div className="max-h-72 space-y-1.5 overflow-y-auto pb-1.5 pr-0.5">
                      {storyChapters.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-white px-3 py-2 dark:border-rimuru-800 dark:bg-rimuru-900">
                          <div className="min-w-0">
                            <div className="truncate font-semibold">{c.id} · {c.title}</div>
                            <div className="text-[10px] opacity-65">
                              {c.vip && Number(c.price) <= 0 && Number(c.requiredPoints || 0) <= 0
                                ? 'VIP · Chưa xuất bản'
                                : c.vip && c.price > 0
                                  ? `${Number(c.price).toLocaleString('vi-VN')}đ`
                                  : c.vip && Number(c.requiredPoints || 0) > 0
                                    ? `VIP · ${c.requiredPoints} điểm`
                                    : 'Miễn phí'}
                            </div>
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleLoadChapterForEdit(c.id)}
                              className="rounded-tag border border-rimuru-300 px-2.5 py-1 text-[11px] font-semibold dark:border-rimuru-700"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setDangerModal({
                                  title: 'Xác nhận xóa chương',
                                  text: `Bạn có chắc muốn xóa chương "${c.title}" không?`,
                                  onConfirm: () => executeDeleteChapter(c.id),
                                })
                              }
                              className="rounded-tag border border-rose-300 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:border-rose-800 dark:text-rose-300"
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'pricing' && (
          <AdminPricingManager
            stories={stories}
            selectedStoryId={selectedStoryId}
            onSelectStory={setSelectedStoryId}
            token={token}
            onStatus={setStatusMsg}
            onSaved={() => {
              if (!selectedStoryId) return;
              fetchStoryDetail(selectedStoryId)
                .then((d) => setStoryChapters(d?.chapters || []))
                .catch(() => {});
            }}
          />
        )}

        {activeTab === 'vip' && (
          <div className={`${CARD_CLS} max-w-lg`}>
            <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Cấp hoặc gỡ VIP cho khách</h2>
            <div>
              <FieldLabel>ID khách hàng</FieldLabel>
              <input value={vipCustomerId} onChange={(e) => setVipCustomerId(e.target.value)} placeholder="Nhập ID khách hàng..." className={INPUT_CLS} />
            </div>
            <div>
              <FieldLabel>Chọn bộ truyện</FieldLabel>
              <select
                value={vipStoryId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setVipStoryId(sid);
                  const stObj = stories.find((s) => s.id === sid);
                  if (!vipChapterId.trim()) {
                    setVipPointAmount(Number(stObj?.fullPrice) > 0 ? String(stObj.fullPrice) : '');
                  }
                }}
                className={INPUT_CLS}
              >
                {stories.map((s) => (
                  <option key={s.id} value={s.id}>{s.title}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Mã chương lẻ · để trống nếu cấp hoặc gỡ trọn bộ</FieldLabel>
              <input value={vipChapterId} onChange={(e) => setVipChapterId(e.target.value)} placeholder="Điền mã chương nếu chỉ cấp/gỡ 1 chương" className={INPUT_CLS} />
            </div>
            <label className="flex cursor-pointer items-start gap-2 rounded-btn border border-rimuru-200 bg-white p-2.5 text-xs dark:border-rimuru-800 dark:bg-rimuru-900">
              <input
                type="checkbox"
                checked={vipGrantPoints}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setVipGrantPoints(checked);
                  if (checked && !vipPointAmount) {
                    const stObj = stories.find((s) => s.id === vipStoryId);
                    if (Number(stObj?.fullPrice) > 0) setVipPointAmount(String(stObj.fullPrice));
                  }
                }}
                className="mt-0.5"
              />
              <div>
                <div className="font-bold text-rimuru-700 dark:text-rimuru-200">Tích cộng điểm khi cấp VIP</div>
                <div className="text-[11px] opacity-75">
                  {vipGrantPoints
                    ? 'Đang bật: cấp VIP sẽ ghi nhận điểm tích lũy theo giá trị tiền nhập bên dưới (100.000đ = 1 điểm).'
                    : 'Đang tắt: chỉ mở khóa quyền đọc VIP, KHÔNG cộng điểm tích lũy.'}
                </div>
              </div>
            </label>
            {vipGrantPoints && (
              <div>
                <FieldLabel>Giá trị tiền tính điểm (đ) · 100.000đ = 1 điểm</FieldLabel>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1000"
                  value={vipPointAmount}
                  onChange={(e) => setVipPointAmount(e.target.value)}
                  placeholder="Ví dụ: 100000"
                  className={INPUT_CLS}
                />
                {Number(vipPointAmount) > 0 && (
                  <div className="mt-1 text-[11px] font-semibold text-rimuru-600 dark:text-rimuru-300">
                    Quy đổi: +{Math.floor(Number(vipPointAmount) / 100000)} điểm tròn (phần lẻ {((Number(vipPointAmount) % 100000) || 0).toLocaleString('vi-VN')}đ cộng dồn vào tích lũy)
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button
                type="button"
                disabled={busy}
                onClick={handleGrantVip}
                className="rounded-btn bg-rimuru-500 px-4 py-2.5 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
              >
                {vipChapterId.trim() ? 'Cấp VIP chương này' : 'Cấp VIP trọn bộ'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRevokeVip}
                className="rounded-btn border border-rose-300 bg-white px-4 py-2.5 font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-rimuru-900 dark:text-rose-300"
              >
                Gỡ VIP
              </button>
            </div>
          </div>
        )}

        {activeTab === 'banner' && (
          <div className="space-y-4">
            <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Banner 5 truyện nổi bật</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {bannerIds.map((bid, idx) => {
                const picked = stories.find((s) => s.id === bid);
                return (
                  <div key={idx} className="space-y-2 rounded-btn border border-rimuru-200 bg-rimuru-50/40 p-2.5 dark:border-rimuru-800 dark:bg-rimuru-800/30">
                    <div className="font-bold text-rimuru-700 dark:text-rimuru-300">Vị trí #{idx + 1}</div>
                    <select
                      value={bid}
                      onChange={(e) => {
                        const next = [...bannerIds];
                        next[idx] = e.target.value;
                        setBannerIds(next);
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">Chọn truyện</option>
                      {stories.map((s) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                    <div className="aspect-[3/4] w-full overflow-hidden rounded-btn bg-rimuru-100/70 dark:bg-rimuru-800/60">
                      {picked?.cover ? (
                        <img src={picked.cover} alt={picked.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-[10px] opacity-55">Trống</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'customers' && (
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
            <div className={CARD_CLS}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                Thông báo chạy đầu trang · {annList.length}
              </h2>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                <input
                  value={newAnnText}
                  onChange={(e) => setNewAnnText(e.target.value)}
                  placeholder="Nhập nội dung thông báo..."
                  className={`${INPUT_CLS} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  disabled={busy || !newAnnText.trim()}
                  onClick={() => handleSaveAnn({ text: newAnnText, active: true, order: annList.length + 1 }, 'Đã thêm thông báo')}
                  className="shrink-0 rounded-btn bg-rimuru-500 px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  Thêm
                </button>
              </div>
              <div className="max-h-[420px] min-w-0 space-y-2 overflow-y-auto pb-1.5 pr-0.5">
                {annList.map((a) => (
                  <div key={a.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-white p-2.5 dark:border-rimuru-800 dark:bg-rimuru-900">
                    <span className={`min-w-0 flex-1 break-words ${a.active ? '' : 'line-through opacity-50'}`}>{a.text}</span>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveAnn({ id: a.id, text: a.text, active: !a.active, order: a.order }, a.active ? 'Đã ẩn thông báo' : 'Đã bật thông báo')}
                        className="rounded-tag border border-rimuru-300 px-2.5 py-1 text-[11px] font-semibold dark:border-rimuru-700"
                      >
                        {a.active ? 'Ẩn' : 'Hiện'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveAnn({ id: a.id, remove: true }, 'Đã xóa thông báo')}
                        className="rounded-tag border border-rose-300 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:border-rose-800 dark:text-rose-300"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className={CARD_CLS}>
              <div className="space-y-2 sm:flex sm:items-center sm:justify-between sm:gap-2 sm:space-y-0">
                <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                  Danh sách khách hàng · {custList.length}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={custSort}
                    onChange={(e) => setCustSort(e.target.value)}
                    aria-label="Sắp xếp khách hàng"
                    className={`${INPUT_CLS} sm:w-44`}
                  >
                    <option value="purchases">Mua & mở khóa nhiều nhất</option>
                    <option value="balance">Số dư cao nhất</option>
                  </select>
                  <input
                    value={custQuery}
                    onChange={(e) => setCustQuery(e.target.value)}
                    placeholder="Tìm tên hoặc ID khách..."
                    className={`${INPUT_CLS} sm:w-48`}
                  />
                </div>
              </div>
              <div className="max-h-[420px] space-y-2 overflow-y-auto pb-1.5 pr-0.5">
                {[...custList]
                  .filter((c) => {
                    const q = custQuery.trim().toLowerCase();
                    return !q || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
                  })
                  .sort((a, b) =>
                    custSort === 'purchases'
                      ? b.unlockScore - a.unlockScore || b.balance - a.balance
                      : b.balance - a.balance || b.unlockScore - a.unlockScore
                  )
                  .slice(0, 40)
                  .map((c) => (
                    <div key={c.id} className="space-y-2 rounded-btn border border-rimuru-200 bg-white px-3 py-2.5 dark:border-rimuru-800 dark:bg-rimuru-900">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 truncate font-bold">{c.name}</div>
                          <strong className="shrink-0 text-rimuru-600 dark:text-rimuru-400">{c.balance.toLocaleString('vi-VN')}đ</strong>
                        </div>
                        <div className="truncate text-[10px] opacity-65">
                          ID: {c.id} · Mở {c.booksCount} full · {c.chapVipCount} chương · {c.purchasesCount} giao dịch mua
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                        <button
                          type="button"
                          onClick={() => handleOpenCustomerPurchases(c)}
                          className="truncate rounded-tag border border-rimuru-400 bg-rimuru-50 px-1.5 py-1 text-center text-[10px] font-bold text-rimuru-700 hover:bg-rimuru-100 dark:border-rimuru-700 dark:bg-rimuru-800/70 dark:text-rimuru-200"
                        >
                          Đã mua
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(c.id).catch(() => {});
                            setStatusMsg(`Đã sao chép ID: ${c.id} (${c.name})`);
                          }}
                          className="truncate rounded-tag border border-rimuru-300 px-1.5 py-1 text-center text-[10px] font-bold hover:bg-rimuru-50 dark:border-rimuru-700 dark:hover:bg-rimuru-800"
                        >
                          Copy ID
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustCid(c.id);
                            setActiveTab('wallet');
                          }}
                          className="truncate rounded-tag border border-rimuru-300 px-1.5 py-1 text-center text-[10px] font-bold hover:bg-rimuru-50 dark:border-rimuru-700 dark:hover:bg-rimuru-800"
                        >
                          Chỉnh ví
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVipCustomerId(c.id);
                            setActiveTab('vip');
                          }}
                          className="truncate rounded-tag border border-rimuru-300 px-1.5 py-1 text-center text-[10px] font-bold hover:bg-rimuru-50 dark:border-rimuru-700 dark:hover:bg-rimuru-800"
                        >
                          Cấp VIP
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const existingEd = editorsMap?.[c.id];
                            setEditorCid(c.id);
                            setEditorNameInput(existingEd?.name || c.name || '');
                            setEditorBioInput(existingEd?.bio || '');
                          }}
                          className={`truncate rounded-tag border px-1.5 py-1 text-center text-[10px] font-bold ${
                            editorsMap?.[c.id]?.active
                              ? 'border-rimuru-500 bg-rimuru-500 text-white'
                              : 'border-rimuru-300 hover:bg-rimuru-50 dark:border-rimuru-700 dark:hover:bg-rimuru-800'
                          }`}
                        >
                          {editorsMap?.[c.id]?.active ? 'Sửa edit' : 'Nhà edit'}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className={`${CARD_CLS} lg:col-span-2`}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                Phân quyền Nhà edit · {Object.values(editorsMap || {}).filter((e) => e && e.active !== false).length}
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <FieldLabel>ID tài khoản khách</FieldLabel>
                  <input value={editorCid} onChange={(e) => setEditorCid(e.target.value)} placeholder="Nhập ID khách..." className={INPUT_CLS} />
                </div>
                <div>
                  <FieldLabel>Tên hiển thị Nhà edit</FieldLabel>
                  <input value={editorNameInput} onChange={(e) => setEditorNameInput(e.target.value)} placeholder="Bỏ trống lấy theo tên khách..." className={INPUT_CLS} />
                </div>
              </div>
              <div>
                <FieldLabel>Lời giới thiệu</FieldLabel>
                <textarea rows={2} value={editorBioInput} onChange={(e) => setEditorBioInput(e.target.value)} placeholder="Lời giới thiệu ngắn hiển thị khi độc giả bấm vào tên..." className={INPUT_CLS} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !editorCid.trim()}
                  onClick={() => handleSaveEditorRole(true)}
                  className="rounded-btn bg-rimuru-500 px-4 py-2 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
                >
                  Cấp / Lưu Nhà edit
                </button>
                <button
                  type="button"
                  disabled={busy || !editorCid.trim()}
                  onClick={() => handleSaveEditorRole(false)}
                  className="rounded-btn border border-rose-300 px-4 py-2 font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:text-rose-300"
                >
                  Gỡ quyền Nhà edit
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'system' && (
          <div className="columns-1 gap-4 space-y-4 lg:columns-2">
            <div className={`${CARD_CLS} break-inside-avoid`}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Nhạc nền</h2>
              <div>
                <FieldLabel>Đường dẫn tệp âm thanh</FieldLabel>
                <input value={bgmUrl} onChange={(e) => setBgmUrl(e.target.value)} placeholder="https://..." className={INPUT_CLS} />
              </div>
            </div>

            <div className={`${CARD_CLS} break-inside-avoid`}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Logo trang web</h2>
                {[
                  { key: 'header', label: 'Logo đầu trang', val: headerLogo, set: setHeaderLogo },
                  { key: 'login', label: 'Logo khung đăng nhập', val: loginLogo, set: setLoginLogo },
                  { key: 'footer', label: 'Logo chân trang', val: footerLogo, set: setFooterLogo },
                  { key: 'appIcon', label: 'Icon App màn hình chính (PWA)', val: appIcon, set: setAppIcon },
                ].map((item) => (
                  <div key={item.key} className="space-y-1.5 rounded-btn border border-rimuru-200 bg-white p-2.5 dark:border-rimuru-700 dark:bg-rimuru-900">
                    <div className="flex items-center justify-between">
                      <FieldLabel>{item.label}</FieldLabel>
                      {item.val && (
                        <button type="button" onClick={() => item.set('')} className="text-[11px] font-semibold text-rose-500">
                          Xóa
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-btn border border-rimuru-200 bg-rimuru-50 dark:border-rimuru-700 dark:bg-rimuru-800">
                        {item.val ? (
                          <img src={item.val} alt={item.label} className="h-full w-full object-contain" />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-[9px] opacity-50">Trống</div>
                        )}
                      </div>
                      <label className="shrink-0 cursor-pointer rounded-btn bg-rimuru-500 px-3 py-2 font-bold text-white hover:bg-rimuru-600">
                        <span>{uploadingImg === item.key ? 'Đang xử lý...' : 'Tải ảnh'}</span>
                        <input type="file" accept="image/*" onChange={handleLogoUpload(item.key, item.set)} className="hidden" disabled={Boolean(uploadingImg)} />
                      </label>
                      <input
                        value={item.val.startsWith('data:') ? '' : item.val}
                        onChange={(e) => item.set(e.target.value)}
                        placeholder="Hoặc dán link ảnh..."
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                ))}
              </div>
            <div className={`${CARD_CLS} break-inside-avoid`}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Xu thưởng Góc quà Meow</h2>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <div key={d} className="space-y-1 text-center">
                      <div className="text-[11px] font-bold">Ngày {d}</div>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={checkinRewards[d] ?? 10}
                        onChange={(e) => setCheckinRewards((prev) => ({ ...prev, [d]: Number(e.target.value) || 0 }))}
                        className="w-full rounded-btn border border-rimuru-200 bg-white px-1.5 py-2 text-center font-bold dark:border-rimuru-700 dark:bg-rimuru-900"
                      />
                    </div>
                  ))}
                </div>
              </div>

            <div className={`${CARD_CLS} break-inside-avoid`}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">Phân quyền & Góc trò chuyện</h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input value={roleCustomerId} onChange={(e) => setRoleCustomerId(e.target.value)} placeholder="ID thành viên..." className={INPUT_CLS} />
                  <select value={roleValue} onChange={(e) => setRoleValue(e.target.value)} className={INPUT_CLS}>
                    <option value="admin">Quản trị viên</option>
                    <option value="owner">Chủ phòng</option>
                    <option value="">Gỡ quyền</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy || !roleCustomerId.trim()}
                    onClick={() => handleSaveSystem({ role: { customerId: roleCustomerId, role: roleValue } }, 'Cập nhật quyền thành viên')}
                    className="rounded-btn bg-rimuru-500 px-4 py-2.5 font-bold text-white disabled:opacity-50"
                  >
                    Áp dụng
                  </button>
                </div>

                {(() => {
                  const roleEntries = Object.entries(staffRolesMap || {})
                    .map(([rawId, info]) => {
                      let id = rawId;
                      try {
                        id = decodeURIComponent(rawId);
                      } catch {}
                      const role = String(info?.role || '').toLowerCase();
                      const cust = custList.find((c) => c.id === id || c.id === rawId);
                      return { id, rawId, role, name: cust?.name || id };
                    })
                    .filter((x) => x.role)
                    .sort((a, b) => a.role.localeCompare(b.role));
                  if (roleEntries.length === 0) {
                    return <div className="text-[11px] opacity-65">Chưa có tài khoản nào được cấp quyền Admin / Chủ phòng.</div>;
                  }
                  const roleBadge = {
                    owner: 'bg-amber-500 text-white',
                    admin: 'bg-rimuru-500 text-white',
                    editor: 'bg-emerald-500 text-white',
                  };
                  const roleLabel = {
                    owner: 'Chủ phòng',
                    admin: 'Admin',
                    editor: 'Nhà edit',
                  };
                  return (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-btn border border-rimuru-200 bg-white p-2 dark:border-rimuru-800 dark:bg-rimuru-900">
                      <div className="text-[11px] font-bold opacity-75">Danh sách đang có quyền · {roleEntries.length}</div>
                      {roleEntries.map((item) => (
                        <div key={item.rawId} className="flex items-center justify-between gap-2 rounded-tag border border-rimuru-100 bg-rimuru-50/70 px-2.5 py-1.5 text-[11px] dark:border-rimuru-800 dark:bg-rimuru-800/40">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-bold">{item.name}</span>
                              <span className={`shrink-0 rounded-tag px-1.5 py-0 text-[9px] font-bold ${roleBadge[item.role] || 'bg-slate-500 text-white'}`}>
                                {roleLabel[item.role] || item.role}
                              </span>
                            </div>
                            <div className="truncate text-[10px] opacity-65">ID: {item.id}</div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRoleCustomerId(item.id);
                                setRoleValue(item.role === 'owner' ? 'owner' : 'admin');
                              }}
                              className="rounded border border-rimuru-300 px-2 py-0.5 text-[10px] font-semibold hover:bg-white dark:border-rimuru-700"
                            >
                              Chọn
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setStaffRolesMap((prev) => {
                                  const next = { ...prev };
                                  delete next[item.rawId];
                                  return next;
                                });
                                handleSaveSystem({ role: { customerId: item.id, role: '' } }, `Gỡ quyền ${item.id}`);
                              }}
                              className="rounded border border-rose-300 px-2 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                            >
                              Gỡ
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {chatRooms.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={lockRoomId}
                      onChange={(e) => {
                        const rid = e.target.value;
                        setLockRoomId(rid);
                        const r = chatRooms.find((x) => x.id === rid);
                        setLockRoomState(Boolean(r?.locked));
                      }}
                      className={`${INPUT_CLS} min-w-[140px] flex-1`}
                    >
                      {chatRooms.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const nextLock = !lockRoomState;
                        setLockRoomState(nextLock);
                        handleSaveSystem({ roomLock: { roomId: lockRoomId, locked: nextLock } }, nextLock ? 'Khóa phòng trò chuyện' : 'Mở phòng trò chuyện');
                      }}
                      className="shrink-0 rounded-btn border border-rimuru-300 bg-white px-3.5 py-2 font-bold dark:border-rimuru-700 dark:bg-rimuru-900"
                    >
                      {lockRoomState ? 'Mở khóa phòng' : 'Khóa phòng'}
                    </button>
                    {lockRoomId && lockRoomId !== 'general' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdminDeleteRoom(lockRoomId)}
                        className="shrink-0 rounded-btn border border-rose-300 bg-white px-3 py-2 font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-rimuru-900 dark:text-rose-300"
                      >
                        Xóa phòng
                      </button>
                    )}
                  </div>
                )}

                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <input
                    value={newChatRoomName}
                    onChange={(e) => setNewChatRoomName(e.target.value)}
                    placeholder="Tên phòng chat mới..."
                    maxLength={55}
                    className={`${INPUT_CLS} min-w-0 flex-1`}
                  />
                  <button
                    type="button"
                    disabled={busy || !newChatRoomName.trim()}
                    onClick={handleAdminCreateRoom}
                    className="shrink-0 rounded-btn bg-rimuru-500 px-3.5 py-2 font-bold text-white disabled:opacity-50"
                  >
                    + Thêm phòng
                  </button>
                </div>
              </div>

            <div className={`${CARD_CLS} break-inside-avoid`}>
              <h2 className="text-sm font-extrabold text-rimuru-700 dark:text-rimuru-300">
                Quản lý thể loại ({siteTags.length})
              </h2>
                <div className="flex min-w-0 gap-2">
                  <input
                    value={newSiteTag}
                    onChange={(e) => setNewSiteTag(e.target.value)}
                    placeholder="Nhập tên thể loại mới..."
                    maxLength={40}
                    className={`${INPUT_CLS} min-w-0 flex-1`}
                  />
                  <button
                    type="button"
                    disabled={busy || !newSiteTag.trim()}
                    onClick={() => {
                      const val = newSiteTag.trim();
                      if (!val) return;
                      const next = Array.from(new Set([...siteTags, val]));
                      setNewSiteTag('');
                      handleSaveSiteTags(next);
                    }}
                    className="shrink-0 rounded-btn bg-rimuru-500 px-3.5 py-2 font-bold text-white disabled:opacity-50"
                  >
                    + Thêm
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {siteTags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-tag border border-rimuru-200 bg-white px-2.5 py-1 text-[11px] font-semibold dark:border-rimuru-700 dark:bg-rimuru-900"
                    >
                      <span>{t}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveSiteTags(siteTags.filter((x) => x !== t))}
                        aria-label={`Xóa thể loại ${t}`}
                        className="text-rose-500 hover:font-bold"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              </div>
          </div>
        )}
        </div>
      </div>

      <ChapterExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        storyId={selectedStoryId}
        storyTitle={selectedStoryObj?.title || selectedStoryId}
        chapters={storyChapters}
        token={token}
      />

      {previewBill && (
        <div
          className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setPreviewBill('')}
        >
          <div
            className="animate-rm-modal w-full max-w-lg space-y-3 rounded-card border border-rimuru-200 bg-white p-4 dark:border-rimuru-800 dark:bg-rimuru-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Ảnh chuyển khoản</span>
              <button type="button" onClick={() => setPreviewBill('')} className="rounded-btn border border-rimuru-200 px-2.5 py-1 dark:border-rimuru-700">
                Đóng
              </button>
            </div>
            <img src={previewBill} alt="Ảnh chuyển khoản" className="max-h-[75vh] w-full rounded-btn object-contain" />
          </div>
        </div>
      )}

      {confirmModal && (
        <div className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="animate-rm-modal w-full max-w-md space-y-4 rounded-card border border-rimuru-200 bg-white p-5 text-xs shadow-xl dark:border-rimuru-800 dark:bg-rimuru-900">
            <div className="text-sm font-bold">
              {confirmModal === 'save' && 'Xác nhận lưu thay đổi'}
              {confirmModal === 'discard' && 'Xác nhận hủy thay đổi'}
              {confirmModal === 'lock' && 'Bạn còn thay đổi chưa lưu'}
            </div>
            <div className="space-y-2 opacity-85">
              {confirmModal === 'save' && (
                <>
                  <p>Áp dụng đồng loạt {allPendingChanges.length} thay đổi sau:</p>
                  <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4">
                    {allPendingChanges.map((item) => (
                      <li key={item.id}>{item.label}</li>
                    ))}
                  </ul>
                </>
              )}
              {confirmModal === 'discard' && (
                <p>Hủy toàn bộ {allPendingChanges.length} thay đổi chưa lưu và khôi phục dữ liệu ban đầu?</p>
              )}
              {confirmModal === 'lock' && (
                <p>Bạn còn {allPendingChanges.length} thay đổi chưa lưu. Khóa ngay sẽ bỏ các thay đổi nháp này.</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="rounded-btn border border-rimuru-200 px-3 py-2 font-semibold dark:border-rimuru-700"
              >
                Quay lại
              </button>
              {confirmModal === 'save' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmSaveAll}
                  className="rounded-btn bg-rimuru-500 px-4 py-2 font-bold text-white hover:bg-rimuru-600 disabled:opacity-50"
                >
                  Lưu tất cả
                </button>
              )}
              {confirmModal === 'discard' && (
                <button
                  type="button"
                  onClick={handleConfirmDiscardAll}
                  className="rounded-btn bg-red-500 px-4 py-2 font-bold text-white hover:bg-red-600"
                >
                  Đồng ý hủy
                </button>
              )}
              {confirmModal === 'lock' && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModal(null);
                    handleConfirmDiscardAll();
                    setToken('');
                    sessionStorage.removeItem('rm_admin_token');
                  }}
                  className="rounded-btn bg-red-500 px-4 py-2 font-bold text-white hover:bg-red-600"
                >
                  Khóa & bỏ nháp
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {dangerModal && (
        <div className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="animate-rm-modal w-full max-w-sm space-y-4 rounded-card border border-rose-300 bg-white p-5 text-xs shadow-xl dark:border-rose-800 dark:bg-rimuru-900">
            <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{dangerModal.title}</div>
            <p className="opacity-85">{dangerModal.text}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDangerModal(null)}
                className="rounded-btn border border-rimuru-200 px-3 py-2 font-semibold dark:border-rimuru-700"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={dangerModal.onConfirm}
                className="rounded-btn bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectTopupModal && (
        <div
          className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setRejectTopupModal(null)}
        >
          <div
            className="animate-rm-modal w-full max-w-md space-y-3 rounded-card border border-rose-300 bg-white p-5 text-xs shadow-xl dark:border-rose-800 dark:bg-rimuru-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-extrabold text-rose-600 dark:text-rose-400">
              Từ chối đơn nạp · {Number(rejectTopupModal.amount || 0).toLocaleString('vi-VN')}đ
            </div>
            <p className="opacity-80">
              Khách: <b>{rejectTopupModal.customerName || rejectTopupModal.customerId}</b>
              {rejectTopupModal.customerId ? ` (${rejectTopupModal.customerId})` : ''}
            </p>
            <div>
              <FieldLabel>Lý do từ chối (gửi vào thông báo cho khách)</FieldLabel>
              <textarea
                rows={3}
                maxLength={300}
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                placeholder="Nhập lý do từ chối (ví dụ: Chưa nhận được tiền chuyển khoản)..."
                className={INPUT_CLS}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Chưa nhận được tiền chuyển khoản',
                'Sai số tiền hoặc nội dung chuyển khoản',
                'Ảnh biên lai bị mờ hoặc thiếu thông tin',
              ].map((presetText) => (
                <button
                  key={presetText}
                  type="button"
                  onClick={() => setRejectReasonInput(presetText)}
                  className="rounded-tag border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-[10px] font-semibold hover:border-rimuru-400 dark:border-rimuru-700 dark:bg-rimuru-800"
                >
                  {presetText}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectTopupModal(null)}
                className="rounded-btn border border-rimuru-200 px-3 py-2 font-semibold dark:border-rimuru-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const targetId = rejectTopupModal.id;
                  const reasonText = rejectReasonInput.trim();
                  setRejectTopupModal(null);
                  await handleApproveTopup(targetId, false, reasonText);
                }}
                className="rounded-btn bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Xác nhận từ chối
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingPurchases && (
        <div
          className="animate-rm-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
          onClick={() => setViewingPurchases(null)}
        >
          <div
            className="animate-rm-modal flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-card border border-rimuru-200 bg-white text-xs shadow-2xl dark:border-rimuru-700 dark:bg-rimuru-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-rimuru-200 px-4 py-3 dark:border-rimuru-800">
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold text-rimuru-700 dark:text-rimuru-200">
                  Lịch sử mua & VIP · {viewingPurchases.customer?.name}
                </div>
                <div className="truncate text-[11px] opacity-65">ID: {viewingPurchases.customer?.id}</div>
              </div>
              <button
                type="button"
                onClick={() => setViewingPurchases(null)}
                className="rounded-btn border border-rimuru-200 px-2.5 py-1 font-bold dark:border-rimuru-700"
              >
                ✕
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              {viewingPurchases.loading ? (
                <div className="py-10 text-center opacity-70">Đang tải danh sách truyện & chương đã mua...</div>
              ) : viewingPurchases.error ? (
                <div className="rounded-btn bg-rose-50 p-3 font-semibold text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
                  {viewingPurchases.error}
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <div className="font-extrabold text-rimuru-700 dark:text-rimuru-300">
                      Truyện Full đã mở · {viewingPurchases.data?.fullBooks?.length || 0}
                    </div>
                    {(viewingPurchases.data?.fullBooks || []).length === 0 ? (
                      <div className="opacity-65">Chưa mở truyện Full nào.</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {viewingPurchases.data.fullBooks.map((b) => (
                          <span
                            key={b.storyId}
                            className="rounded-tag border border-rimuru-200 bg-rimuru-50 px-2 py-1 text-[11px] font-bold dark:border-rimuru-700 dark:bg-rimuru-800"
                          >
                            {b.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-extrabold text-rimuru-700 dark:text-rimuru-300">
                      Chương lẻ VIP đã mở
                    </div>
                    {(viewingPurchases.data?.chapterVips || []).length === 0 ? (
                      <div className="opacity-65">Chưa mở chương lẻ VIP nào.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {viewingPurchases.data.chapterVips.map((item) => (
                          <div
                            key={item.storyId}
                            className="rounded-btn border border-rimuru-200 bg-rimuru-50/60 p-2 dark:border-rimuru-800 dark:bg-rimuru-800/40"
                          >
                            <div className="font-bold">{item.title}</div>
                            <div className="mt-0.5 text-[11px] opacity-80">
                              {item.chapterIds.length} chương: {item.chapterIds.join(', ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-extrabold text-rimuru-700 dark:text-rimuru-300">
                      Giao dịch mua · {viewingPurchases.data?.purchases?.length || 0}
                    </div>
                    {(viewingPurchases.data?.purchases || []).length === 0 ? (
                      <div className="opacity-65">Chưa có lịch sử giao dịch mua.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {viewingPurchases.data.purchases.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 rounded-btn border border-rimuru-200 bg-white px-2.5 py-2 dark:border-rimuru-800 dark:bg-rimuru-900"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold">{p.title || p.storyId}</div>
                              <div className="truncate text-[10px] opacity-70">
                                {p.type === 'full' ? 'Mua trọn bộ' : `Chương ${p.chapterId}${p.chapterTitle ? ` · ${p.chapterTitle}` : ''}`}
                                {p.createdAt > 0 ? ` · ${new Date(p.createdAt).toLocaleString('vi-VN')}` : ''}
                              </div>
                            </div>
                            <strong className="shrink-0 text-rimuru-600 dark:text-rimuru-300">
                              {p.price > 0 ? `${p.price.toLocaleString('vi-VN')}đ` : 'VIP'}
                            </strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
