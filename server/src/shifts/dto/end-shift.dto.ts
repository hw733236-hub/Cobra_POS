import { IsInt, IsOptional, IsString, Length, Min } from 'class-validator';

export class EndShiftDto {
  @IsInt({ message: '请输入实盘现金' })
  @Min(0, { message: '实盘现金不能为负' })
  cashCountedFen: number;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  diffNote?: string;
}
