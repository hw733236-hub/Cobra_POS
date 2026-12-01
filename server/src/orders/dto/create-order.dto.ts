import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { PayChannel } from '@prisma/client';

export class OrderItemInputDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: '数量必须大于 0' })
  qty: number;
}

export class CreateOrderDto {
  /** 前端生成的幂等键，重复提交返回既有订单 */
  @IsString()
  @Length(1, 64)
  clientOrderNo: string;

  @IsArray()
  @ArrayMinSize(1, { message: '订单至少包含一件商品' })
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];

  @IsEnum(PayChannel, { message: '不支持的收款方式' })
  payChannel: PayChannel;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: '折扣金额不能为负' })
  discountFen?: number;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  proofUrl?: string;
}
