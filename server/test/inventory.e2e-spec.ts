import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';
import { loginSuperAdmin } from './e2e-super-admin';

const MANAGER_ACCOUNT = '90000008';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '90000009';
const STAFF_PASSWORD = 'Staff1234';
const INVENTORY_STAFF_ACCOUNT = '90000012';
const INVENTORY_STAFF_PASSWORD = 'Stock1234';

const P1_BARCODE = '9000000000030';
const P2_BARCODE = '9000000000031';
const P3_BARCODE = '9000000000032';

describe('Inventory (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  let inventoryStaffToken: string;
  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  let p1: number; // 正常库存商品
  let p2: number; // 低于安全库存商品
  let p3: number; // 库存权限店员操作商品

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
    const inventoryStaffHash = await bcrypt.hash(INVENTORY_STAFF_PASSWORD, 10);

    const manager = await prisma.user.upsert({
      where: { account: MANAGER_ACCOUNT },
      update: {
        passwordHash: managerHash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.manager,
        canManageInventory: true,
      },
      create: {
        account: MANAGER_ACCOUNT,
        name: 'E2E P1-1 Manager',
        passwordHash: managerHash,
        mustChangePassword: false,
        role: Role.manager,
        canManageInventory: true,
      },
    });
    const staff = await prisma.user.upsert({
      where: { account: STAFF_ACCOUNT },
      update: {
        passwordHash: staffHash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.staff,
        canManageInventory: false,
      },
      create: {
        account: STAFF_ACCOUNT,
        name: 'E2E P1-1 Staff',
        passwordHash: staffHash,
        mustChangePassword: false,
        role: Role.staff,
        canManageInventory: false,
      },
    });
    const inventoryStaff = await prisma.user.upsert({
      where: { account: INVENTORY_STAFF_ACCOUNT },
      update: {
        passwordHash: inventoryStaffHash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.staff,
        canManageInventory: true,
      },
      create: {
        account: INVENTORY_STAFF_ACCOUNT,
        name: 'E2E P1-1 Inventory Staff',
        passwordHash: inventoryStaffHash,
        mustChangePassword: false,
        role: Role.staff,
        canManageInventory: true,
      },
    });
    createdUserIds.push(manager.id, staff.id, inventoryStaff.id);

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

    const inventoryStaffLogin = await request(server)
      .post('/api/auth/login')
      .send({
        account: INVENTORY_STAFF_ACCOUNT,
        password: INVENTORY_STAFF_PASSWORD,
      })
      .expect(201);
    inventoryStaffToken = inventoryStaffLogin.body.data.accessToken;
    expect(inventoryStaffLogin.body.data.user.canManageInventory).toBe(true);

    await request(server)
      .post('/api/shifts/start')
      .set(auth(staffToken))
      .expect(201);

    // 渠道配置只有超级管理员能改
    const superAdmin = await loginSuperAdmin(prisma, server, '90000022');
    createdUserIds.push(superAdmin.id);

    await request(server)
      .patch('/api/payment-accounts/cash')
      .set(auth(superAdmin.token))
      .send({ enabled: true })
      .expect(200);

    const category = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Inventory Category', sort: 60 })
      .expect(201);
    createdCategoryIds.push(category.body.data.id);

    const normal = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Inventory Normal',
        categoryId: category.body.data.id,
        priceFen: 3000,
        costFen: 1000,
        stock: 10,
        safetyStock: 5,
        barcode: P1_BARCODE,
      })
      .expect(201);
    p1 = normal.body.data.id;
    createdProductIds.push(p1);

    const low = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Inventory Low',
        categoryId: category.body.data.id,
        priceFen: 1500,
        costFen: 500,
        stock: 1,
        safetyStock: 5,
        barcode: P2_BARCODE,
      })
      .expect(201);
    p2 = low.body.data.id;
    createdProductIds.push(p2);

    const permissionProduct = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Inventory Permission',
        categoryId: category.body.data.id,
        priceFen: 2000,
        costFen: 800,
        stock: 10,
        safetyStock: 2,
        barcode: P3_BARCODE,
      })
      .expect(201);
    p3 = permissionProduct.body.data.id;
    createdProductIds.push(p3);
  });

  afterAll(async () => {
    // 兜底清理归属本套件用户的订单，避免删用户后留下孤儿订单。
    const strayOrders =
      createdUserIds.length > 0
        ? await prisma.order.findMany({
            where: { userId: { in: createdUserIds } },
            select: { id: true },
          })
        : [];
    const allOrderIds = [
      ...new Set([...createdOrderIds, ...strayOrders.map((order) => order.id)]),
    ];
    if (allOrderIds.length > 0) {
      await prisma.orderItem.deleteMany({
        where: { orderId: { in: allOrderIds } },
      });
      await prisma.order.deleteMany({ where: { id: { in: allOrderIds } } });
    }
    if (createdProductIds.length > 0) {
      await prisma.stockLog.deleteMany({
        where: { productId: { in: createdProductIds } },
      });
      await prisma.product.deleteMany({
        where: { id: { in: createdProductIds } },
      });
    }
    if (createdCategoryIds.length > 0) {
      await prisma.category.deleteMany({
        where: { id: { in: createdCategoryIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.shift.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.stockLog.deleteMany({
        where: { operatorId: { in: createdUserIds } },
      });
      const checks = await prisma.stockCheck.findMany({
        where: { operatorId: { in: createdUserIds } },
        select: { id: true },
      });
      if (checks.length > 0) {
        const checkIds = checks.map((check) => check.id);
        await prisma.stockCheckItem.deleteMany({
          where: { checkId: { in: checkIds } },
        });
        await prisma.stockCheck.deleteMany({
          where: { id: { in: checkIds } },
        });
      }
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  describe('GET /api/inventory', () => {
    it('无 Inventory 权限的店员访问库存被拒 403', async () => {
      await request(server)
        .get('/api/inventory')
        .set(auth(staffToken))
        .expect(403);
    });

    it('返回库存总览：库存 / 成本价 / 库存金额 / 安全库存与低库存标记', async () => {
      const res = await request(server)
        .get('/api/inventory')
        .query({ keyword: 'E2E Inventory', pageSize: 50 })
        .set(auth(inventoryStaffToken))
        .expect(200);

      const items = res.body.data.items as Array<{
        id: number;
        stock: number;
        costFen: number;
        stockValueFen: number;
        safetyStock: number;
        lowStock: boolean;
      }>;

      const normal = items.find((i) => i.id === p1);
      const low = items.find((i) => i.id === p2);
      expect(normal).toBeDefined();
      expect(low).toBeDefined();
      expect(normal!.stock).toBe(10);
      expect(normal!.stockValueFen).toBe(1000 * 10);
      expect(normal!.lowStock).toBe(false);
      expect(low!.lowStock).toBe(true);
    });

    it('lowStock=true 仅返回低于安全库存的商品', async () => {
      const res = await request(server)
        .get('/api/inventory')
        .query({ keyword: 'E2E Inventory', lowStock: true, pageSize: 50 })
        .set(auth(inventoryStaffToken))
        .expect(200);

      const ids = res.body.data.items.map((i: { id: number }) => i.id);
      expect(ids).toContain(p2);
      expect(ids).not.toContain(p1);
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/inventory').expect(401);
    });
  });

  describe('POST /api/inventory/in', () => {
    it('手动入库：增加库存、更新成本价并写入 manual_in 流水', async () => {
      const res = await request(server)
        .post('/api/inventory/in')
        .set(auth(managerToken))
        .send({ productId: p1, qty: 5, costFen: 1200 })
        .expect(201);

      expect(res.body.data.product.stock).toBe(15);
      expect(res.body.data.product.costFen).toBe(1200);
      const log = res.body.data.log;
      expect(log.type).toBe('manual_in');
      expect(log.qty).toBe(5);
      expect(log.balance).toBe(15);
    });

    it('店员入库被拒 403', async () => {
      await request(server)
        .post('/api/inventory/in')
        .set(auth(staffToken))
        .send({ productId: p1, qty: 1 })
        .expect(403);
    });

    it('授予 Inventory permission 的店员可入库', async () => {
      const res = await request(server)
        .post('/api/inventory/in')
        .set(auth(inventoryStaffToken))
        .send({ productId: p3, qty: 1, costFen: 900 })
        .expect(201);

      expect(res.body.data.product.stock).toBe(11);
      expect(res.body.data.product.costFen).toBe(900);
      expect(res.body.data.log.operatorId).toBeDefined();
    });

    it('未携带 token 返回 401', async () => {
      await request(server)
        .post('/api/inventory/in')
        .send({ productId: p1, qty: 1 })
        .expect(401);
    });
  });

  describe('POST /api/inventory/out', () => {
    it('手动出库：扣减库存并写入 manual_out 流水（qty 为负）', async () => {
      const res = await request(server)
        .post('/api/inventory/out')
        .set(auth(managerToken))
        .send({ productId: p1, qty: 3 })
        .expect(201);

      expect(res.body.data.product.stock).toBe(12);
      expect(res.body.data.log.type).toBe('manual_out');
      expect(res.body.data.log.qty).toBe(-3);
      expect(res.body.data.log.balance).toBe(12);
    });

    it('出库超过库存返回 400', async () => {
      await request(server)
        .post('/api/inventory/out')
        .set(auth(managerToken))
        .send({ productId: p1, qty: 999 })
        .expect(400);

      const product = await prisma.product.findUnique({ where: { id: p1 } });
      expect(product?.stock).toBe(12);
    });

    it('店员出库被拒 403', async () => {
      await request(server)
        .post('/api/inventory/out')
        .set(auth(staffToken))
        .send({ productId: p1, qty: 1 })
        .expect(403);
    });
  });

  describe('POST /api/inventory/check', () => {
    it('盘点：以实盘数量调整库存，仅差异项写入 check 流水', async () => {
      const res = await request(server)
        .post('/api/inventory/check')
        .set(auth(managerToken))
        .send({
          items: [
            { productId: p1, countedQty: 20 },
            { productId: p2, countedQty: 1 },
          ],
        })
        .expect(201);

      expect(res.body.data.checked).toBe(2);
      expect(res.body.data.adjusted).toBe(1);

      // 盘点差异单：单据号 + 差异汇总
      const check = res.body.data.check;
      expect(check.checkNo).toMatch(/^CHK\d{17}$/);
      expect(check.itemCount).toBe(2);
      expect(check.diffCount).toBe(1);
      expect(check.items).toHaveLength(2);
      expect(check.operator.name).toBe('E2E P1-1 Manager');

      const p1Result = res.body.data.items.find(
        (i: { productId: number }) => i.productId === p1,
      );
      expect(p1Result.systemQty).toBe(12);
      expect(p1Result.countedQty).toBe(20);
      expect(p1Result.diffQty).toBe(8);

      // 差异金额按商品当前成本价计算（前面的手动入库已把 p1 成本改为 1200 fen）
      const p1CheckItem = check.items.find(
        (i: { productId: number }) => i.productId === p1,
      );
      expect(p1CheckItem.varianceFen).toBe(8 * 1200);
      expect(check.varianceFen).toBe(8 * 1200);

      const product = await prisma.product.findUnique({ where: { id: p1 } });
      expect(product?.stock).toBe(20);

      // 差异单可在列表与明细中回查
      const list = await request(server)
        .get('/api/inventory/checks')
        .set(auth(managerToken))
        .expect(200);
      expect(list.body.data.items[0].id).toBe(check.id);

      const detail = await request(server)
        .get(`/api/inventory/checks/${check.id}`)
        .set(auth(managerToken))
        .expect(200);
      expect(detail.body.data.items).toHaveLength(2);
    });

    it('差异单不存在返回 404', async () => {
      await request(server)
        .get('/api/inventory/checks/999999')
        .set(auth(managerToken))
        .expect(404);
    });

    it('店员盘点被拒 403', async () => {
      await request(server)
        .post('/api/inventory/check')
        .set(auth(staffToken))
        .send({ items: [{ productId: p1, countedQty: 1 }] })
        .expect(403);
    });
  });

  describe('GET /api/inventory/logs', () => {
    it('按商品查询流水（含商品与经办人，倒序）', async () => {
      const res = await request(server)
        .get('/api/inventory/logs')
        .query({ productId: p1, pageSize: 50 })
        .set(auth(inventoryStaffToken))
        .expect(200);

      const logs = res.body.data.items as Array<{
        type: string;
        qty: number;
        balance: number;
        product: { id: number; name: string };
        operator: { id: number; name: string };
      }>;
      const types = logs.map((l) => l.type);
      expect(types).toContain('manual_in');
      expect(types).toContain('manual_out');
      expect(types).toContain('check');
      expect(logs[0].product.id).toBe(p1);
      expect(logs[0].operator.name).toBe('E2E P1-1 Manager');
      const ids = res.body.data.items.map((l: { id: number }) => l.id);
      expect([...ids].sort((a: number, b: number) => b - a)).toEqual(ids);
    });

    it('按类型过滤流水', async () => {
      const res = await request(server)
        .get('/api/inventory/logs')
        .query({ productId: p1, type: 'manual_out', pageSize: 50 })
        .set(auth(inventoryStaffToken))
        .expect(200);

      const types = res.body.data.items.map((l: { type: string }) => l.type);
      expect(types.length).toBeGreaterThanOrEqual(1);
      expect(types.every((t: string) => t === 'manual_out')).toBe(true);
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/inventory/logs').expect(401);
    });
  });

  describe('销售出库', () => {
    it('收银下单扣减库存并写入 sale_out 流水', async () => {
      const before = await prisma.product.findUnique({ where: { id: p1 } });
      expect(before?.stock).toBe(20);

      const res = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId: p1, qty: 2 }],
          payChannel: 'cash',
        })
        .expect(201);
      createdOrderIds.push(res.body.data.id);

      const after = await prisma.product.findUnique({ where: { id: p1 } });
      expect(after?.stock).toBe(18);

      const log = await prisma.stockLog.findFirst({
        where: { productId: p1, type: 'sale_out', refId: res.body.data.id },
      });
      expect(log).not.toBeNull();
      expect(log?.qty).toBe(-2);
      expect(log?.balance).toBe(18);
      expect(log?.refType).toBe('order');
    });

    it('库存不足时下单返回 400 且不生成订单', async () => {
      const before = await prisma.product.findUnique({ where: { id: p2 } });
      expect(before?.stock).toBe(1);

      await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId: p2, qty: 5 }],
          payChannel: 'cash',
        })
        .expect(400);

      const after = await prisma.product.findUnique({ where: { id: p2 } });
      expect(after?.stock).toBe(1);
    });
  });
});
