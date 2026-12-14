"use client";

/**
 * 個人記帳工作區容器：持有資料、呼叫 lib/personal 純函式，並把結果傳給純顯示元件
 */
import * as React from "react";
import {
  ChartColumn,
  CloudOff,
  DatabaseBackup,
  FolderTree,
  LayoutDashboard,
  PiggyBank,
  ReceiptText,
  RefreshCw,
  Repeat,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountsPanel } from "@/components/features/personal/AccountsPanel";
import { CategoriesPanel } from "@/components/features/personal/CategoriesPanel";
import { PersonalOverview } from "@/components/features/personal/PersonalOverview";
import { RecordForm } from "@/components/features/personal/RecordForm";
import { RecordList } from "@/components/features/personal/RecordList";
import {
  RECORD_TYPE_LABELS,
  addAccount,
  addCategory,
  addRecord,
  calculateAccountBalances,
  deleteAccount,
  deleteCategory,
  deleteRecord,
  formatTwd,
  renameCategory,
  sortRecordsNewestFirst,
  summarizePeriod,
  updateAccount,
  updateRecord,
  type OpResult,
  type RecordInput,
} from "@/lib/personal/core";
import { addDays, monthRange, shiftMonthKey, toLocalDateString, toMonthKey } from "@/lib/personal/dates";
import { categoryBreakdown, filterRecords, monthlyTrend, totalsOf } from "@/lib/personal/reports";
import {
  RecordFilters,
  formatMonthLabel,
  type RecordFiltersValue,
} from "@/components/features/personal/RecordFilters";
import { ReportsPanel, type ReportPeriod } from "@/components/features/personal/ReportsPanel";
import { BudgetLevelBadge, BudgetPanel } from "@/components/features/personal/BudgetPanel";
import { RecurringPanel } from "@/components/features/personal/RecurringPanel";
import {
  addRecurringRule,
  deleteRecurringRule,
  generateDueRecords,
  nextOccurrence,
  setRecurringActive,
  updateRecurringRule,
} from "@/lib/personal/recurring";
import {
  calculateBudgetStatuses,
  newlyCrossedBudgets,
  removeBudget,
  setBudget,
} from "@/lib/personal/budgets";
import type { CategoryType } from "@/types/personal";
import { usePersonalStore } from "@/lib/personal/usePersonalStore";
import { DataPanel } from "@/components/features/personal/DataPanel";
import {
  backupFileName,
  countState,
  parseBackup,
  recordsToCsv,
  serializeBackup,
} from "@/lib/personal/backup";
import { downloadTextFile, readLastBackupAt, writeLastBackupAt } from "@/lib/personal/download";
import type { PersonalState } from "@/types/personal";

type PersonalTab =
  | "overview"
  | "records"
  | "reports"
  | "budgets"
  | "recurring"
  | "accounts"
  | "categories"
  | "data";

const TABS: { id: PersonalTab; label: string; icon: typeof Wallet }[] = [
  { id: "overview", label: "總覽", icon: LayoutDashboard },
  { id: "records", label: "收支明細", icon: ReceiptText },
  { id: "reports", label: "報表", icon: ChartColumn },
  { id: "budgets", label: "預算", icon: PiggyBank },
  { id: "recurring", label: "週期收支", icon: Repeat },
  { id: "accounts", label: "帳戶", icon: Wallet },
  { id: "categories", label: "分類", icon: FolderTree },
  { id: "data", label: "備份與匯出", icon: DatabaseBackup },
];

export interface PersonalFinanceWorkspaceProps {
  uid: string;
  firebaseMode: boolean;
}

/** "YYYY-MM" → 該月起訖；"YYYY" → 該年起訖；null → 不限 */
function periodRange(period: string | null): { start: string; end: string } {
  if (!period) return { start: "", end: "" };
  if (period.length === 4) return { start: `${period}-01-01`, end: `${period}-12-31` };
  return monthRange(period);
}

