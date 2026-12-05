import { BadRequestException, Injectable } from '@nestjs/common';
import {
  PayChannel,
  Prisma,
  PurchaseStatus,
  RefundMethod,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BalanceSheetDto } from './dto/balance-sheet.dto';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { FinanceRangeDto } from './dto/finance-range.dto';
import { QueryExpensesDto } from './dto/query-expenses.dto';

const PAY_CHANNELS: PayChannel[] = ['cash', 'kpay', 'wave', 'trusty'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 利润表（简化口径）：
   * 营业收入 = 期间销售 − 期间退款；营业成本 = 销售成本 − 退款成本；
   * 费用 = 期间内手工录入费用；净利润 = 毛利 − 费用。
   * 退款按退款明细 `createdAt` 归属期间，支持多次部分退款；
   * 只有回补库存的退款才冲减销售成本。
   */
  async incomeStatement(dto: FinanceRangeDto) {
    const { from, to } = this.resolveRange(dto.from, dto.to);

    const [sales, refunds, expenses] = await Promise.all([
      this.prisma.order.findMany({
        where: { createdAt: { gte: from, lte: to } },
        include: {
          items: { include: { product: { select: { costFen: true } } } },
        },
      }),
      this.prisma.orderRefund.findMany({
        where: {
          createdAt: { gte: from, lte: to },
        },
        include: {
          order: {
            include: {
              items: { include: { product: { select: { costFen: true } } } },
            },
          },
        },
      }),
      this.prisma.financeExpense.findMany({
        where: { date: { gte: from, lte: to } },
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
      }),
    ]);

    const salesByChannel = emptyChannelMap();
    let grossRevenueFen = 0;
    let grossCogsFen = 0;
    for (const order of sales) {
      grossRevenueFen += order.payableFen;
      salesByChannel[order.payChannel] += order.payableFen;
      grossCogsFen += orderCost(order.items);
    }

    const refundByChannel = emptyChannelMap();
    let refundRevenueFen = 0;
    let refundCogsFen = 0;
    for (const refund of refunds) {
      refundRevenueFen += refund.amountFen;
      refundByChannel[refundChannel(refund)] += refund.amountFen;
      if (refund.restocked) {
        refundCogsFen += orderCost(refund.order.items);
      }
    }

    const revenueByChannel = emptyChannelMap();
    for (const channel of PAY_CHANNELS) {
      revenueByChannel[channel] =
        salesByChannel[channel] - refundByChannel[channel];
    }

    const revenueFen = grossRevenueFen - refundRevenueFen;
    const cogsFen = grossCogsFen - refundCogsFen;
    const grossProfitFen = revenueFen - cogsFen;
    const expensesFen = expenses.reduce((sum, item) => sum + item.amountFen, 0);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      grossRevenueFen,
      refundRevenueFen,
      revenueFen,
      grossCogsFen,
      refundCogsFen,
      cogsFen,
      grossProfitFen,
      expensesFen,
      netProfitFen: grossProfitFen - expensesFen,
      orderCount: sales.length,
      refundCount: refunds.length,
      revenueByChannel,
      refundByChannel,
      expenses,
    };
  }

  /**
   * 资产负债表（简化口径，按时间点）：
   * 货币资金 = 累计已收款 − 累计退款 − 已完成采购 − 累计费用；
   * 存货 = 按库存流水回推的时点库存 × 当前成本价；
   * 应付账款 = 未完成（pending / partial）采购单金额；所有者权益 = 资产 − 负债。
   */
  async balanceSheet(dto: BalanceSheetDto) {
    const asOf = dto.asOf ? parseDatePoint(dto.asOf, true) : new Date();

    const [
      collections,
      refunds,
      paidPurchases,
      expenses,
      payables,
      products,
      futureLogs,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: { createdAt: { lte: asOf } },
        _sum: { payableFen: true },
      }),
      this.prisma.orderRefund.aggregate({
        where: { createdAt: { lte: asOf } },
        _sum: { amountFen: true },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: { status: PurchaseStatus.done, createdAt: { lte: asOf } },
        _sum: { totalFen: true },
      }),
      this.prisma.financeExpense.aggregate({
        where: { date: { lte: asOf } },
        _sum: { amountFen: true },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: {
          status: { in: [PurchaseStatus.pending, PurchaseStatus.partial] },
          createdAt: { lte: asOf },
        },
        _sum: { totalFen: true },
      }),
      this.prisma.product.findMany({
        where: { createdAt: { lte: asOf } },
        select: { id: true, stock: true, costFen: true },
      }),
      this.prisma.stockLog.groupBy({
        by: ['productId'],
        where: { createdAt: { gt: asOf } },
        _sum: { qty: true },
      }),
    ]);

    const futureQty = new Map<number, number>();
    for (const log of futureLogs) {
      futureQty.set(log.productId, log._sum.qty ?? 0);
    }

    let inventoryFen = 0;
    for (const product of products) {
      const stockAtAsOf = product.stock - (futureQty.get(product.id) ?? 0);
      inventoryFen += stockAtAsOf * product.costFen;
    }

    const collectionsFen = collections._sum.payableFen ?? 0;
    const refundsFen = refunds._sum.amountFen ?? 0;
    const purchasesFen = paidPurchases._sum.totalFen ?? 0;
    const expensesFen = expenses._sum.amountFen ?? 0;
    const cashFen = collectionsFen - refundsFen - purchasesFen - expensesFen;
    const accountsPayableFen = payables._sum.totalFen ?? 0;
    const totalAssetsFen = cashFen + inventoryFen;
    const ownerEquityFen = totalAssetsFen - accountsPayableFen;

    return {
      asOf: asOf.toISOString(),
      cashFen,
      cashBreakdown: {
        collectionsFen,
        refundsFen,
        purchasesFen,
        expensesFen,
      },
      inventoryFen,
      totalAssetsFen,
      accountsPayableFen,
      totalLiabilitiesFen: accountsPayableFen,
      ownerEquityFen,
    };
  }

  /**
   * 现金流量表（简化口径）：
   * 经营流入 = 期间订单收款（含后续退款订单的原始收款）；
   * 流出 = 期间退款 + 期间已完成采购 + 期间费用。
   * 采购以采购单创建时间作为付款时点；未完成采购不计入现金流出，列入应付账款。
   */
  async cashFlow(dto: FinanceRangeDto) {
    const { from, to } = this.resolveRange(dto.from, dto.to);

    const [inflows, refunds, purchases, expenses] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['payChannel'],
        where: { createdAt: { gte: from, lte: to } },
        _sum: { payableFen: true },
      }),
      this.prisma.orderRefund.findMany({
        where: { createdAt: { gte: from, lte: to } },
        select: {
          amountFen: true,
          method: true,
          order: { select: { payChannel: true } },
        },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: {
          status: PurchaseStatus.done,
          createdAt: { gte: from, lte: to },
        },
        _sum: { totalFen: true },
      }),
      this.prisma.financeExpense.aggregate({
        where: { date: { gte: from, lte: to } },
        _sum: { amountFen: true },
      }),
    ]);

    const inflowByChannel = emptyChannelMap();
    let operatingInflowFen = 0;
    for (const row of inflows) {
      const amount = row._sum.payableFen ?? 0;
      inflowByChannel[row.payChannel] = amount;
      operatingInflowFen += amount;
    }

    const refundByChannel = emptyChannelMap();
    let refundOutflowFen = 0;
    for (const refund of refunds) {
      refundByChannel[refundChannel(refund)] += refund.amountFen;
      refundOutflowFen += refund.amountFen;
    }

    const purchaseOutflowFen = purchases._sum.totalFen ?? 0;
    const expenseOutflowFen = expenses._sum.amountFen ?? 0;
    const netCashFlowFen =
      operatingInflowFen -
      refundOutflowFen -
      purchaseOutflowFen -
      expenseOutflowFen;

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      operatingInflowFen,
      refundOutflowFen,
      purchaseOutflowFen,
      expenseOutflowFen,
      netCashFlowFen,
      inflowByChannel,
      refundByChannel,
    };
  }

  async listExpenses(query: QueryExpensesDto) {
    const where: Prisma.FinanceExpenseWhereInput = {};
    if (query.from || query.to) {
      where.date = {
        ...(query.from ? { gte: parseDatePoint(query.from, false) } : {}),
        ...(query.to ? { lte: parseDatePoint(query.to, true) } : {}),
      };
    }
    return this.prisma.financeExpense.findMany({
      where,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
    });
  }

  async createExpense(dto: CreateExpenseDto) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Expense name is required');
    }
    const date = parseDatePoint(dto.date, false);
    return this.prisma.financeExpense.create({
      data: {
        name,
        amountFen: dto.amountFen,
        date,
        note: dto.note?.trim() || null,
      },
    });
  }

  private resolveRange(fromValue: string, toValue: string) {
    const from = parseDatePoint(fromValue, false);
    const to = parseDatePoint(toValue, true);
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('Start date cannot be after end date');
    }
    return { from, to };
  }
}

/** 0 值渠道映射，保证四个渠道都出现在响应中 */
function emptyChannelMap(): Record<PayChannel, number> {
  return { cash: 0, kpay: 0, wave: 0, trusty: 0 };
}

/** 退款实际退回渠道；历史 bank 记录沿用订单原收款渠道归类 */
function refundChannel(refund: {
  method: RefundMethod;
  order: { payChannel: PayChannel };
}): PayChannel {
  return refund.method === RefundMethod.bank
    ? refund.order.payChannel
    : refund.method;
}

/** 订单明细成本合计（按商品当前成本价） */
function orderCost(items: { qty: number; product: { costFen: number } }[]): number {
  return items.reduce((sum, item) => sum + item.product.costFen * item.qty, 0);
}

/**
 * 解析日期：date-only 按本地日边界（00:00 / 23:59:59.999），
 * 完整 ISO 时间原样使用；非法日期抛 400。
 */
function parseDatePoint(value: string, endOfDay: boolean): Date {
  if (DATE_ONLY.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const date = endOfDay
      ? new Date(year, month - 1, day, 23, 59, 59, 999)
      : new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      throw new BadRequestException('Invalid date format');
    }
    return date;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('Invalid date format');
  }
  return parsed;
}
