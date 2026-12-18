import { Card, CardContent, Box, Typography, Chip } from '@mui/material';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  color?: string;
}

export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color = '#2563EB',
}: StatCardProps) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 500 }}>{title}</Typography>
          <Box sx={{ width: 40, height: 40, display: 'grid', placeItems: 'center', borderRadius: 2, color, bgcolor: `${color}15` }}>
            <Icon size={20} aria-hidden="true" />
          </Box>
        </Box>
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{value}</Typography>
        {subtitle && <Chip label={subtitle} size="small" variant="outlined" />}
      </CardContent>
    </Card>
  );
}
