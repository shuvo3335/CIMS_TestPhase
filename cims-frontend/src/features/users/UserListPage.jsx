import { useMemo, useState } from 'react';
import { Button } from '@mui/material';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import AssignmentIndOutlinedIcon from '@mui/icons-material/AssignmentIndOutlined';
import PageHeader from '@/components/PageHeader';
import DataGrid, { dateCol } from '@/components/DataGrid';
import { StatusChip } from '@/components/Common';
import { userHooks } from '@/hooks/useApi';
import { useAuthStore } from '@/store/authStore';
import { ROLE_LABELS, ROLES } from '@/utils/constants';
import AssignContractDialog from '@/features/assignments/AssignContractDialog';
import UserFormDialog from './UserFormDialog';
import PermissionsDialog from './PermissionsDialog';

export default function UserListPage() {
  const { data = [], isLoading } = userHooks.useList();
  const remove = userHooks.useRemove();
  const me = useAuthStore((s) => s.user);
  const [editing, setEditing] = useState(null); // null = closed, {} = new, user = edit
  const [permUser, setPermUser] = useState(null);
  const [assignUser, setAssignUser] = useState(null);
  const isSysAdmin = me?.role === ROLES.SYSTEM_ADMIN; // Admins only get the Assign Contract action here

  const columns = useMemo(
    () => [
      { field: 'name', headerName: 'Name', minWidth: 180 },
      { field: 'userId', headerName: 'User ID', minWidth: 140 },
      ...(isSysAdmin ? [{ field: 'password', headerName: 'Password', minWidth: 140, valueFormatter: (p) => p.value || '—' }] : []),
      { field: 'role', headerName: 'Role', minWidth: 190, cellRenderer: (p) => <StatusChip value={p.value} label={ROLE_LABELS[p.value] ?? p.value} /> },
      {
        field: 'active',
        headerName: 'Status',
        maxWidth: 140,
        valueGetter: (p) => (p.data.active ? 'Active' : 'Disabled'),
        cellRenderer: (p) => <StatusChip value={p.value} color={p.value === 'Active' ? 'success' : 'default'} />,
      },
      ...(isSysAdmin ? [{
        headerName: 'Permissions',
        colId: 'permissions',
        minWidth: 170,
        sortable: false,
        filter: false,
        cellRenderer: (p) =>
          p.data.role === 'SYSTEM_ADMIN' ? (
            'Full access'
          ) : (
            <Button size="small" variant="outlined" onClick={(e) => { e.stopPropagation(); setPermUser(p.data); }}>
              Permissions
            </Button>
          ),
      }] : []),
      {
        headerName: 'Contracts',
        colId: 'contracts',
        minWidth: 190,
        sortable: false,
        filter: false,
        cellRenderer: (p) => (
          <Button size="small" variant="outlined" color="secondary" startIcon={<AssignmentIndOutlinedIcon />} disabled={!p.data.active} onClick={(e) => { e.stopPropagation(); setAssignUser(p.data); }}>
            Assign Contract{p.data.activeContracts ? ` (${p.data.activeContracts})` : ''}
          </Button>
        ),
      },
      dateCol('createdAt', 'Created'),
    ],
    [isSysAdmin],
  );

  return (
    <>
      <PageHeader
        title="User Management"
        subtitle={isSysAdmin ? 'Only the System Administrator can add users. There is no self sign-up.' : 'Assign contracts to users. Only the assigned user can create, edit or delete a contract.'}
        breadcrumbs={[{ label: 'Administration' }, { label: 'Users' }]}
        actions={
          isSysAdmin && (
            <Button variant="contained" startIcon={<PersonAddAlt1OutlinedIcon />} onClick={() => setEditing({})}>
              Add User
            </Button>
          )
        }
      />
      <DataGrid
        rowData={data}
        loading={isLoading}
        columnDefs={columns}
        exportFileName="users"
        onEdit={isSysAdmin ? (row) => setEditing(row) : undefined}
        onDelete={isSysAdmin ? (row) => remove.mutateAsync({ id: row.id, currentUserId: me?.id }) : undefined}
        deleteMessage={(row) => `User "${row.name}" (${row.userId}) will no longer be able to sign in. Their assigned contracts become admin-only.`}
      />
      {assignUser && <AssignContractDialog user={assignUser} onClose={() => setAssignUser(null)} />}
      {permUser && <PermissionsDialog user={permUser} onClose={() => setPermUser(null)} />}
      {editing && <UserFormDialog user={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </>
  );
}
