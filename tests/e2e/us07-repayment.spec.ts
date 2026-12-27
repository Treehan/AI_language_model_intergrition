import { expect, test, type Page } from "@playwright/test";
import {
  expectBalances,
  MEMBERS,
  openTab,
  switchUser,
  type MemberName,
} from "./helpers";

async function submitRepayment(
  page: Page,
  to: MemberName,
  amount: string,
): Promise<void> {
  await page.getByLabel("收款對象").selectOption(MEMBERS[to]);
  await page.getByLabel("還款金額").fill(amount);
  await page.getByRole("button", { name: "確認還款" }).click();
}

test.describe("User Story 7：標記還款", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await switchUser(page, "張雅婷");
    await openTab(page, "結算還款");
  });

  test("US7-S1 標記還款後通知收款人，收款人確認後雙方餘額才更新", async ({
    page,
  }) => {
    await submitRepayment(page, "林大明", "100");
    await expect(page.getByText("待收款人確認", { exact: true })).toBeVisible();
    // 收款人還沒確認前，餘額不變
    await expectBalances(page, {
      陳小美: "+400 元（應收）",
      林大明: "+100 元（應收）",
      張雅婷: "-500 元（欠款 500 元）",
      王志豪: "0 元（已結清）",
    });

    await switchUser(page, "林大明");
    await expect(page.getByLabel("系統最新通知")).toContainText(
      "張雅婷 已標記還款 100 元給 林大明，等待收款人確認",
    );
    await page.getByRole("button", { name: "收款人確認收款" }).click();

    await expect(page.getByText("收款人已確認", { exact: true })).toBeVisible();
    await expectBalances(page, {
      陳小美: "+400 元（應收）",
      林大明: "0 元（已結清）",
      張雅婷: "-400 元（欠款 400 元）",
      王志豪: "0 元（已結清）",
    });
  });

  test("US7-S2 欠款 300 元時輸入 500 元，提示超過目前欠款", async ({
    page,
  }) => {
    // 先還陳小美 100 元，讓欠款從 400 元變成 300 元
    await submitRepayment(page, "陳小美", "100");
    await switchUser(page, "陳小美");
    await page.getByRole("button", { name: "收款人確認收款" }).click();
    await expect(page.getByText("收款人已確認", { exact: true })).toBeVisible();
    await switchUser(page, "張雅婷");

    await submitRepayment(page, "陳小美", "500");

    await expect(
      page.getByText("還款金額超過目前欠款（300 元），請確認金額"),
    ).toBeVisible();
    await expect(page.getByText("待收款人確認", { exact: true })).toHaveCount(0);
  });

  test("US7-S3 還款金額為 0 時提示修正，不產生還款紀錄", async ({ page }) => {
    await submitRepayment(page, "林大明", "0");

    await expect(page.getByText("請輸入大於 0 的整數還款金額")).toBeVisible();
    await expect(page.getByText("待收款人確認", { exact: true })).toHaveCount(0);
  });

  test("US7-S4 不是收款人的成員看不到確認收款按鈕", async ({ page }) => {
    await submitRepayment(page, "林大明", "100");
    await expect(page.getByText("待收款人確認", { exact: true })).toBeVisible();

    for (const name of ["張雅婷", "陳小美"] as const) {
      await switchUser(page, name);
      await expect(page.getByText("待收款人確認", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("button", { name: "收款人確認收款" }),
      ).toHaveCount(0);
    }
  });
});
