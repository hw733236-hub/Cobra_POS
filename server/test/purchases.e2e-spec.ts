import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

const MANAGER_ACCOUNT = '90000010';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '90000011';
const STAFF_PASSWORD = 'Staff1234';
const SUPPLY_STAFF_ACCOUNT = '90000013';
const SUPPLY_STAFF_PASSWORD = 'Supply123';

const P1_BARCODE = '9000000000040';
const P2_BARCODE = '9000000000041';

describe('Suppliers & Purchases (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  let supplyStaffToken: string;
  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdSupplierIds: number[] = [];
  const createdPurchaseIds: number[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  let p1: number;
  let p2: number;
  let supplierId: number;
  let purchaseId: number;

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
    const supplyStaffHash = await bcrypt.hash(SUPPLY_STAFF_PASSWORD, 10);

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
        name: 'E2E P1-2 Manager',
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
        canManagePurchases: false,
        canManageSuppliers: false,
      },
      create: {
        account: STAFF_ACCOUNT,
        name: 'E2E P1-2 Staff',
        passwordHash: staffHash,
        mustChangePassword: false,
        role: Role.staff,
      },
    });
    const supplyStaff = await prisma.user.upsert({
      where: { account: SUPPLY_STAFF_ACCOUNT },
      update: {
        passwordHash: supplyStaffHash,
        mustChangePassword: false,
        status: UserStatus.active,
        role: Role.staff,
        canManagePurchases: true,
        canManageSuppliers: true,
      },
      create: {
        account: SUPPLY_STAFF_ACCOUNT,
        name: 'E2E P1-2 Supply Staff',
        passwordHash: supplyStaffHash,
        mustChangePassword: false,
        role: Role.staff,
        canManagePurchases: true,
        canManageSuppliers: true,
      },
    });
    createdUserIds.push(manager.id, staff.id, supplyStaff.id);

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

    const supplyStaffLogin = await request(server)
      .post('/api/auth/login')
      .send({
        account: SUPPLY_STAFF_ACCOUNT,
        password: SUPPLY_STAFF_PASSWORD,
      })
      .expect(201);
    supplyStaffToken = supplyStaffLogin.body.data.accessToken;
    // Stock 为原子开关：有 purchases + suppliers 即视为整块库存采购模块
    expect(supplyStaffLogin.body.data.user.permissions).toEqual([
      'inventory',
      'purchases',
      'suppliers',
    ]);

    const category = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Purchase Category', sort: 61 })
      .expect(201);
    createdCategoryIds.push(category.body.data.id);

    const normal = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Purchase Normal',
        categoryId: category.body.data.id,
        priceFen: 5000,
        costFen: 2000,
        stock: 10,
        safetyStock: 5,
        barcode: P1_BARCODE,
      })
      .expect(201);
    p1 = normal.body.data.id;
    createdProductIds.push(p1);

    const second = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Purchase Second',
        categoryId: category.body.data.id,
        priceFen: 3000,
        costFen: 1000,
        stock: 5,
        safetyStock: 2,
        barcode: P2_BARCODE,
      })
      .expect(201);
    p2 = second.body.data.id;
    createdProductIds.push(p2);
  });

  afterAll(async () => {
    if (createdPurchaseIds.length > 0) {
      await prisma.purchaseItem.deleteMany({
        where: { purchaseOrderId: { in: createdPurchaseIds } },
      });
      await prisma.purchaseOrder.deleteMany({
        where: { id: { in: createdPurchaseIds } },
      });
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
    if (createdSupplierIds.length > 0) {
      await prisma.supplier.deleteMany({
        where: { id: { in: createdSupplierIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.shift.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.stockLog.deleteMany({
        where: { operatorId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  describe('Suppliers', () => {
    it('创建供应商（店长）', async () => {
      const res = await request(server)
        .post('/api/suppliers')
        .set(auth(managerToken))
        .send({
          name: 'E2E Supplier',
          contact: 'Alice',
          phone: '123456',
          address: 'No.1 Rd',
          note: 'vip',
        })
        .expect(201);

      supplierId = res.body.data.id;
      createdSupplierIds.push(supplierId);
      expect(res.body.data.name).toBe('E2E Supplier');
      expect(res.body.data.status).toBe(true);
    });

    it('按关键词查询供应商', async () => {
      const res = await request(server)
        .get('/api/suppliers')
        .query({ keyword: 'E2E Supplier', pageSize: 50 })
        .set(auth(supplyStaffToken))
        .expect(200);

      const ids = res.body.data.items.map((s: { id: number }) => s.id);
      expect(ids).toContain(supplierId);
    });

    it('编辑供应商可停用并可再次启用', async () => {
      const disabled = await request(server)
        .patch(`/api/suppliers/${supplierId}`)
        .set(auth(managerToken))
        .send({ status: false, phone: '999' })
        .expect(200);
      expect(disabled.body.data.status).toBe(false);
      expect(disabled.body.data.phone).toBe('999');

      const enabled = await request(server)
        .patch(`/api/suppliers/${supplierId}`)
        .set(auth(managerToken))
        .send({ status: true })
        .expect(200);
      expect(enabled.body.data.status).toBe(true);
    });

    it('店员创建供应商被拒 403', async () => {
      await request(server)
        .post('/api/suppliers')
        .set(auth(staffToken))
        .send({ name: 'Nope' })
        .expect(403);
    });

    it('无 Supplier 权限的店员读取供应商被拒 403', async () => {
      await request(server)
        .get('/api/suppliers')
        .set(auth(staffToken))
        .expect(403);
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/suppliers').expect(401);
    });
  });

  describe('Purchases', () => {
    it('创建采购单：生成单号、状态 pending 并计算合计', async () => {
      const res = await request(server)
        .post('/api/purchases')
        .set(auth(managerToken))
        .send({
          supplierId,
          items: [
            { productId: p1, qty: 10, priceFen: 1500 },
            { productId: p2, qty: 4, priceFen: 900 },
          ],
        })
        .expect(201);

      const order = res.body.data;
      purchaseId = order.id;
      createdPurchaseIds.push(purchaseId);

      expect(order.no).toMatch(/^PO\d{18}$/);
      expect(order.status).toBe('pending');
      expect(order.totalFen).toBe(10 * 1500 + 4 * 900);
      expect(order.items).toHaveLength(2);
      expect(order.supplier.id).toBe(supplierId);
      expect(order.operator.id).toBeTruthy();
    });

    it('按供应商与状态查询采购单', async () => {
      const res = await request(server)
        .get('/api/purchases')
        .query({ supplierId, status: 'pending', pageSize: 50 })
        .set(auth(supplyStaffToken))
        .expect(200);

      const ids = res.body.data.items.map((o: { id: number }) => o.id);
      expect(ids).toContain(purchaseId);
      expect(
        res.body.data.items.every(
          (o: { status: string }) => o.status === 'pending',
        ),
      ).toBe(true);
    });

    it('采购单详情含商品名与未收数量', async () => {
      const res = await request(server)
        .get(`/api/purchases/${purchaseId}`)
        .set(auth(supplyStaffToken))
        .expect(200);

      expect(res.body.data.id).toBe(purchaseId);
      const item = res.body.data.items.find(
        (i: { productId: number }) => i.productId === p1,
      );
      expect(item.product.name).toBe('E2E Purchase Normal');
      expect(item.receivedQty).toBe(0);
    });

    it('部分收货：状态转为 partial，库存 / 成本 / purchase_in 流水正确', async () => {
      const res = await request(server)
        .post(`/api/purchases/${purchaseId}/receive`)
        .set(auth(managerToken))
        .send({ items: [{ productId: p1, qty: 4 }] })
        .expect(201);

      expect(res.body.data.status).toBe('partial');

      const product = await prisma.product.findUnique({ where: { id: p1 } });
      expect(product?.stock).toBe(14);
      expect(product?.costFen).toBe(1500);

      const log = await prisma.stockLog.findFirst({
        where: { productId: p1, type: 'purchase_in', refId: purchaseId },
      });
      expect(log).not.toBeNull();
      expect(log?.qty).toBe(4);
      expect(log?.balance).toBe(14);
      expect(log?.refType).toBe('purchase');

      const detail = await request(server)
        .get(`/api/purchases/${purchaseId}`)
        .set(auth(managerToken))
        .expect(200);
      const item = detail.body.data.items.find(
        (i: { productId: number }) => i.productId === p1,
      );
      expect(item.receivedQty).toBe(4);
    });

    it('收货数量超过未收数量返回 400', async () => {
      await request(server)
        .post(`/api/purchases/${purchaseId}/receive`)
        .set(auth(managerToken))
        .send({ items: [{ productId: p1, qty: 999 }] })
        .expect(400);

      const product = await prisma.product.findUnique({ where: { id: p1 } });
      expect(product?.stock).toBe(14);
    });

    it('收货不在采购单中的商品返回 400', async () => {
      await request(server)
        .post(`/api/purchases/${purchaseId}/receive`)
        .set(auth(managerToken))
        .send({ items: [{ productId: 999999999, qty: 1 }] })
        .expect(400);
    });

    it('收齐剩余数量后状态转为 done', async () => {
      const res = await request(server)
        .post(`/api/purchases/${purchaseId}/receive`)
        .set(auth(managerToken))
        .send({
          items: [
            { productId: p1, qty: 6 },
            { productId: p2, qty: 4 },
          ],
        })
        .expect(201);

      expect(res.body.data.status).toBe('done');

      const product = await prisma.product.findUnique({ where: { id: p2 } });
      expect(product?.stock).toBe(9);
      expect(product?.costFen).toBe(900);
    });

    it('已完成的采购单不可再收货 / 取消（409）', async () => {
      await request(server)
        .post(`/api/purchases/${purchaseId}/receive`)
        .set(auth(managerToken))
        .send({ items: [{ productId: p1, qty: 1 }] })
        .expect(409);

      await request(server)
        .post(`/api/purchases/${purchaseId}/cancel`)
        .set(auth(managerToken))
        .expect(409);
    });

    it('取消采购单后不可再收货', async () => {
      const created = await request(server)
        .post('/api/purchases')
        .set(auth(managerToken))
        .send({
          supplierId,
          items: [{ productId: p1, qty: 3, priceFen: 1400 }],
        })
        .expect(201);
      const cancelId = created.body.data.id;
      createdPurchaseIds.push(cancelId);

      const res = await request(server)
        .post(`/api/purchases/${cancelId}/cancel`)
        .set(auth(managerToken))
        .expect(201);
      expect(res.body.data.status).toBe('canceled');

      await request(server)
        .post(`/api/purchases/${cancelId}/receive`)
        .set(auth(managerToken))
        .send({ items: [{ productId: p1, qty: 1 }] })
        .expect(409);
    });

    it('店员创建 / 收货被拒 403', async () => {
      await request(server)
        .post('/api/purchases')
        .set(auth(staffToken))
        .send({
          supplierId,
          items: [{ productId: p1, qty: 1, priceFen: 100 }],
        })
        .expect(403);

      await request(server)
        .post(`/api/purchases/${purchaseId}/receive`)
        .set(auth(staffToken))
        .send({ items: [{ productId: p1, qty: 1 }] })
        .expect(403);
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/purchases').expect(401);
    });

    it('无 Purchases 权限的店员读取采购单被拒 403', async () => {
      await request(server)
        .get('/api/purchases')
        .set(auth(staffToken))
        .expect(403);
    });

    it('导出 CSV：UTF-8 BOM、含表头与采购单号', async () => {
      const now = Date.now();
      const res = await request(server)
        .get('/api/purchases/export')
        .query({
          from: new Date(now - 86_400_000).toISOString(),
          to: new Date(now + 86_400_000).toISOString(),
        })
        .set(auth(managerToken))
        .expect(200);

      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.headers['content-disposition']).toContain('.csv');
      expect(res.text.charCodeAt(0)).toBe(0xfeff);
      expect(res.text).toContain('Purchase No');
      const detail = await prisma.purchaseOrder.findUnique({
        where: { id: purchaseId },
      });
      expect(res.text).toContain(detail?.no);
    });

    it('导出空时间段返回 400', async () => {
      await request(server)
        .get('/api/purchases/export')
        .query({
          from: '1970-01-02T00:00:00.000Z',
          to: '1970-01-03T00:00:00.000Z',
        })
        .set(auth(managerToken))
        .expect(400);
    });
  });
});
