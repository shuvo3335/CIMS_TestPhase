import { useEffect, useState } from 'react';
import {
  Box, Stack, Chip, TextField, Button, IconButton, Tooltip, Checkbox, FormControlLabel,
  Table, TableHead, TableBody, TableRow, TableCell,
} from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import AddIcon from '@mui/icons-material/Add';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import { useSnackbar } from 'notistack';
import PageHeader from '@/components/PageHeader';
import { SectionCard } from '@/components/Common';
import { FormSkeleton } from '@/components/States';
import { useConfirm } from '@/components/ConfirmProvider';
import { useLookups, useUpdateLookups, useRenameLookup } from '@/hooks/useApi';
import { useCan } from '@/store/authStore';

const GROUPS = {
  currencies: { key: 'currencies', maxLength: 5, label: 'Currencies', hint: 'Used for contract price and LC currency' },
  incoterms: { key: 'incoterms', maxLength: 10, label: 'Incoterms' },
  banks: { key: 'banks', label: 'Banks', hint: 'Issuing and advising banks on an LC' },
  discountingBanks: { key: 'discountingBanks', label: 'Discounting Banks', hint: 'Discounting banks of UPAS LCs' },
  insuranceCompanies: { key: 'insuranceCompanies', maxLength: 120, label: 'Insurance Company Name', hint: 'Insurance companies for the LC insurance cover note' },
  lcAmendmentReasons: { key: 'lcAmendmentReasons', label: 'LC Amendment reasons', hint: 'Reasons selectable on an LC amendment' },
  ports: { key: 'ports', label: 'Ports', hint: 'Port of loading / discharge' },
  countries: { key: 'countries', label: 'Country', hint: 'Country list' },
  packagingTypes: {
    key: 'packagingTypes',
    label: 'Packaging',
    hint: 'Packaging types',
    flag: { key: 'containerPackaging', label: 'Needs per container qty' },
  },
  transportationMethods: { key: 'transportationMethods', label: 'Transportation Method', hint: 'Modes of transport' },
  vesselTypes: { key: 'vesselTypes', label: 'Vessel Types' },
  shipmentDocuments: { key: 'shipmentDocuments', label: 'Shipment Documents', hint: 'Document checklist on the shipment form; order here is the order shown' },
  dischargeStatuses: { key: 'dischargeStatuses', label: 'LOI / OBL Statuses', hint: 'Dropdown shown after choosing Discharge Against (LOI or OBL) on the shipment form' },
  vesselStatuses: { key: 'vesselStatuses', label: 'Vessel Statuses', hint: 'Order here is the order shown in dropdowns' },
};

