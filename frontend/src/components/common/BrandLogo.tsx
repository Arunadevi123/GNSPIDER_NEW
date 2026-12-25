import { Box, Typography } from '@mui/material';

interface BrandLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
}

const SIZES = {
  sm: { tile: 38, img: 30, text: 18, sub: 10 },
  md: { tile: 44, img: 34, text: 20, sub: 10.5 },
  lg: { tile: 56, img: 44, text: 26, sub: 12 },
};

export default function BrandLogo({ compact = false, size = 'md', subtitle = 'Workforce Suite' }: BrandLogoProps) {
  const s = SIZES[size];
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
      <Box
        sx={{
          width: s.tile, height: s.tile, flexShrink: 0, borderRadius: '30%', display: 'grid', placeItems: 'center',
          background: 'linear-gradient(145deg,#ffffff,#eef2ff)',
          border: '1px solid rgba(58,92,245,.18)',
          boxShadow: '0 6px 16px -6px rgba(58,92,245,.45), inset 0 -2px 0 rgba(58,92,245,.08)',
        }}
      >
        <Box component="img" src={`${import.meta.env.BASE_URL}gnspider-mark.svg`} alt="" sx={{ width: s.img, height: s.img * 0.64, objectFit: 'contain' }} />
      </Box>
      {!compact && (
        <Box sx={{ minWidth: 0, lineHeight: 1 }}>
          <Typography component="div" sx={{ fontFamily: 'var(--gn-font-display)', fontSize: s.text, fontWeight: 800, letterSpacing: '-0.035em', lineHeight: 1.05, whiteSpace: 'nowrap', color: 'var(--gn-text)' }}>
            <Box component="span" sx={{ color: '#06b6d4' }}>GN</Box>
            <Box component="span" sx={{ color: 'var(--gn-text)' }}>Spider</Box>
            <Box component="span" sx={{ ml: 0.6, px: 0.6, py: 0.1, fontSize: s.sub, fontWeight: 800, verticalAlign: 'middle', borderRadius: 1, color: '#06b6d4', bgcolor: 'rgba(6,182,212,.12)', letterSpacing: 0 }}>2.0</Box>
          </Typography>
          {subtitle && (
            <Typography sx={{ mt: 0.35, fontSize: s.sub, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--gn-text-3)', whiteSpace: 'nowrap' }}>
              {subtitle}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
}
