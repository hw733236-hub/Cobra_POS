import http from './http';
import type { ApiResult } from './types';

export interface LoginPayload {
  account: string;
  password: string;
}

export interface AuthUserDto {
  id: number;
  account: string;
  name: string;
  role: 'manager' | 'staff';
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
