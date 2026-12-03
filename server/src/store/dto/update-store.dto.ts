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
  @Length(1, 80, { message: '门店名称长度需为 1~80 位' })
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
  @IsInt({ message: '退款时效必须是整数小时' })
  @Min(0, { message: '退款时效不能小于 0' })
  @Max(8760, { message: '退款时效不能超过 8760 小时' })
  refundWindowHours?: number;
}
