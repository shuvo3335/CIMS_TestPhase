export const ROLES = { SYSTEM_ADMIN: 'SYSTEM_ADMIN', ADMIN: 'ADMIN', USER: 'USER' };
export const ROLE_LABELS = { SYSTEM_ADMIN: 'System Administrator', ADMIN: 'Admin', USER: 'User' };

export const PACKAGING = [
  { value: 'BULK', label: 'Bulk' },
  { value: 'CONTAINER', label: 'Container' },
];

export const LC_TYPES = [
  { value: 'SIGHT', label: 'Sight LC' },
  { value: 'UPAS', label: 'Upas LC' },
];

export const CONTRACT_STATUS = [
  { value: 'ACTIVE', label: 'Active / Running' },
  { value: 'CLOSED', label: 'Closed' },
];

/** Vessel nomination is now the first item of the shipment document checklist. */
export const NOMINATION_DOC = 'Vessel Nomination';
export const withNomination = (list = []) => (list.includes(NOMINATION_DOC) ? list : [NOMINATION_DOC, ...list]);

export const UNITS = ['MT', 'KG', 'LTR', 'PCS'];

/** Older records stored LOI status as a code; new ones store the Master Data text itself. */
const LEGACY_STATUS = { PENDING: 'Pending', YES: 'Received', NO: 'Not Required' };
export const statusText = (v) => LEGACY_STATUS[v] ?? v ?? '';

export const DISCHARGE_AGAINST_OPTIONS = [
  { value: 'LOI', label: 'LOI' },
  { value: 'OBL', label: 'OBL' },
];

/** "LOI - Received" / "OBL - Pending" / "-" for a shipment-contract row. */
export const dischargeAgainstLabel = (c) => {
  if (c?.dischargeAgainst === 'LOI') return `LOI - ${statusText(c.loi) || '—'}`;
  if (c?.dischargeAgainst === 'OBL') return `OBL - ${statusText(c.obl) || '—'}`;
  return '—';
};

export const DOC_ACCEPTANCE_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'PAID', label: 'Paid' },
];

export const labelOf = (options, value) => options.find((o) => o.value === value)?.label ?? value ?? '—';

/** Accepted document types for uploads */
export const DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';
export const MAX_FILE_MB = 20;
