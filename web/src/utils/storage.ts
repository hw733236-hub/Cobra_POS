export const TOKEN_KEY = 'access_token';
export const REFRESH_KEY = 'refresh_token';
export const PROFILE_KEY = 'auth_profile';

/** 记住登录写入 localStorage；否则写入 sessionStorage（关闭浏览器即失效） */
function pick(persist: boolean): Storage {
  return persist ? localStorage : sessionStorage;
}

export function readToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
}

export function readProfile<T>(): T | null {
  const raw =
    localStorage.getItem(PROFILE_KEY) ?? sessionStorage.getItem(PROFILE_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeSession(
  data: { token: string; refreshToken: string; profile: unknown },
  persist: boolean,
): void {
  clearSession();
  const store = pick(persist);
  store.setItem(TOKEN_KEY, data.token);
  store.setItem(REFRESH_KEY, data.refreshToken);
  store.setItem(PROFILE_KEY, JSON.stringify(data.profile));
}

export function updateProfile(profile: unknown): void {
  const store = localStorage.getItem(PROFILE_KEY) ? localStorage : sessionStorage;
  store.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearSession(): void {
  for (const store of [localStorage, sessionStorage]) {
    store.removeItem(TOKEN_KEY);
    store.removeItem(REFRESH_KEY);
    store.removeItem(PROFILE_KEY);
  }
}
