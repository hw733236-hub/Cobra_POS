import http from './http';
import type { ApiResult } from './types';
import type { PermissionKey } from '@/utils/permissions';

export interface LoginPayload {
  account: string;
  password: string;
  deviceId?: string;
  deviceName?: string;
  /** 接管已登录会话（仅 Super Admin 可用） */
  takeover?: boolean;
}

export interface AuthUserDto {
  id: number;
  account: string;
  name: string;
  role: 'super_admin' | 'manager' | 'staff';
  permissions: PermissionKey[];
  canManageInventory: boolean;
  mustChangePassword: boolean;
}

export interface SessionDto {
  accessToken: string;
  refreshToken: string;
  user: AuthUserDto;
}

export function login(payload: LoginPayload): Promise<SessionDto> {
  return http.post(
    '/auth/login',
    payload,
  ) as unknown as Promise<SessionDto>;
}

export function changePassword(payload: {
  oldPassword: string;
  newPassword: string;
}): Promise<{ changed: boolean }> {
  return http.post(
    '/auth/change-password',
    payload,
  ) as unknown as Promise<{ changed: boolean }>;
}

export function refresh(refreshToken: string): Promise<SessionDto> {
  return http.post('/auth/refresh', {
    refreshToken,
  }) as unknown as Promise<SessionDto>;
}

export function fetchAuthProbe(): Promise<ApiResult<unknown>> {
  return http.get('/health') as unknown as Promise<ApiResult<unknown>>;
}

export function logout(): Promise<{ loggedOut: boolean }> {
  return http.post(
    '/auth/logout',
    {},
    { timeout: 5000 },
  ) as unknown as Promise<{ loggedOut: boolean }>;
}

