import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { UserStatus } from '@prisma/client';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 40, { message: '姓名长度需为 1~40 位' })
  name?: string;

  @IsOptional()
  @IsIn([UserStatus.active, UserStatus.disabled], { message: '状态不合法' })
  status?: UserStatus;
}
