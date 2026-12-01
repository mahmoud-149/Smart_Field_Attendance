import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import { config, isMockMode } from '@/config';
import { ApiError } from '@/types/models';
import { readSession, writeSession } from '@/services/mock/db';

/** Axios instance used only in api mode. Auth integration point: the bearer token is attached here. */
export const http = axios.create({ baseURL: config.apiBaseUrl, timeout: 15_000, headers: { 'Content-Type': 'application/json' } });

http.interceptors.request.use((req) => {
  const s = readSession();
  if (s?.token) req.headers.Authorization = `Bearer ${s.token}`;
  return req;
});

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (axios.isAxiosError(e)) {
    const err = e as AxiosError<{ code?: string; message?: string; details?: unknown }>;
    if (!err.response) return new ApiError(0, 'NETWORK_ERROR', `Cannot reach the API at ${config.apiBaseUrl}. Check that the backend is running and VITE_API_BASE_URL is correct.`);
    const d = err.response.data;
    return new ApiError(err.response.status, d?.code ?? `HTTP_${err.response.status}`, d?.message ?? err.message, d?.details);
  }
  return new ApiError(500, 'UNEXPECTED', e instanceof Error ? e.message : 'Unexpected error.');
}

http.interceptors.response.use(
  (r) => r,
  (e) => {
    const apiErr = toApiError(e);
    if (apiErr.status === 401) writeSession(null); // token rejected by the backend: drop the session
    return Promise.reject(apiErr);
  },
);

export async function request<T>(cfg: AxiosRequestConfig): Promise<T> {
  const res = await http.request<T>(cfg);
  return res.data;
}

/** Pick the mock repository or the real REST call based on VITE_DATA_MODE. UI code never branches on mode itself. */
export function dual<A extends unknown[], R>(mock: (...a: A) => Promise<R>, api: (...a: A) => Promise<R>) {
  return (...a: A): Promise<R> => (isMockMode() ? mock(...a) : api(...a)).catch((e) => Promise.reject(toApiError(e)));
}
