/**
 * 個人記帳：本機 (localStorage) 儲存
 * 可靠性原則：資料損壞時「絕不」自動覆蓋，先回報給畫面，由使用者決定是否另存後重來
 */
import type { PersonalState } from "@/types/personal";
import { normalizePersonalState } from "@/lib/personal/normalize";

const KEY_PREFIX = "personal-finance:v1:";

function storageKey(uid: string): string {
  return `${KEY_PREFIX}${uid}`;
}

export type LocalLoadResult =
  | { status: "ok"; state: PersonalState }
  | { status: "missing" }
  | { status: "corrupt" };

export function loadLocalPersonalState(uid: string): LocalLoadResult {
  const raw = window.localStorage.getItem(storageKey(uid));
  if (raw === null) {
    return { status: "missing" };
  }
  try {
    const state = normalizePersonalState(JSON.parse(raw));
    return state ? { status: "ok", state } : { status: "corrupt" };
  } catch {
    return { status: "corrupt" };
  }
}

export function saveLocalPersonalState(uid: string, state: PersonalState): void {
  try {
    window.localStorage.setItem(storageKey(uid), JSON.stringify(state));
  } catch {
    throw new Error("無法儲存到瀏覽器，可能是儲存空間已滿或處於私密瀏覽模式");
  }
}

/** 把損壞的原始資料另存一份備份鍵，再清除主資料，讓使用者能重新開始 */
export function quarantineCorruptLocalData(uid: string, nowIso: string): string {
  const raw = window.localStorage.getItem(storageKey(uid)) ?? "";
  const backupKey = `${storageKey(uid)}:corrupt:${nowIso}`;
  window.localStorage.setItem(backupKey, raw);
  window.localStorage.removeItem(storageKey(uid));
  return backupKey;
}
