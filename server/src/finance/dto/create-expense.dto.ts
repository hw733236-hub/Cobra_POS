import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
} from 'class-validator';

export class CreateExpenseDto {
  @IsString()
  @Length(1, 80, { message: 'Expense name must be 1-80 characters' })
  name: string;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Amount must be greater than 0' })
  amountFen: number;

  /** 费用发生日期，YYYY-MM-DD 或完整 ISO 时间 */
  @IsDateString({}, { message: 'Invalid expense date' })
  date: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  note?: string;
}
