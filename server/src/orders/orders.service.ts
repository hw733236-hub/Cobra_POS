import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  PayChannel,
  Prisma,
  RefundMethod,
  ShiftStatus,
  StockLogType,
} from '@prisma/client';
import { slugifyFilePart } from '../common/csv-filename';
import { lockOrder, lockProduct } from '../common/prisma-lock';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { QueryOrdersDto, OrderRange } from './dto/query-orders.dto';
import { RefundOrderDto } from './dto/refund-order.dto';

const USER_SELECT = { select: { id: true, name: true } } as const;
const REFUND_CHANNEL_ORDER: PayChannel[] = [
  PayChannel.cash,
  PayChannel.kpay,
  PayChannel.wave,
  PayChannel.trusty,
];
const REFUND_CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};
const ORDER_INCLUDE = {
  items: true,
  user: USER_SELECT,
  refundedByUser: USER_SELECT,
  refunds: {
    orderBy: { createdAt: 'desc' as const },
    include: { refundedByUser: USER_SELECT },
  },
} satisfies Prisma.OrderInclude;

/** 单次导出上限，超过提示分段导出 */
const EXPORT_LIMIT = 10000;

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const STATUS_LABELS: Record<string, string> = {
  completed: 'Completed',
  partially_refunded: 'Partially refunded',
  refunded: 'Refunded',
};

