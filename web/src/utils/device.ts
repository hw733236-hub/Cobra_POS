const DEVICE_KEY = 'cobra_pos_device_id';
const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

interface DeviceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

let cachedDeviceId = '';

function isValidDeviceId(value: string | null | undefined): value is string {
  return !!value && value.length >= 8 && value.length <= 64;
}

function createDeviceId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const random = Math.random().toString(36).slice(2, 12);
  return `dev-${Date.now().toString(36)}-${random}`;
}

function readDeviceCookie(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const entry = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${DEVICE_KEY}=`));
  if (!entry) {
    return null;
  }
  try {
    return decodeURIComponent(entry.slice(DEVICE_KEY.length + 1));
  } catch {
    return null;
  }
}

function writeDeviceCookie(deviceId: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.cookie = `${DEVICE_KEY}=${encodeURIComponent(deviceId)}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
}

/**
 * 读取或生成浏览器设备标识。
 * 同时写入 localStorage 与 cookie：同一浏览器的 HTTP/HTTPS 端口共用 cookie，
 * 避免开发时切换 5173/5174 被误判为另一台设备。
 */
export function resolveDeviceId(
  store: DeviceStore | null,
  generate: () => string = createDeviceId,
): string {
  let existing: string | null = null;
  try {
    existing = store?.getItem(DEVICE_KEY)?.trim() || null;
  } catch {
    existing = null;
  }
  if (isValidDeviceId(existing)) {
    writeDeviceCookie(existing);
    return existing;
  }
  const fromCookie = readDeviceCookie()?.trim();
  if (isValidDeviceId(fromCookie)) {
    try {
      store?.setItem(DEVICE_KEY, fromCookie);
    } catch {
      // localStorage 不可用时仍可使用 cookie 中的标识
    }
    return fromCookie;
  }
  const created = generate();
  writeDeviceCookie(created);
  try {
    store?.setItem(DEVICE_KEY, created);
  } catch {
    // 忽略隐私模式下的存储异常，本次会话继续使用内存标识
  }
  return created;
}

export function getDeviceId(): string {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }
  let store: DeviceStore | null = null;
  try {
    if (typeof localStorage !== 'undefined') {
      store = localStorage;
    }
  } catch {
    store = null;
  }
  cachedDeviceId = resolveDeviceId(store);
  return cachedDeviceId;
}

/** 将 User-Agent 归纳为可读的设备描述，用于冲突登录提示 */
export function describeDevice(userAgent: string): string {
  if (!userAgent.trim()) {
    return 'this device';
  }
  const platform = /iPhone/i.test(userAgent)
    ? 'iPhone'
    : /iPad/i.test(userAgent)
      ? 'iPad'
      : /Android/i.test(userAgent)
        ? 'Android'
        : /Windows/i.test(userAgent)
          ? 'Windows'
          : /Macintosh|Mac OS X/i.test(userAgent)
            ? 'Mac'
            : /Linux/i.test(userAgent)
              ? 'Linux'
              : 'this device';

  const browser = /EdgA|EdgiOS|Edg\//i.test(userAgent)
    ? 'Edge'
    : /CriOS|Chrome\//i.test(userAgent)
      ? 'Chrome'
      : /FxiOS|Firefox\//i.test(userAgent)
        ? 'Firefox'
        : /Safari\//i.test(userAgent)
          ? 'Safari'
          : 'Browser';

  return `${browser} on ${platform}`;
}

export function getDeviceName(): string {
  if (typeof navigator === 'undefined') {
    return 'this device';
  }
  return describeDevice(navigator.userAgent);
}
