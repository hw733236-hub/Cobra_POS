import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { mkdir, readdir, stat, unlink } from 'fs/promises';
import { join } from 'path';

export interface BackupFileDto {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

export interface BackupStatusDto {
  /** mysqldump 是否可用（找不到时只能手动导出，无法备份） */
  configured: boolean;
  mysqldumpPath: string | null;
  database: string;
  directory: string;
  keep: number;
  /** 每日自动备份的本地时间，格式 HH:mm */
  autoBackupAt: string;
  lastBackupAt: string | null;
  files: BackupFileDto[];
}

/** 备份文件名固定格式，避免路径穿越 */
const FILE_PATTERN = /^cobra_pos_\d{4}-\d{2}-\d{2}_\d{6}\.sql$/;
const AUTO_BACKUP_HOUR = 2;

/**
 * 数据库备份：按 PRD 8.3 每日自动全量备份，并支持店长在 Settings 手动备份 / 下载。
 * mysqldump 采用本机 Laragon 自带版本，路径可用 MYSQLDUMP_PATH 覆盖；
 * 备份文件落在 BACKUP_DIR（默认 server/backups），按 BACKUP_KEEP 保留最近 N 份。
 */
@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackupService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    void this.ensureDirectory();
    const dump = this.resolveMysqldump();
    if (!dump) {
      this.logger.warn(
        'mysqldump not found, automatic database backup is disabled',
      );
      return;
    }
    this.scheduleNextRun();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  async status(): Promise<BackupStatusDto> {
    const files = await this.list();
    return {
      configured: this.resolveMysqldump() !== null,
      mysqldumpPath: this.resolveMysqldump(),
      database: this.dbConfig().database,
      directory: this.directory(),
      keep: this.keep(),
      autoBackupAt: `${String(AUTO_BACKUP_HOUR).padStart(2, '0')}:00`,
      lastBackupAt: files[0]?.createdAt ?? null,
      files,
    };
  }

  /** 立即备份（手动触发 / 定时任务共用） */
  async create(): Promise<BackupFileDto> {
    if (this.running) {
      throw new BadRequestException('A backup is already running');
    }
    const dump = this.resolveMysqldump();
    if (!dump) {
      throw new InternalServerErrorException(
        'mysqldump not found. Install MySQL client tools or set MYSQLDUMP_PATH.',
      );
    }

    await this.ensureDirectory();
    const name = this.buildFileName(new Date());
    const target = join(this.directory(), name);
    this.running = true;
    try {
      await this.runDump(dump, target);
      await this.prune();
      const info = await stat(target);
      this.logger.log(`Database backup created: ${name}`);
      return {
        name,
        sizeBytes: info.size,
        createdAt: info.mtime.toISOString(),
      };
    } catch (error) {
      await unlink(target).catch(() => undefined);
      throw error;
    } finally {
      this.running = false;
    }
  }

  /** 校验并返回备份文件的绝对路径（下载用） */
  async resolveFile(name: string): Promise<string> {
    if (!FILE_PATTERN.test(name)) {
      throw new BadRequestException('Invalid backup file name');
    }
    const target = join(this.directory(), name);
    if (!existsSync(target)) {
      throw new NotFoundException('Backup file not found');
    }
    return target;
  }

  async remove(name: string): Promise<{ removed: string }> {
    const target = await this.resolveFile(name);
    await unlink(target);
    return { removed: name };
  }

