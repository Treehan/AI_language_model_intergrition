import { beforeEach, describe, expect, it } from "vitest";
import {
  getAuthErrorMessage,
  loginEmailAccount,
  registerEmailAccount,
  subscribeToAuthState,
  switchTestAuthUser,
  validateEmailOnly,
} from "../../src/lib/firebase/auth";

describe("Firebase Authentication boundary", () => {
  beforeEach(() => {
    switchTestAuthUser("user-owner-1");
  });

  it("US1-S1 註冊後立即登入，且不儲存密碼", async () => {
    let activeUid = "";
    const unsubscribe = subscribeToAuthState((profile) => {
      activeUid = profile?.uid ?? "";
    });

    await registerEmailAccount({
      email: `member-${crypto.randomUUID()}@example.com`,
      password: "secret-password",
      displayName: "新會員",
    });

    expect(activeUid).toMatch(/^test-/);
    expect(localStorage.getItem("tw_split_ledger_app_state_v1")).toBeNull();
    unsubscribe();
  });

  it("US1-S2 重複的電子郵件會被拒絕，並轉換 Firebase 錯誤訊息", async () => {
    await expect(
      registerEmailAccount({
        email: "ALICE@example.com",
        password: "secret-password",
        displayName: "重複會員",
      }),
    ).rejects.toThrow("此帳號已存在，請直接登入");

    await expect(
      loginEmailAccount({
        email: "alice@example.com",
        password: "password123",
      }),
    ).resolves.toBeUndefined();
    expect(
      getAuthErrorMessage({ code: "auth/operation-not-allowed" }),
    ).toBe("Firebase 尚未啟用此登入方式，請聯絡管理者");
    expect(getAuthErrorMessage(new Error("Firebase 尚未完成設定"))).toBe(
      "Firebase 尚未完成設定",
    );
  });

  it("US1-S3 註冊與登入都拒絕手機號碼與無效的電子郵件", async () => {
    expect(() => validateEmailOnly("0912345678")).toThrow(
      "僅支援電子郵件，不支援使用手機號碼登入或註冊",
    );
    expect(() => validateEmailOnly("+886912345678")).toThrow(
      "僅支援電子郵件，不支援使用手機號碼登入或註冊",
    );
    expect(() => validateEmailOnly("not-an-email")).toThrow(
      "請輸入有效的電子郵件地址",
    );

    await expect(
      registerEmailAccount({
        email: "0912345678",
        password: "secret-password",
        displayName: "手機用戶",
      }),
    ).rejects.toThrow("僅支援電子郵件，不支援使用手機號碼登入或註冊");

    await expect(
      loginEmailAccount({
        email: "0912345678",
        password: "secret-password",
      }),
    ).rejects.toThrow("僅支援電子郵件，不支援使用手機號碼登入或註冊");
  });
});
