import { repos, delay, ApiError, eqi, findActiveAssignment, assertPrivileged, isPrivileged } from './core';
import { readJSON, writeJSON } from '../storage';
import { useAuthStore } from '@/store/authStore';
import { ROLES } from '@/utils/constants';
import { toNum } from '@/utils/calc';

/**
 * A contract is "pending" until the whole chain is complete:
 * PI opened → every SPI has an LC → shipment exists → every SPI has BL no/qty and CI no/amount.
 * Derived on demand (never stored), so deleting a CI later makes the contract pending again.
 */
export function isContractPending(contractId) {
  const pi = repos.pis.filter((p) => p.contractId === contractId)[0];
  if (!pi || !(pi.spis || []).length) return true;
  const lcs = repos.lcs.filter((l) => l.piId === pi.id);
  if (pi.spis.some((s) => !lcs.some((l) => l.spiId === s.id))) return true;
  const sh = repos.shipments.filter((s) => (s.contracts || []).some((c) => c.contractId === contractId))[0];
  if (!sh) return true;
  const sc = sh.contracts.find((c) => c.contractId === contractId);
  return pi.spis.some((s) => {
    const d = (sc.spiDocs || []).find((x) => x.spiId === s.id);
    return !d || !String(d.blNo || '').trim() || !(toNum(d.blQty) > 0) || !String(d.ciNo || '').trim() || !(toNum(d.ciAmount) > 0);
  });
}

const nameOf = (id) => (id ? repos.users.find(id)?.name ?? null : null);
const me = () => useAuthStore.getState().user;

function log(action, { contractNo, salesContractId = null, from = null, to = null, by = me() }) {
  repos.contractAssignmentHistory.insert({
    contractNo,
    salesContractId,
    action, // ASSIGN | TRANSFER | RELEASE | AUTO_UNASSIGN | MIGRATION
    fromUser: from,
    fromUserName: nameOf(from),
    toUser: to,
    toUserName: nameOf(to),
    doneBy: by?.id ?? null,
    doneByName: by?.name ?? 'System',
    doneAt: new Date().toISOString(),
  });
}

function requireUser(userId) {
  const u = repos.users.find(userId);
  if (!u) throw new ApiError('User not found', 404);
  if (!u.active) throw new ApiError('Cannot assign contracts to a disabled user', 400);
  return u;
}

const present = (a) => {
  const c = a.salesContractId ? repos.contracts.find(a.salesContractId) : null;
  return {
    ...a,
    contractNo: c?.contractNo ?? a.contractNo,
    assignedToName: nameOf(a.assignedTo),
    assignedByName: nameOf(a.assignedBy) ?? 'System',
    transferredToName: nameOf(a.transferredTo),
    created: !!c,
    pending: c ? isContractPending(c.id) : true,
  };
};

/** Assign a contract (existing contract id, or a new contract no) to a user. If someone else owns it, it is transferred. */
function assignOrTransfer({ userId, contractId, contractNo }) {
  const target = requireUser(userId);
  let c = null;
  let no;
  if (contractId) {
    c = repos.contracts.find(contractId);
    if (!c) throw new ApiError('Sales contract not found', 404);
    no = c.contractNo;
  } else {
    no = String(contractNo ?? '').trim();
    if (!no) throw new ApiError('Enter a contract no', 400, 'contractNo');
    if (repos.contracts.filter((x) => eqi(x.contractNo, no)).length) {
      throw new ApiError(`Contract No "${no}" already exists. Pick it from the existing contract list.`, 409, 'contractNo');
    }
  }
  const existing = findActiveAssignment({ contractId: c?.id, contractNo: no });
  const now = new Date().toISOString();
  const admin = me();
  if (existing) {
    if (existing.assignedTo === target.id) throw new ApiError(`${no} is already assigned to ${target.name}`, 409);
    log('TRANSFER', { contractNo: no, salesContractId: c?.id ?? null, from: existing.assignedTo, to: target.id });
    return present(
      repos.contractAssignments.update(existing.id, { assignedTo: target.id, transferredTo: target.id, assignedBy: admin.id, assignedAt: now }),
    );
  }
  const row = repos.contractAssignments.insert({
    contractNo: no,
    salesContractId: c?.id ?? null,
    assignedTo: target.id,
    assignedBy: admin.id,
    assignedAt: now,
    transferredTo: null,
    status: 'active',
  });
  log('ASSIGN', { contractNo: no, salesContractId: c?.id ?? null, to: target.id });
  return present(row);
}

