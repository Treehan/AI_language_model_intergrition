"use client";

/**
 * 統計報表：分類排行（橫條）與近 6 個月收支趨勢（分組長條圖 + 表格檢視）
 * 圖表規範：單一軸、細長條、4px 圓角、2px 間隔、圖例＋提示框＋表格檢視（純顯示元件）
 */
import * as React from "react";
import { ChevronLeft, ChevronRight, Table2, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CategoryType } from "@/types/personal";
import { formatTwd } from "@/lib/personal/core";
import type { CategoryBreakdownItem, MonthlyTrendPoint } from "@/lib/personal/reports";
import { formatMonthLabel } from "@/components/features/personal/RecordFilters";

export type ReportPeriod = "month" | "year";

export interface ReportsPanelProps {
  period: ReportPeriod;
  /** 例如「2026 年 12 月」或「2026 年」 */
  periodLabel: string;
  trendTitle: string;
  onChangePeriod: (period: ReportPeriod) => void;
  breakdownType: CategoryType;
  breakdown: { total: number; items: CategoryBreakdownItem[] };
  trend: MonthlyTrendPoint[];
  onShiftMonth: (offset: number) => void;
  onChangeBreakdownType: (type: CategoryType) => void;
  onSelectCategory: (categoryId: string) => void;
}

/* 圖表色票（已以 dataviz validate_palette 驗證：收入 slot 1 藍、支出 slot 2 橘） */
const SERIES = {
  income: { label: "收入", color: "#257de0" },
  expense: { label: "支出", color: "#f47230" },
} as const;
const INK_SECONDARY = "#666666";
const GRIDLINE = "#e7e7e7";
const BASELINE = "#c2c2c2";

function compactAmount(amount: number): string {
  if (amount >= 10000) {
    const wan = amount / 10000;
    return `${Number.isInteger(wan) ? wan : wan.toFixed(1)} 萬`;
  }
  return amount.toLocaleString("zh-TW");
}

/** 讓 Y 軸上限落在好讀的整數 */
function niceMax(value: number): number {
  if (value <= 0) return 1000;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * magnitude >= value) return step * magnitude;
  }
  return 10 * magnitude;
}

function shortMonth(month: string): string {
  return `${Number(month.slice(5, 7))} 月`;
}

