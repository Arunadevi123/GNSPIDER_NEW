import { Box, Chip, Typography } from '@mui/material';
import { CalendarRange } from 'lucide-react';
import type { PmsOverview } from './pmsApi';

/** Read-only evidence tabs shared by the manager and HR dialogs: 1 = project evaluation, 2 = goals, 3 = self-review. */
export default function EvidencePanels({ view, tab }: { view: PmsOverview; tab: number }) {
  return (
    <>
          {tab === 1 && <Box sx={{ display: 'grid', gap: 1.2 }}>
            {view.cycle.months.map((m) => {
              const ps = view.evaluations[m] ?? [];
              return (
                <Box key={m} sx={{ p: 1.6, borderRadius: '14px', border: '1px solid var(--gn-border)', opacity: ps.length ? 1 : 0.6 }}>
                  <Typography sx={{ fontWeight: 800, display: 'flex', gap: 0.7, alignItems: 'center' }}><CalendarRange size={15} /> {m}</Typography>
                  {ps.length === 0 ? <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>Not filled</Typography> : ps.map((p, i) => (
                    <Box key={i} sx={{ mt: 1 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{p.projectName} {p.customerName && <span style={{ color: 'var(--gn-text-3)', fontWeight: 500 }}>· {p.customerName}</span>}
                        {' '}<Chip size="small" label={p.billing === 'Yes' ? 'Billable' : 'Non-billable'} sx={{ height: 19, fontSize: 10.5 }} /></Typography>
                      <Typography sx={{ fontSize: 13, whiteSpace: 'pre-line', color: 'var(--gn-text-2)' }}>{p.achievements}</Typography>
                    </Box>
                  ))}
                </Box>
              );
            })}
          </Box>}

          {tab === 2 && <Box sx={{ display: 'grid', gap: 1.6, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            {([['Personal goals', view.goals.personal, '#5b3df5'], ['Organisation goals', view.goals.organization, '#0a8aa3']] as const).map(([title, goals, tone]) => (
              <Box key={title} sx={{ display: 'grid', gap: 1 }}>
                <Typography sx={{ fontWeight: 800, color: tone }}>{title}</Typography>
                {goals.map((g, i) => (
                  <Box key={i} sx={{ p: 1.3, borderRadius: '12px', border: '1px solid var(--gn-border)', borderLeft: `4px solid ${tone}` }}>
                    <Typography sx={{ fontSize: 13.5, whiteSpace: 'pre-line', color: g.description ? 'inherit' : 'var(--gn-text-3)' }}>{g.description || 'Not set'}</Typography>
                    {g.timeline && <Chip size="small" label={g.timeline} sx={{ mt: 0.6, height: 20, fontSize: 11 }} />}
                  </Box>
                ))}
              </Box>
            ))}
          </Box>}

          {tab === 3 && <Box sx={{ p: 2, borderRadius: '14px', border: '1px dashed var(--gn-border-strong)', whiteSpace: 'pre-line', fontSize: 14 }}>
            {view.rating?.selfReview || 'The employee has not written a self-review.'}
          </Box>}
    </>
  );
}
