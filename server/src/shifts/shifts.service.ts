import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, PayChannel, Shift, ShiftStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ShiftsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 开始当班；若已有进行中的班次则直接返回该班次 */
  async start(userId: number) {
    const open = await this.prisma.shift.findFirst({
      where: { userId, status: ShiftStatus.open },
    });
    if (open) {
      return open;
    }
    return this.prisma.shift.create({ data: { userId } });
  }

  async current(userId: number) {
    const shift = await this.prisma.shift.findFirst({
      where: { userId, status: ShiftStatus.open },
    });
    if (!shift) {
      return null;
    }
    return this.buildSummary(shift);
  }

  async end(userId: number, id: number) {
    const shift = await this.prisma.shift.findUnique({ where: { id } });
    if (!shift || shift.userId !== userId) {
      throw new NotFoundException('班次不存在');
    }
    if (shift.status === ShiftStatus.closed) {
      throw new ConflictException('班次已结束');
    }
    const summary = await this.buildSummary(shift);
    const closed = await this.prisma.shift.update({
      where: { id },
      data: {
        status: ShiftStatus.closed,
        endedAt: new Date(),
        cashFen: summary.cashFen,
        kpayFen: summary.kpayFen,
        waveFen: summary.waveFen,
        trustyFen: summary.trustyFen,
        refundFen: summary.refundFen,
        totalFen: summary.totalFen,
        orderCount: summary.orderCount,
      },
    });
    return { shift: closed, summary };
  }

  /** 按收款渠道汇总当前班次（订单模块上线前为 0） */
  private async buildSummary(shift: Shift) {
    const [grouped, refundAgg] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['payChannel'],
        where: { shiftId: shift.id, status: OrderStatus.completed },
        _sum: { payableFen: true },
        _count: { _all: true },
      }),
      this.prisma.order.aggregate({
        where: { shiftId: shift.id, status: OrderStatus.refunded },
        _sum: { payableFen: true },
      }),
    ]);

    const byChannel: Record<PayChannel, number> = {
      cash: 0,
      kpay: 0,
      wave: 0,
      trusty: 0,
    };
    let orderCount = 0;
    for (const row of grouped) {
      byChannel[row.payChannel] = row._sum.payableFen ?? 0;
      orderCount += row._count._all;
    }

    return {
      shiftId: shift.id,
      startedAt: shift.startedAt,
      status: shift.status,
      cashFen: byChannel.cash,
      kpayFen: byChannel.kpay,
      waveFen: byChannel.wave,
      trustyFen: byChannel.trusty,
      refundFen: refundAgg._sum.payableFen ?? 0,
      totalFen:
        byChannel.cash +
        byChannel.kpay +
        byChannel.wave +
        byChannel.trusty,
      orderCount,
    };
  }
}
