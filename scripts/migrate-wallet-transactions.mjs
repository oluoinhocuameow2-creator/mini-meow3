const DB =
  process.env.FIREBASE_DB_URL ||
  'https://olncm-fa88c-default-rtdb.asia-southeast1.firebasedatabase.app';
const SECRET = String(process.env.FIREBASE_DB_SECRET || '').trim();
const DRY_RUN = process.argv.includes('--dry-run');
const POINTS_START = 1793113015342;

if (!SECRET) {
  console.error('Thiếu FIREBASE_DB_SECRET trong biến môi trường.');
  process.exit(1);
}

function authUrl(path) {
  return `${DB}${path}.json?auth=${encodeURIComponent(SECRET)}`;
}

function isFlatTransaction(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  return (
    typeof val.customerId === 'string' ||
    typeof val.amount === 'number' ||
    typeof val.type === 'string'
  );
}

async function run() {
  const res = await fetch(authUrl('/meowWalletTransactions'));
  if (!res.ok) throw new Error(`GET /meowWalletTransactions: HTTP ${res.status}`);
  const root = (await res.json()) || {};

  const flatEntries = [];
  let nestedCustomerBuckets = 0;
  let nestedTxCount = 0;

  for (const [key, val] of Object.entries(root)) {
    if (!val || typeof val !== 'object') continue;
    if (isFlatTransaction(val)) {
      flatEntries.push([key, val]);
    } else {
      nestedCustomerBuckets += 1;
      nestedTxCount += Object.keys(val).length;
    }
  }

  let eligibleCount = 0;
  let legacyPreStartCount = 0;
  let skippedNoCid = 0;
  let migrated = 0;
  let failed = 0;

  for (const [txId, tx] of flatEntries) {
    const cid = String(tx.customerId || '').trim();
    if (!cid) {
      skippedNoCid += 1;
      console.warn(`Bỏ qua giao dịch ${txId}: thiếu customerId.`);
      continue;
    }

    if (Number(tx.createdAt || 0) >= POINTS_START) eligibleCount += 1;
    else legacyPreStartCount += 1;

    if (DRY_RUN) {
      migrated += 1;
      continue;
    }

    const targetPath = `/meowWalletTransactions/${encodeURIComponent(cid)}/${encodeURIComponent(txId)}`;
    const putRes = await fetch(authUrl(targetPath), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tx),
    });
    if (!putRes.ok) {
      failed += 1;
      console.error(`Lỗi ghi ${targetPath}: HTTP ${putRes.status}`);
      continue;
    }

    const delRes = await fetch(authUrl(`/meowWalletTransactions/${encodeURIComponent(txId)}`), {
      method: 'DELETE',
    });
    if (!delRes.ok) {
      console.warn(`Đã ghi ${targetPath} nhưng chưa xóa được key cũ ${txId}: HTTP ${delRes.status}`);
    }
    migrated += 1;
  }

  console.log(
    JSON.stringify(
      {
        mode: DRY_RUN ? 'dry-run' : 'applied',
        existingNestedCustomers: nestedCustomerBuckets,
        existingNestedTransactions: nestedTxCount,
        flatTransactionsFound: flatEntries.length,
        afterPointsStart: eligibleCount,
        beforePointsStart: legacyPreStartCount,
        skippedNoCustomerId: skippedNoCid,
        migrated,
        failed,
      },
      null,
      2
    )
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
