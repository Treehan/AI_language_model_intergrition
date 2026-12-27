import { render, screen } from "@testing-library/react";
import { QRCodeSVG } from "qrcode.react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LedgerGroupPanel } from "../../src/components/features/ledgers/LedgerGroupPanel";
import { calculateNetBalances } from "../../src/lib/finance/index";
import {
  addExpenseInState,
  type AppDatabaseState,
  confirmRepaymentInState,
  createInitialAppState,
  createLedgerInState,
  createRepaymentInState,
  deleteAccountInState,
  deleteExpenseInState,
  getNotificationsForUser,
  joinLedgerByInviteInState,
  removeMemberFromLedgerInState,
  toggleLedgerInviteInState,
  updateExpenseInState,
} from "../../src/lib/ledgers/index";

const LEDGER_ID = "ledger-taipei-trip";
const OWNER = "user-owner-1";
const EDITOR = "user-member-2";
const MEMBER = "user-member-3";
const SETTLED = "user-settled-4";
const EXPIRED_MESSAGE = "此邀請連結已失效，請向群組管理者索取新連結";

function as(uid: string, state = createInitialAppState()): AppDatabaseState {
  return { ...state, currentUserUid: uid };
}

function balancesOf(state: AppDatabaseState): Record<string, number> {
  return calculateNetBalances(
    state.ledgers[LEDGER_ID]!.members,
    state.transactions[LEDGER_ID]!,
    state.repayments[LEDGER_ID]!,
  );
}

function messagesFor(state: AppDatabaseState, uid: string): string[] {
  return getNotificationsForUser(state, uid, LEDGER_ID).ledger.map(
    (item) => item.message,
  );
}

const newExpense = {
  ledgerId: LEDGER_ID,
  title: "晚餐",
  amount: 1000,
  payerId: OWNER,
  date: "2026-11-17",
  category: "餐飲" as const,
  splitMethod: "equal" as const,
  participants: [OWNER, EDITOR, MEMBER],
};

