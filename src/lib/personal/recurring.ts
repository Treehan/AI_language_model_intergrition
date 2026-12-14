/**
 * 個人記帳：週期性收支（房租、訂閱費、薪水自動記帳）
 *
 * 設計重點：
 * - 打開 App 時補記「上次之後到今天」所有到期的紀錄，App 幾天沒開也不會漏
 * - 自動產生的紀錄 ID 由「規則 ID + 日期」決定：手機、電腦同時開著也只會寫入同一筆，不會重複
 * - 使用者刪掉某一筆自動紀錄後不會再被補回（依 lastGeneratedDate 往後推）
 */
import type { CategoryType, RecurringFrequency, RecurringRule, PersonalRecord, PersonalState } from "@/types/personal";
import { MAX_AMOUNT, MAX_NOTE_LENGTH, type OpContext, type OpResult } from "@/lib/personal/core";
import { addDays, addMonthsClamped, isValidDateString } from "@/lib/personal/dates";

export const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: "每週",
  monthly: "每月",
  yearly: "每年",
};

/** 一次最多補記的筆數，避免設定錯誤（例如很久以前的每週規則）一口氣產生大量資料 */
export const MAX_CATCH_UP = 120;

export function recurringRecordId(ruleId: string, date: string): string {
  return `auto-${ruleId}-${date}`;
}

/** 第 index 次（從 0 起算）的發生日期；月、年以起始日的「日」為準，短月取月底 */
export function occurrenceDate(rule: Pick<RecurringRule, "startDate" | "frequency">, index: number): string {
  const anchorDay = Number(rule.startDate.slice(8, 10));
  switch (rule.frequency) {
    case "weekly":
      return addDays(rule.startDate, index * 7);
    case "monthly":
      return addMonthsClamped(rule.startDate, index, anchorDay);
    case "yearly":
      return addMonthsClamped(rule.startDate, index * 12, anchorDay);
  }
}

/** 下一次（含今天之後）尚未記帳的發生日期 */
export function nextOccurrence(rule: RecurringRule): string {
  for (let index = 0; index < 100_000; index += 1) {
    const date = occurrenceDate(rule, index);
    if (rule.lastGeneratedDate === null || date > rule.lastGeneratedDate) {
      return date;
    }
  }
  return rule.startDate;
}

/** 到今天為止（含）還沒記帳的發生日期，最多 MAX_CATCH_UP 筆 */
export function dueOccurrences(rule: RecurringRule, today: string): string[] {
  if (!rule.active) return [];
  const dates: string[] = [];
  for (let index = 0; dates.length < MAX_CATCH_UP; index += 1) {
    const date = occurrenceDate(rule, index);
    if (date > today) break;
    if (rule.lastGeneratedDate === null || date > rule.lastGeneratedDate) {
      dates.push(date);
    }
  }
  return dates;
}

export interface RecurringInput {
  type: CategoryType;
  amount: number;
  accountId: string;
  categoryId: string;
  note: string;
  frequency: RecurringFrequency;
  startDate: string;
}

function validateRecurringInput(state: PersonalState, input: RecurringInput, today: string): string | null {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) return "請輸入大於 0 的金額";
  if (input.amount > MAX_AMOUNT) return "金額不可超過 1,000,000,000,000 元";
  if (!(input.frequency in FREQUENCY_LABELS)) return "請選擇週期";
  if (!isValidDateString(input.startDate)) return "請選擇有效的開始日期";
  if (input.startDate < addDays(today, -366)) return "開始日期最多只能設定在一年前，更早的紀錄請手動補記";
  if (input.startDate > addDays(today, 366)) return "開始日期不可晚於一年後";
  if (!state.accounts[input.accountId]) return "請選擇帳戶";
  const category = state.categories[input.categoryId];
  if (!category || category.type !== input.type) {
    return input.type === "expense" ? "請選擇支出分類" : "請選擇收入分類";
  }
  if (input.note.trim().length > MAX_NOTE_LENGTH) return `備註不可超過 ${MAX_NOTE_LENGTH} 個字`;
  if (!input.note.trim()) return "請輸入名稱，例如「房租」「Netflix」";
  return null;
}

