import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, Matches, Min } from 'class-validator';
import { PayChannel } from '@prisma/client';

export type OrderRange = 'today' | 'week' | 'all';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class QueryOrdersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize: number = 20;

  @IsOptional()
  @IsIn(['today', 'week', 'all'])
  range?: OrderRange;

  @IsOptional()
  @IsEnum(PayChannel)
  payChannel?: PayChannel;

  /** 起始日（本地日边界，含当天），格式 YYYY-MM-DD */
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  /** 结束日（本地日边界，含当天），格式 YYYY-MM-DD */
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  /** 应收金额下限（MMK 最小单位，含） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minFen?: number;

  /** 应收金额上限（MMK 最小单位，含） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxFen?: number;
}
