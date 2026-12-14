import fs from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-shared-ledger-rules-test";

describe("Firestore Security Rules 多人共用帳本與防竄改權限驗證", () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const rulesPath = path.resolve(import.meta.dirname, "../../firestore.rules");
    const rules = fs.readFileSync(rulesPath, "utf8");
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, "ledgers", "ledger-1"), {
        name: "台北聚餐帳本",
        currency: "TWD",
        members: ["owner-uid", "editor-uid", "member-uid", "viewer-uid"],
        roles: {
          "owner-uid": "Owner",
          "editor-uid": "Editor",
          "member-uid": "Member",
          "viewer-uid": "Viewer",
        },
        memberProfiles: {
          "owner-uid": {
            uid: "owner-uid",
            displayName: "管理者",
            email: "owner@example.com",
            joinedAt: "2026-01-01T00:00:00.000Z",
          },
        },
        invite: {
          code: "INVITE123",
          active: true,
          expiresAt: "2099-01-01T00:00:00.000Z",
          expiresAtMs: Date.UTC(2099, 0, 1),
          createdBy: "owner-uid",
        },
      });
    });
  });

  // 與 src/lib/firebase/workspace.ts 的 joinFirebaseLedgerByInvite 寫入形狀一致
  function joinPayload(uid: string, inviteCode: string, role = "Member") {
    return {
      members: arrayUnion(uid),
      joinInviteCode: inviteCode,
      [`roles.${uid}`]: role,
      [`memberProfiles.${uid}`]: {
        uid,
        displayName: "新成員",
        email: `${uid}@example.com`,
        joinedAt: "2026-12-14T00:00:00.000Z",
      },
      updatedAt: "2026-12-14T00:00:00.000Z",
    };
  }

  function joinerDb(uid = "joiner-uid") {
    return testEnv.authenticatedContext(uid).firestore();
  }

  async function setInvite(invite: Record<string, unknown>) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), "ledgers", "ledger-1"), {
        invite,
      });
    });
  }

  describe("透過邀請連結加入帳本", () => {
    it("持有效邀請碼可加入並成為 Member，加入後可讀取帳本", async () => {
      const db = joinerDb();
      await assertSucceeds(
        updateDoc(doc(db, "ledgers", "ledger-1"), joinPayload("joiner-uid", "INVITE123")),
      );
      await assertSucceeds(getDoc(doc(db, "ledgers", "ledger-1")));
    });

    it("拒絕以 Editor 或 Owner 身分加入", async () => {
      const db = joinerDb();
      await assertFails(
        updateDoc(
          doc(db, "ledgers", "ledger-1"),
          joinPayload("joiner-uid", "INVITE123", "Editor"),
        ),
      );
      await assertFails(
        updateDoc(
          doc(db, "ledgers", "ledger-1"),
          joinPayload("joiner-uid", "INVITE123", "Owner"),
        ),
      );
    });

    it("拒絕錯誤或缺少的邀請碼", async () => {
      const db = joinerDb();
      await assertFails(
        updateDoc(doc(db, "ledgers", "ledger-1"), joinPayload("joiner-uid", "WRONG")),
      );
      const { joinInviteCode: _omitted, ...withoutCode } = joinPayload(
        "joiner-uid",
        "INVITE123",
      );
      void _omitted;
      await assertFails(updateDoc(doc(db, "ledgers", "ledger-1"), withoutCode));
    });

    it("拒絕已關閉、已過期或沒有到期時間的邀請", async () => {
      const db = joinerDb();
      const ledgerRef = doc(db, "ledgers", "ledger-1");

      await setInvite({ code: "INVITE123", active: false, expiresAtMs: Date.UTC(2099, 0, 1) });
      await assertFails(updateDoc(ledgerRef, joinPayload("joiner-uid", "INVITE123")));

      await setInvite({ code: "INVITE123", active: true, expiresAtMs: Date.UTC(2020, 0, 1) });
      await assertFails(updateDoc(ledgerRef, joinPayload("joiner-uid", "INVITE123")));

      await setInvite({ code: "INVITE123", active: true });
      await assertFails(updateDoc(ledgerRef, joinPayload("joiner-uid", "INVITE123")));
    });

    it("加入時不可順便竄改他人角色、移除成員或修改邀請設定", async () => {
      const ledgerRef = doc(joinerDb(), "ledgers", "ledger-1");

      await assertFails(
        updateDoc(ledgerRef, {
          ...joinPayload("joiner-uid", "INVITE123"),
          "roles.owner-uid": "Viewer",
        }),
      );
      await assertFails(
        updateDoc(ledgerRef, {
          ...joinPayload("joiner-uid", "INVITE123"),
          members: ["joiner-uid", "owner-uid"],
        }),
      );
      await assertFails(
        updateDoc(ledgerRef, {
          ...joinPayload("joiner-uid", "INVITE123"),
          "invite.active": false,
        }),
      );
      await assertFails(
        updateDoc(ledgerRef, {
          ...joinPayload("joiner-uid", "INVITE123"),
          "memberProfiles.owner-uid.displayName": "被改名",
        }),
      );
    });

    it("既有成員不能再透過邀請把自己升級或改動帳本", async () => {
      const memberDb = testEnv.authenticatedContext("member-uid").firestore();
      await assertFails(
        updateDoc(
          doc(memberDb, "ledgers", "ledger-1"),
          joinPayload("member-uid", "INVITE123"),
        ),
      );
    });
  });

  it("使用者個人檔案（含 email、電話）僅限本人讀取", async () => {
    const aliceDb = testEnv.authenticatedContext("alice-uid").firestore();
    await assertSucceeds(
      setDoc(doc(aliceDb, "users", "alice-uid"), {
        uid: "alice-uid",
        email: "alice@example.com",
        phone: "+886912345678",
      }),
    );
    await assertSucceeds(getDoc(doc(aliceDb, "users", "alice-uid")));

    const bobDb = testEnv.authenticatedContext("bob-uid").firestore();
    await assertFails(getDoc(doc(bobDb, "users", "alice-uid")));
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  it("拒絕未登入或非帳本成員讀取與修改帳本 (Pillar 2)", async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, "ledgers", "ledger-1")));

    const outsiderDb = testEnv.authenticatedContext("outsider-uid").firestore();
    await assertFails(getDoc(doc(outsiderDb, "ledgers", "ledger-1")));
    await assertFails(
      updateDoc(doc(outsiderDb, "ledgers", "ledger-1"), {
        name: "被駭客竄改的帳本",
      }),
    );
  });

  it("允許帳本成員讀取帳本，且僅允許 Owner 修改帳本名稱", async () => {
    const memberDb = testEnv.authenticatedContext("member-uid").firestore();
    await assertSucceeds(getDoc(doc(memberDb, "ledgers", "ledger-1")));
    await assertFails(
      updateDoc(doc(memberDb, "ledgers", "ledger-1"), {
        name: "一般成員嘗試改名",
      }),
    );

    const ownerDb = testEnv.authenticatedContext("owner-uid").firestore();
    await assertSucceeds(
      updateDoc(doc(ownerDb, "ledgers", "ledger-1"), {
        name: "台北週末旅遊帳本",
      }),
    );
  });

  it("防竄改交易 (Tamper-Proof Transactions)：一般成員 (Member) 只能建立自己付款的支出，不能偽造他人為付款人", async () => {
    const memberDb = testEnv.authenticatedContext("member-uid").firestore();

    // 一般成員建立自己付款的正整數交易 -> 允許
    await assertSucceeds(
      setDoc(doc(memberDb, "ledgers", "ledger-1", "transactions", "tx-ok"), {
        title: "午餐",
        amount: 300,
        payerId: "member-uid",
        createdBy: "member-uid",
      }),
    );

    // 一般成員嘗試建立聲稱由 owner-uid 付款的交易 -> 拒絕！
    await assertFails(
      setDoc(doc(memberDb, "ledgers", "ledger-1", "transactions", "tx-spoof"), {
        title: "偽造他人付款",
        amount: 500,
        payerId: "owner-uid",
        createdBy: "member-uid",
      }),
    );

    // 具備 Editor 權限的成員可代其他群組成員建立交易 -> 允許
    const editorDb = testEnv.authenticatedContext("editor-uid").firestore();
    await assertSucceeds(
      setDoc(
        doc(editorDb, "ledgers", "ledger-1", "transactions", "tx-editor"),
        {
          title: "代記門票",
          amount: 1000,
          payerId: "member-uid",
          createdBy: "editor-uid",
        },
      ),
    );

    // Viewer 角色不可新增任何交易 -> 拒絕！
    const viewerDb = testEnv.authenticatedContext("viewer-uid").firestore();
    await assertFails(
      setDoc(
        doc(viewerDb, "ledgers", "ledger-1", "transactions", "tx-viewer"),
        {
          title: "檢視者嘗試新增",
          amount: 100,
          payerId: "viewer-uid",
          createdBy: "viewer-uid",
        },
      ),
    );
  });

  it("強制整數金額驗證 (Pillar 1)：拒絕小於等於 0 或浮點數金額寫入 Firestore", async () => {
    const ownerDb = testEnv.authenticatedContext("owner-uid").firestore();

    await assertFails(
      setDoc(doc(ownerDb, "ledgers", "ledger-1", "transactions", "tx-zero"), {
        title: "零元交易",
        amount: 0,
        payerId: "owner-uid",
        createdBy: "owner-uid",
      }),
    );

    await assertFails(
      setDoc(doc(ownerDb, "ledgers", "ledger-1", "transactions", "tx-float"), {
        title: "浮點數交易",
        amount: 99.95,
        payerId: "owner-uid",
        createdBy: "owner-uid",
      }),
    );
  });

  it("個人帳號刪除權限驗證：僅允許本人刪除自己的帳號檔案，拒絕他人代刪", async () => {
    const aliceDb = testEnv.authenticatedContext("alice-uid").firestore();
    const bobDb = testEnv.authenticatedContext("bob-uid").firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, "users", "alice-uid"), {
        uid: "alice-uid",
        email: "alice@example.com",
        displayName: "陳小美",
      }),
    );

    // 他人嘗試刪除 alice 帳號 -> 拒絕
    await assertFails(deleteDoc(doc(bobDb, "users", "alice-uid")));

    // 本人刪除自己的帳號 -> 允許
    await assertSucceeds(deleteDoc(doc(aliceDb, "users", "alice-uid")));
  });
});
