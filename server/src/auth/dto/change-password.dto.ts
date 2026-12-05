import { IsString, Length, Matches } from 'class-validator';

/** 新密码规则：8~20 位，且同时包含字母与数字 */
export const NEW_PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d!@#$%^&*._-]{8,20}$/;

export class ChangePasswordDto {
  @IsString()
  oldPassword: string;

  @IsString()
  @Length(8, 20, { message: 'Password must be 8-20 characters' })
  @Matches(NEW_PASSWORD_RULE, {
    message: 'Password must be 8-20 characters with letters and numbers',
  })
  newPassword: string;
}
