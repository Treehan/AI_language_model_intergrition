/**
 * 個人記帳：查詢篩選與統計報表（純函式）
 */
import type { Account, Category, CategoryType, PersonalRecord, RecordType } from "@/types/personal";
import { monthRange, shiftMonthKey } from "@/lib/personal/dates";

export interface RecordFilter {
  /** 起訖日期（含），空字串代表不限 */
  start: string;
  end: string;
  type: RecordType | "all";
  categoryId: string;
  accountId: string;
  /** 關鍵字：比對備註、分類名稱、帳戶名稱與金額 */
  query: string;
}

export const EMPTY_FILTER: RecordFilter = {
  start: "",
  end: "",
  type: "all",
  categoryId: "",
  accountId: "",
  query: "",
};

export function filterRecords(
  records: readonly PersonalRecord[],
  filter: RecordFilter,
  categories: Record<string, Category>,
  accounts: Record<string, Account>,
): PersonalRecord[] {
  const keywords = filter.query
    .trim()
    .toLowerCase()
    .replace(/,/g, "")
    .split(/\s+/)
    .filter(Boolean);

  return records.filter((record) => {
    if (filter.start && record.date < filter.start) return false;
    if (filter.end && record.date > filter.end) return false;
    if (filter.type !== "all" && record.type !== filter.type) return false;
    if (filter.categoryId && record.categoryId !== filter.categoryId) return false;
    if (
      filter.accountId &&
      record.accountId !== filter.accountId &&
      record.toAccountId !== filter.accountId
    ) {
      return false;
    }
    if (keywords.length === 0) return true;
    const haystack = [
      record.note,
      categories[record.categoryId ?? ""]?.name ?? "",
      accounts[record.accountId]?.name ?? "",
      accounts[record.toAccountId ?? ""]?.name ?? "",
      String(record.amount),
    ]
      .join(" ")
      .toLowerCase();
    // 多個關鍵字須全部符合（AND）
    return keywords.every((keyword) => haystack.includes(keyword));
  });
}

/** 篩選結果的合計；轉帳另計，不算入收支 */
export function totalsOf(records: readonly PersonalRecord[]): {
  income: number;
  expense: number;
  transfer: number;
  count: number;
} {
  let income = 0;
  let expense = 0;
  let transfer = 0;
  for (const record of records) {
    if (record.type === "income") income += record.amount;
    else if (record.type === "expense") expense += record.amount;
    else transfer += record.amount;
  }
  return { income, expense, transfer, count: records.length };
}

/**
 * 以最大餘數法把比例分配成整數百分比，讓總和剛好為 100（全為 0 時皆為 0）
 */
export function toIntegerPercentages(amounts: readonly number[]): number[] {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  if (total <= 0) {
    return amounts.map(() => 0);
  }
  const raw = amounts.map((amount) => (amount * 100) / total);
  const floors = raw.map((value) => Math.floor(value));
  let remaining = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (remaining <= 0) break;
    floors[index]! += 1;
    remaining -= 1;
  }
  return floors;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  amount: number;
  count: number;
  percentage: number;
}

/** 指定期間、指定收支類型的分類排行（金額大到小） */
export function categoryBreakdown(
  records: readonly PersonalRecord[],
  categories: Record<string, Category>,
  type: CategoryType,
  start: string,
  end: string,
): { total: number; items: CategoryBreakdownItem[] } {
  const sums = new Map<string, { amount: number; count: number }>();
  for (const record of records) {
    if (record.type !== type || record.date < start || record.date > end) continue;
    const key = record.categoryId ?? "";
    const current = sums.get(key) ?? { amount: 0, count: 0 };
    sums.set(key, { amount: current.amount + record.amount, count: current.count + 1 });
  }
  const entries = [...sums.entries()].sort(
    (a, b) => b[1].amount - a[1].amount || a[0].localeCompare(b[0]),
  );
  const percentages = toIntegerPercentages(entries.map(([, value]) => value.amount));
  const items = entries.map(([categoryId, value], index) => ({
    categoryId,
    name: categories[categoryId]?.name ?? "（已刪除分類）",
    amount: value.amount,
    count: value.count,
    percentage: percentages[index]!,
  }));
  return { total: items.reduce((sum, item) => sum + item.amount, 0), items };
}

export interface MonthlyTrendPoint {
  month: string;
  income: number;
  expense: number;
  net: number;
}

/** 以 endMonth 為最後一個月，往前共 months 個月的收支趨勢（舊到新） */
export function monthlyTrend(
  records: readonly PersonalRecord[],
  endMonth: string,
  months: number,
): MonthlyTrendPoint[] {
  const points: MonthlyTrendPoint[] = [];
  const index = new Map<string, MonthlyTrendPoint>();
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const month = shiftMonthKey(endMonth, -offset);
    const point = { month, income: 0, expense: 0, net: 0 };
    points.push(point);
    index.set(month, point);
  }
  const first = monthRange(points[0]!.month).start;
  const last = monthRange(endMonth).end;
  for (const record of records) {
    if (record.date < first || record.date > last) continue;
    const point = index.get(record.date.slice(0, 7));
    if (!point) continue;
    if (record.type === "income") point.income += record.amount;
    else if (record.type === "expense") point.expense += record.amount;
  }
  for (const point of points) {
    point.net = point.income - point.expense;
  }
  return points;
}
