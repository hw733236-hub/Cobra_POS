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
  @Length(1, 80, { message: 'Product name must be 1-80 characters' })
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Price must be greater than 0' })
  priceFen?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: 'Cost cannot be negative' })
  costFen?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: 'Stock cannot be negative' })
  stock?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0, { message: 'Reorder level cannot be negative' })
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
