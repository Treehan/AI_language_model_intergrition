"use client";

/**
 * 個人記帳總覽：本月收支、淨資產、各帳戶餘額與最近紀錄（純顯示元件）
 */
import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Landmark, Plus, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Account, Category, PersonalRecord } from "@/types/personal";
import { ACCOUNT_KIND_LABELS, formatTwd } from "@/lib/personal/core";

export interface PersonalOverviewProps {
  monthLabel: string;
  monthSummary: { income: number; expense: number; net: number };
  accounts: Account[];
  balances: Record<string, number>;
  recentRecords: PersonalRecord[];
  categories: Record<string, Category>;
  accountsById: Record<string, Account>;
  /** 額外的提醒區塊（例如預算超支），由容器決定內容 */
  alerts?: ReactNode;
  /** 7 天內即將自動記帳的週期性收支 */
  upcoming: { id: string; note: string; date: string; amount: number; type: "expense" | "income" }[];
  onQuickAdd: () => void;
}

function StatCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
  tone: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className={`rounded-xl p-2.5 ${tone}`}>{icon}</span>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </article>
  );
}

export function PersonalOverview({
  monthLabel,
  monthSummary,
  accounts,
  balances,
  recentRecords,
  categories,
  accountsById,
  alerts,
  upcoming,
  onQuickAdd,
}: PersonalOverviewProps) {
  const netWorth = accounts.reduce((sum, account) => sum + (balances[account.id] ?? 0), 0);

  return (
    <div className="space-y-5">
      <Button type="button" size="lg" onClick={onQuickAdd} className="w-full sm:w-auto">
        <Plus aria-hidden="true" size={18} />
        記一筆
      </Button>
      {alerts}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={`${monthLabel}支出`}
          value={formatTwd(monthSummary.expense)}
          hint="不含帳戶間轉帳"
          icon={<ArrowUpRight aria-hidden="true" size={18} />}
          tone="bg-rose-50 text-rose-700"
        />
        <StatCard
          label={`${monthLabel}收入`}
          value={formatTwd(monthSummary.income)}
          hint="不含帳戶間轉帳"
          icon={<ArrowDownLeft aria-hidden="true" size={18} />}
          tone="bg-emerald-50 text-emerald-700"
        />
        <StatCard
          label={`${monthLabel}結餘`}
          value={formatTwd(monthSummary.net)}
          hint={monthSummary.net >= 0 ? "收入大於支出" : "支出大於收入"}
          icon={<Scale aria-hidden="true" size={18} />}
          tone={monthSummary.net >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}
        />
        <StatCard
          label="淨資產"
          value={formatTwd(netWorth)}
          hint={`${accounts.length} 個帳戶合計`}
          icon={<Landmark aria-hidden="true" size={18} />}
          tone="bg-sky-50 text-sky-700"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-950">最近紀錄</h2>
          {recentRecords.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              還沒有任何紀錄，到「收支明細」記下第一筆吧。
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {recentRecords.map((record) => {
                const label =
                  record.type === "transfer"
                    ? `轉帳：${accountsById[record.accountId]?.name ?? "?"} → ${
                        accountsById[record.toAccountId ?? ""]?.name ?? "?"
                      }`
                    : categories[record.categoryId ?? ""]?.name ?? "（已刪除分類）";
                return (
                  <li key={record.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{label}</p>
                      <p className="truncate text-xs text-slate-500">
                        {record.date}
                        {record.note && ` ・ ${record.note}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-bold ${
                        record.type === "income"
                          ? "text-emerald-700"
                          : record.type === "expense"
                            ? "text-rose-700"
                            : "text-sky-700"
                      }`}
                    >
                      {record.type === "income" ? "+" : record.type === "expense" ? "-" : ""}
                      {formatTwd(record.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="space-y-5">
        {upcoming.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="即將自動記帳">
            <h2 className="text-base font-bold text-slate-950">7 天內即將自動記帳</h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {upcoming.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{item.note}</p>
                    <p className="text-xs text-slate-500">{item.date}</p>
                  </div>
                  <span className={`shrink-0 text-sm font-bold ${item.type === "income" ? "text-emerald-700" : "text-rose-700"}`}>
                    {item.type === "income" ? "+" : "-"}
                    {formatTwd(item.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-950">帳戶餘額</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {accounts.map((account) => (
              <li key={account.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{account.name}</p>
                  <p className="text-xs text-slate-500">{ACCOUNT_KIND_LABELS[account.kind]}</p>
                </div>
                <span
                  className={`text-sm font-bold ${
                    (balances[account.id] ?? 0) < 0 ? "text-rose-700" : "text-slate-900"
                  }`}
                >
                  {formatTwd(balances[account.id] ?? 0)}
                </span>
              </li>
            ))}
          </ul>
        </section>
        </div>
      </div>
    </div>
  );
}
