import { Box, Tooltip } from '@mui/material';
import { Moon, Sun } from 'lucide-react';
import { useThemeMode } from '../../contexts/useThemeMode';

/** Pill switch with a sliding knob — sun for light, moon for dark. */
export default function ThemeToggle({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { resolvedMode, toggle } = useThemeMode();
  const dark = resolvedMode === 'dark';
  const w = size === 'sm' ? 56 : 64;
  const h = size === 'sm' ? 30 : 34;
  const knob = h - 8;

  return (
    <Tooltip title={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
      <Box
        component="button"
        type="button"
        onClick={toggle}
        role="switch"
        aria-checked={dark}
        aria-label="Dark mode"
        sx={{
          position: 'relative', width: w, height: h, p: 0, flexShrink: 0, cursor: 'pointer', borderRadius: 999,
          border: '1px solid var(--gn-border)',
          background: dark ? 'linear-gradient(135deg,#1e2a4a,#2a2f6b)' : 'linear-gradient(135deg,#e0f2fe,#fef3c7)',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,.12)',
          transition: 'background .35s ease, box-shadow .2s ease',
          '&:hover': { boxShadow: 'inset 0 1px 3px rgba(0,0,0,.12), 0 0 0 4px var(--gn-ring)' },
          '&:focus-visible': { outline: 'none', boxShadow: '0 0 0 4px var(--gn-ring)' },
        }}
      >
        {/* stars in dark mode */}
        <Box aria-hidden sx={{ position: 'absolute', inset: 0, opacity: dark ? 1 : 0, transition: 'opacity .3s', '& i': { position: 'absolute', width: 2, height: 2, borderRadius: '50%', bgcolor: '#fff' } }}>
          <i style={{ left: '22%', top: '30%' }} /><i style={{ left: '34%', top: '62%' }} /><i style={{ left: '15%', top: '58%', opacity: 0.6 }} />
        </Box>
        <Box
          aria-hidden
          sx={{
            position: 'absolute', top: 3, left: 3, width: knob, height: knob, borderRadius: '50%', display: 'grid', placeItems: 'center',
            transform: dark ? `translateX(${w - knob - 8}px)` : 'none',
            bgcolor: dark ? '#c7d2fe' : '#fff',
            color: dark ? '#312e81' : '#f59e0b',
            boxShadow: '0 2px 6px rgba(0,0,0,.25)',
            transition: 'transform .35s cubic-bezier(.4,1.4,.5,1), background-color .35s, color .35s',
          }}
        >
          {dark ? <Moon size={size === 'sm' ? 13 : 15} strokeWidth={2.5} /> : <Sun size={size === 'sm' ? 13 : 15} strokeWidth={2.5} />}
        </Box>
      </Box>
    </Tooltip>
  );
}
