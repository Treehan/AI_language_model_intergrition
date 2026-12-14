import { describe, expect, it } from "vitest";
import {
  MAX_CATCH_UP,
  addRecurringRule,
  deleteRecurringRule,
  dueOccurrences,
  generateDueRecords,
  nextOccurrence,
  occurrenceDate,
  recurringRecordId,
  setRecurringActive,
  updateRecurringRule,
  type RecurringInput,
} from "../../src/lib/personal/recurring";
import { createDefaultPersonalState, deleteRecord, type OpContext, type OpResult } from "../../src/lib/personal/core";
import type { PersonalState, RecurringRule } from "../../src/types/personal";

const ctx: OpContext = { nowIso: "2026-12-14T00:00:00.000Z", today: "2026-12-14", newId: () => "rule-1" };

function ok(result: OpResult): PersonalState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

const rent: RecurringInput = {
  type: "expense",
  amount: 15000,
  accountId: "acc-cash",
  categoryId: "cat-home",
  note: "房租",
  frequency: "monthly",
  startDate: "2026-10-01",
};

function rule(overrides: Partial<RecurringRule>): RecurringRule {
  return { id: "r", ...rent, lastGeneratedDate: null, active: true, createdAt: "", ...overrides };
}

describe("週期性收支：發生日期", () => {
  it("每月以起始日為準，短月取月底後下個月會回到原本的日", () => {
    const monthEnd = rule({ startDate: "2026-01-31" });
    expect([0, 1, 2, 3].map((index) => occurrenceDate(monthEnd, index))).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("每週、每年（含閏年 2/29）", () => {
    expect(occurrenceDate(rule({ frequency: "weekly", startDate: "2026-12-28" }), 1)).toBe("2027-01-04");
    const leap = rule({ frequency: "yearly", startDate: "2028-02-29" });
    expect([occurrenceDate(leap, 1), occurrenceDate(leap, 4)]).toEqual(["2029-02-28", "2032-02-29"]);
  });

  it("只列出到今天為止、上次記帳之後的日期；暫停時不列出；有補記上限", () => {
    expect(dueOccurrences(rule({}), "2026-12-14")).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
    expect(dueOccurrences(rule({ lastGeneratedDate: "2026-11-01" }), "2026-12-14")).toEqual(["2026-12-01"]);
    expect(dueOccurrences(rule({ active: false }), "2026-12-14")).toEqual([]);
    expect(dueOccurrences(rule({ frequency: "weekly", startDate: "2020-01-01" }), "2026-12-14")).toHaveLength(MAX_CATCH_UP);
    expect(nextOccurrence(rule({ lastGeneratedDate: "2026-12-01" }))).toBe("2027-01-01");
  });
});

describe("週期性收支：自動記帳", () => {
  it("補記到期紀錄、標記來源規則，重跑不會重複", () => {
    let state = ok(addRecurringRule(createDefaultPersonalState(ctx.nowIso), rent, ctx));
    const first = generateDueRecords(state, "2026-12-14", ctx.nowIso);
    expect(first.created.map((record) => record.date)).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
    expect(first.state.records[recurringRecordId("rule-1", "2026-11-01")]).toMatchObject({
      amount: 15000,
      note: "房租",
      recurringId: "rule-1",
      categoryId: "cat-home",
    });
    expect(first.state.recurring["rule-1"]!.lastGeneratedDate).toBe("2026-12-01");

    state = first.state;
    const again = generateDueRecords(state, "2026-12-14", ctx.nowIso);
    expect(again.created).toEqual([]);
    expect(again.state).toBe(state);

    // 使用者刪掉其中一筆，不會被補回來
    state = ok(deleteRecord(state, recurringRecordId("rule-1", "2026-11-01")));
    expect(generateDueRecords(state, "2026-12-31", ctx.nowIso).created).toEqual([]);
    expect(generateDueRecords(state, "2027-01-01", ctx.nowIso).created.map((record) => record.date)).toEqual(["2027-01-01"]);
  });

  it("帳戶或分類被刪除時跳過並回報，不會產生壞資料", () => {
    const state = ok(addRecurringRule(createDefaultPersonalState(ctx.nowIso), rent, ctx));
    const { ["cat-home"]: _removed, ...categories } = state.categories;
    void _removed;
    const result = generateDueRecords({ ...state, categories }, "2026-12-14", ctx.nowIso);
    expect(result.created).toEqual([]);
    expect(result.skippedRules).toEqual(["房租"]);
  });

  it("暫停後恢復：跳過暫停期間，但今天到期的仍會記帳", () => {
    let state = ok(addRecurringRule(createDefaultPersonalState(ctx.nowIso), { ...rent, startDate: "2026-09-14" }, ctx));
    state = generateDueRecords(state, "2026-09-14", ctx.nowIso).state;
    state = ok(setRecurringActive(state, "rule-1", false, "2026-09-20"));
    expect(generateDueRecords(state, "2026-11-30", ctx.nowIso).created).toEqual([]);
    state = ok(setRecurringActive(state, "rule-1", true, "2026-12-14"));
    expect(generateDueRecords(state, "2026-12-14", ctx.nowIso).created.map((record) => record.date)).toEqual(["2026-12-14"]);
  });

  it("新增檢查：名稱必填、分類類型要對、開始日期不可超過一年前", () => {
    const state = createDefaultPersonalState(ctx.nowIso);
    expect(addRecurringRule(state, { ...rent, note: " " }, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("名稱") });
    expect(addRecurringRule(state, { ...rent, categoryId: "cat-salary" }, ctx)).toMatchObject({ ok: false, error: "請選擇支出分類" });
    expect(addRecurringRule(state, { ...rent, startDate: "2025-12-01" }, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("一年前") });
    expect(addRecurringRule(state, { ...rent, amount: 0 }, ctx).ok).toBe(false);
  });

  it("修改只改金額等欄位；刪除規則保留已產生紀錄", () => {
    let state = ok(addRecurringRule(createDefaultPersonalState(ctx.nowIso), rent, ctx));
    state = generateDueRecords(state, "2026-12-14", ctx.nowIso).state;
    state = ok(updateRecurringRule(state, "rule-1", { amount: 16000, accountId: "acc-cash", categoryId: "cat-home", note: "房租（調漲）" }, "2026-12-14"));
    expect(state.recurring["rule-1"]).toMatchObject({ amount: 16000, note: "房租（調漲）", startDate: "2026-10-01" });
    expect(state.records[recurringRecordId("rule-1", "2026-12-01")]!.amount).toBe(15000);
    state = ok(deleteRecurringRule(state, "rule-1"));
    expect(state.recurring).toEqual({});
    expect(Object.keys(state.records)).toHaveLength(3);
  });
});
