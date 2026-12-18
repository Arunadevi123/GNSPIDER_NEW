import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import type { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  tone?: string;
  children?: ReactNode;
}

/** Hero-style page heading used by every redesigned module page. */
export default function PageHeader({ icon: Icon, title, subtitle, actions, tone = 'var(--gn-primary)', children }: PageHeaderProps) {
  return (
    <Box className="gn-page-header" sx={{
      position: 'relative', overflow: 'hidden', mb: 2.5, p: { xs: 2, sm: 2.6 }, borderRadius: '24px',
      background: 'var(--gn-ph-bg)', backdropFilter: 'blur(16px)', border: '1px solid var(--gn-ph-border)', boxShadow: 'var(--gn-shadow-primary)',
    }}>
      <Box aria-hidden sx={{ position: 'absolute', inset: 0, background: `radial-gradient(520px 160px at 0% 0%, color-mix(in srgb, ${tone} 16%, transparent), transparent 70%), radial-gradient(420px 160px at 100% 0%, var(--gn-aurora-2), transparent 70%)`, pointerEvents: 'none' }} className="gn-ph-aurora" />
      <Box aria-hidden sx={{ position: 'absolute', right: -40, top: -60, width: 220, height: 220, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', boxShadow: '0 0 0 34px rgba(255,255,255,.07), 0 0 0 70px rgba(255,255,255,.05)', pointerEvents: 'none' }} className="gn-ph-rings" />
      <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ width: 54, height: 54, flexShrink: 0, borderRadius: '17px', display: 'grid', placeItems: 'center', color: '#fff', background: `linear-gradient(135deg, ${tone}, color-mix(in srgb, ${tone} 55%, var(--gn-g3)))`, boxShadow: `0 12px 24px -10px ${tone}`, animation: 'gn-pop .45s cubic-bezier(.3,1.6,.5,1) both' }} className="gn-ph-icon" style={{ ['--gn-ph-tone' as string]: tone }}>
          <Icon size={25} strokeWidth={2.1} />
        </Box>
        <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
          <Typography component="h1" sx={{ fontSize: { xs: 22, sm: 26 }, fontWeight: 800, letterSpacing: '-0.035em', lineHeight: 1.15, color: 'var(--gn-ph-title)' }}>{title}</Typography>
          {subtitle && <Typography sx={{ mt: 0.4, fontSize: 14, fontWeight: 500, color: 'var(--gn-ph-sub)' }}>{subtitle}</Typography>}
        </Box>
        {actions && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>{actions}</Box>}
      </Box>
      {children && <Box sx={{ position: 'relative', mt: 2 }}>{children}</Box>}
    </Box>
  );
}
