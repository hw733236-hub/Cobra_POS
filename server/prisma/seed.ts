import { PayChannel, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/** 初始密码，首次登录强制修改 */
const INITIAL_PASSWORD = process.env.SEED_ADMIN_PASSWORD?.trim() || '12345678';

/** 默认建空库：只有门店、超级管理员和系统设置；SEED_DEMO=1 时额外灌入演示目录 */
const WITH_DEMO = ['1', 'true', 'yes'].includes(
  (process.env.SEED_DEMO ?? '').trim().toLowerCase(),
);

/** 门店（单条），已存在时保留店主自己的信息 */
async function ensureStore(): Promise<void> {
  const existing = await prisma.store.findFirst();
  if (existing) return;
  await prisma.store.create({
    data: WITH_DEMO
      ? {
          name: 'Wangjing Store',
          address: 'Wangjing SOHO T1, Chaoyang, Beijing',
          phone: '010-8888 6666',
          businessHours: 'Mon-Sun 08:00-22:00',
          code: 'BJ-001',
          status: true,
        }
      : {
          name: 'My store',
          address: '',
          phone: '',
          businessHours: '',
          code: 'ST-001',
          status: true,
        },
  });
}

/** 超级管理员（唯一，8 位数字账号 + 初始密码），拥有全部权限 */
async function ensureSuperAdmin(): Promise<void> {
  const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, 10);
  await prisma.user.upsert({
    where: { account: '10000001' },
    update: {
      name: 'Super Admin',
      role: Role.super_admin,
      superAdminSlot: 'primary',
    },
    create: {
      account: '10000001',
      name: 'Super Admin',
      passwordHash,
      mustChangePassword: true,
      role: Role.super_admin,
      superAdminSlot: 'primary',
    },
  });
}

/** 收款渠道：空库只开现金，其余等店主自己填商户号后再启用 */
async function ensurePaymentAccounts(): Promise<void> {
  const accounts: {
    channel: PayChannel;
    merchantNo?: string;
    enabled: boolean;
  }[] = WITH_DEMO
    ? [
        { channel: PayChannel.cash, enabled: true },
        { channel: PayChannel.kpay, merchantNo: 'K-8891', enabled: true },
        { channel: PayChannel.wave, merchantNo: 'W-2037', enabled: true },
        { channel: PayChannel.trusty, enabled: false },
      ]
    : [
        { channel: PayChannel.cash, enabled: true },
        { channel: PayChannel.kpay, enabled: false },
        { channel: PayChannel.wave, enabled: false },
        { channel: PayChannel.trusty, enabled: false },
      ];

  for (const account of accounts) {
    await prisma.paymentAccount.upsert({
      where: { channel: account.channel },
      update: { merchantNo: account.merchantNo, enabled: account.enabled },
      create: account,
    });
  }
}

/** 演示目录：分类 + 五件商品，图片随前端静态资源发布 */
async function seedDemoCatalog(): Promise<void> {
  const categories = ['Coffee', 'Bakery', 'Drinks'];
  for (let i = 0; i < categories.length; i += 1) {
    await prisma.category.upsert({
      where: { id: i + 1 },
      update: { name: categories[i], sort: i },
      create: { id: i + 1, name: categories[i], sort: i },
    });
  }

  const products = [
    {
      name: 'Americano',
      priceFen: 3500,
      costFen: 2000,
      stock: 128,
      safetyStock: 20,
      categoryId: 1,
      barcode: '6901234567890',
      imageUrl: '/products/americano.jpg',
    },
    {
      name: 'Latte',
      priceFen: 4500,
      costFen: 2400,
      stock: 96,
      safetyStock: 20,
      categoryId: 1,
      barcode: '6901234567891',
      imageUrl: '/products/latte.jpg',
    },
    {
      name: 'Cheesecake',
      priceFen: 5000,
      costFen: 3000,
      stock: 42,
      safetyStock: 15,
      categoryId: 2,
      barcode: '6901234567892',
      imageUrl: '/products/cheesecake.jpg',
    },
    {
      name: 'Croissant',
      priceFen: 2800,
      costFen: 1200,
      stock: 18,
      safetyStock: 30,
      categoryId: 2,
      barcode: '6901234567893',
      imageUrl: '/products/croissant.jpg',
    },
    {
      name: 'Water',
      priceFen: 1000,
      costFen: 500,
      stock: 240,
      safetyStock: 60,
      categoryId: 3,
      barcode: '6901234567894',
      imageUrl: '/products/water.jpg',
    },
  ];

  for (const product of products) {
    await prisma.product.upsert({
      where: { barcode: product.barcode },
      update: { imageUrl: product.imageUrl },
      create: { ...product, unit: 'pc', onSale: true },
    });
  }
}

async function main(): Promise<void> {
  await ensureStore();
  await ensureSuperAdmin();
  await ensurePaymentAccounts();

  if (WITH_DEMO) {
    await seedDemoCatalog();
  }

  // 系统设置（单条）
  await prisma.setting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 },
  });

  const passwordNote = process.env.SEED_ADMIN_PASSWORD
    ? 'set from SEED_ADMIN_PASSWORD'
    : '12345678 (default, change it after first sign-in)';

  /* eslint-disable no-console */
  console.log(
    WITH_DEMO
      ? 'Seed done: store + super admin + demo catalog + payment accounts + setting'
      : 'Seed done: store + super admin + payment accounts + setting (empty catalog)',
  );
  console.log(`Super Admin: staff ID 10000001 / password ${passwordNote}`);
  if (!WITH_DEMO) {
    console.log(
      'Next: open Settings to set the store profile, then add categories and products.',
    );
  }
  /* eslint-enable no-console */
}

main()
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });