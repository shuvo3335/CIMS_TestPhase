import { repos, delay, ApiError, eqi, assertCan, assertCanModifyContract, canModifyContract, findActiveAssignment, assignmentInfo, isPrivileged } from './core';
import { isContractPending, linkAssignmentOnCreate, assertCanRenameContract, syncAssignmentContractNo, reserveForContract } from './assignments';
import { calcTotalPrice, toNum } from '@/utils/calc';
import { isContainerPackaging } from '@/utils/constants';
import { useAuthStore } from '@/store/authStore';

const findPi = (contractId) => repos.pis.filter((p) => p.contractId === contractId)[0];
const findShipment = (contractId) =>
  repos.shipments.filter((s) => (s.contracts || []).some((c) => c.contractId === contractId))[0];

const enrich = (c) => {
  const pi = findPi(c.id);
  const sh = findShipment(c.id);
  return {
    ...c,
    piId: pi?.id ?? null,
    piNo: pi?.piNo ?? null,
    spiCount: pi?.spis?.length ?? 0,
    lcCount: repos.lcs.filter((l) => l.contractId === c.id).length,
    shipmentId: sh?.id ?? null,
    vesselName: sh?.vesselName ?? null,
    ...assignmentInfo(c),
    isPending: isContractPending(c.id),
    canModify: canModifyContract(c.id),
  };
};

function normalize(data) {
  const out = { ...data, totalQty: toNum(data.totalQty), unitPrice: toNum(data.unitPrice) };
  out.totalPrice = calcTotalPrice(out.totalQty, out.unitPrice);
  out.perContainerQty = isContainerPackaging(out.packaging) ? toNum(data.perContainerQty) : null;
  return out;
}

function assertUnique(contractNo, exceptId) {
  if (repos.contracts.filter((c) => c.id !== exceptId && eqi(c.contractNo, contractNo)).length) {
    throw new ApiError(`Contract No "${contractNo}" already exists`, 409, 'contractNo');
  }
}

/**
 * Deletes everything under a contract: PI (with SPIs), LCs and its part of any shipment (with BL/CI).
 * A vessel can carry other contracts, so the shipment itself is deleted only when none is left.
 */
function removeChildren(contractId) {
  repos.lcs.filter((l) => l.contractId === contractId).forEach((l) => repos.lcs.remove(l.id));
  repos.pis.filter((p) => p.contractId === contractId).forEach((p) => repos.pis.remove(p.id));
  repos.shipments
    .filter((s) => (s.contracts || []).some((c) => c.contractId === contractId))
    .forEach((s) => {
      const rest = s.contracts.filter((c) => c.contractId !== contractId);
      if (rest.length) repos.shipments.update(s.id, { contracts: rest });
      else repos.shipments.remove(s.id);
    });
}

export const contracts = {
  async list() {
    await delay();
    return repos.contracts.all().map(enrich);
  },
  async get(id) {
    await delay(150);
    const c = repos.contracts.find(id);
    if (!c) throw new ApiError('Sales contract not found', 404);
    return enrich(c);
  },
  async create(data) {
    assertCan('sales_contract', 'create');
    await delay();
    assertUnique(data.contractNo);
    const user = useAuthStore.getState().user;
    // Non-admin users can only create a contract whose no was assigned to them.
    if (!isPrivileged(user)) {
      const reserved = findActiveAssignment({ contractNo: data.contractNo });
      if (!reserved || reserved.assignedTo !== user?.id) {
        throw new ApiError('This contract no is not assigned to you. Select one of your assigned contract nos.', 403, 'contractNo');
      }
    }
    const created = repos.contracts.insert(normalize(data));
    linkAssignmentOnCreate(created);
    return enrich(created);
  },
  async update(id, data) {
    assertCan('sales_contract', 'edit');
    assertCanModifyContract(id);
    await delay();
    const current = repos.contracts.find(id);
    if (!current) throw new ApiError('Sales contract not found', 404);
    assertUnique(data.contractNo, id);
    assertCanRenameContract(current, data.contractNo);
    const next = normalize(data);
    if (findPi(id) && toNum(current.totalQty) !== next.totalQty) {
      throw new ApiError(
        'Total quantity cannot change after a PI has been opened. Delete or adjust the PI first.',
        409,
        'totalQty',
      );
    }
    const saved = repos.contracts.update(id, next);
    syncAssignmentContractNo(saved);
    return enrich(saved);
  },
  async remove(id) {
    assertCan('sales_contract', 'delete');
    assertCanModifyContract(id);
    await delay();
    const c = repos.contracts.find(id);
    removeChildren(id);
    repos.contracts.remove(id);
    if (c) reserveForContract(c);
  },
};
