export type CsvValue = string | number | null | undefined;

/** 转义 CSV 单元格：含逗号 / 引号 / 换行时使用双引号包裹 */
export function csvCell(value: CsvValue): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 生成带 UTF-8 BOM 的 CSV 文本，便于 Excel 正确识别中文 */
export function buildCsv(rows: CsvValue[][]): string {
  const body = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  return `\uFEFF${body}\r\n`;
}

/** 触发浏览器下载 CSV 文件 */
export function downloadCsv(filename: string, rows: CsvValue[][]): void {
  const blob = new Blob([buildCsv(rows)], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
