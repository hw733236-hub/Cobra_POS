import { PayChannel, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/** 初始密码，首次登录强制修改 */
const INITIAL_PASSWORD = '12345678';

async function main(): Promise<void> {
  // 门店（单条）
  await prisma.store.deleteMany();
  await prisma.store.create({
    data: {
      name: 'Wangjing Store',
      address: 'Wangjing SOHO T1, Chaoyang, Beijing',
      phone: '010-8888 6666',
      businessHours: 'Mon-Sun 08:00-22:00',
      code: 'BJ-001',
      status: true,
    },
  });

  // 店长（唯一），8 位数字账号 + 初始密码
  const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, 10);
  await prisma.user.upsert({
    where: { account: '10000001' },
    update: {},
    create: {
      account: '10000001',
      name: 'Zhang Wei',
      passwordHash,
      mustChangePassword: true,
      role: Role.manager,
    },
  });

  // 分类
  const categories = ['Coffee', 'Bakery', 'Drinks'];
  for (let i = 0; i < categories.length; i += 1) {
    await prisma.category.upsert({
      where: { id: i + 1 },
      update: { name: categories[i], sort: i },
      create: { id: i + 1, name: categories[i], sort: i },
    });
  }

  // 商品（图片走统一文生图接口，demo 数据）
  const img = (prompt: string): string =>
    `https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=${encodeURIComponent(
      prompt,
    )}&image_size=square`;

  const products = [
    {
      name: 'Americano',
      priceFen: 3500,
      costFen: 2000,
      stock: 128,
      safetyStock: 20,
      categoryId: 1,
      barcode: '6901234567890',
      imageUrl: img('product photo of an americano coffee cup on a clean white background, studio lighting'),
    },
    {
      name: 'Latte',
      priceFen: 4500,
      costFen: 2400,
      stock: 96,
      safetyStock: 20,
      categoryId: 1,
      barcode: '6901234567891',
      imageUrl: img('product photo of a latte coffee cup with latte art on a clean white background, studio lighting'),
    },
    {
      name: 'Cheesecake',
      priceFen: 5000,
      costFen: 3000,
      stock: 42,
      safetyStock: 15,
      categoryId: 2,
      barcode: '6901234567892',
      imageUrl: img('product photo of a slice of cheesecake on a clean white background, studio lighting'),
    },
    {
      name: 'Croissant',
      priceFen: 2800,
      costFen: 1200,
      stock: 18,
      safetyStock: 30,
      categoryId: 2,
      barcode: '6901234567893',
      imageUrl: img('product photo of a golden croissant on a clean white background, studio lighting'),
    },
    {
      name: 'Water',
      priceFen: 1000,
      costFen: 500,
      stock: 240,
      safetyStock: 60,
      categoryId: 3,
      barcode: '6901234567894',
      imageUrl: img('product photo of a bottle of mineral water on a clean white background, studio lighting'),
    },
  ];

  for (const p of products) {
    await prisma.product.upsert({
      where: { barcode: p.barcode },
      update: {},
      create: { ...p, unit: 'pc', onSale: true },
    });
  }

  // 收款渠道
  const accounts: {
    channel: PayChannel;
    merchantNo?: string;
    enabled: boolean;
  }[] = [
    { channel: PayChannel.cash, enabled: true },
    { channel: PayChannel.kpay, merchantNo: 'K-8891', enabled: true },
    { channel: PayChannel.wave, merchantNo: 'W-2037', enabled: true },
    { channel: PayChannel.trusty, enabled: false },
  ];
  for (const a of accounts) {
    await prisma.paymentAccount.upsert({
      where: { channel: a.channel },
      update: { merchantNo: a.merchantNo, enabled: a.enabled },
      create: a,
    });
  }

  // 系统设置（单条）
  await prisma.setting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 },
  });

  // eslint-disable-next-line no-console
  console.log('Seed done: store + manager + categories + products + payment accounts + setting');
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
