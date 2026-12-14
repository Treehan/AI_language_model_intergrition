"use client";

/**
 * 收支明細列表：依日期分組，顯示當日收支小計（純顯示元件）
 */
import * as React from "react";
import { ArrowLeftRight, Pencil, Repeat, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Account, Category, PersonalRecord } from "@/types/personal";
import { formatTwd } from "@/lib/personal/core";

export interface RecordListProps {
  records: PersonalRecord[];
  accounts: Record<string, Account>;
  categories: Record<string, Category>;
  editingId: string | null;
  emptyMessage: string;
  onEdit: (recordId: string) => void;
  onDelete: (recordId: string) => void;
}

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

function formatDateHeading(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${date}（${weekday}）`;
}

export function RecordList({
  records,
  accounts,
  categories,
  editingId,
  emptyMessage,
  onEdit,
  onDelete,
}: RecordListProps) {
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);

  if (records.length === 0) {
    return (
      <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
        {emptyMessage}
      </p>
    );
  }

  const groups: { date: string; items: PersonalRecord[] }[] = [];
  for (const record of records) {
    const last = groups[groups.length - 1];
    if (last && last.date === record.date) {
      last.items.push(record);
    } else {
      groups.push({ date: record.date, items: [record] });
    }
  }

  return (
    <div className="space-y-4" aria-label="收支明細">
      {groups.map((group) => {
        const dayNet = group.items.reduce(
          (sum, record) =>
            record.type === "income"
              ? sum + record.amount
              : record.type === "expense"
                ? sum - record.amount
                : sum,
          0,
        );
        return (
          <section key={group.date}>
            <div className="mb-1 flex items-center justify-between px-1 text-xs font-semibold text-slate-500">
              <span>{formatDateHeading(group.date)}</span>
              <span>當日 {dayNet >= 0 ? "+" : ""}{formatTwd(dayNet)}</span>
            </div>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {group.items.map((record) => {
                const account = accounts[record.accountId];
                const title =
                  record.type === "transfer"
                    ? `${account?.name ?? "（已刪除帳戶）"} → ${
                        accounts[record.toAccountId ?? ""]?.name ?? "（已刪除帳戶）"
                      }`
                    : categories[record.categoryId ?? ""]?.name ?? "（已刪除分類）";
                const amountClass =
                  record.type === "income"
                    ? "text-emerald-700"
                    : record.type === "expense"
                      ? "text-rose-700"
                      : "text-sky-700";
                const sign = record.type === "income" ? "+" : record.type === "expense" ? "-" : "";
                return (
                  <li
                    key={record.id}
                    data-testid="record-row"
                    className={`flex items-center gap-3 px-4 py-3 ${
                      editingId === record.id ? "bg-amber-50" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                        {record.type === "transfer" && (
                          <ArrowLeftRight aria-label="轉帳" size={14} className="shrink-0 text-sky-600" />
                        )}
                        {record.recurringId && (
                          <Repeat aria-label="週期性自動記帳" size={14} className="shrink-0 text-violet-600" />
                        )}
                        <span className="truncate">{title}</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {record.type !== "transfer" && (account?.name ?? "（已刪除帳戶）")}
                        {record.note && `${record.type !== "transfer" ? " ・ " : ""}${record.note}`}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm font-bold ${amountClass}`}>
                      {sign}
                      {formatTwd(record.amount)}
                    </span>
                    {confirmingId === record.id ? (
                      <span className="flex shrink-0 gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            setConfirmingId(null);
                            onDelete(record.id);
                          }}
                        >
                          確定刪除
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmingId(null)}>
                          取消
                        </Button>
                      </span>
                    ) : (
                      <span className="flex shrink-0 gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`編輯 ${title}`}
                          onClick={() => onEdit(record.id)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`刪除 ${title}`}
                          onClick={() => setConfirmingId(record.id)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </Button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
