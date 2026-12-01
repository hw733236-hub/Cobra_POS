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
      return Promise.reject(new Error(result.message || 'Request failed'));
    }
    return response;
  },
  (error: unknown) => {
    const err = error as {
      response?: { status?: number; data?: { message?: string } };
      message?: string;
    };
    const status = err?.response?.status;
    const message = err?.response?.data?.message || err?.message || 'Request failed';

    if (status === 401) {
      clearSession();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
      }
    }
    return Promise.reject(new Error(message));
  },
);

export default http;
