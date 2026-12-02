import { describe, expect, it } from 'vitest';

import { cameraEnvironmentError, cameraFailureMessage } from '@/utils/camera';

describe('camera helpers', () => {
  it('explains that iPhone camera access requires HTTPS', () => {
    expect(cameraEnvironmentError(false, true)).toContain('HTTPS');
    expect(cameraEnvironmentError(true, false)).toContain('not supported');
    expect(cameraEnvironmentError(true, true)).toBeNull();
  });

  it('maps browser camera errors to actionable English messages', () => {
    expect(cameraFailureMessage({ name: 'NotAllowedError' })).toContain(
      'Safari settings',
    );
    expect(cameraFailureMessage({ name: 'NotFoundError' })).toContain(
      'No camera',
    );
    expect(cameraFailureMessage({ name: 'NotReadableError' })).toContain(
      'another app',
    );
    expect(cameraFailureMessage(new Error('boom'))).toBe('boom');
    expect(cameraFailureMessage(null)).toContain('Camera unavailable');
  });
});