const CSV_HEADER = [
  'Order No',
  'Time',
  'Cashier',
  'Items',
  'Subtotal',
  'Discount',
  'Payable',
  'Payment',
  'Proof',
  'Status',
];

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建订单：金额一律由服务端按商品当前价重算，明细写入快照；
   * `clientOrderNo` 唯一，重复提交幂等返回既有订单；订单归属当前进行中的班次。
   * 事务内以行锁扣减库存并写入 `sale_out` 流水，库存不足则整单回滚。
   */
  async create(userId: number, dto: CreateOrderDto) {
    const account = await this.prisma.paymentAccount.findUnique({
      where: { channel: dto.payChannel },
    });
    if (!account || !account.enabled) {
      throw new BadRequestException('This payment method is not available');
    }

    const productIds = [...new Set(dto.items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
    });
    const byId = new Map(products.map((product) => [product.id, product]));

    const items = dto.items.map((item) => {
      const product = byId.get(item.productId);
      if (!product || !product.onSale) {
        throw new BadRequestException('Product not found or unavailable');
      }
      return {
        productId: product.id,
        name: product.name,
        priceFen: product.priceFen,
        qty: item.qty,
        amountFen: product.priceFen * item.qty,
      };
    });

    const subtotalFen = items.reduce((sum, item) => sum + item.amountFen, 0);
    const discountFen = dto.discountFen ?? 0;
    if (discountFen > subtotalFen) {
      throw new BadRequestException('Discount cannot exceed the payable amount');
    }

    // 同一商品可能出现在多条明细中，按商品聚合数量用于库存扣减
    const requiredByProduct = new Map<number, number>();
    for (const item of items) {
      requiredByProduct.set(
        item.productId,
        (requiredByProduct.get(item.productId) ?? 0) + item.qty,
      );
    }

    const shift = await this.prisma.shift.findFirst({
      where: { userId, status: ShiftStatus.open },
    });

    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            orderNo: buildOrderNo(),
            userId,
            shiftId: shift?.id ?? null,
            subtotalFen,
            discountFen,
            payableFen: subtotalFen - discountFen,
            payChannel: dto.payChannel,
            proofUrl: dto.proofUrl?.trim() || null,
            clientOrderNo: dto.clientOrderNo,
            items: { create: items },
          },
          include: ORDER_INCLUDE,
        });

        // 行锁下扣减库存并记录销售出库流水（防并发超卖）
        for (const [productId, qty] of requiredByProduct) {
          const locked = await lockProduct(tx, productId);
          if (!locked) {
            throw new BadRequestException('Product not found');
          }
          if (locked.stock < qty) {
            throw new BadRequestException('Not enough stock');
          }
          const balance = locked.stock - qty;
          await tx.product.update({
            where: { id: productId },
            data: { stock: balance },
          });
          await tx.stockLog.create({
            data: {
              productId,
              type: StockLogType.sale_out,
              qty: -qty,
              balance,
              refType: 'order',
              refId: order.id,
              operatorId: userId,
            },
          });
        }

        return order;
      });
    } catch (error) {
      return this.resolveDuplicate(error, dto.clientOrderNo);
    }
  }

  /**
   * 退款（仅店长）：支持一次或多次部分退款，累计不超过订单应收金额。
   * 事务内锁定订单行，串行化并发退款；只有退完剩余金额才回补库存，
   * 部分退款不回补库存。退款路径决定是否抵减当班现金。
   */
  async refund(id: number, userId: number, dto: RefundOrderDto) {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Refund reason is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const locked = await lockOrder(tx, id);
      if (!locked) {
        throw new NotFoundException('Order not found');
      }
      const order = await tx.order.findUnique({
        where: { id },
        include: { items: true, refunds: true },
      });
      if (!order) {
        throw new NotFoundException('Order not found');
      }
      if (order.status === OrderStatus.refunded) {
        throw new ConflictException('Order is already fully refunded');
      }

      const now = new Date();
      const store = await tx.store.findFirst({
        orderBy: { id: 'asc' },
        select: { refundWindowHours: true },
      });
      const refundWindowHours = store?.refundWindowHours ?? 24;
      if (refundWindowHours > 0) {
        const deadline = new Date(
          order.createdAt.getTime() + refundWindowHours * 60 * 60 * 1000,
        );
        if (now.getTime() > deadline.getTime()) {
          const windowText =
            refundWindowHours === 1 ? '1 hour' : `${refundWindowHours} hours`;
          throw new ForbiddenException(
            `Refund window has expired (${windowText} after sale)`,
          );
        }
      }

      const refundedFen = order.refunds.reduce(
        (sum, refund) => sum + refund.amountFen,
        0,
      );
      const remainingFen = order.payableFen - refundedFen;
      if (remainingFen <= 0) {
        throw new ConflictException('Order is already fully refunded');
      }

      const amountFen = dto.amountFen ?? remainingFen;
      if (amountFen > remainingFen) {
        throw new BadRequestException('Refund exceeds the remaining refundable amount');
      }
      const isFullRefund = amountFen === remainingFen;
      if (!isFullRefund && dto.restock) {
        throw new BadRequestException('Partial refunds cannot restock inventory');
      }
      const restock = isFullRefund ? (dto.restock ?? true) : false;

      const enabledAccounts = await tx.paymentAccount.findMany({
        where: { enabled: true },
        select: { channel: true },
      });
      const enabledChannels = REFUND_CHANNEL_ORDER.filter((channel) =>
        enabledAccounts.some((account) => account.channel === channel),
      );
      if (enabledChannels.length === 0) {
        throw new BadRequestException(
          'No refund channels are enabled in Settings',
        );
      }

      let refundMethod: RefundMethod;
      if (dto.refundMethod) {
        if (!enabledChannels.includes(dto.refundMethod)) {
          throw new BadRequestException(
            `${REFUND_CHANNEL_LABELS[dto.refundMethod]} refunds are disabled in Settings`,
          );
        }
        refundMethod = dto.refundMethod;
      } else {
        refundMethod = enabledChannels.includes(order.payChannel)
          ? order.payChannel
          : enabledChannels[0];
      }

      await tx.orderRefund.create({
        data: {
          orderId: order.id,
          amountFen,
          method: refundMethod,
          reason,
          restocked: restock,
          refundedBy: userId,
          createdAt: now,
        },
      });
      await tx.order.update({
        where: { id },
        data: {
          status: isFullRefund
            ? OrderStatus.refunded
            : OrderStatus.partially_refunded,
          refundedAt: now,
          refundReason: reason,
          refundedBy: userId,
          refundedFen: refundedFen + amountFen,
          refundMethod,
          restocked: restock,
        },
      });

      if (restock) {
        const qtyByProduct = new Map<number, number>();
        for (const item of order.items) {
          qtyByProduct.set(
            item.productId,
            (qtyByProduct.get(item.productId) ?? 0) + item.qty,
          );
        }

        for (const [productId, qty] of qtyByProduct) {
          const lockedProduct = await lockProduct(tx, productId);
          if (!lockedProduct) {
            throw new BadRequestException('Product not found, inventory cannot be restocked');
          }
          const balance = lockedProduct.stock + qty;
          await tx.product.update({
            where: { id: productId },
            data: { stock: balance },
          });
          await tx.stockLog.create({
            data: {
              productId,
              type: StockLogType.refund_in,
              qty,
              balance,
              refType: 'refund',
              refId: order.id,
              operatorId: userId,
            },
          });
        }
      }

      return tx.order.findUnique({
        where: { id },
        include: ORDER_INCLUDE,
      });
    });
  }

  /** 分页查询：时间段 + 收款渠道 + 应收金额区间过滤 */
  async findAll(query: QueryOrdersDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.OrderWhereInput = {};
    if (query.payChannel) {
      where.payChannel = query.payChannel;
    }
    const createdAt =
      resolveDateFilter(query) ?? resolveRange(query.range);
    if (createdAt) {
      where.createdAt = createdAt;
    }

    // 应收金额区间：闭区间，单侧缺省表示不限
    if (query.minFen !== undefined || query.maxFen !== undefined) {
      if (
        query.minFen !== undefined &&
        query.maxFen !== undefined &&
        query.minFen > query.maxFen
      ) {
        throw new BadRequestException(
          'Minimum amount cannot be greater than maximum',
        );
      }
      const payable: Prisma.IntFilter = {};
      if (query.minFen !== undefined) {
        payable.gte = query.minFen;
      }
      if (query.maxFen !== undefined) {
        payable.lte = query.maxFen;
      }
      where.payableFen = payable;
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return { items, total, page, pageSize };
  }

  async findOne(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  /**
   * 导出指定时间段的订单为 CSV（UTF-8 with BOM，Excel 可直接打开）。
   * 空时间段不生成空文件，返回 400 提示。
   */
  async exportCsv(from: string, to: string) {
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException('Start time cannot be after end time');
    }

    const where: Prisma.OrderWhereInput = {
      createdAt: { gte: fromDate, lte: toDate },
    };

    const total = await this.prisma.order.count({ where });
    if (total === 0) {
      throw new BadRequestException('No orders in this period');
    }
    if (total > EXPORT_LIMIT) {
      throw new BadRequestException('Too many orders, export in smaller ranges');
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });

    const lines = [CSV_HEADER.map(csvCell).join(',')];
    for (const order of orders) {
      lines.push(
        [
          order.orderNo,
          formatDateTime(order.createdAt),
          order.user?.name ?? '',
          order.items
            .map((item) => `${item.name} x${item.qty} @${item.priceFen}`)
            .join(' | '),
          order.subtotalFen,
          order.discountFen,
          order.payableFen,
          CHANNEL_LABELS[order.payChannel] ?? order.payChannel,
          order.proofUrl ?? '',
          STATUS_LABELS[order.status] ?? order.status,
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
    const filename = `orders_${storePart}_${datePart(fromDate)}_${datePart(
      toDate,
    )}.csv`;
    return { filename, csv };
  }

  /** clientOrderNo 唯一约束冲突时返回既有订单，实现幂等 */
  private async resolveDuplicate(error: unknown, clientOrderNo: string) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const existing = await this.prisma.order.findUnique({
        where: { clientOrderNo },
        include: ORDER_INCLUDE,
      });
      if (existing) {
        return existing;
      }
    }
    throw error;
  }
}

