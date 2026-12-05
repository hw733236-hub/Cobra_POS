import { beforeEach, describe, expect, it } from 'vitest';

import {
  REMEMBERED_ACCOUNT_KEY,
  clearRememberedAccount,
  loadRememberedAccount,
  saveRememberedAccount,
} from '@/utils/rememberedAccount';

/** Node 环境没有 localStorage，用内存实现代替 */
function installStorage(): Map<string, string> {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
    },
  });
  return store;
}

describe('remembered staff ID', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = installStorage();
  });

  it('saves and reloads an 8-digit staff ID', () => {
    saveRememberedAccount('10000001');
    expect(storage.get(REMEMBERED_ACCOUNT_KEY)).toBe('10000001');
    expect(loadRememberedAccount()).toBe('10000001');
  });

  it('returns an empty string when nothing is stored', () => {
    expect(loadRememberedAccount()).toBe('');
  });

  it('ignores malformed stored values', () => {
    storage.set(REMEMBERED_ACCOUNT_KEY, 'abc');
    expect(loadRememberedAccount()).toBe('');
  });

  it('drops the saved ID when the value is not a valid staff ID', () => {
    saveRememberedAccount('10000001');
    saveRememberedAccount('12');
    expect(storage.has(REMEMBERED_ACCOUNT_KEY)).toBe(false);
  });

  it('clears the saved ID', () => {
    saveRememberedAccount('10000002');
    clearRememberedAccount();
    expect(loadRememberedAccount()).toBe('');
  });

  it('never stores a password-like value: only staff IDs are accepted', () => {
    saveRememberedAccount('sup3rSecret!');
    expect(storage.size).toBe(0);
  });
});