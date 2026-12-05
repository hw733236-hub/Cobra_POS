import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreatePurchaseItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Quantity must be greater than 0' })
  qty: number;

  /** 进价（最小货币单位） */
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: 'Unit cost cannot be negative' })
  priceFen: number;
}

export class CreatePurchaseDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  supplierId: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'A purchase order needs at least one item' })
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items: CreatePurchaseItemDto[];
}
