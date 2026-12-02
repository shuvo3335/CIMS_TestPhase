import { useEffect } from 'react';
import { useForm, FormProvider, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Stack, Alert } from '@mui/material';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import HandshakeOutlinedIcon from '@mui/icons-material/HandshakeOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import AttachFileOutlinedIcon from '@mui/icons-material/AttachFileOutlined';
import PageHeader from '@/components/PageHeader';
import { SectionCard, FormGrid, Span, ReadOnlyField } from '@/components/Common';
import { RHFText, RHFAutocomplete } from '@/components/form/RHFFields';
import { RHFFileUploader } from '@/components/FileUploader';
import { FormSkeleton, ErrorState, EmptyState } from '@/components/States';
import { contractHooks, assignmentHooks, useLookups, useAddSeller } from '@/hooks/useApi';
import { useSnackbar } from 'notistack';
import { useAuthStore } from '@/store/authStore';
import { isAdminRole } from '@/utils/permissions';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useSubmit } from '@/hooks/useSubmit';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { calcTotalPrice } from '@/utils/calc';
import { fmtMoney } from '@/utils/format';
import { UNITS, CONTRACT_STATUS, isContainerPackaging } from '@/utils/constants';
import { contractSchema, contractDefaults, toFormValues } from './schema';

export default function ContractFormPage() {
  const { id } = useParams();
  const isEdit = !!id;
  const navigate = useNavigate();
  const { data: lookups } = useLookups();
  const existing = contractHooks.useOne(id);
  const user = useAuthStore((s) => s.user);
  // Non-admin users can only create a contract whose no was assigned to them by an admin.
  const restricted = !isEdit && !isAdminRole(user);
  const mine = assignmentHooks.useMine(restricted);
  const addSellerMutation = useAddSeller();
  const { enqueueSnackbar } = useSnackbar();
  const create = contractHooks.useCreate();
  const update = contractHooks.useUpdate();

  const methods = useForm({ resolver: zodResolver(contractSchema), defaultValues: contractDefaults, mode: 'onTouched' });
  const { control, reset, setError, formState } = methods;
  const submit = useSubmit(setError);
  const release = useUnsavedChanges(formState.isDirty && !formState.isSubmitSuccessful);

  useEffect(() => {
    if (existing.data) reset(toFormValues(existing.data));
  }, [existing.data, reset]);

  const [qty, price, currency, packaging, buyer, seller, country, transportationMethod] = useWatch({
    control,
    name: ['totalQty', 'unitPrice', 'currency', 'packaging', 'buyer', 'seller', 'country', 'transportationMethod'],
  });
  // Keep a contract's saved value selectable even if it was removed from Master Data.
  const withCurrent = (list = [], value) => (value && !list.includes(value) ? [value, ...list] : list);
  const selectedBuyer = (lookups?.buyers ?? []).find((b) => b.name === buyer);
  // Keep a contract's existing buyer selectable even if it isn't in the Settings buyer list.
  const buyerOptions = (() => {
    const names = (lookups?.buyers ?? []).map((b) => b.name);
    return buyer && !names.includes(buyer) ? [buyer, ...names] : names;
  })();
  // Keep a contract's existing seller selectable even if it isn't in the Master Data seller list.
  const sellerOptions = (() => {
    const names = lookups?.sellers ?? [];
    return seller && !names.some((n) => n.toLowerCase() === seller.toLowerCase()) ? [seller, ...names] : names;
  })();
  // Save a newly typed seller into the shared list so it can be picked in future contracts.
  const addSeller = async (name) => {
    const v = name.trim();
    if ((lookups?.sellers ?? []).some((n) => n.toLowerCase() === v.toLowerCase())) return;
    try {
      await addSellerMutation.mutateAsync(v);
      enqueueSnackbar(`Seller "${v}" added to the list`, { variant: 'success' });
    } catch (e) {
      enqueueSnackbar(e.message || 'Could not add seller', { variant: 'error' });
      throw e;
    }
  };
  const totalPrice = calcTotalPrice(qty, price);

  const onSubmit = methods.handleSubmit((values) =>
    submit(() => (isEdit ? update.mutateAsync({ id, data: values }) : create.mutateAsync(values)), {
      success: isEdit ? 'Sales contract updated' : 'Sales contract saved',
      onSuccess: (saved) => {
        release();
        navigate(`/contracts/${saved.id}`);
      },
    }),
  );

  if (restricted && mine.isLoading) return <FormSkeleton sections={3} />;
  if (restricted && !(mine.data ?? []).length) {
    return (
      <>
        <PageHeader title="New Sales Contract" breadcrumbs={[{ label: 'Sales Contract', to: '/contracts' }, { label: 'New' }]} />
        <EmptyState
          icon={<LockOutlinedIcon />}
          title="No contract assigned"
          message="You can only create a sales contract for a contract no assigned to you. Ask an Admin to assign one."
        />
      </>
    );
  }
  if (isEdit && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;

  const crumbs = [{ label: 'Sales Contract', to: '/contracts' }, { label: isEdit ? 'Edit' : 'New' }];
  return (
    <>
      <PageHeader
        title={isEdit ? `Edit Contract ${existing.data?.contractNo ?? ''}` : 'New Sales Contract'}
        subtitle="Enter the sales contract details and attach the signed contract."
        breadcrumbs={crumbs}
      />
      {isEdit && existing.isLoading ? (
        <FormSkeleton sections={3} />
      ) : (
        <FormProvider {...methods}>
          <Stack component="form" spacing={3} onSubmit={onSubmit} noValidate>
            {isEdit && existing.data?.piId && (
              <Alert severity="info">This contract already has a PI ({existing.data.piNo}), so its total quantity is locked.</Alert>
            )}
            <SectionCard title="Contract Information" icon={<HandshakeOutlinedIcon />}>
              <FormGrid columns={4}>
                {restricted ? (
                  <RHFAutocomplete name="contractNo" label="Contract No (assigned to you)" options={(mine.data ?? []).map((m) => m.contractNo)} required />
                ) : (
                  <RHFText name="contractNo" label="Contract No" required />
                )}
                <RHFText name="date" label="Contract Date" type="date" required />
                <RHFText name="status" label="Status" options={CONTRACT_STATUS} required />
                <RHFAutocomplete
                  name="buyer"
                  label="Buyer Name"
                  options={buyerOptions}
                  required
                  helperText={buyerOptions.length === 0 ? 'No buyers yet — add them in Settings' : undefined}
                />
                <ReadOnlyField label="IRC No" value={selectedBuyer?.ircNo || '—'} />
                <ReadOnlyField label="TIN No" value={selectedBuyer?.tinNo || '—'} />
                <ReadOnlyField label="BIN No" value={selectedBuyer?.binNo || '—'} />
                <RHFAutocomplete name="seller" label="Seller Name" options={sellerOptions} onCreate={addSeller} helperText="Not listed? Type the seller name and choose “Add”." required />
                <RHFText name="tolerance" label="Tolerance (%)" type="number" />
                <RHFAutocomplete name="incoterms" label="Incoterms" options={lookups?.incoterms ?? []} required />
              </FormGrid>
            </SectionCard>

            <SectionCard title="Commodity Information" icon={<Inventory2OutlinedIcon />}>
              <FormGrid>
                <RHFText name="commodity" label="Commodity Name" required placeholder="e.g. BULGARIAN WHEAT" slotProps={{ htmlInput: { style: { textTransform: 'uppercase' } } }} />
                <RHFText name="origin" label="Origin" required />
                <FormGrid columns={2}>
                  <RHFText name="totalQty" label="Total Qty" type="number" required disabled={isEdit && !!existing.data?.piId} />
                  <RHFText name="unit" label="Unit" options={UNITS} required />
                </FormGrid>
                <FormGrid columns={2}>
                  <RHFText name="unitPrice" label="Unit Price" type="number" required />
                  <RHFText name="currency" label="Currency" options={lookups?.currencies ?? ['USD']} required />
                </FormGrid>
                <ReadOnlyField label="Total Price" value={fmtMoney(totalPrice, currency)} emphasize />
                <RHFAutocomplete name="country" label="Country" options={withCurrent(lookups?.countries, country)} />
                <RHFAutocomplete name="transportationMethod" label="Transportation Method" options={withCurrent(lookups?.transportationMethods, transportationMethod)} />
                <RHFAutocomplete name="packaging" label="Packaging" options={withCurrent(lookups?.packagingTypes, packaging)} required />
                {isContainerPackaging(packaging) && (
                  <RHFText name="perContainerQty" label="Per Container Qty" type="number" required endAdornment={methods.getValues('unit')} />
                )}
              </FormGrid>
            </SectionCard>

            <SectionCard title="Shipment Period" icon={<LocalShippingOutlinedIcon />}>
              <FormGrid>
                <RHFText name="shipmentFrom" label="Shipment From" type="date" required />
                <RHFText name="shipmentTo" label="Shipment To" type="date" required />
                <Span>
                  <RHFText name="remarks" label="Remarks" multiline minRows={2} />
                </Span>
              </FormGrid>
            </SectionCard>

            <SectionCard title="Sales Contract Document" subtitle="Upload the signed sales contract and any annexures" icon={<AttachFileOutlinedIcon />}>
              <RHFFileUploader name="files" />
            </SectionCard>

            <FormActions submitting={formState.isSubmitting} onCancel={() => navigate(-1)} label={isEdit ? 'Update Contract' : 'Save Contract'} />
          </Stack>
        </FormProvider>
      )}
    </>
  );
}

export function FormActions({ submitting, onCancel, label = 'Save' }) {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      justifyContent="flex-end"
      sx={(t) => ({ position: 'sticky', bottom: 0, py: 2, zIndex: 4, bgcolor: t.palette.background.default, borderTop: `1px solid ${t.palette.divider}` })}
    >
      <Button color="inherit" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" variant="contained" size="large" startIcon={<SaveOutlinedIcon />} disabled={submitting}>
        {submitting ? 'Saving…' : label}
      </Button>
    </Stack>
  );
}
