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
  @Min(1, { message: 'Received quantity must be greater than 0' })
  qty: number;
}

export class ReceivePurchaseDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one line to receive' })
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseItemDto)
  items: ReceivePurchaseItemDto[];
}
