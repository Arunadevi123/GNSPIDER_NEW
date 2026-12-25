import { useState, type MouseEvent, type ReactNode } from 'react';
import { Box, Button, CircularProgress, Popover, Typography } from '@mui/material';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { attendanceApi } from './attendanceApi';

interface Props {
  /** What the cell shows, e.g. "Bengalure · OFFICE". Clicking it opens the popover. */
  children: ReactNode;
  title: string;
  /** Location the employee typed at punch time. */
  entered?: string;
  mode?: string;
  time?: string;
  gps?: string;
  address?: string;
}

/** Click a location to see the device's current-location address captured at punch time, with a map link. */
export default function LocationPopover({ children, title, entered, mode, time, gps, address }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [looked, setLooked] = useState<string | null | undefined>(address);
  const [loading, setLoading] = useState(false);
  const [latitude, longitude, accuracy] = (gps ?? '').split(',');

  const open = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setAnchor(event.currentTarget);
    // Older punches stored only coordinates: look their address up once, on demand.
    if (!looked && gps && !loading) {
      setLoading(true);
      attendanceApi.address(gps).then((r) => setLooked(r.address ?? null)).catch(() => setLooked(null)).finally(() => setLoading(false));
    }
  };

  return (
    <>
      <Box component="button" type="button" onClick={open}
        sx={{ all: 'unset', cursor: 'pointer', borderRadius: '8px', px: 0.5, mx: -0.5, py: 0.25, display: 'inline-flex', alignItems: 'center', gap: 0.8,
          '&:hover': { bgcolor: 'color-mix(in srgb, var(--gn-primary) 9%, transparent)' }, '&:focus-visible': { outline: '2px solid var(--gn-primary)' } }}>
        {children}
      </Box>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)} onClick={(e) => e.stopPropagation()}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { p: 2, width: 320, borderRadius: '14px' } } }}>
        <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--gn-text-3)' }}>{title}</Typography>

        <Box sx={{ display: 'flex', gap: 1, mt: 1.2 }}>
          <MapPin size={16} color="var(--gn-text-3)" style={{ flexShrink: 0, marginTop: 2 }} />
          <Box>
            <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>Entered location</Typography>
            <Typography sx={{ fontWeight: 700 }}>{entered || '—'}{mode ? ` · ${mode.toUpperCase()}` : ''}{time ? ` · ${time}` : ''}</Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', gap: 1, mt: 1.4 }}>
          <Navigation size={16} color="var(--gn-success)" style={{ flexShrink: 0, marginTop: 2 }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>Current location (from device)</Typography>
            {!gps && !looked ? (
              <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-3)' }}>Not shared — location access was blocked or unavailable when punching.</Typography>
            ) : loading ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.4 }}><CircularProgress size={14} /><Typography sx={{ fontSize: 13 }}>Finding address…</Typography></Box>
            ) : (
              <Typography sx={{ fontWeight: 700, lineHeight: 1.45 }}>{looked || 'Address could not be found for these coordinates.'}</Typography>
            )}
            {gps && (
              <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)', mt: 0.4, fontFamily: 'ui-monospace, monospace' }}>
                {latitude}, {longitude} · ±{accuracy} m
              </Typography>
            )}
          </Box>
        </Box>

        {gps && (
          <Button fullWidth variant="outlined" size="small" endIcon={<ExternalLink size={14} />} sx={{ mt: 1.8, borderRadius: '10px', fontWeight: 800 }}
            href={`https://www.google.com/maps?q=${latitude},${longitude}`} target="_blank" rel="noreferrer">
            Open in Google Maps
          </Button>
        )}
      </Popover>
    </>
  );
}
