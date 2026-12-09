import { z } from 'zod';
import { reqStr, optStr, reqNum, optNum, reqDate, fileList } from '@/components/form/zodHelpers';

/** @param containerPackaging names of the packaging types that need a per container qty */
export const makeContractSchema = (containerPackaging = []) => z
  .object({
    contractNo: reqStr('Contract No', 60),
    date: reqDate('Contract date'),
    buyer: reqStr('Buyer name'),
    seller: reqStr('Seller name'),
    incoterms: reqStr('Incoterms', 10),
    tolerance: optNum('Tolerance'),
    commodity: reqStr('Commodity name').transform((s) => s.toUpperCase()),
    origin: reqStr('Origin'),
    country: optStr(),
    totalQty: reqNum('Total quantity'),
    unit: reqStr('Unit', 10),
    unitPrice: reqNum('Unit price'),
    currency: reqStr('Currency', 5),
    packaging: reqStr('Packaging'),
    perContainerQty: optNum('Per container qty'),
    transportationMethod: optStr(),
    shipmentFrom: reqDate('Shipment from'),
    shipmentTo: reqDate('Shipment to'),
    status: z.enum(['ACTIVE', 'CLOSED']),
    remarks: optStr(),
    files: fileList,
  })
  .superRefine((v, ctx) => {
    if (v.tolerance > 100) {
      ctx.addIssue({ path: ['tolerance'], code: 'custom', message: 'Tolerance cannot be above 100' });
    }
    if (containerPackaging.includes(v.packaging) && !(v.perContainerQty > 0)) {
      ctx.addIssue({ path: ['perContainerQty'], code: 'custom', message: 'Per container qty is required for this packaging' });
    }
    if (v.shipmentFrom && v.shipmentTo && v.shipmentTo < v.shipmentFrom) {
      ctx.addIssue({ path: ['shipmentTo'], code: 'custom', message: 'Shipment To must be on or after Shipment From' });
    }
  });

export const contractDefaults = {
  contractNo: '',
  date: new Date().toISOString().slice(0, 10),
  buyer: '',
  seller: '',
  incoterms: 'CFR',
  tolerance: '10',
  commodity: '',
  origin: '',
  country: '',
  totalQty: '',
  unit: 'MT',
  unitPrice: '',
  currency: 'USD',
  packaging: '',
  perContainerQty: '',
  transportationMethod: '',
  shipmentFrom: '',
  shipmentTo: '',
  status: 'ACTIVE',
  remarks: '',
  files: [],
};

/** Map an API record onto form values (numbers → strings for inputs, nulls → ''). */
export const toFormValues = (c) => ({
  ...Object.fromEntries(Object.keys(contractDefaults).map((k) => [k, c[k] === null || c[k] === undefined ? contractDefaults[k] : k === 'files' ? c[k] : typeof c[k] === 'number' ? String(c[k]) : c[k]])),
});
