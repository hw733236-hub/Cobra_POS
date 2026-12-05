import http from './http';
import type { PermissionKey, UserRole } from '@/utils/permissions';

export type { UserRole };

export type UserAccountStatus = 'active' | 'disabled';

export interface UserDto {
  id: number;
  account: string;
  name: string;
  role: UserRole;
  /** 是否为唯一的超级管理员 */
  isSuperAdmin?: boolean;
  permissions: PermissionKey[];
  canManageInventory: boolean;
  status: UserAccountStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  /** 是否仍有活动会话（单设备登录），以及该会话所在设备 */
  signedIn?: boolean;
  activeDeviceName?: string | null;
  activeSessionAt?: string | null;
  createdAt: string;
}

/** 新增店员 / 重置密码会返回一次性的初始密码 */
export interface UserWithPasswordDto extends UserDto {
  initialPassword: string;
}

/** 员工列表（仅店长） */
export function listUsers(): Promise<UserDto[]> {
  return http.get('/users') as unknown as Promise<UserDto[]>;
}

/** 新增店员：系统随机生成 8 位账号 + 初始密码（店长或 Staff management 权限） */
export function createUser(payload: {
  name: string;
  role?: UserRole;
  permissions?: PermissionKey[];
  canManageInventory?: boolean;
}): Promise<UserWithPasswordDto> {
  return http.post(
    '/users',
    payload,
  ) as unknown as Promise<UserWithPasswordDto>;
}

/** 更新店员姓名 / 启用停用 / 模块权限 */
export function updateUser(
  id: number,
  payload: {
    name?: string;
    status?: UserAccountStatus;
    permissions?: PermissionKey[];
    canManageInventory?: boolean;
  },
): Promise<UserDto> {
  return http.patch(`/users/${id}`, payload) as unknown as Promise<UserDto>;
}

/** 重置密码（店长或 Staff management 权限） */
export function resetUserPassword(id: number): Promise<UserWithPasswordDto> {
  return http.post(
    `/users/${id}/reset-password`,
  ) as unknown as Promise<UserWithPasswordDto>;
}

/** 强制退出：清空该员工的活动会话，使其现有登录立即失效 */
export function signOutUser(id: number): Promise<UserDto> {
  return http.post(`/users/${id}/sign-out`) as unknown as Promise<UserDto>;
}

