import { describe, expect, it } from "vitest";
import {
  addAccount,
  addCategory,
  addRecord,
  calculateAccountBalances,
  createDefaultPersonalState,
  deleteAccount,
  deleteCategory,
  deleteRecord,
  parseAmountInput,
  parseSignedAmountInput,
  renameCategory,
  sortRecordsNewestFirst,
  summarizePeriod,
  updateRecord,
  validateRecordDate,
  type OpContext,
  type OpResult,
  type RecordInput,
} from "../../src/lib/personal/core";
import { addMonthsClamped, isValidDateString, monthRange, shiftMonthKey } from "../../src/lib/personal/dates";
import { normalizePersonalState } from "../../src/lib/personal/normalize";
import type { PersonalState } from "../../src/types/personal";

function makeContext(): OpContext {
  let counter = 0;
  return {
    nowIso: "2026-12-14T08:00:00.000Z",
    today: "2026-12-14",
    newId: () => `id-${++counter}`,
  };
}

function expectOk(result: OpResult): PersonalState {
  if (!result.ok) {
    throw new Error(`預期成功，卻得到錯誤：${result.error}`);
  }
  return result.state;
}

function expectError(result: OpResult): string {
  if (result.ok) {
    throw new Error("預期失敗，卻成功了");
  }
  return result.error;
}

const expense = (overrides: Partial<RecordInput> = {}): RecordInput => ({
  type: "expense",
  amount: 120,
  date: "2026-12-14",
  accountId: "acc-cash",
  categoryId: "cat-food",
  note: "午餐",
  ...overrides,
});

describe("個人記帳：金額與日期輸入檢查", () => {
  it("金額只接受正整數，可含千分位逗號", () => {
    expect(parseAmountInput("1,200")).toEqual({ ok: true, value: 1200 });
    expect(parseAmountInput(" 85 ")).toEqual({ ok: true, value: 85 });
    for (const bad of ["", "0", "-5", "12.5", "1e3", "abc", "１２"]) {
      expect(parseAmountInput(bad).ok, `「${bad}」應被拒絕`).toBe(false);
    }
    expect(parseAmountInput("1000000000001").ok).toBe(false);
  });

  it("期初餘額允許 0 與負數（信用卡欠款），空白視為 0", () => {
    expect(parseSignedAmountInput("-3,500")).toEqual({ ok: true, value: -3500 });
    expect(parseSignedAmountInput("")).toEqual({ ok: true, value: 0 });
    expect(parseSignedAmountInput("-0")).toEqual({ ok: true, value: 0 });
    expect(parseSignedAmountInput("3.5").ok).toBe(false);
  });

  it("日期須真實存在、不早於 1970、不晚於一年後", () => {
    expect(validateRecordDate("2026-02-29", "2026-12-14")).toBe("請選擇有效的日期");
    expect(validateRecordDate("1969-12-31", "2026-12-14")).toMatch("1970");
    expect(validateRecordDate("2028-01-01", "2026-12-14")).toMatch("一年後");
    expect(validateRecordDate("2027-12-14", "2026-12-14")).toBeNull();
    expect(isValidDateString("2028-02-29")).toBe(true);
  });
});

describe("個人記帳：收支紀錄", () => {
  it("新增支出、收入與轉帳後，帳戶餘額正確", () => {
    const ctx = makeContext();
    let state = createDefaultPersonalState(ctx.nowIso);
    state = expectOk(addAccount(state, { name: "銀行", kind: "bank", initialBalance: 10000 }, ctx));
    const bankId = "id-1";

    state = expectOk(addRecord(state, expense({ amount: 300 }), ctx));
    state = expectOk(addRecord(state, { type: "income", amount: 50000, date: "2026-12-05", accountId: bankId, categoryId: "cat-salary", note: "" }, ctx));
    state = expectOk(addRecord(state, { type: "transfer", amount: 2000, date: "2026-12-06", accountId: bankId, toAccountId: "acc-cash", note: "提款" }, ctx));

    expect(calculateAccountBalances(state)).toEqual({
      "acc-cash": -300 + 2000,
      [bankId]: 10000 + 50000 - 2000,
    });
    // 轉帳不計入收支
    expect(summarizePeriod(Object.values(state.records), "2026-12-01", "2026-12-31")).toEqual({
      income: 50000,
      expense: 300,
      net: 49700,
    });
  });

  it("拒絕不合法的紀錄並給出明確原因", () => {
    const ctx = makeContext();
    const state = createDefaultPersonalState(ctx.nowIso);
    expect(expectError(addRecord(state, expense({ amount: 0 }), ctx))).toMatch("大於 0");
    expect(expectError(addRecord(state, expense({ amount: 1.5 }), ctx))).toMatch("大於 0");
    expect(expectError(addRecord(state, expense({ categoryId: "cat-salary" }), ctx))).toBe("請選擇支出分類");
    expect(expectError(addRecord(state, expense({ accountId: "nope" }), ctx))).toBe("請選擇帳戶");
    expect(expectError(addRecord(state, expense({ note: "x".repeat(201) }), ctx))).toMatch("備註");
    expect(
      expectError(addRecord(state, { type: "transfer", amount: 10, date: "2026-12-14", accountId: "acc-cash", toAccountId: "acc-cash", note: "" }, ctx)),
    ).toBe("轉出與轉入帳戶不可相同");
  });

  it("編輯可改變類型並清掉不適用的欄位，保留建立時間", () => {
    const ctx = makeContext();
    let state = createDefaultPersonalState(ctx.nowIso);
    state = expectOk(addAccount(state, { name: "銀行", kind: "bank", initialBalance: 0 }, ctx));
    state = expectOk(addRecord(state, expense(), ctx));
    const recordId = "id-2";

    const later = { ...ctx, nowIso: "2026-12-15T00:00:00.000Z" };
    state = expectOk(updateRecord(state, recordId, { type: "transfer", amount: 500, date: "2026-12-14", accountId: "acc-cash", toAccountId: "id-1", note: " 存錢 " }, later));
    const record = state.records[recordId]!;
    expect(record.categoryId).toBeUndefined();
    expect(record.toAccountId).toBe("id-1");
    expect(record.note).toBe("存錢");
    expect(record.createdAt).toBe(ctx.nowIso);
    expect(record.updatedAt).toBe(later.nowIso);

    state = expectOk(deleteRecord(state, recordId));
    expect(state.records).toEqual({});
    expect(expectError(deleteRecord(state, recordId))).toMatch("找不到");
  });

  it("排序：日期新到舊，同日依建立時間", () => {
    const records = [
      { id: "a", date: "2026-12-01", createdAt: "1" },
      { id: "b", date: "2026-12-02", createdAt: "1" },
      { id: "c", date: "2026-12-02", createdAt: "2" },
    ] as never[];
    expect(sortRecordsNewestFirst(records).map((record: { id: string }) => record.id)).toEqual(["c", "b", "a"]);
  });
});

