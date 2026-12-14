import fs from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  addAccount,
  addRecord,
  createDefaultPersonalState,
  type OpContext,
  type OpResult,
} from "@/lib/personal/core";
import { setBudget } from "@/lib/personal/budgets";
import { addRecurringRule, generateDueRecords } from "@/lib/personal/recurring";
import type { PersonalCollectionName, PersonalState } from "@/types/personal";

// 與共用帳本測試分開的專案 ID，兩個測試檔平行執行時不會互相清掉資料
const PROJECT_ID = "demo-personal-rules-test";
const COLLECTIONS: PersonalCollectionName[] = ["accounts", "categories", "records", "budgets", "recurring"];

/** 與 src/lib/personal/firestore.ts 的 toFirestoreData 相同：移除 id 與 undefined 欄位 */
function toFirestoreData(model: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(model).filter(([key, value]) => key !== "id" && value !== undefined));
}

function expectOk(result: OpResult): PersonalState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** 用 App 實際的純函式產生資料，確保測的是 App 真正會寫入的形狀 */
function buildRealisticState(): PersonalState {
  let counter = 0;
  const ctx: OpContext = { nowIso: "2026-12-14T08:00:00.000Z", today: "2026-12-14", newId: () => `id-${++counter}` };
  let state = createDefaultPersonalState(ctx.nowIso);
  state = expectOk(addAccount(state, { name: "銀行", kind: "bank", initialBalance: -2500 }, ctx));
  state = expectOk(addRecord(state, { type: "expense", amount: 120, date: "2026-12-10", accountId: "acc-cash", categoryId: "cat-food", note: "" }, ctx));
  state = expectOk(addRecord(state, { type: "income", amount: 50000, date: "2026-12-05", accountId: "id-1", categoryId: "cat-salary", note: "薪水" }, ctx));
  state = expectOk(addRecord(state, { type: "transfer", amount: 1000, date: "2026-12-11", accountId: "id-1", toAccountId: "acc-cash", note: "提款" }, ctx));
  state = expectOk(setBudget(state, { categoryId: null, monthlyLimit: 30000 }, ctx));
  state = expectOk(setBudget(state, { categoryId: "cat-food", monthlyLimit: 6000 }, ctx));
  state = expectOk(
    addRecurringRule(
      state,
      { type: "expense", amount: 15000, accountId: "id-1", categoryId: "cat-home", note: "房租", frequency: "monthly", startDate: "2026-11-05" },
      ctx,
    ),
  );
  // 讓自動產生的紀錄（帶 recurringId）也被測到
  return generateDueRecords(state, ctx.today, ctx.nowIso).state;
}

describe("Firestore Security Rules：個人記帳資料", () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules: fs.readFileSync(path.resolve(import.meta.dirname, "../../firestore.rules"), "utf8") },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it("本人可以寫入 App 產生的每一種資料（含期初負數、轉帳、總預算、週期性收支自動紀錄）", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const state = buildRealisticState();
    let written = 0;
    for (const name of COLLECTIONS) {
      for (const item of Object.values(state[name])) {
        await assertSucceeds(setDoc(doc(db, "users", "alice", name, item.id), toFirestoreData(item)));
        written += 1;
      }
    }
    if (written < 20) throw new Error(`預期寫入超過 20 筆，實際 ${written}`);
    await assertSucceeds(getDoc(doc(db, "users", "alice", "records", Object.keys(state.records)[0]!)));
    await assertSucceeds(deleteDoc(doc(db, "users", "alice", "accounts", "id-1")));
  });

  it("其他使用者與未登入者無法讀寫別人的記帳資料", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users", "alice", "accounts", "acc-cash"), {
        name: "現金",
        kind: "cash",
        initialBalance: 0,
        createdAt: "2026-12-14T08:00:00.000Z",
      });
    });
    const bob = testEnv.authenticatedContext("bob").firestore();
    const guest = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(bob, "users", "alice", "accounts", "acc-cash")));
    await assertFails(getDoc(doc(guest, "users", "alice", "accounts", "acc-cash")));
    await assertFails(
      setDoc(doc(bob, "users", "alice", "accounts", "x"), { name: "偷", kind: "cash", initialBalance: 0, createdAt: "now" }),
    );
    await assertFails(deleteDoc(doc(bob, "users", "alice", "accounts", "acc-cash")));
  });

  it("拒絕格式不正確的資料", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = (data: Record<string, unknown>) => setDoc(doc(db, "users", "alice", "records", "r1"), {
      type: "expense",
      amount: 100,
      date: "2026-12-14",
      accountId: "acc-cash",
      categoryId: "cat-food",
      note: "",
      createdAt: "2026-12-14T08:00:00.000Z",
      updatedAt: "2026-12-14T08:00:00.000Z",
      ...data,
    });
    await assertSucceeds(record({}));
    await assertFails(record({ amount: 12.5 }));
    await assertFails(record({ amount: 0 }));
    await assertFails(record({ date: "2026/12/14" }));
    await assertFails(record({ hacked: true }));
    // 轉出與轉入是同一個帳戶
    await assertFails(record({ type: "transfer", toAccountId: "acc-cash" }));
    await assertFails(
      setDoc(doc(db, "users", "alice", "budgets", "budget-total"), { categoryId: null, monthlyLimit: -1, createdAt: "now" }),
    );
    await assertFails(
      setDoc(doc(db, "users", "alice", "categories", "c"), { name: "", type: "expense", createdAt: "now" }),
    );
  });
});
