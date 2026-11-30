import { useState } from 'react';
import {
  Button, Stack, Table, TableHead, TableRow, TableCell, TableBody, Typography, Dialog, DialogTitle, DialogContent, DialogActions, Autocomplete, TextField,
} from '@mui/material';
import SwapHorizOutlinedIcon from '@mui/icons-material/SwapHorizOutlined';
import { SectionCard, DetailGrid } from '@/components/Common';
import { assignmentHooks, userHooks } from '@/hooks/useApi';
import { useSubmit } from '@/hooks/useSubmit';
import { useAuthStore } from '@/store/authStore';
import { ROLES } from '@/utils/constants';
import { fmtDateTime, ACTION_LABELS } from './format';

function TransferDialog({ contract, onClose }) {
  const { data: users = [] } = userHooks.useList();
  const assign = assignmentHooks.useAssign();
  const submit = useSubmit();
  const [target, setTarget] = useState(null);
  const options = users.filter((u) => u.active && u.id !== contract.assignedTo);

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{contract.assignedTo ? 'Transfer' : 'Assign'} {contract.contractNo}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {contract.assignedTo ? `Currently assigned to ${contract.assignedToName}.` : 'This contract is unassigned (admin-only).'}
        </Typography>
        <Autocomplete size="small" options={options} value={target} onChange={(_, v) => setTarget(v)} getOptionLabel={(u) => `${u.name} (${u.userId})`} renderInput={(p) => <TextField {...p} label="Select user" />} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!target || assign.isPending}
          onClick={() => submit(() => assign.mutateAsync({ userId: target.id, contractId: contract.id }), { success: 'Contract assigned', onSuccess: onClose })}
        >
          {contract.assignedTo ? 'Transfer' : 'Assign'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Contract details block: who owns the contract, last transfer, and the full assignment trail. */
export default function ContractOwnership({ contract }) {
  const role = useAuthStore((s) => s.user?.role);
  const isAdmin = role === ROLES.SYSTEM_ADMIN || role === ROLES.ADMIN;
  const { data: history = [] } = assignmentHooks.useHistory({ contractId: contract.id, contractNo: contract.contractNo });
  const [open, setOpen] = useState(false);

  return (
    <>
      <SectionCard
        title="Assignment"
        subtitle="Only the assigned user and admins can create, edit or delete this contract and its PI, LC and shipment"
        action={isAdmin && <Button size="small" variant="outlined" startIcon={<SwapHorizOutlinedIcon />} onClick={() => setOpen(true)}>{contract.assignedTo ? 'Transfer' : 'Assign'}</Button>}
      >
        <DetailGrid
          items={[
            { label: 'Assigned To', value: contract.assignedToName || 'Unassigned (admin only)', emphasize: true },
            { label: 'Transferred To', value: contract.transferredToName || '—' },
            { label: 'Assigned On', value: contract.assignedAt ? fmtDateTime(contract.assignedAt) : '—' },
          ]}
        />
        {history.length > 0 && (
          <Stack spacing={1} sx={{ mt: 2 }}>
            <Typography variant="subtitle2">Assignment history</Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell>Action</TableCell>
                  <TableCell>From</TableCell>
                  <TableCell>To</TableCell>
                  <TableCell>By</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {history.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>{fmtDateTime(h.doneAt)}</TableCell>
                    <TableCell>{ACTION_LABELS[h.action] ?? h.action}</TableCell>
                    <TableCell>{h.fromUserName || '—'}</TableCell>
                    <TableCell>{h.toUserName || '—'}</TableCell>
                    <TableCell>{h.doneByName}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Stack>
        )}
      </SectionCard>
      {open && <TransferDialog contract={contract} onClose={() => setOpen(false)} />}
    </>
  );
}
