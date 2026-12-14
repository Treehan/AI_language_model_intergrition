/**
 * 個人記帳核心邏輯（純函式，不碰儲存層）
 * - 所有操作都回傳新的 PersonalState，不修改傳入物件
 * - 金額一律為整數元（Pillar 1），輸入字串由 parseAmountInput 嚴格解析
 */
import type {
  Account,
  AccountKind,
  Category,
  CategoryType,
  PersonalRecord,
  PersonalState,
  RecordType,
} from "@/types/personal";
import { addDays, isValidDateString } from "@/lib/personal/dates";

export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_NOTE_LENGTH = 200;
export const MAX_ACCOUNT_NAME_LENGTH = 30;
export const MAX_CATEGORY_NAME_LENGTH = 20;
export const MIN_RECORD_DATE = "1970-01-01";

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: "現金",
  bank: "銀行帳戶",
  credit: "信用卡",
  ewallet: "電子支付",
  other: "其他",
};

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  expense: "支出",
  income: "收入",
  transfer: "轉帳",
};

export type OpResult =
  | { ok: true; state: PersonalState; id?: string }
  | { ok: false; error: string };

export interface OpContext {
  /** ISO 時間戳記，寫入 createdAt / updatedAt */
  nowIso: string;
  /** 使用者當地的今天 YYYY-MM-DD，用於日期合理性檢查 */
  today: string;
  /** 產生新文件 ID */
  newId: () => string;
}

const DEFAULT_EXPENSE_CATEGORIES = [
  ["cat-food", "餐飲"],
  ["cat-transport", "交通"],
  ["cat-shopping", "購物"],
  ["cat-home", "居家"],
  ["cat-bills", "帳單繳費"],
  ["cat-fun", "娛樂"],
  ["cat-health", "醫療保健"],
  ["cat-other-expense", "其他支出"],
] as const;

const DEFAULT_INCOME_CATEGORIES = [
  ["cat-salary", "薪資"],
  ["cat-bonus", "獎金"],
  ["cat-investment", "投資收益"],
  ["cat-other-income", "其他收入"],
] as const;

/** 新使用者的預設資料：一個現金帳戶與常用分類（固定 ID，重複寫入不會產生重複資料） */
export function createDefaultPersonalState(nowIso: string): PersonalState {
  const categories: Record<string, Category> = {};
  for (const [id, name] of DEFAULT_EXPENSE_CATEGORIES) {
    categories[id] = { id, name, type: "expense", createdAt: nowIso };
  }
  for (const [id, name] of DEFAULT_INCOME_CATEGORIES) {
    categories[id] = { id, name, type: "income", createdAt: nowIso };
  }
  return {
    accounts: {
      "acc-cash": {
        id: "acc-cash",
        name: "現金",
        kind: "cash",
        initialBalance: 0,
        createdAt: nowIso,
      },
    },
    categories,
    records: {},
    budgets: {},
    recurring: {},
  };
}

export function createEmptyPersonalState(): PersonalState {
  return { accounts: {}, categories: {}, records: {}, budgets: {}, recurring: {} };
}

// ---------------------------------------------------------------
// 輸入解析
// ---------------------------------------------------------------

export type ParseResult = { ok: true; value: number } | { ok: false; error: string };

/**
 * 解析金額輸入：只接受正整數（可含千分位逗號），拒絕小數、科學記號、負數與空白。
 */
export function parseAmountInput(raw: string): ParseResult {
  const normalized = raw.trim().replace(/,/g, "");
  if (normalized === "") {
    return { ok: false, error: "請輸入金額" };
  }
  if (!/^\d+$/.test(normalized)) {
    return { ok: false, error: "金額只能輸入正整數，不可有小數點或其他符號" };
  }
  const value = Number(normalized);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { ok: false, error: "請輸入大於 0 的金額" };
  }
  if (value > MAX_AMOUNT) {
    return { ok: false, error: "金額不可超過 1,000,000,000,000 元" };
  }
  return { ok: true, value };
}

