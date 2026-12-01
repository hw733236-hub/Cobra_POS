import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';

const MANAGER_ACCOUNT = '90000004';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '90000005';
const STAFF_PASSWORD = 'Staff1234';

const ON_SALE_BARCODE = '9000000000010';
const OFF_SALE_BARCODE = '9000000000011';

describe('Catalog (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  let categoryId: number;
  let onSaleProductId: number;
  let offSaleProductId: number;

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
        name: 'E2E P0-4 Manager',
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
        name: 'E2E P0-4 Staff',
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

    // 启用分类 + 停用分类（后者不应出现在 catalog 中）
    const activeCategory = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Catalog Category', sort: 30, status: true })
      .expect(201);
    categoryId = activeCategory.body.data.id;
    createdCategoryIds.push(categoryId);

    const disabledCategory = await request(server)
      .post('/api/categories')
      .set(auth(managerToken))
      .send({ name: 'E2E Catalog Disabled', sort: 31, status: false })
      .expect(201);
    createdCategoryIds.push(disabledCategory.body.data.id);

    const onSale = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Catalog On Sale',
        categoryId,
        priceFen: 1500,
        stock: 8,
        barcode: ON_SALE_BARCODE,
        onSale: true,
      })
      .expect(201);
    onSaleProductId = onSale.body.data.id;
    createdProductIds.push(onSaleProductId);

    const offSale = await request(server)
      .post('/api/products')
      .set(auth(managerToken))
      .send({
        name: 'E2E Catalog Off Sale',
        categoryId,
        priceFen: 1800,
        stock: 8,
        barcode: OFF_SALE_BARCODE,
        onSale: false,
      })
      .expect(201);
    offSaleProductId = offSale.body.data.id;
    createdProductIds.push(offSaleProductId);
  });

  afterAll(async () => {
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

  describe('GET /api/catalog', () => {
    it('返回启用分类与在售商品（排除停用分类/下架商品）', async () => {
      const res = await request(server)
        .get('/api/catalog')
        .set(auth(staffToken))
        .expect(200);

      expect(res.body.code).toBe(0);

      const categoryIds = res.body.data.categories.map(
        (c: { id: number }) => c.id,
      );
      expect(categoryIds).toContain(categoryId);
      expect(categoryIds).not.toContain(createdCategoryIds[1]);

      const productIds = res.body.data.products.map(
        (p: { id: number }) => p.id,
      );
      expect(productIds).toContain(onSaleProductId);
      expect(productIds).not.toContain(offSaleProductId);

      const onSaleItem = res.body.data.products.find(
        (p: { id: number }) => p.id === onSaleProductId,
      );
      expect(onSaleItem.onSale).toBe(true);
      expect(onSaleItem.category.name).toBe('E2E Catalog Category');
    });

    it('未携带 token 返回 401', async () => {
      await request(server).get('/api/catalog').expect(401);
    });
  });

  describe('商品过滤与检索', () => {
    it('onSale=true 只返回在售商品', async () => {
      const res = await request(server)
        .get('/api/products')
        .query({ onSale: true, keyword: 'E2E Catalog' })
        .set(auth(staffToken))
        .expect(200);

      const items = res.body.data.items as { id: number; onSale: boolean }[];
      expect(items.every((item) => item.onSale)).toBe(true);
      const ids = items.map((item) => item.id);
      expect(ids).toContain(onSaleProductId);
      expect(ids).not.toContain(offSaleProductId);
    });

    it('onSale=false 返回下架商品', async () => {
      const res = await request(server)
        .get('/api/products')
        .query({ onSale: false, keyword: 'E2E Catalog' })
        .set(auth(staffToken))
        .expect(200);

      const ids = (res.body.data.items as { id: number }[]).map((i) => i.id);
      expect(ids).toContain(offSaleProductId);
      expect(ids).not.toContain(onSaleProductId);
    });

    it('按分类 + 关键词检索命中目标商品', async () => {
      const res = await request(server)
        .get('/api/products')
        .query({ categoryId, keyword: 'On Sale' })
        .set(auth(staffToken))
        .expect(200);

      expect(res.body.data.total).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].id).toBe(onSaleProductId);
    });
  });

  describe('扫码定位', () => {
    it('条码命中返回商品', async () => {
      const res = await request(server)
        .get(`/api/products/barcode/${ON_SALE_BARCODE}`)
        .set(auth(staffToken))
        .expect(200);
      expect(res.body.data.id).toBe(onSaleProductId);
    });

    it('条码未命中返回 404', async () => {
      await request(server)
        .get('/api/products/barcode/0000000000000')
        .set(auth(staffToken))
        .expect(404);
    });
  });
});
