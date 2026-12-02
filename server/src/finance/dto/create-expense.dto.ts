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
  @Length(1, 80, { message: '费用名称长度需为 1~80 位' })
  name: string;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: '费用金额必须大于 0' })
  amountFen: number;

  /** 费用发生日期，YYYY-MM-DD 或完整 ISO 时间 */
  @IsDateString({}, { message: '费用日期格式不正确' })
  date: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  note?: string;
}
