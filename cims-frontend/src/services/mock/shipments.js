import { repos, delay, ApiError, eqi, assertCan, assertCanModifyContract, canModifyContract } from './core';
import { toNum, sumBy, maxWithTolerance } from '@/utils/calc';
import { NOMINATION_DOC } from '@/utils/constants';

/** Legacy shipments kept the nomination in its own field; show it as a checklist document. */
const withLegacyNomination = (s) =>
  s.nominationFiles?.length && !(s.documents || []).some((d) => d.docType === NOMINATION_DOC)
    ? { ...s, documents: [{ docType: NOMINATION_DOC, files: s.nominationFiles }, ...(s.documents || [])] }
    : s;

const enrich = (raw) => {
  const s = withLegacyNomination(raw);
  return {
  ...s,
  contracts: (s.contracts || []).map((sc) => {
    const c = repos.contracts.find(sc.contractId) || {};
    return { ...sc, contractNo: c.contractNo, commodity: c.commodity, contractQty: c.totalQty, unit: c.unit };
  }),
  contractNos: (s.contracts || []).map((sc) => repos.contracts.find(sc.contractId)?.contractNo).filter(Boolean),
  commodities: [
    ...new Set((s.contracts || []).map((sc) => repos.contracts.find(sc.contractId)?.commodity).filter(Boolean)),
  ],
  totalBlQty: sumBy(s.contracts || [], (sc) => sumBy(sc.spiDocs || [], 'blQty')),
  totalImportPermitQty: sumBy(s.contracts || [], 'importPermitQty'),
  // A vessel can carry several contracts, so the user must hold every one of them (admins always can).
  canModify: (s.contracts || []).every((sc) => canModifyContract(sc.contractId)),
  };
};

const assertCanModifyAll = (contracts = []) => contracts.forEach((sc) => assertCanModifyContract(sc.contractId));

function validate(data, exceptId) {
  if (!data.contracts?.length) throw new ApiError('Add at least one contract to this vessel');
  const ids = data.contracts.map((c) => c.contractId);
  if (new Set(ids).size !== ids.length) throw new ApiError('The same contract is added twice');
  ids.forEach((cid) => {
    const other = repos.shipments.filter((s) => s.id !== exceptId && (s.contracts || []).some((c) => c.contractId === cid))[0];
    if (other) {
      const c = repos.contracts.find(cid);
      throw new ApiError(`Contract ${c?.contractNo} is already assigned to vessel ${other.vesselName}`, 409);
    }
  });
  if (data.imoNo && repos.shipments.filter((s) => s.id !== exceptId && eqi(s.imoNo, data.imoNo) && eqi(s.vesselName, data.vesselName) && s.status !== 'Discharged').length) {
    throw new ApiError(`An active shipment for vessel ${data.vesselName} (IMO ${data.imoNo}) already exists`, 409);
  }
  data.contracts.forEach((sc) => {
    const c = repos.contracts.find(sc.contractId);
    const bl = sumBy(sc.spiDocs || [], 'blQty');
    const pi = repos.pis.filter((p) => p.contractId === sc.contractId)[0];
    const tol = toNum(c?.tolerance);
    (sc.spiDocs || []).forEach((d) => {
      const spi = pi?.spis?.find((x) => x.id === d.spiId);
      if (!spi || !repos.lcs.filter((l) => l.spiId === spi.id).length) return;
      const max = maxWithTolerance(spi.qty, tol);
      if (toNum(d.blQty) > max) {
        throw new ApiError(`${c?.contractNo}: BL qty for SPI ${spi.spiNo} exceeds SPI qty + ${tol}% tolerance (max ${max})`);
      }
    });
    if (toNum(sc.dutyPaidQty) > bl + 1e-9) throw new ApiError(`${c?.contractNo}: Duty paid qty exceeds total BL qty`);
    if (toNum(sc.dischargePermissionQty) > bl + 1e-9) {
      throw new ApiError(`${c?.contractNo}: Discharge permission qty exceeds total BL qty`);
    }
  });
}

/** BL / CI can only be recorded against SPIs whose LC is open; anything sent for a pending-LC SPI is dropped. */
const blankDoc = (spiId) => ({ spiId, blNo: '', blDate: null, blQty: null, ciNo: '', ciDate: null, ciAmount: null });

const normalize = (data) => {
  const openedSpiIds = new Set(repos.lcs.all().map((l) => l.spiId));
  return {
  ...data,
  nominationFiles: [], // merged into the document checklist
  // Checklist: keep only documents that actually have a file; the rest stay "Pending".
  documents: (data.documents || []).filter((d) => d.docType && d.files?.length).map((d) => ({ docType: d.docType, files: d.files })),
  demurrageRate: data.demurrageRate === '' || data.demurrageRate == null ? null : toNum(data.demurrageRate),
  contracts: data.contracts.map((sc) => ({
    contractId: sc.contractId,
    dischargeAgainst: sc.dischargeAgainst || '',
    loi: sc.dischargeAgainst === 'LOI' ? sc.loi || 'Pending' : 'Pending',
    obl: sc.dischargeAgainst === 'OBL' ? sc.obl || 'Pending' : 'Pending',
    docPaymentAcceptance: sc.docPaymentAcceptance,
    docPaymentDate: sc.docPaymentDate || null,
    dutyPaidQty: sc.dutyPaidQty === '' || sc.dutyPaidQty == null ? null : toNum(sc.dutyPaidQty),
    dischargePermissionQty:
      sc.dischargePermissionQty === '' || sc.dischargePermissionQty == null ? null : toNum(sc.dischargePermissionQty),
    importPermitQty: sc.importPermitQty === '' || sc.importPermitQty == null ? null : toNum(sc.importPermitQty),
    remarks: sc.remarks || '',
    spiDocs: (sc.spiDocs || []).map((d) => (!openedSpiIds.has(d.spiId) ? blankDoc(d.spiId) : {
      spiId: d.spiId,
      blNo: d.blNo || '',
      blDate: d.blDate || null,
      blQty: d.blQty === '' || d.blQty == null ? null : toNum(d.blQty),
      ciNo: d.ciNo || '',
      ciDate: d.ciDate || null,
      ciAmount: d.ciAmount === '' || d.ciAmount == null ? null : toNum(d.ciAmount),
    })),
  })),
  };
};

export const shipments = {
  async list() {
    await delay();
    return repos.shipments.all().map(enrich);
  },
  async get(id) {
    await delay(150);
    const s = repos.shipments.find(id);
    if (!s) throw new ApiError('Shipment not found', 404);
    return enrich(s);
  },
  async create(data) {
    assertCan('shipment', 'create');
    assertCanModifyAll(data.contracts);
    await delay();
    validate(data);
    return enrich(repos.shipments.insert(normalize(data)));
  },
  async update(id, data) {
    assertCan('shipment', 'edit');
    await delay();
    const current = repos.shipments.find(id);
    if (!current) throw new ApiError('Shipment not found', 404);
    assertCanModifyAll(current.contracts);
    assertCanModifyAll(data.contracts);
    validate(data, id);
    return enrich(repos.shipments.update(id, normalize(data)));
  },
  async remove(id) {
    assertCan('shipment', 'delete');
    assertCanModifyAll(repos.shipments.find(id)?.contracts);
    await delay();
    repos.shipments.remove(id);
  },
};
