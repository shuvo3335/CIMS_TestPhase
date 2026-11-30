import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { EmptyState } from '@/components/States';

/** Shown instead of a create/edit form when the contract is not assigned to the signed-in user. */
export default function NotAssigned({ what = 'record' }) {
  return (
    <EmptyState
      icon={<LockOutlinedIcon />}
      title="Contract not assigned to you"
      message={`Only the user this contract is assigned to, or an Admin, can create, edit or delete its ${what}. You can still view it.`}
    />
  );
}
