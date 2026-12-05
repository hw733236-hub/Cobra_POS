import { BadRequestException, Injectable } from '@nestjs/common';
import { PayChannel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdatePaymentAccountDto } from './dto/update-payment-account.dto';

/** 固定渠道顺序，保证前端渲染稳定 */
const CHANNEL_ORDER: PayChannel[] = [
  PayChannel.cash,
  PayChannel.kpay,
  PayChannel.wave,
  PayChannel.trusty,
];

@Injectable()
export class PaymentAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 全部收款渠道（缺失的渠道按未启用返回，便于前端稳定渲染） */
  async findAll() {
    const accounts = await this.prisma.paymentAccount.findMany();
    const byChannel = new Map(accounts.map((item) => [item.channel, item]));

    return CHANNEL_ORDER.map((channel) => {
      const account = byChannel.get(channel);
      return {
        channel,
        merchantNo: account?.merchantNo ?? null,
        qrCodeUrl: account?.qrCodeUrl ?? null,
        enabled: account?.enabled ?? false,
      };
    });
  }

  /** 配置收款渠道（启用开关 / 商户号 / 收款码） */
  async update(channel: PayChannel, dto: UpdatePaymentAccountDto) {
    if (!CHANNEL_ORDER.includes(channel)) {
      throw new BadRequestException('Unsupported payment channel');
    }

    return this.prisma.paymentAccount.upsert({
      where: { channel },
      update: {
        enabled: dto.enabled,
        merchantNo:
          dto.merchantNo === undefined
            ? undefined
            : dto.merchantNo.trim() || null,
        qrCodeUrl:
          dto.qrCodeUrl === undefined
            ? undefined
            : dto.qrCodeUrl.trim() || null,
      },
      create: {
        channel,
        enabled: dto.enabled ?? false,
        merchantNo: dto.merchantNo?.trim() || null,
        qrCodeUrl: dto.qrCodeUrl?.trim() || null,
      },
    });
  }
}
