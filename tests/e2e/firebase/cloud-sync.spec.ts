import {
  type Browser,
  expect,
  type Page,
  type PlaywrightWorkerArgs,
  test,
} from "@playwright/test";
import { createGroup, expenseItem, openTab } from "../helpers";

const PASSWORD = "password123";
const EXPIRED_MESSAGE = "此邀請連結已失效，請向群組管理者索取新連結";

function uniqueEmail(): string {
  return `e2e-${crypto.randomUUID()}@example.com`;
}

async function register(
  page: Page,
  displayName: string,
  email = uniqueEmail(),
): Promise<void> {
  const form = page.locator("form").filter({ has: page.getByLabel("暱稱") });
  await form.getByLabel("電子郵件").fill(email);
  await form.getByLabel("密碼").fill(PASSWORD);
  await form.getByLabel("暱稱").fill(displayName);
  await form.getByRole("button", { name: "建立帳號", exact: true }).click();
}

/** 每位使用者使用獨立的瀏覽器環境，等同兩台不同的裝置 */
async function newUser(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("console", (m) => console.log(name, m.type(), m.text())); // TEMP
  await page.goto("/");
  await register(page, name);
  await expect(page.getByTestId("current-user-name")).toHaveText(name);
  return page;
}

async function createCloudGroup(page: Page, name: string): Promise<string> {
  // 尚未加入任何帳本時沒有功能導覽，畫面會直接顯示建立群組表單
  await page.getByLabel("群組名稱").fill(name);
  await page.getByRole("button", { name: "建立群組" }).click();
  await expect(page.getByTestId("active-ledger-title")).toHaveText(name);
  await openTab(page, "群組與成員");
  return page.getByTestId("ledger-invite-link").innerText();
}

async function join(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.getByRole("button", { name: "加入群組" }).click();
}

async function addExpense(
  page: Page,
  title: string,
  amount: string,
): Promise<void> {
  await openTab(page, "支出帳目");
  await page.getByLabel("項目名稱").fill(title);
  await page.getByLabel(/金額/).fill(amount);
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(expenseItem(page, title)).toBeVisible();
}

function balance(page: Page, name: string) {
  return page
    .locator('[data-testid^="settlement-balance-"]')
    .filter({ hasText: name });
}

/** 小美（管理者）建立群組，阿明透過邀請連結加入 */
async function setupGroup(browser: Browser) {
  const owner = await newUser(browser, "小美");
  const member = await newUser(browser, "阿明");
  const link = await createCloudGroup(owner, "雲端旅遊帳本");
  await join(member, link);
  await expect(member.getByTestId("active-ledger-title")).toHaveText(
    "雲端旅遊帳本",
  );
  await expect(owner.getByText("群組成員名單（共 2 人）")).toBeVisible();
  return { owner, member, link };
}

/** 以 Emulator 管理者權限把邀請到期日改成過去 */
async function expireInvite(
  playwright: PlaywrightWorkerArgs["playwright"],
  link: string,
): Promise<void> {
  const ledgerId = new URL(link).searchParams.get("ledger");
  const api = await playwright.request.newContext();
  const response = await api.patch(
    `http://127.0.0.1:8080/v1/projects/demo-shared-ledger-e2e/databases/(default)/documents/ledgers/${ledgerId}?updateMask.fieldPaths=invite.expiresAt`,
    {
      headers: { Authorization: "Bearer owner" },
      data: {
        fields: {
          invite: {
            mapValue: {
              fields: {
                expiresAt: { stringValue: "2020-01-01T00:00:00.000Z" },
              },
            },
          },
        },
      },
    },
  );
  expect(response.ok()).toBe(true);
  await api.dispose();
}

