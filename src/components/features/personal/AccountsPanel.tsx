"use client";

/**
 * 帳戶管理：新增、修改、刪除帳戶並顯示目前餘額（純顯示元件）
 */
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Account, AccountKind } from "@/types/personal";
import {
  ACCOUNT_KIND_LABELS,
  MAX_ACCOUNT_NAME_LENGTH,
  formatTwd,
  parseSignedAmountInput,
  type AccountInput,
} from "@/lib/personal/core";

export interface AccountsPanelProps {
  accounts: Account[];
  balances: Record<string, number>;
  onAdd: (input: AccountInput) => string | null;
  onUpdate: (accountId: string, input: AccountInput) => string | null;
  onDelete: (accountId: string) => string | null;
}

const selectClass =
  "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

function AccountEditor({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Account;
  submitLabel: string;
  onSubmit: (input: AccountInput) => string | null;
  onCancel?: () => void;
}) {
  const [name, setName] = React.useState(initial?.name ?? "");
  const [kind, setKind] = React.useState<AccountKind>(initial?.kind ?? "bank");
  const [initialBalance, setInitialBalance] = React.useState(
    initial ? String(initial.initialBalance) : "",
  );
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = parseSignedAmountInput(initialBalance);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const result = onSubmit({ name, kind, initialBalance: parsed.value });
    if (result) {
      setError(result);
      return;
    }
    setError(null);
    if (!initial) {
      setName("");
      setInitialBalance("");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3" aria-label={submitLabel}>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_10rem]">
        <label className="block text-xs font-medium text-slate-600">
          帳戶名稱
          <Input
            value={name}
            maxLength={MAX_ACCOUNT_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：台新銀行、悠遊卡"
            className="mt-1"
          />
        </label>
        <label className="block text-xs font-medium text-slate-600">
          種類
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as AccountKind)}
            className={`mt-1 block w-full ${selectClass}`}
          >
            {(Object.keys(ACCOUNT_KIND_LABELS) as AccountKind[]).map((option) => (
              <option key={option} value={option}>
                {ACCOUNT_KIND_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-600">
          期初餘額
          <Input
            // 不用 inputMode="numeric"：iOS 數字鍵盤沒有負號，信用卡欠款會無法輸入
            autoComplete="off"
            value={initialBalance}
            onChange={(event) => setInitialBalance(event.target.value)}
            placeholder="0"
            className="mt-1"
          />
        </label>
      </div>
      {kind === "credit" && (
        <p className="text-xs text-slate-500">信用卡的既有欠款請輸入負數，例如 -3500。</p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            取消
          </Button>
        )}
      </div>
    </form>
  );
}

export function AccountsPanel({ accounts, balances, onAdd, onUpdate, onDelete }: AccountsPanelProps) {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [rowError, setRowError] = React.useState<{ id: string; message: string } | null>(null);
  const total = accounts.reduce((sum, account) => sum + (balances[account.id] ?? 0), 0);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-base font-bold text-slate-950">我的帳戶</h2>
          <p className="text-sm text-slate-500">
            淨資產 <strong className="text-slate-900">{formatTwd(total)}</strong>
          </p>
        </div>
        <ul className="divide-y divide-slate-100">
          {accounts.map((account) => (
            <li key={account.id} className="py-3">
              {editingId === account.id ? (
                <AccountEditor
                  initial={account}
                  submitLabel="儲存帳戶"
                  onSubmit={(input) => {
                    const result = onUpdate(account.id, input);
                    if (!result) setEditingId(null);
                    return result;
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{account.name}</p>
                    <p className="text-xs text-slate-500">
                      {ACCOUNT_KIND_LABELS[account.kind]} ・ 期初 {formatTwd(account.initialBalance)}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-bold ${
                      (balances[account.id] ?? 0) < 0 ? "text-rose-700" : "text-slate-900"
                    }`}
                  >
                    {formatTwd(balances[account.id] ?? 0)}
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(account.id)}>
                    修改
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const result = onDelete(account.id);
                      setRowError(result ? { id: account.id, message: result } : null);
                    }}
                  >
                    刪除
                  </Button>
                </div>
              )}
              {rowError?.id === account.id && (
                <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {rowError.message}
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-base font-bold text-slate-950">新增帳戶</h2>
        <AccountEditor submitLabel="新增帳戶" onSubmit={onAdd} />
      </section>
    </div>
  );
}
