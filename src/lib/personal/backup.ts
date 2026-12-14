/**
 * 個人記帳：CSV 匯出、JSON 備份與還原（純函式，不碰瀏覽器 API）
 */
import type { PersonalRecord, PersonalState } from "@/types/personal";
import { normalizePersonalState } from "@/lib/personal/normalize";
import { budgetIdFor } from "@/lib/personal/budgets";
import { RECORD_TYPE_LABELS } from "@/lib/personal/core";

export const BACKUP_FORMAT = "personal-finance-backup";
export const BACKUP_VERSION = 1;
/** 備份檔大小上限（約 10 萬筆紀錄也遠低於此） */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

// ---------------------------------------------------------------
// CSV 匯出
// ---------------------------------------------------------------

const CSV_HEADER = ["日期", "類型", "金額", "分類", "帳戶", "轉入帳戶", "備註"];

/**
 * 跳脫單一欄位：
 * - 以 = + - @ Tab CR 開頭的文字前面加 '，避免 Excel / Google 試算表把備註當成公式執行（CSV injection）
 * - 含逗號、引號或換行時整欄加雙引號
 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === "number") {
    return String(value);
  }
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** 產生 Excel 可直接開啟的 CSV（含 UTF-8 BOM，中文不會變亂碼） */
export function recordsToCsv(records: PersonalRecord[], state: PersonalState): string {
  const accountName = (id: string | undefined) =>
    id ? state.accounts[id]?.name ?? "（已刪除帳戶）" : "";
  const rows = records.map((record) => [
    record.date,
    RECORD_TYPE_LABELS[record.type],
    record.amount,
    record.type === "transfer" ? "" : state.categories[record.categoryId ?? ""]?.name ?? "（已刪除分類）",
    accountName(record.accountId),
    record.type === "transfer" ? accountName(record.toAccountId) : "",
    record.note,
  ]);
  return `﻿${[CSV_HEADER, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------
// JSON 備份
// ---------------------------------------------------------------

export interface PersonalBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  data: PersonalState;
}

export function serializeBackup(state: PersonalState, exportedAt: string): string {
  const backup: PersonalBackup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, data: state };
  return JSON.stringify(backup, null, 2);
}

export interface BackupCounts {
  accounts: number;
  categories: number;
  records: number;
  budgets: number;
  recurring: number;
}

export function countState(state: PersonalState): BackupCounts {
  return {
    accounts: Object.keys(state.accounts).length,
    categories: Object.keys(state.categories).length,
    records: Object.keys(state.records).length,
    budgets: Object.keys(state.budgets).length,
    recurring: Object.keys(state.recurring).length,
  };
}

export type ParsedBackup =
  | {
      ok: true;
      state: PersonalState;
      exportedAt: string;
      counts: BackupCounts;
      /** 指向已不存在帳戶或分類的紀錄／規則數（畫面會顯示為「已刪除」，不影響還原） */
      danglingReferences: number;
    }
  | { ok: false; error: string };

function isFilled(value: string): boolean {
  return value.trim() !== "";
}

/**
 * 結構與一致性檢查：只擋「資料本身就說不通」或「雲端規則一定會拒絕」的情況。
 * 回傳錯誤訊息或 null。
 */
function checkIntegrity(state: PersonalState): string | null {
  const accounts = Object.values(state.accounts);
  const categories = Object.values(state.categories);
  if (accounts.length === 0) return "備份檔裡沒有任何帳戶";
  if (!categories.some((category) => category.type === "expense")) return "備份檔裡沒有任何支出分類";
  if (!categories.some((category) => category.type === "income")) return "備份檔裡沒有任何收入分類";

  for (const account of accounts) {
    if (!isFilled(account.name) || !isFilled(account.createdAt)) return "備份檔有帳戶缺少名稱或建立時間";
  }
  for (const category of categories) {
    if (!isFilled(category.name) || !isFilled(category.createdAt)) return "備份檔有分類缺少名稱或建立時間";
  }

  for (const record of Object.values(state.records)) {
    if (!isFilled(record.createdAt) || !isFilled(record.updatedAt)) {
      return `${record.date} 的紀錄缺少建立時間`;
    }
    if (record.type === "transfer") {
      if (record.toAccountId === record.accountId) return `${record.date} 的轉帳轉出與轉入是同一個帳戶`;
      continue;
    }
    const category = state.categories[record.categoryId ?? ""];
    if (category && category.type !== record.type) {
      return `${record.date} 的${RECORD_TYPE_LABELS[record.type]}紀錄使用了「${category.name}」（${RECORD_TYPE_LABELS[category.type]}分類）`;
    }
  }

  for (const budget of Object.values(state.budgets)) {
    if (!isFilled(budget.createdAt)) return "備份檔有預算缺少建立時間";
    if (budget.id !== budgetIdFor(budget.categoryId)) return "備份檔的預算資料編號不一致";
    if (budget.categoryId !== null) {
      const category = state.categories[budget.categoryId];
      if (!category || category.type !== "expense") return "備份檔有預算指向不存在或非支出的分類";
    }
  }

  for (const rule of Object.values(state.recurring)) {
    if (!isFilled(rule.note) || !isFilled(rule.createdAt)) return "備份檔有週期性收支缺少名稱或建立時間";
    const category = state.categories[rule.categoryId];
    if (category && category.type !== rule.type) return `週期性收支「${rule.note}」的分類類型不符`;
  }
  return null;
}

function countDanglingReferences(state: PersonalState): number {
  let count = 0;
  for (const record of Object.values(state.records)) {
    const missingAccount =
      !state.accounts[record.accountId] ||
      (record.type === "transfer" && !state.accounts[record.toAccountId ?? ""]);
    const missingCategory = record.type !== "transfer" && !state.categories[record.categoryId ?? ""];
    if (missingAccount || missingCategory) count += 1;
  }
  for (const rule of Object.values(state.recurring)) {
    if (!state.accounts[rule.accountId] || !state.categories[rule.categoryId]) count += 1;
  }
  return count;
}

/** 解析並完整驗證備份檔內容；任何問題都整份拒絕，不做部分還原 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { ok: false, error: "這不是有效的備份檔（無法讀取 JSON 內容）" };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, error: "這不是記帳 App 的備份檔" };
  }
  const { format, version, exportedAt, data } = raw as Record<string, unknown>;
  if (format !== BACKUP_FORMAT) {
    return { ok: false, error: "這不是記帳 App 的備份檔" };
  }
  if (typeof version !== "number" || version > BACKUP_VERSION) {
    return { ok: false, error: "這份備份來自較新版本的 App，請先更新 App 再還原" };
  }
  if (version !== BACKUP_VERSION) {
    return { ok: false, error: "不支援這個版本的備份檔" };
  }
  if (typeof exportedAt !== "string" || Number.isNaN(Date.parse(exportedAt))) {
    return { ok: false, error: "備份檔缺少備份時間，可能已損壞" };
  }
  const state = normalizePersonalState(data);
  if (!state) {
    return { ok: false, error: "備份檔內容有缺漏或格式錯誤，可能已被修改或損壞" };
  }
  const integrityError = checkIntegrity(state);
  if (integrityError) {
    return { ok: false, error: integrityError };
  }
  return {
    ok: true,
    state,
    exportedAt,
    counts: countState(state),
    danglingReferences: countDanglingReferences(state),
  };
}

/** 本機日期時間 → 檔名用的 "YYYY-MM-DD" */
export function backupFileName(today: string): string {
  return `記帳備份-${today}.json`;
}
