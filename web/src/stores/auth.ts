import { defineStore } from 'pinia';

export type UserRole = 'manager' | 'staff';

const TOKEN_KEY = 'access_token';

interface AuthState {
  token: string | null;
  role: UserRole | null;
  mustChangePassword: boolean;
}

/**
 * Auth session skeleton. Only tracks the session locally; real sign-in requests
 * are not wired up yet.
 */
export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    token: localStorage.getItem(TOKEN_KEY),
    role: null,
    mustChangePassword: false,
  }),
  actions: {
    setSession(payload: {
      token: string;
      role: UserRole;
      mustChangePassword?: boolean;
    }) {
      this.token = payload.token;
      this.role = payload.role;
      this.mustChangePassword = payload.mustChangePassword ?? false;
      localStorage.setItem(TOKEN_KEY, payload.token);
    },
    clear() {
      this.token = null;
      this.role = null;
      this.mustChangePassword = false;
      localStorage.removeItem(TOKEN_KEY);
    },
  },
});
