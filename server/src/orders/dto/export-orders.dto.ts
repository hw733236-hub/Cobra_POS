import { IsDateString } from 'class-validator';

export class ExportOrdersDto {
  @IsDateString()
  from: string;

  @IsDateString()
  to: string;
}
