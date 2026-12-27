import { expect, test, type Page } from "@playwright/test";
import {
  createGroup,
  expenseItem,
  MEMBERS,
  openTab,
  switchUser,
} from "./helpers";

const EXPIRED_MESSAGE = "此邀請連結已失效，請向群組管理者索取新連結";

/** 以林大明的身分打開邀請連結並按下「加入群組」 */
async function openInviteAndJoin(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await switchUser(page, "林大明");
  await page.getByRole("button", { name: "加入群組" }).click();
}

test.describe("User Story 3：加入群組", () => {
  test("US3-S1 點擊有效邀請連結加入後，可看到群組內所有帳目", async ({
    page,
  }) => {
    await page.goto("/");
    const link = await createGroup(page, "沖繩自由行");
    await openTab(page, "支出帳目");
    for (const title of ["機場接送", "海鮮晚餐"]) {
      await page.getByLabel("項目名稱").fill(title);
      await page.getByLabel(/金額/).fill("600");
      await page.getByRole("button", { name: "儲存" }).click();
      await expect(expenseItem(page, title)).toBeVisible();
    }

    await openInviteAndJoin(page, link);

    await expect(page.getByTestId("active-ledger-title")).toHaveText(
      "沖繩自由行",
    );
    await expect(
      page.getByTestId(`member-row-${MEMBERS["林大明"]}`),
    ).toContainText("一般成員");
    await openTab(page, "支出帳目");
    await expect(expenseItem(page, "機場接送")).toBeVisible();
    await expect(expenseItem(page, "海鮮晚餐")).toBeVisible();
  });

  test("US3-S2 邀請連結已過期時無法加入", async ({ page }) => {
    await page.goto("/");
    const link = await createGroup(page, "過期測試群組");
    // 只把到期日改成過去，連結本身仍為啟用狀態，確認擋下的原因是「過期」
    await page.evaluate(() => {
      const key = "tw_split_ledger_app_state_v1";
      const state = JSON.parse(localStorage.getItem(key) ?? "{}") as {
        ledgers: Record<
          string,
          { name: string; invite: { active: boolean; expiresAt: string } }
        >;
      };
      const ledger = Object.values(state.ledgers).find(
        (item) => item.name === "過期測試群組",
      );
      if (!ledger?.invite.active) {
        throw new Error("測試前提不成立：群組不存在或連結未啟用");
      }
      ledger.invite.expiresAt = "2020-01-01T00:00:00.000Z";
      localStorage.setItem(key, JSON.stringify(state));
    });

    await openInviteAndJoin(page, link);

    await expect(page.getByText(EXPIRED_MESSAGE)).toBeVisible();
    await expect(page.getByLabel("切換帳本")).not.toContainText("過期測試群組");
  });

  test("US3-S3 邀請連結被管理者關閉時無法加入", async ({ page }) => {
    await page.goto("/");
    const link = await createGroup(page, "關閉測試群組");
    await page.getByRole("button", { name: "關閉邀請連結" }).click();
    await expect(page.getByText("已關閉邀請連結")).toBeVisible();

    await openInviteAndJoin(page, link);

    await expect(page.getByText(EXPIRED_MESSAGE)).toBeVisible();
    await expect(page.getByLabel("切換帳本")).not.toContainText("關閉測試群組");
  });
});
