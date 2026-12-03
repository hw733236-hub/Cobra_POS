import { describe, expect, it } from 'vitest';

import { cameraEnvironmentError, cameraFailureMessage } from '@/utils/camera';

describe('camera helpers', () => {
  it('only blocks when the camera API is unavailable', () => {
    expect(cameraEnvironmentError(false, false)).toContain('HTTPS');
    expect(cameraEnvironmentError(true, false)).toContain('not supported');
    expect(cameraEnvironmentError(true, true)).toBeNull();
  });

  it('still requests camera permission when an insecure WebView exposes getuserMedia', () => {
    expect(cameraEnvironmentError(false, true)).toBeNull();
  });

  it('maps browser camera errors to actionable English messages', () => {
    expect(cameraFailureMessage({ name: 'NotAllowedError' })).toContain(
      'browser or phone settings',
    );
    expect(cameraFailureMessage({ name: 'NotFoundError' })).toContain(
      'No camera',
    );
    expect(cameraFailureMessage({ name: 'NotReadableError' })).toContain(
      'another app',
    );
    expect(cameraFailureMessage({ name: 'OverconstrainedError' })).toContain(
      'requested mode',
    );
    expect(
      cameraFailureMessage('Error getting userMedia, error = NotAllowedError'),
    ).toContain('browser or phone settings');
    expect(cameraFailureMessage(new Error('boom'))).toBe('boom');
    expect(cameraFailureMessage(null)).toContain('Camera unavailable');
  });
});
