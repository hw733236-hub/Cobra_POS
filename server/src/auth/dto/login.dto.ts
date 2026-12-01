import { IsString, Length, Matches } from 'class-validator';

export class LoginDto {
  @IsString()
  @Matches(/^\d{8}$/, { message: '账号必须为 8 位数字' })
  account: string;

  @IsString()
  @Length(6, 32, { message: '密码长度需为 6~32 位' })
  password: string;
}
