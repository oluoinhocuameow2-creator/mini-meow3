import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCMUFJMj74GHONpCj3thoTIc2TfZyc91b8',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'olncm-fa88c.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'olncm-fa88c',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:1047257801200:web:d051244e609b2285ddbd35',
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const rtdb = getDatabase(app);
export const firebaseAuth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const DB_PATHS = {
  stories: 'stories',
  storyCatalog: 'storyCatalog',
  featuredBanner: 'featuredBanner',
  customers: 'customers',
  wallet: 'meowWallet',
  walletTx: 'meowWalletTransactions',
  topupRequests: 'meowTopupRequests',
  vouchers: 'meowVouchers',
  voucherBatches: 'meowVoucherBatches',
  voucherHistory: 'meowVoucherHistory',
  purchases: 'meowPurchases',
  vipGrants: 'meowVipPointGrants',
  chatRooms: 'meowChat/rooms',
  chatMessages: 'meowChat/messages',
  chatRoles: 'meowChat/roles',
  storyComments: 'meowStoryComments',
  storyReactions: 'meowStoryReactions',
  dailyCheckin: 'meowDailyCheckin',
  announcements: 'meowAnnouncements',
  tags: 'settings/tags',
  adminAssets: 'miniMeowAdminConfig/assets',
  checkinRewards: 'miniMeowAdminConfig/checkinRewards',
  bgmSettings: 'miniMeowAdminConfig/bgm',
};
