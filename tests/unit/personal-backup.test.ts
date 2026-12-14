import { describe, expect, it } from "vitest";
import {
  addAccount,
  addRecord,
  createDefaultPersonalState,
  deleteAccount,
  type OpContext,
  type OpResult,
} from "../../src/lib/personal/core";
import {
  BACKUP_FORMAT,
  escapeCsvCell,
  parseBackup,
  recordsToCsv,
  serializeBackup,
} from "../../src/lib/personal/backup";
import { setBudget } from "../../src/lib/personal/budgets";
import { addRecurringRule } from "../../src/lib/personal/recurring";
import { normalizePersonalState } from "../../src/lib/personal/normalize";
import type { PersonalState } from "../../src/types/personal";

function makeContext(): OpContext {
  let counter = 0;
  return { nowIso: "2026-12-14T08:00:00.000Z", today: "2026-12-14", newId: () => `id-${++counter}` };
}

function expectOk(result: OpResult): PersonalState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function sampleState(): PersonalState {
  const ctx = makeContext();
  let state = createDefaultPersonalState(ctx.nowIso);
  state = expectOk(addAccount(state, { name: "銀行", kind: "bank", initialBalance: 5000 }, ctx));
  state = expectOk(
    addRecord(state, { type: "expense", amount: 120, date: "2026-12-10", accountId: "acc-cash", categoryId: "cat-food", note: "午餐, 牛肉麵" }, ctx),
  );
  state = expectOk(
    addRecord(state, { type: "transfer", amount: 1000, date: "2026-12-11", accountId: "id-1", toAccountId: "acc-cash", note: "" }, ctx),
  );
  state = expectOk(setBudget(state, { categoryId: "cat-food", monthlyLimit: 6000 }, ctx));
  state = expectOk(
    addRecurringRule(
      state,
      { type: "expense", amount: 15000, accountId: "id-1", categoryId: "cat-home", note: "房租", frequency: "monthly", startDate: "2026-12-05" },
      ctx,
    ),
  );
  return state;
}

function withData(state: unknown, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: "2026-12-14T08:00:00.000Z", data: state, ...overrides });
}

describe("CSV 匯出", () => {
  it("阻擋試算表公式注入，並正確跳脫逗號、引號與換行", () => {
    expect(escapeCsvCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(escapeCsvCell("+1")).toBe("'+1");
    expect(escapeCsvCell("-5")).toBe("'-5");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell("第一行\n第二行")).toBe('"第一行\n第二行"');
    expect(escapeCsvCell("一般備註")).toBe("一般備註");
    expect(escapeCsvCell(1200)).toBe("1200");
  });

  it("含 BOM、標題列與每筆紀錄，轉帳顯示轉出與轉入帳戶", () => {
    const state = sampleState();
    const csv = recordsToCsv(Object.values(state.records).sort((a, b) => a.date.localeCompare(b.date)), state);
    expect(csv.startsWith("﻿日期,類型,金額,分類,帳戶,轉入帳戶,備註\r\n")).toBe(true);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('2026-12-10,支出,120,餐飲,現金,,"午餐, 牛肉麵"');
    expect(lines[2]).toBe("2026-12-11,轉帳,1000,,銀行,現金,");
  });
});

