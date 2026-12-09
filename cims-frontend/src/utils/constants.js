export const ROLES = { SYSTEM_ADMIN: 'SYSTEM_ADMIN', ADMIN: 'ADMIN', USER: 'USER' };
export const ROLE_LABELS = { SYSTEM_ADMIN: 'System Administrator', ADMIN: 'Admin', USER: 'User' };

export const LC_TYPES = [
  { value: 'SIGHT', label: 'Sight LC' },
  { value: 'UPAS', label: 'Upas LC' },
];

export const CONTRACT_STATUS = [
  { value: 'ACTIVE', label: 'Active / Running' },
  { value: 'CLOSED', label: 'Closed' },
];

export const DISCHARGE_AGAINST_OPTIONS = [
  { value: 'LOI', label: 'LOI' },
  { value: 'OBL', label: 'OBL' },
];

/** "LOI - Received" / "OBL - Pending" / "-" for a shipment-contract row. */
export const dischargeAgainstLabel = (c) => {
  if (c?.dischargeAgainst === 'LOI') return `LOI - ${c.loi || '—'}`;
  if (c?.dischargeAgainst === 'OBL') return `OBL - ${c.obl || '—'}`;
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
