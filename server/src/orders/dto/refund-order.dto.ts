import { PayChannel } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
} from 'class-validator';

export class RefundOrderDto {
  /** 退款原因（店长必填，用于订单留痕与异常对账） */
  @IsString()
  @Length(1, 255, { message: '退款原因不能为空且不超过 255 字' })
  reason: string;

  /** 本次退款金额；为空时退回订单剩余可退金额 */
  @IsOptional()
  @IsInt({ message: '退款金额必须是整数分' })
  @Min(1, { message: '退款金额必须大于 0' })
  amountFen?: number;

  /** 退款渠道：必须是在 Settings 中启用的收款渠道 */
  @IsOptional()
  @IsEnum(PayChannel, {
    message: '退款渠道必须是 cash、kpay、wave 或 trusty',
  })
  refundMethod?: PayChannel;

  /** 是否回补库存，仅整单退完时生效；部分退款不回补 */
  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}