describe("備份與還原", () => {
  it("備份後還原得到完全相同的資料", () => {
    const state = sampleState();
    const parsed = parseBackup(serializeBackup(state, "2026-12-14T08:00:00.000Z"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.state).toEqual(state);
    expect(parsed.counts).toEqual({ accounts: 2, categories: 12, records: 2, budgets: 1, recurring: 1 });
    expect(parsed.danglingReferences).toBe(0);
  });

  it("接受開頭有 BOM 的檔案", () => {
    const parsed = parseBackup(`﻿${serializeBackup(sampleState(), "2026-12-14T08:00:00.000Z")}`);
    expect(parsed.ok).toBe(true);
  });

  it("拒絕不是 JSON、不是本 App 的檔案、以及較新版本的備份", () => {
    expect(parseBackup("not json")).toMatchObject({ ok: false });
    expect(parseBackup(JSON.stringify({ hello: 1 }))).toMatchObject({ ok: false, error: "這不是記帳 App 的備份檔" });
    expect(parseBackup(withData(sampleState(), { version: 2 }))).toMatchObject({
      ok: false,
      error: expect.stringContaining("較新版本"),
    });
    expect(parseBackup(withData(sampleState(), { exportedAt: "昨天" }))).toMatchObject({ ok: false });
  });

  it("任何一筆資料格式錯誤就整份拒絕，不做部分還原", () => {
    const state = sampleState();
    const broken = JSON.parse(JSON.stringify(state)) as Record<string, Record<string, Record<string, unknown>>>;
    const firstRecordId = Object.keys(broken.records!)[0]!;
    broken.records![firstRecordId]!.amount = 12.5;
    expect(parseBackup(withData(broken))).toMatchObject({ ok: false });
  });

  it("拒絕會污染物件原型或 Firestore 不接受的資料編號", () => {
    const state = sampleState();
    const text = withData(state).replace('"acc-cash":', '"__proto__":');
    expect(parseBackup(text)).toMatchObject({ ok: false });
    const slash = JSON.parse(withData(state)) as { data: { accounts: Record<string, unknown> } };
    slash.data.accounts["a/b"] = slash.data.accounts["acc-cash"];
    expect(parseBackup(JSON.stringify(slash))).toMatchObject({ ok: false });
    expect(normalizePersonalState({ accounts: { "__name__": state.accounts["acc-cash"] } })).toBeNull();
  });

  it("拒絕內容自相矛盾的備份", () => {
    const state = sampleState();
    const noAccounts = { ...state, accounts: {} };
    expect(parseBackup(withData(noAccounts))).toMatchObject({ ok: false, error: "備份檔裡沒有任何帳戶" });

    const recordId = Object.values(state.records).find((record) => record.type === "expense")!.id;
    const wrongCategory = {
      ...state,
      records: { ...state.records, [recordId]: { ...state.records[recordId]!, categoryId: "cat-salary" } },
    };
    expect(parseBackup(withData(wrongCategory))).toMatchObject({ ok: false, error: expect.stringContaining("薪資") });

    const transferId = Object.values(state.records).find((record) => record.type === "transfer")!.id;
    const selfTransfer = {
      ...state,
      records: { ...state.records, [transferId]: { ...state.records[transferId]!, toAccountId: "id-1" } },
    };
    expect(parseBackup(withData(selfTransfer))).toMatchObject({ ok: false });

    const mismatchedBudget = {
      ...state,
      budgets: { "budget-x": { ...state.budgets["budget-cat-food"]!, id: "budget-x" } },
    };
    expect(parseBackup(withData(mismatchedBudget))).toMatchObject({ ok: false });

    const blankName = { ...state, accounts: { ...state.accounts, "acc-cash": { ...state.accounts["acc-cash"]!, name: "   " } } };
    expect(parseBackup(withData(blankName))).toMatchObject({ ok: false });
  });

  it("紀錄指向已刪除的帳戶時仍可還原，並回報筆數", () => {
    const ctx = makeContext();
    let state = createDefaultPersonalState(ctx.nowIso);
    state = expectOk(addAccount(state, { name: "舊卡", kind: "credit", initialBalance: 0 }, ctx));
    expect(deleteAccount(state, "id-1").ok).toBe(true);
    state = expectOk(
      addRecord(state, { type: "expense", amount: 50, date: "2026-12-01", accountId: "acc-cash", categoryId: "cat-food", note: "" }, ctx),
    );
    const recordId = Object.keys(state.records)[0]!;
    const dangling = { ...state, records: { [recordId]: { ...state.records[recordId]!, accountId: "gone" } } };
    const parsed = parseBackup(withData(dangling));
    expect(parsed).toMatchObject({ ok: true, danglingReferences: 1 });
  });
});
