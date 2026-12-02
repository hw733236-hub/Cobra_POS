export function cameraEnvironmentError(
  isSecureContext: boolean,
  hasGetUserMedia: boolean,
): string | null {
  if (!isSecureContext) {
    return 'Camera needs HTTPS on iPhone. Open the POS over HTTPS and try again.';
  }
  if (!hasGetUserMedia) {
    return 'Camera scanning is not supported in this browser.';
  }
  return null;
}

export function cameraFailureMessage(error: unknown): string {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera permission was denied. Allow Camera for this site in Safari settings.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is already in use by another app.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Camera unavailable. Please try again.';
}
