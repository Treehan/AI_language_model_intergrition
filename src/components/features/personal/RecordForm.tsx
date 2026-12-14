"use client";

/**
 * 記一筆：支出／收入／轉帳表單（純顯示元件，資料與送出結果皆由 props 提供）
 */
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Account, Category, PersonalRecord, RecordType } from "@/types/personal";
import {
  MAX_NOTE_LENGTH,
  RECORD_TYPE_LABELS,
  parseAmountInput,
  type RecordInput,
} from "@/lib/personal/core";

export interface RecordFormProps {
  accounts: Account[];
  categories: Category[];
  today: string;
  /** 編輯模式時帶入原紀錄 */
  editing: PersonalRecord | null;
  /** 回傳錯誤訊息；成功回傳 null */
  onSubmit: (input: RecordInput) => string | null;
  onCancelEdit: () => void;
}

const TYPE_STYLES: Record<RecordType, string> = {
  expense: "bg-rose-600 text-white",
  income: "bg-emerald-600 text-white",
  transfer: "bg-sky-600 text-white",
};

const selectClass =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

export function RecordForm({
  accounts,
  categories,
  today,
  editing,
  onSubmit,
  onCancelEdit,
}: RecordFormProps) {
  const [type, setType] = React.useState<RecordType>(editing?.type ?? "expense");
  const [amount, setAmount] = React.useState(editing ? String(editing.amount) : "");
  const [date, setDate] = React.useState(editing?.date ?? today);
  const [accountId, setAccountId] = React.useState(editing?.accountId ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = React.useState(
    editing?.toAccountId ?? accounts.find((account) => account.id !== accountId)?.id ?? "",
  );
  const [categoryId, setCategoryId] = React.useState(editing?.categoryId ?? "");
  const [note, setNote] = React.useState(editing?.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const amountRef = React.useRef<HTMLInputElement>(null);

  const typeCategories = categories.filter((category) => category.type === type);
  const effectiveCategoryId = typeCategories.some((category) => category.id === categoryId)
    ? categoryId
    : typeCategories[0]?.id ?? "";
  const effectiveAccountId = accounts.some((account) => account.id === accountId)
    ? accountId
    : accounts[0]?.id ?? "";

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = parseAmountInput(amount);
    if (!parsed.ok) {
      setError(parsed.error);
      amountRef.current?.focus();
      return;
    }
    const result = onSubmit({
      type,
      amount: parsed.value,
      date,
      accountId: effectiveAccountId,
      toAccountId: type === "transfer" ? toAccountId : undefined,
      categoryId: type === "transfer" ? undefined : effectiveCategoryId,
      note,
    });
    if (result) {
      setError(result);
      return;
    }
    setError(null);
    if (!editing) {
      // 連續記帳：保留類型、日期、帳戶與分類，只清空金額與備註
      setAmount("");
      setNote("");
      amountRef.current?.focus();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={editing ? "編輯紀錄" : "記一筆"}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-slate-950">
          {editing ? "編輯紀錄" : "記一筆"}
        </h2>
        {editing && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancelEdit}>
            取消編輯
          </Button>
        )}
      </div>

      <div role="radiogroup" aria-label="收支類型" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {(Object.keys(RECORD_TYPE_LABELS) as RecordType[]).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={type === option}
            disabled={option === "transfer" && accounts.length < 2}
            title={option === "transfer" && accounts.length < 2 ? "需要至少兩個帳戶才能轉帳" : undefined}
            onClick={() => {
              setType(option);
              setError(null);
            }}
            className={`h-9 rounded-lg text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              type === option ? TYPE_STYLES[option] : "text-slate-600 hover:bg-white"
            }`}
          >
            {RECORD_TYPE_LABELS[option]}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          金額（元）
          <Input
            ref={amountRef}
            // 新增模式自動聚焦金額，打開就能直接輸入（市售 App 的標準做法）
            autoFocus={!editing}
            inputMode="numeric"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="例如 120"
            className="mt-1 text-lg font-semibold"
            aria-invalid={Boolean(error)}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          日期
          <Input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-1"
          />
        </label>

        <label className="block text-sm font-medium text-slate-700">
          {type === "transfer" ? "轉出帳戶" : "帳戶"}
          <select
            value={effectiveAccountId}
            onChange={(event) => setAccountId(event.target.value)}
            className={`mt-1 ${selectClass}`}
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </label>

        {type === "transfer" ? (
          <label className="block text-sm font-medium text-slate-700">
            轉入帳戶
            <select
              value={toAccountId}
              onChange={(event) => setToAccountId(event.target.value)}
              className={`mt-1 ${selectClass}`}
            >
              <option value="">請選擇</option>
              {accounts
                .filter((account) => account.id !== effectiveAccountId)
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label className="block text-sm font-medium text-slate-700">
            分類
            <select
              value={effectiveCategoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className={`mt-1 ${selectClass}`}
            >
              {typeCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <label className="block text-sm font-medium text-slate-700">
        備註（選填）
        <Input
          value={note}
          maxLength={MAX_NOTE_LENGTH}
          onChange={(event) => setNote(event.target.value)}
          placeholder="例如：午餐便當、捷運月票"
          className="mt-1"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <Button type="submit" className="w-full" size="lg">
        {editing ? "儲存修改" : `儲存${RECORD_TYPE_LABELS[type]}`}
      </Button>
    </form>
  );
}
