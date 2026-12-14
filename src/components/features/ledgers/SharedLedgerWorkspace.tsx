"use client";

/**
 * 應用程式主工作區容器 (components/features/ledgers/SharedLedgerWorkspace.tsx)
 * 遵循單一職責原則：
 * 1. 透過 useLedgerWorkspace Custom Hook 取得純資料與事件處理器。
 * 2. 專注負責整體佈局排版與導覽切換，並將資料分流傳遞給 features 下的專屬純顯示元件。
 */
import * as React from "react";
import { AppHeader } from "@/components/common/Header";
import { LedgerGroupPanel } from "@/components/features/ledgers/LedgerGroupPanel";
import { SettlementPanel } from "@/components/features/settlements/SettlementPanel";
import { ExpenseStatisticsPanel } from "@/components/features/settlements/ExpenseStatisticsPanel";
import { TransactionPanel } from "@/components/features/transactions/TransactionPanel";
import { Button } from "@/components/ui/button";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChartPie,
  Clock3,
  LayoutDashboard,
  Plus,
  ReceiptText,
  UsersRound,
  Wallet,
} from "lucide-react";
import {
  formatCurrencyInteger,
  sumIntegerAmounts,
} from "@/lib/finance";
import { isTestAuthEnabledForUi } from "@/lib/firebase/auth";
import {
  useLedgerWorkspace,
  type WorkspaceTab,
} from "./hooks/useLedgerWorkspace";

const WORKSPACE_NAV = [
  {
    id: "overview",
    label: "帳本總覽",
    description: "收支與待辦摘要",
    icon: LayoutDashboard,
  },
  {
    id: "expenses",
    label: "支出帳目",
    description: "新增、查看與管理",
    icon: ReceiptText,
  },
  {
    id: "settlement",
    label: "結算還款",
    description: "欠款、還款與確認",
    icon: ArrowRight,
  },
  {
    id: "statistics",
    label: "支出統計",
    description: "期間與類別分析",
    icon: ChartPie,
  },
  {
    id: "group",
    label: "群組與成員",
    description: "邀請與成員管理",
    icon: UsersRound,
  },
] as const;

const PAGE_DESCRIPTIONS: Record<WorkspaceTab, string> = {
  overview: "快速掌握帳本支出、成員分帳與需要處理的還款。",
  expenses: "集中管理每筆支出、付款人與成員分攤明細。",
  settlement: "查看每位成員的應收應付，並處理還款確認。",
  statistics: "依日期區間檢視群組支出與個人分攤趨勢。",
  group: "管理帳本、邀請連結、QR Code 與群組成員。",
};

