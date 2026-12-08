import { useEffect, useState } from 'react';
import {
  Box, Stack, Chip, TextField, Button, Typography, Alert, IconButton, Tooltip,
  Table, TableHead, TableBody, TableRow, TableCell,
} from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import AddIcon from '@mui/icons-material/Add';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { useSnackbar } from 'notistack';
import { useQueryClient } from '@tanstack/react-query';
import PageHeader from '@/components/PageHeader';
import { SectionCard } from '@/components/Common';
import { FormSkeleton } from '@/components/States';
import { useConfirm } from '@/components/ConfirmProvider';
import { useLookups, useUpdateLookups, useRenameLookup } from '@/hooks/useApi';
import { resetDemoData } from '@/services/api';
import { useCan, useIsSystemAdmin } from '@/store/authStore';

const GROUPS = {
  currencies: { key: 'currencies', label: 'Currencies', hint: 'Used for contract price and LC currency' },
  incoterms: { key: 'incoterms', label: 'Incoterms' },
  banks: { key: 'banks', label: 'Banks', hint: 'LC issuing banks' },
  insuranceCompanies: { key: 'insuranceCompanies', label: 'Insurance Company Name', hint: 'Insurance companies for the LC insurance cover note' },
  lcAmendmentReasons: { key: 'lcAmendmentReasons', label: 'LC Amendment reasons', hint: 'Reasons selectable on an LC amendment' },
  ports: { key: 'ports', label: 'Ports', hint: 'Port of loading / discharge' },
  countries: { key: 'countries', label: 'Country', hint: 'Country list' },
  packagingTypes: { key: 'packagingTypes', label: 'Packaging', hint: 'Packaging types' },
  transportationMethods: { key: 'transportationMethods', label: 'Transportation Method', hint: 'Modes of transport' },
  vesselTypes: { key: 'vesselTypes', label: 'Vessel Types' },
  shipmentDocuments: { key: 'shipmentDocuments', label: 'Shipment Documents', hint: 'Document checklist on the shipment form; order here is the order shown' },
  dischargeStatuses: { key: 'dischargeStatuses', label: 'LOI / OBL Statuses', hint: 'Dropdown shown after choosing Discharge Against (LOI or OBL) on the shipment form' },
  vesselStatuses: { key: 'vesselStatuses', label: 'Vessel Statuses', hint: 'Order here is the order shown in dropdowns' },
};

function LookupEditor({ label, hint, values, onChange, onRename, readOnly }) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // original value being edited
  const [error, setError] = useState('');

  const reset = () => {
    setDraft('');
    setEditing(null);
    setError('');
  };

  const submit = async () => {
    const v = draft.trim();
    if (!v) return;
    if (values.some((x) => x !== editing && x.toLowerCase() === v.toLowerCase())) return setError('Already exists');
    if (editing !== null) {
      if (v !== editing && onRename && !(await onRename(editing, v))) return;
      onChange(values.map((x) => (x === editing ? v : x)));
    } else onChange([...values, v]);
    reset();
  };

  return (
    <SectionCard title={label} subtitle={hint}>
      {!readOnly && (
        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
          <TextField
            placeholder={editing !== null ? `Edit ${label.toLowerCase()}…` : `Add ${label.toLowerCase()}…`}
            value={draft}
            error={!!error}
            helperText={error || undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              } else if (e.key === 'Escape') reset();
            }}
          />
          <Button variant="outlined" onClick={submit} startIcon={editing !== null ? <SaveOutlinedIcon /> : <AddIcon />}>
            {editing !== null ? 'Update' : 'Add'}
          </Button>
          {editing !== null && <Button onClick={reset}>Cancel</Button>}
        </Stack>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {values.map((v) => (
          <Chip
            key={v}
            label={v}
            variant={editing === v ? 'filled' : 'outlined'}
            color={editing === v ? 'primary' : 'default'}
            icon={readOnly ? undefined : <EditOutlinedIcon />}
            onClick={
              readOnly
                ? undefined
                : () => {
                    setEditing(v);
                    setDraft(v);
                    setError('');
                  }
            }
            onDelete={
              readOnly
                ? undefined
                : () => {
                    onChange(values.filter((x) => x !== v));
                    if (editing === v) reset();
                  }
            }
          />
        ))}
      </Box>
    </SectionCard>
  );
}

const EMPTY_BUYER = { name: '', ircNo: '', tinNo: '', binNo: '' };

