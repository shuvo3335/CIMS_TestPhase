/**
 * Proforma invoices from the backend, in the shape the screens already use. The form works
 * with port names and text ids.
 */
import { ApiError } from './ApiError';
import { request } from './client';
import { toContractId, toContractNo } from './contractIds';
import { toScreenFile } from './files';

/** [form field, request field, word for the message] */
const PORTS = [
  ['pol', 'polId', 'port of loading'],
  ['pod', 'podId', 'port of discharge'],
];

const lower = (value) => String(value ?? '').trim().toLowerCase();
const text = (value) => (value === null ? null : String(value));

const toScreen = (pi) => ({
  ...pi,
  contractId: toContractId(pi.contractNo),
  spis: pi.spis.map((spi) => ({ ...spi, id: String(spi.id), lcId: text(spi.lcId) })),
  files: pi.files.map(toScreenFile),
});

async function toBody(data) {
  // All ports, also removed ones, so that a PI keeps what it already has.
  const { ports } = await request('GET', '/lookups');
  const ids = PORTS.map(([field, idField, word]) => {
    const port = ports.find((p) => lower(p.name) === lower(data[field]));
    if (!port) throw new ApiError(`Select a valid ${word}`, 422, field);
    return [idField, port.id];
  });

  return {
    ...Object.fromEntries(ids),
    contractNo: toContractNo(data.contractId),
    piNo: data.piNo,
    spiDate: data.spiDate,
    spiValidity: data.spiValidity,
    unitPrice: data.unitPrice,
    spis: data.spis.map(({ id, spiNo, qty }) => ({ ...(id ? { id: Number(id) } : {}), spiNo, qty })),
    files: (data.files ?? []).map((f) => Number(f.id)),
  };
}

/** Errors of the backend name its fields; the form knows its own. */
async function save(method, path, data) {
  try {
    return toScreen(await request(method, path, await toBody(data)));
  } catch (error) {
    const port = PORTS.find(([, idField]) => idField === error.field);
    if (port) error.field = port[0];
    else if (error.field === 'contractNo') error.field = 'contractId';
    // An error about the whole SPI list has no input to sit on: show it as a message box.
    else if (error.field === 'spis') error.field = undefined;
    throw error;
  }
}

export const pis = {
  list: async () => (await request('GET', '/pis')).map(toScreen),
  get: async (id) => toScreen(await request('GET', `/pis/${encodeURIComponent(id)}`)),
  create: (data) => save('POST', '/pis', data),
  update: (id, data) => save('PATCH', `/pis/${encodeURIComponent(id)}`, data),
  remove: (id) => request('DELETE', `/pis/${encodeURIComponent(id)}`),
};
