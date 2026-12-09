/**
 * Sales contracts from the backend, in the shape the screens already use. The forms work
 * with master data names; the backend takes ids.
 */
import { ApiError } from './ApiError';
import { request } from './client';
import { toContractId, toContractNo } from './contractIds';
import { toScreenFile } from './files';

/** [form field, request field, master list, word for the message] */
const MASTERS = [
  ['buyer', 'buyerId', 'buyers', 'buyer'],
  ['seller', 'sellerId', 'sellers', 'seller'],
  ['incoterms', 'incotermId', 'incoterms', 'incoterm'],
  ['country', 'countryId', 'countries', 'country'],
  ['transportationMethod', 'transportationMethodId', 'transportationMethods', 'transportation method'],
  ['unit', 'unitId', 'units', 'unit'],
  ['currency', 'currencyId', 'currencies', 'currency'],
  ['packaging', 'packagingTypeId', 'packagingTypes', 'packaging'],
];

const lower = (value) => String(value ?? '').trim().toLowerCase();
const pathOf = (id) => `/contracts/${encodeURIComponent(toContractNo(id))}`;

const toScreen = (contract) => ({
  ...contract,
  id: toContractId(contract.contractNo),
  // The shipment screens compare it with the id in the address.
  shipmentId: contract.shipmentId === null ? null : String(contract.shipmentId),
  files: contract.files.map(toScreenFile),
});

async function toBody(data) {
  // All values, also removed ones, so that a contract keeps what it already has.
  const lists = await request('GET', '/lookups');
  const ids = MASTERS.map(([field, idField, group, word]) => {
    if (!data[field]) return [idField, null];
    const item = lists[group].find((i) => lower(i.name) === lower(data[field]));
    if (!item) throw new ApiError(`Select a valid ${word}`, 422, field);
    return [idField, item.id];
  });

  const packaging = lists.packagingTypes.find((i) => lower(i.name) === lower(data.packaging));

  return {
    ...Object.fromEntries(ids),
    contractNo: data.contractNo,
    date: data.date,
    status: data.status,
    // An empty field must be sent: a missing one would keep the old value.
    tolerance: data.tolerance ?? 0,
    commodity: data.commodity,
    origin: data.origin,
    totalQty: data.totalQty,
    unitPrice: data.unitPrice,
    // The field is hidden for other packaging, but may still hold an old value.
    perContainerQty: packaging?.requiresContainerQty ? (data.perContainerQty ?? null) : null,
    shipmentFrom: data.shipmentFrom,
    shipmentTo: data.shipmentTo,
    remarks: data.remarks ?? '',
    files: (data.files ?? []).map((f) => Number(f.id)),
  };
}

/** Errors of the backend name its fields; the form knows its own. */
async function save(method, path, data) {
  try {
    return toScreen(await request(method, path, await toBody(data)));
  } catch (error) {
    const master = MASTERS.find(([, idField]) => idField === error.field);
    if (master) error.field = master[0];
    throw error;
  }
}

export const contracts = {
  list: async () => (await request('GET', '/contracts')).map(toScreen),
  get: async (id) => toScreen(await request('GET', pathOf(id))),
  create: (data) => save('POST', '/contracts', data),
  update: (id, data) => save('PATCH', pathOf(id), data),
  remove: (id) => request('DELETE', pathOf(id)),
};
