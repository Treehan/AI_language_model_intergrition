"use client";

/**
 * 分帳結算與支出統計 Adapter 元件 (components/features/settlements/SettlementAndStatsPanel.tsx)
 * 轉接層：將原有複合面板委派至拆分後的獨立領域元件：
 * 1. SettlementPanel：負責債務結算與還款標記確認
 * 2. ExpenseStatisticsPanel：負責區間支出分析與圓餅圖視覺化
 */
import * as React from "react";
import {
  SettlementPanel,
  type SettlementPanelProps,
} from "./SettlementPanel";
import {
  ExpenseStatisticsPanel,
  type ExpenseStatisticsPanelProps,
} from "./ExpenseStatisticsPanel";

export type SettlementAndStatsPanelProps = {
  mode: "settlement" | "statistics";
} & SettlementPanelProps &
  ExpenseStatisticsPanelProps;

export function SettlementAndStatsPanel(props: SettlementAndStatsPanelProps) {
  if (props.mode === "statistics") {
    return (
      <ExpenseStatisticsPanel
        ledger={props.ledger}
        currentUserUid={props.currentUserUid}
        statistics={props.statistics}
        startDate={props.startDate}
        endDate={props.endDate}
        feedbackError={props.feedbackError}
        feedbackSuccess={props.feedbackSuccess}
        onChangeDateRange={props.onChangeDateRange}
      />
    );
  }

  return (
    <SettlementPanel
      ledger={props.ledger}
      currentUserUid={props.currentUserUid}
      netBalances={props.netBalances}
      suggestedTransfers={props.suggestedTransfers}
      repayments={props.repayments}
      feedbackError={props.feedbackError}
      feedbackSuccess={props.feedbackSuccess}
      onCreateRepayment={props.onCreateRepayment}
      onConfirmRepayment={props.onConfirmRepayment}
    />
  );
}

export * from "./SettlementPanel";
export * from "./ExpenseStatisticsPanel";
