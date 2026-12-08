/** Sign-in and users from the backend. Same function names as services/mock/authUsers.js. */
import { request } from './client';
import { useAuthStore } from '@/store/authStore';

const pathOf = (userId) => `/users/${encodeURIComponent(userId)}`;

export const auth = {
  login: ({ userId, password }) => request('POST', '/auth/login', { userId, password }),
  me: () => request('GET', '/auth/me'),
};

export const users = {
  list: () => request('GET', '/users'),
  create: (data) => request('POST', '/users', data),
  async update(id, data) {
    const saved = await request('PATCH', pathOf(id), data);
    // Someone who edits their own account sees the new name or login ID at once.
    const store = useAuthStore.getState();
    if (store.user?.id === id) {
      const { userId, name, role, active, permissions } = saved;
      store.setUser({ id: userId, userId, name, role, active, permissions });
    }
    return saved;
  },
  remove: (id) => request('DELETE', pathOf(id)),
};
