import type { AxiosResponse } from 'axios';
import http from './http';

export interface BackupFileDto {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

export interface BackupStatusDto {
  configured: boolean;
  mysqldumpPath: string | null;
  database: string;
  directory: string;
  keep: number;
  autoBackupAt: string;
  lastBackupAt: string | null;
  files: BackupFileDto[];
}

/** 备份状态与历史文件（仅店长） */
export function getBackupStatus(): Promise<BackupStatusDto> {
  return http.get('/backups') as unknown as Promise<BackupStatusDto>;
}

/** 立即执行一次 mysqldump 备份 */
export function createBackup(): Promise<BackupFileDto> {
  return http.post('/backups') as unknown as Promise<BackupFileDto>;
}

export function deleteBackup(name: string): Promise<{ removed: string }> {
  return http.delete(`/backups/${name}`) as unknown as Promise<{
    removed: string;
  }>;
}

/** 下载备份文件到本地 */
export async function downloadBackup(name: string): Promise<void> {
  const response = (await http.get(`/backups/${name}/download`, {
    responseType: 'blob',
  })) as unknown as AxiosResponse<Blob>;
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** 12,345,678 -> "11.8 MB" */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 10 || unit === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}