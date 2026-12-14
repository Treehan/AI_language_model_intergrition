"use client";

/**
 * 週期性收支：設定房租、訂閱費、薪水等固定收支，到期自動記帳（純顯示元件）
 */
import * as React from "react";
import { CalendarClock, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Account, Category, CategoryType, RecurringFrequency, RecurringRule } from "@/types/personal";
import { MAX_NOTE_LENGTH, formatTwd, parseAmountInput } from "@/lib/personal/core";
import { FREQUENCY_LABELS, nextOccurrence, type RecurringInput } from "@/lib/personal/recurring";

export interface RecurringPanelProps {
  rules: RecurringRule[];
  accounts: Account[];
  categories: Category[];
  accountsById: Record<string, Account>;
  categoriesById: Record<string, Category>;
  today: string;
  onAdd: (input: RecurringInput) => string | null;
  onUpdate: (ruleId: string, input: Omit<RecurringInput, "frequency" | "startDate" | "type">) => string | null;
  onToggleActive: (ruleId: string, active: boolean) => string | null;
  onDelete: (ruleId: string) => string | null;
}

const selectClass =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

function describeSchedule(rule: RecurringRule): string {
  const day = Number(rule.startDate.slice(8, 10));
  switch (rule.frequency) {
    case "weekly":
      return `每週${"日一二三四五六"[new Date(`${rule.startDate}T00:00:00Z`).getUTCDay()]}`;
    case "monthly":
      return day >= 29 ? `每月 ${day} 日（短月取月底）` : `每月 ${day} 日`;
    case "yearly":
      return `每年 ${Number(rule.startDate.slice(5, 7))} 月 ${day} 日`;
  }
}

function RuleEditor({
  rule,
  accounts,
  categories,
  onSave,
  onCancel,
}: {
  rule: RecurringRule;
  accounts: Account[];
  categories: Category[];
  onSave: (input: Omit<RecurringInput, "frequency" | "startDate" | "type">) => string | null;
  onCancel: () => void;
}) {
  const [note, setNote] = React.useState(rule.note);
  const [amount, setAmount] = React.useState(String(rule.amount));
  const [accountId, setAccountId] = React.useState(rule.accountId);
  const [categoryId, setCategoryId] = React.useState(rule.categoryId);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <form
      className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parseAmountInput(amount);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        setError(onSave({ note, amount: parsed.value, accountId, categoryId }));
      }}
    >
      <label className="text-xs font-medium text-slate-600">
        名稱
        <Input value={note} maxLength={MAX_NOTE_LENGTH} onChange={(event) => setNote(event.target.value)} className="mt-1" />
      </label>
      <label className="text-xs font-medium text-slate-600">
        金額
        <Input inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1" />
      </label>
      <label className="text-xs font-medium text-slate-600">
        帳戶
        <select value={accountId} onChange={(event) => setAccountId(event.target.value)} className={`mt-1 ${selectClass}`}>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>{account.name}</option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium text-slate-600">
        分類
        <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={`mt-1 ${selectClass}`}>
          {categories.filter((category) => category.type === rule.type).map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate-500 sm:col-span-2">修改只影響之後自動產生的紀錄，已記下的不會變動。</p>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{error}</p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm">儲存</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>取消</Button>
      </div>
    </form>
  );
}

