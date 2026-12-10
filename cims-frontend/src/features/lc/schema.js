import { z } from 'zod';
import { reqStr, optStr, reqNum, optNum, reqDate, optDate, fileList } from '@/components/form/zodHelpers';

const amendment = z.object({
  date: reqDate('Amendment date'),
  value: reqNum('Amendment value'),
  reasons: z.array(z.string()).min(1, 'Select at least one reason'),
  newShipmentDate: optDate(),
  newExpiryDate: optDate(),
  charge: optNum('Amendment charge'),
  remarks: optStr(500),
  files: fileList,
});

const lcItem = z
  .object({
    spiId: reqStr('SPI'),
    lcNo: reqStr('LC number', 60),
    issueDate: reqDate('LC issue date'),
    expiryDate: reqDate('LC expiry date'),
    doneQty: reqNum('LC done qty'),
    amount: reqNum('LC amount'),
    currency: reqStr('LC currency', 5),
    insuranceCoverNoteNo: reqStr('Insurance cover note no', 60),
    insuranceCompany: reqStr('Insurance company name', 120),
    insuranceValidFrom: optDate(),
    insuranceValidTo: optDate(),
    insuranceSpiAmount: optNum('Insurance SPI amount'),
    insuranceTolerancePct: optNum('Insurance tolerance'),
    insuranceDollarRate: optNum('Dollar rate'),
    files: fileList,
    amendments: z.array(amendment).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.issueDate && v.expiryDate && v.expiryDate <= v.issueDate) {
      ctx.addIssue({ path: ['expiryDate'], code: 'custom', message: 'Expiry must be after issue date' });
    }
    if (v.insuranceValidFrom && v.insuranceValidTo && v.insuranceValidTo < v.insuranceValidFrom) {
      ctx.addIssue({ path: ['insuranceValidTo'], code: 'custom', message: 'Valid to cannot be before valid from' });
    }
    if (v.insuranceSpiAmount !== undefined && !(v.insuranceSpiAmount > 0)) {
      ctx.addIssue({ path: ['insuranceSpiAmount'], code: 'custom', message: 'Insurance SPI amount must be greater than 0' });
    }
    if (v.insuranceTolerancePct !== undefined && v.insuranceTolerancePct > 100) {
      ctx.addIssue({ path: ['insuranceTolerancePct'], code: 'custom', message: 'Tolerance cannot be more than 100%' });
    }
    if (v.insuranceDollarRate !== undefined && !(v.insuranceDollarRate > 0)) {
      ctx.addIssue({ path: ['insuranceDollarRate'], code: 'custom', message: 'Dollar rate must be greater than 0' });
    }
  });

export const lcSchema = z
  .object({
    lcType: z.enum(['SIGHT', 'UPAS'], { errorMap: () => ({ message: 'LC type is required' }) }),
    paymentDurationDays: optNum('Payment duration'),
    bank: reqStr('Issuing bank'),
    advisingBank: optStr(200),
    discountingBank: optStr(200),
    contractId: reqStr('Sales contract'),
    lcs: z.array(lcItem).min(1, 'Add at least one LC'),
  })
  .superRefine((v, ctx) => {
    if (v.paymentDurationDays !== undefined && !Number.isInteger(v.paymentDurationDays)) {
      ctx.addIssue({ path: ['paymentDurationDays'], code: 'custom', message: 'Enter a whole number of days' });
    }
    if (v.lcType === 'UPAS' && !(v.paymentDurationDays > 0)) {
      ctx.addIssue({ path: ['paymentDurationDays'], code: 'custom', message: 'Payment duration is required for UPAS LC' });
    }
    const seen = new Set();
    v.lcs.forEach((l, i) => {
      if (l.spiId && seen.has(l.spiId)) ctx.addIssue({ path: ['lcs', i, 'spiId'], code: 'custom', message: 'This SPI is already used in another LC' });
      seen.add(l.spiId);
    });
  });

export const emptyLc = (currency = 'USD') => ({
  spiId: '',
  lcNo: '',
  issueDate: '',
  expiryDate: '',
  doneQty: '',
  amount: '',
  currency,
  insuranceCoverNoteNo: '',
  insuranceCompany: '',
  insuranceValidFrom: '',
  insuranceValidTo: '',
  insuranceSpiAmount: '',
  insuranceTolerancePct: '',
  insuranceDollarRate: '',
  files: [],
  amendments: [],
});

export const lcDefaults = { lcType: '', paymentDurationDays: '', bank: '', advisingBank: '', discountingBank: '', contractId: '', lcs: [] };

const s = (v) => (v === null || v === undefined ? '' : String(v));

export const toFormValues = (lc) => ({
  lcType: lc.lcType,
  paymentDurationDays: s(lc.paymentDurationDays),
  bank: lc.bank,
  advisingBank: lc.advisingBank ?? '',
  discountingBank: lc.discountingBank ?? '',
  contractId: lc.contractId,
  lcs: [
    {
      spiId: lc.spiId,
      lcNo: lc.lcNo,
      issueDate: lc.issueDate,
      expiryDate: lc.expiryDate,
      doneQty: s(lc.doneQty),
      amount: s(lc.amount),
      currency: lc.currency,
      insuranceCoverNoteNo: lc.insuranceCoverNoteNo ?? '',
      insuranceCompany: lc.insuranceCompany ?? '',
      insuranceValidFrom: lc.insuranceValidFrom ?? '',
      insuranceValidTo: lc.insuranceValidTo ?? '',
      insuranceSpiAmount: s(lc.insuranceSpiAmount),
      insuranceTolerancePct: s(lc.insuranceTolerancePct),
      insuranceDollarRate: s(lc.insuranceDollarRate),
      files: lc.files || [],
      amendments: (lc.amendments || []).map((a) => ({ date: a.date, value: s(a.value), reasons: a.reasons || [], newShipmentDate: a.newShipmentDate ?? '', newExpiryDate: a.newExpiryDate ?? '', charge: s(a.charge), remarks: a.remarks ?? '', files: a.files || [] })),
    },
  ],
});
