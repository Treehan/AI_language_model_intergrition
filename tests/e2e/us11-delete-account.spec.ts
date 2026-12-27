import { expect, test } from "@playwright/test";
import { switchUser } from "./helpers";

test.describe("User Story 11：刪除帳號", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("US11-S1 已結清的使用者刪除帳號後登出", async ({ page }) => {
    await switchUser(page, "王志豪");
    await page.getByRole("button", { name: "帳號管理 / 建立帳號" }).click();
    await page.getByRole("button", { name: "刪除帳號" }).click();
    await page.getByRole("button", { name: "確認刪除帳號" }).click();

    await expect(
      page.getByText("已成功刪除帳號「王志豪」並退出相關群組").first(),
    ).toBeVisible();
    await expect(
      page.getByText("請先登入或建立帳號，再使用共用帳本功能。"),
    ).toBeVisible();
    await expect(page.getByTestId("current-user-name")).toHaveCount(0);
  });

  test("US11-S2 有未結清款項時不能刪除帳號", async ({ page }) => {
    await switchUser(page, "張雅婷");
    await page.getByRole("button", { name: "帳號管理 / 建立帳號" }).click();
    await page.getByRole("button", { name: "刪除帳號" }).click();
    await page.getByRole("button", { name: "確認刪除帳號" }).click();

    await expect(
      page
        .getByText(
          "您在「花蓮三天兩夜旅遊帳本」尚有未結清款項，請先完成結算後再刪除帳號",
        )
        .first(),
    ).toBeVisible();
    await expect(page.getByTestId("current-user-name")).toHaveText("張雅婷");
  });

  test("US11-S3 取消刪除後維持登入", async ({ page }) => {
    await switchUser(page, "王志豪");
    await page.getByRole("button", { name: "帳號管理 / 建立帳號" }).click();
    await page.getByRole("button", { name: "刪除帳號" }).click();
    await page.getByRole("button", { name: "取消" }).click();

    await expect(
      page.getByRole("button", { name: "確認刪除帳號" }),
    ).toHaveCount(0);
    await expect(page.getByTestId("current-user-name")).toHaveText("王志豪");
  });
});
