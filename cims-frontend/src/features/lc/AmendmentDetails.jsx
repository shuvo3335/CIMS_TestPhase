import { DetailGrid } from '@/components/Common';
import { fmtMoney, fmtDate } from '@/utils/format';

/** Read-only fields of one saved LC amendment (LC view page and the saved-LC summary on the LC form). */
export default function AmendmentDetails({ amendment: a, currency, columns = 3 }) {
  return (
    <DetailGrid
      columns={columns}
      items={[
        { label: 'Change in Value', value: a.valueChange == null ? '—' : `${a.valueChange > 0 ? '+' : ''}${fmtMoney(a.valueChange, currency)}` },
        { label: 'Reason', value: a.reasons?.length ? a.reasons.join(', ') : '—' },
        { label: 'Amendment Charge', value: a.charge == null ? '—' : fmtMoney(a.charge, currency) },
        { label: 'New Shipment Date', value: a.newShipmentDate ? fmtDate(a.newShipmentDate) : '—' },
        { label: 'New Expiry Date', value: a.newExpiryDate ? fmtDate(a.newExpiryDate) : '—' },
      ]}
    />
  );
}
