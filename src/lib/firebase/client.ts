/**
 * Firebase Client SDK 初始化（僅限瀏覽器端與 Client Components 使用）
 * 遵循 ARCHITECTURE.md 第四節：與 Admin SDK 嚴格隔離
 */
import { type FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { type Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  type Firestore,
  getFirestore,
} from "firebase/firestore";

export function isFirebaseEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FIREBASE_ENABLED === "true";
}

/**
 * 取得或初始化 Firebase Client App
 */
export function getFirebaseClientApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
  const missingFields = Object.entries(firebaseConfig)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missingFields.length > 0) {
    throw new Error(
      `Firebase 尚未完成設定，請補齊環境變數：${missingFields.join(", ")}`,
    );
  }
  return initializeApp(firebaseConfig);
}

/** 端對端測試時改連本機 Firebase Emulator，不會碰到正式資料 */
const useEmulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true";
let emulatorAuth: Auth | null = null;
let emulatorDb: Firestore | null = null;

/**
 * 取得 Firebase Authentication 實例
 */
export function getFirebaseClientAuth(): Auth {
  const auth = getAuth(getFirebaseClientApp());
  if (useEmulator && emulatorAuth !== auth) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
    emulatorAuth = auth;
  }
  return auth;
}

/**
 * 取得 Cloud Firestore 實例
 */
export function getFirebaseClientDb(): Firestore {
  const db = getFirestore(getFirebaseClientApp());
  if (useEmulator && emulatorDb !== db) {
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    emulatorDb = db;
  }
  return db;
}
