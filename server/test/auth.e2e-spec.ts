import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

const MANAGER_ACCOUNT = '90000001';
const MANAGER_PASSWORD = 'Manager123';
const NEW_STAFF_PASSWORD = 'Staff1234';
const MANAGER_DEVICE = 'e2e-manager-device';
const STAFF_DEVICE = 'e2e-staff-device-a';
const STAFF_DEVICE_B = 'e2e-staff-device-b';

describe('Auth / Users / Shifts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffId: number;
  let staffAccount: string;
  let staffToken: string;
  let staffRefreshToken: string;
  let multiStaffId = 0;
  let multiStaffAccount = '';
  const createdIds: number[] = [];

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

    // 独立于种子数据的测试店长（每次覆盖为已知状态）
    const hash = await bcrypt.hash(MANAGER_PASSWORD, 10);
    await prisma.user.upsert({
      where: { account: MANAGER_ACCOUNT },
      update: {
        passwordHash: hash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.manager,
      },
      create: {
        account: MANAGER_ACCOUNT,
        name: 'E2E Manager',
        passwordHash: hash,
        mustChangePassword: false,
        role: Role.manager,
      },
    });

    const login = await request(server)
      .post('/api/auth/login')
      .send({
        account: MANAGER_ACCOUNT,
        password: MANAGER_PASSWORD,
        deviceId: MANAGER_DEVICE,
        deviceName: 'E2E Manager Browser',
      })
      .expect(201);
    managerToken = login.body.data.accessToken;
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.shift.deleteMany({ where: { userId: { in: createdIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } });
    }
    const manager = await prisma.user.findUnique({
      where: { account: MANAGER_ACCOUNT },
    });
    if (manager) {
      await prisma.shift.deleteMany({ where: { userId: manager.id } });
      await prisma.user.deleteMany({ where: { id: manager.id } });
    }
    await app.close();
  });

  it('店长登录成功并返回 token 与角色', async () => {
    const res = await request(server)
      .post('/api/auth/login')
      .send({
        account: MANAGER_ACCOUNT,
        password: MANAGER_PASSWORD,
        deviceId: MANAGER_DEVICE,
        deviceName: 'E2E Manager Browser',
      })
      .expect(201);
    expect(res.body.code).toBe(0);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.user.role).toBe('manager');
  });

  it('密码错误返回 401', async () => {
    await request(server)
      .post('/api/auth/login')
      .send({ account: MANAGER_ACCOUNT, password: 'wrongpass1' })
      .expect(401);
  });

  it('账号格式非法返回 400', async () => {
    await request(server)
      .post('/api/auth/login')
      .send({ account: '123', password: 'Manager123' })
      .expect(400);
  });

  it('停用账号登录被拒', async () => {
    await prisma.user.update({
      where: { account: MANAGER_ACCOUNT },
      data: { status: UserStatus.disabled },
    });
    await request(server)
      .post('/api/auth/login')
      .send({ account: MANAGER_ACCOUNT, password: MANAGER_PASSWORD })
      .expect(401);
    await prisma.user.update({
      where: { account: MANAGER_ACCOUNT },
      data: { status: UserStatus.active },
    });
  });

  it('店长新增店员：随机 8 位账号 + 初始密码 + 需改密', async () => {
    const res = await request(server)
      .post('/api/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'E2E Staff' })
      .expect(201);
    expect(res.body.data.account).toMatch(/^\d{8}$/);
    expect(res.body.data.account).not.toBe('10000002');
    expect(res.body.data.initialPassword).toBe('12345678');
    expect(res.body.data.mustChangePassword).toBe(true);
    expect(res.body.data.role).toBe('staff');
    expect(res.body.data.canManageInventory).toBe(false);
    staffId = res.body.data.id;
    staffAccount = res.body.data.account;
    createdIds.push(staffId);
  });

  it('店员只接受 Stock / Finance 授权，经理级模块不下发', async () => {
    const multiUser = await request(server)
      .post('/api/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        name: 'E2E Multi Access Staff',
        permissions: [
          'inventory',
          'purchases',
          'suppliers',
          'categories',
          'finance',
          'staff',
        ],
      })
      .expect(201);
    expect(multiUser.body.data.role).toBe('staff');
    // categories / staff 为经理级模块，会被服务端剔除
    expect(multiUser.body.data.permissions).toEqual([
      'inventory',
      'purchases',
      'suppliers',
      'finance',
    ]);
    expect(multiUser.body.data.canManageInventory).toBe(true);
    expect(multiUser.body.data.canManageCategories).toBe(false);
    expect(multiUser.body.data.canManageStaff).toBe(false);
    createdIds.push(multiUser.body.data.id);
    multiStaffId = multiUser.body.data.id;
    multiStaffAccount = multiUser.body.data.account;

    const partialUser = await request(server)
      .post('/api/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        name: 'E2E Partial Access Staff',
        permissions: ['purchases', 'finance'],
      })
      .expect(201);
    // 只勾 Stock 里的任一子项，服务端补齐为完整 Stock
    expect(partialUser.body.data.permissions).toEqual([
      'inventory',
      'purchases',
      'suppliers',
      'finance',
    ]);
    expect(partialUser.body.data.canManageInventory).toBe(true);
    createdIds.push(partialUser.body.data.id);

    const financeOnly = await request(server)
      .post('/api/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'E2E Finance Staff', permissions: ['finance'] })
      .expect(201);
    expect(financeOnly.body.data.permissions).toEqual(['finance']);
    expect(financeOnly.body.data.canManageInventory).toBe(false);
    createdIds.push(financeOnly.body.data.id);

    const managerUser = await request(server)
      .post('/api/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'E2E Second Manager', role: 'manager' })
      .expect(201);
    expect(managerUser.body.data.role).toBe('manager');
    expect(managerUser.body.data.permissions).toHaveLength(6);
    expect(managerUser.body.data.canManageInventory).toBe(true);
    createdIds.push(managerUser.body.data.id);

    const first = Number(multiUser.body.data.account);
    const second = Number(managerUser.body.data.account);
    expect(Math.abs(first - second)).toBeGreaterThan(1);
  });

  it('店员即使被授予 finance 也进不了 Staff management 与 Categories', async () => {
    const login = await request(server)
      .post('/api/auth/login')
      .send({
        account: multiStaffAccount,
        password: '12345678',
        deviceId: 'e2e-staff-management-device',
        deviceName: 'E2E Staff Management',
      })
      .expect(201);
    const token = login.body.data.accessToken;

    // Staff management 为经理级模块
    await request(server)
      .get('/api/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    // Categories 写接口同为经理级模块
    await request(server)
      .post('/api/categories')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'E2E Blocked Category' })
      .expect(403);

    await request(server)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
  });

  it('店员用初始密码登录成功且需强制改密', async () => {
    const res = await request(server)
      .post('/api/auth/login')
      .send({
        account: staffAccount,
        password: '12345678',
        deviceId: STAFF_DEVICE,
        deviceName: 'E2E Staff Phone',
      })
      .expect(201);
    expect(res.body.data.user.mustChangePassword).toBe(true);
    staffToken = res.body.data.accessToken;
    staffRefreshToken = res.body.data.refreshToken;
  });

  it('店员访问店长接口被拒 403', async () => {
    await request(server)
      .get('/api/users')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
  });

  it('未携带 token 访问受保护接口返回 401', async () => {
    await request(server).get('/api/users').expect(401);
  });

  it('弱密码（纯数字）改密被拒 400', async () => {
    await request(server)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ oldPassword: '12345678', newPassword: '12345678' })
      .expect(400);
  });

  it('强制改密成功后新密码可登录、旧密码失效', async () => {
    await request(server)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ oldPassword: '12345678', newPassword: NEW_STAFF_PASSWORD })
      .expect(201);

    const ok = await request(server)
      .post('/api/auth/login')
      .send({
        account: staffAccount,
        password: NEW_STAFF_PASSWORD,
        deviceId: STAFF_DEVICE,
        deviceName: 'E2E Staff Phone',
      })
      .expect(201);
    expect(ok.body.data.user.mustChangePassword).toBe(false);
    staffToken = ok.body.data.accessToken;
    staffRefreshToken = ok.body.data.refreshToken;

    await request(server)
      .post('/api/auth/login')
      .send({ account: staffAccount, password: '12345678' })
      .expect(401);
  });

  it('开始当班可幂等（重复开始返回同一条）', async () => {
    const first = await request(server)
      .post('/api/shifts/start')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    const second = await request(server)
      .post('/api/shifts/start')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    expect(first.body.data.id).toBe(second.body.data.id);
    expect(first.body.data.status).toBe('open');
  });

  it('当班汇总与结束当班', async () => {
    const current = await request(server)
      .get('/api/shifts/current')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(current.body.data.shiftId).toBeDefined();

    const shiftId = current.body.data.shiftId;
    const ended = await request(server)
      .patch(`/api/shifts/${shiftId}/end`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ cashCountedFen: 0 })
      .expect(200);
    expect(ended.body.data.shift.status).toBe('closed');
    expect(ended.body.data.summary.totalFen).toBe(0);
    expect(ended.body.data.shift.cashDiffFen).toBe(0);
  });

  it('同账号在另一台设备登录被拒，并提示先退出原设备', async () => {
    const res = await request(server)
      .post('/api/auth/login')
      .send({
        account: staffAccount,
        password: NEW_STAFF_PASSWORD,
        deviceId: STAFF_DEVICE_B,
        deviceName: 'E2E Staff Tablet',
      })
      .expect(409);
    expect(res.body.code).toBe(409);
    expect(res.body.message).toContain('E2E Staff Phone');
    expect(res.body.message).toContain('Sign out on that device first');
  });

  it('原设备退出后另一台设备才能登录，旧令牌同步失效', async () => {
    await request(server)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);

    await request(server)
      .post('/api/auth/refresh')
      .send({ refreshToken: staffRefreshToken })
      .expect(401);

    await request(server)
      .get('/api/users')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(401);

    const second = await request(server)
      .post('/api/auth/login')
      .send({
        account: staffAccount,
        password: NEW_STAFF_PASSWORD,
        deviceId: STAFF_DEVICE_B,
        deviceName: 'E2E Staff Tablet',
      })
      .expect(201);
    const secondToken = second.body.data.accessToken;
    await request(server)
      .get('/api/users')
      .set('Authorization', `Bearer ${secondToken}`)
      .expect(403);

    await request(server)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${secondToken}`)
      .expect(201);
  });

  it('店长可强制退出员工会话，旧令牌立即失效并可换设备重新登录', async () => {
    // 员工先在 A 设备登录，列表应显示会话状态
    const deviceA = await request(server)
      .post('/api/auth/login')
      .send({
        account: staffAccount,
        password: NEW_STAFF_PASSWORD,
        deviceId: STAFF_DEVICE,
        deviceName: 'E2E Staff Phone',
      })
      .expect(201);
    const deviceAToken = deviceA.body.data.accessToken;

    const list = await request(server)
      .get('/api/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
    const view = list.body.data.find(
      (user: { id: number }) => user.id === staffId,
    );
    expect(view.signedIn).toBe(true);
    expect(view.activeDeviceName).toBe('E2E Staff Phone');
    expect(view.activeSessionId).toBeUndefined();

    // 无 Staff management 权限的店员不能强行退出他人
    await request(server)
      .post(`/api/users/${staffId}/sign-out`)
      .set('Authorization', `Bearer ${deviceAToken}`)
      .expect(403);

    const forced = await request(server)
      .post(`/api/users/${staffId}/sign-out`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(201);
    expect(forced.body.data.signedIn).toBe(false);
    expect(forced.body.data.activeDeviceName).toBeNull();
    expect(forced.body.data.activeSessionAt).toBeNull();

    // 原设备令牌失效，且可在另一台设备直接登录
    await request(server)
      .get('/api/shifts/current')
      .set('Authorization', `Bearer ${deviceAToken}`)
      .expect(401);

    const deviceB = await request(server)
      .post('/api/auth/login')
      .send({
        account: staffAccount,
        password: NEW_STAFF_PASSWORD,
        deviceId: STAFF_DEVICE_B,
        deviceName: 'E2E Staff Tablet',
      })
      .expect(201);

    await request(server)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${deviceB.body.data.accessToken}`)
      .expect(201);
  });
});