/** 生成唯一订单号：SO + 时间戳(yyyyMMddHHmmss) + 4 位随机数 */
function buildOrderNo(): string {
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
  return `SO${stamp}${random}`;
}

/**
 * 自定义日期区间（订单页筛选）：按本地日边界解析 YYYY-MM-DD，
 * 起始日取 00:00:00，结束日取 23:59:59.999；缺省端不限。
 * 提供日期时优先于 today / week 预设。
 */
function resolveDateFilter(query: {
  fromDate?: string;
  toDate?: string;
}): Prisma.DateTimeFilter | undefined {
  const { fromDate, toDate } = query;
  if (!fromDate && !toDate) {
    return undefined;
  }
  const filter: Prisma.DateTimeFilter = {};
  if (fromDate) {
    filter.gte = startOfDay(parseDateOnly(fromDate));
  }
  if (toDate) {
    const end = parseDateOnly(toDate);
    filter.lte = new Date(
      end.getFullYear(),
      end.getMonth(),
      end.getDate(),
      23,
      59,
      59,
      999,
    );
  }
  if (
    filter.gte instanceof Date &&
    filter.lte instanceof Date &&
    filter.gte.getTime() > filter.lte.getTime()
  ) {
    throw new BadRequestException('Start date cannot be after end date');
  }
  return filter;
}

/** 取本地日 00:00:00.000（订单筛选起始边界） */
function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** 解析 YYYY-MM-DD 为本地日期，非法日期（如 2026-02-31）返回 400 */
function parseDateOnly(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new BadRequestException('Invalid date format');
  }
  return date;
}

/** today：今日 00:00 起；week：本周一 00:00 起；all：不限 */
function resolveRange(
  range?: OrderRange,
): Prisma.DateTimeFilter | undefined {
  if (!range || range === 'all') {
    return undefined;
  }
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'week') {
    // 周一为一周起点（getDay: 0=周日），对齐 PRD 4.5
    const day = start.getDay();
    const diff = (day + 6) % 7;
    start.setDate(start.getDate() - diff);
  }
  return { gte: start };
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
