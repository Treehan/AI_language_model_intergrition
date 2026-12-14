"use client";

/**
 * 每月預算：設定總預算與分類預算，並以進度條顯示使用狀況（純顯示元件）
 * 狀態一律「圖示 + 文字 + 顏色」一起出現，不單靠顏色表達
 */
import * as React from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, OctagonAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Category } from "@/types/personal";
import { formatTwd, parseAmountInput } from "@/lib/personal/core";
import type { BudgetLevel, BudgetStatus } from "@/lib/personal/budgets";
import { formatMonthLabel } from "@/components/features/personal/RecordFilters";

export interface BudgetPanelProps {
  month: string;
  isCurrentMonth: boolean;
  statuses: BudgetStatus[];
  expenseCategories: Category[];
  onShiftMonth: (offset: number) => void;
  onSave: (categoryId: string | null, monthlyLimit: number) => string | null;
  onRemove: (budgetId: string) => string | null;
}

/* 狀態色（dataviz 狀態色票：good / warning / critical），只用在「代表好壞」的地方 */
const LEVEL_STYLE: Record<BudgetLevel, { bar: string; text: string; label: string; Icon: typeof CheckCircle2 }> = {
  ok: { bar: "#0aac23", text: "text-emerald-800", label: "正常", Icon: CheckCircle2 },
  warning: { bar: "#fbb315", text: "text-amber-800", label: "快用完", Icon: AlertTriangle },
  over: { bar: "#dc3c3d", text: "text-rose-800", label: "已超支", Icon: OctagonAlert },
};

const selectClass =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

export function BudgetLevelBadge({ level }: { level: BudgetLevel }) {
  const { Icon, label, text } = LEVEL_STYLE[level];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${text}`}>
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
}

function BudgetRow({
  status,
  isCurrentMonth,
  onEdit,
  onRemove,
}: {
  status: BudgetStatus;
  isCurrentMonth: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const style = LEVEL_STYLE[status.level];
  const width = Math.min(100, status.percent);
  return (
    <li className="py-4" data-testid="budget-row">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-900">{status.name}</span>
          <BudgetLevelBadge level={status.level} />
        </div>
        <span className="text-sm tabular-nums text-slate-700">
          {formatTwd(status.spent)} / {formatTwd(status.limit)}
          <span className="ml-2 text-xs text-slate-500">{status.percent}%</span>
        </span>
      </div>
      <div
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label={`${status.name}預算使用率`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`已用 ${status.percent}%`}
      >
        <div className="h-full rounded-full" style={{ width: `${width}%`, background: style.bar }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {status.remaining >= 0
            ? `還可以花 ${formatTwd(status.remaining)}`
            : `超出 ${formatTwd(-status.remaining)}`}
          {isCurrentMonth && status.projected !== null && status.projected > status.limit && status.level !== "over" && (
            <span className="ml-2 text-amber-800">照目前速度，月底約 {formatTwd(status.projected)}，可能超支</span>
          )}
        </span>
        <span className="flex gap-1">
          <Button type="button" size="sm" variant="ghost" onClick={onEdit}>
            修改
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
            移除
          </Button>
        </span>
      </div>
    </li>
  );
}

export function BudgetPanel({
  month,
  isCurrentMonth,
  statuses,
  expenseCategories,
  onShiftMonth,
  onSave,
  onRemove,
}: BudgetPanelProps) {
  const [target, setTarget] = React.useState<string>("total");
  const [amount, setAmount] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const amountRef = React.useRef<HTMLInputElement>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = parseAmountInput(amount);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const result = onSave(target === "total" ? null : target, parsed.value);
    setError(result);
    if (!result) setAmount("");
  };

  const startEdit = (status: BudgetStatus) => {
    setTarget(status.budget.categoryId ?? "total");
    setAmount(String(status.limit));
    setError(null);
    amountRef.current?.focus();
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-950">預算使用狀況</h2>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" aria-label="上個月" onClick={() => onShiftMonth(-1)}>
              <ChevronLeft size={16} aria-hidden="true" />
            </Button>
            <span className="min-w-[7.5rem] text-center text-sm font-bold text-slate-900" aria-live="polite">
              {formatMonthLabel(month)}
            </span>
            <Button type="button" size="sm" variant="ghost" aria-label="下個月" onClick={() => onShiftMonth(1)}>
              <ChevronRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
        {statuses.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            還沒有設定預算。先設定「每月總支出」，再針對常超支的分類（例如餐飲、購物）各設一個。
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {statuses.map((status) => (
              <BudgetRow
                key={status.budget.id}
                status={status}
                isCurrentMonth={isCurrentMonth}
                onEdit={() => startEdit(status)}
                onRemove={() => setError(onRemove(status.budget.id))}
              />
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">預算每個月自動重新計算，設定一次即可，每月都適用。</p>
      </section>

      <form onSubmit={handleSubmit} className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="設定預算">
        <h2 className="text-base font-bold text-slate-950">設定預算</h2>
        <label className="block text-sm font-medium text-slate-700">
          預算項目
          <select value={target} onChange={(event) => setTarget(event.target.value)} className={`mt-1 ${selectClass}`}>
            <option value="total">每月總支出</option>
            {expenseCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          每月上限（元）
          <Input
            ref={amountRef}
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="例如 20000"
            className="mt-1"
          />
        </label>
        <p className="text-xs text-slate-500">同一個項目再次設定會更新原本的金額。用到 80% 會提醒，超過 100% 會標示超支。</p>
        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full">
          儲存預算
        </Button>
      </form>
    </div>
  );
}