describe("User Story 驗收條件 - 帳本服務層", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("US2-S1 QR Code 的內容就是畫面上的邀請連結", () => {
    const { ledger } = createLedgerInState(as(OWNER), {
      name: "東京賞櫻團",
      currency: "JPY",
    });
    render(
      <LedgerGroupPanel
        ledgers={[ledger!]}
        activeLedger={ledger!}
        currentUserUid={OWNER}
        currentUserRole="Owner"
        netBalances={{}}
        onSelectLedger={vi.fn()}
        onCreateLedger={vi.fn()}
        onJoinLedger={vi.fn()}
        onToggleInviteActive={vi.fn()}
        onRemoveMember={vi.fn()}
      />,
    );
    const link = screen.getByTestId("ledger-invite-link").textContent!;
    const shapes = (root: Element) =>
      Array.from(root.querySelectorAll("path"), (path) =>
        path.getAttribute("d"),
      );
    const { container: expected } = render(
      <QRCodeSVG value={link} size={120} includeMargin />,
    );

    expect(link).toContain(`invite=${ledger!.invite.code}`);
    expect(shapes(screen.getByLabelText("群組邀請 QR Code"))).toEqual(
      shapes(expected),
    );
  });

  it("US3-S2 邀請連結已過期時拒絕加入", () => {
    const { nextState, ledger } = createLedgerInState(as(OWNER), {
      name: "過期群組",
      currency: "TWD",
    });
    nextState.ledgers[ledger!.id] = {
      ...ledger!,
      invite: { ...ledger!.invite, expiresAt: "2020-01-01T00:00:00.000Z" },
    };

    const joined = joinLedgerByInviteInState(
      as(EDITOR, nextState),
      ledger!.invite.code,
    );
    expect(joined.error).toBe(EXPIRED_MESSAGE);
    expect(joined.nextState.ledgers[ledger!.id]!.members).toEqual([OWNER]);
  });

  it("US3-S3 管理者關閉邀請連結後拒絕加入，且只有管理者可以關閉", () => {
    const { nextState, ledger } = createLedgerInState(as(OWNER), {
      name: "關閉群組",
      currency: "TWD",
    });
    expect(
      toggleLedgerInviteInState(as(EDITOR, nextState), ledger!.id, false).error,
    ).toBe("僅群組管理者可變更邀請連結設定");

    const closed = toggleLedgerInviteInState(nextState, ledger!.id, false);
    expect(
      joinLedgerByInviteInState(
        as(EDITOR, closed.nextState),
        ledger!.invite.code,
      ).error,
    ).toBe(EXPIRED_MESSAGE);
  });

  it("US4-S1 新增支出後更新餘額，每位分攤成員只收到自己的分攤金額", () => {
    const { nextState } = addExpenseInState(as(OWNER), newExpense);

    // 原淨額 +400／+100／-500，付款 1000 元並分攤 334／333／333 元
    expect(balancesOf(nextState)).toEqual({
      [OWNER]: 1066,
      [EDITOR]: -233,
      [MEMBER]: -833,
      [SETTLED]: 0,
    });
    expect(messagesFor(nextState, OWNER)).toEqual([
      "新增支出「晚餐」（1000 元），您的分攤金額為 334 元",
    ]);
    expect(messagesFor(nextState, EDITOR)).toEqual([
      "新增支出「晚餐」（1000 元），您的分攤金額為 333 元",
    ]);
    expect(messagesFor(nextState, SETTLED)).toEqual([]);
  });

  it("US4-S3 一般成員只能記自己付款的支出，管理者可以代記", () => {
    const denied = addExpenseInState(as(MEMBER), {
      ...newExpense,
      payerId: EDITOR,
    });
    expect(denied.error).toContain("一般成員僅能建立自己付款的支出");
    expect(denied.nextState.transactions[LEDGER_ID]).toHaveLength(2);

    const allowed = addExpenseInState(as(OWNER), {
      ...newExpense,
      payerId: EDITOR,
    });
    expect(allowed.transaction?.payerId).toBe(EDITOR);
  });

  it("US7-S1 收款人確認前餘額不變，確認後雙方餘額更新並各自收到通知", () => {
    const marked = createRepaymentInState(as(MEMBER), {
      ledgerId: LEDGER_ID,
      fromUid: MEMBER,
      toUid: EDITOR,
      amount: 100,
    });
    expect(balancesOf(marked.nextState)).toEqual(
      balancesOf(createInitialAppState()),
    );
    expect(messagesFor(marked.nextState, EDITOR)).toEqual([
      "張雅婷 已標記還款 100 元給 林大明，等待收款人確認",
    ]);

    const { nextState } = confirmRepaymentInState(
      as(EDITOR, marked.nextState),
      { ledgerId: LEDGER_ID, repaymentId: marked.repayment!.id },
    );
    expect(balancesOf(nextState)).toEqual({
      [OWNER]: 400,
      [EDITOR]: 0,
      [MEMBER]: -400,
      [SETTLED]: 0,
    });
    expect(messagesFor(nextState, MEMBER)).toEqual([
      "林大明 已確認收到 張雅婷 的還款 100 元，雙方餘額已更新",
    ]);
  });

  it("US8-S1 修改支出後重新計算餘額、保留修改紀錄並通知成員", () => {
    const { nextState, transaction } = updateExpenseInState(as(OWNER), {
      ...newExpense,
      transactionId: "tx-1",
      title: "夜市晚餐",
      amount: 1200,
    });

    expect(balancesOf(nextState)).toEqual({
      [OWNER]: 600,
      [EDITOR]: 0,
      [MEMBER]: -600,
      [SETTLED]: 0,
    });
    expect(transaction?.history).toEqual([
      {
        updatedAt: expect.any(String),
        updatedBy: OWNER,
        previousTitle: "東大門夜市聚餐",
        previousAmount: 900,
      },
    ]);
    expect(messagesFor(nextState, MEMBER)[0]).toContain(
      "管理者已修改支出「夜市晚餐」",
    );
  });

  it("US8-S2 刪除支出後重新計算餘額並通知成員", () => {
    const { nextState } = deleteExpenseInState(as(OWNER), {
      ledgerId: LEDGER_ID,
      transactionId: "tx-2",
    });

    expect(nextState.transactions[LEDGER_ID]!.map((tx) => tx.id)).toEqual([
      "tx-1",
    ]);
    expect(balancesOf(nextState)).toEqual({
      [OWNER]: 600,
      [EDITOR]: -300,
      [MEMBER]: -300,
      [SETTLED]: 0,
    });
    expect(messagesFor(nextState, MEMBER)[0]).toContain(
      "管理者已刪除支出「火車票與租車費用」",
    );
  });

  it("US8-S3 一般成員不能修改或刪除支出", () => {
    const state = as(MEMBER);
    expect(
      updateExpenseInState(state, { ...newExpense, transactionId: "tx-1" })
        .error,
    ).toBe("僅群組管理者或編輯者可修改支出");
    expect(
      deleteExpenseInState(state, {
        ledgerId: LEDGER_ID,
        transactionId: "tx-1",
      }).error,
    ).toBe("僅群組管理者或編輯者可刪除支出");
  });

  it("US9-S1 移除成員後，對方不在名單內且仍看得到移除通知", () => {
    const { nextState } = removeMemberFromLedgerInState(as(OWNER), {
      ledgerId: LEDGER_ID,
      targetUid: SETTLED,
    });

    expect(nextState.ledgers[LEDGER_ID]!.members).toEqual([
      OWNER,
      EDITOR,
      MEMBER,
    ]);
    expect(
      getNotificationsForUser(nextState, SETTLED, undefined).removed.map(
        (item) => item.message,
      ),
    ).toEqual([
      "成員「王志豪」已由群組管理者移出群組「花蓮三天兩夜旅遊帳本」",
    ]);
    expect(getNotificationsForUser(nextState, OWNER, LEDGER_ID).removed).toEqual(
      [],
    );
  });

  it("US9-S2 成員有欠款或待收款時不能移除", () => {
    for (const targetUid of [MEMBER, EDITOR]) {
      const result = removeMemberFromLedgerInState(as(OWNER), {
        ledgerId: LEDGER_ID,
        targetUid,
      });
      expect(result.error).toBe("此成員尚有未結清款項，請先完成結算");
      expect(result.nextState.ledgers[LEDGER_ID]!.members).toContain(targetUid);
    }
  });

  it("US2-S2 沒有輸入群組名稱時不建立群組", () => {
    const state = as(OWNER);
    const result = createLedgerInState(state, { name: "  ", currency: "TWD" });
    expect(result.error).toBe("請輸入群組名稱");
    expect(result.nextState).toBe(state);
  });

  it("US2-S3 群組名稱 100 字可建立，101 字則拒絕", () => {
    const create = (length: number) =>
      createLedgerInState(as(OWNER), {
        name: "團".repeat(length),
        currency: "TWD",
      });
    expect(create(100).ledger?.name).toHaveLength(100);
    expect(create(101).error).toBe("群組名稱不可超過 100 個字");
  });

  it("US7-S3 還款金額為 0 或負數時不產生還款紀錄", () => {
    for (const amount of [0, -100]) {
      const result = createRepaymentInState(as(MEMBER), {
        ledgerId: LEDGER_ID,
        fromUid: MEMBER,
        toUid: EDITOR,
        amount,
      });
      expect(result.error).toBe("請輸入大於 0 的整數還款金額");
      expect(result.nextState.repayments[LEDGER_ID]).toEqual([]);
    }
  });

  it("US8-S4 修改金額為 0 時保留原本的支出", () => {
    const state = as(OWNER);
    const result = updateExpenseInState(state, {
      ...newExpense,
      transactionId: "tx-1",
      amount: 0,
    });
    expect(result.error).toBe("請輸入大於 0 的金額");
    expect(result.nextState).toBe(state);
  });

  it("US9-S3 一般成員不能移除其他成員", () => {
    const state = as(MEMBER);
    const result = removeMemberFromLedgerInState(state, {
      ledgerId: LEDGER_ID,
      targetUid: SETTLED,
    });
    expect(result.error).toBe("僅群組管理者可移除成員");
    expect(result.nextState).toBe(state);
  });

  it("US11-S1 刪除帳號後登出並退出所有群組", () => {
    const { nextState, deletedUserName } = deleteAccountInState(as(SETTLED));
    expect(deletedUserName).toBe("王志豪");
    expect(nextState.currentUserUid).toBeNull();
    expect(Object.keys(nextState.users)).not.toContain(SETTLED);
    expect(nextState.ledgers[LEDGER_ID]!.members).not.toContain(SETTLED);
  });

  it("US11-S2 有未結清款項時不能刪除帳號", () => {
    const state = as(MEMBER);
    const result = deleteAccountInState(state);
    expect(result.error).toBe(
      "您在「花蓮三天兩夜旅遊帳本」尚有未結清款項，請先完成結算後再刪除帳號",
    );
    expect(result.nextState).toBe(state);
  });
});
