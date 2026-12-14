import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTER,
  categoryBreakdown,
  filterRecords,
  monthlyTrend,
  toIntegerPercentages,
  totalsOf,
} from "../../src/lib/personal/reports";
import { createDefaultPersonalState } from "../../src/lib/personal/core";
import type { PersonalRecord } from "../../src/types/personal";

const base = createDefaultPersonalState("2026-01-01T00:00:00.000Z");
const accounts = {
  ...base.accounts,
  bank: { id: "bank", name: "台新銀行", kind: "bank" as const, initialBalance: 0, createdAt: "" },
};

function record(id: string, overrides: Partial<PersonalRecord>): PersonalRecord {
  return {
    id,
    type: "expense",
    amount: 100,
    date: "2026-12-10",
    accountId: "acc-cash",
    categoryId: "cat-food",
    note: "",
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

const records = [
  record("r1", { amount: 120, note: "午餐便當" }),
  record("r2", { amount: 1280, categoryId: "cat-shopping", note: "藍牙耳機", accountId: "bank" }),
  record("r3", { type: "income", amount: 52000, categoryId: "cat-salary", date: "2026-12-05", accountId: "bank" }),
  record("r4", { type: "transfer", amount: 5000, categoryId: undefined, toAccountId: "bank", date: "2026-12-06" }),
  record("r5", { amount: 300, date: "2026-11-20", note: "晚餐" }),
  record("r6", { amount: 80, date: "2026-07-01" }),
];

describe("個人記帳：查詢篩選", () => {
  it("依期間、類型、分類、帳戶篩選，轉帳的轉入帳戶也算符合", () => {
    const december = { ...EMPTY_FILTER, start: "2026-12-01", end: "2026-12-31" };
    expect(filterRecords(records, december, base.categories, accounts).map((r) => r.id)).toEqual(["r1", "r2", "r3", "r4"]);
    expect(filterRecords(records, { ...december, type: "expense" }, base.categories, accounts).map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(filterRecords(records, { ...EMPTY_FILTER, categoryId: "cat-food" }, base.categories, accounts).map((r) => r.id)).toEqual(["r1", "r5", "r6"]);
    expect(filterRecords(records, { ...EMPTY_FILTER, accountId: "bank" }, base.categories, accounts).map((r) => r.id)).toEqual(["r2", "r3", "r4"]);
  });

  it("關鍵字可搜尋備註、分類、帳戶、金額（含千分位），多個關鍵字須全部符合", () => {
    const search = (query: string) =>
      filterRecords(records, { ...EMPTY_FILTER, query }, base.categories, accounts).map((r) => r.id);
    expect(search("耳機")).toEqual(["r2"]);
    expect(search("餐飲")).toEqual(["r1", "r5", "r6"]);
    expect(search("台新")).toEqual(["r2", "r3", "r4"]);
    expect(search("1,280")).toEqual(["r2"]);
    expect(search("餐飲 晚餐")).toEqual(["r5"]);
    expect(search("  ")).toHaveLength(records.length);
  });

  it("合計：轉帳另計，不算入收支", () => {
    expect(totalsOf(records.slice(0, 4))).toEqual({ income: 52000, expense: 1400, transfer: 5000, count: 4 });
  });
});

describe("個人記帳：報表", () => {
  it("整數百分比總和恰為 100，全為 0 時皆為 0", () => {
    expect(toIntegerPercentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(toIntegerPercentages([2, 1]).reduce((a, b) => a + b)).toBe(100);
    expect(toIntegerPercentages([0, 0])).toEqual([0, 0]);
    expect(toIntegerPercentages([])).toEqual([]);
  });

  it("分類排行依金額由大到小，只計指定期間與類型", () => {
    const result = categoryBreakdown(records, base.categories, "expense", "2026-12-01", "2026-12-31");
    expect(result.total).toBe(1400);
    expect(result.items.map((item) => [item.name, item.amount, item.count, item.percentage])).toEqual([
      ["購物", 1280, 1, 91],
      ["餐飲", 120, 1, 9],
    ]);
    expect(categoryBreakdown(records, {}, "income", "2026-12-01", "2026-12-31").items[0]!.name).toBe("（已刪除分類）");
  });

  it("月趨勢包含沒有資料的月份、跨年，且不計轉帳", () => {
    const trend = monthlyTrend(records, "2026-12", 6);
    expect(trend.map((point) => point.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(trend[0]).toEqual({ month: "2026-07", income: 0, expense: 80, net: -80 });
    expect(trend[5]).toEqual({ month: "2026-12", income: 52000, expense: 1400, net: 50600 });
    expect(monthlyTrend([], "2027-02", 3).map((point) => point.month)).toEqual(["2026-12", "2027-01", "2027-02"]);
  });
});
