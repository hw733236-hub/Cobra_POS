import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @Matches(/^\d{8}$/, { message: '账号必须为 8 位数字' })
  account: string;

  @IsString()
  @Length(6, 32, { message: '密码长度需为 6~32 位' })
  password: string;

  /** 浏览器持久化的设备标识；旧客户端未传时按账号兼容为同一设备 */
  @IsOptional()
  @IsString()
  @Length(8, 64, { message: '设备标识长度需为 8~64 位' })
  deviceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: '设备名称最多 120 个字符' })
  deviceName?: string;
}
