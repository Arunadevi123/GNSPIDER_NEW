import { Box, Tooltip } from '@mui/material';
import { MapPin } from 'lucide-react';

/** Opens the recorded device position ("latitude,longitude,accuracy in metres") on a map. Shows nothing when none was recorded. */
export default function GpsLink({ gps, label }: { gps?: string; label: string }) {
  if (!gps) return null;
  const [latitude, longitude, accuracy] = gps.split(',');
  return (
    <Tooltip title={`Device location, accurate to about ${accuracy} m. Opens Google Maps.`}>
      <Box component="a" href={`https://www.google.com/maps?q=${latitude},${longitude}`} target="_blank" rel="noreferrer" aria-label={`${label} on map`} onClick={(e) => e.stopPropagation()}
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3, ml: 0.7, fontSize: 12, fontWeight: 800, color: 'var(--gn-primary-strong)', whiteSpace: 'nowrap' }}>
        <MapPin size={12} />Map
      </Box>
    </Tooltip>
  );
}
