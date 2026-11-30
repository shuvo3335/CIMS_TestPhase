export const fmtDateTime = (v) =>
  v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export const ACTION_LABELS = {
  ASSIGN: 'Assigned',
  TRANSFER: 'Transferred',
  RELEASE: 'Released',
  AUTO_UNASSIGN: 'Auto-unassigned (user disabled/deleted)',
  MIGRATION: 'Initial assignment (migration)',
};
