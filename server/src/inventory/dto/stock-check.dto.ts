import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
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
  @Min(0, { message: 'Counted quantity cannot be negative' })
  countedQty: number;
}

export class StockCheckDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one product to count' })
  @ValidateNested({ each: true })
  @Type(() => StockCheckItemDto)
  items: StockCheckItemDto[];

  /** 差异单备注（可选） */
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'Note must be at most 255 characters' })
  note?: string;
}