export const assignments = {
  /** Active assignments of one user. */
  async forUser(userId) {
    assertPrivileged();
    await delay(150);
    return repos.contractAssignments.filter((a) => a.status === 'active' && a.assignedTo === userId).map(present);
  },
  /** Contracts pickable in the Assign dialog: pending ones (plus completed ones when asked). */
  async assignable({ includeCompleted = false } = {}) {
    assertPrivileged();
    await delay(150);
    return repos.contracts
      .all()
      .map((c) => ({ c, pending: isContractPending(c.id), a: findActiveAssignment({ contractId: c.id, contractNo: c.contractNo }) }))
      .filter((x) => includeCompleted || x.pending)
      .map(({ c, pending, a }) => ({
        id: c.id,
        contractNo: c.contractNo,
        pending,
        assignedTo: a?.assignedTo ?? null,
        assignedToName: nameOf(a?.assignedTo),
      }))
      .sort((x, y) => x.contractNo.localeCompare(y.contractNo));
  },
  /** Contract nos assigned to me that are not created yet (feeds the New Contract dropdown). */
  async mine() {
    await delay(100);
    const u = me();
    return repos.contractAssignments
      .filter((a) => a.status === 'active' && !a.salesContractId && a.assignedTo === u?.id)
      .map((a) => ({ id: a.id, contractNo: a.contractNo }));
  },
  async assign(payload) {
    assertPrivileged();
    await delay();
    return assignOrTransfer(payload);
  },
  async release(assignmentId) {
    assertPrivileged();
    await delay();
    const a = repos.contractAssignments.find(assignmentId);
    if (!a || a.status !== 'active') throw new ApiError('Assignment not found', 404);
    repos.contractAssignments.update(a.id, { status: 'released' });
    log('RELEASE', { contractNo: present(a).contractNo, salesContractId: a.salesContractId, from: a.assignedTo });
  },
  async history({ contractId, contractNo }) {
    await delay(150);
    return repos.contractAssignmentHistory
      .filter((h) => (contractId && h.salesContractId === contractId) || (contractNo && eqi(h.contractNo, contractNo)))
      .sort((a, b) => b.doneAt.localeCompare(a.doneAt));
  },
};

/** Called by contracts.create: links a reserved contract no to the new contract. */
export function linkAssignmentOnCreate(contract) {
  const a = findActiveAssignment({ contractNo: contract.contractNo });
  if (!a || a.salesContractId) return;
  repos.contractAssignments.update(a.id, { salesContractId: contract.id });
  // Trail entries written before the contract existed now belong to it.
  repos.contractAssignmentHistory
    .filter((h) => !h.salesContractId && eqi(h.contractNo, contract.contractNo))
    .forEach((h) => repos.contractAssignmentHistory.update(h.id, { salesContractId: contract.id }));
}

/**
 * Called by contracts.update before a no is changed. A no reserved for someone else cannot be taken,
 * and (as on create) a non-admin can only use a no reserved for them.
 */
export function assertCanRenameContract(contract, newNo) {
  if (eqi(contract.contractNo, newNo)) return;
  const user = me();
  const reserved = findActiveAssignment({ contractNo: newNo });
  const owner = findActiveAssignment({ contractId: contract.id });
  if (reserved && reserved.assignedTo !== owner?.assignedTo) {
    throw new ApiError(`Contract No "${newNo}" is reserved for ${nameOf(reserved.assignedTo)}`, 409, 'contractNo');
  }
  if (!isPrivileged(user) && reserved?.assignedTo !== user?.id) {
    throw new ApiError('This contract no is not assigned to you. Ask an Admin to assign it first.', 403, 'contractNo');
  }
}

/** Keeps the stored no in sync when a contract is renamed. */
export function syncAssignmentContractNo(contract) {
  const a = findActiveAssignment({ contractId: contract.id });
  if (!a) return;
  // Renamed to a no already reserved for the same owner: drop the reservation, one active row per no.
  const reserved = findActiveAssignment({ contractNo: contract.contractNo });
  if (reserved) {
    repos.contractAssignments.update(reserved.id, { status: 'released' });
    log('RELEASE', { contractNo: contract.contractNo, salesContractId: contract.id, from: reserved.assignedTo });
  }
  if (a.contractNo !== contract.contractNo) repos.contractAssignments.update(a.id, { contractNo: contract.contractNo });
}

/** A deleted contract's no stays reserved for its owner, so it can be created again. */
export function reserveForContract(contract) {
  const a = findActiveAssignment({ contractId: contract.id });
  if (a) repos.contractAssignments.update(a.id, { salesContractId: null, contractNo: contract.contractNo });
}

/** Deactivating/deleting a user unassigns their contracts; they become admin-only. */
export function releaseAllForUser(userId) {
  repos.contractAssignments
    .filter((a) => a.status === 'active' && a.assignedTo === userId)
    .forEach((a) => {
      repos.contractAssignments.update(a.id, { status: 'released' });
      log('AUTO_UNASSIGN', { contractNo: present(a).contractNo, salesContractId: a.salesContractId, from: userId });
    });
}

export function countActiveForUser(userId) {
  return repos.contractAssignments.filter((a) => a.status === 'active' && a.assignedTo === userId).length;
}

/** One-time migration: each existing contract goes to its creator (or the System Administrator if unknown/inactive). */
export function migrateAssignments({ force = false } = {}) {
  if (!force && readJSON('assignmentsMigrated', false)) return;
  const sysAdmin = repos.users.filter((u) => u.role === ROLES.SYSTEM_ADMIN && u.active)[0];
  if (!sysAdmin) return; // users not seeded yet
  for (const c of repos.contracts.all()) {
    if (findActiveAssignment({ contractId: c.id, contractNo: c.contractNo })) continue;
    const creator = c.createdById ? repos.users.find(c.createdById) : null;
    const owner = creator && creator.active ? creator : sysAdmin;
    repos.contractAssignments.insert({
      contractNo: c.contractNo,
      salesContractId: c.id,
      assignedTo: owner.id,
      assignedBy: null,
      assignedAt: new Date().toISOString(),
      transferredTo: null,
      status: 'active',
    });
    log('MIGRATION', { contractNo: c.contractNo, salesContractId: c.id, to: owner.id, by: null });
  }
  writeJSON('assignmentsMigrated', true);
}
