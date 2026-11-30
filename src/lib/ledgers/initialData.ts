/**
 * 帳本初始種子資料與本機狀態儲存 (lib/ledgers/initialData.ts)
 * 提供示範資料與 LocalStorage 存取函式，作為未啟用雲端時的展示與測試基準。
 */
import type { Ledger, LedgerNotification, UserProfile } from "@/types/ledger";
import type { Repayment, Transaction } from "@/types/transaction";

export interface AppDatabaseState {
  users: Record<string, UserProfile>;
  currentUserUid: string | null;
  ledgers: Record<string, Ledger>;
  transactions: Record<string, Transaction[]>;
  repayments: Record<string, Repayment[]>;
  notifications: LedgerNotification[];
}

export const STORAGE_KEY = "tw_split_ledger_app_state_v1";

export function createEmptyAppState(): AppDatabaseState {
  return {
    users: {},
    currentUserUid: null,
    ledgers: {},
    transactions: {},
    repayments: {},
    notifications: [],
  };
}

/**
 * 建立預設展示與種子資料，讓使用者與自動化測試可立即體驗完整流程
 */
export function createInitialAppState(): AppDatabaseState {
  const now = "2026-11-16T09:00:00.000Z";
  const u1: UserProfile = {
    uid: "user-owner-1",
    email: "alice@example.com",
    phone: "0912345678",
    displayName: "陳小美",
    createdAt: now,
  };
  const u2: UserProfile = {
    uid: "user-member-2",
    email: "bob@example.com",
    phone: "0922333444",
    displayName: "林大明",
    createdAt: now,
  };
  const u3: UserProfile = {
    uid: "user-member-3",
    email: "carol@example.com",
    phone: "0933555666",
    displayName: "張雅婷",
    createdAt: now,
  };
  const u4: UserProfile = {
    uid: "user-settled-4",
    email: "david@example.com",
    phone: "0944777888",
    displayName: "王志豪",
    createdAt: now,
  };

  const defaultLedgerId = "ledger-taipei-trip";
  const expiredLedgerId = "ledger-expired-invite";

  const defaultLedger: Ledger = {
    id: defaultLedgerId,
    name: "花蓮三天兩夜旅遊帳本",
    currency: "TWD",
    members: [u1.uid, u2.uid, u3.uid, u4.uid],
    roles: {
      [u1.uid]: "Owner",
      [u2.uid]: "Editor",
      [u3.uid]: "Member",
      [u4.uid]: "Member",
    },
    memberProfiles: {
      [u1.uid]: {
        uid: u1.uid,
        displayName: u1.displayName,
        email: u1.email,
        joinedAt: now,
      },
      [u2.uid]: {
        uid: u2.uid,
        displayName: u2.displayName,
        email: u2.email,
        joinedAt: now,
      },
      [u3.uid]: {
        uid: u3.uid,
        displayName: u3.displayName,
        email: u3.email,
        joinedAt: now,
      },
      [u4.uid]: {
        uid: u4.uid,
        displayName: u4.displayName,
        email: u4.email,
        joinedAt: now,
      },
    },
    invite: {
      code: "HUALIEN2026",
      active: true,
      expiresAt: "2027-12-31T23:59:59.000Z",
      createdBy: u1.uid,
    },
    createdAt: now,
    updatedAt: now,
  };

  const expiredLedger: Ledger = {
    id: expiredLedgerId,
    name: "已封存舊聚餐帳本",
    currency: "TWD",
    members: [u2.uid],
    roles: {
      [u2.uid]: "Owner",
    },
    memberProfiles: {
      [u2.uid]: {
        uid: u2.uid,
        displayName: u2.displayName,
        email: u2.email,
        joinedAt: now,
      },
    },
    invite: {
      code: "EXPIRED2025",
      active: false,
      expiresAt: "2025-01-01T00:00:00.000Z",
      createdBy: u2.uid,
    },
    createdAt: now,
    updatedAt: now,
  };

  const initialTransactions: Transaction[] = [
    {
      id: "tx-1",
      ledgerId: defaultLedgerId,
      title: "東大門夜市聚餐",
      amount: 900,
      payerId: u1.uid,
      createdBy: u1.uid,
      date: "2026-11-15",
      category: "餐飲",
      splitMethod: "equal",
      participants: [u1.uid, u2.uid, u3.uid],
      splits: {
        [u1.uid]: 300,
        [u2.uid]: 300,
        [u3.uid]: 300,
      },
      createdAt: now,
      updatedAt: now,
      history: [],
    },
    {
      id: "tx-2",
      ledgerId: defaultLedgerId,
      title: "火車票與租車費用",
      amount: 600,
      payerId: u2.uid,
      createdBy: u2.uid,
      date: "2026-11-16",
      category: "交通",
      splitMethod: "equal",
      participants: [u1.uid, u2.uid, u3.uid],
      splits: {
        [u1.uid]: 200,
        [u2.uid]: 200,
        [u3.uid]: 200,
      },
      createdAt: now,
      updatedAt: now,
      history: [],
    },
  ];

  return {
    users: {
      [u1.uid]: u1,
      [u2.uid]: u2,
      [u3.uid]: u3,
      [u4.uid]: u4,
    },
    currentUserUid: null,
    ledgers: {
      [defaultLedgerId]: defaultLedger,
      [expiredLedgerId]: expiredLedger,
    },
    transactions: {
      [defaultLedgerId]: initialTransactions,
      [expiredLedgerId]: [],
    },
    repayments: {
      [defaultLedgerId]: [],
      [expiredLedgerId]: [],
    },
    notifications: [],
  };
}

export function loadAppState(): AppDatabaseState {
  if (typeof window === "undefined") {
    return createInitialAppState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialAppState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const stored = JSON.parse(raw) as AppDatabaseState & {
      users?: Record<string, UserProfile & { password?: string }>;
    };
    const users = Object.fromEntries(
      Object.entries(stored.users ?? {}).map(([uid, user]) => [
        uid,
        {
          uid: user.uid || uid,
          email: user.email ?? "",
          phone: user.phone,
          displayName: user.displayName ?? "",
          createdAt: user.createdAt ?? "",
        } satisfies UserProfile,
      ]),
    );
    const migratedState: AppDatabaseState = {
      ...stored,
      users,
      currentUserUid: null,
    };
    saveAppState(migratedState);
    return migratedState;
  } catch {
    return createInitialAppState();
  }
}

export function saveAppState(state: AppDatabaseState): void {
  if (
    typeof window === "undefined" ||
    process.env.NEXT_PUBLIC_FIREBASE_ENABLED === "true"
  ) {
    return;
  }
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...state, currentUserUid: null }),
    );
  } catch {
    throw new Error("無法儲存本機帳本資料，請檢查瀏覽器儲存空間設定");
  }
}
