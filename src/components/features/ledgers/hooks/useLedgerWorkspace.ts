"use client";

/**
 * 帳本工作區核心狀態與業務邏輯 Hook (components/features/ledgers/hooks/useLedgerWorkspace.ts)
 * 遵循單一職責原則，抽離 SharedLedgerWorkspace 的狀態管理、資料庫同步與領域衍生計算。
 */
import * as React from "react";
import {
  calculateExpenseStatistics,
  calculateNetBalances,
  simplifyDebts,
  validateStatisticsDateRange,
} from "@/lib/finance";
import {
  addExpenseInState,
  type AppDatabaseState,
  confirmRepaymentInState,
  createEmptyAppState,
  createLedgerInState,
  createRepaymentInState,
  deleteAccountInState,
  deleteExpenseInState,
  joinLedgerByInviteInState,
  loadAppState,
  removeMemberFromLedgerInState,
  saveAppState,
  toggleLedgerInviteInState,
  updateExpenseInState,
} from "@/lib/ledgers";
import { isFirebaseEnabled } from "@/lib/firebase/client";
import {
  createFirebaseDocumentId,
  getOrCreateFirebaseUserProfile,
  joinFirebaseLedgerByInvite,
  persistAppStateChanges,
  subscribeToFirebaseWorkspace,
} from "@/lib/firebase/workspace";
import {
  deleteCurrentAuthUser,
  getAuthErrorMessage,
  signOutCurrentUser,
  subscribeToAuthState,
  switchTestAuthUser,
  type AuthenticatedProfile,
} from "@/lib/firebase/auth";
import type { CurrencyCode, LedgerRole } from "@/types/ledger";
import type { ExpenseSubmissionPayload } from "@/components/features/transactions/TransactionPanel";

export type WorkspaceTab =
  | "overview"
  | "expenses"
  | "settlement"
  | "statistics"
  | "group";

