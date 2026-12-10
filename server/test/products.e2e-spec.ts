import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { rm } from 'fs/promises';
import { basename, join } from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { PrismaService } from '../src/prisma/prisma.service';
import { UPLOAD_DIR } from '../src/uploads/uploads.constants';

const MANAGER_ACCOUNT = '90000002';
const MANAGER_PASSWORD = 'Manager123';
const STAFF_ACCOUNT = '90000003';
const STAFF_PASSWORD = 'Staff1234';

/** 1x1 PNG（合法图片字节） */
const PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('Categories / Products / Uploads (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: any;
  let managerToken: string;
  let staffToken: string;
  const createdUserIds: number[] = [];
  const createdCategoryIds: number[] = [];
  const createdProductIds: number[] = [];
  const uploadedFiles: string[] = [];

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

    // 自愈：清掉上次异常中断残留的同类测试商品，避免条码唯一约束把本套件顶成 409
    await prisma.product.deleteMany({
      where: { barcode: '9000000000001', name: { startsWith: 'E2E Product' } },
    });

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
        name: 'E2E P0-3 Manager',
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
        name: 'E2E P0-3 Staff',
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
    await Promise.all(
      uploadedFiles.map((name) =>
        rm(join(UPLOAD_DIR, name), { force: true }).catch(() => undefined),
      ),
    );
    await app.close();
  });

  describe('Categories', () => {
    let categoryId: number;

    it('店长新增分类并可按 sort 排序返回', async () => {
      const res = await request(server)
        .post('/api/categories')
        .set(auth(managerToken))
        .send({ name: 'E2E Category', sort: 9 })
        .expect(201);
      expect(res.body.code).toBe(0);
      expect(res.body.data.name).toBe('E2E Category');
      categoryId = res.body.data.id;
      createdCategoryIds.push(categoryId);

      const list = await request(server)
        .get('/api/categories')
        .set(auth(staffToken))
        .expect(200);
      const sorts = list.body.data.map((c: { sort: number }) => c.sort);
      expect([...sorts].sort((a: number, b: number) => a - b)).toEqual(sorts);
      expect(
        list.body.data.some((c: { id: number }) => c.id === categoryId),
      ).toBe(true);
    });

    it('店长更新分类名称与排序', async () => {
      const res = await request(server)
        .patch(`/api/categories/${categoryId}`)
        .set(auth(managerToken))
        .send({ name: 'E2E Category Renamed', sort: 3 })
        .expect(200);
      expect(res.body.data.name).toBe('E2E Category Renamed');
      expect(res.body.data.sort).toBe(3);
    });

    it('店长删除空分类成功', async () => {
      const create = await request(server)
        .post('/api/categories')
        .set(auth(managerToken))
        .send({ name: 'E2E Temp Category' })
        .expect(201);
      const tempId = create.body.data.id;
      createdCategoryIds.push(tempId);

      await request(server)
        .delete(`/api/categories/${tempId}`)
        .set(auth(managerToken))
        .expect(200);
    });
  });

  describe('Products', () => {
    let productId: number;
    let categoryId: number;

    beforeAll(async () => {
      const cat = await request(server)
        .post('/api/categories')
        .set(auth(managerToken))
        .send({ name: 'E2E Product Category', sort: 20 })
        .expect(201);
      categoryId = cat.body.data.id;
      createdCategoryIds.push(categoryId);
    });

    it('店长新增商品（含分类、条码归一化）', async () => {
      const res = await request(server)
        .post('/api/products')
        .set(auth(managerToken))
        .send({
          name: 'E2E Product',
          categoryId,
          priceFen: 2500,
          costFen: 1000,
          stock: 10,
          safetyStock: 2,
          unit: 'pc',
          barcode: ' 9000000000001 ',
        })
        .expect(201);
      expect(res.body.code).toBe(0);
      expect(res.body.data.barcode).toBe('9000000000001');
      expect(res.body.data.category.name).toBe('E2E Product Category');
      productId = res.body.data.id;
      createdProductIds.push(productId);
    });

    it('售价必须大于 0（DTO 校验 400）', async () => {
      await request(server)
        .post('/api/products')
        .set(auth(managerToken))
        .send({ name: 'Bad Price', priceFen: 0 })
        .expect(400);
    });

    it('分页 + 分类过滤 + 关键词', async () => {
      const res = await request(server)
        .get('/api/products')
        .query({ categoryId, keyword: 'E2E Product' })
        .set(auth(staffToken))
        .expect(200);
      expect(res.body.data.total).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].name).toBe('E2E Product');
    });

    it('关键词支持商品名称、条码与商品编号', async () => {
      const byName = await request(server)
        .get('/api/products')
        .query({ categoryId, keyword: 'E2E Product' })
        .set(auth(staffToken))
        .expect(200);
      expect(byName.body.data.items[0].name).toBe('E2E Product');

      const byBarcode = await request(server)
        .get('/api/products')
        .query({ categoryId, keyword: '9000000000001' })
        .set(auth(staffToken))
        .expect(200);
      expect(byBarcode.body.data.items[0].id).toBe(productId);
      expect(byBarcode.body.data.total).toBe(1);

      const byProductNo = await request(server)
        .get('/api/products')
        .query({ categoryId, keyword: String(productId) })
        .set(auth(staffToken))
        .expect(200);
      expect(byProductNo.body.data.items[0].id).toBe(productId);
      expect(byProductNo.body.data.total).toBe(1);

      const byHashProductNo = await request(server)
        .get('/api/products')
        .query({ categoryId, keyword: `#${productId}` })
        .set(auth(staffToken))
        .expect(200);
      expect(byHashProductNo.body.data.items[0].id).toBe(productId);
      expect(byHashProductNo.body.data.total).toBe(1);
    });

    it('按 id 与条码查询商品', async () => {
      const byId = await request(server)
        .get(`/api/products/${productId}`)
        .set(auth(staffToken))
        .expect(200);
      expect(byId.body.data.id).toBe(productId);

      const byCode = await request(server)
        .get('/api/products/barcode/9000000000001')
        .set(auth(staffToken))
        .expect(200);
      expect(byCode.body.data.id).toBe(productId);
    });

    it('店长更新商品价格与库存', async () => {
      const res = await request(server)
        .patch(`/api/products/${productId}`)
        .set(auth(managerToken))
        .send({ priceFen: 3000, stock: 25 })
        .expect(200);
      expect(res.body.data.priceFen).toBe(3000);
      expect(res.body.data.stock).toBe(25);
    });

    it('条码重复返回 409', async () => {
      await request(server)
        .post('/api/products')
        .set(auth(managerToken))
        .send({
          name: 'Dup Barcode',
          priceFen: 1000,
          barcode: '9000000000001',
        })
        .expect(409);
    });
  });

  describe('Uploads', () => {
    it('店长上传合法图片返回可访问 URL', async () => {
      const res = await request(server)
        .post('/api/uploads')
        .set(auth(managerToken))
        .attach('file', PNG_BUFFER, 'photo.png')
        .expect(201);
      expect(res.body.data.url).toMatch(/^\/uploads\/.+\.png$/);
      uploadedFiles.push(basename(res.body.data.url));
    });

    it('非图片类型返回 400', async () => {
      await request(server)
        .post('/api/uploads')
        .set(auth(managerToken))
        .attach('file', Buffer.from('hello world'), 'note.txt')
        .expect(400);
    });

    it('超过 2MB 返回 400', async () => {
      await request(server)
        .post('/api/uploads')
        .set(auth(managerToken))
        .attach('file', Buffer.alloc(2 * 1024 * 1024 + 1, 0), 'big.png')
        .expect(400);
    });
  });

  describe('权限', () => {
    it('店员新增分类被拒 403', async () => {
      await request(server)
        .post('/api/categories')
        .set(auth(staffToken))
        .send({ name: 'Forbidden' })
        .expect(403);
    });

    it('店员新增商品被拒 403', async () => {
      await request(server)
        .post('/api/products')
        .set(auth(staffToken))
        .send({ name: 'Forbidden', priceFen: 100 })
        .expect(403);
    });

    it('店员可上传付款凭证图片', async () => {
      const res = await request(server)
        .post('/api/uploads')
        .set(auth(staffToken))
        .attach('file', PNG_BUFFER, 'proof.png')
        .expect(201);
      expect(res.body.data.url).toMatch(/^\/uploads\/.+\.png$/);
      uploadedFiles.push(basename(res.body.data.url));
    });

    it('未携带 token 上传返回 401', async () => {
      await request(server)
        .post('/api/uploads')
        .attach('file', PNG_BUFFER, 'proof.png')
        .expect(401);
    });

    it('未携带 token 访问商品列表返回 401', async () => {
      await request(server).get('/api/products').expect(401);
    });
  });
});
