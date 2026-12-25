import { Box, Tooltip } from '@mui/material';
import { Navigation } from 'lucide-react';
import GpsLink from './GpsLink';

/** The current location captured from the device at punch time: readable address plus a map link. */
export default function DeviceLocation({ gps, address, label }: { gps?: string; address?: string; label: string }) {
  if (!gps && !address) {
    return <Box component="span" sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>Not shared</Box>;
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, minWidth: 0, maxWidth: 280 }}>
      <Navigation size={13} color="var(--gn-success)" style={{ flexShrink: 0 }} />
      {address ? (
        <Tooltip title={address}>
          <Box component="span" sx={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{address}</Box>
        </Tooltip>
      ) : (
        <Box component="span" sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>Address unavailable</Box>
      )}
      <GpsLink gps={gps} label={label} />
    </Box>
  );
}
