import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class StockOutDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: '出库数量必须大于 0' })
  qty: number;
}
