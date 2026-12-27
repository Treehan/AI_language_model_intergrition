import {
  collection,
  collectionGroup,
  doc,
  arrayUnion,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type Query,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import {
  getLedgersCollection,
  getNotificationsCollection,
  getRepaymentsCollection,
  getTransactionsCollection,
  getUsersCollection,
  type AppDatabaseState,
} from "@/lib/ledgers";
import { getFirebaseClientDb } from "@/lib/firebase/client";
import { notificationConverter } from "@/lib/firebase/converters";
import type {
  Ledger,
  LedgerNotification,
  UserProfile,
} from "@/types/ledger";
import type { Repayment, Transaction } from "@/types/transaction";

function syncCollection<T>(
  batch: ReturnType<typeof writeBatch>,
  target: CollectionReference<T>,
  previous: Record<string, T>,
  next: Record<string, T>,
): number {
  let writes = 0;
  for (const [id, value] of Object.entries(next)) {
    if (JSON.stringify(previous[id]) === JSON.stringify(value)) {
      continue;
    }
    batch.set(doc(target, id), value);
    writes += 1;
  }
  for (const id of Object.keys(previous)) {
    if (id in next) {
      continue;
    }
    batch.delete(doc(target, id));
    writes += 1;
  }
  return writes;
}

function indexById<T extends { id: string }>(items: T[]): Record<string, T> {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

const MAX_PERMISSION_RETRIES = 5;
const RETRY_DELAY_MS = 500;

/**
 * 訂閱查詢，權限被拒時自動重新訂閱。
 * Firestore 的監聽一旦被拒就會永久停止，但以下兩種情況只是暫時的：
 * - 剛建立群組時，監聽比群組寫入伺服器更早送達
 * - 成員被移除時，舊的監聽失效，由 onDenied 通知呼叫端重新查詢群組清單
 */
function subscribeWithRetry<T>(
  target: Query<T>,
  onNext: (snapshot: QuerySnapshot<T>) => void,
  onError: (error: Error) => void,
  onDenied?: () => void,
): Unsubscribe {
  let failures = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: Unsubscribe = () => {};

  const start = () => {
    unsubscribe = onSnapshot(
      target,
      (snapshot) => {
        // 本機快取的結果不代表伺服器已允許讀取
        if (!snapshot.metadata.fromCache) {
          failures = 0;
        }
        onNext(snapshot);
      },
      (error) => {
        if (
          error.code !== "permission-denied" ||
          failures >= MAX_PERMISSION_RETRIES
        ) {
          onError(error);
          return;
        }
        failures += 1;
        onDenied?.();
        retryTimer = setTimeout(start, RETRY_DELAY_MS * failures);
      },
    );
  };
  start();

  return () => {
    clearTimeout(retryTimer);
    unsubscribe();
  };
}

export async function persistAppStateChanges(
  previous: AppDatabaseState,
  next: AppDatabaseState,
): Promise<void> {
  const batch = writeBatch(getFirebaseClientDb());
  let writes = syncCollection<UserProfile>(
    batch,
    getUsersCollection(),
    previous.users,
    next.users,
  );
  writes += syncCollection<Ledger>(
    batch,
    getLedgersCollection(),
    previous.ledgers,
    next.ledgers,
  );

  const ledgerIds = new Set([
    ...Object.keys(previous.transactions),
    ...Object.keys(next.transactions),
  ]);
  for (const ledgerId of ledgerIds) {
    writes += syncCollection<Transaction>(
      batch,
      getTransactionsCollection(ledgerId),
      indexById(previous.transactions[ledgerId] ?? []),
      indexById(next.transactions[ledgerId] ?? []),
    );
  }

  const repaymentLedgerIds = new Set([
    ...Object.keys(previous.repayments),
    ...Object.keys(next.repayments),
  ]);
  for (const ledgerId of repaymentLedgerIds) {
    writes += syncCollection<Repayment>(
      batch,
      getRepaymentsCollection(ledgerId),
      indexById(previous.repayments[ledgerId] ?? []),
      indexById(next.repayments[ledgerId] ?? []),
    );
  }

  const notificationLedgerIds = new Set([
    ...previous.notifications.map((notification) => notification.ledgerId),
    ...next.notifications.map((notification) => notification.ledgerId),
  ]);
  for (const ledgerId of notificationLedgerIds) {
    writes += syncCollection<LedgerNotification>(
      batch,
      getNotificationsCollection(ledgerId),
      indexById(
        previous.notifications.filter(
          (notification) => notification.ledgerId === ledgerId,
        ),
      ),
      indexById(
        next.notifications.filter(
          (notification) => notification.ledgerId === ledgerId,
        ),
      ),
    );
  }

  if (writes > 0) {
    await batch.commit();
  }
}

export function createFirebaseDocumentId(collectionName: string): string {
  return doc(collection(getFirebaseClientDb(), collectionName)).id;
}

export async function joinFirebaseLedgerByInvite(params: {
  ledgerId: string;
  uid: string;
  displayName: string;
  email: string;
}): Promise<void> {
  await updateDoc(doc(getFirebaseClientDb(), "ledgers", params.ledgerId), {
    members: arrayUnion(params.uid),
    [`roles.${params.uid}`]: "Member",
    [`memberProfiles.${params.uid}`]: {
      uid: params.uid,
      displayName: params.displayName,
      email: params.email,
      joinedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  });
}

export async function getOrCreateFirebaseUserProfile(
  profile: Omit<UserProfile, "createdAt">,
): Promise<UserProfile> {
  const profileReference = doc(getUsersCollection(), profile.uid);
  const existing = await getDoc(profileReference);
  if (existing.exists()) {
    return existing.data();
  }

  const newProfile: UserProfile = {
    ...profile,
    createdAt: new Date().toISOString(),
  };
  await setDoc(profileReference, newProfile);
  return newProfile;
}

export function subscribeToFirebaseWorkspace(
  uid: string,
  profile: UserProfile,
  onChange: (state: AppDatabaseState) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  let currentProfile = profile;
  let ledgers: Record<string, Ledger> = {};
  const transactions: Record<string, Transaction[]> = {};
  const repayments: Record<string, Repayment[]> = {};
  const notifications: Record<string, LedgerNotification[]> = {};
  let personalNotifications: LedgerNotification[] = [];
  const ledgerSubscriptions = new Map<string, Unsubscribe[]>();

  const emit = () => {
    onChange({
      users: { [uid]: currentProfile },
      currentUserUid: uid,
      ledgers,
      // 複製成新物件，React 才會發現內容已更新並重新計算餘額
      transactions: { ...transactions },
      repayments: { ...repayments },
      notifications: [
        ...Object.values(notifications).flat(),
        // 已離開的群組讀不到通知子集合，只能從寄給本人的通知補上
        ...personalNotifications.filter((item) => !(item.ledgerId in ledgers)),
      ],
    });
  };

  let ledgerSubscription: Unsubscribe = () => {};
  let personalNotificationSubscription: Unsubscribe = () => {};

  /** 群組內容被拒絕讀取時，可能是已被移出群組，重新查詢清單與個人通知 */
  const resync = () => {
    ledgerSubscription();
    ledgerSubscription = subscribeToLedgers();
    personalNotificationSubscription();
    personalNotificationSubscription = subscribeToPersonalNotifications();
  };

  const profileSubscription = onSnapshot(
    doc(getUsersCollection(), uid),
    (snapshot) => {
      if (snapshot.exists()) {
        currentProfile = snapshot.data();
        emit();
      }
    },
    onError,
  );

  const subscribeToLedgers = () => subscribeWithRetry(
    query(getLedgersCollection(), where("members", "array-contains", uid)),
    (snapshot) => {
      // 重新查詢時會先收到空的本機快取，略過以免畫面閃成「尚未加入帳本」
      if (snapshot.metadata.fromCache && snapshot.empty) {
        return;
      }
      ledgers = Object.fromEntries(
        snapshot.docs.map((ledgerDocument) => [
          ledgerDocument.id,
          ledgerDocument.data(),
        ]),
      );

      for (const [ledgerId, subscriptions] of ledgerSubscriptions) {
        if (ledgerId in ledgers) {
          continue;
        }
        subscriptions.forEach((unsubscribe) => unsubscribe());
        ledgerSubscriptions.delete(ledgerId);
        delete transactions[ledgerId];
        delete repayments[ledgerId];
        delete notifications[ledgerId];
      }

      for (const ledgerId of Object.keys(ledgers)) {
        if (ledgerSubscriptions.has(ledgerId)) {
          continue;
        }
        const subscriptions = [
          subscribeWithRetry(
            getTransactionsCollection(ledgerId),
            (collectionSnapshot) => {
              if (!(ledgerId in ledgers)) {
                return;
              }
              transactions[ledgerId] = collectionSnapshot.docs.map((entry) =>
                entry.data(),
              );
              emit();
            },
            onError,
            resync,
          ),
          subscribeWithRetry(
            getRepaymentsCollection(ledgerId),
            (collectionSnapshot) => {
              if (!(ledgerId in ledgers)) {
                return;
              }
              repayments[ledgerId] = collectionSnapshot.docs.map((entry) =>
                entry.data(),
              );
              emit();
            },
            onError,
            resync,
          ),
          subscribeWithRetry(
            getNotificationsCollection(ledgerId),
            (collectionSnapshot) => {
              if (!(ledgerId in ledgers)) {
                return;
              }
              notifications[ledgerId] = collectionSnapshot.docs.map((entry) =>
                entry.data(),
              );
              emit();
            },
            onError,
            resync,
          ),
        ];
        ledgerSubscriptions.set(ledgerId, subscriptions);
      }
      emit();
    },
    onError,
  );

  const subscribeToPersonalNotifications = () => subscribeWithRetry(
    query(
      collectionGroup(getFirebaseClientDb(), "notifications").withConverter(
        notificationConverter,
      ),
      where("recipientUid", "==", uid),
    ),
    (snapshot) => {
      personalNotifications = snapshot.docs.map((entry) => entry.data());
      emit();
    },
    // 索引尚未部署時只少了移除通知，不應讓整個帳本無法使用
    (error) => console.warn("無法讀取個人通知", error),
  );

  ledgerSubscription = subscribeToLedgers();
  personalNotificationSubscription = subscribeToPersonalNotifications();

  return () => {
    profileSubscription();
    personalNotificationSubscription();
    ledgerSubscription();
    for (const subscriptions of ledgerSubscriptions.values()) {
      subscriptions.forEach((unsubscribe) => unsubscribe());
    }
  };
}
