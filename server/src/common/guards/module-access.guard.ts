import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from '../decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { hasModulePermission, PermissionKey } from '../permissions';

/** 按 @RequirePermission 标记校验模块权限；未标记的接口直接放行。 */
@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (required.length === 0) {
      return true;
    }
    const user = context.switchToHttp().getRequest().user as
      | AuthUser
      | undefined;
    if (required.every((permission) => hasModulePermission(user, permission))) {
      return true;
    }
    throw new ForbiddenException('You do not have access to this module');
  }
}
