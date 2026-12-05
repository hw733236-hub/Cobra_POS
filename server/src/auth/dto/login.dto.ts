import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class LoginDto {
  @IsString()
  @Matches(/^\d{8}$/, { message: 'Staff ID must be 8 digits' })
  account: string;

  @IsString()
  @Length(6, 32, { message: 'Password must be 6-32 characters' })
  password: string;

  /** 浏览器持久化的设备标识；旧客户端未传时按账号兼容为同一设备 */
  @IsOptional()
  @IsString()
  @Length(8, 64, { message: 'Device ID must be 8-64 characters' })
  deviceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Device name must be at most 120 characters' })
  deviceName?: string;

  /** 接管已登录会话：仅超级管理员有效，通过后旧设备 token 立即失效 */
  @IsOptional()
  @IsBoolean({ message: 'Takeover must be true or false' })
  takeover?: boolean;
}
