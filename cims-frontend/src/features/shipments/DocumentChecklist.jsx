import { useRef, useState } from 'react';
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Autocomplete, Box, Button, Chip, FormHelperText, IconButton, LinearProgress, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import AttachFileOutlinedIcon from '@mui/icons-material/AttachFileOutlined';
import CloseIcon from '@mui/icons-material/Close';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import { saveFile, openFile, downloadFile } from '@/services/fileStore';
import { DOC_ACCEPT, MAX_FILE_MB } from '@/utils/constants';

/** Uploaded count = documents with at least one file (including ones no longer in the master list). */
const summary = (master, documents) => {
  const done = new Set((documents || []).filter((d) => d.files?.length).map((d) => d.docType));
  return { uploaded: done.size, total: new Set([...master, ...done]).size };
};

/** Small clickable file chip: click previews; the trailing icon is `onAction` (remove or download). */
function FileChip({ file, icon, actionLabel, onAction }) {
  const { enqueueSnackbar } = useSnackbar();
  const warn = (e) => enqueueSnackbar(e.message, { variant: 'warning' });
  return (
    <Tooltip title={`${file.name} — click to preview`}>
      <Chip
        size="small"
        variant="outlined"
        label={file.name}
        onClick={() => openFile(file).catch(warn)}
        onDelete={() => onAction(file, warn)}
        deleteIcon={<Tooltip title={actionLabel}>{icon}</Tooltip>}
        sx={{ maxWidth: 220, '& .MuiChip-label': { fontSize: 12 } }}
      />
    </Tooltip>
  );
}

/** One checklist row: attach button + file chips, stored as an array of file metadata. */
function AttachCell({ name }) {
  const { control, formState } = useFormContext();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const { enqueueSnackbar } = useSnackbar();
  const err = name.split('.').reduce((acc, k) => acc?.[k], formState.errors);

  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        const value = field.value || [];
        const onFiles = async (list) => {
          const files = [...list];
          const big = files.filter((f) => f.size > MAX_FILE_MB * 1024 * 1024);
          if (big.length) enqueueSnackbar(`Skipped files over ${MAX_FILE_MB} MB: ${big.map((f) => f.name).join(', ')}`, { variant: 'warning' });
          const ok = files.filter((f) => f.size <= MAX_FILE_MB * 1024 * 1024);
          if (!ok.length) return;
          setBusy(true);
          try {
            field.onChange([...value, ...(await Promise.all(ok.map(saveFile)))]);
          } catch (e) {
            enqueueSnackbar(`Upload failed: ${e.message}`, { variant: 'error' });
          } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.value = '';
          }
        };
        return (
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
              <input ref={inputRef} type="file" hidden multiple accept={DOC_ACCEPT} onChange={(e) => onFiles(e.target.files)} />
              <Button size="small" variant="outlined" color={err ? 'error' : 'secondary'} startIcon={<AttachFileOutlinedIcon />} onClick={() => inputRef.current?.click()} sx={{ py: 0.1, whiteSpace: 'nowrap' }}>
                {value.length ? 'Add' : 'Upload'}
              </Button>
              {value.map((f) => (
                <FileChip key={f.id} file={f} icon={<CloseIcon />} actionLabel="Remove" onAction={(x) => field.onChange(value.filter((v) => v.id !== x.id))} />
              ))}
            </Stack>
            {busy && <LinearProgress color="secondary" sx={{ mt: 0.5 }} />}
            {err?.message && <FormHelperText error sx={{ m: 0 }}>{err.message}</FormHelperText>}
          </Box>
        );
      }}
    />
  );
}

/** Shipment form: pick a document from the dropdown, attach its file(s). Anything not added stays "Pending". */
export function DocumentChecklistForm({ master = [] }) {
  const { control } = useFormContext();
  const { fields, append, remove } = useFieldArray({ control, name: 'documents', keyName: 'key' });
  const documents = useWatch({ control, name: 'documents' }) || [];
  const added = new Set(documents.map((d) => d.docType));
  const { uploaded, total } = summary(master, documents);

  return (
    <Stack spacing={1}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        <Autocomplete
          sx={{ width: { xs: '100%', sm: 320 } }}
          size="small"
          options={master.filter((m) => !added.has(m))}
          value={null}
          blurOnSelect
          onChange={(_, v) => v && append({ docType: v, files: [] })}
          noOptionsText="All documents added"
          renderInput={(p) => <TextField {...p} label="Select document" />}
        />
        <Typography variant="caption" color="text.secondary">
          {uploaded} of {total} uploaded · others show as Pending
        </Typography>
      </Stack>

      {fields.map((f, i) => (
        <Stack key={f.key} direction="row" spacing={1} alignItems="flex-start" sx={{ py: 0.5, borderTop: 1, borderColor: 'divider' }}>
          <Typography variant="body2" fontWeight={600} noWrap title={f.docType} sx={{ width: { xs: 120, sm: 230 }, flexShrink: 0, pt: 0.4 }}>
            {f.docType}
          </Typography>
          <AttachCell name={`documents.${i}.files`} />
          <Tooltip title="Remove document">
            <IconButton size="small" color="error" onClick={() => remove(i)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      ))}
    </Stack>
  );
}

/** Shipment details: compact two-column list; Uploaded rows show file chips, the rest show Pending. */
export function DocumentChecklistView({ master = [], documents = [] }) {
  const byType = new Map(documents.map((d) => [d.docType, d]));
  const names = [...master, ...documents.map((d) => d.docType).filter((n) => !master.includes(n))];
  const { uploaded, total } = summary(master, documents);

  return (
    <Stack spacing={1}>
      <Typography variant="caption" color="text.secondary">
        {uploaded} of {total} uploaded · {total - uploaded} pending
      </Typography>
      <Box sx={{ display: 'grid', columnGap: 3, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
        {names.map((name) => {
          const d = byType.get(name);
          const isUp = !!d?.files?.length;
          return (
            <Stack key={name} direction="row" spacing={1} alignItems="center" sx={{ py: 0.5, minHeight: 34, borderBottom: 1, borderColor: 'divider' }}>
              {isUp ? <CheckCircleIcon color="success" sx={{ fontSize: 18 }} /> : <HourglassEmptyIcon color="warning" sx={{ fontSize: 18 }} />}
              <Typography variant="body2" fontWeight={600} noWrap title={name} sx={{ width: 190, flexShrink: 0 }}>
                {name}
              </Typography>
              {isUp ? (
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ minWidth: 0 }}>
                  {d.files.map((f) => (
                    <FileChip key={f.id} file={f} icon={<DownloadOutlinedIcon />} actionLabel="Download" onAction={(x, warn) => downloadFile(x).catch(warn)} />
                  ))}
                </Stack>
              ) : (
                <Typography variant="caption" color="warning.main" fontWeight={650}>
                  Pending
                </Typography>
              )}
            </Stack>
          );
        })}
      </Box>
    </Stack>
  );
}
