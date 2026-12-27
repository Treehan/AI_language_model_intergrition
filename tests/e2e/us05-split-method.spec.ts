import { expect, test } from "@playwright/test";
import { expenseItem, openTab } from "./helpers";

test.describe("User Story 5：選擇分帳方式", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await openTab(page, "支出帳目");
    await page.getByLabel("項目名稱").fill("慶功晚餐");
    await page.getByLabel(/金額/).fill("1000");
    await page.getByRole("checkbox", { name: "王志豪" }).uncheck();
  });

  test("US5-S1 1000 元由 3 人平均分攤，零頭自動分配且總和為 1000 元", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "平均分攤" }).click();
    await page.getByRole("button", { name: "儲存" }).click();

    const item = expenseItem(page, "慶功晚餐");
    await expect(item).toContainText("陳小美：334 元");
    await expect(item).toContainText("林大明：333 元");
    await expect(item).toContainText("張雅婷：333 元");
    await expect(item).not.toContainText("王志豪");
  });

  test("US5-S2 指定金額加總與總額不符時顯示兩個金額並拒絕儲存", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "指定金額" }).click();
    await page.getByLabel("陳小美分攤金額").fill("400");
    await page.getByLabel("林大明分攤金額").fill("300");
    await page.getByLabel("張雅婷分攤金額").fill("200");
    await page.getByRole("button", { name: "儲存" }).click();

    await expect(
      page.getByText("分攤金額加總（900 元）與支出總額（1000 元）不符"),
    ).toBeVisible();
    await expect(expenseItem(page, "慶功晚餐")).toHaveCount(0);
  });

  test("US5-S3 指定金額加總相符時，依各自金額儲存", async ({ page }) => {
    await page.getByRole("button", { name: "指定金額" }).click();
    await page.getByLabel("陳小美分攤金額").fill("500");
    await page.getByLabel("林大明分攤金額").fill("300");
    await page.getByLabel("張雅婷分攤金額").fill("200");
    await page.getByRole("button", { name: "儲存" }).click();

    const item = expenseItem(page, "慶功晚餐");
    await expect(item).toContainText("陳小美：500 元");
    await expect(item).toContainText("林大明：300 元");
    await expect(item).toContainText("張雅婷：200 元");
  });

  test("US5-S4 指定金額有負數時，即使加總相符也拒絕儲存", async ({ page }) => {
    await page.getByRole("button", { name: "指定金額" }).click();
    await page.getByLabel("陳小美分攤金額").fill("1100");
    await page.getByLabel("林大明分攤金額").fill("-100");
    await page.getByLabel("張雅婷分攤金額").fill("0");
    await page.getByRole("button", { name: "儲存" }).click();

    await expect(
      page.getByText("指定分攤金額必須為大於或等於 0 的整數"),
    ).toBeVisible();
    await expect(expenseItem(page, "慶功晚餐")).toHaveCount(0);
  });
});
