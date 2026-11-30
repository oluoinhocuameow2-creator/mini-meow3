const API_BASE = import.meta.env.VITE_API_BASE || '/api';
export const CUSTOMER_TOKEN_KEY = 'meow_customer_token_v2';
export const HUMAN_GATE_KEY = 'meow_human_gate_v1';

function getCustomerToken() {
  try {
    return localStorage.getItem(CUSTOMER_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function getHumanGateToken() {
  try {
    return sessionStorage.getItem(HUMAN_GATE_KEY) || '';
  } catch {
    return '';
  }
}

export function setHumanGateToken(token) {
  try {
    if (token) sessionStorage.setItem(HUMAN_GATE_KEY, token);
    else sessionStorage.removeItem(HUMAN_GATE_KEY);
  } catch {}
}

const EDITOR_SHARED_ADMIN_PATHS = new Set([
  '/admin/story/save',
  '/admin/chapter/save',
  '/admin/chapter/delete',
  '/admin/pricing/chapters',
  '/admin/pricing/bulk',
  '/admin/chapter',
  '/admin/chapters/export',
]);

async function requestJson(method, path, body, token) {
  const headers = {};
  const cleanPath = String(path || '').split('?')[0];
  const allowCustomerAuth = !cleanPath.startsWith('/admin/') || EDITOR_SHARED_ADMIN_PATHS.has(cleanPath);
  const authToken = token || (allowCustomerAuth ? getCustomerToken() : '');
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const gateToken = getHumanGateToken();
  if (gateToken) headers['X-Meow-Gate'] = gateToken;
  const init = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${path}`, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    if (data.code) err.code = data.code;
    err.payload = data;
    throw err;
  }
  return data;
}

const postJson = (path, body, token) => requestJson('POST', path, body, token);
const getWorkerJson = (path, token) => requestJson('GET', path, undefined, token);
const deleteWorkerJson = (path, body, token) => requestJson('DELETE', path, body, token);

export const workerApi = {
  securityConfig: () => getWorkerJson('/security/config'),
  verifyGate: (turnstileToken) => postJson('/security/verify-gate', { turnstileToken }),
  authLogin: (identity, customerId, turnstileToken = '') =>
    postJson('/auth/login', { identity, customerId, turnstileToken }),
  authRegister: (payload) => postJson('/auth/register', payload),
  authGoogle: (payload) => postJson('/auth/google', payload),
  adminLogin: (password, turnstileToken = '') =>
    postJson('/admin/login', { password, turnstileToken }),
  adminChangePassword: (token, currentPassword, newPassword) =>
    postJson('/admin/change-password', { currentPassword, newPassword }, token),
  createQuickVoucher: (amount, token, slots = 1, quantity = 1) =>
    postJson('/admin/voucher/create', { amount, slots, quantity }, token),
  revokeVoucher: (code, token) =>
    postJson('/admin/voucher/revoke', { code }, token),
  approveTopup: (requestId, approve, token, reason = '') =>
    postJson('/admin/topup/approve', { requestId, approve, reason }, token),
  grantVip: (payload, token) => postJson('/admin/vip/grant', payload, token),
  revokeVip: (payload, token) => postJson('/admin/vip/revoke', payload, token),
  adjustWallet: (payload, token) => postJson('/admin/wallet/adjust', payload, token),
  saveStory: (payload, token) => postJson('/admin/story/save', payload, token),
  deleteStory: (storyId, token) => postJson('/admin/story/delete', { storyId }, token),
  saveChapter: (payload, token) => postJson('/admin/chapter/save', payload, token),
  deleteChapter: (storyId, chapterId, token) =>
    postJson('/admin/chapter/delete', { storyId, chapterId }, token),
  getPricingChapters: (storyId, token) =>
    getWorkerJson(`/admin/pricing/chapters?storyId=${encodeURIComponent(storyId)}`, token),
  bulkPrice: (payload, token) => postJson('/admin/pricing/bulk', payload, token),
  saveBanner: (items, token) => postJson('/admin/banner/save', { items }, token),
  saveTags: (tags, token) => postJson('/admin/tags/save', { tags }, token),
  saveAnnouncement: (payload, token) => postJson('/admin/announcements/save', payload, token),
  saveSystemConfig: (payload, token) => postJson('/admin/system/save', payload, token),
  adminSaveEditor: (payload, token) => postJson('/admin/editor/save', payload, token),
  saveEditorProfile: (payload) => postJson('/editor/profile', payload),
  saveBgm: (url, token) => postJson('/admin/bgm', { url }, token),
  updateProfile: (payload) => postJson('/customer/update-profile', payload),
  changeIdentity: (payload) => postJson('/customer/change-identity', payload),
  deleteAccount: (customerId, confirmText) =>
    postJson('/customer/delete-account', { customerId, confirmText }),
  redeemVoucher: (customerId, code, turnstileToken = '') =>
    postJson('/wallet/redeem', { customerId, code, turnstileToken }),
  donateToEditor: (payload) => postJson('/wallet/donate', payload),
  checkin: (customerId) => postJson('/checkin', { customerId }),
  saveWebSettings: (customerId, settings) =>
    postJson('/web-settings', { customerId, settings }),
  uploadMedia: (payload, token) => postJson('/media/upload', payload, token),
  submitTopup: (payload) => postJson('/wallet/topup', payload),
  purchaseStory: (payload) => postJson('/wallet/purchase', payload),
  purchaseBulk: (payload) => postJson('/wallet/purchase-bulk', payload),
  redeemPoints: (customerId, points) => postJson('/wallet/points/redeem', { customerId, points }),
  recordView: (payload) => postJson('/story/view', payload),
  readChapter: (storyId, chapterId, customerId) =>
    postJson('/chapter/read', { storyId, chapterId, customerId }),
  getChapterCommunity: (storyId, chapterId, customerId) =>
    getWorkerJson(
      `/chapter/community?storyId=${encodeURIComponent(storyId)}&chapterId=${encodeURIComponent(chapterId)}${
        customerId ? `&customerId=${encodeURIComponent(customerId)}` : ''
      }`
    ),
  toggleChapterLike: (storyId, chapterId, customerId) =>
    postJson('/chapter/like', { storyId, chapterId, customerId }),
  postChapterComment: (payload) => postJson('/chapter/comment', payload),
  deleteChapterComment: (payload) => deleteWorkerJson('/chapter/comment', payload),
  adminDashboard: (token) => getWorkerJson('/admin/dashboard', token),
  adminCustomerPurchases: (customerId, token) =>
    getWorkerJson(`/admin/customer/purchases?customerId=${encodeURIComponent(customerId)}`, token),
  publicHome: () => getWorkerJson('/public/home'),
  publicRecentComments: () => getWorkerJson('/public/recent-comments'),
  publicRanking: () => getWorkerJson('/public/ranking'),
  storyWords: (storyId) =>
    getWorkerJson(`/public/story-words?storyId=${encodeURIComponent(storyId)}`),
  customerMe: (customerId) =>
    getWorkerJson(`/customer/me${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
  customerNotifications: () => getWorkerJson('/customer/notifications'),
  markNotificationsRead: (id = '') => postJson('/customer/notifications/read', { id }),
  walletExtra: (customerId) =>
    getWorkerJson(`/customer/wallet-extra${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
  clearReadingHistory: (customerId) =>
    deleteWorkerJson(`/customer/reading-history${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
  toggleFollow: (customerId, storyId, shouldFollow) =>
    postJson('/story/follow', { customerId, storyId, shouldFollow }),
  postComment: (storyId, payload) => postJson('/story/comment', { storyId, ...payload }),
  postReply: (storyId, commentId, payload) => postJson('/story/reply', { storyId, commentId, ...payload }),
  deleteReply: (storyId, commentId, replyId, customerId) =>
    deleteWorkerJson('/story/reply', { storyId, commentId, replyId, customerId }),
  deleteComment: (storyId, commentId, customerId) =>
    deleteWorkerJson('/story/comment', { storyId, commentId, customerId }),
  setReaction: (storyId, userKey, emoji) => postJson('/story/reaction', { storyId, userKey, emoji }),
  sendChat: (payload) => postJson('/chat/send', payload),
  editChat: (payload) => postJson('/chat/edit', payload),
  deleteChatMessage: (payload) => deleteWorkerJson('/chat/message', payload),
  reactChat: (payload) => postJson('/chat/react', payload),
  addChatRoom: (payload, token) => postJson('/chat/room', payload, token),
  deleteChatRoom: (roomId, token) => deleteWorkerJson('/chat/room', { roomId }, token),
  lockChatRoom: (payload) => postJson('/chat/room-lock', payload),
  getMiniGames: () => getWorkerJson('/minigames'),
  saveMiniGame: (game, data) => postJson('/minigames', { game, data }),
  likeChat: (payload) => postJson('/chat/like', payload),
  pinChat: (payload) => postJson('/chat/pin', payload),
  customerWallet: (customerId) =>
    getWorkerJson(`/customer/wallet${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
  adminGetChapter: (storyId, chapterId, token) =>
    getWorkerJson(
      `/admin/chapter?storyId=${encodeURIComponent(storyId)}&chapterId=${encodeURIComponent(chapterId)}`,
      token
    ),
  exportChapters: (storyId, token) =>
    getWorkerJson(`/admin/chapters/export?storyId=${encodeURIComponent(storyId)}`, token),
  checkinStatus: (customerId) =>
    getWorkerJson(`/checkin/status${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
  getWebSettings: (customerId) =>
    getWorkerJson(`/web-settings${customerId ? `?customerId=${encodeURIComponent(customerId)}` : ''}`),
};
