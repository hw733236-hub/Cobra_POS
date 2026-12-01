import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, PayChannel, Shift, ShiftStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EndShiftDto } from './dto/end-shift.dto';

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

  /**
   * 交班对账：录入实盘现金 → 计算差异 → 落库汇总并置为 closed。
   * 差异非 0 时必须填写备注（PRD 4.20）。
   */
  async end(userId: number, id: number, dto: EndShiftDto) {
    const shift = await this.prisma.shift.findUnique({ where: { id } });
    if (!shift) {
      throw new NotFoundException('班次不存在');
    }
    if (shift.userId !== userId) {
      throw new ForbiddenException('无权操作他人班次');
    }
    if (shift.status === ShiftStatus.closed) {
      throw new ConflictException('班次已结束');
    }

    const summary = await this.buildSummary(shift);
    const cashDiffFen = dto.cashCountedFen - summary.expectedCashFen;
    if (cashDiffFen !== 0 && !dto.diffNote?.trim()) {
      throw new BadRequestException('请填写差异备注');
    }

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
        cashCountedFen: dto.cashCountedFen,
        cashDiffFen,
        diffNote: dto.diffNote?.trim() || null,
      },
    });
    return {
      shift: closed,
      summary: {
        ...summary,
        cashCountedFen: dto.cashCountedFen,
        cashDiffFen,
      },
    };
  }

  /**
   * 按收款渠道汇总当前班次：各渠道收款与笔数、退款（含现金退款）与合计。
   * `expectedCashFen` = 现金收款 − 现金退款，供交班现金清点比对。
   */
  private async buildSummary(shift: Shift) {
    const [grouped, refundGrouped] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['payChannel'],
        where: { shiftId: shift.id, status: OrderStatus.completed },
        _sum: { payableFen: true },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['payChannel'],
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

    const refundByChannel: Record<PayChannel, number> = {
      cash: 0,
      kpay: 0,
      wave: 0,
      trusty: 0,
    };
    let refundFen = 0;
    for (const row of refundGrouped) {
      refundByChannel[row.payChannel] = row._sum.payableFen ?? 0;
      refundFen += row._sum.payableFen ?? 0;
    }

    return {
      shiftId: shift.id,
      startedAt: shift.startedAt,
      status: shift.status,
      cashFen: byChannel.cash,
      kpayFen: byChannel.kpay,
      waveFen: byChannel.wave,
      trustyFen: byChannel.trusty,
      refundFen,
      cashRefundFen: refundByChannel.cash,
      totalFen:
        byChannel.cash +
        byChannel.kpay +
        byChannel.wave +
        byChannel.trusty,
      orderCount,
      expectedCashFen: byChannel.cash - refundByChannel.cash,
    };
  }
}
