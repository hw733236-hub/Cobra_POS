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

const MANAGER_ACCOUNT = '91000030';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '91000031';
const STAFF_PASSWORD = 'Staff1234';

const BARCODE = '9100000000030';
const PRICE_FEN = 3000;

describe('Shifts / shift close (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  let superAdminToken: string;
  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];

  let productId: number;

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
        name: 'E2E P0-7 Shift Manager',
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
        name: 'E2E P0-7 Shift Staff',
        passwordHash: staffHash,
        mustChangePassword: false,
        role: Role.staff,
      },
    });
    createdUserIds.push(manager.id, staff.id);

    // 清理历史运行可能遗留的未结束班次，保证本套件能重新开班
    await prisma.shift.deleteMany({
      where: { userId: { in: [manager.id, staff.id] }, status: 'open' },
    });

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

    // 确定性渠道状态：现金、Kpay 启用（渠道配置只有超级管理员能改）
    const superAdmin = await loginSuperAdmin(prisma, server, '90000021');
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

    const category = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Shift Category', sort: 41 })
      .expect(201);
    createdCategoryIds.push(category.body.data.id);

    const product = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Shift Product',
        categoryId: category.body.data.id,
        priceFen: PRICE_FEN,
        stock: 50,
        barcode: BARCODE,
        onSale: true,
      })
      .expect(201);
    productId = product.body.data.id;
    createdProductIds.push(productId);
  });

  afterAll(async () => {
    // 兜底清理归属本套件用户的订单（含明细），避免外键与孤儿数据。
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

  it('交班汇总包含现金应收并驱动现金差异计算', async () => {
    await request(server)
      .post('/api/shifts/start')
      .set(auth(staffToken))
      .expect(201);

    const order = await request(server)
      .post('/api/orders')
      .set(auth(staffToken))
      .send({
        clientOrderNo: randomUUID(),
        items: [{ productId, qty: 2 }],
        payChannel: 'cash',
      })
      .expect(201);
    createdOrderIds.push(order.body.data.id);
    expect(order.body.data.payableFen).toBe(PRICE_FEN * 2);

    const current = await request(server)
      .get('/api/shifts/current')
      .set(auth(staffToken))
      .expect(200);

    const summary = current.body.data;
    expect(summary.cashFen).toBe(PRICE_FEN * 2);
    expect(summary.refundFen).toBe(0);
    expect(summary.cashRefundFen).toBe(0);
    expect(summary.totalFen).toBe(PRICE_FEN * 2);
    expect(summary.orderCount).toBe(1);
    expect(summary.expectedCashFen).toBe(PRICE_FEN * 2);
  });

  it('未录入实盘现金返回 400', async () => {
    const current = await request(server)
      .get('/api/shifts/current')
      .set(auth(staffToken))
      .expect(200);

    await request(server)
      .patch(`/api/shifts/${current.body.data.shiftId}/end`)
      .set(auth(staffToken))
      .send({})
      .expect(400);
  });

  it('存在差异但未填备注返回 400', async () => {
    const current = await request(server)
      .get('/api/shifts/current')
      .set(auth(staffToken))
      .expect(200);

    await request(server)
      .patch(`/api/shifts/${current.body.data.shiftId}/end`)
      .set(auth(staffToken))
      .send({ cashCountedFen: PRICE_FEN * 2 + 200 })
      .expect(400);
  });

  it('差异 + 备注可交班并落库差异', async () => {
    const current = await request(server)
      .get('/api/shifts/current')
      .set(auth(staffToken))
      .expect(200);
    const shiftId = current.body.data.shiftId;

    const ended = await request(server)
      .patch(`/api/shifts/${shiftId}/end`)
      .set(auth(staffToken))
      .send({ cashCountedFen: PRICE_FEN * 2 + 200, diffNote: 'Till over by 200' })
      .expect(200);

    expect(ended.body.data.shift.status).toBe('closed');
    expect(ended.body.data.shift.cashCountedFen).toBe(PRICE_FEN * 2 + 200);
    expect(ended.body.data.shift.cashDiffFen).toBe(200);
    expect(ended.body.data.shift.diffNote).toBe('Till over by 200');
    expect(ended.body.data.summary.totalFen).toBe(PRICE_FEN * 2);
    expect(ended.body.data.summary.expectedCashFen).toBe(PRICE_FEN * 2);
  });

  it('重复交班返回 409', async () => {
    const closed = await prisma.shift.findFirst({
      where: { userId: { in: createdUserIds } },
      orderBy: { id: 'desc' },
    });
    expect(closed).not.toBeNull();

    await request(server)
      .patch(`/api/shifts/${closed!.id}/end`)
      .set(auth(staffToken))
      .send({ cashCountedFen: 0 })
      .expect(409);
  });

  it('退款计入班次汇总：现金退款抵减应收现金，银行退款不扣现金', async () => {
    await request(server)
      .post('/api/shifts/start')
      .set(auth(staffToken))
      .expect(201);

    const cashOrder = await request(server)
      .post('/api/orders')
      .set(auth(staffToken))
      .send({
        clientOrderNo: randomUUID(),
        items: [{ productId, qty: 2 }],
        payChannel: 'cash',
      })
      .expect(201);
    createdOrderIds.push(cashOrder.body.data.id);

    const bankOrder = await request(server)
      .post('/api/orders')
      .set(auth(staffToken))
      .send({
        clientOrderNo: randomUUID(),
        items: [{ productId, qty: 1 }],
        payChannel: 'cash',
      })
      .expect(201);
    createdOrderIds.push(bankOrder.body.data.id);

    const partialOrder = await request(server)
      .post('/api/orders')
      .set(auth(staffToken))
      .send({
        clientOrderNo: randomUUID(),
        items: [{ productId, qty: 2 }],
        payChannel: 'cash',
      })
      .expect(201);
    createdOrderIds.push(partialOrder.body.data.id);

    await request(server)
      .post(`/api/orders/${cashOrder.body.data.id}/refund`)
      .set(auth(managerToken))
      .send({ reason: 'E2E cash refund', refundMethod: 'cash' })
      .expect(201);

    await request(server)
      .post(`/api/orders/${bankOrder.body.data.id}/refund`)
      .set(auth(managerToken))
      .send({ reason: 'E2E Kpay refund', refundMethod: 'kpay' })
      .expect(201);

    await request(server)
      .post(`/api/orders/${partialOrder.body.data.id}/refund`)
      .set(auth(managerToken))
      .send({
        reason: 'E2E partial cash refund',
        amountFen: PRICE_FEN,
        refundMethod: 'cash',
      })
      .expect(201);

    const current = await request(server)
      .get('/api/shifts/current')
      .set(auth(staffToken))
      .expect(200);

    const summary = current.body.data;
    // 退款订单仍保留毛收款，退款单独统计；现金退款（含部分退款）才抵减钱箱。
    expect(summary.cashFen).toBe(PRICE_FEN * 5);
    expect(summary.refundFen).toBe(PRICE_FEN * 4);
    expect(summary.cashRefundFen).toBe(PRICE_FEN * 3);
    expect(summary.grossFen).toBe(PRICE_FEN * 5);
    // PRD 4.20：合计 = 收款合计 − 退款合计
    expect(summary.totalFen).toBe(PRICE_FEN);
    expect(summary.orderCount).toBe(3);
    expect(summary.expectedCashFen).toBe(PRICE_FEN * 2);
  });

  it('三方渠道缺凭证订单单独提示待人工确认', async () => {
    const kpayOrder = await request(server)
      .post('/api/orders')
      .set(auth(staffToken))
      .send({
        clientOrderNo: randomUUID(),
        items: [{ productId, qty: 1 }],
        payChannel: 'kpay',
      })
      .expect(201);
    createdOrderIds.push(kpayOrder.body.data.id);

    const withProof = await request(server)
      .post('/api/orders')
      .set(auth(staffToken))
      .send({
        clientOrderNo: randomUUID(),
        items: [{ productId, qty: 1 }],
        payChannel: 'kpay',
        proofUrl: '/uploads/e2e-proof.png',
      })
      .expect(201);
    createdOrderIds.push(withProof.body.data.id);

    const current = await request(server)
      .get('/api/shifts/current')
      .set(auth(staffToken))
      .expect(200);

    const summary = current.body.data;
    expect(summary.missingProofCount).toBe(1);
    expect(summary.missingProofFen).toBe(PRICE_FEN);
  });

  it('非本人班次拒绝操作', async () => {
    // 店长开始当班，店员尝试结束店长的班次
    const managerShift = await request(server)
      .post('/api/shifts/start')
      .set(auth(managerToken))
      .expect(201);
    const managerShiftId = managerShift.body.data.id;

    await request(server)
      .patch(`/api/shifts/${managerShiftId}/end`)
      .set(auth(staffToken))
      .send({ cashCountedFen: 0 })
      .expect(403);
  });

  it('未携带 token 返回 401', async () => {
    await request(server).get('/api/shifts/current').expect(401);
  });
});