/** 解析期初餘額：允許 0 與負數（信用卡欠款） */
export function parseSignedAmountInput(raw: string): ParseResult {
  const normalized = raw.trim().replace(/,/g, "");
  if (normalized === "") {
    return { ok: true, value: 0 };
  }
  if (!/^-?\d+$/.test(normalized)) {
    return { ok: false, error: "期初餘額只能輸入整數（信用卡欠款可輸入負數）" };
  }
  const value = Number(normalized);
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_AMOUNT) {
    return { ok: false, error: "期初餘額超出可記錄範圍" };
  }
  return { ok: true, value: Object.is(value, -0) ? 0 : value };
}

/** 檢查日期：格式正確、不早於 1970 年、不晚於今天起算一年 */
export function validateRecordDate(date: string, today: string): string | null {
  if (!isValidDateString(date)) {
    return "請選擇有效的日期";
  }
  if (date < MIN_RECORD_DATE) {
    return "日期不可早於 1970-01-01";
  }
  if (date > addDays(today, 366)) {
    return "日期不可晚於一年後，請確認是否輸入錯誤";
  }
  return null;
}

// ---------------------------------------------------------------
// 收支紀錄
// ---------------------------------------------------------------

export interface RecordInput {
  type: RecordType;
  amount: number;
  date: string;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  note: string;
  recurringId?: string;
}

export function validateRecordInput(
  state: PersonalState,
  input: RecordInput,
  today: string,
): string | null {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    return "請輸入大於 0 的金額";
  }
  if (input.amount > MAX_AMOUNT) {
    return "金額不可超過 1,000,000,000,000 元";
  }
  const dateError = validateRecordDate(input.date, today);
  if (dateError) {
    return dateError;
  }
  if (!state.accounts[input.accountId]) {
    return input.type === "transfer" ? "請選擇轉出帳戶" : "請選擇帳戶";
  }
  if (input.note.length > MAX_NOTE_LENGTH) {
    return `備註不可超過 ${MAX_NOTE_LENGTH} 個字`;
  }
  if (input.type === "transfer") {
    if (!input.toAccountId || !state.accounts[input.toAccountId]) {
      return "請選擇轉入帳戶";
    }
    if (input.toAccountId === input.accountId) {
      return "轉出與轉入帳戶不可相同";
    }
    return null;
  }
  const category = input.categoryId ? state.categories[input.categoryId] : undefined;
  if (!category) {
    return "請選擇分類";
  }
  if (category.type !== input.type) {
    return input.type === "expense" ? "請選擇支出分類" : "請選擇收入分類";
  }
  return null;
}

function buildRecord(
  id: string,
  input: RecordInput,
  createdAt: string,
  updatedAt: string,
): PersonalRecord {
  const record: PersonalRecord = {
    id,
    type: input.type,
    amount: input.amount,
    date: input.date,
    accountId: input.accountId,
    note: input.note.trim(),
    createdAt,
    updatedAt,
  };
  if (input.type === "transfer") {
    record.toAccountId = input.toAccountId;
  } else {
    record.categoryId = input.categoryId;
  }
  if (input.recurringId) {
    record.recurringId = input.recurringId;
  }
  return record;
}

export function addRecord(
  state: PersonalState,
  input: RecordInput,
  ctx: OpContext,
): OpResult {
  const normalized = { ...input, note: input.note.trim() };
  const error = validateRecordInput(state, normalized, ctx.today);
  if (error) {
    return { ok: false, error };
  }
  const id = ctx.newId();
  const record = buildRecord(id, normalized, ctx.nowIso, ctx.nowIso);
  return {
    ok: true,
    id,
    state: { ...state, records: { ...state.records, [id]: record } },
  };
}

export function updateRecord(
  state: PersonalState,
  recordId: string,
  input: RecordInput,
  ctx: OpContext,
): OpResult {
  const existing = state.records[recordId];
  if (!existing) {
    return { ok: false, error: "找不到這筆紀錄，可能已被刪除" };
  }
  const normalized = {
    ...input,
    note: input.note.trim(),
    recurringId: existing.recurringId,
  };
  const error = validateRecordInput(state, normalized, ctx.today);
  if (error) {
    return { ok: false, error };
  }
  const record = buildRecord(recordId, normalized, existing.createdAt, ctx.nowIso);
  return {
    ok: true,
    id: recordId,
    state: { ...state, records: { ...state.records, [recordId]: record } },
  };
}

