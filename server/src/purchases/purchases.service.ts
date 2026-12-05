import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PurchaseStatus, StockLogType } from '@prisma/client';
import { slugifyFilePart } from '../common/csv-filename';
import { lockProduct } from '../common/prisma-lock';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { QueryPurchasesDto } from './dto/query-purchases.dto';
import { ReceivePurchaseDto } from './dto/receive-purchase.dto';

const SUPPLIER_SELECT = { select: { id: true, name: true } } as const;
const OPERATOR_SELECT = { select: { id: true, name: true } } as const;
const PURCHASE_INCLUDE = {
  supplier: SUPPLIER_SELECT,
  operator: OPERATOR_SELECT,
  items: { include: { product: { select: { id: true, name: true } } } },
} satisfies Prisma.PurchaseOrderInclude;

/** 单次导出上限，超过提示分段导出 */
const EXPORT_LIMIT = 10000;

const STATUS_LABELS: Record<PurchaseStatus, string> = {
  pending: 'Pending',
  partial: 'Partial',
  done: 'Done',
  canceled: 'Canceled',
};

const CSV_HEADER = [
  'Purchase No',
  'Time',
  'Supplier',
  'Items',
  'Total',
  'Status',
  'Created By',
];

@Injectable()
export class PurchasesService {
  constructor(private readonly prisma: PrismaService) {}

