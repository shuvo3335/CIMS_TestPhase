import { readJSON, writeJSON } from '../storage';
import { delay, assertCan, ApiError, eqi, repos } from './core';
import { useAuthStore } from '@/store/authStore';
import { can } from '@/utils/permissions';

export const DEFAULT_LOOKUPS = {
  currencies: ['USD', 'EUR', 'GBP', 'BDT', 'CNY', 'JPY', 'AED', 'SGD'],
  incoterms: ['FOB', 'CFR', 'CIF', 'CIP', 'CPT', 'DAP', 'DDP', 'EXW', 'FAS', 'FCA'],
  banks: [
    'Sonali Bank PLC',
    'Janata Bank PLC',
    'Agrani Bank PLC',
    'Dutch-Bangla Bank PLC',
    'BRAC Bank PLC',
    'Eastern Bank PLC',
    'City Bank PLC',
    'Standard Chartered Bank',
    'HSBC',
  ],
  ports: [
    'Chattogram, Bangladesh',
    'Mongla, Bangladesh',
    'Payra, Bangladesh',
    'Constanta, Romania',
    'Varna, Bulgaria',
    'Odesa, Ukraine',
    'Novorossiysk, Russia',
    'Santos, Brazil',
    'Paranagua, Brazil',
    'Vancouver, Canada',
    'Kandla, India',
  ],
  countries: ['Bangladesh', 'Brazil', 'Bulgaria', 'Canada', 'India', 'Romania', 'Russia', 'Ukraine'],
  packagingTypes: ['Bulk', 'Container'],
  transportationMethods: ['Sea', 'Air', 'Road', 'Rail'],
  /** Insurance companies (LC insurance cover note). Users can add new ones from the LC form. */
  insuranceCompanies: ['Green Delta Insurance PLC', 'Pragati Insurance PLC', 'Reliance Insurance PLC', 'Pioneer Insurance PLC'],
  /** Reasons selectable on an LC amendment (multi-select). */
  lcAmendmentReasons: ['Value increase', 'Value decrease', 'Qty change', 'Shipment date change', 'Expiry date change', 'Other'],
  vesselTypes: ['Bulk Carrier', 'Handysize', 'Supramax', 'Ultramax', 'Panamax', 'Kamsarmax', 'Container Ship', 'General Cargo'],
  vesselStatuses: ['Not Start Yet', 'On Loading', 'Loading Complete', 'Sailed', 'Arrived', 'Discharging', 'Discharged'],
  /** Status choices for Discharge Against (LOI / OBL) on the shipment form. */
  dischargeStatuses: ['Pending', 'Received', 'Not Required'],
  /** Shipment document checklist (order shown in the dropdown and on the details page). */
  shipmentDocuments: [
    'Vessel Nomination',
    'Commercial Invoice (CI)',
    'Original Bill of Lading (OBL)',
    'Health Certificate',
    'Fumigation Cert',
    'Certificate of Origin',
    'Packing List',
    'Weight & Quality Cert',
    'Phytosanitary Cert',
    'Radiation Cert',
    'Vessel Cert',
    'Import Permit',
    'Beneficiary Cert',
    'Hold Cleaning Cert',
  ],
  /** Buyer master: [{ id, name, ircNo, tinNo, binNo }] */
  buyers: [],
  /** Seller master: plain names (list of strings). */
  sellers: [],
};

export const DEFAULT_SETTINGS = { spiTolerancePct: 0 };

export const lookups = {
  addPort: (name) => addPort(name),
  addSeller: (name) => addSeller(name),
  addInsuranceCompany: (name) => addInsuranceCompany(name),
  rename: (group, from, to) => renameLookup(group, from, to),
  async get() {
    await delay(100);
    return withSellers({ ...DEFAULT_LOOKUPS, ...readJSON('lookups', {}) });
  },
  async update(data) {
    assertCan('settings', 'edit');
    await delay();
    writeJSON('lookups', data);
    return data;
  },
};

/**
 * Add one port to the shared port list. Needs only PI or shipment create/edit rights (not Settings),
 * because users type new ports while preparing a PI or shipment. Append-only: never touches other lookups.
 */
export async function addPort(name) {
  const user = useAuthStore.getState().user;
  if (!['pi', 'shipment'].some((m) => can(user, m, 'create') || can(user, m, 'edit'))) {
    throw new ApiError('You do not have permission to perform this action', 403);
  }
  await delay(100);
  const port = String(name ?? '').trim();
  if (!port) throw new ApiError('Enter a port name', 400);
  const current = { ...DEFAULT_LOOKUPS, ...readJSON('lookups', {}) };
  if (current.ports.some((p) => eqi(p, port))) return current;
  const next = { ...current, ports: [...current.ports, port] };
  writeJSON('lookups', next);
  return next;
}

/** Add one insurance company to the shared list. Needs only LC create/edit rights (users type new names on the LC form). */
export async function addInsuranceCompany(name) {
  const user = useAuthStore.getState().user;
  if (!can(user, 'lc', 'create') && !can(user, 'lc', 'edit')) {
    throw new ApiError('You do not have permission to perform this action', 403);
  }
  await delay(100);
  const company = String(name ?? '').trim();
  if (!company) throw new ApiError('Enter an insurance company name', 400);
  const current = { ...DEFAULT_LOOKUPS, ...readJSON('lookups', {}) };
  if (current.insuranceCompanies.some((p) => eqi(p, company))) return current;
  const next = { ...current, insuranceCompanies: [...current.insuranceCompanies, company] };
  writeJSON('lookups', next);
  return next;
}

