import { createContext, useContext, useEffect, useState } from 'react';
import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { firebaseAuth, googleProvider } from '../services/firebase';
import { CUSTOMER_TOKEN_KEY, workerApi } from '../services/api';

const AuthContext = createContext(null);
const STORAGE_KEY = 'meow_customer_v2';

export function AuthProvider({ children }) {
  const [customer, setCustomer] = useState(() => {
    try {
      const savedUser = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      const savedToken = localStorage.getItem(CUSTOMER_TOKEN_KEY) || '';
      if (savedUser && !savedToken) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return savedUser;
    } catch {
      return null;
    }
  });
  const [balance, setBalance] = useState(0);

  const saveLocalCustomer = (user, token = null) => {
    setCustomer(user);
    if (user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
      if (token) localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(CUSTOMER_TOKEN_KEY);
    }
  };

  const refreshWallet = async (cid) => {
    if (!cid) {
      setBalance(0);
      return;
    }
    try {
      const res = await workerApi.customerWallet(cid);
      const val = Number(res?.balance || 0);
      setBalance(Number.isFinite(val) ? val : 0);
      if (res?.profile && res.profile.id === cid) {
        setCustomer((prev) => {
          if (!prev || prev.id !== cid) return prev;
          const nextName = res.profile.name || prev.name;
          const nextMail = res.profile.mail ?? prev.mail;
          const nextAvatar = res.profile.profileAvatar ?? prev.profileAvatar;
          if (nextName === prev.name && nextMail === prev.mail && nextAvatar === prev.profileAvatar) {
            return prev;
          }
          const merged = { ...prev, name: nextName, mail: nextMail, profileAvatar: nextAvatar };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      }
    } catch {
      setBalance(0);
    }
  };

  useEffect(() => {
    if (customer?.id) {
      refreshWallet(customer.id);
    } else {
      setBalance(0);
    }
  }, [customer?.id]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== STORAGE_KEY && e.key !== CUSTOMER_TOKEN_KEY) return;
      try {
        const nextUser = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        setCustomer(nextUser);
        if (nextUser?.id) {
          refreshWallet(nextUser.id);
        } else {
          setBalance(0);
        }
      } catch {}
    };
    const onVis = () => {
      if (!document.hidden && customer?.id) {
        refreshWallet(customer.id);
      }
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [customer?.id]);

  useEffect(() => {
    let active = true;
    getRedirectResult(firebaseAuth)
      .then(async (cred) => {
        const gUser = cred?.user;
        if (!active || !gUser) return;
        const idToken = await gUser.getIdToken();
        const res = await workerApi.authGoogle({
          idToken,
          displayName: gUser.displayName || '',
          photoURL: gUser.photoURL || '',
        });
        if (!active) return;
        saveLocalCustomer(res.customer, res.token);
        await refreshWallet(res.customer.id);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loginWithId = async (identity, customerId, turnstileToken = '') => {
    const res = await workerApi.authLogin(identity, customerId, turnstileToken);
    saveLocalCustomer(res.customer, res.token);
    await refreshWallet(res.customer.id);
    return res.customer;
  };

  const loginWithGoogle = async () => {
    let cred = null;
    try {
      cred = await signInWithPopup(firebaseAuth, googleProvider);
    } catch (err) {
      const code = String(err?.code || '');
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(firebaseAuth, googleProvider);
        return null;
      }
      if (code === 'auth/unauthorized-domain') {
        throw new Error(
          `Tên miền ${window.location.hostname} chưa được thêm vào Firebase Authorized Domains.`
        );
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Lỗi kết nối mạng khi xác thực Google. Vui lòng thử lại.');
      }
      throw err;
    }
    const gUser = cred?.user;
    if (!gUser) throw new Error('Không lấy được thông tin tài khoản Google.');
    const idToken = await gUser.getIdToken();
    const res = await workerApi.authGoogle({
      idToken,
      displayName: gUser.displayName || '',
      photoURL: gUser.photoURL || '',
    });
    saveLocalCustomer(res.customer, res.token);
    await refreshWallet(res.customer.id);
    return res.customer;
  };

  const registerCustomer = async ({ name, id, mail = '', profileAvatar = '', turnstileToken = '' }) => {
    const res = await workerApi.authRegister({ name, id, mail, profileAvatar, turnstileToken });
    saveLocalCustomer(res.customer, res.token);
    setBalance(0);
    return res.customer;
  };

  const updateProfile = async ({ name, profileAvatar }) => {
    if (!customer?.id) throw new Error('Chưa đăng nhập.');
    const res = await workerApi.updateProfile({
      customerId: customer.id,
      name,
      profileAvatar,
    });
    const next = {
      ...customer,
      name: res.profile?.name || customer.name,
      profileAvatar: res.profile?.profileAvatar ?? customer.profileAvatar,
    };
    saveLocalCustomer(next);
    return next;
  };

  const changeIdentity = async ({ newName, newId, newMail }) => {
    if (!customer?.id) throw new Error('Chưa đăng nhập.');
    const res = await workerApi.changeIdentity({
      customerId: customer.id,
      newName,
      newId,
      newMail,
    });
    saveLocalCustomer(res.customer, res.token);
    if (res.customer?.id) {
      await refreshWallet(res.customer.id);
    }
    return res.customer;
  };

  const logout = () => {
    saveLocalCustomer(null);
    setBalance(0);
  };

  const deleteAccount = async (confirmText) => {
    if (!customer?.id) throw new Error('Chưa đăng nhập.');
    const cid = customer.id;
    const res = await workerApi.deleteAccount(cid, confirmText);
    try {
      localStorage.removeItem(`meow_web_appearance_v2_${cid}`);
      localStorage.removeItem(`meow_mail_read_${cid}`);
    } catch {}
    logout();
    return res;
  };

  return (
    <AuthContext.Provider
      value={{
        customer,
        balance,
        loginWithId,
        loginWithGoogle,
        registerCustomer,
        updateProfile,
        changeIdentity,
        deleteAccount,
        logout,
        refreshWallet,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
