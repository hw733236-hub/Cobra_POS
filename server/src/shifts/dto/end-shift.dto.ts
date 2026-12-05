import { IsInt, IsOptional, IsString, Length, Min } from 'class-validator';

export class EndShiftDto {
  @IsInt({ message: 'Counted cash is required' })
  @Min(0, { message: 'Counted cash cannot be negative' })
  cashCountedFen: number;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  diffNote?: string;
}
