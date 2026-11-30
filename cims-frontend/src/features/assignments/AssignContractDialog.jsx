import { useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Stack, Typography, Autocomplete, TextField, FormControlLabel, Checkbox,
  Table, TableHead, TableRow, TableCell, TableBody, Chip, IconButton, Tooltip, Divider, Alert,
} from '@mui/material';
import LinkOffOutlinedIcon from '@mui/icons-material/LinkOffOutlined';
import { assignmentHooks } from '@/hooks/useApi';
import { useSubmit } from '@/hooks/useSubmit';
import { useConfirm } from '@/components/ConfirmProvider';
import { fmtDateTime } from './format';

const stateOf = (a) => (!a.created ? { label: 'Contract not created yet', color: 'info' } : a.pending ? { label: 'Pending', color: 'warning' } : { label: 'Completed', color: 'success' });

/** Admin tool (opened from the Users list): assign, transfer or release contracts for one user. */
export default function AssignContractDialog({ user, onClose }) {
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [picked, setPicked] = useState(null);
  const [newNo, setNewNo] = useState('');
  const { data: assignable = [], isLoading: loadingList } = assignmentHooks.useAssignable(includeCompleted);
  const { data: current = [], isLoading: loadingCurrent } = assignmentHooks.useForUser(user.id);
  const assign = assignmentHooks.useAssign();
  const release = assignmentHooks.useRelease();
  const submit = useSubmit();
  const confirm = useConfirm();

  const options = assignable.filter((c) => c.assignedTo !== user.id); // already theirs → not offered again
  const isTransfer = !!picked?.assignedTo;

  const assignExisting = async () => {
    if (isTransfer) {
      const ok = await confirm({
        title: 'Transfer contract?',
        message: `${picked.contractNo} is currently assigned to ${picked.assignedToName}. It will be transferred to ${user.name}.`,
        confirmText: 'Transfer',
      });
      if (!ok) return;
    }
    submit(() => assign.mutateAsync({ userId: user.id, contractId: picked.id }), {
      success: isTransfer ? 'Contract transferred' : 'Contract assigned',
      onSuccess: () => setPicked(null),
    });
  };

  const assignNew = () =>
    submit(() => assign.mutateAsync({ userId: user.id, contractNo: newNo }), {
      success: 'New contract no assigned',
      onSuccess: () => setNewNo(''),
    });

  const doRelease = async (a) => {
    const ok = await confirm({
      title: 'Release contract?',
      message: `${a.contractNo} will be unassigned from ${user.name} and become admin-only until it is assigned again.`,
      confirmText: 'Release',
      danger: true,
    });
    if (ok) submit(() => release.mutateAsync(a.id), { success: 'Contract released' });
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Assign Contracts: {user.name}</DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ pt: 1 }}>
          <Alert severity="info" icon={false}>
            {user.name} can create, edit and delete only the contracts assigned here (sales contract → PI → LC → shipment). Everyone can still view all contracts and reports.
          </Alert>

          <Stack spacing={1}>
            <Typography variant="subtitle2">Existing contract</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
              <Autocomplete
                sx={{ flex: 1 }}
                size="small"
                loading={loadingList}
                options={options}
                value={picked}
                onChange={(_, v) => setPicked(v)}
                getOptionLabel={(o) => o.contractNo}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                noOptionsText={includeCompleted ? 'No contracts' : 'No pending contracts'}
                renderOption={(props, o) => (
                  <li {...props} key={o.id}>
                    <Stack>
                      <Typography variant="body2">{o.contractNo}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {o.pending ? 'Pending' : 'Completed'} · {o.assignedToName ? `with ${o.assignedToName}` : 'Unassigned'}
                      </Typography>
                    </Stack>
                  </li>
                )}
                renderInput={(params) => <TextField {...params} label="Select contract no" />}
              />
              <Button variant="contained" disabled={!picked || assign.isPending} onClick={assignExisting}>
                {isTransfer ? 'Transfer' : 'Assign'}
              </Button>
            </Stack>
            <FormControlLabel
              control={<Checkbox size="small" checked={includeCompleted} onChange={(e) => { setIncludeCompleted(e.target.checked); setPicked(null); }} />}
              label="Include completed contracts"
              slotProps={{ typography: { variant: 'body2' } }}
            />
          </Stack>

          <Stack spacing={1}>
            <Typography variant="subtitle2">New contract no</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
              <TextField sx={{ flex: 1 }} size="small" label="Type the new contract no" value={newNo} onChange={(e) => setNewNo(e.target.value)} />
              <Button variant="contained" color="secondary" disabled={!newNo.trim() || assign.isPending} onClick={assignNew}>
                Assign
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              The user will pick this no from the dropdown on the New Sales Contract page.
            </Typography>
          </Stack>

          <Divider />
          <Stack spacing={1}>
            <Typography variant="subtitle2">Currently assigned ({current.length})</Typography>
            {loadingCurrent ? (
              <Typography variant="body2" color="text.secondary">Loading…</Typography>
            ) : current.length === 0 ? (
              <Typography variant="body2" color="text.secondary">No contract assigned to this user.</Typography>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Contract No</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Assigned</TableCell>
                    <TableCell>By</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {current.map((a) => {
                    const st = stateOf(a);
                    return (
                      <TableRow key={a.id}>
                        <TableCell>{a.contractNo}</TableCell>
                        <TableCell><Chip size="small" variant="outlined" color={st.color} label={st.label} /></TableCell>
                        <TableCell>{fmtDateTime(a.assignedAt)}</TableCell>
                        <TableCell>{a.assignedByName}</TableCell>
                        <TableCell align="right">
                          <Tooltip title="Release (unassign)">
                            <IconButton size="small" color="error" onClick={() => doRelease(a)}><LinkOffOutlinedIcon fontSize="small" /></IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} color="inherit">Close</Button>
      </DialogActions>
    </Dialog>
  );
}
