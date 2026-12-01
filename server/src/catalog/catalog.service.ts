import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const CATEGORY_SELECT = { select: { id: true, name: true } } as const;

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  /** 收银台预加载：启用分类 + 在售商品（供当班浏览与后续离线缓存） */
  async getCatalog() {
    const [categories, products] = await this.prisma.$transaction([
      this.prisma.category.findMany({
        where: { status: true },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.product.findMany({
        where: { onSale: true },
        include: { category: CATEGORY_SELECT },
        orderBy: [{ categoryId: 'asc' }, { id: 'asc' }],
      }),
    ]);

    return { categories, products };
  }
}
