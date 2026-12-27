import { expect, test } from "@playwright/test";
import {
  createGroup,
  expectBalances,
  MEMBERS,
  openTab,
  switchUser,
} from "./helpers";

const ALL_SETTLED = "目前群組內所有款項皆已結清，無須轉帳！";

test.describe("User Story 6：查看結算", () => {
  test("US6-S1 顯示每位成員的淨額與建議還款方式", async ({ page }) => {
    await page.goto("/");

    await expectBalances(page, {
      陳小美: "+400 元（應收）",
      林大明: "+100 元（應收）",
      張雅婷: "-500 元（欠款 500 元）",
      王志豪: "0 元（已結清）",
    });
    await expect(page.getByTestId("suggested-transfer-item")).toHaveText([
      "張雅婷 應支付給 陳小美NT$ 400",
      "張雅婷 應支付給 林大明NT$ 100",
    ]);
  });

  test("US6-S2 五人欠款只列出 3 筆建議轉帳", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("active-ledger-title")).toBeVisible();
    // 直接準備五人帳本的支出資料，淨額為 -600、-500、+200、+400、+500 元
    await page.evaluate(() => {
      const key = "tw_split_ledger_app_state_v1";
      const state = JSON.parse(localStorage.getItem(key) ?? "{}");
      const ledger = state.ledgers["ledger-taipei-trip"];
      const [a, b, c, d] = ledger.members as string[];
      const e = "user-extra-5";
      ledger.members.push(e);
      ledger.roles[e] = "Member";
      ledger.memberProfiles[e] = {
        ...ledger.memberProfiles[d],
        uid: e,
        displayName: "李大華",
      };
      const template = state.transactions[ledger.id][0];
      const expense = (
        id: string,
        payerId: string,
        splits: Record<string, number>,
      ) => ({
        ...template,
        id,
        payerId,
        createdBy: payerId,
        amount: Object.values(splits).reduce((sum, value) => sum + value, 0),
        splitMethod: "custom",
        participants: Object.keys(splits),
        splits,
      });
      state.transactions[ledger.id] = [
        expense("five-1", c, { [a]: 200 }),
        expense("five-2", d, { [a]: 400 }),
        expense("five-3", e, { [b]: 500 }),
      ];
      localStorage.setItem(key, JSON.stringify(state));
    });
    await page.reload();
    await openTab(page, "結算還款");

    await expect(page.getByTestId("suggested-transfer-item")).toHaveText([
      "林大明 應支付給 李大華NT$ 500",
      "陳小美 應支付給 王志豪NT$ 400",
      "陳小美 應支付給 張雅婷NT$ 200",
    ]);
  });

  test("US6-S3 群組沒有任何支出時，顯示全部結清", async ({ page }) => {
    await page.goto("/");
    await createGroup(page, "還沒記帳的群組");
    await openTab(page, "結算還款");

    await expect(page.getByText(ALL_SETTLED)).toBeVisible();
    await expect(
      page.getByTestId(`settlement-balance-${MEMBERS["陳小美"]}`),
    ).toHaveText("陳小美0 元（已結清）");
  });

  test("US6-S4 所有欠款都還清後，不再列出建議轉帳", async ({ page }) => {
    await page.goto("/");
    for (const [to, amount] of [
      ["陳小美", "400"],
      ["林大明", "100"],
    ] as const) {
      await switchUser(page, "張雅婷");
      await openTab(page, "結算還款");
      await page.getByLabel("收款對象").selectOption(MEMBERS[to]);
      await page.getByLabel("還款金額").fill(amount);
      await page.getByRole("button", { name: "確認還款" }).click();
      await expect(page.getByText("待收款人確認", { exact: true })).toBeVisible();
      await switchUser(page, to);
      await page.getByRole("button", { name: "收款人確認收款" }).click();
      await expect(page.getByText("待收款人確認", { exact: true })).toHaveCount(0);
    }

    await expectBalances(page, {
      陳小美: "0 元（已結清）",
      林大明: "0 元（已結清）",
      張雅婷: "0 元（已結清）",
      王志豪: "0 元（已結清）",
    });
    await expect(page.getByText(ALL_SETTLED)).toBeVisible();
    await expect(page.getByTestId("suggested-transfer-item")).toHaveCount(0);
  });
});
