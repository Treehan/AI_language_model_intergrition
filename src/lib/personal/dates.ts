/**
 * 個人記帳的日期工具：一律使用 "YYYY-MM-DD" 字串，並以使用者當地日期為準
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** 依使用者當地時區轉成 YYYY-MM-DD */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromDateString(value: string): Date {
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
}

function toDateStringUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function addDays(value: string, days: number): string {
  const date = fromDateString(value);
  date.setUTCDate(date.getUTCDate() + days);
  return toDateStringUtc(date);
}

/** 該月份的天數 */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * 以「原始日期的日」為基準加 N 個月，遇到短月自動取月底。
 * 例如 2026-01-31 + 1 個月 → 2026-02-28；anchorDay 讓之後的月份能回到 31 日。
 */
export function addMonthsClamped(value: string, months: number, anchorDay?: number): string {
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const targetMonthIndex = month - 1 + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const wantedDay = anchorDay ?? day;
  const clampedDay = Math.min(wantedDay, daysInMonth(targetYear, normalizedMonth));
  return `${targetYear}-${pad(normalizedMonth + 1)}-${pad(clampedDay)}`;
}

/** 回傳 YYYY-MM */
export function toMonthKey(value: string): string {
  return value.slice(0, 7);
}

export function monthRange(monthKey: string): { start: string; end: string } {
  const [year, month] = monthKey.split("-").map(Number) as [number, number];
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${pad(daysInMonth(year, month - 1))}`,
  };
}

/** 往前推 N 個月的 YYYY-MM（N 可為負數） */
export function shiftMonthKey(monthKey: string, offset: number): string {
  return addMonthsClamped(`${monthKey}-01`, offset).slice(0, 7);
}
