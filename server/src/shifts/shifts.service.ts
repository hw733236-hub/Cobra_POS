import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PayChannel, RefundMethod, Shift, ShiftStatus } from '@prisma/client';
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
      throw new NotFoundException('Shift not found');
    }
    if (shift.userId !== userId) {
      throw new ForbiddenException('You can only operate your own shift');
    }
    if (shift.status === ShiftStatus.closed) {
      throw new ConflictException('Shift already closed');
    }

    const summary = await this.buildSummary(shift);
    const cashDiffFen = dto.cashCountedFen - summary.expectedCashFen;
    if (cashDiffFen !== 0 && !dto.diffNote?.trim()) {
      throw new BadRequestException('A note is required when cash does not match');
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
   * 按收款渠道汇总当前班次：全部订单收款与笔数、退款明细与合计。
   * 班次收款按订单原收款计算，退款按退款路径计算；只有现金退款抵减
   * `expectedCashFen`，银行退款只计入退款总额。
   * `totalFen` 按 PRD 4.20 口径为「收款合计 − 退款合计」，`grossFen` 保留毛收款；
   * 三方渠道缺收款凭证的订单单独统计，供交班时人工确认（PRD 4.20）。
   */
  private async buildSummary(shift: Shift) {
    const [grouped, refundGrouped, missingProof] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['payChannel'],
        where: { shiftId: shift.id },
        _sum: { payableFen: true },
        _count: { _all: true },
      }),
      this.prisma.orderRefund.groupBy({
        by: ['method'],
        where: { order: { shiftId: shift.id } },
        _sum: { amountFen: true },
      }),
      this.prisma.order.aggregate({
        where: {
          shiftId: shift.id,
          payChannel: { not: PayChannel.cash },
          proofUrl: null,
        },
        _count: { _all: true },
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

    let refundFen = 0;
    let cashRefundFen = 0;
    for (const row of refundGrouped) {
      const amount = row._sum.amountFen ?? 0;
      refundFen += amount;
      if (row.method === RefundMethod.cash) {
        cashRefundFen += amount;
      }
    }

    const grossFen =
      byChannel.cash +
      byChannel.kpay +
      byChannel.wave +
      byChannel.trusty;

    return {
      shiftId: shift.id,
      startedAt: shift.startedAt,
      status: shift.status,
      cashFen: byChannel.cash,
      kpayFen: byChannel.kpay,
      waveFen: byChannel.wave,
      trustyFen: byChannel.trusty,
      refundFen,
      cashRefundFen,
      grossFen,
      // PRD 4.20：合计 = 收款合计 − 退款合计
      totalFen: grossFen - refundFen,
      orderCount,
      expectedCashFen: byChannel.cash - cashRefundFen,
      /** 三方渠道缺收款凭证、需人工确认的订单 */
      missingProofCount: missingProof._count._all,
      missingProofFen: missingProof._sum.payableFen ?? 0,
    };
  }
}
