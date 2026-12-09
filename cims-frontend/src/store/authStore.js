import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ROLES } from '@/utils/constants';
import { can } from '@/utils/permissions';

/**
 * The sign-in is kept per tab (sessionStorage): closing the browser signs the user out. Tabs of
 * the same browser share it through this channel, so "open in new tab" does not ask to sign
 * in again, and signing out in one tab signs out the others.
 */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('cims:auth');

export const useAuthStore = create(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      login: ({ token, user }) => set({ token, user }),
      setUser: (user) => set({ user }),
      logout: () => {
        channel?.postMessage({ type: 'logout', token: get().token });
        set({ token: null, user: null });
      },
    }),
    { name: 'cims:auth', storage: createJSONStorage(() => sessionStorage) },
  ),
);

channel?.addEventListener('message', ({ data }) => {
  const { token, user } = useAuthStore.getState();
  if (data.type === 'ask' && token) channel.postMessage({ type: 'session', token, user });
  if (data.type === 'logout' && token && data.token === token) {
    useAuthStore.setState({ token: null, user: null });
  }
});

/**
 * A tab opened without a sign-in asks the other tabs for theirs. Call it once before the
 * first screen is drawn, so the sign-in page does not flash. Gives up after a moment.
 */
export function adoptSessionFromOtherTab(waitMs = 250) {
  if (!channel || useAuthStore.getState().token) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      channel.removeEventListener('message', onMessage);
      resolve();
    };
    const onMessage = ({ data }) => {
      if (data.type !== 'session') return;
      useAuthStore.setState({ token: data.token, user: data.user });
      finish();
    };
    const timer = setTimeout(finish, waitMs);
    channel.addEventListener('message', onMessage);
    channel.postMessage({ type: 'ask' });
  });
}

export const useIsSystemAdmin = () => useAuthStore((s) => s.user?.role === ROLES.SYSTEM_ADMIN);

/** `const can = useCan(); can('sales_contract', 'edit')` */
export function useCan() {
  const user = useAuthStore((s) => s.user);
  return (moduleKey, action = 'view') => can(user, moduleKey, action);
}
