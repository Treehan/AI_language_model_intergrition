/**
 * 帳本與交易記憶體狀態 Reducers (lib/ledgers/stateReducers.ts)
 * 專門負責管理 AppDatabaseState 的純資料轉換與輸入驗證，無任何外部 I/O 副作用。
 */
import {
  calculateEqualSplit,
  calculateNetBalances,
  canRemoveMember,
  validateCustomSplit,
  validateExpenseInput,
  validateRepaymentAmount,
} from "@/lib/finance";
import type {
  CurrencyCode,
  Ledger,
  LedgerNotification,
  LedgerRole,
} from "@/types/ledger";
import type {
  ExpenseCategory,
  Repayment,
  SplitMethod,
  Transaction,
} from "@/types/transaction";
import { type AppDatabaseState, saveAppState } from "./initialData";

export const CURRENCY_CODES: readonly CurrencyCode[] = [
  "TWD",
  "JPY",
  "USD",
  "EUR",
  "KRW",
];

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "餐飲",
  "交通",
  "住宿",
  "娛樂",
  "購物",
  "其他",
];

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getExpenseValidationError(
  ledger: Ledger,
  params: {
    title: string;
    amount: number;
    payerId: string;
    date: string;
    category: ExpenseCategory;
    participants: string[];
  },
): string | undefined {
  const basicValidation = validateExpenseInput(params);
  if (!basicValidation.valid) {
    return basicValidation.error;
  }
  if (!isValidDate(params.date)) {
    return "請輸入有效的支出日期";
  }
  if (!EXPENSE_CATEGORIES.includes(params.category)) {
    return "請選擇有效的支出類別";
  }
  if (!ledger.members.includes(params.payerId)) {
    return "付款人必須是群組成員";
  }
  if (new Set(params.participants).size !== params.participants.length) {
    return "請勿重複選擇分攤成員";
  }
  if (params.participants.some((uid) => !ledger.members.includes(uid))) {
    return "分攤成員必須是群組成員";
  }
  return undefined;
}

/**
 * 刪除個人帳號
 * - 檢查該使用者在所有參與的群組帳本中是否有未結清款項（應收、應付或待確認還款）
 * - 若尚有未結清款項，拒絕刪除並提示「您在「...」尚有未結清款項，請先完成結算後再刪除帳號」
 * - 若皆已結清，將使用者從所有帳本移除（若為唯一成員則一併移除該空帳本；若仍有其他成員且原為 Owner，自動將 Owner 權限移交給下一位成員），並刪除帳號資料與登出
 */
export function deleteAccountInState(
  state: AppDatabaseState,
  targetUid?: string,
): { nextState: AppDatabaseState; error?: string; deletedUserName?: string } {
  const uid = targetUid ?? state.currentUserUid;
  if (!uid || !state.users[uid]) {
    return { nextState: state, error: "請先登入再執行刪除帳號" };
  }
  if (uid !== state.currentUserUid) {
    return { nextState: state, error: "只能刪除目前登入的帳號" };
  }

  const userToDelete = state.users[uid];

  // 檢查所有包含該成員的帳本是否皆已結清
  for (const ledger of Object.values(state.ledgers)) {
    if (!ledger.members.includes(uid)) {
      continue;
    }
    const txList = state.transactions[ledger.id] ?? [];
    const repList = state.repayments[ledger.id] ?? [];
    const netBalances = calculateNetBalances(ledger.members, txList, repList);
    const check = canRemoveMember({
      targetUid: uid,
      netBalances,
      pendingRepayments: repList,
    });
    if (!check.allowed) {
      return {
        nextState: state,
        error: `您在「${ledger.name}」尚有未結清款項，請先完成結算後再刪除帳號`,
      };
    }
  }

  const nextUsers = { ...state.users };
  delete nextUsers[uid];

  const nextLedgers: Record<string, Ledger> = {};
  const nextTransactions = { ...state.transactions };
  const nextRepayments = { ...state.repayments };
  const now = new Date().toISOString();

  for (const [ledgerId, ledger] of Object.entries(state.ledgers)) {
    if (!ledger.members.includes(uid)) {
      nextLedgers[ledgerId] = ledger;
      continue;
    }

    const remainingMembers = ledger.members.filter((m) => m !== uid);
    if (remainingMembers.length === 0) {
      // 若該帳本已無任何其他成員，一併清理空帳本
      delete nextTransactions[ledgerId];
      delete nextRepayments[ledgerId];
      continue;
    }

    const nextRoles = { ...ledger.roles };
    const wasOwner = nextRoles[uid] === "Owner";
    delete nextRoles[uid];

    // 若原本是群組管理者且群組內無其他 Owner，將第一位剩餘成員升為 Owner
    const hasAnotherOwner = remainingMembers.some(
      (m) => nextRoles[m] === "Owner",
    );
    if (wasOwner && !hasAnotherOwner && remainingMembers[0]) {
      nextRoles[remainingMembers[0]] = "Owner";
    }

    const nextProfiles = { ...ledger.memberProfiles };
    delete nextProfiles[uid];

    nextLedgers[ledgerId] = {
      ...ledger,
      members: remainingMembers,
      roles: nextRoles,
      memberProfiles: nextProfiles,
      updatedAt: now,
    };
  }

  const notif: LedgerNotification = {
    id: `notif-del-acc-${Date.now()}`,
    ledgerId: Object.keys(nextLedgers)[0] ?? "system",
    recipientUid: "all",
    message: `會員「${userToDelete.displayName}」已刪除個人帳號並退出相關群組`,
    createdAt: now,
    read: false,
  };

  const nextState: AppDatabaseState = {
    ...state,
    users: nextUsers,
    currentUserUid: null,
    ledgers: nextLedgers,
    transactions: nextTransactions,
    repayments: nextRepayments,
    notifications: [notif, ...state.notifications],
  };

  return { nextState, deletedUserName: userToDelete.displayName };
}

