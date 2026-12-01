import { defineStore } from 'pinia';
import {
  changePassword as apiChangePassword,
  login as apiLogin,
  type AuthUserDto,
  type SessionDto,
} from '@/api/auth';
import {
  clearSession,
  readProfile,
  readToken,
  updateProfile,
  writeSession,
} from '@/utils/storage';

export type UserRole = 'manager' | 'staff';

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
    mustChangePassword: (state): boolean =>
      state.profile?.mustChangePassword ?? false,
    displayName: (state): string => state.profile?.name ?? '',
  },
  actions: {
    async login(account: string, password: string, remember = true): Promise<AuthUserDto> {
      const session: SessionDto = await apiLogin({ account, password });
      this.applySession(session, remember);
      return session.user;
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
