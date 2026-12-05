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
  @Length(1, 40, { message: 'Name must be 1-40 characters' })
  name?: string;

  @IsOptional()
  @IsIn([UserStatus.active, UserStatus.disabled], { message: 'Invalid status' })
  status?: UserStatus;

  /** 覆盖式更新模块权限；仅对 staff 生效 */
  @IsOptional()
  @IsArray()
  @IsIn([...PERMISSION_KEYS], {
    each: true,
    message: 'Invalid permission',
  })
  permissions?: string[];

  /** 兼容旧客户端：等价于 permissions 包含 inventory */
  @IsOptional()
  @IsBoolean({ message: 'Inventory permission must be true or false' })
  canManageInventory?: boolean;
}
