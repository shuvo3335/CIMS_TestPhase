/**
 * Calls to the real backend (VITE_API_MODE=http). Errors have the same shape as the
 * mock ones, so the screens show them the same way.
 */
import { ApiError } from '../mock/core';
import { useAuthStore } from '@/store/authStore';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

const send = (method, path, body, token) =>
  fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export async function request(method, path, body) {
  const { token } = useAuthStore.getState();
  let res;
  try {
    res = await send(method, path, body, token);
  } catch {
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
  }

  if (res.status === 204) return undefined;
  const data = await res.json().catch(() => null);
  if (res.ok) return data;

  // The session ended (expired, or the user was disabled): back to the sign-in page.
  if (res.status === 401 && token && useAuthStore.getState().token === token) {
    useAuthStore.getState().logout();
  }
  throw new ApiError(data?.message || 'The request failed', res.status, data?.field);
}

// The screens only clear the stored token on sign out. End the session on the server too.
useAuthStore.subscribe((state, previous) => {
  if (previous.token && !state.token) {
    send('POST', '/auth/logout', undefined, previous.token).catch(() => {});
  }
});
