/**
 * 把未知來源（localStorage、備份檔、Firestore）的資料驗證成 PersonalState。
 * 任何一筆資料不合法就整份拒絕（回傳 null），避免「默默丟掉幾筆資料」。
 */
import type {
  Account,
  Budget,
  Category,
  PersonalRecord,
  PersonalState,
  RecurringRule,
} from "@/types/personal";
import { isValidDateString } from "@/lib/personal/dates";

type UnknownRecord = Record<string, unknown>;

function isObject(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown, maxLength = 500): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function isPositiveAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_000;
}

function isSignedAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && Math.abs(value) <= 1_000_000_000_000;
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && isValidDateString(value);
}

export function toAccount(id: string, value: unknown): Account | null {
  if (!isObject(value)) return null;
  const { name, kind, initialBalance, createdAt } = value;
  if (
    !isString(name, 30) || name.trim() === "" ||
    !(kind === "cash" || kind === "bank" || kind === "credit" || kind === "ewallet" || kind === "other") ||
    !isSignedAmount(initialBalance) ||
    !isString(createdAt, 64)
  ) {
    return null;
  }
  return { id, name, kind, initialBalance, createdAt };
}

export function toCategory(id: string, value: unknown): Category | null {
  if (!isObject(value)) return null;
  const { name, type, createdAt } = value;
  if (
    !isString(name, 20) || name.trim() === "" ||
    !(type === "expense" || type === "income") ||
    !isString(createdAt, 64)
  ) {
    return null;
  }
  return { id, name, type, createdAt };
}

export function toRecord(id: string, value: unknown): PersonalRecord | null {
  if (!isObject(value)) return null;
  const { type, amount, date, accountId, toAccountId, categoryId, note, recurringId, createdAt, updatedAt } = value;
  if (
    !(type === "expense" || type === "income" || type === "transfer") ||
    !isPositiveAmount(amount) ||
    !isDate(date) ||
    !isString(accountId, 128) || accountId === "" ||
    !isString(note, 200) ||
    !isString(createdAt, 64) ||
    !isString(updatedAt, 64)
  ) {
    return null;
  }
  const record: PersonalRecord = { id, type, amount, date, accountId, note, createdAt, updatedAt };
  if (type === "transfer") {
    if (!isString(toAccountId, 128) || toAccountId === "") return null;
    record.toAccountId = toAccountId;
  } else {
    if (!isString(categoryId, 128) || categoryId === "") return null;
    record.categoryId = categoryId;
  }
  if (recurringId !== undefined) {
    if (!isString(recurringId, 128)) return null;
    record.recurringId = recurringId;
  }
  return record;
}

export function toBudget(id: string, value: unknown): Budget | null {
  if (!isObject(value)) return null;
  const { categoryId, monthlyLimit, createdAt } = value;
  if (
    !(categoryId === null || (isString(categoryId, 128) && categoryId !== "")) ||
    !isPositiveAmount(monthlyLimit) ||
    !isString(createdAt, 64)
  ) {
    return null;
  }
  return { id, categoryId, monthlyLimit, createdAt };
}

export function toRecurringRule(id: string, value: unknown): RecurringRule | null {
  if (!isObject(value)) return null;
  const { type, amount, accountId, categoryId, note, frequency, startDate, lastGeneratedDate, active, createdAt } = value;
  if (
    !(type === "expense" || type === "income") ||
    !isPositiveAmount(amount) ||
    !isString(accountId, 128) || accountId === "" ||
    !isString(categoryId, 128) || categoryId === "" ||
    !isString(note, 200) ||
    !(frequency === "weekly" || frequency === "monthly" || frequency === "yearly") ||
    !isDate(startDate) ||
    !(lastGeneratedDate === null || isDate(lastGeneratedDate)) ||
    typeof active !== "boolean" ||
    !isString(createdAt, 64)
  ) {
    return null;
  }
  return { id, type, amount, accountId, categoryId, note, frequency, startDate, lastGeneratedDate, active, createdAt };
}

/**
 * 合法的文件編號：符合 Firestore 限制（不可含 /、不可為 . 或 ..、不可為 __xxx__），
 * 也順帶擋掉 "__proto__" 這類會污染物件原型的鍵。
 */
export function isSafeDocumentId(id: string): boolean {
  return (
    id.length > 0 &&
    id.length <= 128 &&
    id !== "." &&
    id !== ".." &&
    !id.includes("/") &&
    !/^__.*__$/.test(id)
  );
}

function normalizeCollection<T>(
  value: unknown,
  convert: (id: string, item: unknown) => T | null,
): Record<string, T> | null {
  if (value === undefined) {
    return {};
  }
  if (!isObject(value)) {
    return null;
  }
  const result: Record<string, T> = {};
  for (const [id, item] of Object.entries(value)) {
    if (!isSafeDocumentId(id)) {
      return null;
    }
    const converted = convert(id, item);
    if (!converted) {
      return null;
    }
    result[id] = converted;
  }
  return result;
}

export function normalizePersonalState(value: unknown): PersonalState | null {
  if (!isObject(value)) {
    return null;
  }
  const accounts = normalizeCollection(value.accounts, toAccount);
  const categories = normalizeCollection(value.categories, toCategory);
  const records = normalizeCollection(value.records, toRecord);
  const budgets = normalizeCollection(value.budgets, toBudget);
  const recurring = normalizeCollection(value.recurring, toRecurringRule);
  if (!accounts || !categories || !records || !budgets || !recurring) {
    return null;
  }
  return { accounts, categories, records, budgets, recurring };
}