/** `flag` ({ label, values, onChange }) adds a tick box; its values are the ticked names. */
function LookupEditor({ label, hint, values, onChange, onRename, can, maxLength = 200, flag }) {
  const [ticked, setTicked] = useState(false);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // original value being edited
  const [error, setError] = useState('');

  const reset = () => {
    setDraft('');
    setEditing(null);
    setError('');
    setTicked(false);
  };

  // The form adds (create) or updates (edit): it shows only for what the user may do.
  const showForm = can.create || (can.edit && editing !== null);

  const submit = async () => {
    const v = draft.trim();
    if (!v) return;
    if (editing === null ? !can.create : !can.edit) return;
    if (values.some((x) => x !== editing && x.toLowerCase() === v.toLowerCase())) return setError('Already exists');
    if (editing !== null) {
      if (v !== editing && onRename && !(await onRename(editing, v))) return;
      onChange(values.map((x) => (x === editing ? v : x)));
    } else onChange([...values, v]);
    if (flag) {
      const others = flag.values.filter((x) => x !== editing && x !== v);
      flag.onChange(ticked ? [...others, v] : others);
    }
    reset();
  };

  return (
    <SectionCard title={label} subtitle={hint}>
      {showForm && (
        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
          <TextField
            placeholder={editing !== null ? `Edit ${label.toLowerCase()}…` : `Add ${label.toLowerCase()}…`}
            value={draft}
            error={!!error}
            helperText={error || undefined}
            slotProps={{ htmlInput: { maxLength } }}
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
      {showForm && flag && (
        <FormControlLabel
          sx={{ mt: -1, mb: 1 }}
          control={<Checkbox size="small" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />}
          label={flag.label}
        />
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {values.map((v) => (
          <Chip
            key={v}
            label={flag?.values.includes(v) ? `${v} · ${flag.label.toLowerCase()}` : v}
            variant={editing === v ? 'filled' : 'outlined'}
            color={editing === v ? 'primary' : 'default'}
            icon={can.edit ? <EditOutlinedIcon /> : undefined}
            onClick={
              !can.edit
                ? undefined
                : () => {
                    setEditing(v);
                    setDraft(v);
                    setError('');
                    setTicked(!!flag?.values.includes(v));
                  }
            }
            onDelete={
              !can.delete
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

function BuyerEditor({ values, onChange, onRename, can }) {
  const [form, setForm] = useState(EMPTY_BUYER);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const reset = () => {
    setForm(EMPTY_BUYER);
    setEditingId(null);
    setError('');
  };

  const showForm = can.create || (can.edit && !!editingId);
  const showActions = can.edit || can.delete;

  const submit = async () => {
    if (editingId ? !can.edit : !can.create) return;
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
      {showForm && (
        <Stack spacing={2} sx={{ mb: 2 }}>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1fr 1fr' } }}>
            <TextField label="Buyer Name" required slotProps={{ htmlInput: { maxLength: 200 } }} value={form.name} onChange={set('name')} error={!!error} helperText={error || ' '} />
            <TextField label="IRC No" slotProps={{ htmlInput: { maxLength: 50 } }} value={form.ircNo} onChange={set('ircNo')} helperText=" " />
            <TextField label="TIN No" slotProps={{ htmlInput: { maxLength: 50 } }} value={form.tinNo} onChange={set('tinNo')} helperText=" " />
            <TextField label="BIN No" slotProps={{ htmlInput: { maxLength: 50 } }} value={form.binNo} onChange={set('binNo')} helperText=" " />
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
              {showActions && <TableCell align="right">Actions</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {values.length === 0 && (
              <TableRow>
                <TableCell colSpan={showActions ? 5 : 4} align="center" sx={{ color: 'text.secondary' }}>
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
                {showActions && (
                  <TableCell align="right">
                    {can.edit && (
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => startEdit(b)}><EditOutlinedIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    )}
                    {can.delete && (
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
                    )}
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
  const allowed = useCan();
  // Create, edit and delete are separate permissions (view alone only reads).
  const can = {
    create: allowed('settings', 'create'),
    edit: allowed('settings', 'edit'),
    delete: allowed('settings', 'delete'),
  };
  const { enqueueSnackbar } = useSnackbar();
  const [draft, setDraft] = useState(null);

  useEffect(() => {
    if (lookups) setDraft(lookups);
  }, [lookups]);

  // The user sees a short message (the reason is in the network response) and what is really saved.
  // Values that a contract uses are named in a warning.
  const showFailure = async (error) => {
    if (error?.inUse) error.inUse.forEach((message) => enqueueSnackbar(message, { variant: 'warning' }));
    else enqueueSnackbar('Save failed. Data not saved.', { variant: 'error' });
    const { data } = await refetch();
    if (data) setDraft(data);
  };

  const save = async () => {
    try {
      await saveLookups.mutateAsync(draft);
      enqueueSnackbar('Settings saved', { variant: 'success' });
    } catch (error) {
      await showFailure(error);
    }
  };

  // Buyers are persisted immediately so they are available in the contract form without clicking "Save Changes".
  const saveBuyers = async (buyers) => {
    const next = { ...draft, buyers };
    setDraft(next);
    try {
      await saveLookups.mutateAsync(next);
      enqueueSnackbar('Buyers saved', { variant: 'success' });
    } catch (error) {
      await showFailure(error);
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
      await renameLookup.mutateAsync({ group, from, to });
      enqueueSnackbar('Renamed', { variant: 'success' });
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
    } catch (error) {
      await showFailure(error);
    }
  };

  return { draft, setDraft, isLoading, can, save, saveBuyers, saveSellers, rename };
}

/** A Master Data sub-page: a grid of lookup cards (same look as before) with one Save Changes button. */
function LookupGroupPage({ title, subtitle, groupKeys }) {
  const { draft, setDraft, isLoading, can, save, rename } = useMasterData();
  if (isLoading || !draft) return <FormSkeleton />;

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        breadcrumbs={[{ label: 'Administration' }, { label: 'Master Data' }, { label: title }]}
        actions={
          (can.create || can.edit || can.delete) && (
            <Button variant="contained" startIcon={<SaveOutlinedIcon />} onClick={save}>
              Save Changes
            </Button>
          )
        }
      />
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        {groupKeys.map((k) => {
          const g = GROUPS[k];
          const set = (key) => (v) => setDraft((d) => ({ ...d, [key]: v }));
          const flag = g.flag && { label: g.flag.label, values: draft[g.flag.key] || [], onChange: set(g.flag.key) };
          return <LookupEditor key={g.key} can={can} label={g.label} hint={g.hint} maxLength={g.maxLength} flag={flag} values={draft[g.key] || []} onRename={rename(g.key)} onChange={set(g.key)} />;
        })}
      </Box>
    </>
  );
}

export function FinanceBankingPage() {
  return <LookupGroupPage title="Finance & Banking" subtitle="Manage currencies, banks, discounting banks, insurance companies and LC amendment reasons" groupKeys={['discountingBanks', 'banks', 'currencies', 'insuranceCompanies', 'lcAmendmentReasons']} />;
}

export function ShipmentMasterPage() {
  return <LookupGroupPage title="Shipment" subtitle="Manage ports, countries, packaging, transportation, vessel and incoterm lists" groupKeys={['ports', 'countries', 'packagingTypes', 'transportationMethods', 'vesselTypes','vesselStatuses', 'incoterms', 'dischargeStatuses']} />;
}

export function DocumentTypesPage() {
  return <LookupGroupPage title="Document Types" subtitle="Manage shipment documents" groupKeys={['shipmentDocuments']} />;
}

export function OrganizationsPage() {
  const { draft, isLoading, can, saveBuyers, saveSellers, rename } = useMasterData();
  if (isLoading || !draft) return <FormSkeleton />;

  return (
    <>
      <PageHeader
        title="Organizations"
        subtitle="Manage buyers and sellers"
        breadcrumbs={[{ label: 'Administration' }, { label: 'Master Data' }, { label: 'Organizations' }]}
      />
      <Stack spacing={3}>
        <BuyerEditor can={can} values={draft.buyers || []} onRename={rename('buyers')} onChange={saveBuyers} />
        <LookupEditor
          can={can}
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
