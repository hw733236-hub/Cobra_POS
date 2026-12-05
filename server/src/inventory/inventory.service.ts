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

/** 盘点单据号：CHK + yyyyMMddHHmmss + 3 位随机，便于人工核对 */
function buildCheckNo(now = new Date()): string {
  const pad = (value: number, length = 2): string =>
    String(value).padStart(length, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const suffix = pad(Math.floor(Math.random() * 1000), 3);
  return `CHK${stamp}${suffix}`;
}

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
        throw new NotFoundException('Product not found');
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
        throw new NotFoundException('Product not found');
      }
      if (locked.stock < dto.qty) {
        throw new BadRequestException('Not enough stock');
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

  /**
   * 盘点：生成盘点差异单并调整库存（PRD 4.15）。
   * 差异单记录系统数量 / 实盘数量 / 差异 / 成本与差异金额，
   * 差异行同时写入 `check` 库存流水；单据号 CHKyyyymmddHHMMSS+序号。
   */
  async stockCheck(dto: StockCheckDto, operatorId: number) {
    return this.prisma.$transaction(async (tx) => {
      const lines: Array<{
        productId: number;
        productName: string;
        systemQty: number;
        countedQty: number;
        diffQty: number;
        costFen: number;
        varianceFen: number;
      }> = [];

      for (const item of dto.items) {
        const locked = await lockProduct(tx, item.productId);
        if (!locked) {
          throw new NotFoundException(`Product not found: ${item.productId}`);
        }
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          select: { name: true, costFen: true },
        });
        const diffQty = item.countedQty - locked.stock;
        const costFen = product?.costFen ?? 0;
        if (diffQty !== 0) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: item.countedQty },
          });
          await tx.stockLog.create({
            data: {
              productId: item.productId,
              type: StockLogType.check,
              qty: diffQty,
              balance: item.countedQty,
              operatorId,
            },
          });
        }
        lines.push({
          productId: item.productId,
          productName: product?.name ?? `#${item.productId}`,
          systemQty: locked.stock,
          countedQty: item.countedQty,
          diffQty,
          costFen,
          varianceFen: diffQty * costFen,
        });
      }

      const diffCount = lines.filter((line) => line.diffQty !== 0).length;
      const varianceFen = lines.reduce(
        (total, line) => total + line.varianceFen,
        0,
      );
      const check = await tx.stockCheck.create({
        data: {
          checkNo: buildCheckNo(),
          note: dto.note?.trim() || null,
          operatorId,
          itemCount: lines.length,
          diffCount,
          varianceFen,
          items: { create: lines },
        },
        include: {
          items: { orderBy: { id: 'asc' } },
          operator: { select: { id: true, name: true } },
        },
      });

      return {
        check,
        items: lines,
        checked: lines.length,
        adjusted: diffCount,
      };
    });
  }

  /** 盘点差异单列表（最近在前） */
  async findStockChecks(page = 1, pageSize = 20) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockCheck.findMany({
        orderBy: { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { operator: { select: { id: true, name: true } } },
      }),
      this.prisma.stockCheck.count(),
    ]);
    return { items, total, page, pageSize };
  }

  /** 盘点差异单明细 */
  async findStockCheck(id: number) {
    const check = await this.prisma.stockCheck.findUnique({
      where: { id },
      include: {
        items: { orderBy: { id: 'asc' } },
        operator: { select: { id: true, name: true } },
      },
    });
    if (!check) {
      throw new NotFoundException('Stock check not found');
    }
    return check;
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
