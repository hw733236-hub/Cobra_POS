import { Role } from '@prisma/client';

export interface JwtPayload {
  sub: number;
  account: string;
  role: Role;
  /** 活动会话标识，用于单设备登录校验 */
  sid: string;
}
