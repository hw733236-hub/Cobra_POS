/**
 * CSV 导出文件名与 Content-Disposition 共用工具。
 * PRD 4.5 要求文件名带门店名与起止日期；中文 / 空格不能直接写进 header，
 * 因此 ASCII 回退名与 UTF-8 名同时下发（RFC 5987）。
 */

/** 去掉文件名非法字符，保留中文与其他可见字符；空白折叠为单个 `-` */
export function slugifyFilePart(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  const cleaned = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'store';
}

/** ASCII 回退文件名：非 ASCII 字符替换为 `_`，供老客户端使用 */
export function asciiFilename(filename: string): string {
  // eslint-disable-next-line no-control-regex
  const ascii = filename.replace(/[^\u0020-\u007e]/g, '_');
  return ascii.replace(/["\\]/g, '_');
}

/** 组装下载头，纯 ASCII 时保持简单形式 */
export function contentDisposition(filename: string): string {
  const fallback = asciiFilename(filename);
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}