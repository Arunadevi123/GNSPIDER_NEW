import { Box } from '@mui/material';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'violet';

export function toneOf(text: string): Tone {
  const t = text.trim().toLowerCase();
  if (/\b(rejected|declined|cancel\w*|absent|failed|overdue|inactive|lop|critical|high)\b/.test(t)) return 'danger';
  if (/\b(pending|in progress|open|on hold|awaiting|under review|scheduled|draft|submitted|medium|requested)\b/.test(t)) return 'warning';
  if (/\b(approved|active|completed?|present|resolved|closed|done|success|selected|paid|available)\b/.test(t)) return 'success';
  if (/\b(new|low|info)\b/.test(t)) return 'info';
  return 'neutral';
}

const COLORS: Record<Tone, string> = {
  success: 'var(--gn-success)', warning: 'var(--gn-warning)', danger: 'var(--gn-danger)', info: 'var(--gn-info)', neutral: 'var(--gn-text-3)', violet: 'var(--gn-violet)',
};

/** Pill with a dot, coloured by meaning (Approved = green, Pending = amber…). */
export default function StatusChip({ label, tone }: { label: string; tone?: Tone }) {
  if (!label || label === '-' || label === '—') return <Box component="span" sx={{ color: 'var(--gn-text-muted)' }}>—</Box>;
  const color = COLORS[tone ?? toneOf(label)];
  return (
    <Box component="span" sx={{
      display: 'inline-flex', alignItems: 'center', gap: 0.7, px: 1.1, py: 0.35, borderRadius: '99px', whiteSpace: 'nowrap',
      fontSize: 12, fontWeight: 750, color, bgcolor: `color-mix(in srgb, ${color} 13%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 25%, transparent)`,
    }}>
      <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color }} />
      {label}
    </Box>
  );
}

/** Small avatar with initials coloured from the name. */
export function NameCell({ name, sub }: { name: string; sub?: string }) {
  const palette = ['var(--gn-t1)', 'var(--gn-t2)', 'var(--gn-t3)', 'var(--gn-t4)', 'var(--gn-t5)', 'var(--gn-t6)'];
  const hash = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
  const color = palette[hash % palette.length];
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
      <Box sx={{ width: 32, height: 32, flexShrink: 0, borderRadius: '10px', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800, color: '#fff', background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 60%, #0d1022))` }}>{initials}</Box>
      <Box sx={{ minWidth: 0 }}>
        <Box sx={{ fontWeight: 700, color: 'var(--gn-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</Box>
        {sub && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)', whiteSpace: 'nowrap' }}>{sub}</Box>}
      </Box>
    </Box>
  );
}
