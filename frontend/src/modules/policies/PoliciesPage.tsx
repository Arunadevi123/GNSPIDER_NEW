import { Box, Typography } from '@mui/material';
import { BookOpenText, CircleHelp } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';

export default function PoliciesPage() {
  return (
    <Box>
      <PageHeader icon={BookOpenText} title="Policies" subtitle="Company policies and guidance" tone="var(--gn-t1)" />
      <Box sx={{ display: 'grid', justifyItems: 'center', gap: 1.25, p: { xs: 3, sm: 5 }, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)', textAlign: 'center' }}>
        <CircleHelp size={30} color="var(--gn-t1)" aria-hidden="true" />
        <Typography component="h2" sx={{ fontWeight: 800, fontSize: 18 }}>No policies published yet</Typography>
        <Typography sx={{ maxWidth: 520, color: 'var(--gn-text-3)' }}>Published company policies will appear here. Contact HR if you need help finding a policy.</Typography>
      </Box>
    </Box>
  );
}