test.describe("Firebase 端到端資料流（Emulator）", () => {
  test("US1-S1 註冊後立即登入，重新整理後仍保持登入與暱稱", async ({
    browser,
  }) => {
    const page = await newUser(browser, "小美");
    await page.reload();
    await expect(page.getByTestId("current-user-name")).toHaveText("小美");
  });

  test("US1-S2 電子郵件已註冊時，Firebase 拒絕重複建立", async ({
    browser,
    page,
  }) => {
    const email = uniqueEmail();
    const first = await (await browser.newContext()).newPage();
    await first.goto("/");
    await register(first, "小美", email);
    await expect(first.getByTestId("current-user-name")).toHaveText("小美");

    await page.goto("/");
    await register(page, "冒用者", email);
    await expect(
      page.getByText("此帳號已存在，請直接登入").first(),
    ).toBeVisible();
    await expect(page.getByTestId("current-user-name")).toHaveCount(0);
  });

  test("US2-S1 建立的群組存入 Firestore，重新整理後仍存在", async ({
    browser,
  }) => {
    const page = await newUser(browser, "小美");
    await createCloudGroup(page, "第一個群組");
    await createGroup(page, "第二個群組");
    await page.reload();

    await expect(page.getByLabel("切換帳本")).toContainText("第一個群組");
    await expect(page.getByLabel("切換帳本")).toContainText("第二個群組");
  });

  test("US3-S1 另一台裝置透過邀請連結加入後，看得到既有帳目", async ({
    browser,
  }) => {
    const owner = await newUser(browser, "小美");
    const member = await newUser(browser, "阿明");
    const link = await createCloudGroup(owner, "雲端旅遊帳本");
    await addExpense(owner, "機場接送", "600");

    await join(member, link);
    await expect(member.getByTestId("active-ledger-title")).toHaveText(
      "雲端旅遊帳本",
    );
    await expect(
      member.locator('[data-testid^="member-row-"]').filter({ hasText: "阿明" }),
    ).toContainText("一般成員");
    await openTab(member, "支出帳目");
    await expect(expenseItem(member, "機場接送")).toContainText("NT$ 600");
  });

  test("US3-S2 邀請連結過期後，安全規則拒絕加入", async ({
    browser,
    playwright,
  }) => {
    const owner = await newUser(browser, "小美");
    const member = await newUser(browser, "阿明");
    const link = await createCloudGroup(owner, "過期群組");
    await expireInvite(playwright, link);

    await join(member, link);
    await expect(member.getByText(EXPIRED_MESSAGE).first()).toBeVisible();
    await expect(owner.getByText("群組成員名單（共 1 人）")).toBeVisible();
  });

  test("US3-S3 管理者關閉連結後，安全規則拒絕加入", async ({ browser }) => {
    const owner = await newUser(browser, "小美");
    const member = await newUser(browser, "阿明");
    const link = await createCloudGroup(owner, "關閉群組");
    await owner.getByRole("button", { name: "關閉邀請連結" }).click();
    await expect(owner.getByText("已關閉邀請連結").first()).toBeVisible();

    await join(member, link);
    await expect(member.getByText(EXPIRED_MESSAGE).first()).toBeVisible();
    await expect(owner.getByText("群組成員名單（共 1 人）")).toBeVisible();
  });

  test("US4-S1 新增支出後，另一台裝置即時看到帳目、餘額與通知", async ({
    browser,
  }) => {
    const { owner, member } = await setupGroup(browser);
    await openTab(member, "結算還款");
    await addExpense(owner, "海鮮晚餐", "1000");

    // 阿明沒有重新整理頁面
    await expect(balance(member, "小美")).toContainText("+500 元");
    await expect(balance(member, "阿明")).toContainText("-500 元");
    await expect(member.getByLabel("系統最新通知")).toContainText(
      "新增支出「海鮮晚餐」（1000 元），您的分攤金額為 500 元",
    );
  });

  test("US7-S1 收款人在自己的裝置確認後，雙方餘額同步更新", async ({
    browser,
  }) => {
    const { owner, member } = await setupGroup(browser);
    await addExpense(owner, "海鮮晚餐", "1000");
    await openTab(owner, "結算還款");
    await openTab(member, "結算還款");
    await expect(balance(member, "阿明")).toContainText("-500 元");

    await member.getByLabel("還款金額").fill("500");
    await member.getByRole("button", { name: "確認還款" }).click();
    await expect(owner.getByLabel("系統最新通知")).toContainText(
      "阿明 已標記還款 500 元給 小美",
    );
    await expect(balance(owner, "阿明")).toContainText("-500 元");
    await owner.getByRole("button", { name: "收款人確認收款" }).click();

    for (const page of [owner, member]) {
      await expect(balance(page, "小美")).toContainText("0 元（已結清）");
      await expect(balance(page, "阿明")).toContainText("0 元（已結清）");
    }
  });

  test("US8-S2 管理者刪除支出後，另一台裝置的帳目同步消失", async ({
    browser,
  }) => {
    const { owner, member } = await setupGroup(browser);
    await addExpense(owner, "重複輸入的支出", "300");
    await openTab(member, "支出帳目");
    await expect(expenseItem(member, "重複輸入的支出")).toBeVisible();

    await owner.getByRole("button", { name: "刪除重複輸入的支出" }).click();

    await expect(expenseItem(member, "重複輸入的支出")).toHaveCount(0);
    await openTab(member, "結算還款");
    await expect(balance(member, "阿明")).toContainText("0 元（已結清）");
  });

  test("US9-S1 成員被移除後，看不到群組並收到通知", async ({ browser }) => {
    const { owner, member } = await setupGroup(browser);
    await owner.getByRole("button", { name: "移除阿明" }).click();
    await expect(owner.getByText("群組成員名單（共 1 人）")).toBeVisible();

    await expect(member.getByLabel("個人通知")).toContainText(
      "成員「阿明」已由群組管理者移出群組「雲端旅遊帳本」",
    );
    await expect(member.getByText("尚未加入帳本")).toBeVisible();
  });
});
