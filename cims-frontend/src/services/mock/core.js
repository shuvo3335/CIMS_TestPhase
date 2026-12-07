import { readJSON, writeJSON, uid } from '../storage';
import { useAuthStore } from '@/store/authStore';
import { can } from '@/utils/permissions';
import { ROLES } from '@/utils/constants';

export class ApiError extends Error {
  constructor(message, status = 400, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

/** Simulated network latency so loading states behave like a real API. */
export const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms + Math.random() * 150));

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/** Signed-in user, used to stamp created/updated-by on every row (the real backend does this from the session). */
const actor = () => {
  const u = useAuthStore.getState().user;
  return { id: u?.id ?? null, name: u?.name ?? null };
};

/** Generic CRUD repository over a localStorage collection. */
export function createRepository(key, idPrefix) {
  const all = () => readJSON(key, []);
  const save = (rows) => writeJSON(key, rows);

  return {
    all: () => clone(all()),
    find: (id) => clone(all().find((r) => r.id === id)),
    filter: (fn) => clone(all().filter(fn)),
    insert(data) {
      const now = new Date().toISOString();
      const a = actor();
      const row = {
        ...data,
        id: data.id || uid(idPrefix),
        createdAt: now,
        updatedAt: now,
        createdById: a.id,
        createdByName: a.name,
        updatedById: a.id,
        updatedByName: a.name,
      };
      save([...all(), row]);
      return clone(row);
    },
    update(id, data) {
      const rows = all();
      const idx = rows.findIndex((r) => r.id === id);
      if (idx < 0) throw new ApiError('Record not found', 404);
      const prev = rows[idx];
      const a = actor();
      rows[idx] = {
        ...prev,
        ...data,
        id,
        // Creation stamp is immutable; the update stamp always reflects this save.
        createdAt: prev.createdAt,
        createdById: prev.createdById ?? null,
        createdByName: prev.createdByName ?? null,
        updatedAt: new Date().toISOString(),
        updatedById: a.id,
        updatedByName: a.name,
      };
      save(rows);
      return clone(rows[idx]);
    },
    remove(id) {
      save(all().filter((r) => r.id !== id));
    },
    replaceAll(rows) {
      save(rows);
    },
  };
}

export const repos = {
  users: createRepository('users', 'u_'),
  contracts: createRepository('contracts', 'sc_'),
  pis: createRepository('pis', 'pi_'),
  lcs: createRepository('lcs', 'lc_'),
  shipments: createRepository('shipments', 'sh_'),
  contractAssignments: createRepository('contractAssignments', 'ca_'),
  contractAssignmentHistory: createRepository('contractAssignmentHistory', 'cah_'),
};

const USER_REF_FIELDS = ['createdById', 'updatedById', 'assignedTo', 'assignedBy', 'transferredTo', 'fromUser', 'toUser', 'doneBy'];

/** Changes a userId everywhere it is used (the database does this with ON UPDATE CASCADE). */
export function renameUserRefs(from, to) {
  for (const [name, repo] of Object.entries(repos)) {
    repo.replaceAll(
      repo.all().map((row) => {
        const next = { ...row };
        if (name === 'users' && next.id === from) next.id = to;
        for (const f of USER_REF_FIELDS) if (next[f] === from) next[f] = to;
        return next;
      }),
    );
  }
}

export const eqi = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Server-side style guard (mock): rejects actions the signed-in user has no permission for. */
export function assertCan(moduleKey, action) {
  if (!can(useAuthStore.getState().user, moduleKey, action)) {
    throw new ApiError('You do not have permission to perform this action', 403);
  }
}

export function assertSystemAdmin() {
  if (useAuthStore.getState().user?.role !== ROLES.SYSTEM_ADMIN) {
    throw new ApiError('Only the System Administrator can manage users', 403);
  }
}

/** System Administrator and Admin act on every contract; everyone else only on contracts assigned to them. */
export const isPrivileged = (user) => user?.role === ROLES.SYSTEM_ADMIN || user?.role === ROLES.ADMIN;

/** Active assignment of a contract: matched by linked contract id, else by contract no for a not-yet-created contract. */
export function findActiveAssignment({ contractId, contractNo }) {
  const rows = repos.contractAssignments.filter((a) => a.status === 'active');
  return (
    (contractId && rows.find((a) => a.salesContractId === contractId)) ||
    (contractNo && rows.find((a) => !a.salesContractId && eqi(a.contractNo, contractNo))) ||
    null
  );
}

/** Non-throwing check behind the `canModify` flag on API responses. */
export function canModifyContract(contractId) {
  const user = useAuthStore.getState().user;
  if (!user) return false;
  if (isPrivileged(user)) return true;
  const c = repos.contracts.find(contractId);
  if (!c) return false;
  const a = findActiveAssignment({ contractId: c.id, contractNo: c.contractNo });
  return !!a && a.assignedTo === user.id;
}

/** Mock server guard: a contract and everything under it (PI, LC, shipment) is changed only by its assigned user or an admin. */
export function assertCanModifyContract(contractId) {
  if (!canModifyContract(contractId)) {
    const c = repos.contracts.find(contractId);
    throw new ApiError(
      `Contract ${c?.contractNo ?? ''} is not assigned to you. Only the assigned user or an admin can create, edit or delete it.`,
      403,
    );
  }
}

const userNameOf = (id) => (id ? repos.users.find(id)?.name ?? null : null);

/** Assignment fields exposed on a contract (details page, lists). */
export function assignmentInfo(c) {
  const a = findActiveAssignment({ contractId: c.id, contractNo: c.contractNo });
  return {
    assignmentId: a?.id ?? null,
    assignedTo: a?.assignedTo ?? null,
    assignedToName: userNameOf(a?.assignedTo),
    transferredTo: a?.transferredTo ?? null,
    transferredToName: userNameOf(a?.transferredTo),
    assignedAt: a?.assignedAt ?? null,
  };
}

export function assertPrivileged() {
  if (!isPrivileged(useAuthStore.getState().user)) {
    throw new ApiError('Only the System Administrator or an Admin can manage contract assignments', 403);
  }
}
