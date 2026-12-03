import { Role } from '@prisma/client';
import { IsBoolean, IsIn, IsOptional, IsString, Length } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @Length(1, 40, { message: '姓名长度需为 1~40 位' })
  name: string;

  /** 默认创建店员；勾选 Manager permission 时传 manager */
  @IsOptional()
  @IsIn([Role.manager, Role.staff], { message: '角色不合法' })
  role?: Role;

  /** 库存权限：允许店员执行入库、出库与盘点 */
  @IsOptional()
  @IsBoolean({ message: '库存权限必须为布尔值' })
  canManageInventory?: boolean;
}
