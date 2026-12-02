import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReceivePurchaseItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  /** 本次收货数量 */
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: '收货数量必须大于 0' })
  qty: number;
}

export class ReceivePurchaseDto {
  @IsArray()
  @ArrayMinSize(1, { message: '收货至少包含一件商品' })
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseItemDto)
  items: ReceivePurchaseItemDto[];
}
