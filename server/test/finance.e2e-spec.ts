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

const MANAGER_ACCOUNT = '92000040';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '92000041';
const STAFF_PASSWORD = 'Staff1234';

const BARCODE = '9200000000040';
const PRICE_FEN = 2500;
const COST_FEN = 500;
const PERIOD = '2020-01-15';
const AS_OF = '2020-01-20';

describe('Finance (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  let managerId: number;

  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdPurchaseOrderIds: number[] = [];
  const createdExpenseIds: number[] = [];
  let supplierId: number;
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
        name: 'E2E P2-1 Manager',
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
        name: 'E2E P2-1 Staff',
        passwordHash: staffHash,
        mustChangePassword: false,
        role: Role.staff,
      },
    });
    managerId = manager.id;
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

    const category = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Finance Category', sort: 42 })
      .expect(201);
    createdCategoryIds.push(category.body.data.id);

    const product = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Finance Product',
        categoryId: category.body.data.id,
        priceFen: PRICE_FEN,
        costFen: COST_FEN,
        stock: 20,
        barcode: BARCODE,
        onSale: true,
      })
      .expect(201);
    productId = product.body.data.id;
    createdProductIds.push(productId);

    const supplier = await prisma.supplier.create({
      data: { name: 'E2E Finance Supplier' },
    });
    supplierId = supplier.id;

    // 固定历史期间的订单，避免与并行套件的当日数据互相干扰
    const completed = await prisma.order.create({
      data: {
        orderNo: `SOFIN${randomUUID().slice(0, 12)}`,
        userId: staff.id,
        shiftId: null,
        subtotalFen: PRICE_FEN * 2,
        discountFen: 0,
        payableFen: PRICE_FEN * 2,
        payChannel: 'cash',
        status: 'completed',
        clientOrderNo: randomUUID(),
        createdAt: new Date(2020, 0, 15, 10, 0, 0),
        items: {
          create: [
            {
              productId,
              name: 'E2E Finance Product',
              priceFen: PRICE_FEN,
              qty: 2,
              amountFen: PRICE_FEN * 2,
            },
          ],
        },
      },
    });
    createdOrderIds.push(completed.id);

    const refunded = await prisma.order.create({
      data: {
        orderNo: `SOFIN${randomUUID().slice(0, 12)}`,
        userId: staff.id,
        shiftId: null,
        subtotalFen: PRICE_FEN,
        discountFen: 0,
        payableFen: PRICE_FEN,
        payChannel: 'cash',
        status: 'refunded',
        clientOrderNo: randomUUID(),
        createdAt: new Date(2020, 0, 10, 10, 0, 0),
        refundedAt: new Date(2020, 0, 15, 11, 0, 0),
        refundReason: 'E2E finance refund',
        refundedBy: managerId,
        refundedFen: PRICE_FEN,
        refundMethod: 'cash',
        restocked: true,
        items: {
          create: [
            {
              productId,
              name: 'E2E Finance Product',
              priceFen: PRICE_FEN,
              qty: 1,
              amountFen: PRICE_FEN,
            },
          ],
        },
      },
    });
    createdOrderIds.push(refunded.id);

    // 财务按退款明细统计，历史退款也要有 order_refund 记录
    await prisma.orderRefund.create({
      data: {
        orderId: refunded.id,
        amountFen: PRICE_FEN,
        method: 'cash',
        reason: 'E2E finance refund',
        restocked: true,
        refundedBy: managerId,
        createdAt: new Date(2020, 0, 15, 11, 0, 0),
      },
    });

    // 已完成采购（计入现金流出）与未完成采购（计入应付账款）
    const donePurchase = await prisma.purchaseOrder.create({
      data: {
        no: `POFIN${randomUUID().slice(0, 12)}`,
        supplierId,
        status: 'done',
        totalFen: 1000,
        createdBy: managerId,
        createdAt: new Date(2020, 0, 15, 9, 0, 0),
        items: {
          create: [{ productId, qty: 2, priceFen: 500, receivedQty: 2 }],
        },
      },
    });
    createdPurchaseOrderIds.push(donePurchase.id);

    const pendingPurchase = await prisma.purchaseOrder.create({
      data: {
        no: `POFIN${randomUUID().slice(0, 12)}`,
        supplierId,
        status: 'pending',
        totalFen: 2000,
        createdBy: managerId,
        createdAt: new Date(2020, 0, 18, 9, 0, 0),
        items: {
          create: [{ productId, qty: 4, priceFen: 500, receivedQty: 0 }],
        },
      },
    });
    createdPurchaseOrderIds.push(pendingPurchase.id);
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.orderItem.deleteMany({
        where: { orderId: { in: createdOrderIds } },
      });
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdPurchaseOrderIds.length > 0) {
      await prisma.purchaseItem.deleteMany({
        where: { purchaseOrderId: { in: createdPurchaseOrderIds } },
      });
      await prisma.purchaseOrder.deleteMany({
        where: { id: { in: createdPurchaseOrderIds } },
      });
    }
    if (createdExpenseIds.length > 0) {
      await prisma.financeExpense.deleteMany({
        where: { id: { in: createdExpenseIds } },
      });
    }
    if (supplierId) {
      await prisma.supplier.delete({ where: { id: supplierId } });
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

  describe('access control', () => {
    it('店员访问利润表返回 403', async () => {
      await request(server)
        .get('/api/finance/income-statement')
        .query({ from: PERIOD, to: PERIOD })
        .set(auth(staffToken))
        .expect(403);
    });

    it('未携带 token 返回 401', async () => {
      await request(server)
        .get('/api/finance/cash-flow')
        .query({ from: PERIOD, to: PERIOD })
        .expect(401);
    });
  });

  describe('POST /api/finance/expenses', () => {
    it('店长录入费用成功', async () => {
      const res = await request(server)
        .post('/api/finance/expenses')
        .set(auth(managerToken))
        .send({
          name: 'E2E Rent',
          amountFen: 300,
          date: PERIOD,
          note: 'Finance e2e',
        })
        .expect(201);

      createdExpenseIds.push(res.body.data.id);
      expect(res.body.data.name).toBe('E2E Rent');
      expect(res.body.data.amountFen).toBe(300);
      const expenseDate = new Date(res.body.data.date);
      expect(expenseDate.getFullYear()).toBe(2020);
      expect(expenseDate.getMonth()).toBe(0);
      expect(expenseDate.getDate()).toBe(15);
    });

    it('店员录入费用返回 403', async () => {
      await request(server)
        .post('/api/finance/expenses')
        .set(auth(staffToken))
        .send({ name: 'No', amountFen: 100, date: PERIOD })
        .expect(403);
    });

    it('费用金额必须大于 0', async () => {
      await request(server)
        .post('/api/finance/expenses')
        .set(auth(managerToken))
        .send({ name: 'Zero', amountFen: 0, date: PERIOD })
        .expect(400);
    });

    it('空白费用名称返回 400', async () => {
      await request(server)
        .post('/api/finance/expenses')
        .set(auth(managerToken))
        .send({ name: '   ', amountFen: 100, date: PERIOD })
        .expect(400);
    });

    it('按日期范围查询费用', async () => {
      const res = await request(server)
        .get('/api/finance/expenses')
        .query({ from: '2020-01-01', to: '2020-01-31' })
        .set(auth(managerToken))
        .expect(200);

      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe('E2E Rent');
      expect(res.body.data[0].amountFen).toBe(300);
    });
  });

  describe('GET /api/finance/income-statement', () => {
    it('按期间计算收入、成本、费用与净利润', async () => {
      const res = await request(server)
        .get('/api/finance/income-statement')
        .query({ from: PERIOD, to: PERIOD })
        .set(auth(managerToken))
        .expect(200);

      const report = res.body.data;
      expect(report.grossRevenueFen).toBe(PRICE_FEN * 2);
      expect(report.refundRevenueFen).toBe(PRICE_FEN);
      expect(report.revenueFen).toBe(PRICE_FEN * 2 - PRICE_FEN);
      expect(report.grossCogsFen).toBe(COST_FEN * 2);
      expect(report.refundCogsFen).toBe(COST_FEN);
      expect(report.cogsFen).toBe(COST_FEN * 2 - COST_FEN);
      expect(report.grossProfitFen).toBe(
        PRICE_FEN * 2 - PRICE_FEN - (COST_FEN * 2 - COST_FEN),
      );
      expect(report.expensesFen).toBe(300);
      expect(report.netProfitFen).toBe(
        PRICE_FEN * 2 - PRICE_FEN - (COST_FEN * 2 - COST_FEN) - 300,
      );
      expect(report.orderCount).toBe(1);
      expect(report.refundCount).toBe(1);
      expect(report.revenueByChannel.cash).toBe(PRICE_FEN);
      expect(report.refundByChannel.cash).toBe(PRICE_FEN);
      expect(report.expenses).toHaveLength(1);
    });

    it('部分退款只冲收入，不回补库存时不冲成本', async () => {
      const order = await prisma.order.create({
        data: {
          orderNo: `SOFPA${randomUUID().slice(0, 12)}`,
          userId: managerId,
          shiftId: null,
          subtotalFen: PRICE_FEN * 2,
          discountFen: 0,
          payableFen: PRICE_FEN * 2,
          payChannel: 'cash',
          status: 'partially_refunded',
          clientOrderNo: randomUUID(),
          createdAt: new Date(2020, 1, 10, 10, 0, 0),
          refundedAt: new Date(2020, 1, 10, 11, 0, 0),
          refundReason: 'E2E partial finance refund',
          refundedBy: managerId,
          refundedFen: PRICE_FEN,
          refundMethod: 'cash',
          restocked: false,
          items: {
            create: [
              {
                productId,
                name: 'E2E Finance Product',
                priceFen: PRICE_FEN,
                qty: 2,
                amountFen: PRICE_FEN * 2,
              },
            ],
          },
        },
      });
      createdOrderIds.push(order.id);

      await prisma.orderRefund.create({
        data: {
          orderId: order.id,
          amountFen: PRICE_FEN,
          method: 'cash',
          reason: 'E2E partial finance refund',
          restocked: false,
          refundedBy: managerId,
          createdAt: new Date(2020, 1, 10, 11, 0, 0),
        },
      });

      const res = await request(server)
        .get('/api/finance/income-statement')
        .query({ from: '2020-02-01', to: '2020-02-29' })
        .set(auth(managerToken))
        .expect(200);

      const report = res.body.data;
      expect(report.grossRevenueFen).toBe(PRICE_FEN * 2);
      expect(report.refundRevenueFen).toBe(PRICE_FEN);
      expect(report.revenueFen).toBe(PRICE_FEN);
      expect(report.grossCogsFen).toBe(COST_FEN * 2);
      expect(report.refundCogsFen).toBe(0);
      expect(report.cogsFen).toBe(COST_FEN * 2);
      expect(report.refundCount).toBe(1);
      expect(report.expensesFen).toBe(0);
    });

    it('退款按实际退款渠道归类，而不是订单原收款渠道', async () => {
      const order = await prisma.order.create({
        data: {
          orderNo: `SOFRC${randomUUID().slice(0, 12)}`,
          userId: managerId,
          shiftId: null,
          subtotalFen: PRICE_FEN,
          discountFen: 0,
          payableFen: PRICE_FEN,
          payChannel: 'cash',
          status: 'refunded',
          clientOrderNo: randomUUID(),
          createdAt: new Date(2020, 2, 10, 10, 0, 0),
          refundedAt: new Date(2020, 2, 11, 10, 0, 0),
          refundReason: 'E2E channel finance refund',
          refundedBy: managerId,
          refundedFen: PRICE_FEN,
          refundMethod: 'kpay',
          restocked: true,
          items: {
            create: [
              {
                productId,
                name: 'E2E Finance Product',
                priceFen: PRICE_FEN,
                qty: 1,
                amountFen: PRICE_FEN,
              },
            ],
          },
        },
      });
      createdOrderIds.push(order.id);

      await prisma.orderRefund.create({
        data: {
          orderId: order.id,
          amountFen: PRICE_FEN,
          method: 'kpay',
          reason: 'E2E channel finance refund',
          restocked: true,
          refundedBy: managerId,
          createdAt: new Date(2020, 2, 11, 10, 0, 0),
        },
      });

      const res = await request(server)
        .get('/api/finance/income-statement')
        .query({ from: '2020-03-01', to: '2020-03-31' })
        .set(auth(managerToken))
        .expect(200);

      expect(res.body.data.refundByChannel.kpay).toBe(PRICE_FEN);
      expect(res.body.data.refundByChannel.cash).toBe(0);
    });

    it('起始日期晚于结束日期返回 400', async () => {
      await request(server)
        .get('/api/finance/income-statement')
        .query({ from: AS_OF, to: PERIOD })
        .set(auth(managerToken))
        .expect(400);
    });
  });

  describe('GET /api/finance/cash-flow', () => {
    it('计算收款、退款、采购与费用现金流', async () => {
      const res = await request(server)
        .get('/api/finance/cash-flow')
        .query({ from: PERIOD, to: PERIOD })
        .set(auth(managerToken))
        .expect(200);

      const report = res.body.data;
      expect(report.operatingInflowFen).toBe(PRICE_FEN * 2);
      expect(report.refundOutflowFen).toBe(PRICE_FEN);
      expect(report.purchaseOutflowFen).toBe(1000);
      expect(report.expenseOutflowFen).toBe(300);
      expect(report.netCashFlowFen).toBe(
        PRICE_FEN * 2 - PRICE_FEN - 1000 - 300,
      );
      expect(report.inflowByChannel.cash).toBe(PRICE_FEN * 2);
      expect(report.refundByChannel.cash).toBe(PRICE_FEN);
    });

    it('缺少日期参数返回 400', async () => {
      await request(server)
        .get('/api/finance/cash-flow')
        .set(auth(managerToken))
        .expect(400);
    });
  });

  describe('GET /api/finance/balance-sheet', () => {
    it('按时间点计算货币资金、应付账款与资产权益恒等式', async () => {
      const res = await request(server)
        .get('/api/finance/balance-sheet')
        .query({ asOf: AS_OF })
        .set(auth(managerToken))
        .expect(200);

      const report = res.body.data;
      expect(report.cashFen).toBe(
        PRICE_FEN * 2 + PRICE_FEN - PRICE_FEN - 1000 - 300,
      );
      expect(report.cashBreakdown.collectionsFen).toBe(PRICE_FEN * 3);
      expect(report.cashBreakdown.refundsFen).toBe(PRICE_FEN);
      expect(report.cashBreakdown.purchasesFen).toBe(1000);
      expect(report.cashBreakdown.expensesFen).toBe(300);
      expect(report.accountsPayableFen).toBe(2000);
      expect(report.totalLiabilitiesFen).toBe(2000);
      expect(report.totalAssetsFen).toBe(report.cashFen + report.inventoryFen);
      expect(report.ownerEquityFen).toBe(
        report.totalAssetsFen - report.totalLiabilitiesFen,
      );
    });

    it('缺少 asOf 时按当前时间返回', async () => {
      const res = await request(server)
        .get('/api/finance/balance-sheet')
        .set(auth(managerToken))
        .expect(200);

      expect(typeof res.body.data.asOf).toBe('string');
      expect(res.body.data.totalAssetsFen).toBe(
        res.body.data.cashFen + res.body.data.inventoryFen,
      );
    });
  });
});
