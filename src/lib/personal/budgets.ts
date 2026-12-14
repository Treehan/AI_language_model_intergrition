/**
 * 個人記帳：每月預算與超支判斷（純函式）
 * - 每個支出分類最多一個預算，另可設定一個「每月總支出」預算（categoryId = null）
 * - 百分比一律整數運算，不用浮點數判斷門檻
 */
import type { Budget, PersonalState } from "@/types/personal";
import { MAX_AMOUNT, type OpContext, type OpResult } from "@/lib/personal/core";
import { daysInMonth, monthRange } from "@/lib/personal/dates";

/** 已用 80% 以上視為「快用完」 */
export const BUDGET_WARNING_PERCENT = 80;

/** 月初第 7 天起才顯示月底推估 */
export const MIN_DAYS_FOR_PROJECTION = 7;

export type BudgetLevel = "ok" | "warning" | "over";

export function budgetIdFor(categoryId: string | null): string {
  return categoryId ? `budget-${categoryId}` : "budget-total";
}

export function setBudget(
  state: PersonalState,
  input: { categoryId: string | null; monthlyLimit: number },
  ctx: OpContext,
): OpResult {
  if (!Number.isSafeInteger(input.monthlyLimit) || input.monthlyLimit <= 0) {
    return { ok: false, error: "請輸入大於 0 的預算金額" };
  }
  if (input.monthlyLimit > MAX_AMOUNT) {
    return { ok: false, error: "預算金額超出可記錄範圍" };
  }
  if (input.categoryId !== null) {
    const category = state.categories[input.categoryId];
    if (!category || category.type !== "expense") {
      return { ok: false, error: "預算只能設定在支出分類" };
    }
  }
  const id = budgetIdFor(input.categoryId);
  const budget: Budget = {
    id,
    categoryId: input.categoryId,
    monthlyLimit: input.monthlyLimit,
    createdAt: state.budgets[id]?.createdAt ?? ctx.nowIso,
  };
  return { ok: true, id, state: { ...state, budgets: { ...state.budgets, [id]: budget } } };
}

export function removeBudget(state: PersonalState, budgetId: string): OpResult {
  if (!state.budgets[budgetId]) {
    return { ok: false, error: "找不到這個預算" };
  }
  const budgets = { ...state.budgets };
  delete budgets[budgetId];
  return { ok: true, state: { ...state, budgets } };
}

export interface BudgetStatus {
  budget: Budget;
  name: string;
  spent: number;
  limit: number;
  /** 剩餘可用（超支時為負數） */
  remaining: number;
  /** 已用百分比（整數，無條件捨去，可超過 100） */
  percent: number;
  level: BudgetLevel;
  /** 僅在檢視「本月」時提供：依目前花費速度推估月底總支出 */
  projected: number | null;
}

function levelOf(spent: number, limit: number): BudgetLevel {
  if (spent > limit) return "over";
  // spent / limit >= 80%  ⇔  spent * 100 >= limit * 80（整數比較）
  if (spent * 100 >= limit * BUDGET_WARNING_PERCENT) return "warning";
  return "ok";
}

/**
 * 計算指定月份所有預算的使用狀況。總預算排第一，其餘依使用率高到低。
 * today 落在該月時，額外計算月底推估值。
 */
export function calculateBudgetStatuses(
  state: PersonalState,
  monthKey: string,
  today: string,
): BudgetStatus[] {
  const { start, end } = monthRange(monthKey);
  // 分開統計「週期性固定支出」與「日常變動支出」：固定支出（房租、訂閱）一個月只發生一次，
  // 不能用花費速度外推，否則月初付完房租就會被誤判為「照速度會超支」
  const spentByCategory = new Map<string, { fixed: number; variable: number }>();
  const total = { fixed: 0, variable: 0 };
  for (const record of Object.values(state.records)) {
    if (record.type !== "expense" || record.date < start || record.date > end) continue;
    const bucket = record.recurringId ? "fixed" : "variable";
    total[bucket] += record.amount;
    const key = record.categoryId ?? "";
    const current = spentByCategory.get(key) ?? { fixed: 0, variable: 0 };
    current[bucket] += record.amount;
    spentByCategory.set(key, current);
  }

  const isCurrentMonth = today >= start && today <= end;
  const [year, month] = monthKey.split("-").map(Number) as [number, number];
  const totalDays = daysInMonth(year, month - 1);
  const elapsedDays = isCurrentMonth ? Number(today.slice(8, 10)) : totalDays;
  // 前 6 天資料太少，推估只會是雜訊
  const canProject = isCurrentMonth && elapsedDays >= MIN_DAYS_FOR_PROJECTION;

  const statuses = Object.values(state.budgets)
    .filter((budget) => budget.categoryId === null || state.categories[budget.categoryId])
    .map((budget) => {
      const parts =
        budget.categoryId === null
          ? total
          : spentByCategory.get(budget.categoryId) ?? { fixed: 0, variable: 0 };
      const spent = parts.fixed + parts.variable;
      const limit = budget.monthlyLimit;
      return {
        budget,
        name: budget.categoryId === null ? "每月總支出" : state.categories[budget.categoryId]!.name,
        spent,
        limit,
        remaining: limit - spent,
        percent: Math.floor((spent * 100) / limit),
        level: levelOf(spent, limit),
        projected: canProject
          ? parts.fixed + Math.round((parts.variable * totalDays) / elapsedDays)
          : null,
      };
    });

  return statuses.sort((a, b) => {
    if (a.budget.categoryId === null) return -1;
    if (b.budget.categoryId === null) return 1;
    return b.spent * a.limit - a.spent * b.limit || a.name.localeCompare(b.name);
  });
}

/**
 * 新增或修改一筆支出後，找出「這次變動才跨過」警示或超支門檻的預算，用來即時提醒
 */
export function newlyCrossedBudgets(
  before: PersonalState,
  after: PersonalState,
  monthKey: string,
  today: string,
): BudgetStatus[] {
  const previous = new Map(
    calculateBudgetStatuses(before, monthKey, today).map((status) => [status.budget.id, status.level]),
  );
  const rank: Record<BudgetLevel, number> = { ok: 0, warning: 1, over: 2 };
  return calculateBudgetStatuses(after, monthKey, today).filter(
    (status) => status.level !== "ok" && rank[status.level] > rank[previous.get(status.budget.id) ?? "ok"],
  );
}
