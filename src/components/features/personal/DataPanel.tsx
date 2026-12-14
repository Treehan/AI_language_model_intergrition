"use client";

/**
 * 資料管理：匯出 CSV、下載備份、從備份還原（純顯示元件）
 */
import * as React from "react";
import { AlertTriangle, Download, FileSpreadsheet, FolderOpen, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MAX_BACKUP_BYTES,
  type BackupCounts,
  type ParsedBackup,
} from "@/lib/personal/backup";
import type { PersonalState } from "@/types/personal";

export interface DataPanelProps {
  firebaseMode: boolean;
  counts: BackupCounts;
  lastBackupAt: string | null;
  /** 現在時間（毫秒），用來判斷備份是否太久沒做 */
  nowMs: number;
  onExportCsv: () => void;
  onExportBackup: () => void;
  onParseBackup: (text: string) => ParsedBackup;
  /** 回傳錯誤訊息或 null */
  onRestore: (state: PersonalState) => string | null;
}

const COUNT_ROWS: { key: keyof BackupCounts; label: string }[] = [
  { key: "records", label: "收支紀錄" },
  { key: "accounts", label: "帳戶" },
  { key: "categories", label: "分類" },
  { key: "budgets", label: "預算" },
  { key: "recurring", label: "週期性收支" },
];

const STALE_BACKUP_DAYS = 30;

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("zh-TW", { dateStyle: "medium", timeStyle: "short", hour12: false });
}

export function DataPanel({
  firebaseMode,
  counts,
  lastBackupAt,
  nowMs,
  onExportCsv,
  onExportBackup,
  onParseBackup,
  onRestore,
}: DataPanelProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [preview, setPreview] = React.useState<Extract<ParsedBackup, { ok: true }> | null>(null);
  const [fileName, setFileName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [reading, setReading] = React.useState(false);
  // 連續選兩個檔案時，只採用最後一次選擇的結果
  const readToken = React.useRef(0);

  const daysSinceBackup = lastBackupAt
    ? Math.floor((nowMs - Date.parse(lastBackupAt)) / 86_400_000)
    : null;
  const backupIsStale = daysSinceBackup === null || daysSinceBackup >= STALE_BACKUP_DAYS;

  const resetFile = () => {
    setPreview(null);
    setFileName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFile = async (file: File | undefined) => {
    setError(null);
    setPreview(null);
    if (!file) {
      setFileName("");
      return;
    }
    setFileName(file.name);
    if (file.size > MAX_BACKUP_BYTES) {
      setError("檔案太大（超過 20 MB），這不像是記帳 App 的備份檔");
      return;
    }
    const token = ++readToken.current;
    setReading(true);
    try {
      const text = await file.text();
      if (token !== readToken.current) return;
      const parsed = onParseBackup(text);
      if (parsed.ok) {
        setPreview(parsed);
      } else {
        setError(parsed.error);
      }
    } catch {
      if (token === readToken.current) setError("無法讀取這個檔案，請重新選擇");
    } finally {
      if (token === readToken.current) setReading(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-950">匯出與備份</h2>
          <p className="mt-1 text-sm text-slate-600">
            {firebaseMode
              ? "你的資料已同步到雲端帳號。備份檔適合長期保存、或搬到其他記帳工具。"
              : "目前資料只存在這個瀏覽器，清除瀏覽器資料或換電腦就會不見，建議定期下載備份。"}
          </p>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">下載完整備份（JSON）</p>
                <p className="text-xs text-slate-500">包含所有紀錄、帳戶、分類、預算與週期性收支，可用來還原</p>
              </div>
              <Button type="button" onClick={onExportBackup}>
                <Download size={16} aria-hidden="true" />
                下載備份
              </Button>
            </div>
            <p
              className={`mt-3 flex items-center gap-1.5 text-xs ${
                backupIsStale ? "font-semibold text-amber-800" : "text-slate-500"
              }`}
            >
              {backupIsStale && <AlertTriangle size={14} aria-hidden="true" />}
              {lastBackupAt
                ? `上次在這台裝置備份：${formatDateTime(lastBackupAt)}${
                    backupIsStale ? `（已超過 ${STALE_BACKUP_DAYS} 天）` : ""
                  }`
                : "這台裝置還沒有下載過備份"}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">匯出全部收支紀錄（CSV）</p>
              <p className="text-xs text-slate-500">
                共 {counts.records} 筆，可用 Excel 或 Google 試算表開啟。只想匯出某個月，請到「收支明細」篩選後匯出。
              </p>
            </div>
            <Button type="button" variant="outline" onClick={onExportCsv} disabled={counts.records === 0}>
              <FileSpreadsheet size={16} aria-hidden="true" />
              匯出 CSV
            </Button>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-950">從備份還原</h2>
          <p className="mt-1 text-sm text-slate-600">
            還原會用備份檔的內容<strong>取代</strong>目前所有資料{firebaseMode ? "（包含雲端與其他裝置）" : ""}。
            確認前會先自動下載一份目前資料的備份，萬一選錯檔案也救得回來。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* 用自己的中文按鈕取代瀏覽器內建的英文「Choose File」 */}
          <input
            ref={fileInputRef}
            id="restore-file"
            type="file"
            accept=".json,application/json"
            aria-label="選擇備份檔"
            disabled={reading}
            onChange={(event) => void handleFile(event.target.files?.[0])}
            className="sr-only"
          />
          <Button
            type="button"
            variant="outline"
            disabled={reading}
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen size={16} aria-hidden="true" />
            選擇備份檔…
          </Button>
          <span className="min-w-0 truncate text-sm text-slate-600">
            {fileName || "尚未選擇檔案（.json）"}
          </span>
        </div>

        {reading && <p className="text-sm text-slate-600">正在檢查備份檔…</p>}

        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {fileName ? `「${fileName}」無法還原：` : ""}
            {error}
          </p>
        )}

        {preview && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-live="polite">
            <p className="text-sm font-semibold text-amber-950">
              備份時間：{formatDateTime(preview.exportedAt)}
            </p>
            <table className="w-full text-sm">
              <caption className="sr-only">備份檔與目前資料的筆數比較</caption>
              <thead>
                <tr className="text-left text-xs text-slate-600">
                  <th scope="col" className="py-1 font-semibold">項目</th>
                  <th scope="col" className="py-1 text-right font-semibold">目前</th>
                  <th scope="col" className="py-1 text-right font-semibold">還原後</th>
                </tr>
              </thead>
              <tbody className="tabular-nums text-slate-900">
                {COUNT_ROWS.map((row) => (
                  <tr key={row.key} className="border-t border-amber-200/70">
                    <th scope="row" className="py-1 text-left font-normal">{row.label}</th>
                    <td className="py-1 text-right">{counts[row.key]}</td>
                    <td className="py-1 text-right font-semibold">{preview.counts[row.key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.danglingReferences > 0 && (
              <p className="text-xs text-amber-900">
                其中 {preview.danglingReferences} 筆紀錄或規則使用的帳戶／分類已被刪除，還原後會顯示為「已刪除」。
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  const result = onRestore(preview.state);
                  if (result) {
                    setError(result);
                  } else {
                    resetFile();
                  }
                }}
              >
                <Upload size={16} aria-hidden="true" />
                用這份備份取代目前資料
              </Button>
              <Button type="button" variant="ghost" onClick={resetFile}>
                取消
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
