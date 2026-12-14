"use client";

/**
 * 個人記帳資料來源 Hook：依模式切換 localStorage 或 Firestore，對畫面提供同一套介面
 */
import * as React from "react";
import type { PersonalState } from "@/types/personal";
import {
  createDefaultPersonalState,
  createEmptyPersonalState,
  type OpContext,
} from "@/lib/personal/core";
import { toLocalDateString } from "@/lib/personal/dates";
import {
  loadLocalPersonalState,
  quarantineCorruptLocalData,
  saveLocalPersonalState,
} from "@/lib/personal/local";
import {
  commitPersonalFirestore,
  createPersonalDocumentId,
  subscribePersonalFirestore,
} from "@/lib/personal/firestore";
import { getAuthErrorMessage } from "@/lib/firebase/auth";

export type PersonalStoreStatus = "loading" | "ready" | "corrupt";

function describeStorageError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  switch (code) {
    case "permission-denied":
      return "沒有寫入權限，請確認 Firebase 已部署最新的安全規則";
    case "unavailable":
      return "目前無法連線到伺服器，恢復連線後會自動重試";
    case "resource-exhausted":
      return "已超過 Firebase 用量上限，請稍後再試";
    default:
      return getAuthErrorMessage(error);
  }
}

export interface PersonalStore {
  status: PersonalStoreStatus;
  state: PersonalState;
  /** 尚未被伺服器確認的寫入數（僅 Firebase 模式；離線時會累積） */
  pendingWrites: number;
  /** 雲端有格式不正確、無法顯示的資料筆數 */
  invalidDocuments: number;
  storageError: string | null;
  clearStorageError: () => void;
  /** 寫入新狀態；回傳 false 代表本機儲存失敗、畫面未更新 */
  apply: (next: PersonalState) => boolean;
  makeContext: () => OpContext;
  /** 本機資料損壞時：另存備份後重新開始 */
  resetCorruptData: () => string | null;
}

export function usePersonalStore(uid: string, firebaseMode: boolean): PersonalStore {
  const [status, setStatus] = React.useState<PersonalStoreStatus>("loading");
  const [state, setState] = React.useState<PersonalState>(createEmptyPersonalState);
  const [pendingWrites, setPendingWrites] = React.useState(0);
  const [invalidDocuments, setInvalidDocuments] = React.useState(0);
  const [storageError, setStorageError] = React.useState<string | null>(null);
  const stateRef = React.useRef(state);

  const replaceState = React.useCallback((next: PersonalState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const commitToFirestore = React.useCallback(
    (previous: PersonalState, next: PersonalState) => {
      setPendingWrites((count) => count + 1);
      commitPersonalFirestore(uid, previous, next)
        .catch((error: unknown) => {
          setStorageError(`雲端儲存失敗，畫面已還原為雲端上的資料：${describeStorageError(error)}`);
        })
        .finally(() => setPendingWrites((count) => Math.max(0, count - 1)));
    },
    [uid],
  );

  React.useEffect(() => {
    if (firebaseMode) {
      let seeded = false;
      const unsubscribe = subscribePersonalFirestore(
        uid,
        (next, info) => {
          setInvalidDocuments(info.invalidDocuments);
          const isEmpty =
            Object.keys(next.accounts).length === 0 &&
            Object.keys(next.categories).length === 0;
          if (isEmpty && !info.confirmedByServer) {
            // 本機快取是空的，可能只是還沒連上伺服器：先等伺服器回覆，避免誤判為新使用者
            return;
          }
          if (isEmpty) {
            if (!seeded) {
              seeded = true;
              const defaults = createDefaultPersonalState(new Date().toISOString());
              replaceState(defaults);
              commitToFirestore(next, defaults);
              setStatus("ready");
            }
            return;
          }
          replaceState(next);
          setStatus("ready");
        },
        (error) => setStorageError(`讀取雲端資料失敗：${describeStorageError(error)}`),
      );
      return unsubscribe;
    }

    queueMicrotask(() => {
      const loaded = loadLocalPersonalState(uid);
      if (loaded.status === "corrupt") {
        setStatus("corrupt");
        return;
      }
      const initial =
        loaded.status === "ok"
          ? loaded.state
          : createDefaultPersonalState(new Date().toISOString());
      if (loaded.status === "missing") {
        try {
          saveLocalPersonalState(uid, initial);
        } catch (error) {
          setStorageError(getAuthErrorMessage(error));
        }
      }
      replaceState(initial);
      setStatus("ready");
    });
    return undefined;
  }, [uid, firebaseMode, replaceState, commitToFirestore]);

  const apply = React.useCallback(
    (next: PersonalState): boolean => {
      const previous = stateRef.current;
      if (firebaseMode) {
        replaceState(next);
        commitToFirestore(previous, next);
        return true;
      }
      try {
        saveLocalPersonalState(uid, next);
      } catch (error) {
        setStorageError(getAuthErrorMessage(error));
        return false;
      }
      replaceState(next);
      return true;
    },
    [firebaseMode, uid, replaceState, commitToFirestore],
  );

  const makeContext = React.useCallback(
    (): OpContext => ({
      nowIso: new Date().toISOString(),
      today: toLocalDateString(new Date()),
      newId: () =>
        firebaseMode ? createPersonalDocumentId(uid) : crypto.randomUUID(),
    }),
    [firebaseMode, uid],
  );

  const resetCorruptData = React.useCallback((): string | null => {
    try {
      const backupKey = quarantineCorruptLocalData(uid, new Date().toISOString());
      const fresh = createDefaultPersonalState(new Date().toISOString());
      saveLocalPersonalState(uid, fresh);
      replaceState(fresh);
      setStatus("ready");
      return backupKey;
    } catch (error) {
      setStorageError(getAuthErrorMessage(error));
      return null;
    }
  }, [uid, replaceState]);

  return {
    status,
    state,
    pendingWrites,
    invalidDocuments,
    storageError,
    clearStorageError: () => setStorageError(null),
    apply,
    makeContext,
    resetCorruptData,
  };
}