function RuleForm({
  accounts,
  categories,
  today,
  onAdd,
}: Pick<RecurringPanelProps, "accounts" | "categories" | "today" | "onAdd">) {
  const [type, setType] = React.useState<CategoryType>("expense");
  const [note, setNote] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [frequency, setFrequency] = React.useState<RecurringFrequency>("monthly");
  const [startDate, setStartDate] = React.useState(today);
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const typeCategories = categories.filter((category) => category.type === type);
  const effectiveCategoryId = typeCategories.some((category) => category.id === categoryId)
    ? categoryId
    : typeCategories[0]?.id ?? "";

  return (
    <form
      aria-label="新增週期性收支"
      className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parseAmountInput(amount);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        const result = onAdd({
          type,
          note,
          amount: parsed.value,
          frequency,
          startDate,
          accountId,
          categoryId: effectiveCategoryId,
        });
        setError(result);
        if (!result) {
          setNote("");
          setAmount("");
        }
      }}
    >
      <h2 className="text-base font-bold text-slate-950">新增週期性收支</h2>
      <div role="radiogroup" aria-label="週期收支類型" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {(["expense", "income"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={type === option}
            onClick={() => setType(option)}
            className={`h-9 rounded-lg text-sm font-semibold ${
              type === option ? (option === "expense" ? "bg-rose-600 text-white" : "bg-emerald-600 text-white") : "text-slate-600"
            }`}
          >
            {option === "expense" ? "固定支出" : "固定收入"}
          </button>
        ))}
      </div>
      <label className="block text-sm font-medium text-slate-700">
        名稱
        <Input
          value={note}
          maxLength={MAX_NOTE_LENGTH}
          onChange={(event) => setNote(event.target.value)}
          placeholder={type === "expense" ? "例如：房租、Netflix" : "例如：薪水"}
          className="mt-1"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-slate-700">
          金額（元）
          <Input inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          週期
          <select value={frequency} onChange={(event) => setFrequency(event.target.value as RecurringFrequency)} className={`mt-1 ${selectClass}`}>
            {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((option) => (
              <option key={option} value={option}>{FREQUENCY_LABELS[option]}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        第一次扣款／入帳日
        <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-slate-700">
          帳戶
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)} className={`mt-1 ${selectClass}`}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          分類
          <select value={effectiveCategoryId} onChange={(event) => setCategoryId(event.target.value)} className={`mt-1 ${selectClass}`}>
            {typeCategories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500">
        到期當天打開 App 就會自動記帳；如果第一次日期在過去，會自動補記到今天為止的每一期。
      </p>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      )}
      <Button type="submit" className="w-full">新增</Button>
    </form>
  );
}

export function RecurringPanel(props: RecurringPanelProps) {
  const { rules, accounts, categories, accountsById, categoriesById, onUpdate, onToggleActive, onDelete } = props;
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);
  const [rowError, setRowError] = React.useState<{ id: string; message: string } | null>(null);

  const monthlyFixedExpense = rules
    .filter((rule) => rule.active && rule.type === "expense")
    .reduce(
      (sum, rule) =>
        sum + (rule.frequency === "monthly" ? rule.amount : rule.frequency === "weekly" ? Math.round((rule.amount * 52) / 12) : Math.round(rule.amount / 12)),
      0,
    );

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-slate-950">週期性收支</h2>
          {rules.length > 0 && (
            <p className="text-sm text-slate-500">
              固定支出約每月 <strong className="text-slate-900">{formatTwd(monthlyFixedExpense)}</strong>
            </p>
          )}
        </div>
        {rules.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            還沒有週期性收支。把房租、手機費、訂閱服務和薪水設定好，之後就不用每次手動記。
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {rules.map((rule) => (
              <li key={rule.id} className="py-4" data-testid="recurring-row">
                <div className="flex flex-wrap items-start gap-3">
                  <span className={`mt-0.5 rounded-lg p-2 ${rule.active ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-400"}`}>
                    <CalendarClock size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                      {rule.note}
                      {!rule.active && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">已暫停</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {describeSchedule(rule)} ・ {accountsById[rule.accountId]?.name ?? "（帳戶已刪除）"} ・{" "}
                      {categoriesById[rule.categoryId]?.name ?? "（分類已刪除）"}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {rule.active ? `下次：${nextOccurrence(rule)}` : "暫停中，不會自動記帳"}
                    </p>
                  </div>
                  <span className={`text-sm font-bold ${rule.type === "income" ? "text-emerald-700" : "text-rose-700"}`}>
                    {rule.type === "income" ? "+" : "-"}
                    {formatTwd(rule.amount)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1 pl-11">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const result = onToggleActive(rule.id, !rule.active);
                      setRowError(result ? { id: rule.id, message: result } : null);
                    }}
                  >
                    {rule.active ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                    {rule.active ? "暫停" : "恢復"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(rule.id)}>
                    修改
                  </Button>
                  {confirmingId === rule.id ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setConfirmingId(null);
                          const result = onDelete(rule.id);
                          setRowError(result ? { id: rule.id, message: result } : null);
                        }}
                      >
                        確定刪除（已記下的紀錄會保留）
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmingId(null)}>
                        取消
                      </Button>
                    </>
                  ) : (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmingId(rule.id)}>
                      刪除
                    </Button>
                  )}
                </div>
                {editingId === rule.id && (
                  <RuleEditor
                    rule={rule}
                    accounts={accounts}
                    categories={categories}
                    onSave={(input) => {
                      const result = onUpdate(rule.id, input);
                      if (!result) setEditingId(null);
                      return result;
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                )}
                {rowError?.id === rule.id && (
                  <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{rowError.message}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <RuleForm accounts={props.accounts} categories={props.categories} today={props.today} onAdd={props.onAdd} />
    </div>
  );
}
