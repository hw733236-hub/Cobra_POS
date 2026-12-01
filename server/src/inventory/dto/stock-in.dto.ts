import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class StockInDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: '入库数量必须大于 0' })
  qty: number;

  /** 提供时同步更新商品成本价 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  costFen?: number;
}
