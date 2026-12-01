import { IsString, Length, Matches } from 'class-validator';

/** 新密码规则：8~20 位，且同时包含字母与数字 */
export const NEW_PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d!@#$%^&*._-]{8,20}$/;

export class ChangePasswordDto {
  @IsString()
  oldPassword: string;

  @IsString()
  @Length(8, 20, { message: '新密码长度需为 8~20 位' })
  @Matches(NEW_PASSWORD_RULE, {
    message: '新密码需包含字母与数字，长度 8~20 位',
  })
  newPassword: string;
}
