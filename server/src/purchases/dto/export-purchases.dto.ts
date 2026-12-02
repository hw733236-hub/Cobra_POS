import { IsDateString } from 'class-validator';

export class ExportPurchasesDto {
  @IsDateString()
  from: string;

  @IsDateString()
  to: string;
}
