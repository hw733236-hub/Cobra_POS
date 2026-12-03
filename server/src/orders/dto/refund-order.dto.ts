import { RefundMethod } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';

export class RefundOrderDto {
  /** 退款原因（店长必填，用于订单留痕与异常对账） */
  @IsString()
  @Length(1, 255, { message: '退款原因不能为空且不超过 255 字' })
  reason: string;

  /** 退款路径：现金退款从钱箱支出，银行退款不抵减当班现金 */
  @IsOptional()
  @IsEnum(RefundMethod, { message: '退款路径必须是 cash 或 bank' })
  refundMethod?: RefundMethod;

  /** 是否回补库存，默认回补（PRD 4.15） */
  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}
