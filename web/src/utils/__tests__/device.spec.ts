import { describe, expect, it } from 'vitest';
import { describeDevice, resolveDeviceId } from '@/utils/device';

function createStore(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('device identity', () => {
  it('reuses the persisted device id', () => {
    const store = createStore({ cobra_pos_device_id: 'device-existing-123' });
    expect(resolveDeviceId(store, () => 'new-id')).toBe('device-existing-123');
    expect(store.data.get('cobra_pos_device_id')).toBe('device-existing-123');
  });

  it('creates and persists a device id when none exists', () => {
    const store = createStore();
    expect(resolveDeviceId(store, () => 'generated-device-id')).toBe(
      'generated-device-id',
    );
    expect(store.data.get('cobra_pos_device_id')).toBe('generated-device-id');
  });

  it('replaces a malformed stored device id', () => {
    const store = createStore({ cobra_pos_device_id: 'short' });
    expect(resolveDeviceId(store, () => 'replacement-device-id')).toBe(
      'replacement-device-id',
    );
  });

  it('tolerates unavailable local storage', () => {
    expect(resolveDeviceId(null, () => 'memory-device-id')).toBe(
      'memory-device-id',
    );
  });

  it('describes common phone and desktop browsers', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari on iPhone');
    expect(
      describeDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ),
    ).toBe('Chrome on Windows');
    expect(
      describeDevice(
        'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome on Android');
  });
});
