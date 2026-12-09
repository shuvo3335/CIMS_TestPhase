/** Vessel reports from the backend, in the shape the screens already use. */
import { request } from './client';
import { toContractId } from './contractIds';

const text = (value) => (value === null ? null : String(value));

const toScreenRow = (row) => ({
  ...row,
  shipmentId: text(row.shipmentId),
  contractId: toContractId(row.contractNo),
  spiRows: row.spiRows.map((spi) => ({ ...spi, spiId: String(spi.spiId) })),
});

export const reports = {
  async vesselRows() {
    try {
      return (await request('GET', '/reports/vessel-rows')).map(toScreenRow);
    } catch (error) {
      // The dashboard asks for the rows too: without the permission there is nothing to show.
      if (error.status === 403) return [];
      throw error;
    }
  },
  async vesselDetail(shipmentId) {
    const path = `/reports/vessels/${encodeURIComponent(shipmentId)}`;
    const { shipment, rows } = await request('GET', path);
    return { shipment: { ...shipment, id: String(shipment.id) }, rows: rows.map(toScreenRow) };
  },
};
