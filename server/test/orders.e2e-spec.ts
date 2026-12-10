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

const MANAGER_ACCOUNT = '90000006';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '90000007';
const STAFF_PASSWORD = 'Staff1234';

const BARCODE = '9000000000020';
const PRICE_FEN = 2500;

describe('Orders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  let superAdminToken: string;
  let staffId: number;
  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdOrderNos: string[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  let productId: number;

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
        name: 'E2E P0-5 Manager',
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
        name: 'E2E P0-5 Staff',
        passwordHash: staffHash,
        mustChangePassword: false,
        role: Role.staff,
      },
    });
    staffId = staff.id;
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

    // 店员开始当班，以便订单归属班次
    await request(server)
      .post('/api/shifts/start')
      .set(auth(staffToken))
      .expect(201);

    // 确定性渠道状态：现金、Kpay 启用；Trusty 停用（渠道配置只有超级管理员能改）
    const superAdmin = await loginSuperAdmin(prisma, server, '90000023');
    superAdminToken = superAdmin.token;
    createdUserIds.push(superAdmin.id);

    await request(server)
      .patch('/api/payment-accounts/cash')
      .set(auth(superAdminToken))
      .send({ enabled: true })
      .expect(200);
    await request(server)
      .patch('/api/payment-accounts/kpay')
      .set(auth(superAdminToken))
      .send({ enabled: true })
      .expect(200);
    await request(server)
      .patch('/api/payment-accounts/trusty')
      .set(auth(superAdminToken))
      .send({ enabled: false })
      .expect(200);

    const category = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Order Category', sort: 40 })
      .expect(201);
    createdCategoryIds.push(category.body.data.id);

    const product = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Order Product',
        categoryId: category.body.data.id,
        priceFen: PRICE_FEN,
        stock: 100,
        barcode: BARCODE,
        onSale: true,
      })
      .expect(201);
    productId = product.body.data.id;
    createdProductIds.push(productId);
  });

  afterAll(async () => {
    // 除本套件记录的订单外，兜底清理归属本套件用户的所有订单，
    // 避免测试用户被删除后留下孤儿订单（外键 order_user_id_fkey 也会拦截）。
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
    if (createdProductIds.length > 0 || createdUserIds.length > 0) {
      await prisma.stockLog.deleteMany({
        where: {
          OR: [
            ...(createdProductIds.length > 0
              ? [{ productId: { in: createdProductIds } }]
              : []),
            ...(createdUserIds.length > 0
              ? [{ operatorId: { in: createdUserIds } }]
              : []),
          ],
        },
      });
    }
    if (createdProductIds.length > 0) {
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
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  function remember(order: { id: number; orderNo?: string }) {
    createdOrderIds.push(order.id);
    if (order.orderNo) {
      createdOrderNos.push(order.orderNo);
    }
  }

  describe('POST /api/orders', () => {
    it('创建订单：服务端重算金额、写入明细快照并归属班次', async () => {
      const res = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty: 2, priceFen: 1 }],
          payChannel: 'cash',
        })
        .expect(201);

      const order = res.body.data;
      remember(order);

      expect(order.orderNo).toMatch(/^SO\d{18}$/);
      expect(order.subtotalFen).toBe(PRICE_FEN * 2);
      expect(order.payableFen).toBe(PRICE_FEN * 2);
      expect(order.discountFen).toBe(0);
      expect(order.user.id).toBe(staffId);
      expect(order.shiftId).toBeTruthy();
      expect(order.items).toHaveLength(1);
      expect(order.items[0]).toMatchObject({
        name: 'E2E Order Product',
        priceFen: PRICE_FEN,
        qty: 2,
        amountFen: PRICE_FEN * 2,
      });
    });

    it('重复 clientOrderNo 幂等返回同一订单', async () => {
      const clientOrderNo = randomUUID();
      const first = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo,
          items: [{ productId, qty: 1 }],
          payChannel: 'cash',
        })
        .expect(201);
      remember(first.body.data);

      const second = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo,
          items: [{ productId, qty: 1 }],
          payChannel: 'cash',
        })
        .expect(201);

      expect(second.body.data.id).toBe(first.body.data.id);
      const count = await prisma.order.count({ where: { clientOrderNo } });
      expect(count).toBe(1);
    });

    it('折扣金额生效：payable = subtotal - discount', async () => {
      const res = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty: 2 }],
          payChannel: 'cash',
          discountFen: 500,
        })
        .expect(201);

      const order = res.body.data;
      remember(order);
      expect(order.subtotalFen).toBe(PRICE_FEN * 2);
      expect(order.discountFen).toBe(500);
      expect(order.payableFen).toBe(PRICE_FEN * 2 - 500);
    });

    it('折扣超过应收金额返回 400', async () => {
      await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty: 1 }],
          payChannel: 'cash',
          discountFen: PRICE_FEN + 1,
        })
        .expect(400);
    });

    it('空明细返回 400', async () => {
      await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [],
          payChannel: 'cash',
        })
        .expect(400);
    });

    it('未启用的收款渠道返回 400', async () => {
      await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty: 1 }],
          payChannel: 'trusty',
        })
        .expect(400);
    });

    it('三方渠道带凭证下单成功', async () => {
      const res = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty: 1 }],
          payChannel: 'kpay',
          proofUrl: '/uploads/e2e-proof.png',
        })
        .expect(201);

      const order = res.body.data;
      remember(order);
      expect(order.payChannel).toBe('kpay');
      expect(order.proofUrl).toBe('/uploads/e2e-proof.png');
    });

    it('未携带 token 返回 401', async () => {
      await request(server)
        .post('/api/orders')
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty: 1 }],
          payChannel: 'cash',
        })
        .expect(401);
    });
  });

  describe('POST /api/orders/:id/refund', () => {
    async function createCashOrder(qty: number) {
      const res = await request(server)
        .post('/api/orders')
        .set(auth(staffToken))
        .send({
          clientOrderNo: randomUUID(),
          items: [{ productId, qty }],
          payChannel: 'cash',
        })
        .expect(201);
      remember(res.body.data);
      return res.body.data;
    }

    it('店长整单退款：默认回补库存、写 refund_in 流水并留存原因', async () => {
      const order = await createCashOrder(3);
      const before = await prisma.product.findUnique({
        where: { id: productId },
      });

      const res = await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Customer changed mind', refundMethod: 'cash' })
        .expect(201);

      const refunded = res.body.data;
      expect(refunded.status).toBe('refunded');
      expect(refunded.refundReason).toBe('Customer changed mind');
      expect(refunded.refundMethod).toBe('cash');
      expect(refunded.refundedFen).toBe(order.payableFen);
      expect(refunded.restocked).toBe(true);
      expect(refunded.refundedBy).toBeTruthy();
      expect(refunded.refundedAt).toBeTruthy();
      expect(refunded.refundedByUser.name).toBe('E2E P0-5 Manager');

      const after = await prisma.product.findUnique({
        where: { id: productId },
      });
      expect(after!.stock).toBe(before!.stock + 3);

      const log = await prisma.stockLog.findFirst({
        where: {
          productId,
          type: 'refund_in',
          refType: 'refund',
          refId: order.id,
        },
      });
      expect(log).toMatchObject({ qty: 3, balance: after!.stock });
    });

    it('店长可选择不回补库存', async () => {
      const order = await createCashOrder(2);
      const before = await prisma.product.findUnique({
        where: { id: productId },
      });

      const res = await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Damaged goods', refundMethod: 'kpay', restock: false })
        .expect(201);

      expect(res.body.data.status).toBe('refunded');
      expect(res.body.data.refundMethod).toBe('kpay');
      expect(res.body.data.refundedFen).toBe(order.payableFen);
      expect(res.body.data.restocked).toBe(false);

      const after = await prisma.product.findUnique({
        where: { id: productId },
      });
      expect(after!.stock).toBe(before!.stock);
      const log = await prisma.stockLog.findFirst({
        where: { productId, type: 'refund_in', refId: order.id },
      });
      expect(log).toBeNull();
    });

    it('部分退款不回补库存，退完剩余后才整单回补', async () => {
      const order = await createCashOrder(3);
      const before = await prisma.product.findUnique({
        where: { id: productId },
      });

      const first = await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({
          reason: 'Partial goodwill refund',
          amountFen: 3150,
          refundMethod: 'kpay',
        })
        .expect(201);

      expect(first.body.data.status).toBe('partially_refunded');
      expect(first.body.data.refundedFen).toBe(3150);
      expect(first.body.data.refundMethod).toBe('kpay');
      expect(first.body.data.restocked).toBe(false);
      expect(first.body.data.refunds).toHaveLength(1);
      expect(first.body.data.refunds[0]).toMatchObject({
        amountFen: 3150,
        method: 'kpay',
        reason: 'Partial goodwill refund',
        restocked: false,
      });

      const mid = await prisma.product.findUnique({ where: { id: productId } });
      expect(mid!.stock).toBe(before!.stock);

      const second = await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Refund the balance', refundMethod: 'cash' })
        .expect(201);

      expect(second.body.data.status).toBe('refunded');
      expect(second.body.data.refundedFen).toBe(order.payableFen);
      expect(second.body.data.restocked).toBe(true);
      expect(second.body.data.refunds).toHaveLength(2);

      const after = await prisma.product.findUnique({
        where: { id: productId },
      });
      expect(after!.stock).toBe(before!.stock + 3);

      const log = await prisma.stockLog.findFirst({
        where: { productId, type: 'refund_in', refId: order.id },
      });
      expect(log).toMatchObject({ qty: 3, balance: after!.stock });
    });

    it('超过门店退款时效返回 403，且不写入退款记录', async () => {
      const order = await createCashOrder(1);
      const store = await prisma.store.findFirst({ orderBy: { id: 'asc' } });
      expect(store).toBeTruthy();

      try {
        await prisma.store.update({
          where: { id: store!.id },
          data: { refundWindowHours: 1 },
        });
        await prisma.order.update({
          where: { id: order.id },
          data: { createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        });

        const res = await request(server)
          .post(`/api/orders/${order.id}/refund`)
          .set(auth(managerToken))
          .send({ reason: 'Late refund' })
          .expect(403);
        expect(res.body.message).toContain('Refund window has expired');

        const refunds = await prisma.orderRefund.count({
          where: { orderId: order.id },
        });
        expect(refunds).toBe(0);
      } finally {
        await prisma.store.update({
          where: { id: store!.id },
          data: { refundWindowHours: store!.refundWindowHours },
        });
      }
    });

    it('退款时效设为 0 时允许退较早的订单', async () => {
      const order = await createCashOrder(2);
      const store = await prisma.store.findFirst({ orderBy: { id: 'asc' } });
      expect(store).toBeTruthy();

      try {
        await prisma.store.update({
          where: { id: store!.id },
          data: { refundWindowHours: 0 },
        });
        await prisma.order.update({
          where: { id: order.id },
          data: { createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        });

        const res = await request(server)
          .post(`/api/orders/${order.id}/refund`)
          .set(auth(managerToken))
          .send({ reason: 'Unlimited window', refundMethod: 'cash' })
          .expect(201);
        expect(res.body.data.status).toBe('refunded');
      } finally {
        await prisma.store.update({
          where: { id: store!.id },
          data: { refundWindowHours: store!.refundWindowHours },
        });
      }
    });

    it('部分退款金额超过剩余金额返回 400', async () => {
      const order = await createCashOrder(1);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Too much', amountFen: order.payableFen + 1 })
        .expect(400);

      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Zero', amountFen: 0 })
        .expect(400);
    });

    it('部分退款不允许同时回补库存', async () => {
      const order = await createCashOrder(2);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({
          reason: 'Partial with restock',
          amountFen: 3500,
          restock: true,
        })
        .expect(400);
    });

    it('退款渠道非法或已在 Settings 停用均返回 400', async () => {
      const order = await createCashOrder(1);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Bad route', refundMethod: 'card' })
        .expect(400);

      const disabledOrder = await createCashOrder(1);
      const res = await request(server)
        .post(`/api/orders/${disabledOrder.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Closed channel', refundMethod: 'trusty' })
        .expect(400);
      expect(res.body.message).toContain('disabled in Settings');
    });

    it('店员发起退款返回 403', async () => {
      const order = await createCashOrder(1);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(staffToken))
        .send({ reason: 'Not allowed' })
        .expect(403);
    });

    it('重复退款返回 409', async () => {
      const order = await createCashOrder(1);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'First refund' })
        .expect(201);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: 'Second refund' })
        .expect(409);
    });

    it('缺少退款原因返回 400', async () => {
      const order = await createCashOrder(1);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .set(auth(managerToken))
        .send({ reason: '   ' })
        .expect(400);
    });

    it('订单不存在返回 404', async () => {
      await request(server)
        .post('/api/orders/999999999/refund')
        .set(auth(managerToken))
        .send({ reason: 'No such order' })
        .expect(404);
    });

    it('未携带 token 返回 401', async () => {
      const order = await createCashOrder(1);
      await request(server)
        .post(`/api/orders/${order.id}/refund`)
        .send({ reason: 'No token' })
        .expect(401);
    });
  });

  describe('GET /api/orders', () => {
    it('range=today 返回今日订单', async () => {
      const res = await request(server)
        .get('/api/orders')
        .query({ range: 'today', pageSize: 50 })
        .set(auth(staffToken))
        .expect(200);

      expect(res.body.data.total).toBeGreaterThanOrEqual(1);
      const ids = res.body.data.items.map((o: { id: number }) => o.id);
      expect(ids).toEqual(expect.arrayContaining([createdOrderIds[0]]));
    });

    it('按收款渠道过滤', async () => {
      const res = await request(server)
        .get('/api/orders')
        .query({ payChannel: 'kpay', pageSize: 50 })
        .set(auth(staffToken))
        .expect(200);

      const channels = res.body.data.items.map(
        (o: { payChannel: string }) => o.payChannel,
      );
      expect(channels.length).toBeGreaterThanOrEqual(1);
      expect(channels.every((c: string) => c === 'kpay')).toBe(true);
    });

    it('按应收金额区间过滤', async () => {
      const res = await request(server)
        .get('/api/orders')
        .query({ minFen: PRICE_FEN * 2, maxFen: PRICE_FEN * 2, pageSize: 50 })
        .set(auth(staffToken))
        .expect(200);

      const amounts = res.body.data.items.map(
        (o: { payableFen: number }) => o.payableFen,
      );
      expect(amounts.length).toBeGreaterThanOrEqual(1);
      expect(amounts.every((a: number) => a === PRICE_FEN * 2)).toBe(true);
      const ids = res.body.data.items.map((o: { id: number }) => o.id);
      expect(ids).toEqual(expect.arrayContaining([createdOrderIds[0]]));
    });

    it('按自定义日期区间过滤：本地日边界含当天，区间外为空', async () => {
      const now = new Date();
      const pad = (value: number) => value.toString().padStart(2, '0');
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

      const res = await request(server)
        .get('/api/orders')
        .query({ fromDate: today, toDate: today, pageSize: 50 })
        .set(auth(staffToken))
        .expect(200);
      const ids = res.body.data.items.map((o: { id: number }) => o.id);
      expect(ids).toEqual(expect.arrayContaining([createdOrderIds[0]]));

      const empty = await request(server)
        .get('/api/orders')
        .query({ fromDate: '2000-01-01', toDate: '2000-01-02', pageSize: 50 })
        .set(auth(staffToken))
        .expect(200);
      expect(empty.body.data.total).toBe(0);
    });

    it('起始日期晚于结束日期返回 400', async () => {
      await request(server)
        .get('/api/orders')
        .query({ fromDate: '2026-05-10', toDate: '2026-05-01' })
        .set(auth(staffToken))
        .expect(400);
    });

    it('金额下限大于上限返回 400', async () => {
      await request(server)
        .get('/api/orders')
        .query({ minFen: PRICE_FEN * 2, maxFen: PRICE_FEN })
        .set(auth(staffToken))
        .expect(400);
    });
  });

  describe('GET /api/orders/export', () => {
    const now = Date.now();
    const from = new Date(now - 86_400_000).toISOString();
    const to = new Date(now + 86_400_000).toISOString();

    it('导出 CSV：UTF-8 BOM、含表头与订单号', async () => {
      const res = await request(server)
        .get('/api/orders/export')
        .query({ from, to })
        .set(auth(staffToken))
        .expect(200);

      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.headers['content-disposition']).toContain('.csv');
      // 文件名带门店名与起止日期，并同时给出 UTF-8 形式
      expect(res.headers['content-disposition']).toMatch(
        /filename="orders_.+_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv"/,
      );
      expect(res.headers['content-disposition']).toContain("filename*=UTF-8''");
      expect(res.text.charCodeAt(0)).toBe(0xfeff);
      expect(res.text).toContain('Order No');
      expect(res.text).toContain(createdOrderNos[0]);
    });

    it('空时间段返回 400 提示', async () => {
      await request(server)
        .get('/api/orders/export')
        .query({
          from: '1970-01-02T00:00:00.000Z',
          to: '1970-01-03T00:00:00.000Z',
        })
        .set(auth(staffToken))
        .expect(400);
    });

    it('起始时间晚于结束时间返回 400', async () => {
      await request(server)
        .get('/api/orders/export')
        .query({
          from: '2026-12-02T00:00:00.000Z',
          to: '2026-12-01T00:00:00.000Z',
        })
        .set(auth(staffToken))
        .expect(400);
    });

    it('未携带 token 返回 401', async () => {
      await request(server)
        .get('/api/orders/export')
        .query({ from, to })
        .expect(401);
    });
  });

  describe('GET /api/orders/:id', () => {
    it('返回订单详情', async () => {
      const res = await request(server)
        .get(`/api/orders/${createdOrderIds[0]}`)
        .set(auth(staffToken))
        .expect(200);
      expect(res.body.data.id).toBe(createdOrderIds[0]);
      expect(Array.isArray(res.body.data.items)).toBe(true);
    });

    it('订单不存在返回 404', async () => {
      await request(server)
        .get('/api/orders/999999999')
        .set(auth(staffToken))
        .expect(404);
    });
  });

  describe('收款渠道配置', () => {
    it('GET /api/payment-accounts 返回 4 个渠道且现金启用', async () => {
      const res = await request(server)
        .get('/api/payment-accounts')
        .set(auth(staffToken))
        .expect(200);

      const channels = res.body.data.map(
        (a: { channel: string }) => a.channel,
      );
      expect(channels).toEqual(['cash', 'kpay', 'wave', 'trusty']);
      const cash = res.body.data.find(
        (a: { channel: string }) => a.channel === 'cash',
      );
      expect(cash.enabled).toBe(true);
    });

    it('店员修改收款渠道返回 403', async () => {
      await request(server)
        .patch('/api/payment-accounts/cash')
        .set(auth(staffToken))
        .send({ enabled: true })
        .expect(403);
    });

    it('店长修改收款渠道返回 403', async () => {
      await request(server)
        .patch('/api/payment-accounts/cash')
        .set(auth(managerToken))
        .send({ enabled: true })
        .expect(403);
    });

    it('超级管理员修改收款渠道成功', async () => {
      const res = await request(server)
        .patch('/api/payment-accounts/wave')
        .set(auth(superAdminToken))
        .send({ merchantNo: 'W-E2E', enabled: true })
        .expect(200);
      expect(res.body.data.merchantNo).toBe('W-E2E');
      expect(res.body.data.enabled).toBe(true);
    });
  });
});