export function addRecurringRule(state: PersonalState, input: RecurringInput, ctx: OpContext): OpResult {
  const error = validateRecurringInput(state, input, ctx.today);
  if (error) return { ok: false, error };
  const id = ctx.newId();
  const rule: RecurringRule = {
    id,
    type: input.type,
    amount: input.amount,
    accountId: input.accountId,
    categoryId: input.categoryId,
    note: input.note.trim(),
    frequency: input.frequency,
    startDate: input.startDate,
    lastGeneratedDate: null,
    active: true,
    createdAt: ctx.nowIso,
  };
  return { ok: true, id, state: { ...state, recurring: { ...state.recurring, [id]: rule } } };
}

/** 修改金額、帳戶、分類、名稱；週期與開始日期不可改（要改請刪除後重建），已產生的紀錄不受影響 */
export function updateRecurringRule(
  state: PersonalState,
  ruleId: string,
  input: Omit<RecurringInput, "frequency" | "startDate" | "type">,
  today: string,
): OpResult {
  const existing = state.recurring[ruleId];
  if (!existing) return { ok: false, error: "找不到這個週期規則" };
  const merged: RecurringInput = { ...existing, ...input };
  const error = validateRecurringInput(state, { ...merged, startDate: existing.startDate }, today);
  // 既有規則的開始日期可能已超過一年前，不再以此限制修改
  if (error && !error.startsWith("開始日期")) return { ok: false, error };
  const rule: RecurringRule = { ...existing, ...input, note: input.note.trim() };
  return { ok: true, id: ruleId, state: { ...state, recurring: { ...state.recurring, [ruleId]: rule } } };
}

export function setRecurringActive(state: PersonalState, ruleId: string, active: boolean, today: string): OpResult {
  const existing = state.recurring[ruleId];
  if (!existing) return { ok: false, error: "找不到這個週期規則" };
  // 恢復時跳過「暫停期間（昨天以前）」的發生日，避免一次補出一堆；今天到期的仍會照常記帳
  let lastGeneratedDate = existing.lastGeneratedDate;
  if (active && !existing.active) {
    const skipped = dueOccurrences({ ...existing, active: true }, addDays(today, -1));
    lastGeneratedDate = skipped[skipped.length - 1] ?? existing.lastGeneratedDate;
  }
  return {
    ok: true,
    id: ruleId,
    state: { ...state, recurring: { ...state.recurring, [ruleId]: { ...existing, active, lastGeneratedDate } } },
  };
}

/** 刪除規則；已自動產生的紀錄保留（它們是真實發生過的收支） */
export function deleteRecurringRule(state: PersonalState, ruleId: string): OpResult {
  if (!state.recurring[ruleId]) return { ok: false, error: "找不到這個週期規則" };
  const recurring = { ...state.recurring };
  delete recurring[ruleId];
  return { ok: true, state: { ...state, recurring } };
}

export interface GenerationResult {
  state: PersonalState;
  created: PersonalRecord[];
  /** 帳戶或分類已被刪除而無法產生的規則名稱 */
  skippedRules: string[];
}

/** 補記所有到期的週期性收支 */
export function generateDueRecords(state: PersonalState, today: string, nowIso: string): GenerationResult {
  const records = { ...state.records };
  const recurring = { ...state.recurring };
  const created: PersonalRecord[] = [];
  const skippedRules: string[] = [];

  for (const rule of Object.values(state.recurring)) {
    const dates = dueOccurrences(rule, today);
    if (dates.length === 0) continue;
    if (!state.accounts[rule.accountId] || !state.categories[rule.categoryId]) {
      skippedRules.push(rule.note);
      continue;
    }
    for (const date of dates) {
      const id = recurringRecordId(rule.id, date);
      if (records[id]) continue;
      const record: PersonalRecord = {
        id,
        type: rule.type,
        amount: rule.amount,
        date,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        note: rule.note,
        recurringId: rule.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      records[id] = record;
      created.push(record);
    }
    recurring[rule.id] = { ...rule, lastGeneratedDate: dates[dates.length - 1]! };
  }

  if (created.length === 0 && Object.keys(recurring).every((id) => recurring[id] === state.recurring[id])) {
    return { state, created, skippedRules };
  }
  return { state: { ...state, records, recurring }, created, skippedRules };
}
