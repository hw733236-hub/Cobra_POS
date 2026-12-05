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
  @Min(1, { message: 'Quantity must be greater than 0' })
  qty: number;
}

export class CreateOrderDto {
  /** 前端生成的幂等键，重复提交返回既有订单 */
  @IsString()
  @Length(1, 64)
  clientOrderNo: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'An order needs at least one item' })
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items: OrderItemInputDto[];

  @IsEnum(PayChannel, { message: 'Unsupported payment method' })
  payChannel: PayChannel;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: 'Discount cannot be negative' })
  discountFen?: number;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  proofUrl?: string;
}