function TrendChart({ trend }: { trend: MonthlyTrendPoint[] }) {
  const [active, setActive] = React.useState<number | null>(null);
  const max = niceMax(Math.max(...trend.map((point) => Math.max(point.income, point.expense))));
  const ticks = [max, max / 2, 0];
  const plotHeight = 180;

  return (
    <div>
      <div className="mb-3 flex items-center gap-4 text-xs" style={{ color: INK_SECONDARY }}>
        {(Object.keys(SERIES) as (keyof typeof SERIES)[]).map((key) => (
          <span key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[key].color }} />
            {SERIES[key].label}
          </span>
        ))}
      </div>
      <div className="flex">
        {/* Y 軸刻度 */}
        <div className="relative mr-2 w-12 shrink-0 text-right text-[11px] tabular-nums" style={{ height: plotHeight, color: INK_SECONDARY }}>
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: plotHeight - (tick / max) * plotHeight }}>
              {compactAmount(tick)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: plotHeight }}>
            {ticks.map((tick) => (
              <div
                key={tick}
                aria-hidden="true"
                className="absolute inset-x-0"
                style={{ top: plotHeight - (tick / max) * plotHeight, borderTop: `1px solid ${tick === 0 ? BASELINE : GRIDLINE}` }}
              />
            ))}
            <div className="absolute inset-0 flex items-end justify-around">
              {trend.map((point, index) => (
                <div
                  key={point.month}
                  tabIndex={0}
                  role="img"
                  aria-label={`${formatMonthLabel(point.month)}：收入 ${formatTwd(point.income)}，支出 ${formatTwd(point.expense)}`}
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="relative flex h-full flex-1 items-end justify-center gap-[2px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  style={{ background: active === index ? "rgba(11,11,11,0.04)" : undefined }}
                >
                  {(["income", "expense"] as const).map((key) => (
                    <div
                      key={key}
                      className="w-3 sm:w-4"
                      style={{
                        height: point[key] === 0 ? 0 : Math.max(2, (point[key] / max) * plotHeight),
                        background: SERIES[key].color,
                        borderRadius: "4px 4px 0 0",
                      }}
                    />
                  ))}
                  {active === index && (
                    <div
                      role="tooltip"
                      className="pointer-events-none absolute bottom-full z-10 mb-2 w-max rounded-lg border bg-white px-3 py-2 text-xs shadow-md"
                      style={{ borderColor: "rgba(11,11,11,0.10)", color: "#191919" }}
                    >
                      <p className="mb-1 font-semibold">{formatMonthLabel(point.month)}</p>
                      {(["income", "expense"] as const).map((key) => (
                        <p key={key} className="flex items-center gap-1.5 tabular-nums">
                          <span aria-hidden="true" className="inline-block h-2 w-2 rounded-sm" style={{ background: SERIES[key].color }} />
                          {SERIES[key].label} {formatTwd(point[key])}
                        </p>
                      ))}
                      <p className="mt-1 border-t pt-1 tabular-nums" style={{ borderColor: GRIDLINE }}>
                        結餘 {formatTwd(point.net)}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex justify-around text-[11px]" style={{ color: INK_SECONDARY }}>
            {trend.map((point) => (
              <span key={point.month} className="flex-1 text-center">
                {shortMonth(point.month)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TrendTable({ trend, caption }: { trend: MonthlyTrendPoint[]; caption: string }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
          <th scope="col" className="py-2 font-medium">月份</th>
          <th scope="col" className="py-2 text-right font-medium">收入</th>
          <th scope="col" className="py-2 text-right font-medium">支出</th>
          <th scope="col" className="py-2 text-right font-medium">結餘</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {trend.map((point) => (
          <tr key={point.month} className="border-b border-slate-100">
            <th scope="row" className="py-2 text-left font-medium text-slate-700">{formatMonthLabel(point.month)}</th>
            <td className="py-2 text-right">{formatTwd(point.income)}</td>
            <td className="py-2 text-right">{formatTwd(point.expense)}</td>
            <td className={`py-2 text-right font-semibold ${point.net < 0 ? "text-rose-700" : "text-slate-900"}`}>
              {formatTwd(point.net)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReportsPanel({
  period,
  periodLabel,
  trendTitle,
  onChangePeriod,
  breakdownType,
  breakdown,
  trend,
  onShiftMonth,
  onChangeBreakdownType,
  onSelectCategory,
}: ReportsPanelProps) {
  const [showTable, setShowTable] = React.useState(false);
  const maxAmount = breakdown.items[0]?.amount ?? 0;
  const typeLabel = breakdownType === "expense" ? "支出" : "收入";

  return (
    <div className="space-y-5">
      {/* 單一篩選列：同時控制下方兩張圖 */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div role="radiogroup" aria-label="報表期間" className="flex rounded-lg bg-slate-100 p-0.5">
          {(["month", "year"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={period === option}
              onClick={() => onChangePeriod(option)}
              className={`rounded-md px-3 py-1 text-sm font-semibold ${
                period === option ? "bg-white text-slate-950 shadow-sm" : "text-slate-600"
              }`}
            >
              {option === "month" ? "月" : "年"}
            </button>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={period === "month" ? "上個月" : "上一年"}
          onClick={() => onShiftMonth(-1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </Button>
        <span className="min-w-[7.5rem] text-center text-sm font-bold text-slate-900" aria-live="polite">
          {periodLabel}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={period === "month" ? "下個月" : "下一年"}
          onClick={() => onShiftMonth(1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
        <div role="radiogroup" aria-label="排行類型" className="ml-auto flex rounded-lg bg-slate-100 p-0.5">
          {(["expense", "income"] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={breakdownType === type}
              onClick={() => onChangeBreakdownType(type)}
              className={`rounded-md px-3 py-1 text-sm font-semibold ${
                breakdownType === type ? "bg-white text-slate-950 shadow-sm" : "text-slate-600"
              }`}
            >
              {type === "expense" ? "支出" : "收入"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="breakdown-title">
          <h2 id="breakdown-title" className="text-base font-bold text-slate-950">
            {typeLabel}分類排行
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {periodLabel}{typeLabel}合計
          </p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-slate-950">{formatTwd(breakdown.total)}</p>

          {breakdown.items.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              {periodLabel}沒有{typeLabel}紀錄。
            </p>
          ) : (
            <ol className="mt-4 space-y-1" aria-label={`${typeLabel}分類排行`}>
              {breakdown.items.map((item) => (
                <li key={item.categoryId}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(item.categoryId)}
                    title="查看這個分類的明細"
                    className="w-full rounded-lg px-2 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-semibold text-slate-800">{item.name}</span>
                      <span className="tabular-nums text-slate-900">
                        {formatTwd(item.amount)}
                        <span className="ml-2 inline-block w-10 text-right text-xs text-slate-500">{item.percentage}%</span>
                      </span>
                    </span>
                    <span className="mt-1.5 block h-2 rounded-full bg-slate-100" aria-hidden="true">
                      <span
                        className="block h-2 rounded-full"
                        style={{
                          width: `${maxAmount > 0 ? Math.max(2, (item.amount / maxAmount) * 100) : 0}%`,
                          background: SERIES[breakdownType].color,
                        }}
                      />
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">{item.count} 筆</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="trend-title">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 id="trend-title" className="text-base font-bold text-slate-950">{trendTitle}</h2>
              <p className="mt-1 text-xs text-slate-500">不含帳戶間轉帳；滑過或用 Tab 鍵選取月份可看明細</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 whitespace-nowrap"
              onClick={() => setShowTable((value) => !value)}
            >
              {showTable ? <BarChart3 size={14} aria-hidden="true" /> : <Table2 size={14} aria-hidden="true" />}
              {showTable ? "圖表" : "表格"}
            </Button>
          </div>
          {showTable ? <TrendTable trend={trend} caption={trendTitle} /> : <TrendChart trend={trend} />}
        </section>
      </div>
    </div>
  );
}
