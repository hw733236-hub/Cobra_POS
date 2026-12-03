import { Role } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';
import { PERMISSION_KEYS } from '../../common/permissions';

export class CreateUserDto {
  @IsString()
  @Length(1, 40, { message: '姓名长度需为 1~40 位' })
  name: string;

  /** 默认创建店员；勾选 Manager access 时传 manager */
  @IsOptional()
  @IsIn([Role.manager, Role.staff], { message: '角色不合法' })
  role?: Role;

  /** 模块权限：inventory / purchases / suppliers / categories / finance / staff */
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
