import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

// 独立账号，避免与 shifts 套件共用导致单设备会话互踢
const MANAGER_ACCOUNT = '91000032';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '91000033';
const STAFF_PASSWORD = 'Staff1234';
const BACKUP_DIR = join(tmpdir(), 'cobra-pos-e2e-backups');

process.env.BACKUP_DIR = BACKUP_DIR;

describe('Backups (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  const createdUserIds: number[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer();

    const managerHash = await bcrypt.hash(MANAGER_PASSWORD, 10);
    const staffHash = await bcrypt.hash(STAFF_PASSWORD, 10);

    const manager = await prisma.user.upsert({
      where: { account: MANAGER_ACCOUNT },
      update: {
        passwordHash: managerHash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.manager,
      },
      create: {
        account: MANAGER_ACCOUNT,
        name: 'E2E Backup Manager',
        passwordHash: managerHash,
        mustChangePassword: false,
        role: Role.manager,
      },
    });
    const staff = await prisma.user.upsert({
      where: { account: STAFF_ACCOUNT },
      update: {
        passwordHash: staffHash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.staff,
      },
      create: {
        account: STAFF_ACCOUNT,
        name: 'E2E Backup Staff',
        passwordHash: staffHash,
        mustChangePassword: false,
        role: Role.staff,
      },
    });
    createdUserIds.push(manager.id, staff.id);

    const managerLogin = await request(server)
      .post('/api/auth/login')
      .send({ account: MANAGER_ACCOUNT, password: MANAGER_PASSWORD })
      .expect(201);
    managerToken = managerLogin.body.data.accessToken;

    const staffLogin = await request(server)
      .post('/api/auth/login')
      .send({ account: STAFF_ACCOUNT, password: STAFF_PASSWORD })
      .expect(201);
    staffToken = staffLogin.body.data.accessToken;
  });

  afterAll(async () => {
    await rm(BACKUP_DIR, { recursive: true, force: true });
    if (createdUserIds.length > 0) {
      await prisma.shift.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  describe('GET /api/backups', () => {
    it('店长读取备份状态：目录、保留份数与定时时间', async () => {
      const res = await request(server)
        .get('/api/backups')
        .set(auth(managerToken))
        .expect(200);

      expect(res.body.data.directory).toBe(BACKUP_DIR);
      expect(res.body.data.keep).toBe(14);
      expect(res.body.data.autoBackupAt).toBe('02:00');
      expect(Array.isArray(res.body.data.files)).toBe(true);
    });

    it('店员返回 403', async () => {
      await request(server)
        .get('/api/backups')
        .set(auth(staffToken))
        .expect(403);
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/backups').expect(401);
    });
  });

  describe('POST /api/backups', () => {
    it('店长立即备份：生成文件、可下载、可删除', async () => {
      const statusRes = await request(server)
        .get('/api/backups')
        .set(auth(managerToken))
        .expect(200);
      if (!statusRes.body.data.configured) {
        // 本机未安装 mysqldump 时只校验错误分支
        const failed = await request(server)
          .post('/api/backups')
          .set(auth(managerToken))
          .expect(500);
        expect(failed.body.message).toContain('mysqldump not found');
        return;
      }

      const created = await request(server)
        .post('/api/backups')
        .set(auth(managerToken))
        .expect(201);
      const name = created.body.data.name as string;
      expect(name).toMatch(/^cobra_pos_\d{4}-\d{2}-\d{2}_\d{6}\.sql$/);
      expect(created.body.data.sizeBytes).toBeGreaterThan(0);

      const list = await request(server)
        .get('/api/backups')
        .set(auth(managerToken))
        .expect(200);
      expect(list.body.data.lastBackupAt).toBeTruthy();
      const names = list.body.data.files.map((f: { name: string }) => f.name);
      expect(names).toContain(name);

      const download = await request(server)
        .get(`/api/backups/${name}/download`)
        .set(auth(managerToken))
        .buffer(true)
        .parse((res, cb) => {
          let data = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            data += chunk;
          });
          res.on('end', () => cb(null, data));
        })
        .expect(200);
      expect(String(download.body)).toContain('CREATE TABLE');

      await request(server)
        .delete(`/api/backups/${name}`)
        .set(auth(managerToken))
        .expect(200);
      const after = await request(server)
        .get('/api/backups')
        .set(auth(managerToken))
        .expect(200);
      const afterNames = after.body.data.files.map(
        (f: { name: string }) => f.name,
      );
      expect(afterNames).not.toContain(name);
    });

    it('店员触发备份返回 403', async () => {
      await request(server)
        .post('/api/backups')
        .set(auth(staffToken))
        .expect(403);
    });

    it('非法文件名返回 400', async () => {
      await request(server)
        .get('/api/backups/evil.sql/download')
        .set(auth(managerToken))
        .expect(400);
    });

    it('不存在的备份返回 404', async () => {
      await request(server)
        .get('/api/backups/cobra_pos_2000-01-01_000000.sql/download')
        .set(auth(managerToken))
        .expect(404);
    });
  });
});