  /** 创建采购单：金额按明细合计，状态 pending */
  async create(dto: CreatePurchaseDto, userId: number) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: dto.supplierId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const productIds = [...new Set(dto.items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true },
    });
    const found = new Set(products.map((product) => product.id));
    for (const item of dto.items) {
      if (!found.has(item.productId)) {
        throw new BadRequestException('Product not found');
      }
    }

    const totalFen = dto.items.reduce(
      (sum, item) => sum + item.qty * item.priceFen,
      0,
    );

    return this.prisma.purchaseOrder.create({
      data: {
        no: buildPurchaseNo(),
        supplierId: dto.supplierId,
        totalFen,
        createdBy: userId,
        items: {
          create: dto.items.map((item) => ({
            productId: item.productId,
            qty: item.qty,
            priceFen: item.priceFen,
          })),
        },
      },
      include: PURCHASE_INCLUDE,
    });
  }

  /** 采购单列表：分页 + 供应商 / 状态 / 时间过滤 */
  async findAll(query: QueryPurchasesDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.PurchaseOrderWhereInput = {};
    if (query.supplierId) {
      where.supplierId = query.supplierId;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.count({ where }),
      this.prisma.purchaseOrder.findMany({
        where,
        include: PURCHASE_INCLUDE,
        orderBy: { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize };
  }

  async findOne(id: number) {
    const order = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: PURCHASE_INCLUDE,
    });
    if (!order) {
      throw new NotFoundException('Purchase order not found');
    }
    return order;
  }

  /**
   * 到货收货（支持部分收货）：行锁下增加库存、按进价更新成本、写 purchase_in 流水，
   * 累计已收数量并推进状态（全部收完 done，否则 partial）。
   */
  async receive(id: number, dto: ReceivePurchaseDto, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!order) {
        throw new NotFoundException('Purchase order not found');
      }
      if (order.status === PurchaseStatus.done) {
        throw new ConflictException('Purchase order is already completed');
      }
      if (order.status === PurchaseStatus.canceled) {
        throw new ConflictException('Purchase order is cancelled');
      }

      const itemByProduct = new Map(
        order.items.map((item) => [item.productId, item]),
      );

      for (const recv of dto.items) {
        const item = itemByProduct.get(recv.productId);
        if (!item) {
          throw new BadRequestException('Purchase line not found');
        }
        const remaining = item.qty - item.receivedQty;
        if (recv.qty > remaining) {
          throw new BadRequestException('Received quantity exceeds the outstanding quantity');
        }

        const locked = await lockProduct(tx, recv.productId);
        if (!locked) {
          throw new NotFoundException('Product not found');
        }
        const balance = locked.stock + recv.qty;
        await tx.product.update({
          where: { id: recv.productId },
          data: { stock: balance, costFen: item.priceFen },
        });
        await tx.stockLog.create({
          data: {
            productId: recv.productId,
            type: StockLogType.purchase_in,
            qty: recv.qty,
            balance,
            refType: 'purchase',
            refId: order.id,
            operatorId: userId,
          },
        });

        const newReceived = item.receivedQty + recv.qty;
        await tx.purchaseItem.update({
          where: { id: item.id },
          data: { receivedQty: newReceived },
        });
        item.receivedQty = newReceived;
      }

      const allDone = order.items.every((item) => item.receivedQty >= item.qty);
      return tx.purchaseOrder.update({
        where: { id },
        data: {
          status: allDone ? PurchaseStatus.done : PurchaseStatus.partial,
        },
        include: PURCHASE_INCLUDE,
      });
    });
  }

  /** 取消采购单：已完成不可取消 */
  async cancel(id: number) {
    const order = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!order) {
      throw new NotFoundException('Purchase order not found');
    }
    if (order.status === PurchaseStatus.done) {
      throw new ConflictException('A completed purchase order cannot be cancelled');
    }
    if (order.status === PurchaseStatus.canceled) {
      throw new ConflictException('Purchase order is cancelled');
    }
    return this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: PurchaseStatus.canceled },
      include: PURCHASE_INCLUDE,
    });
  }

  /**
   * 导出指定时间段的采购单为 CSV（UTF-8 with BOM，Excel 可直接打开）。
   * 空时间段不生成空文件，返回 400 提示。
   */
  async exportCsv(from: string, to: string) {
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException('Start time cannot be after end time');
    }

    const where: Prisma.PurchaseOrderWhereInput = {
      createdAt: { gte: fromDate, lte: toDate },
    };

    const total = await this.prisma.purchaseOrder.count({ where });
    if (total === 0) {
      throw new BadRequestException('No purchase orders in this period');
    }
    if (total > EXPORT_LIMIT) {
      throw new BadRequestException('Too many purchase orders, export in smaller ranges');
    }

    const orders = await this.prisma.purchaseOrder.findMany({
      where,
      include: PURCHASE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });

    const lines = [CSV_HEADER.map(csvCell).join(',')];
    for (const order of orders) {
      lines.push(
        [
          order.no,
          formatDateTime(order.createdAt),
          order.supplier?.name ?? '',
          order.items
            .map(
              (item) =>
                `${item.product?.name ?? item.productId} x${item.qty} @${item.priceFen} (recv ${item.receivedQty})`,
            )
            .join(' | '),
          order.totalFen,
          STATUS_LABELS[order.status] ?? order.status,
          order.operator?.name ?? '',
        ]
          .map(csvCell)
          .join(','),
      );
    }

    const csv = `\uFEFF${lines.join('\r\n')}\r\n`;
    const store = await this.prisma.store.findFirst({
      select: { name: true },
    });
    const storePart = slugifyFilePart(store?.name);
    const filename = `purchases_${storePart}_${datePart(
      fromDate,
    )}_${datePart(toDate)}.csv`;
    return { filename, csv };
  }
}

/** 生成唯一采购单号：PO + 时间戳(yyyyMMddHHmmss) + 4 位随机数 */
function buildPurchaseNo(): string {
  const now = new Date();
  const pad = (value: number) => value.toString().padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  const random = Math.floor(Math.random() * 9000 + 1000);
  return `PO${stamp}${random}`;
}

/** CSV 单元格转义：含逗号 / 引号 / 换行时用双引号包裹，内部引号翻倍 */
function csvCell(value: string | number): string {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** 输出本地时间 yyyy-MM-dd HH:mm:ss */
function formatDateTime(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** 取日期部分 yyyy-MM-dd */
function datePart(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
