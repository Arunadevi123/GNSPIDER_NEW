import { Box, Typography } from '@mui/material';
import { Award, BriefcaseBusiness, CircleCheck, FilePlus2, UserRoundCheck, Users, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import { useLegacyModule } from '../../hooks/useLegacyModule';

const stages: { label: string; icon: LucideIcon; tone: string; path?: string; count: number }[] = [
  { label: 'Raise request', icon: UserRoundCheck, tone: 'var(--gn-t1)', path: '/resource-request', count: 0 },
  { label: 'Job opportunity', icon: FilePlus2, tone: 'var(--gn-t3)', path: '/job-opportunity', count: 0 },
  { label: 'Applications', icon: BriefcaseBusiness, tone: '#06b6d4', path: '/employee-referrals', count: 0 },
  { label: 'Shortlist', icon: CircleCheck, tone: '#3b82f6', path: '/interview-process', count: 0 },
  { label: 'Interview process', icon: Users, tone: '#f59e0b', path: '/interview-feedback', count: 0 },
  { label: 'Selected', icon: Award, tone: '#10b981', path: '/selected-candidate', count: 0 },
];

export default function RecruitmentReportPage() {
  const navigate = useNavigate();
  const resources = useLegacyModule<Record<string, unknown>>('resource-requests');
  const jobs = useLegacyModule<Record<string, unknown>>('job-opportunities');
  const referrals = useLegacyModule<Record<string, unknown>>('referrals');
  const interviews = useLegacyModule<Record<string, unknown>>('interview-process');
  const selected = useLegacyModule<Record<string, unknown>>('selected-candidates');
  const loading = resources.loading || jobs.loading || referrals.loading || interviews.loading || selected.loading;
  const counts = [resources.rows.length, jobs.rows.length, referrals.rows.length,
    interviews.rows.filter((row) => /short/i.test(String(row.status ?? ''))).length, interviews.rows.length, selected.rows.length];
  const error = resources.error || jobs.error || referrals.error || interviews.error || selected.error;
  return (
    <>
      <PageHeader icon={Users} title="Recruitment report" subtitle="The hiring funnel, from request to selection. Click a stage to open it." tone="var(--gn-violet)" />
      {error && <Typography color="error" sx={{ mb: 2 }}>{error}</Typography>}
      <Box sx={{ display: 'grid', gap: 1.2 }}>
        {stages.map(({ label, icon: Icon, tone, path }, i) => (
          <Box key={label} component="button" type="button" onClick={() => path && navigate(path)}
            sx={{ display: 'flex', alignItems: 'center', gap: 2, width: `${100 - i * 7}%`, minWidth: { xs: '100%', md: 0 }, mx: 'auto', p: 1.8, border: '1px solid var(--gn-border)', borderRadius: '18px', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit', textAlign: 'left',
              background: `linear-gradient(90deg, color-mix(in srgb, ${tone} 16%, var(--gn-surface)), var(--gn-surface))`, transition: 'all .22s', animation: 'gn-fade-up .45s ease both', animationDelay: `${i * 70}ms`,
              '&:hover': { transform: 'scale(1.01)', borderColor: tone, boxShadow: `0 16px 30px -18px ${tone}` } }}>
            <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', color: '#fff', bgcolor: tone, flexShrink: 0 }}><Icon size={21} /></Box>
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontSize: 11, fontWeight: 800, letterSpacing: '.12em', color: tone }}>STAGE {i + 1}</Typography>
              <Typography sx={{ fontSize: 16, fontWeight: 800 }}>{label}</Typography>
            </Box>
            <Typography sx={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', pr: 1 }}>{loading ? '…' : counts[i]}</Typography>
          </Box>
        ))}
      </Box>
      <Typography sx={{ mt: 2, textAlign: 'center', fontSize: 13, color: 'var(--gn-text-3)' }}>Counts update as requests and candidates are added in each stage.</Typography>
    </>
  );
}
