import { Box, Typography } from '@mui/material';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title?: string;
  description?: string;
}

export default function EmptyState({
  title = 'Nothing here yet',
  description = 'There is no data to display.',
}: EmptyStateProps) {
  return (
    <Box sx={{ py: 6, px: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', color: 'text.secondary' }}>
      <Inbox size={34} aria-hidden="true" />
      <Typography sx={{ fontWeight: 600, mt: 1.5 }}>{title}</Typography>
      <Typography variant="body2" sx={{ mt: 0.5 }}>{description}</Typography>
    </Box>
  );
}
