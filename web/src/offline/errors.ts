/** 统一读取 HTTP 状态码；网络中断 / 超时没有 response，返回 undefined */
export function getHttpStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && Number.isFinite(status)) {
      return status;
    }
  }
  return undefined;
}

/** 无状态码视为网络不可用（断网 / DNS / 超时），可进入离线队列 */
export function isNetworkFailure(error: unknown): boolean {
  return getHttpStatus(error) === undefined;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Request failed';
}