/** Sellers list not saved yet (older data): start it from the sellers already used on contracts. */
function withSellers(l) {
  if (readJSON('lookups', {}).sellers) return l;
  const seen = new Map();
  repos.contracts.all().forEach((c) => {
    const n = String(c.seller ?? '').trim();
    if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  });
  return { ...l, sellers: [...seen.values()] };
}

/** Add one seller to the shared seller list. Needs only contract create/edit rights (users type new sellers on the contract form). */
export async function addSeller(name) {
  const user = useAuthStore.getState().user;
  if (!can(user, 'sales_contract', 'create') && !can(user, 'sales_contract', 'edit')) {
    throw new ApiError('You do not have permission to perform this action', 403);
  }
  await delay(100);
  const seller = String(name ?? '').trim();
  if (!seller) throw new ApiError('Enter a seller name', 400);
  const current = withSellers({ ...DEFAULT_LOOKUPS, ...readJSON('lookups', {}) });
  if (current.sellers.some((p) => eqi(p, seller))) return current;
  const next = { ...current, sellers: [...current.sellers, seller] };
  writeJSON('lookups', next);
  return next;
}

export const settings = {
  async get() {
    await delay(100);
    return { ...DEFAULT_SETTINGS, ...readJSON('settings', {}) };
  },
  getSync() {
    return { ...DEFAULT_SETTINGS, ...readJSON('settings', {}) };
  },
  async update(data) {
    assertCan('settings', 'edit');
    await delay();
    writeJSON('settings', data);
    return data;
  },
};

/** Where each master-data value is stored on existing records: [repo, patch(record, matches, to) -> changed record | null]. */
const swap = (field) => (r, m, to) => (m(r[field]) ? { ...r, [field]: to } : null);
const CASCADE = {
  currencies: [['contracts', swap('currency')], ['lcs', swap('currency')]],
  incoterms: [['contracts', swap('incoterms')]],
  banks: [['lcs', swap('bank')]],
  insuranceCompanies: [['lcs', swap('insuranceCompany')]],
  lcAmendmentReasons: [
    ['lcs', (r, m, to) => ((r.amendments || []).some((a) => (a.reasons || []).some(m)) ? { ...r, amendments: r.amendments.map((a) => ({ ...a, reasons: (a.reasons || []).map((x) => (m(x) ? to : x)) })) } : null)],
  ],
  ports: [
    ['pis', (r, m, to) => (m(r.pol) || m(r.pod) ? { ...r, pol: m(r.pol) ? to : r.pol, pod: m(r.pod) ? to : r.pod } : null)],
    ['shipments', (r, m, to) => (m(r.portOfRegistry) || m(r.loadPort) ? { ...r, portOfRegistry: m(r.portOfRegistry) ? to : r.portOfRegistry, loadPort: m(r.loadPort) ? to : r.loadPort } : null)],
  ],
  countries: [['contracts', swap('origin')], ['contracts', swap('country')], ['pis', swap('origin')]],
  // Matching ignores case, so older BULK / CONTAINER codes are renamed too.
  packagingTypes: [['contracts', swap('packaging')]],
  transportationMethods: [['contracts', swap('transportationMethod')]],
  vesselTypes: [['shipments', swap('vesselType')]],
  vesselStatuses: [['shipments', swap('status')]],
  shipmentDocuments: [
    ['shipments', (r, m, to) => ((r.documents || []).some((d) => m(d.docType)) ? { ...r, documents: r.documents.map((d) => (m(d.docType) ? { ...d, docType: to } : d)) } : null)],
  ],
  dischargeStatuses: [
    [
      'shipments',
      (r, m, to) =>
        (r.contracts || []).some((c) => m(c.loi) || m(c.obl))
          ? { ...r, contracts: r.contracts.map((c) => ({ ...c, loi: m(c.loi) ? to : c.loi, obl: m(c.obl) ? to : c.obl })) }
          : null,
    ],
  ],
  buyers: [['contracts', swap('buyer')]],
  sellers: [['contracts', swap('seller')]],
};

/**
 * Rename one master-data value and cascade the new name to every existing record that uses it.
 * (Buyers: records only — the buyer list itself is saved by the Buyers editor.)
 */
export async function renameLookup(group, from, to) {
  assertCan('settings', 'edit');
  await delay(100);
  const next = String(to ?? '').trim();
  if (!CASCADE[group]) throw new ApiError('Unknown master data group', 400);
  if (!next) throw new ApiError('Enter a value', 400);
  const matches = (v) => eqi(v, from);

  let updated = 0;
  CASCADE[group].forEach(([repoName, patch]) => {
    const repo = repos[repoName];
    const rows = repo.all();
    const out = rows.map((r) => patch(r, matches, next) || r);
    updated += out.filter((r, i) => r !== rows[i]).length;
    if (out.some((r, i) => r !== rows[i])) repo.replaceAll(out);
  });

  if (group !== 'buyers') {
    const current = withSellers({ ...DEFAULT_LOOKUPS, ...readJSON('lookups', {}) });
    writeJSON('lookups', { ...current, [group]: (current[group] || []).map((x) => (matches(x) ? next : x)) });
  }
  return { updated };
}
