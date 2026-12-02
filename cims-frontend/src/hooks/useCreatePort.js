import { useSnackbar } from 'notistack';
import { useAddPort, useLookups } from '@/hooks/useApi';

/** `onCreate` handler for port dropdowns: saves a newly typed port into the shared port list. */
export function useCreatePort() {
  const { data: lookups } = useLookups();
  const addPortMutation = useAddPort();
  const { enqueueSnackbar } = useSnackbar();

  return async (name) => {
    const port = name.trim();
    const ports = lookups?.ports ?? [];
    if (ports.some((p) => p.toLowerCase() === port.toLowerCase())) return;
    try {
      await addPortMutation.mutateAsync(port);
      enqueueSnackbar(`Port "${port}" added to the list`, { variant: 'success' });
    } catch (e) {
      enqueueSnackbar(e.message || 'Could not add port', { variant: 'error' });
      throw e;
    }
  };
}
