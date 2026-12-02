import { IsDateString, IsOptional } from 'class-validator';

export class QueryExpensesDto {
  @IsOptional()
  @IsDateString({}, { message: '起始日期格式不正确' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: '结束日期格式不正确' })
  to?: string;
}
