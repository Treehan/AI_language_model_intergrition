/**
 * 帳本與交易 Firestore Repository (lib/ledgers/repository.ts)
 * 專門負責透過 Firebase Client SDK (withConverter<T>) 進行強型別集合存取與遠端 I/O 操作。
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getFirebaseClientDb } from "@/lib/firebase/client";
import {
  ledgerConverter,
  notificationConverter,
  repaymentConverter,
  transactionConverter,
  userProfileConverter,
} from "@/lib/firebase/converters";
import type { Ledger } from "@/types/ledger";
import type { Repayment, Transaction } from "@/types/transaction";

/**
 * Firestore 集合參考（強制套用 withConverter<T>()）
 */
export function getUsersCollection() {
  return collection(getFirebaseClientDb(), "users").withConverter(
    userProfileConverter,
  );
}

export function getLedgersCollection() {
  return collection(getFirebaseClientDb(), "ledgers").withConverter(
    ledgerConverter,
  );
}

export function getTransactionsCollection(ledgerId: string) {
  return collection(
    getFirebaseClientDb(),
    "ledgers",
    ledgerId,
    "transactions",
  ).withConverter(transactionConverter);
}

export function getRepaymentsCollection(ledgerId: string) {
  return collection(
    getFirebaseClientDb(),
    "ledgers",
    ledgerId,
    "repayments",
  ).withConverter(repaymentConverter);
}

export function getNotificationsCollection(ledgerId: string) {
  return collection(
    getFirebaseClientDb(),
    "ledgers",
    ledgerId,
    "notifications",
  ).withConverter(notificationConverter);
}

/**
 * 透過 Firestore 查詢使用者參與的所有帳本
 */
export async function fetchUserLedgersFromFirestore(
  uid: string,
): Promise<Ledger[]> {
  const q = query(
    getLedgersCollection(),
    where("members", "array-contains", uid),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

/**
 * 透過 Firestore 建立或更新帳本
 */
export async function saveLedgerToFirestore(ledger: Ledger): Promise<void> {
  const ref = doc(getLedgersCollection(), ledger.id);
  await setDoc(ref, ledger);
}

/**
 * 透過 Firestore 讀取單一帳本
 */
export async function fetchLedgerByIdFromFirestore(
  ledgerId: string,
): Promise<Ledger | null> {
  const ref = doc(getLedgersCollection(), ledgerId);
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}

/**
 * 透過 Firestore 新增或更新支出交易
 */
export async function saveTransactionToFirestore(
  tx: Transaction,
): Promise<void> {
  const ref = doc(getTransactionsCollection(tx.ledgerId), tx.id);
  await setDoc(ref, tx);
}

/**
 * 透過 Firestore 刪除支出交易
 */
export async function deleteTransactionFromFirestore(
  ledgerId: string,
  txId: string,
): Promise<void> {
  const ref = doc(getTransactionsCollection(ledgerId), txId);
  await deleteDoc(ref);
}

/**
 * 透過 Firestore 儲存還款紀錄
 */
export async function saveRepaymentToFirestore(rep: Repayment): Promise<void> {
  const ref = doc(getRepaymentsCollection(rep.ledgerId), rep.id);
  await setDoc(ref, rep);
}

/**
 * 透過 Firestore 更新還款狀態
 */
export async function confirmRepaymentInFirestore(
  ledgerId: string,
  repaymentId: string,
  confirmedAt: string,
): Promise<void> {
  const ref = doc(getRepaymentsCollection(ledgerId), repaymentId);
  await updateDoc(ref, { status: "confirmed", confirmedAt });
}
