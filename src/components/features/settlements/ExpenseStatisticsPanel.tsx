"use client";

/**
 * 支出統計分析與視覺化圖表 UI 元件 (components/features/settlements/ExpenseStatisticsPanel.tsx)
 * 涵蓋 User Story 10 (查看支出統計與圓餅圖)
 * 遵循 ARCHITECTURE.md 第三大支柱：純 UI 元件僅透過 props 接收計算完成的財務數據。
 */
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatCurrencyInteger } from "@/lib/finance";
import type { Ledger } from "@/types/ledger";
import type {
  ExpenseCategory,
  ExpenseStatisticsSummary,
} from "@/types/transaction";

export interface ExpenseStatisticsPanelProps {
  ledger: Ledger;
  currentUserUid: string;
  statistics: ExpenseStatisticsSummary;
  startDate: string;
  endDate: string;
  feedbackError?: string | null;
  feedbackSuccess?: string | null;
  onChangeDateRange: (startDate: string, endDate: string) => void;
}

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  餐飲: "#10b981",
  交通: "#3b82f6",
  住宿: "#8b5cf6",
  娛樂: "#f59e0b",
  購物: "#ec4899",
  其他: "#64748b",
};

export function ExpenseStatisticsPanel({
  ledger,
  currentUserUid,
  statistics,
  startDate,
  endDate,
  feedbackError,
  feedbackSuccess,
  onChangeDateRange,
}: ExpenseStatisticsPanelProps) {
  // 建立圓餅圖 conic-gradient 字串（純顯示層視覺化，使用已計算好的整數百分比）
  let accumulatedPct = 0;
  const gradientSegments: string[] = [];
  for (const item of statistics.categoryBreakdown) {
    if (item.percentage > 0) {
      const start = accumulatedPct;
      const end = accumulatedPct + item.percentage;
      gradientSegments.push(
        `${CATEGORY_COLORS[item.category]} ${start}% ${end}%`,
      );
      accumulatedPct = end;
    }
  }
  const pieBackground =
    gradientSegments.length > 0
      ? `conic-gradient(${gradientSegments.join(", ")})`
      : "#e2e8f0";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>支出統計分析</CardTitle>
          <CardDescription>
            依時間範圍與類別檢視支出比例圓餅圖、群組總支出與個人分攤金額
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {feedbackError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {feedbackError}
            </div>
          )}
          {feedbackSuccess && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
            >
              {feedbackSuccess}
            </div>
          )}

          {/* 時間範圍篩選器 (User Story 10) */}
          <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stats-start-date"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                開始日期
              </label>
              <Input
                id="stats-start-date"
                type="date"
                value={startDate}
                onChange={(e) => onChangeDateRange(e.target.value, endDate)}
              />
            </div>
            <div>
              <label
                htmlFor="stats-end-date"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                結束日期
              </label>
              <Input
                id="stats-end-date"
                type="date"
                value={endDate}
                onChange={(e) => onChangeDateRange(startDate, e.target.value)}
              />
            </div>
          </div>

          {/* 總覽指標卡 */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-xs font-medium text-emerald-800">
                群組總支出
              </p>
              <p
                data-testid="stats-total-group-expense"
                className="mt-1 text-2xl font-bold text-emerald-950"
              >
                {formatCurrencyInteger(
                  statistics.totalGroupExpense,
                  ledger.currency,
                )}
              </p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
              <p className="text-xs font-medium text-blue-800">
                個人分攤金額（
                {ledger.memberProfiles[currentUserUid]?.displayName ??
                  currentUserUid}
                ）
              </p>
              <p
                data-testid="stats-personal-share"
                className="mt-1 text-2xl font-bold text-blue-950"
              >
                {formatCurrencyInteger(
                  statistics.personalShareTotal,
                  ledger.currency,
                )}
              </p>
            </div>
          </div>

          {/* 圓餅圖與各類別比例列表 */}
          <div className="grid items-center gap-6 md:grid-cols-2">
            <div className="flex flex-col items-center justify-center py-4">
              <div
                role="img"
                aria-label="各類別支出比例圓餅圖"
                data-testid="expense-pie-chart"
                className="relative h-48 w-48 rounded-full shadow-inner"
                style={{ background: pieBackground }}
              >
                <div className="absolute inset-10 flex flex-col items-center justify-center rounded-full bg-white text-center shadow-xs">
                  <span className="text-[11px] text-slate-500">總計</span>
                  <span className="text-sm font-bold text-slate-900">
                    {statistics.totalGroupExpense} 元
                  </span>
                </div>
              </div>
              <span className="mt-3 text-xs font-medium text-slate-600">
                各類別支出比例圓餅圖
              </span>
            </div>

            <div className="space-y-2.5">
              {statistics.categoryBreakdown.map((item) => (
                <div
                  key={item.category}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="inline-block h-3 w-3 rounded-full"
                      style={{
                        backgroundColor: CATEGORY_COLORS[item.category],
                      }}
                    />
                    <span className="text-sm font-medium text-slate-900">
                      {item.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-semibold text-slate-900">
                      {formatCurrencyInteger(item.amount, ledger.currency)}
                    </span>
                    <Badge variant="secondary">{item.percentage}%</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
