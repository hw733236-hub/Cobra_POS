import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '../permissions';

export const PERMISSIONS_KEY = 'module_permissions';

/** 标记接口需要的模块权限；店长自动放行。 */
export const RequirePermission = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
