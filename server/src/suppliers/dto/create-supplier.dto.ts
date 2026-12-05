import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';

export class CreateSupplierDto {
  @IsString()
  @Length(1, 80, { message: 'Supplier name must be 1-80 characters' })
  name: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  contact?: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  address?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  note?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  status?: boolean;
}
