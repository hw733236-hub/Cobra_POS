import { SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';

export const ROLES_KEY = 'roles';

/** 声明接口所需角色（配合 RolesGuard 使用） */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
