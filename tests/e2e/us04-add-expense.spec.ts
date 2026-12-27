import { expect, test } from "@playwright/test";
import { expectBalances, expenseItem, openTab, switchUser } from "./helpers";

test.describe("User Story 4：新增支出", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("US4-S1 新增支出後出現在列表、更新各成員餘額並通知分攤成員", async ({
    page,
  }) => {
    await switchUser(page, "張雅婷");
    await openTab(page, "支出帳目");
    await page.getByLabel("項目名稱").fill("賞鯨船票");
    await page.getByLabel(/金額/).fill("300");
    await page.getByLabel("付款人").selectOption({ label: "張雅婷" });
    await page.getByLabel("日期").fill("2026-11-17");
    await page.getByLabel("類別").selectOption("娛樂");
    await page.getByRole("checkbox", { name: "王志豪" }).uncheck();
    await page.getByRole("button", { name: "儲存" }).click();

    const item = expenseItem(page, "賞鯨船票");
    await expect(item).toContainText("NT$ 300");
    await expect(item).toContainText("日期：2026-11-17");
    await expect(item).toContainText("付款人：張雅婷");
    await expect(item).toContainText("娛樂");

    // 原淨額為 +400／+100／-500／0，張雅婷付款 300 元由三人各分攤 100 元
    await expectBalances(page, {
      陳小美: "+300 元（應收）",
      林大明: "0 元（已結清）",
      張雅婷: "-300 元（欠款 300 元）",
      王志豪: "0 元（已結清）",
    });

    // 有分攤的成員收到通知，沒有分攤的成員不會收到
    const notice = page.getByLabel("系統最新通知");
    await switchUser(page, "林大明");
    await expect(notice).toContainText(
      "新增支出「賞鯨船票」（300 元），您的分攤金額為 100 元",
    );
    await switchUser(page, "王志豪");
    await expect(notice).toHaveCount(0);
  });

  for (const [label, amount] of [
    ["空白", ""],
    ["0", "0"],
    ["負數", "-50"],
  ] as const) {
    test(`US4-S2 金額為${label}時提示修正`, async ({ page }) => {
      await openTab(page, "支出帳目");
      await page.getByLabel("項目名稱").fill("無效支出");
      await page.getByLabel(/金額/).fill(amount);
      await page.getByRole("button", { name: "儲存" }).click();

      await expect(page.getByText("請輸入大於 0 的金額")).toBeVisible();
      await expect(expenseItem(page, "無效支出")).toHaveCount(0);
    });
  }

  test("US4-S2 未選擇分攤成員時提示修正", async ({ page }) => {
    await openTab(page, "支出帳目");
    await page.getByLabel("項目名稱").fill("無效支出");
    await page.getByLabel(/金額/).fill("100");
    for (const name of ["陳小美", "林大明", "張雅婷", "王志豪"]) {
      await page.getByRole("checkbox", { name }).uncheck();
    }
    await page.getByRole("button", { name: "儲存" }).click();

    await expect(page.getByText("請至少選擇一位分攤成員")).toBeVisible();
    await expect(expenseItem(page, "無效支出")).toHaveCount(0);
  });

  test("US4-S3 一般成員不能把付款人設為別人", async ({ page }) => {
    await switchUser(page, "張雅婷");
    await openTab(page, "支出帳目");
    await page.getByLabel("項目名稱").fill("代記支出");
    await page.getByLabel(/金額/).fill("100");
    await page.getByLabel("付款人").selectOption({ label: "林大明" });
    await page.getByRole("button", { name: "儲存" }).click();

    await expect(
      page.getByText("一般成員僅能建立自己付款的支出"),
    ).toBeVisible();
    await expect(expenseItem(page, "代記支出")).toHaveCount(0);
  });
});
