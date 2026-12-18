import type { FormEvent, ReactNode } from 'react';
import { Box, Button, Dialog, IconButton, Typography } from '@mui/material';
import { X, type LucideIcon } from 'lucide-react';

interface FormDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  submitLabel?: string;
  children: ReactNode;
}

/** Consistent create/edit dialog: icon header, two-column fields, sticky actions. */
export default function FormDialog({ open, onClose, onSubmit, title, subtitle, icon: Icon, submitLabel = 'Save', children }: FormDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={onSubmit}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
          <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: 'var(--gn-primary-strong)', boxShadow: '0 10px 22px -10px rgba(0,0,0,.4)' }}><Icon size={21} /></Box>
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</Typography>
            {subtitle && <Typography sx={{ fontSize: 13, fontWeight: 500, opacity: 0.92 }}>{subtitle}</Typography>}
          </Box>
          <IconButton onClick={onClose} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)', '&:hover': { bgcolor: 'rgba(255,255,255,.28)' } }}><X size={18} /></IconButton>
        </Box>
        <Box sx={{ p: 2.5, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, '& .full': { gridColumn: '1 / -1' } }}>{children}</Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, px: 2.5, py: 2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
          <Button variant="outlined" onClick={onClose} sx={{ height: 44, borderRadius: '12px', px: 2.4 }}>Cancel</Button>
          <Button type="submit" variant="contained" sx={{ minWidth: 140, height: 44, borderRadius: '12px', fontWeight: 800 }}>{submitLabel}</Button>
        </Box>
      </Box>
    </Dialog>
  );
}
