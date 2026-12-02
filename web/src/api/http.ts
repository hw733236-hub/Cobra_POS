import axios from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import { clearSession, readToken } from '@/utils/storage';
import type { ApiResult } from './types';

/**
 * Shared HTTP client.
 * Request interceptor injects the bearer token, response interceptor unwraps the
 * backend envelope `{ code, message, data }` and resolves with `data` on success.
 * A 401 clears the local session and redirects to the sign-in page.
 */
/** 带 HTTP 状态码的错误，供离线队列区分 4xx 业务失败与网络中断 */
export class HttpError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api',
  timeout: 15000,
});

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = readToken();
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

http.interceptors.response.use(
  (response: AxiosResponse) => {
    const result = response.data as ApiResult<unknown>;
    if (result && typeof result === 'object' && 'code' in result) {
      if (result.code === 0) {
        return result.data as unknown as AxiosResponse;
      }
      return Promise.reject(
        new HttpError(result.message || 'Request failed', response.status),
      );
    }
    return response;
  },
  (error: unknown) => {
    const err = error as {
      response?: { status?: number; data?: unknown };
      message?: string;
    };
    const status = err?.response?.status;
    const data = err?.response?.data;

    const handleUnauthorized = () => {
      clearSession();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
      }
    };

    // 二进制响应（如 CSV 导出）出错时错误体是 Blob，需先读文本再解析后端提示
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      return data.text().then((text) => {
        if (status === 401) {
          handleUnauthorized();
        }
        let blobMessage = 'Request failed';
        try {
          const parsed = JSON.parse(text) as { message?: string };
          if (parsed?.message) {
            blobMessage = parsed.message;
          }
        } catch {
          // 非 JSON 错误体，保留默认提示
        }
        throw new HttpError(blobMessage, status);
      });
    }

    const message =
      (data as { message?: string } | undefined)?.message ||
      err?.message ||
      'Request failed';

    if (status === 401) {
      handleUnauthorized();
    }
    return Promise.reject(new HttpError(message, status));
  },
);

export default http;
