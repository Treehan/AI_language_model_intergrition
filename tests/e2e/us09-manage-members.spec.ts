import { expect, test } from "@playwright/test";
import { MEMBERS, openTab, switchUser } from "./helpers";

test.describe("User Story 9：管理群組成員", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await openTab(page, "群組與成員");
  });

  test("US9-S1 移除已結清成員後，對方看不到群組並收到通知", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "移除王志豪" }).click();

    await expect(
      page.getByTestId(`member-row-${MEMBERS["王志豪"]}`),
    ).toHaveCount(0);
    await expect(page.getByText("群組成員名單（共 3 人）")).toBeVisible();

    await switchUser(page, "王志豪");
    await expect(page.getByLabel("個人通知")).toContainText(
      "成員「王志豪」已由群組管理者移出群組「花蓮三天兩夜旅遊帳本」",
    );
    await expect(page.getByLabel("切換帳本")).not.toContainText(
      "花蓮三天兩夜旅遊帳本",
    );
  });

  for (const [status, name] of [
    ["仍有欠款", "張雅婷"],
    ["仍有待收款", "林大明"],
  ] as const) {
    test(`US9-S2 成員${status}時不能移除`, async ({ page }) => {
      await page.getByRole("button", { name: `移除${name}` }).click();

      await expect(
        page.getByText("此成員尚有未結清款項，請先完成結算"),
      ).toBeVisible();
      await expect(
        page.getByTestId(`member-row-${MEMBERS[name]}`),
      ).toBeVisible();
    });
  }

  test("US9-S3 一般成員看不到移除按鈕", async ({ page }) => {
    await switchUser(page, "張雅婷");

    await expect(
      page.getByTestId(`member-row-${MEMBERS["王志豪"]}`),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^移除/ })).toHaveCount(0);
  });
});