  private async list(): Promise<BackupFileDto[]> {
    await this.ensureDirectory();
    const names = await readdir(this.directory());
    const files: BackupFileDto[] = [];
    for (const name of names) {
      if (!FILE_PATTERN.test(name)) {
        continue;
      }
      const info = await stat(join(this.directory(), name));
      files.push({
        name,
        sizeBytes: info.size,
        createdAt: info.mtime.toISOString(),
      });
    }
    return files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** 保留最近 keep 份，其余删除 */
  private async prune(): Promise<void> {
    const keep = this.keep();
    const files = await this.list();
    for (const file of files.slice(keep)) {
      await unlink(join(this.directory(), file.name)).catch(() => undefined);
    }
  }

  private runDump(dumpPath: string, target: string): Promise<void> {
    const db = this.dbConfig();
    const args = [
      `--host=${db.host}`,
      `--port=${db.port}`,
      `--user=${db.user}`,
      '--single-transaction',
      '--quick',
      '--routines',
      '--triggers',
      '--default-character-set=utf8mb4',
      '--databases',
      db.database,
    ];
    if (db.password) {
      args.splice(3, 0, `--password=${db.password}`);
    }
    args.push(`--result-file=${target}`);

    return new Promise<void>((resolve, reject) => {
      const child = spawn(dumpPath, args, { windowsHide: true });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', (error) => {
        reject(
          new InternalServerErrorException(
            `Failed to start mysqldump: ${error.message}`,
          ),
        );
      });
      child.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(
          new InternalServerErrorException(
            `mysqldump exited with code ${code}: ${stderr.trim() || 'unknown error'}`,
          ),
        );
      });
    });
  }

  private scheduleNextRun(): void {
    const now = new Date();
    const next = new Date(now);
    next.setHours(AUTO_BACKUP_HOUR, 0, 0, 0);
    if (next.getTime() <= now.getTime()) {
      next.setDate(next.getDate() + 1);
    }
    const delay = next.getTime() - now.getTime();
    this.timer = setTimeout(() => {
      void this.create()
        .catch((error: unknown) => {
          this.logger.error(
            `Automatic backup failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        })
        .finally(() => this.scheduleNextRun());
    }, delay);
    this.timer.unref?.();
    this.logger.log(
      `Automatic database backup scheduled at ${next.toISOString()}`,
    );
  }

  private buildFileName(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    const stamp =
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
      `_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    return `cobra_pos_${stamp}.sql`;
  }

  private directory(): string {
    const configured = this.config.get<string>('BACKUP_DIR');
    return configured?.trim()
      ? configured.trim()
      : join(process.cwd(), 'backups');
  }

  private keep(): number {
    const raw = Number(this.config.get<string>('BACKUP_KEEP') ?? 14);
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 14;
  }

  private async ensureDirectory(): Promise<void> {
    await mkdir(this.directory(), { recursive: true });
  }

  /** 优先读 MYSQLDUMP_PATH，其次 Laragon / WAMP 常见位置，最后回落 PATH */
  private resolveMysqldump(): string | null {
    const configured = this.config.get<string>('MYSQLDUMP_PATH');
    if (configured?.trim()) {
      return existsSync(configured.trim()) ? configured.trim() : null;
    }
    const candidates = [
      'C:\\laragon\\bin\\mysql\\mysql-8.4.3-winx64\\bin\\mysqldump.exe',
      'C:\\laragon\\bin\\mysql\\mysql-8.0.30-winx64\\bin\\mysqldump.exe',
      'D:\\wamp64\\bin\\mysql\\mysql8.4.7\\bin\\mysqldump.exe',
      '/usr/bin/mysqldump',
      '/usr/local/bin/mysqldump',
    ];
    const found = candidates.find((candidate) => existsSync(candidate));
    return found ?? null;
  }

  private dbConfig(): {
    host: string;
    port: string;
    user: string;
    password: string;
    database: string;
  } {
    const url = this.config.get<string>('DATABASE_URL') ?? '';
    try {
      const parsed = new URL(url);
      return {
        host: parsed.hostname || 'localhost',
        port: parsed.port || '3306',
        user: decodeURIComponent(parsed.username || 'root'),
        password: decodeURIComponent(parsed.password || ''),
        database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      };
    } catch {
      throw new InternalServerErrorException(
        'DATABASE_URL is not configured correctly',
      );
    }
  }
}