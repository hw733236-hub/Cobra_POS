import { IsDateString, IsOptional } from 'class-validator';

export class QueryExpensesDto {
  @IsOptional()
  @IsDateString({}, { message: 'Invalid start date' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Invalid end date' })
  to?: string;
}
