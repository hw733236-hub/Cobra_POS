import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../decorators/current-user.decorator';

/** 库存写操作：店长或获得 Inventory permission 的店员可执行 */
@Injectable()
export class InventoryAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest().user as
      | AuthUser
      | undefined;
    if (
      user &&
      (user.role === Role.manager || user.canManageInventory === true)
    ) {
      return true;
    }
    throw new ForbiddenException('无库存管理权限');
  }
}
