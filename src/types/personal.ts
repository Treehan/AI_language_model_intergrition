/**
 * 個人記帳資料模型
 * 遵循 ARCHITECTURE.md Pillar 1：所有金額皆為「新台幣整數元」，嚴禁浮點數
 */

/** 收支類型：支出、收入、帳戶間轉帳 */
export type RecordType = "expense" | "income" | "transfer";

/** 分類只分支出與收入（轉帳不需分類） */
export type CategoryType = "expense" | "income";

/** 帳戶種類 */
export type AccountKind = "cash" | "bank" | "credit" | "ewallet" | "other";

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  /** 期初餘額（整數，可為負數，例如信用卡既有欠款） */
  initialBalance: number;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  createdAt: string;
}

export interface PersonalRecord {
  id: string;
  type: RecordType;
  /** 金額（正整數元） */
  amount: number;
  /** 日期 YYYY-MM-DD */
  date: string;
  /** 支出／收入的帳戶；轉帳時為轉出帳戶 */
  accountId: string;
  /** 僅轉帳使用：轉入帳戶 */
  toAccountId?: string;
  /** 僅支出／收入使用 */
  categoryId?: string;
  note: string;
  /** 由週期性規則自動產生時，記錄來源規則 */
  recurringId?: string;
  createdAt: string;
  updatedAt: string;
}

/** 每月預算：categoryId 為 null 代表「每月總支出預算」 */
export interface Budget {
  id: string;
  categoryId: string | null;
  /** 每月上限（正整數元） */
  monthlyLimit: number;
  createdAt: string;
}

export type RecurringFrequency = "weekly" | "monthly" | "yearly";

/** 週期性收支規則（房租、訂閱費、薪水…） */
export interface RecurringRule {
  id: string;
  type: CategoryType;
  amount: number;
  accountId: string;
  categoryId: string;
  note: string;
  frequency: RecurringFrequency;
  /** 第一次發生日期 YYYY-MM-DD；之後依頻率推算 */
  startDate: string;
  /** 已自動記帳到的最後一個發生日期（含），尚未產生過則為 null */
  lastGeneratedDate: string | null;
  active: boolean;
  createdAt: string;
}

export interface PersonalState {
  accounts: Record<string, Account>;
  categories: Record<string, Category>;
  records: Record<string, PersonalRecord>;
  budgets: Record<string, Budget>;
  recurring: Record<string, RecurringRule>;
}

export type PersonalCollectionName = keyof PersonalState;
