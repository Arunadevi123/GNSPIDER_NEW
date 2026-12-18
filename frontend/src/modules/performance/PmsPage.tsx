import { useMemo, useState } from 'react';
import { Alert, Box, Button, MenuItem, TextField, Typography } from '@mui/material';
import { CheckCheck, CircleCheck, Hourglass, Plus, RefreshCw, Target, UserRoundCog, type LucideIcon } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import FormDialog from '../../components/ui/FormDialog';
import { useLegacyModule } from '../../hooks/useLegacyModule';

const stages: { label: string; text: string; icon: LucideIcon; tone: string }[] = [
  { label: 'Initiated by HR', text: 'HR opens the appraisal cycle', icon: UserRoundCog, tone: 'var(--gn-t1)' },
  { label: 'Submitted by Employee', text: 'You rate yourself and add highlights', icon: Hourglass, tone: '#f59e0b' },
  { label: 'Reviewed by Manager', text: 'Your manager reviews and rates', icon: CircleCheck, tone: '#06b6d4' },
  { label: 'PMS Done', text: 'Final rating is published', icon: CheckCheck, tone: '#10b981' },
];

export default function PmsPage() {
  const { rows, loading, error } = useLegacyModule<Record<string, unknown>>('performance');
  const [cycle, setCycle] = useState('');
  const [year, setYear] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const visibleRows = useMemo(() => rows.filter((row) => (!cycle || String(row.appraisalCycle ?? '') === cycle)
    && (!year || String(row.assessmentYear ?? '') === year)), [rows, cycle, year]);

  return (
    <>
      <PageHeader icon={Target} title="Performance (PMS)" subtitle="Follow your appraisal from start to final rating." tone="var(--gn-violet)"
        actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setDialogOpen(true)}>Initiate PMS</Button>}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.2, alignItems: 'center' }}>
          <TextField select size="small" label="Appraisal cycle" value={cycle} onChange={(event) => setCycle(event.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="">All cycles</MenuItem><MenuItem value="H1">H1 (Apr – Sep)</MenuItem><MenuItem value="H2">H2 (Oct – Mar)</MenuItem>
          </TextField>
          <TextField select size="small" label="Assessment year" value={year} onChange={(event) => setYear(event.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="">All years</MenuItem><MenuItem value="2025-2026">2025-2026</MenuItem><MenuItem value="2026-2027">2026-2027</MenuItem>
          </TextField>
          <Button variant="outlined" startIcon={<RefreshCw size={16} />} onClick={() => { setCycle(''); setYear(''); }}>Reset</Button>
        </Box>
      </PageHeader>

      <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 2 }}>
        <Box aria-hidden sx={{ display: { xs: 'none', lg: 'block' }, position: 'absolute', left: '12%', right: '12%', top: 47, height: 3, borderRadius: 9, background: 'linear-gradient(90deg,var(--gn-t1),#f59e0b,#06b6d4,#10b981)', opacity: 0.35 }} />
        {stages.map(({ label, text, icon: Icon, tone }, i) => (
          <Box key={label} sx={{ position: 'relative', p: 2.4, pt: 2, textAlign: 'center', borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--gn-border)', transition: 'all .25s', animation: 'gn-fade-up .45s ease both', animationDelay: `${i * 90}ms`, '&:hover': { transform: 'translateY(-4px)', borderColor: tone, boxShadow: `0 20px 36px -20px ${tone}` } }}>
            <Box sx={{ position: 'relative', width: 60, height: 60, mx: 'auto', borderRadius: '50%', display: 'grid', placeItems: 'center', color: '#fff', background: `linear-gradient(140deg, ${tone}, color-mix(in srgb, ${tone} 55%, #0d1022))`, boxShadow: `0 0 0 6px color-mix(in srgb, ${tone} 15%, transparent)` }}><Icon size={26} /></Box>
            <Typography sx={{ mt: 0.8, fontSize: 11, fontWeight: 800, letterSpacing: '.12em', color: tone }}>STEP {i + 1}</Typography>
            <Typography sx={{ mt: 0.4, fontSize: 16, fontWeight: 800 }}>{label}</Typography>
            <Typography sx={{ mt: 0.5, fontSize: 13, color: 'var(--gn-text-3)' }}>{text}</Typography>
          </Box>
        ))}
      </Box>

      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      {loading ? <Typography sx={{ mt: 2.5, color: 'var(--gn-text-3)' }}>Loading appraisal records…</Typography> : visibleRows.length > 0 ? (
        <Box sx={{ mt: 2.5, display: 'grid', gap: 1.2 }}>
          {visibleRows.map((row, index) => <Box key={String(row.id ?? index)} sx={{ p: 2.2, borderRadius: '18px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-glass)' }}>
            <Typography sx={{ fontSize: 16, fontWeight: 800 }}>{String(row.assessmentYear ?? '')} · {String(row.appraisalCycle ?? '')}</Typography>
            <Typography sx={{ mt: .5, color: 'var(--gn-text-2)' }}>Stage: {String(row.stage ?? 'Pending')} · Rating: {String(row.rating ?? '—')}</Typography>
          </Box>)}
        </Box>
      ) : <Box sx={{ mt: 2.5, py: 6, px: 2, textAlign: 'center', borderRadius: '22px', border: '1px dashed var(--gn-border-strong)', bgcolor: 'var(--gn-surface-glass)' }}>
        <Target size={34} color="var(--gn-violet)" />
        <Typography sx={{ mt: 1, fontSize: 17, fontWeight: 800 }}>No active appraisal{cycle || year ? ` for ${[cycle, year].filter(Boolean).join(' · ')}` : ''}</Typography>
        <Typography sx={{ color: 'var(--gn-text-3)', mt: 0.4 }}>When HR initiates a cycle, your self-assessment form will open here.</Typography>
      </Box>}

      <FormDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={(event) => { event.preventDefault(); setDialogOpen(false); }} icon={Target} title="Initiate PMS" subtitle="Open a new appraisal cycle" submitLabel="Initiate">
        <TextField select label="Appraisal cycle" value={cycle} onChange={(event) => setCycle(event.target.value)}>
          <MenuItem value="H1">H1 (Apr – Sep)</MenuItem><MenuItem value="H2">H2 (Oct – Mar)</MenuItem>
        </TextField>
        <TextField select label="Assessment year" value={year} onChange={(event) => setYear(event.target.value)}>
          <MenuItem value="2025-2026">2025-2026</MenuItem><MenuItem value="2026-2027">2026-2027</MenuItem>
        </TextField>
      </FormDialog>
    </>
  );
}
