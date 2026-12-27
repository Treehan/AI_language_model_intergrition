import { expect, test } from "@playwright/test";
import { expectBalances, expenseItem, openTab, switchUser } from "./helpers";

test.describe("User Story 8：管理群組支出", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await openTab(page, "支出帳目");
  });

  test("US8-S1 管理者修改支出後重新計算餘額、保留修改紀錄並通知成員", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "修改東大門夜市聚餐" }).click();
    await page.getByLabel("項目名稱").fill("東大門夜市晚餐");
    await page.getByLabel(/金額/).fill("1200");
    await page.getByRole("button", { name: "儲存" }).click();

    const item = expenseItem(page, "東大門夜市晚餐");
    await expect(item).toContainText("NT$ 1,200");
    await expect(item).toContainText("陳小美：400 元");
    await expect(item).toContainText(
      "修改紀錄：原為「東大門夜市聚餐」（900 元）",
    );
    await expectBalances(page, {
      陳小美: "+600 元（應收）",
      林大明: "0 元（已結清）",
      張雅婷: "-600 元（欠款 600 元）",
      王志豪: "0 元（已結清）",
    });

    await switchUser(page, "張雅婷");
    await expect(page.getByLabel("系統最新通知")).toContainText(
      "管理者已修改支出「東大門夜市晚餐」（原為「東大門夜市聚餐」 900 元 → 更新為 1200 元）",
    );
  });

  test("US8-S2 管理者刪除支出後從列表移除、重新計算餘額並通知成員", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "刪除火車票與租車費用" }).click();

    await expect(expenseItem(page, "火車票與租車費用")).toHaveCount(0);
    await expect(expenseItem(page, "東大門夜市聚餐")).toBeVisible();
    await expectBalances(page, {
      陳小美: "+600 元（應收）",
      林大明: "-300 元（欠款 300 元）",
      張雅婷: "-300 元（欠款 300 元）",
      王志豪: "0 元（已結清）",
    });

    await switchUser(page, "張雅婷");
    await expect(page.getByLabel("系統最新通知")).toContainText(
      "管理者已刪除支出「火車票與租車費用」（600 元）",
    );
  });

  test("US8-S3 一般成員看不到修改與刪除按鈕", async ({ page }) => {
    await switchUser(page, "張雅婷");

    const item = expenseItem(page, "東大門夜市聚餐");
    await expect(item).toBeVisible();
    await expect(item.getByRole("button")).toHaveCount(0);
  });

  test("US8-S4 修改金額為 0 時提示修正，保留原本的支出", async ({ page }) => {
    await page.getByRole("button", { name: "修改東大門夜市聚餐" }).click();
    await page.getByLabel(/金額/).fill("0");
    await page.getByRole("button", { name: "儲存" }).click();

    await expect(page.getByText("請輸入大於 0 的金額")).toBeVisible();
    const item = expenseItem(page, "東大門夜市聚餐");
    await expect(item).toContainText("NT$ 900");
    await expect(item).not.toContainText("修改紀錄");
  });
});
