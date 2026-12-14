/**
 * Firebase Client SDK 初始化（僅限瀏覽器端與 Client Components 使用）
 * 遵循 ARCHITECTURE.md 第四節：與 Admin SDK 嚴格隔離
 */
import { type FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { type Auth, getAuth } from "firebase/auth";
import {
  type Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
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

/**
 * 取得 Firebase Authentication 實例
 */
export function getFirebaseClientAuth(): Auth {
  return getAuth(getFirebaseClientApp());
}

let firestoreInstance: Firestore | null = null;

/**
 * 取得 Cloud Firestore 實例
 * 瀏覽器端啟用 IndexedDB 離線快取：斷線時寫入先存在本機，關掉分頁也不會遺失，連線後自動同步
 */
export function getFirebaseClientDb(): Firestore {
  if (firestoreInstance) {
    return firestoreInstance;
  }
  const app = getFirebaseClientApp();
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    firestoreInstance = getFirestore(app);
    return firestoreInstance;
  }
  try {
    firestoreInstance = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // 已被其他程式初始化過（例如開發時熱更新），沿用既有實例
    firestoreInstance = getFirestore(app);
  }
  return firestoreInstance;
}
