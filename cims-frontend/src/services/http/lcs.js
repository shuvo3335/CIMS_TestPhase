/**
 * Letters of credit from the backend, in the shape the screens already use. The form works
 * with master data names and text ids.
 */
import { ApiError } from './ApiError';
import { request } from './client';
import { toContractId, toContractNo } from './contractIds';
import { toScreenFile } from './files';

const lower = (value) => String(value ?? '').trim().toLowerCase();
const pathOf = (id) => `/lcs/${encodeURIComponent(id)}`;

const toScreen = (lc) => ({
  ...lc,
  id: String(lc.id),
  contractId: toContractId(lc.contractNo),
  piId: String(lc.piId),
  spiId: String(lc.spiId),
  files: lc.files.map(toScreenFile),
  amendments: lc.amendments.map((a) => ({ ...a, files: a.files.map(toScreenFile) })),
});

const fileIds = (files) => (files ?? []).map((f) => Number(f.id));

/** The id of a name in a master list. Removed values count too, so that an LC keeps them. */
function idOf(list, name, word, field) {
  const found = list.find((item) => lower(item.name) === lower(name));
  if (!found) throw new ApiError(`Select a valid ${word}`, 422, field);
  return found.id;
}

/**
 * The form does not keep amendment ids, so each amendment is matched to a saved one: first
 * by its files (they cannot move to another amendment), then by equal values, then in order.
 */
function amendmentIds(amendments, saved) {
  const free = new Set(saved);
  const ids = amendments.map(() => undefined);
  const take = (isMatch) => {
    amendments.forEach((amendment, i) => {
      if (ids[i] !== undefined) return;
      const match = [...free].find((old) => isMatch(amendment, old));
      if (!match) return;
      ids[i] = match.id;
      free.delete(match);
    });
  };

  take((a, old) => old.files.some((file) => fileIds(a.files).includes(file.id)));
  const values = (a) =>
    JSON.stringify([
      a.date,
      Number(a.value),
      a.newShipmentDate || '',
      a.newExpiryDate || '',
      String(a.charge ?? ''),
      a.remarks || '',
      (a.reasons ?? []).map(lower).sort(),
    ]);
  take((a, old) => values(a) === values(old));
  take(() => true);
  return ids;
}

/** An optional master value: empty means none (an empty field must be sent, or the old value stays). */
const optionalId = (list, name, word, field) => (String(name ?? '').trim() ? idOf(list, name, word, field) : null);

function toHeader(header, lists, prefix) {
  return {
    contractNo: toContractNo(header.contractId),
    lcType: header.lcType,
    // An empty field must be sent: a missing one would keep the old value.
    paymentDurationDays: header.paymentDurationDays ?? null,
    bankId: idOf(lists.banks, header.bank, 'issuing bank', `${prefix}bank`),
    advisingBankId: optionalId(lists.banks, header.advisingBank, 'advising bank', `${prefix}advisingBank`),
    // Only a UPAS LC has a discounting bank.
    discountingBankId:
      header.lcType === 'UPAS'
        ? optionalId(lists.discountingBanks, header.discountingBank, 'discounting bank', `${prefix}discountingBank`)
        : null,
  };
}

function toItem(item, lists, index, saved = []) {
  const base = `lcs.${index}.`;
  const ids = amendmentIds(item.amendments ?? [], saved);
  return {
    spiId: Number(item.spiId),
    lcNo: item.lcNo,
    issueDate: item.issueDate,
    expiryDate: item.expiryDate,
    doneQty: item.doneQty,
    // Never stored as sent: it tells the server that the form recalculated the amount.
    amount: item.amount,
    insuranceCoverNoteNo: item.insuranceCoverNoteNo,
    insuranceCompanyId: idOf(
      lists.insuranceCompanies,
      item.insuranceCompany,
      'insurance company',
      `${base}insuranceCompany`,
    ),
    // Empty insurance fields must be sent as null: a missing one would keep the old value.
    // The insurance amount and the BDT amount are worked out by the server.
    insuranceValidFrom: item.insuranceValidFrom || null,
    insuranceValidTo: item.insuranceValidTo || null,
    insuranceSpiAmount: item.insuranceSpiAmount ?? null,
    insuranceTolerancePct: item.insuranceTolerancePct ?? null,
    insuranceDollarRate: item.insuranceDollarRate ?? null,
    files: fileIds(item.files),
    amendments: (item.amendments ?? []).map((a, i) => ({
      ...(ids[i] === undefined ? {} : { id: ids[i] }),
      date: a.date,
      value: a.value,
      reasonIds: (a.reasons ?? []).map((name) =>
        idOf(lists.lcAmendmentReasons, name, 'reason', `${base}amendments.${i}.reasons`),
      ),
      newShipmentDate: a.newShipmentDate ?? null,
      newExpiryDate: a.newExpiryDate ?? null,
      charge: a.charge ?? null,
      remarks: a.remarks ?? '',
      files: fileIds(a.files),
    })),
  };
}

/** Backend field names that the form calls differently. */
const FORM_NAMES = {
  contractNo: 'contractId',
  bankId: 'bank',
  advisingBankId: 'advisingBank',
  discountingBankId: 'discountingBank',
  insuranceCompanyId: 'insuranceCompany',
  reasonIds: 'reasons',
};
const HEADER_FIELDS = ['contractId', 'lcType', 'paymentDurationDays', 'bank', 'advisingBank', 'discountingBank'];

/**
 * The input of the form that a backend error belongs to. An error about a whole list or
 * about files has no input: it is shown as a message box.
 */
function toFormField(field) {
  if (!field) return undefined;
  const path = field
    .replace(/^header\./, '')
    .replace(/^items\./, 'lcs.')
    .split('.')
    .map((part) => FORM_NAMES[part] ?? part);
  const last = path.at(-1);
  if (['lcs', 'amendments', 'files'].includes(last) || path.includes('files')) return undefined;
  // An edit names the fields without "lcs.0.".
  if (path[0] === 'lcs' || HEADER_FIELDS.includes(path[0])) return path.join('.');
  return ['lcs', 0, ...path].join('.');
}

async function save(action) {
  try {
    return await action();
  } catch (error) {
    error.field = toFormField(error.field);
    throw error;
  }
}

export const lcs = {
  list: async () => (await request('GET', '/lcs')).map(toScreen),
  get: async (id) => toScreen(await request('GET', pathOf(id))),

  createMany: async (header, items) => {
    const lists = await request('GET', '/lookups');
    // A missing master value already names the input of the form.
    const body = {
      header: toHeader(header, lists, ''),
      items: items.map((item, i) => toItem(item, lists, i)),
    };
    return save(async () => (await request('POST', '/lcs', body)).map(toScreen));
  },

  update: async (id, header, item) => {
    const [lists, current] = await Promise.all([
      request('GET', '/lookups'),
      request('GET', pathOf(id)),
    ]);
    const body = { ...toHeader(header, lists, ''), ...toItem(item, lists, 0, current.amendments) };
    return save(async () => toScreen(await request('PATCH', pathOf(id), body)));
  },

  remove: (id) => request('DELETE', pathOf(id)),
};
