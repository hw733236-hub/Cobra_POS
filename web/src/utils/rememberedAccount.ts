/**
 * 「Remember me」只记住 8 位工号，用于下次登录预填；
 * 密码永远不落盘，每次登录都必须重新输入。
 */
export const REMEMBERED_ACCOUNT_KEY = 'cobra_remembered_account';

const STAFF_ID_PATTERN = /^\d{8}$/;

export function loadRememberedAccount(): string {
  try {
    const value = globalThis.localStorage?.getItem(REMEMBERED_ACCOUNT_KEY) ?? '';
    const account = value.trim();
    return STAFF_ID_PATTERN.test(account) ? account : '';
  } catch {
    return '';
  }
}

export function saveRememberedAccount(account: string): void {
  const value = account.trim();
  if (!STAFF_ID_PATTERN.test(value)) {
    clearRememberedAccount();
    return;
  }
  try {
    globalThis.localStorage?.setItem(REMEMBERED_ACCOUNT_KEY, value);
  } catch {
    // 隐私模式或存储配额异常时静默失败：只是下次不预填，不影响登录
  }
}

export function clearRememberedAccount(): void {
  try {
    globalThis.localStorage?.removeItem(REMEMBERED_ACCOUNT_KEY);
  } catch {
    // 同上
  }
}