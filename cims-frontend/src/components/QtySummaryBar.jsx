import { Box, Stack, Typography, LinearProgress, alpha } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded';
import { fmtQty } from '@/utils/format';

/** Sticky bar comparing contract qty vs. allocated qty (Σ SPI qty). */
export default function QtySummaryBar({ contractQty, allocated, unit, tolerancePct = 0, ok, label = 'SPI total' }) {
  const remaining = (Number(contractQty) || 0) - (Number(allocated) || 0);
  const pct = contractQty ? Math.min(100, (allocated / contractQty) * 100) : 0;
  const tol = Number(tolerancePct) || 0;
  const maxQty = (Number(contractQty) || 0) * (1 + tol / 100);
  const remainingMax = maxQty - (Number(allocated) || 0);
  const color = !ok ? 'error' : remaining > 0 ? 'info' : 'success';
  const title = !ok ? 'Quantity exceeded' : remaining > 0 ? 'Quantity remaining' : remaining < 0 ? 'Within tolerance' : 'Quantities match';

  return (
    <Box
      sx={(t) => ({
        position: 'sticky',
        top: 72,
        zIndex: 5,
        p: 2,
        borderRadius: 2.5,
        border: `1px solid ${alpha(t.palette[color].main, 0.35)}`,
        bgcolor: t.palette.mode === 'dark' ? alpha(t.palette[color].main, 0.12) : alpha(t.palette[color].main, 0.06),
        backdropFilter: 'blur(6px)',
      })}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 4 }} alignItems={{ sm: 'center' }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ color: `${color}.main` }}>
          {ok ? <CheckCircleRoundedIcon /> : <ErrorRoundedIcon />}
          <Typography fontWeight={700}>{title}</Typography>
        </Stack>
        <Metric label="Contract qty" value={fmtQty(contractQty, unit)} />
        <Metric label={label} value={fmtQty(allocated, unit)} />
        <Metric label="Remaining" value={fmtQty(remaining, unit)} color={`${color}.main`} />
        {tol > 0 && (
          <>
            <Metric label="Tolerance" value={`±${tol}%`} />
            <Metric label="Max qty (with tolerance)" value={fmtQty(maxQty, unit)} />
            <Metric label="Remaining to max" value={fmtQty(Math.max(0, remainingMax), unit)} color={remainingMax < 0 ? 'error.main' : undefined} />
          </>
        )}
      </Stack>
      <LinearProgress variant="determinate" value={pct} color={color} sx={{ mt: 1.5, height: 6, borderRadius: 3 }} />
    </Box>
  );
}

function Metric({ label, value, color }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography fontWeight={700} sx={{ color }}>
        {value}
      </Typography>
    </Box>
  );
}
