import { useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, InputAdornment, TextField, Typography } from '@mui/material';
import { BriefcaseBusiness, CheckCheck, CircleDashed, Download, Eye, Flag, Hourglass, Pencil, Search, Send, Sparkles, type LucideIcon } from 'lucide-react';
import { pmsTeamApi, type CycleQuery, type TeamOverview } from './pmsApi';
import { ScoreBadge } from './PmsScore';
import PmsReviewDialog from './PmsReviewDialog';

type Filter = 'all' | 'pending' | 'reviewed' | 'done' | 'notSubmitted';
const STAGE_FILTER: Record<string, Filter> = { 'Submitted by Employee': 'pending', 'Reviewed by Manager': 'reviewed', 'PMS Done': 'done' };
const STAGE_TONE: Record<Filter, string> = { all: '#5b3df5', pending: '#e11d48', reviewed: '#0a8aa3', done: '#10b981', notSubmitted: '#64748b' };

/** The reporting manager's PMS view: status counts, team cards, and the review dialog with AI help. */
export default function PmsTeamView({ team, query, onChanged }: { team: TeamOverview; query: CycleQuery; onChanged: () => void }) {
  const [filter, setFilter] = useState<Filter>(team.counts.pending ? 'pending' : 'all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');

  const members = useMemo(() => team.members.filter((m) => (filter === 'all' || (STAGE_FILTER[m.stage] ?? 'notSubmitted') === filter)
    && (!search.trim() || `${m.name} ${m.employeeId} ${m.designation}`.toLowerCase().includes(search.trim().toLowerCase()))), [team.members, filter, search]);

  const stats: { key: Filter; label: string; value: number; icon: LucideIcon }[] = [
    { key: 'pending', label: 'Waiting for your review', value: team.counts.pending, icon: Hourglass },
    { key: 'reviewed', label: 'Submitted to HR', value: team.counts.reviewed, icon: Send },
    { key: 'done', label: 'PMS done', value: team.counts.done, icon: CheckCheck },
    { key: 'notSubmitted', label: 'Not submitted yet', value: team.counts.notSubmitted, icon: CircleDashed },
  ];

  return (
    <Box sx={{ display: 'grid', gap: 2.2 }}>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {!team.aiConfigured && <Alert severity="info" icon={<Sparkles size={18} />}>AI review help will appear here once the admin switches it on.</Alert>}

      <Box sx={{ display: 'grid', gap: 1.6, gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(4,1fr)' } }}>
        {stats.map(({ key, label, value, icon: Icon }) => {
          const tone = STAGE_TONE[key];
          const on = filter === key;
          return (
            <Box key={key} role="button" tabIndex={0} onClick={() => setFilter(on ? 'all' : key)} onKeyDown={(e) => e.key === 'Enter' && setFilter(on ? 'all' : key)}
              sx={{ cursor: 'pointer', p: 2, borderRadius: '20px', display: 'flex', alignItems: 'center', gap: 1.5, transition: 'all .2s',
                border: '1.5px solid', borderColor: on ? tone : 'var(--gn-border)', bgcolor: on ? `color-mix(in srgb, ${tone} 10%, transparent)` : 'var(--gn-surface-glass)',
                '&:hover': { transform: 'translateY(-2px)', borderColor: tone } }}>
              <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', color: '#fff', bgcolor: tone }}><Icon size={20} /></Box>
              <Box>
                <Typography sx={{ fontSize: 26, fontWeight: 800, lineHeight: 1, color: tone }}>{value}</Typography>
                <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)' }}>{label}</Typography>
              </Box>
            </Box>
          );
        })}
      </Box>

      <Box sx={{ display: 'flex', gap: 1.2, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField size="small" placeholder="Search team member" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 260 }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> } }} />
        {filter !== 'all' && <Chip label={`Showing: ${stats.find((s) => s.key === filter)?.label}`} onDelete={() => setFilter('all')} />}
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" startIcon={<Download size={16} />} onClick={() => pmsTeamApi.export(query).catch((e: Error) => setError(e.message))}>Download Excel</Button>
      </Box>

      {members.length === 0 ? (
        <Box sx={{ py: 5, textAlign: 'center', borderRadius: '20px', border: '1px dashed var(--gn-border-strong)', color: 'var(--gn-text-3)' }}>No team members in this view.</Box>
      ) : (
        <Box sx={{ display: 'grid', gap: 1.6, gridTemplateColumns: { xs: '1fr', md: 'repeat(2,1fr)', xl: 'repeat(3,1fr)' } }}>
          {members.map((m) => {
            const f = STAGE_FILTER[m.stage] ?? 'notSubmitted';
            const tone = STAGE_TONE[f];
            const canReview = f === 'pending' || f === 'reviewed';
            return (
              <Box key={m.employeeId} sx={{ p: 2, borderRadius: '20px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-glass)', borderTop: `4px solid ${tone}`, display: 'grid', gap: 1.4,
                transition: 'all .2s', '&:hover': { transform: 'translateY(-3px)', boxShadow: `0 18px 30px -22px ${tone}` } }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.3 }}>
                  <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 800, background: 'linear-gradient(135deg,#5b3df5,#0a8aa3)' }}>
                    {m.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 800 }}>{m.name}</Typography>
                    <Typography noWrap sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{m.designation || '—'} · {m.employeeId}</Typography>
                  </Box>
                  <Chip size="small" label={m.stage} sx={{ fontWeight: 700, fontSize: 11, color: tone, bgcolor: `color-mix(in srgb, ${tone} 12%, transparent)` }} />
                </Box>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  <Chip size="small" icon={<BriefcaseBusiness size={13} />} label={`PE ${m.monthsDone}/12`} variant="outlined" />
                  <Chip size="small" icon={<Flag size={13} />} label={`Goals ${m.goalsDone}/6`} variant="outlined" />
                  {m.designationChange && <Chip size="small" label={`Designation change: ${m.designationChange}`} variant="outlined" />}
                </Box>
                <Box sx={{ display: 'grid', gap: 0.6 }}>
                  <ScoreBadge label="Self" value={m.selfRating} />
                  <ScoreBadge label="You " value={m.managerRating} />
                </Box>
                <Button variant={f === 'pending' ? 'contained' : 'outlined'} startIcon={canReview ? <Pencil size={15} /> : <Eye size={15} />} onClick={() => setOpen(m.employeeId)}>
                  {f === 'pending' ? 'Review now' : canReview ? 'Edit review' : 'View'}
                </Button>
              </Box>
            );
          })}
        </Box>
      )}

      <PmsReviewDialog employeeId={open} query={query} ai={team.aiConfigured} onClose={() => setOpen(null)} onChanged={onChanged} />
    </Box>
  );
}
