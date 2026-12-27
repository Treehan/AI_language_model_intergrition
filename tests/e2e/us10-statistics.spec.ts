import { expect, test } from "@playwright/test";
import { openTab } from "./helpers";

test.describe("User Story 10：查看支出統計", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await openTab(page, "支出統計");
  });

  test("US10-S1 依時間範圍顯示圓餅圖、類別比例、群組總支出與個人分攤", async ({
    page,
  }) => {
    const chart = page.getByTestId("expense-pie-chart");
    const total = page.getByTestId("stats-total-group-expense");
    const personal = page.getByTestId("stats-personal-share");
    const food = page.getByTestId("stats-category-餐飲");
    const transport = page.getByTestId("stats-category-交通");

    // 11/15 餐飲 900 元、11/16 交通 600 元都在範圍內
    await page.getByLabel("開始日期").fill("2026-11-15");
    await page.getByLabel("結束日期").fill("2026-11-16");
    await expect(total).toHaveText("NT$ 1,500");
    await expect(personal).toHaveText("NT$ 500");
    await expect(food).toHaveText("餐飲NT$ 90060%");
    await expect(transport).toHaveText("交通NT$ 60040%");
    await expect(chart).toHaveAttribute(
      "style",
      /conic-gradient\(.* 0%.* 60%.* 60%.* 100%\)/,
    );

    // 只選 11/16，餐飲支出應被排除
    await page.getByLabel("開始日期").fill("2026-11-16");
    await expect(total).toHaveText("NT$ 600");
    await expect(personal).toHaveText("NT$ 200");
    await expect(food).toHaveText("餐飲NT$ 00%");
    await expect(transport).toHaveText("交通NT$ 600100%");
  });

  test("US10-S2 開始日期晚於結束日期時提示錯誤並保留原本的統計", async ({
    page,
  }) => {
    await page.getByLabel("結束日期").fill("2026-11-30");
    await page.getByLabel("開始日期").fill("2026-12-01");

    await expect(page.getByText("統計開始日期不可晚於結束日期")).toBeVisible();
    await expect(page.getByTestId("stats-total-group-expense")).toHaveText(
      "NT$ 1,500",
    );
  });

  test("US10-S3 選擇的期間沒有支出時，金額與比例都是 0", async ({ page }) => {
    await page.getByLabel("開始日期").fill("2026-12-01");

    await expect(page.getByTestId("stats-total-group-expense")).toHaveText(
      "NT$ 0",
    );
    await expect(page.getByTestId("stats-personal-share")).toHaveText("NT$ 0");
    await expect(page.getByTestId("stats-category-餐飲")).toHaveText(
      "餐飲NT$ 00%",
    );
    await expect(page.getByTestId("expense-pie-chart")).not.toHaveAttribute(
      "style",
      /conic-gradient/,
    );
  });
});
