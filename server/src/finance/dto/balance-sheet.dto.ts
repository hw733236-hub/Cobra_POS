import { IsDateString, IsOptional } from 'class-validator';

export class BalanceSheetDto {
  /** 资产负债表时间点；YYYY-MM-DD 表示当日结束，缺省为当前时间 */
  @IsOptional()
  @IsDateString({}, { message: 'Invalid date format' })
  asOf?: string;
}
