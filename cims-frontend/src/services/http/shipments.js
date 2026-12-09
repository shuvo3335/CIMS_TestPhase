/**
 * Shipments from the backend, in the shape the screens already use. The form works with
 * master data names and text ids.
 */
import { ApiError } from './ApiError';
import { request } from './client';
import { toContractId, toContractNo } from './contractIds';
import { toScreenFile } from './files';

const lower = (value) => String(value ?? '').trim().toLowerCase();
const pathOf = (id) => `/shipments/${encodeURIComponent(id)}`;

const emptyRow = (spiId) => ({
  spiId,
  blNo: '',
  blDate: null,
  blQty: null,
  ciNo: '',
  ciDate: null,
  ciAmount: null,
});

/**
 * The server keeps only BL / CI rows that hold something; the screens show a row for
 * every SPI of the contract.
 */
function toScreenContract(contract, pis) {
  const saved = contract.spiDocs.map((d) => ({ ...d, spiId: String(d.spiId) }));
  const pi = pis.find((p) => p.contractNo === contract.contractNo);
  const spiDocs = pi
    ? pi.spis.map((spi) => saved.find((d) => d.spiId === String(spi.id)) ?? emptyRow(String(spi.id)))
    : saved;
  return { ...contract, contractId: toContractId(contract.contractNo), spiDocs };
}

const toScreen = (shipment, pis) => ({
  ...shipment,
  id: String(shipment.id),
  contracts: shipment.contracts.map((c) => toScreenContract(c, pis)),
  documents: shipment.documents.map((d) => ({ ...d, files: d.files.map(toScreenFile) })),
});

/** The id of a name in a master list. Removed values count too, so that they are kept. */
function idOf(list, name, word, field) {
  if (!name) return null;
  const found = list.find((item) => lower(item.name) === lower(name));
  if (!found) throw new ApiError(`Select a valid ${word}`, 422, field);
  return found.id;
}

function toContractBody(entry, lists, index) {
  const base = `contracts.${index}.`;
  // Only the status of the chosen basis counts.
  const status = (against, field, word) =>
    entry.dischargeAgainst === against
      ? idOf(lists.dischargeStatuses, entry[field], word, `${base}${field}`)
      : null;

  return {
    contractNo: toContractNo(entry.contractId),
    dischargeAgainst: entry.dischargeAgainst ?? '',
    loiStatusId: status('LOI', 'loi', 'LOI status'),
    oblStatusId: status('OBL', 'obl', 'OBL status'),
    dutyPaidQty: entry.dutyPaidQty ?? null,
    dischargePermissionQty: entry.dischargePermissionQty ?? null,
    importPermitQty: entry.importPermitQty ?? null,
    remarks: entry.remarks ?? '',
    spiDocs: (entry.spiDocs ?? []).map((d) => ({
      spiId: Number(d.spiId),
      blNo: d.blNo ?? '',
      blDate: d.blDate ?? null,
      blQty: d.blQty ?? null,
      ciNo: d.ciNo ?? '',
      ciDate: d.ciDate ?? null,
      // Never stored as sent: it tells the server that the form recalculated the amount.
      ciAmount: d.ciAmount ?? null,
    })),
  };
}

async function toBody(data) {
  const lists = await request('GET', '/lookups');
  // An empty field must be sent: a missing one would keep the old value.
  return {
    vesselName: data.vesselName,
    vesselTypeId: idOf(lists.vesselTypes, data.vesselType, 'vessel type', 'vesselType'),
    imoNo: data.imoNo,
    flag: data.flag,
    shipper: data.shipper ?? '',
    consignee: data.consignee ?? '',
    notifyParty: data.notifyParty ?? '',
    portOfRegistry: data.portOfRegistry,
    loadPortId: idOf(lists.ports, data.loadPort, 'load port', 'loadPort'),
    holdHatch: data.holdHatch ?? '',
    demurrageRate: data.demurrageRate ?? null,
    vesselStatusId: idOf(lists.vesselStatuses, data.status, 'vessel status', 'status'),
    eta: data.eta,
    etc: data.etc ?? '',
    sld: data.sld ?? '',
    contracts: data.contracts.map((entry, i) => toContractBody(entry, lists, i)),
    documents: (data.documents ?? []).map((d) => ({
      documentTypeId: idOf(lists.shipmentDocuments, d.docType, 'document', undefined),
      files: (d.files ?? []).map((f) => Number(f.id)),
    })),
  };
}

/** Backend field names that the form calls differently. */
const FORM_NAMES = {
  vesselTypeId: 'vesselType',
  vesselStatusId: 'status',
  loadPortId: 'loadPort',
  contractNo: 'contractId',
  loiStatusId: 'loi',
  oblStatusId: 'obl',
};
/** Errors on these have no input to sit on: they are shown as a message box. */
const NO_INPUT = ['contracts', 'documents', 'documentTypeId', 'files', 'spiDocs', 'spiId'];

function toFormField(field) {
  if (!field) return undefined;
  const path = field.split('.').map((part) => FORM_NAMES[part] ?? part);
  if (NO_INPUT.includes(path.at(-1)) || path[0] === 'documents' || path[0] === 'files') {
    return undefined;
  }
  return path.join('.');
}

async function save(method, path, data) {
  const body = await toBody(data);
  try {
    const shipment = await request(method, path, body);
    return toScreen(shipment, await request('GET', '/pis'));
  } catch (error) {
    error.field = toFormField(error.field);
    throw error;
  }
}

export const shipments = {
  list: async () => {
    const [rows, pis] = await Promise.all([request('GET', '/shipments'), request('GET', '/pis')]);
    return rows.map((row) => toScreen(row, pis));
  },
  get: async (id) => {
    const [row, pis] = await Promise.all([request('GET', pathOf(id)), request('GET', '/pis')]);
    return toScreen(row, pis);
  },
  create: (data) => save('POST', '/shipments', data),
  update: (id, data) => save('PATCH', pathOf(id), data),
  remove: (id) => request('DELETE', pathOf(id)),
};