describe("個人記帳：帳戶與分類", () => {
  it("帳戶名稱不可重複；使用中的帳戶與最後一個帳戶不可刪除", () => {
    const ctx = makeContext();
    let state = createDefaultPersonalState(ctx.nowIso);
    expect(expectError(addAccount(state, { name: "現金", kind: "cash", initialBalance: 0 }, ctx))).toMatch("已經有");
    expect(expectError(deleteAccount(state, "acc-cash"))).toBe("至少要保留一個帳戶");

    state = expectOk(addAccount(state, { name: "銀行", kind: "bank", initialBalance: 0 }, ctx));
    state = expectOk(addRecord(state, expense(), ctx));
    expect(expectError(deleteAccount(state, "acc-cash"))).toMatch("1 筆紀錄");
    expect(expectOk(deleteAccount(state, "id-1")).accounts["id-1"]).toBeUndefined();
  });

  it("分類可新增、改名；使用中或最後一個同類分類不可刪除，刪除時一併移除預算", () => {
    const ctx = makeContext();
    let state = createDefaultPersonalState(ctx.nowIso);
    state = expectOk(addCategory(state, { name: "寵物", type: "expense" }, ctx));
    expect(expectError(addCategory(state, { name: "寵物", type: "expense" }, ctx))).toMatch("已經有");
    // 收入、支出分類可以同名
    state = expectOk(addCategory(state, { name: "寵物", type: "income" }, ctx));
    state = expectOk(renameCategory(state, "id-1", "毛小孩"));
    expect(state.categories["id-1"]!.name).toBe("毛小孩");

    state = {
      ...state,
      budgets: { b1: { id: "b1", categoryId: "id-1", monthlyLimit: 1000, createdAt: ctx.nowIso } },
    };
    const afterDelete = expectOk(deleteCategory(state, "id-1"));
    expect(afterDelete.budgets).toEqual({});

    state = expectOk(addRecord(state, expense(), ctx));
    expect(expectError(deleteCategory(state, "cat-food"))).toMatch("1 筆紀錄");

    const onlyOneIncome = Object.fromEntries(
      Object.entries(state.categories).filter(([, category]) => category.type === "expense" || category.id === "cat-salary"),
    );
    expect(expectError(deleteCategory({ ...state, categories: onlyOneIncome }, "cat-salary"))).toMatch("至少要保留");
  });
});

describe("個人記帳：資料驗證與日期工具", () => {
  it("合法資料可通過驗證；任何一筆壞資料就整份拒絕", () => {
    const state = createDefaultPersonalState("2026-12-14T00:00:00.000Z");
    const withRecord = expectOk(addRecord(state, expense(), makeContext()));
    expect(normalizePersonalState(JSON.parse(JSON.stringify(withRecord)))).toEqual(withRecord);

    const broken = JSON.parse(JSON.stringify(withRecord));
    broken.records["id-1"].amount = 12.5;
    expect(normalizePersonalState(broken)).toBeNull();
    expect(normalizePersonalState("not json object")).toBeNull();
    expect(normalizePersonalState({})).toEqual({ accounts: {}, categories: {}, records: {}, budgets: {}, recurring: {} });
  });

  it("月份加減會遇短月取月底，並可回到原本的日", () => {
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsClamped("2026-02-28", 1, 31)).toBe("2026-03-31");
    expect(addMonthsClamped("2026-11-15", 2)).toBe("2027-01-15");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(monthRange("2028-02")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });
});
