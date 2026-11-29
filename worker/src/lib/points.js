import { fbGet, fbPut } from './firebase.js';

export const POINTS_START = 1793113015342;

/**
 * Strictly checks whether a wallet transaction counts toward loyalty points.
 * Allowed sources:
 * 1) Admin proxy deposit (`source === 'admin_proxy'` or `proxyDeposit === true`)
 * 2) Approved customer bank top-up (`source === 'topup_request'` or legacy worker `type === 'topup'` without excluded source)
 * (VIP grants with `active === true` are summed separately via `/meowVipPointGrants`).
 */
export function isPointEligibleTx(t) {
  if (!t || typeof t !== 'object') return false;
  if (Number(t.createdAt || 0) < POINTS_START) return false;
  if (t.voided || t.reversing) return false;
  if (!(Number(t.amount || 0) > 0)) return false;

  const type = String(t.type || '').toLowerCase();
  const source = String(t.source || '').toLowerCase();

  if (
    ['checkin', 'voucher', 'points_redeem', 'purchase', 'donate_in', 'donate_out'].includes(type) ||
    ['checkin', 'voucher', 'points_exchange', 'points_redeem', 'admin_adjust'].includes(source) ||
    t.proxyDeposit === false
  ) {
    return false;
  }

  if (source === 'admin_proxy' || t.proxyDeposit === true) {
    return type === 'deposit' || type === 'topup' || type === 'admin_adjust' || !type;
  }

  if (type === 'admin_adjust') return false;

  if (source === 'topup_request') {
    return type === 'deposit' || type === 'topup' || !type;
  }

  if (type === 'topup' && !source) {
    return true;
  }

  return false;
}

export function computeCustomerEligibleAmount(txMap, vipGrantsMap) {
  let eligibleAmount = 0;
  Object.values(txMap || {}).forEach((t) => {
    if (isPointEligibleTx(t)) {
      eligibleAmount += Number(t.amount || 0);
    }
  });
  Object.values(vipGrantsMap || {}).forEach((g) => {
    if (g && g.active === true && Number(g.amount) > 0) {
      eligibleAmount += Number(g.amount);
    }
  });
  return eligibleAmount;
}

/**
 * Updates the aggregate `/meowPointsIndex/<cid>` entry so ranking queries avoid full transaction scans.
 */
export async function syncCustomerPointIndex(env, cid) {
  const cleanCid = String(cid || '').trim();
  if (!cleanCid) return null;
  const safeCid = encodeURIComponent(cleanCid);
  const [cust, txRaw, vipRaw] = await Promise.all([
    fbGet(env, `/customers/${safeCid}`).catch(() => null),
    fbGet(env, `/meowWalletTransactions/${safeCid}`).catch(() => ({})),
    fbGet(env, `/meowVipPointGrants/${safeCid}`).catch(() => ({})),
  ]);
  const eligibleAmount = computeCustomerEligibleAmount(txRaw, vipRaw);
  const entry = {
    id: cleanCid,
    name: String(cust?.name || cust?.displayName || cleanCid),
    avatar: String(cust?.profileAvatar || ''),
    eligibleAmount,
    points: Math.floor(eligibleAmount / 100000),
    updatedAt: Date.now(),
  };
  await fbPut(env, `/meowPointsIndex/${safeCid}`, entry).catch(() => {});
  return entry;
}
