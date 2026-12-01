import axios from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import type { ApiResult } from './types';

const TOKEN_KEY = 'access_token';

/**
 * Shared HTTP client.
 * Request interceptor injects the bearer token, response interceptor unwraps the
 * backend envelope `{ code, message, data }` and resolves with `data` on success.
 */
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api',
  timeout: 15000,
});

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem(TOKEN_KEY);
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
  (error: unknown) => Promise.reject(error),
);

export default http;
