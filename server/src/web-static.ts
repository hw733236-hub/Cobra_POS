import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync, readFileSync } from 'fs';
import { extname, join, resolve } from 'path';

const logger = new Logger('WebApp');

/**
 * 生产部署时前端与接口共用一个端口：web/dist 由后端直接托管，
 * 不再需要 Vite 开发服务器或 Apache 反代静态文件。
 */
export function resolveWebDist(): string | null {
  const candidates = [
    process.env.WEB_DIST?.trim(),
    resolve(process.cwd(), 'web/dist'),
    resolve(process.cwd(), '../web/dist'),
    resolve(__dirname, '../../web/dist'),
  ].filter((candidate): candidate is string => Boolean(candidate));

  return candidates.find((dir) => existsSync(join(dir, 'index.html'))) ?? null;
}

/** HTTPS_CERT / HTTPS_KEY 同时给出时启用 https 监听，用于没有反代的单机部署 */
export function readHttpsOptions(): { key: Buffer; cert: Buffer } | undefined {
  const cert = process.env.HTTPS_CERT?.trim();
  const key = process.env.HTTPS_KEY?.trim();
  if (!cert && !key) return undefined;
  if (!cert || !key) {
    throw new Error('Set both HTTPS_CERT and HTTPS_KEY, or neither of them');
  }
  if (!existsSync(cert)) throw new Error(`HTTPS certificate not found: ${cert}`);
  if (!existsSync(key)) throw new Error(`HTTPS key not found: ${key}`);
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

/**
 * 挂载单页应用：静态资源直出，未知的页面路径回落到 index.html。
 * /api 与 /uploads 不参与回落，交给路由和上传目录处理。
 */
export function mountWebApp(app: NestExpressApplication): void {
  const dist = resolveWebDist();
  if (!dist) {
    logger.log('web/dist not found, running as API only');
    return;
  }

  const indexHtml = join(dist, 'index.html');
  app.useStaticAssets(dist, { index: false, maxAge: '1h' });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const path = (req.path ?? '/').toLowerCase();
    if (path.startsWith('/api') || path.startsWith('/uploads')) return next();
    if (extname(path)) return next();
    res.sendFile(indexHtml, {
      headers: { 'Cache-Control': 'no-cache' },
    });
  });

  logger.log(`Serving the web app from ${dist}`);
}