/**
 * User Story 2：建立記帳群組並產生邀請連結與 QR Code
 * 建立者自動成為群組管理者 (Owner)
 */
export function createLedgerInState(
  state: AppDatabaseState,
  params: {
    name: string;
    currency: CurrencyCode;
    id?: string;
    inviteCode?: string;
  },
): { nextState: AppDatabaseState; error?: string; ledger?: Ledger } {
  const currentUid = state.currentUserUid;
  if (!currentUid || !state.users[currentUid]) {
    return { nextState: state, error: "請先登入再建立群組" };
  }
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    return { nextState: state, error: "請輸入群組名稱" };
  }

  const creator = state.users[currentUid];
  const now = new Date().toISOString();
  if (!CURRENCY_CODES.includes(params.currency)) {
    return { nextState: state, error: "請選擇有效的帳本幣別" };
  }
  if (trimmedName.length > 100) {
    return { nextState: state, error: "群組名稱不可超過 100 個字" };
  }

  const ledgerId = params.id ?? `ledger-${crypto.randomUUID()}`;
  const inviteCode =
    params.inviteCode ??
    `INV-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

  const newLedger: Ledger = {
    id: ledgerId,
    name: trimmedName,
    currency: params.currency,
    members: [currentUid],
    roles: {
      [currentUid]: "Owner",
    },
    memberProfiles: {
      [currentUid]: {
        uid: currentUid,
        displayName: creator.displayName,
        email: creator.email,
        joinedAt: now,
      },
    },
    invite: {
      code: inviteCode,
      active: true,
      expiresAt,
      createdBy: currentUid,
    },
    createdAt: now,
    updatedAt: now,
  };

  const nextState: AppDatabaseState = {
    ...state,
    ledgers: {
      ...state.ledgers,
      [ledgerId]: newLedger,
    },
    transactions: {
      ...state.transactions,
      [ledgerId]: [],
    },
    repayments: {
      ...state.repayments,
      [ledgerId]: [],
    },
  };
  saveAppState(nextState);
  return { nextState, ledger: newLedger };
}

/**
 * User Story 3：透過邀請連結或邀請碼加入群組
 * - 若連結已過期或被管理者關閉，顯示「此邀請連結已失效，請向群組管理者索取新連結」
 */
export function joinLedgerByInviteInState(
  state: AppDatabaseState,
  inviteCodeOrUrl: string,
): { nextState: AppDatabaseState; error?: string; ledger?: Ledger } {
  const currentUid = state.currentUserUid;
  if (!currentUid || !state.users[currentUid]) {
    return { nextState: state, error: "請先登入再加入群組" };
  }

  const raw = inviteCodeOrUrl.trim();
  if (!raw) {
    return { nextState: state, error: "請輸入邀請碼或邀請連結" };
  }

  let extractedCode = raw;
  try {
    if (raw.includes("invite=")) {
      const url = new URL(raw, "http://localhost");
      extractedCode = url.searchParams.get("invite") ?? raw;
    }
  } catch {
    extractedCode = raw;
  }

  const targetLedger = Object.values(state.ledgers).find(
    (l) => l.invite.code.toUpperCase() === extractedCode.trim().toUpperCase(),
  );

  if (!targetLedger) {
    return {
      nextState: state,
      error: "此邀請連結已失效，請向群組管理者索取新連結",
    };
  }

  const expiresAt = new Date(targetLedger.invite.expiresAt).getTime();
  const isExpired =
    !targetLedger.invite.active ||
    Number.isNaN(expiresAt) ||
    expiresAt <= Date.now();

  if (isExpired) {
    return {
      nextState: state,
      error: "此邀請連結已失效，請向群組管理者索取新連結",
    };
  }

  const user = state.users[currentUid];
  if (targetLedger.members.includes(currentUid)) {
    return { nextState: state, ledger: targetLedger };
  }

  const now = new Date().toISOString();
  const updatedLedger: Ledger = {
    ...targetLedger,
    members: [...targetLedger.members, currentUid],
    roles: {
      ...targetLedger.roles,
      [currentUid]: "Member",
    },
    memberProfiles: {
      ...targetLedger.memberProfiles,
      [currentUid]: {
        uid: currentUid,
        displayName: user.displayName,
        email: user.email,
        joinedAt: now,
      },
    },
    updatedAt: now,
  };

  const nextState: AppDatabaseState = {
    ...state,
    ledgers: {
      ...state.ledgers,
      [targetLedger.id]: updatedLedger,
    },
  };
  saveAppState(nextState);
  return { nextState, ledger: updatedLedger };
}

/**
 * 切換邀請連結啟用/停用狀態（僅群組管理者 Owner 可操作）
 */
export function toggleLedgerInviteInState(
  state: AppDatabaseState,
  ledgerId: string,
  active: boolean,
): { nextState: AppDatabaseState; error?: string } {
  const ledger = state.ledgers[ledgerId];
  const currentUid = state.currentUserUid;
  if (!ledger || !currentUid) {
    return { nextState: state, error: "找不到帳本" };
  }
  if (ledger.roles[currentUid] !== "Owner") {
    return { nextState: state, error: "僅群組管理者可變更邀請連結設定" };
  }

  const updatedLedger: Ledger = {
    ...ledger,
    invite: {
      ...ledger.invite,
      active,
      ...(active
        ? {
            code: `INV-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
            expiresAt: new Date(
              Date.now() + 90 * 24 * 60 * 60 * 1000,
            ).toISOString(),
          }
        : {}),
    },
    updatedAt: new Date().toISOString(),
  };

  const nextState: AppDatabaseState = {
    ...state,
    ledgers: {
      ...state.ledgers,
      [ledgerId]: updatedLedger,
    },
  };
  saveAppState(nextState);
  return { nextState };
}

