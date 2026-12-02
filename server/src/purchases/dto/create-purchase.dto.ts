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
  @Min(1, { message: '采购数量必须大于 0' })
  qty: number;

  /** 进价（最小货币单位） */
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: '进价不能为负' })
  priceFen: number;
}

export class CreatePurchaseDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  supplierId: number;

  @IsArray()
  @ArrayMinSize(1, { message: '采购单至少包含一件商品' })
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items: CreatePurchaseItemDto[];
}
