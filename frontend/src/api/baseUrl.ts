/** Backend API root, without a trailing slash. Falls back to same-origin `/api` when VITE_API_BASE_URL is unset. */
export const API_BASE_URL = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api').replace(/\/+$/, '');
