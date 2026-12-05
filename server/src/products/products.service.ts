import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';

const CATEGORY_SELECT = { select: { id: true, name: true } } as const;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 分页查询：分类过滤 + 关键词 + 上架过滤 */
  async findAll(query: QueryProductsDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.ProductWhereInput = {};
    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }
    if (query.onSale !== undefined) {
      where.onSale = query.onSale;
    }
    if (query.keyword) {
      const keyword = query.keyword.trim();
      const productNo = Number(keyword.replace(/^#/, ''));
      if (Number.isInteger(productNo) && productNo > 0) {
        const exactProduct = await this.prisma.product.findFirst({
          where: { ...where, id: productNo },
          include: { category: CATEGORY_SELECT },
        });
        if (exactProduct) {
          return { items: [exactProduct], total: 1, page, pageSize };
        }
      }
      where.OR = [
        { name: { contains: keyword } },
        { barcode: { contains: keyword } },
      ];
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: { category: CATEGORY_SELECT },
        orderBy: { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize };
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: CATEGORY_SELECT },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return product;
  }

  /** 扫码定位：按条码精确查找 */
  async findByBarcode(code: string) {
    const product = await this.prisma.product.findUnique({
      where: { barcode: code },
      include: { category: CATEGORY_SELECT },
    });
    if (!product) {
      throw new NotFoundException('No product matches this barcode');
    }
    return product;
  }

  async create(dto: CreateProductDto) {
    await this.ensureCategory(dto.categoryId);
    try {
      return await this.prisma.product.create({
        data: {
          name: dto.name,
          categoryId: dto.categoryId ?? null,
          priceFen: dto.priceFen,
          costFen: dto.costFen ?? 0,
          stock: dto.stock ?? 0,
          safetyStock: dto.safetyStock ?? 0,
          unit: dto.unit?.trim() || null,
          barcode: normalizeBarcode(dto.barcode),
          imageUrl: dto.imageUrl?.trim() || '',
          onSale: dto.onSale ?? true,
        },
        include: { category: CATEGORY_SELECT },
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  async update(id: number, dto: UpdateProductDto) {
    await this.findOne(id);
    await this.ensureCategory(dto.categoryId);
    try {
      return await this.prisma.product.update({
        where: { id },
        data: {
          name: dto.name,
          categoryId: dto.categoryId,
          priceFen: dto.priceFen,
          costFen: dto.costFen,
          stock: dto.stock,
          safetyStock: dto.safetyStock,
          unit: dto.unit === undefined ? undefined : dto.unit.trim() || null,
          barcode:
            dto.barcode === undefined ? undefined : normalizeBarcode(dto.barcode),
          imageUrl: dto.imageUrl === undefined ? undefined : dto.imageUrl.trim(),
          onSale: dto.onSale,
        },
        include: { category: CATEGORY_SELECT },
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  /** 下架商品（软删除，保留历史订单引用） */
  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.product.update({
      where: { id },
      data: { onSale: false },
      include: { category: CATEGORY_SELECT },
    });
  }

  private async ensureCategory(categoryId?: number): Promise<void> {
    if (categoryId === undefined) {
      return;
    }
    const found = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });
    if (!found) {
      throw new BadRequestException('Category not found');
    }
  }

  private mapWriteError(error: unknown): unknown {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return new ConflictException('Barcode already exists');
    }
    return error;
  }
}

/** 空字符串条码归一化为 null（避免唯一约束误判） */
function normalizeBarcode(barcode?: string): string | null {
  const value = barcode?.trim();
  return value ? value : null;
}
