import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  Min,
  ValidateNested,
} from 'class-validator';

export class StockCheckItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  /** 实盘数量 */
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: '实盘数量不能为负' })
  countedQty: number;
}

export class StockCheckDto {
  @IsArray()
  @ArrayMinSize(1, { message: '盘点至少包含一件商品' })
  @ValidateNested({ each: true })
  @Type(() => StockCheckItemDto)
  items: StockCheckItemDto[];
}
