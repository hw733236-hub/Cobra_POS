import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
} from 'class-validator';

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @Length(1, 80, { message: '商品名称长度需为 1~80 位' })
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: '售价必须大于 0' })
  priceFen?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: '成本不能为负' })
  costFen?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: '库存不能为负' })
  stock?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: '安全库存不能为负' })
  safetyStock?: number;

  @IsOptional()
  @IsString()
  @Length(0, 20)
  unit?: string;

  @IsOptional()
  @IsString()
  @Length(0, 64)
  barcode?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  imageUrl?: string;

  @IsOptional()
  @IsBoolean()
  onSale?: boolean;
}
