"use client";

/**
 * 分帳結算與還款確認 UI 元件 (components/features/settlements/SettlementPanel.tsx)
 * 涵蓋 User Story 6 (查看結算)、User Story 7 (標記還款與確認收款)
 * 遵循 ARCHITECTURE.md 第三大支柱：純 UI 元件僅透過 props 接收計算完成的財務數據與權限狀態。
 */
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import type { Repayment, SettlementTransfer } from "@/types/transaction";

export interface SettlementPanelProps {
  ledger: Ledger;
  currentUserUid: string;
  netBalances: Record<string, number>;
  suggestedTransfers: SettlementTransfer[];
  repayments: Repayment[];
  feedbackError?: string | null;
  feedbackSuccess?: string | null;
  onCreateRepayment: (
    fromUid: string,
    toUid: string,
    amount: number,
  ) => void | Promise<void>;
  onConfirmRepayment: (repaymentId: string) => void | Promise<void>;
}

export function SettlementPanel({
  ledger,
  currentUserUid,
  netBalances,
  suggestedTransfers,
  repayments,
  feedbackError,
  feedbackSuccess,
  onCreateRepayment,
  onConfirmRepayment,
}: SettlementPanelProps) {
  // 預設收款對象為建議結算中的第一位債權人
  const defaultCreditor =
    suggestedTransfers.find((transfer) => transfer.fromUid === currentUserUid)
      ?.toUid ??
    ledger.members.find(
      (member) => member !== currentUserUid && (netBalances[member] ?? 0) > 0,
    ) ??
    ledger.members.find((member) => member !== currentUserUid) ??
    "";

  const [toUid, setToUid] = React.useState(defaultCreditor);
  const [repayAmountStr, setRepayAmountStr] = React.useState("");

  const handleRepaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = repayAmountStr.trim() === "" ? 0 : Number(repayAmountStr);
    onCreateRepayment(
      currentUserUid,
      toUid,
      Number.isNaN(parsed) ? 0 : parsed,
    );
  };

  return (
    <div className="space-y-6">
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

      {/* User Story 6：每位成員的淨額與最少轉帳次數建議還款方式 */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>各成員目前淨額</CardTitle>
            <CardDescription>
              正數代表應收款項（別人欠他），負數代表應付款項（他欠別人）
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {ledger.members.map((uid) => {
              const balance = netBalances[uid] ?? 0;
              const name = ledger.memberProfiles[uid]?.displayName ?? uid;
              return (
                <div
                  key={uid}
                  data-testid={`settlement-balance-${uid}`}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5"
                >
                  <span className="font-medium text-slate-900">{name}</span>
                  <span
                    className={`font-semibold ${
                      balance > 0
                        ? "text-emerald-700"
                        : balance < 0
                          ? "text-rose-700"
                          : "text-slate-600"
                    }`}
                  >
                    {balance > 0
                      ? `+${balance} 元（應收）`
                      : balance < 0
                        ? `${balance} 元（欠款 ${-balance} 元）`
                        : "0 元（已結清）"}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>建議還款方式（最少轉帳次數）</CardTitle>
            <CardDescription>
              系統已透過債務簡化演算法計算出最少轉帳次數的結算路徑
            </CardDescription>
          </CardHeader>
          <CardContent>
            {suggestedTransfers.length === 0 ? (
              <p className="py-6 text-center text-sm font-medium text-emerald-700">
                目前群組內所有款項皆已結清，無須轉帳！
              </p>
            ) : (
              <div className="space-y-3">
                {suggestedTransfers.map((tr) => {
                  const fromName =
                    ledger.memberProfiles[tr.fromUid]?.displayName ??
                    tr.fromUid;
                  const toName =
                    ledger.memberProfiles[tr.toUid]?.displayName ?? tr.toUid;
                  return (
                    <div
                      key={`${tr.fromUid}-${tr.toUid}`}
                      data-testid="suggested-transfer-item"
                      className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3"
                    >
                      <div className="text-sm font-medium text-slate-900">
                        <span className="font-semibold text-rose-700">
                          {fromName}
                        </span>{" "}
                        應支付給{" "}
                        <span className="font-semibold text-emerald-700">
                          {toName}
                        </span>
                      </div>
                      <Badge variant="success">
                        {formatCurrencyInteger(tr.amount, ledger.currency)}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* User Story 7：標記還款 */}
      <Card>
        <CardHeader>
          <CardTitle>標記已還款</CardTitle>
          <CardDescription>
            輸入還款金額並選擇收款對象，送出後將通知收款人確認
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(netBalances[currentUserUid] ?? 0) < 0 ? (
            <form
              onSubmit={handleRepaySubmit}
              className="grid gap-4 sm:grid-cols-4 sm:items-end"
            >
              <div>
                <span className="mb-1 block text-xs font-medium text-slate-700">
                  還款人（目前登入會員）
                </span>
                <p className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                  {ledger.memberProfiles[currentUserUid]?.displayName ??
                    currentUserUid}
                </p>
              </div>

              <div>
                <label
                  htmlFor="repay-to-select"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  收款對象
                </label>
                <select
                  id="repay-to-select"
                  value={toUid}
                  onChange={(e) => setToUid(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {ledger.members
                    .filter((uid) => uid !== currentUserUid)
                    .map((uid) => (
                      <option key={uid} value={uid}>
                        {ledger.memberProfiles[uid]?.displayName ?? uid}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="repay-amount-input"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  還款金額
                </label>
                <Input
                  id="repay-amount-input"
                  type="number"
                  min="1"
                  max="1000000000000"
                  step="1"
                  placeholder="輸入還款金額"
                  value={repayAmountStr}
                  onChange={(e) => setRepayAmountStr(e.target.value)}
                />
              </div>

              <Button type="submit">確認還款</Button>
            </form>
          ) : (
            <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
              您目前沒有待還款項。
            </p>
          )}

          {/* 還款紀錄列表與收款人確認按鈕 */}
          {repayments.length > 0 && (
            <div className="mt-6 space-y-2 border-t border-slate-200 pt-4">
              <h4 className="text-sm font-semibold text-slate-900">
                還款紀錄列表
              </h4>
              {repayments.map((rep) => {
                const fromName =
                  ledger.memberProfiles[rep.fromUid]?.displayName ??
                  rep.fromUid;
                const toName =
                  ledger.memberProfiles[rep.toUid]?.displayName ?? rep.toUid;
                return (
                  <div
                    key={rep.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm"
                  >
                    <div>
                      <span className="font-medium text-slate-900">
                        {fromName} 還款給 {toName}：{rep.amount} 元
                      </span>
                      <span className="ml-2">
                        <Badge
                          variant={
                            rep.status === "confirmed" ? "success" : "secondary"
                          }
                        >
                          {rep.status === "confirmed"
                            ? "收款人已確認"
                            : "待收款人確認"}
                        </Badge>
                      </span>
                    </div>

                    {rep.status === "pending" &&
                      rep.toUid === currentUserUid && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onConfirmRepayment(rep.id)}
                        >
                          收款人確認收款
                        </Button>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
