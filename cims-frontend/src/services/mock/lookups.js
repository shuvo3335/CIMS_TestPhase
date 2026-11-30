import { readJSON, writeJSON } from '../storage';
import { delay, assertCan, ApiError, eqi } from './core';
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
};

export const DEFAULT_SETTINGS = { spiTolerancePct: 0 };

export const lookups = {
  addPort: (name) => addPort(name),
  async get() {
    await delay(100);
    return { ...DEFAULT_LOOKUPS, ...readJSON('lookups', {}) };
  },
  async update(data) {
    assertCan('settings', 'edit');
    await delay();
    writeJSON('lookups', data);
    return data;
  },
};

/**
 * Add one port to the shared port list. Needs only PI create/edit rights (not Settings),
 * because users type new ports while preparing a PI. Append-only: never touches other lookups.
 */
export async function addPort(name) {
  const user = useAuthStore.getState().user;
  if (!can(user, 'pi', 'create') && !can(user, 'pi', 'edit')) {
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