export function SharedLedgerWorkspace() {
  const {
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
  } = useLedgerWorkspace();

  const ledgerNotifications = appState.notifications
    .filter((n) => n.ledgerId === activeLedger?.id)
    .slice(0, 3);
  const activePage =
    WORKSPACE_NAV.find((item) => item.id === activeTab) ?? WORKSPACE_NAV[0];
  const totalLedgerExpense = sumIntegerAmounts(
    activeTransactions.map((transaction) => transaction.amount),
  );
  const recentTransactions = [...activeTransactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4);
  const pendingRepaymentCount = activeRepayments.filter(
    (repayment) => repayment.status === "pending",
  ).length;

  const handleSelectLedger = (ledgerId: string) => {
    clearFeedback();
    setActiveLedgerId(ledgerId);
  };

  const appHeader = (
    <AppHeader
      currentUser={currentUser}
      allUsers={allUsers}
      testAuthEnabled={isTestAuthEnabledForUi()}
      authError={feedbackError}
      authSuccess={feedbackSuccess}
      onDeleteAccount={handleDeleteAccount}
      onSwitchTestUser={handleSwitchTestUser}
      onLogout={handleLogout}
    />
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        {appHeader}
        <main className="mx-auto max-w-6xl px-6 py-8 text-sm text-slate-600">
          正在確認登入狀態…
        </main>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        {appHeader}
        <main className="mx-auto max-w-6xl px-6 py-8 text-sm text-slate-600">
          請先登入或建立帳號，再使用共用帳本功能。
        </main>
      </div>
    );
  }

  if (!activeLedger) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        {appHeader}
        <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">尚未加入帳本</h1>
            <p className="mt-1 text-sm text-slate-600">
              建立新群組，或使用邀請連結加入現有群組。
            </p>
          </div>
          <LedgerGroupPanel
            ledgers={userLedgers}
            activeLedger={null}
            firebaseMode={firebaseMode}
            currentUserUid={currentUserUid}
            currentUserRole={currentUserRole}
            netBalances={netBalances}
            feedbackError={feedbackError}
            feedbackSuccess={feedbackSuccess}
            onSelectLedger={handleSelectLedger}
            onCreateLedger={handleCreateLedger}
            onJoinLedger={handleJoinLedger}
            onToggleInviteActive={handleToggleInvite}
            onRemoveMember={handleRemoveMember}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f7f6] text-slate-900">
      {appHeader}

      <main className="mx-auto grid max-w-screen-2xl gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-7 lg:px-8 lg:py-8">
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <label
              htmlFor="workspace-ledger-select"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              目前帳本
            </label>
            <select
              id="workspace-ledger-select"
              aria-label="切換帳本"
              value={activeLedger.id}
              onChange={(event) => handleSelectLedger(event.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            >
              {userLedgers.map((ledger) => (
                <option key={ledger.id} value={ledger.id}>
                  {ledger.name}
                </option>
              ))}
            </select>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-500">帳本幣別</span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                {activeLedger.currency}
              </span>
            </div>
          </section>

          <nav
            aria-label="主要功能導覽"
            className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
          >
            <h2 className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              工作區
            </h2>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
              {WORKSPACE_NAV.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      clearFeedback();
                      selectTab(item.id);
                    }}
                    className={`group flex min-h-14 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      isActive
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isActive
                          ? "bg-white/15 text-white"
                          : "bg-slate-100 text-slate-600 group-hover:bg-white"
                      }`}
                    >
                      <Icon aria-hidden="true" size={18} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {item.label}
                      </span>
                      <span
                        className={`mt-0.5 hidden truncate text-[11px] sm:block ${
                          isActive ? "text-emerald-100" : "text-slate-500"
                        }`}
                      >
                        {item.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">你的帳本權限</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <UsersRound aria-hidden="true" size={18} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {currentUserRole === "Owner"
                    ? "群組管理者"
                    : currentUserRole === "Editor"
                      ? "編輯成員"
                      : currentUserRole === "Viewer"
                        ? "檢視成員"
                        : "一般成員"}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {activeLedger.members.length} 位帳本成員
                </p>
              </div>
            </div>
          </section>
        </aside>

        <section className="min-w-0">
          <header className="mb-5 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:px-6">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-700">
                {activePage.label}
              </p>
              <h1
                data-testid="active-ledger-title"
                className="mt-1 truncate text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
              >
                {activeLedger.name}
              </h1>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                {PAGE_DESCRIPTIONS[activeTab]}
              </p>
            </div>
            {activeTab !== "expenses" && (
              <Button
                type="button"
                onClick={() => selectTab("expenses")}
                className="shrink-0"
              >
                <Plus aria-hidden="true" className="mr-2 h-4 w-4" />
                新增支出
              </Button>
            )}
          </header>

          {ledgerNotifications.length > 0 && (
            <div
              aria-label="系統最新通知"
              className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-900"
            >
              <span className="font-semibold">最新群組通知：</span>{" "}
              {ledgerNotifications[0]?.message}
            </div>
          )}

          {(feedbackError || feedbackSuccess) && activeTab === "overview" && (
            <div
              role={feedbackError ? "alert" : "status"}
              className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
                feedbackError
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {feedbackError ?? feedbackSuccess}
            </div>
          )}

          {activeTab === "overview" && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      帳本總支出
                    </p>
                    <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
                      <Wallet aria-hidden="true" size={18} />
                    </span>
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-slate-950">
                    {formatCurrencyInteger(totalLedgerExpense, activeLedger.currency)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    共 {activeTransactions.length} 筆支出
                  </p>
                </article>

                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      我的帳本餘額
                    </p>
                    <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
                      {(netBalances[currentUserUid] ?? 0) < 0 ? (
                        <ArrowDownLeft aria-hidden="true" size={18} />
                      ) : (
                        <ArrowUpRight aria-hidden="true" size={18} />
                      )}
                    </span>
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-slate-950">
                    {formatCurrencyInteger(
                      Math.abs(netBalances[currentUserUid] ?? 0),
                      activeLedger.currency,
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {(netBalances[currentUserUid] ?? 0) > 0
                      ? "目前應收"
                      : (netBalances[currentUserUid] ?? 0) < 0
                        ? "目前應付"
                        : "帳款已結清"}
                  </p>
                </article>

                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      待確認還款
                    </p>
                    <span className="rounded-xl bg-amber-50 p-2.5 text-amber-700">
                      <Clock3 aria-hidden="true" size={18} />
                    </span>
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-slate-950">
                    {pendingRepaymentCount} 筆
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    群組中等待收款人確認
                  </p>
                </article>

                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      群組成員
                    </p>
                    <span className="rounded-xl bg-violet-50 p-2.5 text-violet-700">
                      <UsersRound aria-hidden="true" size={18} />
                    </span>
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-slate-950">
                    {activeLedger.members.length} 位
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    一起管理這本帳
                  </p>
                </article>
              </div>

              <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-950">
                        最近支出
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        依日期顯示最近的帳目
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectTab("expenses")}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      查看全部 <ArrowRight aria-hidden="true" size={15} />
                    </button>
                  </div>

                  {recentTransactions.length > 0 ? (
                    <ul className="divide-y divide-slate-100">
                      {recentTransactions.map((transaction) => (
                        <li
                          key={transaction.id}
                          className="flex items-center justify-between gap-4 py-3.5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                              <ReceiptText aria-hidden="true" size={17} />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {transaction.title}
                              </p>
                              <p className="mt-1 truncate text-xs text-slate-500">
                                {transaction.date} ・
                                {activeLedger.memberProfiles[
                                  transaction.payerId
                                ]?.displayName ?? transaction.payerId}
                                {" ・"}
                                {transaction.category}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-sm font-bold text-slate-900">
                            {formatCurrencyInteger(
                              transaction.amount,
                              activeLedger.currency,
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="rounded-xl bg-slate-50 px-4 py-8 text-center">
                      <p className="text-sm font-semibold text-slate-800">
                        還沒有支出紀錄
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        建立第一筆支出，開始和大家一起記帳。
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => selectTab("expenses")}
                        className="mt-4"
                      >
                        <Plus aria-hidden="true" className="mr-1.5 h-4 w-4" />
                        新增第一筆支出
                      </Button>
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-base font-bold text-slate-950">
                    常用功能
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    選擇下一步要處理的帳本事項
                  </p>
                  <div className="mt-4 space-y-2">
                    {WORKSPACE_NAV.filter((item) =>
                      ["expenses", "settlement", "group"].includes(item.id),
                    ).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectTab(item.id)}
                          className="flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left transition hover:border-emerald-200 hover:bg-emerald-50/50"
                        >
                          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                            <Icon aria-hidden="true" size={17} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-slate-800">
                              {item.label}
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {item.description}
                            </span>
                          </span>
                          <ArrowRight
                            aria-hidden="true"
                            className="shrink-0 text-slate-400"
                            size={16}
                          />
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === "expenses" && (
            <TransactionPanel
              key={`${activeLedger.id}-${currentUserUid}`}
              ledger={activeLedger}
              transactions={activeTransactions}
              currentUserUid={currentUserUid}
              currentUserRole={currentUserRole}
              feedbackError={feedbackError}
              feedbackSuccess={feedbackSuccess}
              onAddExpense={handleAddExpense}
              onUpdateExpense={handleUpdateExpense}
              onDeleteExpense={handleDeleteExpense}
            />
          )}

          {activeTab === "settlement" && (
            <SettlementPanel
              key={`settlement-${activeLedger.id}-${currentUserUid}`}
              ledger={activeLedger}
              currentUserUid={currentUserUid}
              netBalances={netBalances}
              suggestedTransfers={suggestedTransfers}
              repayments={activeRepayments}
              feedbackError={feedbackError}
              feedbackSuccess={feedbackSuccess}
              onCreateRepayment={handleCreateRepayment}
              onConfirmRepayment={handleConfirmRepayment}
            />
          )}

          {activeTab === "statistics" && (
            <ExpenseStatisticsPanel
              ledger={activeLedger}
              currentUserUid={currentUserUid}
              statistics={statistics}
              startDate={statsStartDate}
              endDate={statsEndDate}
              feedbackError={feedbackError}
              feedbackSuccess={feedbackSuccess}
              onChangeDateRange={onChangeDateRange}
            />
          )}

          {activeTab === "group" && (
            <LedgerGroupPanel
              ledgers={userLedgers}
              activeLedger={activeLedger}
              firebaseMode={firebaseMode}
              currentUserUid={currentUserUid}
              currentUserRole={currentUserRole}
              netBalances={netBalances}
              feedbackError={feedbackError}
              feedbackSuccess={feedbackSuccess}
              onSelectLedger={handleSelectLedger}
              onCreateLedger={handleCreateLedger}
              onJoinLedger={handleJoinLedger}
              onToggleInviteActive={handleToggleInvite}
              onRemoveMember={handleRemoveMember}
            />
          )}
        </section>
      </main>
    </div>
  );
}