function useOnlineStatus(): boolean {
  return React.useSyncExternalStore(
    (callback) => {
      window.addEventListener("online", callback);
      window.addEventListener("offline", callback);
      return () => {
        window.removeEventListener("online", callback);
        window.removeEventListener("offline", callback);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

export function PersonalFinanceWorkspace({ uid, firebaseMode }: PersonalFinanceWorkspaceProps) {
  const store = usePersonalStore(uid, firebaseMode);
  const online = useOnlineStatus();
  const [tab, setTab] = React.useState<PersonalTab>("overview");
  const [editingRecordId, setEditingRecordId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  // 每次畫面更新都重新取得今天，跨過午夜後預設日期也會正確
  const today = toLocalDateString(new Date());

  const { state } = store;
  const accounts = React.useMemo(
    () => Object.values(state.accounts).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name)),
    [state.accounts],
  );
  const categories = React.useMemo(
    () => Object.values(state.categories).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [state.categories],
  );
  const allRecords = React.useMemo(
    () => sortRecordsNewestFirst(Object.values(state.records)),
    [state.records],
  );
  const balances = React.useMemo(() => calculateAccountBalances(state), [state]);
  const categoryUsage = React.useMemo(() => {
    const usage: Record<string, number> = {};
    for (const record of allRecords) {
      if (record.categoryId) usage[record.categoryId] = (usage[record.categoryId] ?? 0) + 1;
    }
    return usage;
  }, [allRecords]);

  const currentMonth = toMonthKey(today);
  const { start: monthStart, end: monthEnd } = monthRange(currentMonth);
  const monthSummary = summarizePeriod(allRecords, monthStart, monthEnd);

  // 收支明細的查詢條件：預設只看本月，避免資料一多就整頁塞滿
  const [filters, setFilters] = React.useState<RecordFiltersValue>(() => ({
    month: currentMonth,
    type: "all",
    categoryId: "",
    accountId: "",
    query: "",
  }));
  const filterRange = periodRange(filters.month);
  const filteredRecords = React.useMemo(
    () =>
      filterRecords(
        allRecords,
        { ...filters, start: filterRange.start, end: filterRange.end },
        state.categories,
        state.accounts,
      ),
    [allRecords, filters, filterRange.start, filterRange.end, state.categories, state.accounts],
  );
  const filteredTotals = totalsOf(filteredRecords);

  // 週期性收支：資料載入後（以及跨過午夜後）自動補記到期的紀錄
  const lastGenerationDay = React.useRef<string | null>(null);
  const { status: storeStatus, state: storeState, apply: applyState } = store;
  React.useEffect(() => {
    if (storeStatus !== "ready" || lastGenerationDay.current === today) return;
    lastGenerationDay.current = today;
    const generated = generateDueRecords(storeState, today, new Date().toISOString());
    if (generated.state === storeState) return;
    if (!applyState(generated.state)) return;
    const parts: string[] = [];
    if (generated.created.length > 0) {
      parts.push(
        `已自動記帳 ${generated.created.length} 筆週期性收支（${[...new Set(generated.created.map((record) => record.note))].join("、")}）`,
      );
    }
    if (generated.skippedRules.length > 0) {
      parts.push(`「${generated.skippedRules.join("、")}」的帳戶或分類已刪除，無法自動記帳，請到「週期收支」修改`);
    }
    if (parts.length > 0) {
      queueMicrotask(() => setNotice(parts.join("；")));
    }
  }, [storeStatus, storeState, applyState, today]);
  const recurringRules = React.useMemo(
    () => Object.values(state.recurring).sort((a, b) => Number(b.active) - Number(a.active) || a.note.localeCompare(b.note)),
    [state.recurring],
  );

  // 預算
  const [budgetMonth, setBudgetMonth] = React.useState(currentMonth);
  const budgetStatuses = React.useMemo(
    () => calculateBudgetStatuses(state, budgetMonth, today),
    [state, budgetMonth, today],
  );
  const currentBudgetAlerts = React.useMemo(
    () => calculateBudgetStatuses(state, currentMonth, today).filter((status) => status.level !== "ok"),
    [state, currentMonth, today],
  );

  // 報表：月報看「該月排行 + 近 6 個月趨勢」，年報看「全年排行 + 該年 12 個月趨勢」
  const [reportMonth, setReportMonth] = React.useState(currentMonth);
  const [reportPeriod, setReportPeriod] = React.useState<ReportPeriod>("month");
  const [breakdownType, setBreakdownType] = React.useState<CategoryType>("expense");
  const reportYear = reportMonth.slice(0, 4);
  const reportKey = reportPeriod === "month" ? reportMonth : reportYear;
  const reportRange = periodRange(reportKey);
  const breakdown = React.useMemo(
    () => categoryBreakdown(allRecords, state.categories, breakdownType, reportRange.start, reportRange.end),
    [allRecords, state.categories, breakdownType, reportRange.start, reportRange.end],
  );
  const trend = React.useMemo(
    () =>
      reportPeriod === "month"
        ? monthlyTrend(allRecords, reportMonth, 6)
        : monthlyTrend(allRecords, `${reportYear}-12`, 12),
    [allRecords, reportMonth, reportPeriod, reportYear],
  );

  /** 套用純函式的結果並寫入儲存層；回傳錯誤訊息或 null */
  const commit = (result: OpResult, successMessage?: string): string | null => {
    if (!result.ok) {
      return result.error;
    }
    if (!store.apply(result.state)) {
      return "儲存失敗，請稍後再試";
    }
    setNotice(successMessage ?? null);
    return null;
  };

  const run = (operation: (current: PersonalState) => OpResult, successMessage?: string) =>
    commit(operation(store.state), successMessage);

  const handleSubmitRecord = (input: RecordInput): string | null => {
    const ctx = store.makeContext();
    const before = store.state;
    const result = editingRecordId
      ? updateRecord(before, editingRecordId, input, ctx)
      : addRecord(before, input, ctx);
    let message = editingRecordId
      ? "已儲存修改"
      : `已記下${RECORD_TYPE_LABELS[input.type]} ${formatTwd(input.amount)}`;
    if (result.ok && input.type === "expense") {
      // 這筆支出讓哪些預算「剛好」跨過 80% 或 100%，當下就提醒
      const crossed = newlyCrossedBudgets(before, result.state, toMonthKey(input.date), ctx.today);
      if (crossed.length > 0) {
        message += `。注意：${crossed
          .map((status) => `${status.name}預算已用 ${status.percent}%${status.level === "over" ? "，已超支" : ""}`)
          .join("；")}`;
      }
    }
    const error = commit(result, message);
    if (!error) {
      if (editingRecordId) setEditingRecordId(null);
      // 存到其他月份時，清單跟著切到那個月，避免紀錄「看起來不見了」
      const recordMonth = toMonthKey(input.date);
      setFilters((current) => {
        if (!current.month || input.date.startsWith(current.month)) return current;
        return { ...current, month: current.month.length === 4 ? recordMonth.slice(0, 4) : recordMonth };
      });
    }
    return error;
  };

  // 備份與匯出
  const [lastBackupAt, setLastBackupAt] = React.useState<string | null>(() =>
    typeof window === "undefined" ? null : readLastBackupAt(uid),
  );

  const downloadBackup = (fileName: string) => {
    const nowIso = new Date().toISOString();
    downloadTextFile(fileName, serializeBackup(store.state, nowIso), "application/json");
    writeLastBackupAt(uid, nowIso);
    setLastBackupAt(nowIso);
  };

  const exportFilteredCsv = () => {
    const period = filters.month ? formatMonthLabel(filters.month).replace(/\s/g, "") : "全部期間";
    const narrowed =
      filters.type !== "all" || filters.categoryId || filters.accountId || filters.query.trim() ? "-篩選" : "";
    downloadTextFile(`記帳明細-${period}${narrowed}.csv`, recordsToCsv(filteredRecords, state), "text/csv");
    setNotice(`已匯出 ${filteredRecords.length} 筆紀錄`);
  };

  const handleRestore = (restored: PersonalState): string | null => {
    // 先替目前資料留一份備份，萬一選錯檔案還能救回
    downloadBackup(backupFileName(`${today}-還原前`));
    if (!store.apply(restored)) {
      return "還原失敗：無法寫入資料，目前資料沒有變動";
    }
    setEditingRecordId(null);
    // 篩選條件可能指向還原後已不存在的分類／帳戶，回到預設的本月檢視
    setFilters({ month: currentMonth, type: "all", categoryId: "", accountId: "", query: "" });
    // 備份裡的週期性收支可能已有新的到期日：讓自動記帳重新檢查一次
    lastGenerationDay.current = null;
    const counts = countState(restored);
    setNotice(
      `已從備份還原：${counts.records} 筆紀錄、${counts.accounts} 個帳戶、${counts.categories} 個分類。還原前的資料已另存為備份檔下載。`,
    );
    return null;
  };

  const editingRecord = editingRecordId ? state.records[editingRecordId] ?? null : null;

  if (store.status === "loading") {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white px-5 py-8 text-sm text-slate-600">
        {firebaseMode && !online ? "目前離線，連上網路後會載入你的雲端記帳資料…" : "正在載入記帳資料…"}
      </p>
    );
  }

  if (store.status === "corrupt") {
    return (
      <div role="alert" className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
        <p className="font-semibold">瀏覽器中儲存的記帳資料已損壞，無法讀取。</p>
        <p>
          為了避免覆蓋你的資料，系統暫停了所有寫入。你可以把損壞的資料另存一份備份後重新開始，
          備份會保留在瀏覽器中，之後可以交給技術人員協助救回。
        </p>
        <Button
          type="button"
          variant="destructive"
          onClick={() => {
            const backupKey = store.resetCorruptData();
            if (backupKey) setNotice(`已另存損壞資料（${backupKey}），並重新開始記帳`);
          }}
        >
          另存損壞資料並重新開始
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="個人記帳功能" className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setTab(item.id);
                  setNotice(null);
                }}
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  active ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon aria-hidden="true" size={16} />
                {item.label}
              </button>
            );
          })}
        </nav>
        {firebaseMode && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500" aria-live="polite">
            {!online ? (
              <>
                <CloudOff size={14} aria-hidden="true" className="text-amber-600" />
                離線中，紀錄已存在這台裝置，連線後自動上傳
              </>
            ) : store.pendingWrites > 0 ? (
              <>
                <RefreshCw size={14} aria-hidden="true" className="animate-spin text-sky-600" />
                同步中…
              </>
            ) : (
              "已同步到雲端"
            )}
          </p>
        )}
      </div>

      {store.storageError && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{store.storageError}</span>
          <Button type="button" size="sm" variant="ghost" onClick={store.clearStorageError}>
            關閉
          </Button>
        </div>
      )}
      {store.invalidDocuments > 0 && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          雲端有 {store.invalidDocuments} 筆資料格式不正確，暫時無法顯示（資料仍保留在雲端，沒有被刪除）。
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      {tab === "overview" && (
        <PersonalOverview
          monthLabel="本月"
          monthSummary={monthSummary}
          accounts={accounts}
          balances={balances}
          recentRecords={allRecords.slice(0, 6)}
          categories={state.categories}
          accountsById={state.accounts}
          onQuickAdd={() => {
            setTab("records");
            setNotice(null);
          }}
          upcoming={recurringRules
            .filter((rule) => rule.active)
            .map((rule) => ({ id: rule.id, note: rule.note, date: nextOccurrence(rule), amount: rule.amount, type: rule.type }))
            .filter((item) => item.date >= today && item.date <= addDays(today, 7))
            .sort((a, b) => a.date.localeCompare(b.date))}
          alerts={
            currentBudgetAlerts.length > 0 && (
              <section
                aria-label="預算提醒"
                className="rounded-2xl border border-amber-200 bg-amber-50 p-4"
              >
                <h2 className="text-sm font-bold text-amber-950">本月預算提醒</h2>
                <ul className="mt-2 space-y-1.5">
                  {currentBudgetAlerts.map((status) => (
                    <li key={status.budget.id} className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
                      <BudgetLevelBadge level={status.level} />
                      <span className="font-semibold">{status.name}</span>
                      <span className="tabular-nums text-slate-600">
                        已用 {status.percent}%（{formatTwd(status.spent)} / {formatTwd(status.limit)}）
                      </span>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => {
                    setBudgetMonth(currentMonth);
                    setTab("budgets");
                  }}
                >
                  查看預算
                </Button>
              </section>
            )
          }
        />
      )}

      {tab === "budgets" && (
        <BudgetPanel
          month={budgetMonth}
          isCurrentMonth={budgetMonth === currentMonth}
          statuses={budgetStatuses}
          expenseCategories={categories.filter((category) => category.type === "expense")}
          onShiftMonth={(offset) => setBudgetMonth((month) => shiftMonthKey(month, offset))}
          onSave={(categoryId, monthlyLimit) =>
            run((current) => setBudget(current, { categoryId, monthlyLimit }, store.makeContext()), "已儲存預算")
          }
          onRemove={(budgetId) => run((current) => removeBudget(current, budgetId), "已移除預算")}
        />
      )}

      {tab === "records" && (
        <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
          <div className="xl:sticky xl:top-6 xl:self-start">
            <RecordForm
              key={editingRecordId ?? "new"}
              accounts={accounts}
              categories={categories}
              today={today}
              editing={editingRecord}
              onSubmit={handleSubmitRecord}
              onCancelEdit={() => setEditingRecordId(null)}
            />
          </div>
          <section className="min-w-0 space-y-4">
            <RecordFilters
              value={filters}
              currentMonth={currentMonth}
              accounts={accounts}
              categories={categories}
              totals={filteredTotals}
              onChange={setFilters}
              onShiftMonth={(offset) =>
                setFilters((current) => {
                  const period = current.month ?? currentMonth;
                  return {
                    ...current,
                    month:
                      period.length === 4
                        ? String(Number(period) + offset)
                        : shiftMonthKey(period, offset),
                  };
                })
              }
              onExport={exportFilteredCsv}
            />
            <RecordList
              records={filteredRecords}
              accounts={state.accounts}
              categories={state.categories}
              editingId={editingRecordId}
              emptyMessage={
                allRecords.length === 0
                  ? "還沒有任何紀錄，用左邊的表單記下第一筆吧。"
                  : "沒有符合條件的紀錄，試試切換月份或清除篩選。"
              }
              onEdit={(recordId) => {
                setEditingRecordId(recordId);
                setNotice(null);
              }}
              onDelete={(recordId) => {
                const error = run((current) => deleteRecord(current, recordId), "已刪除紀錄");
                if (error) setNotice(error);
                if (editingRecordId === recordId) setEditingRecordId(null);
              }}
            />
          </section>
        </div>
      )}

      {tab === "reports" && (
        <ReportsPanel
          period={reportPeriod}
          periodLabel={formatMonthLabel(reportKey)}
          trendTitle={reportPeriod === "month" ? "近 6 個月收支趨勢" : `${reportYear} 年每月收支`}
          onChangePeriod={setReportPeriod}
          breakdownType={breakdownType}
          breakdown={breakdown}
          trend={trend}
          onShiftMonth={(offset) =>
            setReportMonth((month) => shiftMonthKey(month, reportPeriod === "month" ? offset : offset * 12))
          }
          onChangeBreakdownType={setBreakdownType}
          onSelectCategory={(categoryId) => {
            // 從報表點分類 → 直接看同期間、該分類的明細
            setFilters({ month: reportKey, type: breakdownType, categoryId, accountId: "", query: "" });
            setTab("records");
            setNotice(null);
          }}
        />
      )}

      {tab === "recurring" && (
        <RecurringPanel
          rules={recurringRules}
          accounts={accounts}
          categories={categories}
          accountsById={state.accounts}
          categoriesById={state.categories}
          today={today}
          onAdd={(input) => {
            const ctx = store.makeContext();
            const added = addRecurringRule(store.state, input, ctx);
            if (!added.ok) return added.error;
            // 開始日期在今天或之前：立刻補記，不必等下次打開 App
            const generated = generateDueRecords(added.state, ctx.today, ctx.nowIso);
            return commit(
              { ok: true, state: generated.state },
              generated.created.length > 0
                ? `已新增「${input.note.trim()}」，並補記 ${generated.created.length} 筆到今天為止的紀錄`
                : `已新增「${input.note.trim()}」，${input.startDate} 會自動記帳`,
            );
          }}
          onUpdate={(ruleId, input) =>
            run((current) => updateRecurringRule(current, ruleId, input, today), "已更新週期性收支")
          }
          onToggleActive={(ruleId, active) =>
            run(
              (current) => setRecurringActive(current, ruleId, active, today),
              active ? "已恢復，之後到期會自動記帳（暫停期間的不會補記）" : "已暫停自動記帳",
            )
          }
          onDelete={(ruleId) => run((current) => deleteRecurringRule(current, ruleId), "已刪除週期性收支，已記下的紀錄都保留")}
        />
      )}

      {tab === "accounts" && (
        <AccountsPanel
          accounts={accounts}
          balances={balances}
          onAdd={(input) => run((current) => addAccount(current, input, store.makeContext()), `已新增帳戶「${input.name.trim()}」`)}
          onUpdate={(accountId, input) => run((current) => updateAccount(current, accountId, input), "已更新帳戶")}
          onDelete={(accountId) => run((current) => deleteAccount(current, accountId), "已刪除帳戶")}
        />
      )}

      {tab === "categories" && (
        <CategoriesPanel
          categories={categories}
          usage={categoryUsage}
          onAdd={(input) => run((current) => addCategory(current, input, store.makeContext()), `已新增分類「${input.name.trim()}」`)}
          onRename={(categoryId, name) => run((current) => renameCategory(current, categoryId, name), "已更新分類名稱")}
          onDelete={(categoryId) => run((current) => deleteCategory(current, categoryId), "已刪除分類")}
        />
      )}

      {tab === "data" && (
        <DataPanel
          firebaseMode={firebaseMode}
          counts={countState(state)}
          lastBackupAt={lastBackupAt}
          nowMs={Date.parse(`${today}T12:00:00`)}
          onExportBackup={() => {
            downloadBackup(backupFileName(today));
            setNotice("已下載備份檔，請存放在安全的地方（例如雲端硬碟）");
          }}
          onExportCsv={() => {
            downloadTextFile(`記帳明細-全部-${today}.csv`, recordsToCsv(allRecords, state), "text/csv");
            setNotice(`已匯出全部 ${allRecords.length} 筆紀錄`);
          }}
          onParseBackup={parseBackup}
          onRestore={handleRestore}
        />
      )}
    </div>
  );
}
