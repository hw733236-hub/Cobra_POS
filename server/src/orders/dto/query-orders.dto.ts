import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { PayChannel } from '@prisma/client';

export type OrderRange = 'today' | 'week' | 'all';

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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minFen?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxFen?: number;
}