export function useLedgerWorkspace() {
  const firebaseMode = isFirebaseEnabled();
  const [appState, setAppState] = React.useState<AppDatabaseState>(() =>
    firebaseMode ? createEmptyAppState() : loadAppState(),
  );
  const [authProfile, setAuthProfile] = React.useState<{
    uid: string;
    email: string;
    phone: string;
    displayName: string;
  } | null>(null);
  const [authLoading, setAuthLoading] = React.useState(true);
  const [activeLedgerId, setActiveLedgerId] = React.useState<string>(
    "ledger-taipei-trip",
  );
  const [activeTabState, setActiveTabState] =
    React.useState<WorkspaceTab>("overview");
  const [tabSelectedByUser, setTabSelectedByUser] = React.useState(false);
  const [feedbackError, setFeedbackError] = React.useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = React.useState<string | null>(
    null,
  );
  const [statsStartDate, setStatsStartDate] =
    React.useState<string>("2026-11-01");
  const [statsEndDate, setStatsEndDate] = React.useState<string>("2026-12-31");

  const clearFeedback = React.useCallback(() => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
  }, []);

  const appStateRef = React.useRef(appState);
  appStateRef.current = appState;
  const cloudUnsubscribeRef = React.useRef<(() => void) | null>(null);
  const authGenerationRef = React.useRef(0);

  const applyAuthProfile = React.useCallback(
    (profile: AuthenticatedProfile | null) => {
      const requestId = ++authGenerationRef.current;
      cloudUnsubscribeRef.current?.();
      cloudUnsubscribeRef.current = null;
      setAuthProfile(profile);
      if (!profile) {
        const signedOutState = firebaseMode
          ? createEmptyAppState()
          : { ...appStateRef.current, currentUserUid: null };
        appStateRef.current = signedOutState;
        setAppState(signedOutState);
        setAuthLoading(false);
        return;
      }

      if (firebaseMode) {
        setAuthLoading(true);
        void getOrCreateFirebaseUserProfile({
          uid: profile.uid,
          email: profile.email,
          phone: profile.phone || undefined,
          displayName: profile.displayName,
        })
          .then((userProfile) => {
            if (requestId !== authGenerationRef.current) {
              return;
            }
            cloudUnsubscribeRef.current = subscribeToFirebaseWorkspace(
              profile.uid,
              userProfile,
              (nextState) => {
                if (requestId !== authGenerationRef.current) {
                  return;
                }
                appStateRef.current = nextState;
                setAppState(nextState);
                setAuthLoading(false);
              },
              (error) => {
                if (requestId !== authGenerationRef.current) {
                  return;
                }
                setFeedbackError(getAuthErrorMessage(error));
                setAuthLoading(false);
              },
            );
            setAuthLoading(false);
          })
          .catch((error: unknown) => {
            if (requestId !== authGenerationRef.current) {
              return;
            }
            setFeedbackError(getAuthErrorMessage(error));
            setAuthLoading(false);
          });
        return;
      }

      setAuthLoading(false);
      const previous = appStateRef.current;
      let nextState: AppDatabaseState = {
        ...previous,
        currentUserUid: profile.uid,
        users: {
          ...previous.users,
          [profile.uid]: {
            uid: profile.uid,
            email: profile.email,
            phone: profile.phone || undefined,
            displayName:
              profile.displayName || profile.email || profile.phone,
            createdAt:
              previous.users[profile.uid]?.createdAt ?? new Date().toISOString(),
          },
        },
      };

      if (!Object.values(nextState.ledgers).some((ledger) =>
        ledger.members.includes(profile.uid),
      )) {
        const result = createLedgerInState(nextState, {
          name: "我的個人帳本",
          currency: "TWD",
        });
        if (result.ledger) {
          nextState = result.nextState;
          setActiveLedgerId(result.ledger.id);
        } else if (result.error) {
          setFeedbackError(result.error);
        }
      }

      appStateRef.current = nextState;
      setAppState(nextState);
    },
    [firebaseMode],
  );

  React.useEffect(() => {
    try {
      const unsubscribeAuth = subscribeToAuthState(applyAuthProfile);
      return () => {
        authGenerationRef.current += 1;
        cloudUnsubscribeRef.current?.();
        cloudUnsubscribeRef.current = null;
        unsubscribeAuth();
      };
    } catch (error) {
      queueMicrotask(() => {
        setFeedbackError(getAuthErrorMessage(error));
        setAuthLoading(false);
      });
      return undefined;
    }
  }, [applyAuthProfile]);

  const currentUser = authProfile
    ? (appState.users[authProfile.uid] ?? {
        uid: authProfile.uid,
        email: authProfile.email,
        phone: authProfile.phone || undefined,
        displayName: authProfile.displayName,
        createdAt: "",
      })
    : null;
  const allUsers = Object.values(appState.users);

  // 使用者參與的帳本列表
  const userLedgers = Object.values(appState.ledgers).filter(
    (l) => currentUser && l.members.includes(currentUser.uid),
  );

  const activeLedger =
    userLedgers.find((ledger) => ledger.id === activeLedgerId) ??
    userLedgers[0] ??
    Object.values(appState.ledgers)[0] ??
    null;

  const currentUserUid = currentUser?.uid ?? "";
  const currentUserRole: LedgerRole = activeLedger?.roles[currentUserUid] ?? "Member";
  const selectedLedgerId = activeLedger?.id;

  const inviteFromUrl = React.useSyncExternalStore(
    (callback) => {
      window.addEventListener("popstate", callback);
      return () => window.removeEventListener("popstate", callback);
    },
    () => {
      const url = new URL(window.location.href);
      return firebaseMode
        ? url.searchParams.get("ledger") ?? ""
        : url.searchParams.get("invite") ?? "";
    },
    () => "",
  );
  const activeTab =
    inviteFromUrl && !tabSelectedByUser ? "group" : activeTabState;
  const selectTab = (tab: WorkspaceTab) => {
    setTabSelectedByUser(true);
    setActiveTabState(tab);
  };

  const activeTransactions = React.useMemo(
    () =>
      selectedLedgerId
        ? appState.transactions[selectedLedgerId] ?? []
        : [],
    [appState.transactions, selectedLedgerId],
  );
  const activeRepayments = React.useMemo(
    () =>
      selectedLedgerId
        ? appState.repayments[selectedLedgerId] ?? []
        : [],
    [appState.repayments, selectedLedgerId],
  );

  // 呼叫 lib/finance 純函式計算淨額、最少轉帳建議與統計資料
  const netBalances = React.useMemo(
    () =>
      calculateNetBalances(
        activeLedger?.members ?? [],
        activeTransactions,
        activeRepayments,
      ),
    [activeLedger?.members, activeTransactions, activeRepayments],
  );

  const suggestedTransfers = React.useMemo(
    () => simplifyDebts(netBalances),
    [netBalances],
  );

  const persistNextState = async (
    nextState: AppDatabaseState,
  ): Promise<boolean> => {
    try {
      if (firebaseMode) {
        await persistAppStateChanges(appStateRef.current, nextState);
      } else {
        saveAppState(nextState);
      }
      appStateRef.current = nextState;
      setAppState(nextState);
      return true;
    } catch (error) {
      setFeedbackError(getAuthErrorMessage(error));
      return false;
    }
  };

  const statistics = React.useMemo(
    () =>
      calculateExpenseStatistics({
        transactions: activeTransactions,
        userUid: currentUserUid,
        startDate: statsStartDate || undefined,
        endDate: statsEndDate || undefined,
      }),
    [activeTransactions, currentUserUid, statsStartDate, statsEndDate],
  );

  const handleSwitchTestUser = (uid: string) => {
    clearFeedback();
    try {
      switchTestAuthUser(uid);
    } catch (error) {
      setFeedbackError(getAuthErrorMessage(error));
    }
  };

  const handleLogout = async () => {
    clearFeedback();
    try {
      await signOutCurrentUser();
    } catch (error) {
      setFeedbackError(getAuthErrorMessage(error));
    }
  };

  const handleDeleteAccount = async (): Promise<boolean> => {
    clearFeedback();
    if (firebaseMode) {
      setFeedbackError(
        "Firebase 帳號刪除需先完成安全的群組資料處理，目前尚未開放",
      );
      return false;
    }
    const res = deleteAccountInState(appState);
    if (res.error) {
      setFeedbackError(res.error);
      return false;
    }
    try {
      await deleteCurrentAuthUser();
      saveAppState(res.nextState);
      setAppState(res.nextState);
      setFeedbackSuccess(`已成功刪除帳號「${res.deletedUserName}」並退出相關群組`);
      return true;
    } catch (error) {
      setFeedbackError(getAuthErrorMessage(error));
      return false;
    }
  };

  // User Story 2：建立記帳群組
  const handleCreateLedger = async (
    name: string,
    currency: CurrencyCode,
  ): Promise<boolean> => {
    clearFeedback();
    const res = createLedgerInState(appState, {
      name,
      currency,
      ...(firebaseMode
        ? {
            id: createFirebaseDocumentId("ledgers"),
            inviteCode: `INV-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
          }
        : {}),
    });
    if (res.error || !res.ledger) {
      setFeedbackError(res.error ?? "建立群組失敗");
      return false;
    }
    if (!(await persistNextState(res.nextState))) {
      return false;
    }
    setActiveLedgerId(res.ledger.id);
    setFeedbackSuccess(
      `已成功建立群組「${res.ledger.name}」，並產生專屬邀請連結與 QR Code！`,
    );
    return true;
  };

  // User Story 3：透過邀請連結加入群組
  const handleJoinLedger = async (inviteCodeOrUrl: string) => {
    clearFeedback();
    if (firebaseMode) {
      if (!authProfile) {
        setFeedbackError("請先登入再加入群組");
        return;
      }
      try {
        const inviteUrl = new URL(inviteCodeOrUrl.trim(), window.location.origin);
        const ledgerId = inviteUrl.searchParams.get("ledger");
        if (!ledgerId) {
          setFeedbackError("請貼上完整的群組邀請連結");
          return;
        }
        await joinFirebaseLedgerByInvite({
          ledgerId,
          uid: authProfile.uid,
          displayName: currentUser?.displayName ?? authProfile.displayName,
          email: authProfile.email,
        });
        setActiveLedgerId(ledgerId);
        setFeedbackSuccess("已成功加入群組！");
      } catch (error) {
        const code =
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "permission-denied";
        setFeedbackError(
          code
            ? "此邀請連結已失效，請向群組管理者索取新連結"
            : getAuthErrorMessage(error),
        );
      }
      return;
    }
    const res = joinLedgerByInviteInState(appState, inviteCodeOrUrl);
    if (res.error || !res.ledger) {
      setFeedbackError(res.error ?? "加入群組失敗");
      return;
    }
    setAppState(res.nextState);
    setActiveLedgerId(res.ledger.id);
    setFeedbackSuccess(`已成功加入群組「${res.ledger.name}」！`);
  };

  const handleToggleInvite = async (ledgerId: string, active: boolean) => {
    clearFeedback();
    const res = toggleLedgerInviteInState(appState, ledgerId, active);
    if (res.error) {
      setFeedbackError(res.error);
      return;
    }
    if (!(await persistNextState(res.nextState))) {
      return;
    }
    setFeedbackSuccess(active ? "已重新啟用邀請連結" : "已關閉邀請連結");
  };

  // User Story 4 & 5：新增支出
  const handleAddExpense = async (
    payload: ExpenseSubmissionPayload,
  ): Promise<boolean> => {
    clearFeedback();
    if (!activeLedger) {
      setFeedbackError("請先建立或加入群組再新增支出");
      return false;
    }
    const res = addExpenseInState(appState, {
      ledgerId: activeLedger.id,
      ...payload,
    });
    if (res.error) {
      setFeedbackError(res.error);
      return false;
    }
    if (!(await persistNextState(res.nextState))) {
      return false;
    }
    setFeedbackSuccess(
      `已儲存支出「${res.transaction?.title}」（${res.transaction?.amount} 元），各成員餘額已自動更新並發送通知`,
    );
    return true;
  };

  // User Story 8：修改與刪除群組支出
  const handleUpdateExpense = async (
    transactionId: string,
    payload: ExpenseSubmissionPayload,
  ): Promise<boolean> => {
    clearFeedback();
    if (!activeLedger) {
      setFeedbackError("請先建立或加入群組再修改支出");
      return false;
    }
    const res = updateExpenseInState(appState, {
      ledgerId: activeLedger.id,
      transactionId,
      ...payload,
    });
    if (res.error) {
      setFeedbackError(res.error);
      return false;
    }
    if (!(await persistNextState(res.nextState))) {
      return false;
    }
    setFeedbackSuccess(
      `已更新支出「${res.transaction?.title}」，保留修改紀錄並重新計算各成員餘額`,
    );
    return true;
  };

  const handleDeleteExpense = async (transactionId: string) => {
    clearFeedback();
    if (!activeLedger) {
      setFeedbackError("請先建立或加入群組再刪除支出");
      return;
    }
    const res = deleteExpenseInState(appState, {
      ledgerId: activeLedger.id,
      transactionId,
    });
    if (res.error) {
      setFeedbackError(res.error);
      return;
    }
    if (!(await persistNextState(res.nextState))) {
      return;
    }
    setFeedbackSuccess("已刪除支出並重新計算各成員餘額");
  };

  // User Story 7：標記還款與確認收款
  const handleCreateRepayment = async (
    fromUid: string,
    toUid: string,
    amount: number,
  ) => {
    clearFeedback();
    if (!activeLedger) {
      setFeedbackError("請先建立或加入群組再標記還款");
      return;
    }
    const res = createRepaymentInState(appState, {
      ledgerId: activeLedger.id,
      fromUid,
      toUid,
      amount,
    });
    if (res.error) {
      setFeedbackError(res.error);
      return;
    }
    if (!(await persistNextState(res.nextState))) {
      return;
    }
    setFeedbackSuccess("已標記還款並通知收款人確認！");
  };

  const handleConfirmRepayment = async (repaymentId: string) => {
    clearFeedback();
    if (!activeLedger) {
      setFeedbackError("請先建立或加入群組再確認還款");
      return;
    }
    const res = confirmRepaymentInState(appState, {
      ledgerId: activeLedger.id,
      repaymentId,
    });
    if (res.error) {
      setFeedbackError(res.error);
      return;
    }
    if (!(await persistNextState(res.nextState))) {
      return;
    }
    setFeedbackSuccess("收款人已確認收款，雙方餘額已即時更新！");
  };

  // User Story 9：移除群組成員
  const handleRemoveMember = async (ledgerId: string, targetUid: string) => {
    clearFeedback();
    const res = removeMemberFromLedgerInState(appState, {
      ledgerId,
      targetUid,
    });
    if (res.error) {
      setFeedbackError(res.error);
      return;
    }
    if (!(await persistNextState(res.nextState))) {
      return;
    }
    setFeedbackSuccess("已將該成員移出群組並發送通知");
  };

  const onChangeDateRange = (start: string, end: string) => {
    clearFeedback();
    const validation = validateStatisticsDateRange(
      start || undefined,
      end || undefined,
    );
    if (!validation.valid) {
      setFeedbackError(validation.error ?? "請選擇有效的統計日期");
      return;
    }
    setStatsStartDate(start);
    setStatsEndDate(end);
  };

  return {
    firebaseMode,
    appState,
    currentUser,
    allUsers,
    authLoading,
    activeLedger,
    userLedgers,
    currentUserUid,
    currentUserRole,
    activeTab,
    selectTab,
    activeTransactions,
    activeRepayments,
    netBalances,
    suggestedTransfers,
    statistics,
    statsStartDate,
    statsEndDate,
    onChangeDateRange,
    feedbackError,
    feedbackSuccess,
    clearFeedback,
    handleSwitchTestUser,
    handleLogout,
    handleDeleteAccount,
    handleCreateLedger,
    handleJoinLedger,
    handleToggleInvite,
    handleAddExpense,
    handleUpdateExpense,
    handleDeleteExpense,
    handleCreateRepayment,
    handleConfirmRepayment,
    handleRemoveMember,
    setActiveLedgerId,
  };
}
