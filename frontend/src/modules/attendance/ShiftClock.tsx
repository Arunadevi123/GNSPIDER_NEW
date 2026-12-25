import { Box, Typography } from '@mui/material';
import { time12 } from './attendanceApi';

/* Dark navy shift card (same look in light and dark mode); the status dot carries the colour. */
const SHIFT_DOT: Record<string, string> = { 'PUNCHED IN': '#22c55e', 'PUNCHED OUT': '#38bdf8', 'REQUEST PENDING': '#fbbf24', 'NOT PUNCHED IN': '#fbbf24' };

export default function ShiftClock({ status, value, inTime, outTime, nowTime, progress, working }: { status: string; value: string; inTime?: string; outTime?: string; nowTime: string; progress: number; working: boolean }) {
  const dot = SHIFT_DOT[status] ?? '#fbbf24';
  return (
    <Box sx={{ position: 'relative', overflow: 'hidden', minWidth: 260, p: 1.8, borderRadius: '18px', color: '#f8fafc',
      background: 'linear-gradient(145deg, #0b1220 0%, #0f1b33 60%, #12284a 100%)', border: '1px solid rgba(56,189,248,.25)',
      boxShadow: '0 18px 36px -16px rgba(2,6,23,.7), inset 0 1px 0 rgba(255,255,255,.06)' }}>
      <Box aria-hidden sx={{ position: 'absolute', right: -40, top: -50, width: 150, height: 150, borderRadius: '50%', background: 'radial-gradient(circle, rgba(56,189,248,.18), transparent 70%)' }} />
      <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.2, fontSize: 11, fontWeight: 800, letterSpacing: '.1em' }}>
        <Box component="span" sx={{ color: '#94a3b8' }}>TODAY’S SHIFT</Box>
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, color: dot }}>
          <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: dot, boxShadow: `0 0 8px ${dot}`, animation: working ? 'gn-pulse 1.4s ease-in-out infinite' : 'none', '@keyframes gn-pulse': { '50%': { opacity: 0.3 } } }} />{status}
        </Box>
      </Box>
      <Typography sx={{ position: 'relative', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 36, fontWeight: 800, letterSpacing: '.05em', lineHeight: 1.2, my: 0.4, color: '#ffffff' }}>{value}</Typography>
      <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 1, mb: 0.8 }}>
        <Box sx={{ flex: 1, height: 6, borderRadius: 9, bgcolor: 'rgba(148,163,184,.2)', overflow: 'hidden' }}>
          <Box sx={{ width: `${progress}%`, height: '100%', borderRadius: 9, background: progress >= 100 ? '#22c55e' : 'linear-gradient(90deg, #0ea5e9, #22d3ee)', transition: 'width 1s linear' }} />
        </Box>
        <Typography sx={{ fontSize: 11, fontWeight: 800, color: '#67e8f9', minWidth: 34, textAlign: 'right' }}>{Math.round(progress)}%</Typography>
      </Box>
      <Typography sx={{ position: 'relative', fontSize: 12, color: '#94a3b8' }}>
        In: <Box component="span" sx={{ color: '#e2e8f0', fontWeight: 700 }}>{time12(inTime)}</Box> • Out: <Box component="span" sx={{ color: '#e2e8f0', fontWeight: 700 }}>{time12(outTime)}</Box> · Now <Box component="span" sx={{ color: '#67e8f9', fontWeight: 700 }}>{time12(nowTime)}</Box> IST
      </Typography>
    </Box>
  );
}
