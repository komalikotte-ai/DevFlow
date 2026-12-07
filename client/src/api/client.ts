import axios from 'axios';

export const TOKEN_KEY = 'devflow_token';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (error.response?.status === 401 && !location.pathname.startsWith('/login')) {
      localStorage.removeItem(TOKEN_KEY);
      location.href = '/login';
    }
    return Promise.reject(error);
  },
);

export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data;
    if (d?.details && typeof d.details === 'object') {
      const first = Object.values(d.details as Record<string, string[]>)[0]?.[0];
      if (first) return first;
    }
    return d?.error ?? err.message;
  }
  return 'Something went wrong';
}
