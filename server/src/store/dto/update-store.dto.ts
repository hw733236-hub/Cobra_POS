import { IsOptional, IsString, Length } from 'class-validator';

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
}