/**
 * User Story 4 & 5：新增支出並計算分攤（平均分攤或指定金額）
 * 並發送通知給相關分攤成員
 */
export function addExpenseInState(
  state: AppDatabaseState,
  params: {
    ledgerId: string;
    title: string;
    amount: number;
    payerId: string;
    date: string;
    category: ExpenseCategory;
    splitMethod: SplitMethod;
    participants: string[];
    customSplits?: Record<string, number>;
  },
): { nextState: AppDatabaseState; error?: string; transaction?: Transaction } {
  const currentUid = state.currentUserUid;
  const ledger = state.ledgers[params.ledgerId];
  if (!currentUid || !ledger) {
    return { nextState: state, error: "找不到群組帳本或尚未登入" };
  }
  if (!ledger.members.includes(currentUid)) {
    return { nextState: state, error: "您不是此群組的成員，無權新增支出" };
  }
  const role: LedgerRole = ledger.roles[currentUid] ?? "Viewer";
  if (role === "Viewer") {
    return { nextState: state, error: "檢視者無權新增支出" };
  }
  // Pillar 2: 一般成員 (Member) 不可偽造他人為付款人，僅 Owner / Editor 可代指定其他成員為付款人
  if (role === "Member" && params.payerId !== currentUid) {
    return {
      nextState: state,
      error: "一般成員僅能建立自己付款的支出，若需代記他人付款請由管理者或編輯者操作",
    };
  }

  const validationError = getExpenseValidationError(ledger, params);
  if (validationError) {
    return { nextState: state, error: validationError };
  }

  let finalSplits: Record<string, number> = {};
  if (params.splitMethod === "equal") {
    finalSplits = calculateEqualSplit(params.amount, params.participants);
  } else {
    const customCheck = validateCustomSplit(
      params.amount,
      params.customSplits ?? {},
      params.participants,
    );
    if (!customCheck.valid || !customCheck.normalizedSplits) {
      return { nextState: state, error: customCheck.error };
    }
    finalSplits = customCheck.normalizedSplits;
  }

  const now = new Date().toISOString();
  const tx: Transaction = {
    id: `tx-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    title: params.title.trim(),
    amount: params.amount,
    payerId: params.payerId,
    createdBy: currentUid,
    date: params.date || now.slice(0, 10),
    category: params.category,
    splitMethod: params.splitMethod,
    participants: Array.from(new Set(params.participants)),
    splits: finalSplits,
    createdAt: now,
    updatedAt: now,
    history: [],
  };

  const newNotifications: LedgerNotification[] = tx.participants.map((uid) => ({
    id: `notif-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    recipientUid: uid,
    message: `新增支出「${tx.title}」（${tx.amount} 元），您的分攤金額為 ${tx.splits[uid] ?? 0} 元`,
    createdAt: now,
    read: false,
  }));

  const currentList = state.transactions[params.ledgerId] ?? [];
  const nextState: AppDatabaseState = {
    ...state,
    transactions: {
      ...state.transactions,
      [params.ledgerId]: [tx, ...currentList],
    },
    notifications: [...newNotifications, ...state.notifications],
  };
  saveAppState(nextState);
  return { nextState, transaction: tx };
}

