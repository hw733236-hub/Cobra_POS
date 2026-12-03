export function cameraEnvironmentError(
  isSecureContext: boolean,
  hasGetUserMedia: boolean,
): string | null {
  if (!hasGetUserMedia) {
    return isSecureContext
      ? 'Camera scanning is not supported in this browser.'
      : 'Camera needs a secure HTTPS connection on this phone. Open Cobra POS over HTTPS, then allow Camera when your phone asks.';
  }
  // 部分 Android WebView / 浏览器在非 HTTPS 下仍暴露 getUserMedia；
  // 不提前拦截，交给浏览器弹出相机权限，失败后再给出具体原因。
  return null;
}

export function cameraFailureMessage(error: unknown): string {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  if (
    name === 'NotAllowedError' ||
    name === 'SecurityError' ||
    /NotAllowedError|Permission denied|Permission dismissed/i.test(raw)
  ) {
    return 'Camera permission was denied. Allow Camera for Cobra POS in your browser or phone settings, then try again.';
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    /NotFoundError|Requested device not found/i.test(raw)
  ) {
    return 'No camera was found on this device.';
  }
  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    /NotReadableError|Could not start video source/i.test(raw)
  ) {
    return 'The camera is already in use by another app.';
  }
  if (name === 'OverconstrainedError') {
    return 'This camera does not support the requested mode. Please try again.';
  }
  if (raw) {
    return raw;
  }
  return 'Camera unavailable. Please try again.';
}
