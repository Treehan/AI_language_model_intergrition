/**
 * 瀏覽器端：下載文字檔與記錄「上次備份時間」
 */

export function downloadTextFile(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 留時間讓瀏覽器開始下載後再釋放
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function lastBackupKey(uid: string): string {
  return `personal-finance:last-backup:${uid}`;
}

export function readLastBackupAt(uid: string): string | null {
  try {
    return window.localStorage.getItem(lastBackupKey(uid));
  } catch {
    return null;
  }
}

export function writeLastBackupAt(uid: string, iso: string): void {
  try {
    window.localStorage.setItem(lastBackupKey(uid), iso);
  } catch {
    // 只是提醒用的資訊，寫不進去不影響備份本身
  }
}