/**
 * User Story 8：管理群組支出（修改或刪除群組內任何一筆支出，保留修改紀錄並通知相關成員）
 */
export function updateExpenseInState(
  state: AppDatabaseState,
  params: {
    ledgerId: string;
    transactionId: string;
    title: string;
    amount: number;
    payerId: string;
    date: string;
    category: ExpenseCategory;
    splitMethod: SplitMethod;
    participants: string[];
    customSplits?: Record<string, number>;
  },
): { nextState: AppDatabaseState; error?: string; transaction?: Transaction } {
  const currentUid = state.currentUserUid;
  const ledger = state.ledgers[params.ledgerId];
  if (!currentUid || !ledger) {
    return { nextState: state, error: "找不到帳本或尚未登入" };
  }
  const role = ledger.roles[currentUid];
  if (role !== "Owner" && role !== "Editor") {
    return { nextState: state, error: "僅群組管理者或編輯者可修改支出" };
  }

  const txList = state.transactions[params.ledgerId] ?? [];
  const existing = txList.find((t) => t.id === params.transactionId);
  if (!existing) {
    return { nextState: state, error: "找不到該筆支出紀錄" };
  }

  const validationError = getExpenseValidationError(ledger, params);
  if (validationError) {
    return { nextState: state, error: validationError };
  }

  let finalSplits: Record<string, number> = {};
  if (params.splitMethod === "equal") {
    finalSplits = calculateEqualSplit(params.amount, params.participants);
  } else {
    const customCheck = validateCustomSplit(
      params.amount,
      params.customSplits ?? {},
      params.participants,
    );
    if (!customCheck.valid || !customCheck.normalizedSplits) {
      return { nextState: state, error: customCheck.error };
    }
    finalSplits = customCheck.normalizedSplits;
  }

  const now = new Date().toISOString();
  const updatedTx: Transaction = {
    ...existing,
    title: params.title.trim(),
    amount: params.amount,
    payerId: params.payerId,
    date: params.date,
    category: params.category,
    splitMethod: params.splitMethod,
    participants: Array.from(new Set(params.participants)),
    splits: finalSplits,
    updatedAt: now,
    history: [
      ...existing.history,
      {
        updatedAt: now,
        updatedBy: currentUid,
        previousTitle: existing.title,
        previousAmount: existing.amount,
      },
    ],
  };

  const notif: LedgerNotification = {
    id: `notif-edit-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    recipientUid: "all",
    message: `管理者已修改支出「${updatedTx.title}」（原為「${existing.title}」 ${existing.amount} 元 → 更新為 ${updatedTx.amount} 元），系統已重新計算各成員餘額`,
    createdAt: now,
    read: false,
  };

  const nextState: AppDatabaseState = {
    ...state,
    transactions: {
      ...state.transactions,
      [params.ledgerId]: txList.map((t) =>
        t.id === params.transactionId ? updatedTx : t,
      ),
    },
    notifications: [notif, ...state.notifications],
  };
  saveAppState(nextState);
  return { nextState, transaction: updatedTx };
}

export function deleteExpenseInState(
  state: AppDatabaseState,
  params: { ledgerId: string; transactionId: string },
): { nextState: AppDatabaseState; error?: string } {
  const currentUid = state.currentUserUid;
  const ledger = state.ledgers[params.ledgerId];
  if (!currentUid || !ledger) {
    return { nextState: state, error: "找不到帳本" };
  }
  const role = ledger.roles[currentUid];
  if (role !== "Owner" && role !== "Editor") {
    return { nextState: state, error: "僅群組管理者或編輯者可刪除支出" };
  }

  const txList = state.transactions[params.ledgerId] ?? [];
  const target = txList.find((t) => t.id === params.transactionId);
  if (!target) {
    return { nextState: state, error: "找不到該筆支出" };
  }

  const now = new Date().toISOString();
  const notif: LedgerNotification = {
    id: `notif-del-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    recipientUid: "all",
    message: `管理者已刪除支出「${target.title}」（${target.amount} 元），系統已重新計算各成員餘額`,
    createdAt: now,
    read: false,
  };

  const nextState: AppDatabaseState = {
    ...state,
    transactions: {
      ...state.transactions,
      [params.ledgerId]: txList.filter((t) => t.id !== params.transactionId),
    },
    notifications: [notif, ...state.notifications],
  };
  saveAppState(nextState);
  return { nextState };
}