function BuyerEditor({ values, onChange, onRename, readOnly }) {
  const [form, setForm] = useState(EMPTY_BUYER);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const reset = () => {
    setForm(EMPTY_BUYER);
    setEditingId(null);
    setError('');
  };

  const submit = async () => {
    const name = form.name.trim();
    if (!name) return setError('Buyer name is required');
    if (values.some((b) => b.id !== editingId && b.name.toLowerCase() === name.toLowerCase())) {
      return setError('A buyer with this name already exists');
    }
    const clean = { name, ircNo: form.ircNo.trim(), tinNo: form.tinNo.trim(), binNo: form.binNo.trim() };
    if (editingId) {
      const old = values.find((b) => b.id === editingId);
      if (old && old.name !== name && onRename && !(await onRename(old.name, name))) return;
      onChange(values.map((b) => (b.id === editingId ? { ...b, ...clean } : b)));
    }
    else onChange([...values, { id: `b_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...clean }]);
    reset();
  };

  const startEdit = (b) => {
    setForm({ name: b.name, ircNo: b.ircNo || '', tinNo: b.tinNo || '', binNo: b.binNo || '' });
    setEditingId(b.id);
    setError('');
  };

  return (
    <SectionCard title="Buyers" subtitle="Buyer master with registration numbers">
      {!readOnly && (
        <Stack spacing={2} sx={{ mb: 2 }}>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1fr 1fr' } }}>
            <TextField label="Buyer Name" required value={form.name} onChange={set('name')} error={!!error} helperText={error || ' '} />
            <TextField label="IRC No" value={form.ircNo} onChange={set('ircNo')} helperText=" " />
            <TextField label="TIN No" value={form.tinNo} onChange={set('tinNo')} helperText=" " />
            <TextField label="BIN No" value={form.binNo} onChange={set('binNo')} helperText=" " />
          </Box>
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" onClick={submit} startIcon={editingId ? <SaveOutlinedIcon /> : <AddIcon />}>
              {editingId ? 'Update Buyer' : 'Add Buyer'}
            </Button>
            {editingId && <Button onClick={reset}>Cancel</Button>}
          </Stack>
        </Stack>
      )}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Buyer Name</TableCell>
              <TableCell>IRC No</TableCell>
              <TableCell>TIN No</TableCell>
              <TableCell>BIN No</TableCell>
              {!readOnly && <TableCell align="right">Actions</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {values.length === 0 && (
              <TableRow>
                <TableCell colSpan={readOnly ? 4 : 5} align="center" sx={{ color: 'text.secondary' }}>
                  No buyers added yet
                </TableCell>
              </TableRow>
            )}
            {values.map((b) => (
              <TableRow key={b.id} hover>
                <TableCell>{b.name}</TableCell>
                <TableCell>{b.ircNo || '—'}</TableCell>
                <TableCell>{b.tinNo || '—'}</TableCell>
                <TableCell>{b.binNo || '—'}</TableCell>
                {!readOnly && (
                  <TableCell align="right">
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => startEdit(b)}><EditOutlinedIcon fontSize="small" /></IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => {
                          onChange(values.filter((x) => x.id !== b.id));
                          if (editingId === b.id) reset();
                        }}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </SectionCard>
  );
}

function useMasterData() {
  const { data: lookups, isLoading, refetch } = useLookups();
  const saveLookups = useUpdateLookups();
  const renameLookup = useRenameLookup();
  const confirm = useConfirm();
  const canEdit = useCan()('settings', 'edit');
  const { enqueueSnackbar } = useSnackbar();
  const [draft, setDraft] = useState(null);

  useEffect(() => {
    if (lookups) setDraft(lookups);
  }, [lookups]);

  // The user sees a short message (the reason is in the network response) and what is really saved.
  const showFailure = async () => {
    enqueueSnackbar('Save failed. Data not saved.', { variant: 'error' });
    const { data } = await refetch();
    if (data) setDraft(data);
  };

  const save = async () => {
    try {
      await saveLookups.mutateAsync(draft);
      enqueueSnackbar('Settings saved', { variant: 'success' });
    } catch {
      await showFailure();
    }
  };

  // Buyers are persisted immediately so they are available in the contract form without clicking "Save Changes".
  const saveBuyers = async (buyers) => {
    const next = { ...draft, buyers };
    setDraft(next);
    try {
      await saveLookups.mutateAsync(next);
      enqueueSnackbar('Buyers saved', { variant: 'success' });
    } catch {
      await showFailure();
    }
  };

  // Rename a value everywhere it is already used. Resolves true when done (so the editor can update its list).
  const rename = (group) => async (from, to) => {
    const ok = await confirm({
      title: 'Rename value?',
      message: `"${from}" will be renamed to "${to}" in this list and in all existing records (contracts, PIs, LCs, shipments) that use it.`,
      confirmText: 'Rename',
    });
    if (!ok) return false;
    try {
      const { updated } = await renameLookup.mutateAsync({ group, from, to });
      enqueueSnackbar(`Renamed. ${updated} existing record${updated === 1 ? '' : 's'} updated`, { variant: 'success' });
      return true;
    } catch {
      await showFailure();
      return false;
    }
  };

  // Sellers are persisted immediately, like buyers, so they are available in the contract form.
  const saveSellers = async (sellers) => {
    const next = { ...draft, sellers };
    setDraft(next);
    try {
      await saveLookups.mutateAsync(next);
      enqueueSnackbar('Sellers saved', { variant: 'success' });
    } catch {
      await showFailure();
    }
  };

  return { draft, setDraft, isLoading, canEdit, save, saveBuyers, saveSellers, rename };
}

/** A Master Data sub-page: a grid of lookup cards (same look as before) with one Save Changes button. */
function LookupGroupPage({ title, subtitle, groupKeys }) {
  const { draft, setDraft, isLoading, canEdit, save, rename } = useMasterData();
  if (isLoading || !draft) return <FormSkeleton />;

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        breadcrumbs={[{ label: 'Administration' }, { label: 'Master Data' }, { label: title }]}
        actions={
          canEdit && (
            <Button variant="contained" startIcon={<SaveOutlinedIcon />} onClick={save}>
              Save Changes
            </Button>
          )
        }
      />
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        {groupKeys.map((k) => {
          const g = GROUPS[k];
          return <LookupEditor key={g.key} readOnly={!canEdit} label={g.label} hint={g.hint} values={draft[g.key] || []} onRename={rename(g.key)} onChange={(v) => setDraft((d) => ({ ...d, [g.key]: v }))} />;
        })}
      </Box>
    </>
  );
}

export function FinanceBankingPage() {
  return <LookupGroupPage title="Finance & Banking" subtitle="Manage currencies, banks, insurance companies and LC amendment reasons" groupKeys={['currencies', 'banks', 'insuranceCompanies', 'lcAmendmentReasons']} />;
}

export function ShipmentMasterPage() {
  return <LookupGroupPage title="Shipment" subtitle="Manage ports, countries, packaging, transportation, vessel and incoterm lists" groupKeys={['ports', 'countries', 'packagingTypes', 'transportationMethods', 'vesselTypes','vesselStatuses', 'incoterms', 'dischargeStatuses']} />;
}

export function DocumentTypesPage() {
  return <LookupGroupPage title="Document Types" subtitle="Manage shipment documents" groupKeys={['shipmentDocuments']} />;
}

export function OrganizationsPage() {
  const { draft, isLoading, canEdit, saveBuyers, saveSellers, rename } = useMasterData();
  if (isLoading || !draft) return <FormSkeleton />;

  return (
    <>
      <PageHeader
        title="Organizations"
        subtitle="Manage buyers and sellers"
        breadcrumbs={[{ label: 'Administration' }, { label: 'Master Data' }, { label: 'Organizations' }]}
      />
      <Stack spacing={3}>
        <BuyerEditor readOnly={!canEdit} values={draft.buyers || []} onRename={rename('buyers')} onChange={saveBuyers} />
        <LookupEditor
          readOnly={!canEdit}
          label="Sellers"
          hint="Seller names used on the contract form"
          values={draft.sellers || []}
          onRename={rename('sellers')}
          onChange={saveSellers}
        />
      </Stack>
    </>
  );
}

export function DemoDataPage() {
  const { enqueueSnackbar } = useSnackbar();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const isSystemAdmin = useIsSystemAdmin();

  const reset = async () => {
    const ok = await confirm({
      title: 'Reset demo data?',
      message: 'This deletes ALL contracts, PIs, LCs, shipments, users and uploaded files stored in this browser, and restores the sample dataset.',
      confirmText: 'Reset everything',
      danger: true,
    });
    if (!ok) return;
    await resetDemoData();
    qc.invalidateQueries();
    enqueueSnackbar('Demo data restored', { variant: 'success' });
  };

  if (!isSystemAdmin) return <Alert severity="warning">Only the System Administrator can access this page.</Alert>;

  return (
    <>
      <PageHeader title="Demo Data" subtitle="Restore the sample dataset" breadcrumbs={[{ label: 'Administration' }, { label: 'Master Data' }, { label: 'Demo Data' }]} />
      <SectionCard title="Demo Data">
        <Stack spacing={2} alignItems="flex-start">
          <Alert severity="warning" variant="outlined">
            The frontend currently stores data in this browser only. Use this to restore the sample dataset.
          </Alert>
          <Typography variant="body2" color="text.secondary">
            Sample: Bulgarian Wheat 55,000 MT (7 SPIs, 7 LCs, MV OCEAN PRIDE), Canadian Yellow Peas (2 of 3 LCs), Brazilian Soybean (no PI).
          </Typography>
          <Button color="error" variant="outlined" startIcon={<RestartAltIcon />} onClick={reset}>
            Reset demo data
          </Button>
        </Stack>
      </SectionCard>
    </>
  );
}