export function deleteRecord(state: PersonalState, recordId: string): OpResult {
  if (!state.records[recordId]) {
    return { ok: false, error: "找不到這筆紀錄，可能已被刪除" };
  }
  const records = { ...state.records };
  delete records[recordId];
  return { ok: true, state: { ...state, records } };
}

// ---------------------------------------------------------------
// 帳戶
// ---------------------------------------------------------------

export interface AccountInput {
  name: string;
  kind: AccountKind;
  initialBalance: number;
}

function validateAccountInput(
  state: PersonalState,
  input: AccountInput,
  excludeId?: string,
): string | null {
  const name = input.name.trim();
  if (!name) {
    return "請輸入帳戶名稱";
  }
  if (name.length > MAX_ACCOUNT_NAME_LENGTH) {
    return `帳戶名稱不可超過 ${MAX_ACCOUNT_NAME_LENGTH} 個字`;
  }
  if (!(input.kind in ACCOUNT_KIND_LABELS)) {
    return "請選擇帳戶種類";
  }
  if (!Number.isSafeInteger(input.initialBalance) || Math.abs(input.initialBalance) > MAX_AMOUNT) {
    return "期初餘額超出可記錄範圍";
  }
  const duplicated = Object.values(state.accounts).some(
    (account) => account.id !== excludeId && account.name === name,
  );
  if (duplicated) {
    return `已經有名為「${name}」的帳戶`;
  }
  return null;
}

export function addAccount(
  state: PersonalState,
  input: AccountInput,
  ctx: OpContext,
): OpResult {
  const error = validateAccountInput(state, input);
  if (error) {
    return { ok: false, error };
  }
  const id = ctx.newId();
  const account: Account = {
    id,
    name: input.name.trim(),
    kind: input.kind,
    initialBalance: input.initialBalance,
    createdAt: ctx.nowIso,
  };
  return { ok: true, id, state: { ...state, accounts: { ...state.accounts, [id]: account } } };
}

export function updateAccount(
  state: PersonalState,
  accountId: string,
  input: AccountInput,
): OpResult {
  const existing = state.accounts[accountId];
  if (!existing) {
    return { ok: false, error: "找不到這個帳戶" };
  }
  const error = validateAccountInput(state, input, accountId);
  if (error) {
    return { ok: false, error };
  }
  const account: Account = {
    ...existing,
    name: input.name.trim(),
    kind: input.kind,
    initialBalance: input.initialBalance,
  };
  return { ok: true, id: accountId, state: { ...state, accounts: { ...state.accounts, [accountId]: account } } };
}

export function deleteAccount(state: PersonalState, accountId: string): OpResult {
  if (!state.accounts[accountId]) {
    return { ok: false, error: "找不到這個帳戶" };
  }
  if (Object.keys(state.accounts).length <= 1) {
    return { ok: false, error: "至少要保留一個帳戶" };
  }
  const usedByRecords = Object.values(state.records).filter(
    (record) => record.accountId === accountId || record.toAccountId === accountId,
  ).length;
  if (usedByRecords > 0) {
    return {
      ok: false,
      error: `這個帳戶還有 ${usedByRecords} 筆紀錄，請先刪除或改到其他帳戶後再刪除`,
    };
  }
  if (Object.values(state.recurring).some((rule) => rule.accountId === accountId)) {
    return { ok: false, error: "有週期性收支使用這個帳戶，請先修改或刪除該規則" };
  }
  const accounts = { ...state.accounts };
  delete accounts[accountId];
  return { ok: true, state: { ...state, accounts } };
}

// ---------------------------------------------------------------
// 分類
// ---------------------------------------------------------------

function validateCategoryName(
  state: PersonalState,
  name: string,
  type: CategoryType,
  excludeId?: string,
): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return "請輸入分類名稱";
  }
  if (trimmed.length > MAX_CATEGORY_NAME_LENGTH) {
    return `分類名稱不可超過 ${MAX_CATEGORY_NAME_LENGTH} 個字`;
  }
  const duplicated = Object.values(state.categories).some(
    (category) =>
      category.id !== excludeId && category.type === type && category.name === trimmed,
  );
  if (duplicated) {
    return `已經有名為「${trimmed}」的${type === "expense" ? "支出" : "收入"}分類`;
  }
  return null;
}

