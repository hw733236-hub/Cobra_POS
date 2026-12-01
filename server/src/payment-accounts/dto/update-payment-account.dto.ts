import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class UpdatePaymentAccountDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 64)
  merchantNo?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  qrCodeUrl?: string;
}
