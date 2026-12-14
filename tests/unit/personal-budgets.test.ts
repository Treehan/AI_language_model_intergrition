import { describe, expect, it } from "vitest";
import {
  budgetIdFor,
  calculateBudgetStatuses,
  newlyCrossedBudgets,
  removeBudget,
  setBudget,
} from "../../src/lib/personal/budgets";
import { addRecord, createDefaultPersonalState, type OpContext, type OpResult } from "../../src/lib/personal/core";
import type { PersonalState } from "../../src/types/personal";

const ctx: OpContext = { nowIso: "2026-12-01T00:00:00.000Z", today: "2026-12-10", newId: (() => { let n = 0; return () => `r${++n}`; })() };

function ok(result: OpResult): PersonalState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function spend(state: PersonalState, amount: number, categoryId = "cat-food", date = "2026-12-05"): PersonalState {
  return ok(addRecord(state, { type: "expense", amount, date, accountId: "acc-cash", categoryId, note: "" }, ctx));
}

describe("個人記帳：預算", () => {
  it("同一分類只會有一個預算，再次設定會更新金額並保留建立時間", () => {
    let state = createDefaultPersonalState(ctx.nowIso);
    state = ok(setBudget(state, { categoryId: "cat-food", monthlyLimit: 6000 }, ctx));
    state = ok(setBudget(state, { categoryId: "cat-food", monthlyLimit: 8000 }, { ...ctx, nowIso: "later" }));
    expect(Object.keys(state.budgets)).toEqual([budgetIdFor("cat-food")]);
    expect(state.budgets["budget-cat-food"]).toMatchObject({ monthlyLimit: 8000, createdAt: ctx.nowIso });
  });

  it("拒絕收入分類、不存在的分類與不合法金額", () => {
    const state = createDefaultPersonalState(ctx.nowIso);
    expect(setBudget(state, { categoryId: "cat-salary", monthlyLimit: 100 }, ctx)).toEqual({ ok: false, error: "預算只能設定在支出分類" });
    expect(setBudget(state, { categoryId: "nope", monthlyLimit: 100 }, ctx).ok).toBe(false);
    expect(setBudget(state, { categoryId: null, monthlyLimit: 0 }, ctx).ok).toBe(false);
    expect(setBudget(state, { categoryId: null, monthlyLimit: 10.5 }, ctx).ok).toBe(false);
    expect(removeBudget(state, "budget-total").ok).toBe(false);
  });

  it("依當月支出計算使用率與狀態：80% 起提醒、超過 100% 才算超支", () => {
    let state = createDefaultPersonalState(ctx.nowIso);
    state = ok(setBudget(state, { categoryId: null, monthlyLimit: 10000 }, ctx));
    state = ok(setBudget(state, { categoryId: "cat-food", monthlyLimit: 1000 }, ctx));
    state = ok(setBudget(state, { categoryId: "cat-shopping", monthlyLimit: 1000 }, ctx));
    state = spend(state, 800);
    state = spend(state, 1000, "cat-shopping");
    state = spend(state, 5000, "cat-shopping", "2026-11-30"); // 上個月不算

    const statuses = calculateBudgetStatuses(state, "2026-12", "2026-12-10");
    expect(statuses.map((s) => [s.name, s.spent, s.percent, s.level])).toEqual([
      ["每月總支出", 1800, 18, "ok"],
      ["購物", 1000, 100, "warning"],
      ["餐飲", 800, 80, "warning"],
    ]);
    // 12/10 已花 1800，31 天推估 1800 * 31 / 10 = 5580
    expect(statuses[0]!.projected).toBe(5580);
    // 非當月不推估
    expect(calculateBudgetStatuses(state, "2026-11", "2026-12-10")[0]!.projected).toBeNull();

    const over = spend(state, 1, "cat-shopping");
    expect(calculateBudgetStatuses(over, "2026-12", "2026-12-10").find((s) => s.name === "購物")).toMatchObject({
      level: "over",
      remaining: -1,
    });
  });

  it("月底推估：週期性固定支出只算一次，前 6 天不推估", () => {
    let state = createDefaultPersonalState(ctx.nowIso);
    state = ok(setBudget(state, { categoryId: null, monthlyLimit: 30000 }, ctx));
    state = ok(
      addRecord(
        state,
        { type: "expense", amount: 15000, date: "2026-12-01", accountId: "acc-cash", categoryId: "cat-home", note: "房租", recurringId: "rule-rent" },
        ctx,
      ),
    );
    state = spend(state, 1000, "cat-food", "2026-12-03");
    // 12/10：固定 15000 + 變動 1000 × 31 / 10 = 18100（若把房租也外推會變成 49600）
    expect(calculateBudgetStatuses(state, "2026-12", "2026-12-10")[0]!.projected).toBe(18100);
    expect(calculateBudgetStatuses(state, "2026-12", "2026-12-06")[0]!.projected).toBeNull();
  });

  it("只在剛跨過門檻時提醒，已經警示中的不重複提醒", () => {
    let state = createDefaultPersonalState(ctx.nowIso);
    state = ok(setBudget(state, { categoryId: "cat-food", monthlyLimit: 1000 }, ctx));
    const atSeventy = spend(state, 700);
    const atEighty = spend(atSeventy, 100);
    expect(newlyCrossedBudgets(atSeventy, atEighty, "2026-12", ctx.today).map((s) => s.level)).toEqual(["warning"]);
    const atNinety = spend(atEighty, 100);
    expect(newlyCrossedBudgets(atEighty, atNinety, "2026-12", ctx.today)).toEqual([]);
    const overLimit = spend(atNinety, 200);
    expect(newlyCrossedBudgets(atNinety, overLimit, "2026-12", ctx.today).map((s) => s.level)).toEqual(["over"]);
  });

  it("分類被刪除後，該分類預算不再列出", () => {
    let state = createDefaultPersonalState(ctx.nowIso);
    state = ok(setBudget(state, { categoryId: "cat-fun", monthlyLimit: 500 }, ctx));
    const { ["cat-fun"]: _removed, ...categories } = state.categories;
    void _removed;
    expect(calculateBudgetStatuses({ ...state, categories }, "2026-12", ctx.today)).toEqual([]);
  });
});
