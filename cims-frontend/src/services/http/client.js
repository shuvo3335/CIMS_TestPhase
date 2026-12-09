/**
 * Calls to the backend. An error becomes an ApiError with the message and the form field
 * that the server names.
 */
import { ApiError } from './ApiError';
import { useAuthStore } from '@/store/authStore';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

const send = (method, path, body, token) => {
  // A form (file upload) sets its own content type.
  const json = body !== undefined && !(body instanceof FormData);
  return fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: json ? JSON.stringify(body) : body,
  });
};

/** The successful response, or an ApiError. */
async function call(method, path, body) {
  const { token } = useAuthStore.getState();
  let res;
  try {
    res = await send(method, path, body, token);
  } catch {
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
  }
  if (res.ok) return res;

  // The session ended (expired, or the user was disabled): back to the sign-in page.
  if (res.status === 401 && token && useAuthStore.getState().token === token) {
    useAuthStore.getState().logout();
  }
  const data = await res.json().catch(() => null);
  throw new ApiError(data?.message || 'The request failed', res.status, data?.field);
}

export async function request(method, path, body) {
  const res = await call(method, path, body);
  return res.status === 204 ? undefined : res.json().catch(() => null);
}

/** A file of the backend. A plain link cannot be used: it would not send the token. */
export const requestBlob = async (path) => (await call('GET', path)).blob();

// The screens only clear the stored token on sign out. End the session on the server too.
useAuthStore.subscribe((state, previous) => {
  if (previous.token && !state.token) {
    send('POST', '/auth/logout', undefined, previous.token).catch(() => {});
  }
});
