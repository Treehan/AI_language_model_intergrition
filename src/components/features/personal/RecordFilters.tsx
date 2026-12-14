"use client";

/**
 * 收支明細的查詢列：月份切換、類型、分類、帳戶與關鍵字（純顯示元件）
 */
import { ChevronLeft, ChevronRight, FileSpreadsheet, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Account, Category, RecordType } from "@/types/personal";
import { RECORD_TYPE_LABELS, formatTwd } from "@/lib/personal/core";

export interface RecordFiltersValue {
  /** YYYY-MM 為單月、YYYY 為整年（從年報表點進來時）；null 代表全部期間 */
  month: string | null;
  type: RecordType | "all";
  categoryId: string;
  accountId: string;
  query: string;
}

export interface RecordFiltersProps {
  value: RecordFiltersValue;
  currentMonth: string;
  accounts: Account[];
  categories: Category[];
  totals: { income: number; expense: number; count: number };
  onChange: (next: RecordFiltersValue) => void;
  onShiftMonth: (offset: number) => void;
  /** 匯出目前篩選結果為 CSV */
  onExport: () => void;
}

const selectClass =
  "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

/** "YYYY-MM" → 「2026 年 12 月」；"YYYY" → 「2026 年」 */
export function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split("-");
  return monthNumber ? `${year} 年 ${Number(monthNumber)} 月` : `${year} 年`;
}

export function RecordFilters({
  value,
  currentMonth,
  accounts,
  categories,
  totals,
  onChange,
  onShiftMonth,
  onExport,
}: RecordFiltersProps) {
  const visibleCategories = categories.filter(
    (category) => value.type === "all" || value.type === category.type,
  );
  const hasExtraFilters =
    value.type !== "all" || value.categoryId !== "" || value.accountId !== "" || value.query !== "";

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" role="search" aria-label="查詢收支紀錄">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label="上個月"
            disabled={value.month === null}
            onClick={() => onShiftMonth(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </Button>
          <span className="min-w-[7.5rem] text-center text-sm font-bold text-slate-900" aria-live="polite">
            {value.month ? formatMonthLabel(value.month) : "全部期間"}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label="下個月"
            disabled={value.month === null}
            onClick={() => onShiftMonth(1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
        <Button
          type="button"
          size="sm"
          variant={value.month === null ? "default" : "outline"}
          onClick={() => onChange({ ...value, month: value.month === null ? currentMonth : null })}
        >
          {value.month === null ? "回到本月" : "全部期間"}
        </Button>
        <div className="relative ml-auto min-w-[12rem] flex-1 sm:max-w-xs">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            aria-label="搜尋備註、分類、帳戶或金額"
            placeholder="搜尋備註、分類、金額…"
            value={value.query}
            onChange={(event) => onChange({ ...value, query: event.target.value })}
            className="h-9 pl-8"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="篩選類型"
          value={value.type}
          onChange={(event) =>
            onChange({ ...value, type: event.target.value as RecordFiltersValue["type"], categoryId: "" })
          }
          className={selectClass}
        >
          <option value="all">全部類型</option>
          {(Object.keys(RECORD_TYPE_LABELS) as RecordType[]).map((type) => (
            <option key={type} value={type}>
              {RECORD_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
        {value.type !== "transfer" && (
          <select
            aria-label="篩選分類"
            value={value.categoryId}
            onChange={(event) => onChange({ ...value, categoryId: event.target.value })}
            className={selectClass}
          >
            <option value="">全部分類</option>
            {visibleCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {value.type === "all" ? `${category.type === "expense" ? "支出" : "收入"}・` : ""}
                {category.name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="篩選帳戶"
          value={value.accountId}
          onChange={(event) => onChange({ ...value, accountId: event.target.value })}
          className={selectClass}
        >
          <option value="">全部帳戶</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
        {hasExtraFilters && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange({ ...value, type: "all", categoryId: "", accountId: "", query: "" })}
          >
            <X size={14} aria-hidden="true" />
            清除篩選
          </Button>
        )}
      </div>

      {value.query.trim() !== "" && value.month !== null && (
        <p className="text-xs text-amber-800">
          目前只搜尋 {formatMonthLabel(value.month)}。
          <button
            type="button"
            className="ml-1 font-semibold underline underline-offset-2"
            onClick={() => onChange({ ...value, month: null })}
          >
            搜尋全部期間
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500" aria-live="polite">
          共 {totals.count} 筆 ・ 支出 <strong className="text-slate-800">{formatTwd(totals.expense)}</strong> ・ 收入{" "}
          <strong className="text-slate-800">{formatTwd(totals.income)}</strong>
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onExport}
          disabled={totals.count === 0}
          title="把目前篩選出的紀錄匯出成 CSV"
        >
          <FileSpreadsheet size={14} aria-hidden="true" />
          匯出這 {totals.count} 筆
        </Button>
      </div>
    </div>
  );
}
