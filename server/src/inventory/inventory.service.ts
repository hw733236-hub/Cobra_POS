import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockLogType } from '@prisma/client';
import { lockProduct } from '../common/prisma-lock';
import { PrismaService } from '../prisma/prisma.service';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { QueryStockLogsDto } from './dto/query-stock-logs.dto';
import { StockCheckDto } from './dto/stock-check.dto';
import { StockInDto } from './dto/stock-in.dto';
import { StockOutDto } from './dto/stock-out.dto';

const CATEGORY_SELECT = { select: { id: true, name: true } } as const;

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 库存总览：库存 / 成本价 / 库存金额（成本价 × 库存）/ 安全库存。
   * `lowStock=true` 时仅返回低于安全库存的商品（需在应用层比较两个列，故过滤后再分页）。
   */
  async findAll(query: QueryInventoryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.ProductWhereInput = {};
    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }
    if (query.keyword) {
      where.OR = [
        { name: { contains: query.keyword } },
        { barcode: { contains: query.keyword } },
      ];
    }

    const products = await this.prisma.product.findMany({
      where,
      include: { category: CATEGORY_SELECT },
      orderBy: { id: 'desc' },
    });

    const mapped = products.map((product) => ({
      id: product.id,
      name: product.name,
      category: product.category,
      unit: product.unit,
      priceFen: product.priceFen,
      costFen: product.costFen,
      stock: product.stock,
      safetyStock: product.safetyStock,
      stockValueFen: product.costFen * product.stock,
      lowStock: product.stock < product.safetyStock,
    }));

    const filtered = query.lowStock
      ? mapped.filter((item) => item.lowStock)
      : mapped;

    const items = filtered.slice((page - 1) * pageSize, page * pageSize);
    return { items, total: filtered.length, page, pageSize };
  }

  /** 手动入库：行锁下增加库存（可同步更新成本价）并写入库存流水 */
  async stockIn(dto: StockInDto, operatorId: number) {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockProduct(tx, dto.productId);
      if (!locked) {
        throw new NotFoundException('商品不存在');
      }
      const balance = locked.stock + dto.qty;
      const product = await tx.product.update({
        where: { id: dto.productId },
        data: {
          stock: balance,
          ...(dto.costFen !== undefined ? { costFen: dto.costFen } : {}),
        },
        include: { category: CATEGORY_SELECT },
      });
      const log = await tx.stockLog.create({
        data: {
          productId: dto.productId,
          type: StockLogType.manual_in,
          qty: dto.qty,
          balance,
          operatorId,
        },
      });
      return { product, log };
    });
  }

  /** 手动出库：行锁下校验库存充足后扣减并写入库存流水 */
  async stockOut(dto: StockOutDto, operatorId: number) {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockProduct(tx, dto.productId);
      if (!locked) {
        throw new NotFoundException('商品不存在');
      }
      if (locked.stock < dto.qty) {
        throw new BadRequestException('库存不足');
      }
      const balance = locked.stock - dto.qty;
      const product = await tx.product.update({
        where: { id: dto.productId },
        data: { stock: balance },
        include: { category: CATEGORY_SELECT },
      });
      const log = await tx.stockLog.create({
        data: {
          productId: dto.productId,
          type: StockLogType.manual_out,
          qty: -dto.qty,
          balance,
          operatorId,
        },
      });
      return { product, log };
    });
  }

  /** 盘点：以实盘数量为准调整库存，差异非 0 时写入盘点流水 */
  async stockCheck(dto: StockCheckDto, operatorId: number) {
    return this.prisma.$transaction(async (tx) => {
      const results: Array<{
        productId: number;
        beforeStock: number;
        countedQty: number;
        diff: number;
      }> = [];

      for (const item of dto.items) {
        const locked = await lockProduct(tx, item.productId);
        if (!locked) {
          throw new NotFoundException(`商品不存在：${item.productId}`);
        }
        const diff = item.countedQty - locked.stock;
        if (diff !== 0) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: item.countedQty },
          });
          await tx.stockLog.create({
            data: {
              productId: item.productId,
              type: StockLogType.check,
              qty: diff,
              balance: item.countedQty,
              operatorId,
            },
          });
        }
        results.push({
          productId: item.productId,
          beforeStock: locked.stock,
          countedQty: item.countedQty,
          diff,
        });
      }

      return {
        checked: results.length,
        adjusted: results.filter((item) => item.diff !== 0).length,
        items: results,
      };
    });
  }

  /** 库存流水：分页 + 商品 / 类型 / 时间过滤，含商品与经办人 */
  async findLogs(query: QueryStockLogsDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.StockLogWhereInput = {};
    if (query.productId) {
      where.productId = query.productId;
    }
    if (query.type) {
      where.type = query.type;
    }
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.stockLog.count({ where }),
      this.prisma.stockLog.findMany({
        where,
        include: {
          product: { select: { id: true, name: true } },
          operator: { select: { id: true, name: true } },
        },
        orderBy: { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize };
  }
}
