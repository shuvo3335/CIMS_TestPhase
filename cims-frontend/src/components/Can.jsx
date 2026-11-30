import { useCan } from '@/store/authStore';

/**
 * Renders children only if the signed-in user holds the permission: `<Can module="lc" action="edit">…</Can>`.
 * `when` adds a per-record condition (the API's `canModify` flag: assigned user or admin).
 */
export default function Can({ module, action = 'view', when = true, children }) {
  const can = useCan();
  return can(module, action) && when !== false ? children : null;
}
