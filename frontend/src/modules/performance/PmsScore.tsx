import { Box, ButtonBase, Typography } from '@mui/material';

/** Colour for a 1–10 score: red (low) → amber → teal → green (high). */
function scoreColor(value: number) {
  if (!value) return 'var(--gn-text-3)';
  if (value <= 4) return '#e11d48';
  if (value <= 6) return '#f59e0b';
  if (value <= 8) return '#0a8aa3';
  return '#10b981';
}

/** Ten numbered pills; click to pick a score, click the same score again to clear it. */
export function ScorePicker({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <Box sx={{ display: 'flex', gap: 0.4, flexWrap: 'wrap' }} role="radiogroup">
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
        const on = n <= value;
        const color = scoreColor(value);
        return (
          <ButtonBase key={n} disabled={disabled} role="radio" aria-checked={n === value} aria-label={`${n} out of 10`}
            onClick={() => onChange(n === value ? 0 : n)}
            sx={{ width: 26, height: 26, borderRadius: '8px', fontSize: 12, fontWeight: 800, transition: 'all .15s',
              color: on ? '#fff' : 'var(--gn-text-3)', bgcolor: on ? color : 'var(--gn-surface-2)', border: '1px solid', borderColor: on ? color : 'var(--gn-border)',
              '&:hover': { transform: disabled ? 'none' : 'translateY(-1px)', borderColor: color } }}>
            {n}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/** Read-only score: "8/10" with a small bar. */
export function ScoreBadge({ value, label }: { value?: number | null; label?: string }) {
  const v = Number(value) || 0;
  const color = scoreColor(v);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, minWidth: 92 }}>
      {label && <Typography sx={{ fontSize: 11, color: 'var(--gn-text-3)', fontWeight: 700 }}>{label}</Typography>}
      <Box sx={{ flex: 1, height: 6, borderRadius: 6, bgcolor: 'var(--gn-surface-2)', overflow: 'hidden', minWidth: 40 }}>
        <Box sx={{ width: `${v * 10}%`, height: '100%', bgcolor: color, borderRadius: 6 }} />
      </Box>
      <Typography sx={{ fontSize: 12.5, fontWeight: 800, color, minWidth: 30, textAlign: 'right' }}>{v ? `${v % 1 ? v.toFixed(1) : v}/10` : '—'}</Typography>
    </Box>
  );
}
