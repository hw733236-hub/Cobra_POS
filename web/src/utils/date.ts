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

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** 把 YYYY-MM-DD 解析成本地时区的 Date（不经过 UTC，避免跨日偏移）。 */
export function parseDateOnly(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) {
    return new Date(Number.NaN);
  }
  return new Date(year, month - 1, day);
}

/**
 * 手写英文日期标签（如 `1 Dec 2026`）。
 * 不用 toLocaleDateString：iOS 会按设备语言输出「2026年12月1日」，
 * 与英文界面不一致，日期控件的宽度也会被撑开。
 */
export function formatDateLabel(value: string): string {
  const date = parseDateOnly(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return `${date.getDate()} ${MONTH_LABELS[date.getMonth()]} ${date.getFullYear()}`;
}

/** 日历分月标题（如 `Dec 2026`），替换 Vant 默认的 `2026/12`。 */
export function formatMonthLabel(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${MONTH_LABELS[date.getMonth()]} ${date.getFullYear()}`;
}
