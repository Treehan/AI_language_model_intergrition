/**
 * 個人記帳：Firestore 儲存（/users/{uid}/{accounts|categories|records|budgets|recurring}/{id}）
 * - 所有集合存取皆透過 withConverter（ARCHITECTURE.md 第四節）
 * - 搭配 client.ts 的離線快取：寫入會先進本機佇列，畫面立即更新，連線後自動上傳
 */
import {
  collection,
  doc,
  onSnapshot,
  writeBatch,
  type CollectionReference,
  type DocumentData,
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type SnapshotOptions,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseClientDb } from "@/lib/firebase/client";
import type { PersonalCollectionName, PersonalState } from "@/types/personal";
import {
  toAccount,
  toBudget,
  toCategory,
  toRecord,
  toRecurringRule,
} from "@/lib/personal/normalize";

const COLLECTIONS: readonly PersonalCollectionName[] = [
  "accounts",
  "categories",
  "records",
  "budgets",
  "recurring",
];

/** 移除 id 與 undefined 欄位（Firestore 不接受 undefined） */
function toFirestoreData(model: object): DocumentData {
  const data: DocumentData = {};
  for (const [key, value] of Object.entries(model)) {
    if (key !== "id" && value !== undefined) {
      data[key] = value;
    }
  }
  return data;
}

function makeConverter<T extends { id: string }>(
  toModel: (id: string, data: unknown) => T | null,
): FirestoreDataConverter<T | null> {
  return {
    toFirestore(model) {
      if (!model) {
        throw new Error("不可寫入空白資料");
      }
      return toFirestoreData(model as object);
    },
    fromFirestore(snapshot: QueryDocumentSnapshot, options: SnapshotOptions) {
      return toModel(snapshot.id, snapshot.data(options));
    },
  };
}

const CONVERTERS = {
  accounts: makeConverter(toAccount),
  categories: makeConverter(toCategory),
  records: makeConverter(toRecord),
  budgets: makeConverter(toBudget),
  recurring: makeConverter(toRecurringRule),
} as const;

function personalCollection(
  uid: string,
  name: PersonalCollectionName,
): CollectionReference<{ id: string } | null> {
  return collection(getFirebaseClientDb(), "users", uid, name).withConverter(
    CONVERTERS[name] as FirestoreDataConverter<{ id: string } | null>,
  );
}

export function createPersonalDocumentId(uid: string): string {
  return doc(collection(getFirebaseClientDb(), "users", uid, "records")).id;
}

export interface PersonalSnapshotInfo {
  /** 五個集合都至少收到過一次「來自伺服器」的資料（不是只有本機快取） */
  confirmedByServer: boolean;
  /** 格式不正確而無法顯示的雲端文件數 */
  invalidDocuments: number;
}

export function subscribePersonalFirestore(
  uid: string,
  onState: (state: PersonalState, info: PersonalSnapshotInfo) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const state: PersonalState = {
    accounts: {},
    categories: {},
    records: {},
    budgets: {},
    recurring: {},
  };
  const loaded = new Set<PersonalCollectionName>();
  const serverConfirmed = new Set<PersonalCollectionName>();
  const invalidCounts: Record<PersonalCollectionName, number> = {
    accounts: 0,
    categories: 0,
    records: 0,
    budgets: 0,
    recurring: 0,
  };

  const unsubscribes = COLLECTIONS.map((name) =>
    onSnapshot(
      personalCollection(uid, name),
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Record<string, unknown> = {};
        let invalid = 0;
        for (const entry of snapshot.docs) {
          const model = entry.data();
          if (model) {
            items[entry.id] = model;
          } else {
            invalid += 1;
          }
        }
        (state as unknown as Record<string, Record<string, unknown>>)[name] = items;
        invalidCounts[name] = invalid;
        loaded.add(name);
        if (!snapshot.metadata.fromCache) {
          serverConfirmed.add(name);
        }
        if (loaded.size === COLLECTIONS.length) {
          onState(
            { ...state },
            {
              confirmedByServer: serverConfirmed.size === COLLECTIONS.length,
              invalidDocuments: Object.values(invalidCounts).reduce((sum, count) => sum + count, 0),
            },
          );
        }
      },
      onError,
    ),
  );

  return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}

const MAX_WRITES_PER_BATCH = 450;

/**
 * 比對前後狀態，只寫入有變動的文件。
 * 回傳的 Promise 在伺服器確認後才完成；離線時資料已先存入本機快取，畫面不需等待。
 */
export function commitPersonalFirestore(
  uid: string,
  previous: PersonalState,
  next: PersonalState,
): Promise<void> {
  const db = getFirebaseClientDb();
  const batches = [writeBatch(db)];
  let writesInBatch = 0;
  const nextBatch = () => {
    if (writesInBatch >= MAX_WRITES_PER_BATCH) {
      batches.push(writeBatch(db));
      writesInBatch = 0;
    }
    writesInBatch += 1;
    return batches[batches.length - 1]!;
  };

  for (const name of COLLECTIONS) {
    const target = personalCollection(uid, name);
    const before = previous[name] as Record<string, { id: string }>;
    const after = next[name] as Record<string, { id: string }>;
    for (const [id, value] of Object.entries(after)) {
      if (JSON.stringify(before[id]) !== JSON.stringify(value)) {
        nextBatch().set(doc(target, id), value);
      }
    }
    for (const id of Object.keys(before)) {
      if (!(id in after)) {
        nextBatch().delete(doc(target, id));
      }
    }
  }

  if (writesInBatch === 0 && batches.length === 1) {
    return Promise.resolve();
  }
  return Promise.all(batches.map((batch) => batch.commit())).then(() => undefined);
}