/**
 * User Story 7：標記還款與確認收款
 */
export function createRepaymentInState(
  state: AppDatabaseState,
  params: {
    ledgerId: string;
    fromUid: string;
    toUid: string;
    amount: number;
  },
): { nextState: AppDatabaseState; error?: string; repayment?: Repayment } {
  const ledger = state.ledgers[params.ledgerId];
  const currentUid = state.currentUserUid;
  if (!ledger || !currentUid) {
    return { nextState: state, error: "找不到帳本或尚未登入" };
  }
  if (!ledger.members.includes(currentUid)) {
    return { nextState: state, error: "您不是此群組的成員，無權標記還款" };
  }
  if (ledger.roles[currentUid] === "Viewer") {
    return { nextState: state, error: "檢視者無權標記還款" };
  }
  if (params.fromUid !== currentUid) {
    return { nextState: state, error: "只能標記自己的還款" };
  }
  if (
    !ledger.members.includes(params.fromUid) ||
    !ledger.members.includes(params.toUid)
  ) {
    return { nextState: state, error: "還款人與收款人都必須是群組成員" };
  }

  const txList = state.transactions[params.ledgerId] ?? [];
  const repList = state.repayments[params.ledgerId] ?? [];
  const netBalances = calculateNetBalances(ledger.members, txList, repList);
  for (const repayment of repList) {
    if (repayment.status !== "pending") {
      continue;
    }
    netBalances[repayment.fromUid] =
      (netBalances[repayment.fromUid] ?? 0) + repayment.amount;
    netBalances[repayment.toUid] =
      (netBalances[repayment.toUid] ?? 0) - repayment.amount;
  }

  const check = validateRepaymentAmount({
    netBalances,
    fromUid: params.fromUid,
    toUid: params.toUid,
    amount: params.amount,
  });

  if (!check.valid) {
    return { nextState: state, error: check.error };
  }

  const now = new Date().toISOString();
  const repayment: Repayment = {
    id: `rep-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    fromUid: params.fromUid,
    toUid: params.toUid,
    amount: params.amount,
    status: "pending",
    createdAt: now,
  };

  const fromName =
    ledger.memberProfiles[params.fromUid]?.displayName ?? params.fromUid;
  const toName =
    ledger.memberProfiles[params.toUid]?.displayName ?? params.toUid;

  const notif: LedgerNotification = {
    id: `notif-rep-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    recipientUid: params.toUid,
    message: `${fromName} 已標記還款 ${params.amount} 元給 ${toName}，等待收款人確認`,
    createdAt: now,
    read: false,
  };

  const nextState: AppDatabaseState = {
    ...state,
    repayments: {
      ...state.repayments,
      [params.ledgerId]: [repayment, ...repList],
    },
    notifications: [notif, ...state.notifications],
  };
  saveAppState(nextState);
  return { nextState, repayment };
}

