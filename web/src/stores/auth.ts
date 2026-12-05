import { defineStore } from 'pinia';
import {
  changePassword as apiChangePassword,
  login as apiLogin,
  logout as apiLogout,
  type AuthUserDto,
  type SessionDto,
} from '@/api/auth';
import { getDeviceId, getDeviceName } from '@/utils/device';
import {
  hasPermission,
  isManagerOrAbove,
  isSuperAdmin,
  type PermissionKey,
  type UserRole,
} from '@/utils/permissions';
import {
  clearSession,
  readProfile,
  readToken,
  updateProfile,
  writeSession,
} from '@/utils/storage';

interface AuthState {
  token: string | null;
  profile: AuthUserDto | null;
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    token: readToken(),
    profile: readProfile<AuthUserDto>(),
  }),
  getters: {
    isAuthenticated: (state): boolean => !!state.token,
    role: (state): UserRole | null => state.profile?.role ?? null,
    isSuperAdmin: (state): boolean => isSuperAdmin(state.profile?.role),
    isManagerOrAbove: (state): boolean => isManagerOrAbove(state.profile?.role),
    mustChangePassword: (state): boolean =>
      state.profile?.mustChangePassword ?? false,
    displayName: (state): string => state.profile?.name ?? '',
    can:
      (state) =>
      (permission: PermissionKey): boolean =>
        hasPermission(state.profile, permission),
  },
  actions: {
    async login(
      account: string,
      password: string,
      remember = true,
      takeover = false,
    ): Promise<AuthUserDto> {
      const session: SessionDto = await apiLogin({
        account,
        password,
        deviceId: getDeviceId(),
        deviceName: getDeviceName(),
        takeover,
      });
      this.applySession(session, remember);
      return session.user;
    },
    async signOut(): Promise<void> {
      const canReachServer =
        typeof navigator === 'undefined' || navigator.onLine;
      if (this.token && canReachServer) {
        try {
          await apiLogout();
        } catch {
          // 网络或服务异常时仍完成本地退出；下次联网后可在原设备重新退出释放会话
        }
      }
      this.clear();
    },
    async changePassword(oldPassword: string, newPassword: string): Promise<void> {
      await apiChangePassword({ oldPassword, newPassword });
      if (this.profile) {
        this.profile = { ...this.profile, mustChangePassword: false };
        updateProfile(this.profile);
      }
    },
    applySession(session: SessionDto, remember: boolean): void {
      this.token = session.accessToken;
      this.profile = session.user;
      writeSession(
        {
          token: session.accessToken,
          refreshToken: session.refreshToken,
          profile: session.user,
        },
        remember,
      );
    },
    clear(): void {
      this.token = null;
      this.profile = null;
      clearSession();
    },
  },
});

