import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';
import { UserStatus } from '@prisma/client';
import { PERMISSION_KEYS } from '../../common/permissions';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 40, { message: '姓名长度需为 1~40 位' })
  name?: string;

  @IsOptional()
  @IsIn([UserStatus.active, UserStatus.disabled], { message: '状态不合法' })
  status?: UserStatus;

  /** 覆盖式更新模块权限；仅对 staff 生效 */
  @IsOptional()
  @IsArray()
  @IsIn([...PERMISSION_KEYS], {
    each: true,
    message: '权限项不合法',
  })
  permissions?: string[];

  /** 兼容旧客户端：等价于 permissions 包含 inventory */
  @IsOptional()
  @IsBoolean({ message: '库存权限必须为布尔值' })
  canManageInventory?: boolean;
}
