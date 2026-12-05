import { IsDateString } from 'class-validator';

export class FinanceRangeDto {
  /** 起始日期，支持 YYYY-MM-DD（按本地日 00:00）或完整 ISO 时间 */
  @IsDateString({}, { message: 'Invalid start date' })
  from: string;

  /** 结束日期，支持 YYYY-MM-DD（含当日 23:59:59.999）或完整 ISO 时间 */
  @IsDateString({}, { message: 'Invalid end date' })
  to: string;
}
