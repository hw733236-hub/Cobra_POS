/** 以本地时区格式化为 YYYY-MM-DD */
export function dateOnly(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * 报表时间展示：接口返回 ISO 时间，按本地时区还原为日期，
 * 避免 UTC 与本地跨日时显示成前一天。
 */
export function formatReportDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 10);
  }
  return dateOnly(date);
}