export function addCategory(
  state: PersonalState,
  input: { name: string; type: CategoryType },
  ctx: OpContext,
): OpResult {
  if (input.type !== "expense" && input.type !== "income") {
    return { ok: false, error: "請選擇分類類型" };
  }
  const error = validateCategoryName(state, input.name, input.type);
  if (error) {
    return { ok: false, error };
  }
  const id = ctx.newId();
  const category: Category = {
    id,
    name: input.name.trim(),
    type: input.type,
    createdAt: ctx.nowIso,
  };
  return { ok: true, id, state: { ...state, categories: { ...state.categories, [id]: category } } };
}

export function renameCategory(
  state: PersonalState,
  categoryId: string,
  name: string,
): OpResult {
  const existing = state.categories[categoryId];
  if (!existing) {
    return { ok: false, error: "找不到這個分類" };
  }
  const error = validateCategoryName(state, name, existing.type, categoryId);
  if (error) {
    return { ok: false, error };
  }
  return {
    ok: true,
    id: categoryId,
    state: {
      ...state,
      categories: { ...state.categories, [categoryId]: { ...existing, name: name.trim() } },
    },
  };
}

/** 刪除分類：仍有紀錄或週期規則使用時拒絕；該分類的預算一併移除 */
export function deleteCategory(state: PersonalState, categoryId: string): OpResult {
  const existing = state.categories[categoryId];
  if (!existing) {
    return { ok: false, error: "找不到這個分類" };
  }
  const sameTypeCount = Object.values(state.categories).filter(
    (category) => category.type === existing.type,
  ).length;
  if (sameTypeCount <= 1) {
    return {
      ok: false,
      error: `至少要保留一個${existing.type === "expense" ? "支出" : "收入"}分類`,
    };
  }
  const usedByRecords = Object.values(state.records).filter(
    (record) => record.categoryId === categoryId,
  ).length;
  if (usedByRecords > 0) {
    return {
      ok: false,
      error: `「${existing.name}」還有 ${usedByRecords} 筆紀錄，請先把這些紀錄改到其他分類`,
    };
  }
  if (Object.values(state.recurring).some((rule) => rule.categoryId === categoryId)) {
    return { ok: false, error: "有週期性收支使用這個分類，請先修改或刪除該規則" };
  }
  const categories = { ...state.categories };
  delete categories[categoryId];
  const budgets = Object.fromEntries(
    Object.entries(state.budgets).filter(([, budget]) => budget.categoryId !== categoryId),
  );
  return { ok: true, state: { ...state, categories, budgets } };
}

// ---------------------------------------------------------------
// 計算
// ---------------------------------------------------------------

/** 各帳戶目前餘額 = 期初餘額 + 收入 − 支出 − 轉出 + 轉入 */
export function calculateAccountBalances(state: PersonalState): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const account of Object.values(state.accounts)) {
    balances[account.id] = account.initialBalance;
  }
  for (const record of Object.values(state.records)) {
    if (!(record.accountId in balances)) {
      continue;
    }
    if (record.type === "income") {
      balances[record.accountId]! += record.amount;
    } else if (record.type === "expense") {
      balances[record.accountId]! -= record.amount;
    } else {
      balances[record.accountId]! -= record.amount;
      if (record.toAccountId && record.toAccountId in balances) {
        balances[record.toAccountId]! += record.amount;
      }
    }
  }
  return balances;
}

/** 指定期間（含頭尾）的收入、支出與結餘；轉帳不計入收支 */
export function summarizePeriod(
  records: readonly PersonalRecord[],
  start: string,
  end: string,
): { income: number; expense: number; net: number } {
  let income = 0;
  let expense = 0;
  for (const record of records) {
    if (record.date < start || record.date > end) {
      continue;
    }
    if (record.type === "income") {
      income += record.amount;
    } else if (record.type === "expense") {
      expense += record.amount;
    }
  }
  return { income, expense, net: income - expense };
}

/** 新到舊排序：日期優先，同一天以建立時間排序 */
export function sortRecordsNewestFirst(records: readonly PersonalRecord[]): PersonalRecord[] {
  return [...records].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
}

export function formatTwd(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}NT$ ${Math.abs(amount).toLocaleString("zh-TW")}`;
}
