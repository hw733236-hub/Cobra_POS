import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class UpdateStoreDto {
  @IsOptional()
  @IsString()
  @Length(1, 80, { message: 'Store name must be 1-80 characters' })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  address?: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 80)
  businessHours?: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  code?: string;

  /** 退款时效（小时）：0 表示不限时间，最多 365 天 */
  @IsOptional()
  @IsInt({ message: 'Refund window must be whole hours' })
  @Min(0, { message: 'Refund window cannot be negative' })
  @Max(8760, { message: 'Refund window cannot exceed 8760 hours' })
  refundWindowHours?: number;
}
