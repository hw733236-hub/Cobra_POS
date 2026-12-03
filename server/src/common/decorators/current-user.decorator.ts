import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Role } from '@prisma/client';

export interface AuthUser {
  id: number;
  account: string;
  name: string;
  role: Role;
  /** 是否被授权管理库存（入库 / 出库 / 盘点） */
  canManageInventory: boolean;
  mustChangePassword: boolean;
  /** 当前请求 token 绑定的活动会话标识 */
  sessionId: string;
}

/** 从请求上下文取当前登录用户（由 JwtStrategy 注入） */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser =>
    ctx.switchToHttp().getRequest().user,
);