export function confirmRepaymentInState(
  state: AppDatabaseState,
  params: { ledgerId: string; repaymentId: string },
): { nextState: AppDatabaseState; error?: string } {
  const currentUid = state.currentUserUid;
  const ledger = state.ledgers[params.ledgerId];
  if (!ledger || !currentUid) {
    return { nextState: state, error: "找不到帳本或尚未登入" };
  }
  const repList = state.repayments[params.ledgerId] ?? [];
  const target = repList.find((r) => r.id === params.repaymentId);
  if (!target) {
    return { nextState: state, error: "找不到還款紀錄" };
  }
  if (target.toUid !== currentUid) {
    return { nextState: state, error: "只有收款人可以確認這筆還款" };
  }
  if (target.status !== "pending") {
    return { nextState: state, error: "這筆還款已完成確認" };
  }

  const now = new Date().toISOString();
  const fromName =
    ledger.memberProfiles[target.fromUid]?.displayName ?? target.fromUid;
  const toName =
    ledger.memberProfiles[target.toUid]?.displayName ?? target.toUid;

  const notif: LedgerNotification = {
    id: `notif-rep-confirm-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    recipientUid: target.fromUid,
    message: `${toName} 已確認收到 ${fromName} 的還款 ${target.amount} 元，雙方餘額已更新`,
    createdAt: now,
    read: false,
  };

  const nextState: AppDatabaseState = {
    ...state,
    repayments: {
      ...state.repayments,
      [params.ledgerId]: repList.map((r) =>
        r.id === params.repaymentId
          ? { ...r, status: "confirmed", confirmedAt: now }
          : r,
      ),
    },
    notifications: [notif, ...state.notifications],
  };
  saveAppState(nextState);
  return { nextState };
}

/**
 * User Story 9：管理群組成員（移除成員，必須沒有未結清款項）
 */
export function removeMemberFromLedgerInState(
  state: AppDatabaseState,
  params: { ledgerId: string; targetUid: string },
): { nextState: AppDatabaseState; error?: string } {
  const currentUid = state.currentUserUid;
  const ledger = state.ledgers[params.ledgerId];
  if (!currentUid || !ledger) {
    return { nextState: state, error: "找不到帳本" };
  }
  if (ledger.roles[currentUid] !== "Owner") {
    return { nextState: state, error: "僅群組管理者可移除成員" };
  }
  if (!ledger.members.includes(params.targetUid)) {
    return { nextState: state, error: "找不到此群組成員" };
  }
  if (params.targetUid === currentUid) {
    return { nextState: state, error: "群組管理者不可移除自己" };
  }

  const txList = state.transactions[params.ledgerId] ?? [];
  const repList = state.repayments[params.ledgerId] ?? [];
  const netBalances = calculateNetBalances(ledger.members, txList, repList);

  const check = canRemoveMember({
    targetUid: params.targetUid,
    netBalances,
    pendingRepayments: repList,
  });

  if (!check.allowed) {
    return { nextState: state, error: check.error };
  }

  const removedProfile = ledger.memberProfiles[params.targetUid];
  const nextRoles = { ...ledger.roles };
  delete nextRoles[params.targetUid];
  const nextProfiles = { ...ledger.memberProfiles };
  delete nextProfiles[params.targetUid];

  const now = new Date().toISOString();
  const updatedLedger: Ledger = {
    ...ledger,
    members: ledger.members.filter((m) => m !== params.targetUid),
    roles: nextRoles,
    memberProfiles: nextProfiles,
    updatedAt: now,
  };

  const notif: LedgerNotification = {
    id: `notif-remove-${crypto.randomUUID()}`,
    ledgerId: params.ledgerId,
    recipientUid: params.targetUid,
    message: `成員「${removedProfile?.displayName ?? params.targetUid}」已由群組管理者移出群組「${ledger.name}」`,
    createdAt: now,
    read: false,
  };

  const nextState: AppDatabaseState = {
    ...state,
    ledgers: {
      ...state.ledgers,
      [params.ledgerId]: updatedLedger,
    },
    notifications: [notif, ...state.notifications],
  };
  saveAppState(nextState);
  return { nextState };
}
