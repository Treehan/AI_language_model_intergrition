/**
 * 帳本服務層統一導出入口 (lib/ledgers/index.ts)
 * 遵循架構分層原則，將模組清晰拆解為：
 * 1. repository.ts：Firestore 集合與遠端 I/O 操作
 * 2. initialData.ts：種子資料與本機 LocalStorage 存取
 * 3. stateReducers.ts：純記憶體狀態 Reducers 與領域業務驗證
 */
export * from "./repository";
export * from "./initialData";
export * from "./stateReducers";
