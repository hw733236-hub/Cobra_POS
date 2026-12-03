import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, Store, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

const MANAGER_ACCOUNT = '91000020';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '91000021';
const STAFF_PASSWORD = 'Staff1234';

describe('Store (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  const createdUserIds: number[] = [];
  let original: Store | null = null;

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

    original = await prisma.store.findFirst({ orderBy: { id: 'asc' } });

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
        name: 'E2E P0-7 Manager',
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
        name: 'E2E P0-7 Staff',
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
    if (original) {
      await prisma.store.update({
        where: { id: original.id },
        data: {
          name: original.name,
          address: original.address,
          phone: original.phone,
          businessHours: original.businessHours,
          code: original.code,
          refundWindowHours: original.refundWindowHours,
        },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.shift.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  describe('GET /api/store', () => {
    it('店员可读取门店信息', async () => {
      const res = await request(server)
        .get('/api/store')
        .set(auth(staffToken))
        .expect(200);

      const store = res.body.data;
      expect(typeof store.name).toBe('string');
      expect(store).toHaveProperty('address');
      expect(store).toHaveProperty('phone');
      expect(store).toHaveProperty('businessHours');
      expect(store).toHaveProperty('code');
      expect(store.refundWindowHours).toBeGreaterThanOrEqual(0);
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/store').expect(401);
    });
  });

  describe('PATCH /api/store', () => {
    it('店员修改门店信息返回 403', async () => {
      await request(server)
        .patch('/api/store')
        .set(auth(staffToken))
        .send({ name: 'Nope' })
        .expect(403);
    });

    it('店长修改门店信息成功', async () => {
      const res = await request(server)
        .patch('/api/store')
        .set(auth(managerToken))
        .send({
          name: 'E2E Store',
          address: 'E2E Road 1',
          phone: '555-0100',
          businessHours: 'Mon-Sun 09:00-18:00',
          code: 'E2E-01',
          refundWindowHours: 36,
        })
        .expect(200);

      expect(res.body.data).toMatchObject({
        name: 'E2E Store',
        address: 'E2E Road 1',
        phone: '555-0100',
        businessHours: 'Mon-Sun 09:00-18:00',
        code: 'E2E-01',
        refundWindowHours: 36,
      });

      const again = await request(server)
        .get('/api/store')
        .set(auth(staffToken))
        .expect(200);
      expect(again.body.data.name).toBe('E2E Store');
    });

    it('门店名称为空返回 400', async () => {
      await request(server)
        .patch('/api/store')
        .set(auth(managerToken))
        .send({ name: '' })
        .expect(400);
    });

    it('退款时效为负数或小数返回 400', async () => {
      await request(server)
        .patch('/api/store')
        .set(auth(managerToken))
        .send({ refundWindowHours: -1 })
        .expect(400);
      await request(server)
        .patch('/api/store')
        .set(auth(managerToken))
        .send({ refundWindowHours: 1.5 })
        .expect(400);
    });

    it('退款时效设为 0 表示不限时间', async () => {
      const res = await request(server)
        .patch('/api/store')
        .set(auth(managerToken))
        .send({ refundWindowHours: 0 })
        .expect(200);
      expect(res.body.data.refundWindowHours).toBe(0);
      expect(res.body.data.name).toBe('E2E Store');
    });
  });
});
