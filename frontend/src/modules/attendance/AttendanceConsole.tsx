import { useCallback, useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Tooltip, Typography, type SxProps } from '@mui/material';
import { ArrowRight, Briefcase, Building2, House, LogIn, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import StatusChip from '../../components/ui/StatusChip';
import { panelSx } from '../../components/ui/smartKit';
import ShiftClock from './ShiftClock';
import { attendanceApi, clock, duration, istNow, MODES, readGps, secondsOf, statusTone, time12, type MyAttendance, type WorkMode } from './attendanceApi';

const MODE_ICON = { Office: Building2, Onsite: Briefcase, WFH: House } as const;

/**
 * Today's punch-in / punch-out console with the shift clock, the same as on My Attendance.
 * Used on the Home page; punching here and on My Attendance is the same once-a-day record.
 */
export default function AttendanceConsole({ sx }: { sx?: SxProps }) {
  const [data, setData] = useState<MyAttendance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<WorkMode>('Office');
  const [location, setLocation] = useState('');
  const [outLocation, setOutLocation] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [handover, setHandover] = useState('');
  const [now, setNow] = useState(istNow());
  const [confirmOut, setConfirmOut] = useState(false);
  const [here, setHere] = useState<{ status: 'locating' | 'found' | 'unavailable'; gps?: string; address?: string }>({ status: 'locating' });
  const navigate = useNavigate();

  const load = useCallback((first = false) => attendanceApi.me().then((d) => {
    setData(d);
    if (first) {
      const lastMode = (d.defaults.mode as WorkMode) || 'Office';
      setMode(MODES.some((x) => x.value === lastMode) ? lastMode : 'Office');
      setLocation(lastMode === 'WFH' ? 'Home' : d.defaults.location ?? '');
    }
  }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load your attendance.')).finally(() => setLoading(false)), []);

  useEffect(() => { void load(true); }, [load]);
  useEffect(() => { const t = window.setInterval(() => setNow(istNow()), 1000); return () => window.clearInterval(t); }, []);
  useEffect(() => {
    let cancelled = false;
    void readGps().then(async (gps) => {
      if (!gps) { if (!cancelled) setHere({ status: 'unavailable' }); return; }
      const found = await attendanceApi.address(gps).catch(() => ({ address: undefined }));
      if (!cancelled) setHere({ status: 'found', gps, address: found.address });
    });
    return () => { cancelled = true; };
  }, []);
  const currentGps = async () => (await readGps()) ?? here.gps;
  const hereLabel = here.status === 'locating' ? 'Detecting your current location…'
    : here.status === 'found' ? `Current location: ${here.address ?? 'device position captured'} — saved automatically with your punch.`
      : 'Location access is off. Allow it in your browser, or type your work location.';

  const today = data?.today;
  const working = Boolean(today?.loginTime && !today?.logoutTime && today.dayStatus === 'Working');
  const done = Boolean(today?.loginTime && today?.logoutTime);
  const pendingToday = today?.dayStatus === 'Request Pending';
  const doneSeconds = done ? secondsOf(today?.logoutTime) - secondsOf(today?.loginTime) : 0;
  const elapsed = working ? Math.max(0, now.seconds - secondsOf(today?.loginTime)) : done ? (doneSeconds > 0 ? doneSeconds : (today?.minutes ?? 0) * 60) : 0;
  const fullDayMin = (data?.settings?.fullDayHours ?? 8) * 60;
  const halfDayMin = (data?.settings?.halfDayHours ?? 4) * 60;
  const progress = Math.min(100, (elapsed / 60 / fullDayMin) * 100);
  const autoHours = data?.settings?.autoPunchOutHours ?? 9;
  const autoOutAt = working && autoHours > 0 && today?.loginTime ? secondsOf(today.loginTime) + Math.round(autoHours * 3600) : 0;
  const autoOutLabel = autoOutAt ? time12(`${String(Math.floor(autoOutAt / 3600) % 24).padStart(2, '0')}:${String(Math.floor(autoOutAt / 60) % 60).padStart(2, '0')}`) : '';
  const autoOutDue = Boolean(autoOutAt) && now.seconds >= autoOutAt + 75;
  useEffect(() => { if (autoOutDue) void load(); }, [autoOutDue, load]);

  const outPlace = (outLocation ?? today?.location ?? '').trim();
  const gpsNote = (gps?: string, address?: string) => (address ? ` Current location saved: ${address}.`
    : gps ? ' Your device location was saved.' : ' Your device location was not available, so only the location you entered was saved.');

  const punchIn = async () => {
    setBusy(true); setError('');
    try {
      const gps = await currentGps();
      if (!location.trim() && !gps) { setError('Your location could not be detected. Allow location access or enter your work location.'); return; }
      const row = await attendanceApi.punchIn({ mode, location: location.trim(), gps, note: note.trim() || undefined });
      setNote('');
      setNotice(`Punched in at ${time12(istNow().time)} — have a great day!${gpsNote(gps, row?.checkInAddress)}`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to punch in.'); } finally { setBusy(false); }
  };

  const punchOut = async () => {
    setConfirmOut(false);
    setBusy(true); setError('');
    try {
      const gps = await currentGps();
      const row = await attendanceApi.punchOut({ location: outPlace, gps, note: handover.trim() || undefined });
      setHandover(''); setOutLocation(null);
      setNotice(`Punched out. You logged ${duration(row.minutes)} today — ${row.status ?? row.dayStatus}.${gpsNote(gps, row?.checkOutAddress)}`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to punch out.'); } finally { setBusy(false); }
  };

  const status = working ? 'PUNCHED IN' : done ? 'PUNCHED OUT' : pendingToday ? 'REQUEST PENDING' : 'NOT PUNCHED IN';

  return (
    <Box sx={{ ...panelSx, ...sx }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flex: '1 1 320px' }}>
          <Typography sx={{ fontSize: 17, fontWeight: 800, color: 'var(--gn-text)' }}>Daily Attendance Console</Typography>
          <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>Record your punch-in and punch-out with work mode and location. Times are in IST. Your current location and address are captured automatically when you punch in and out — allow location access when your browser asks.</Typography>
          <Button variant="contained" size="small" endIcon={<ArrowRight size={16} />} onClick={() => navigate('/attendance')}
            sx={{ mt: 1.2, px: 2, height: 36, borderRadius: '10px', fontWeight: 800, color: '#fff', bgcolor: 'var(--gn-primary)', animation: 'gn-blink 1.4s ease-in-out infinite',
              '&:hover': { animation: 'none', bgcolor: 'var(--gn-primary-strong)' },
              '@keyframes gn-blink': { '0%, 100%': { opacity: 1, boxShadow: '0 0 0 0 color-mix(in srgb, var(--gn-primary) 55%, transparent)' }, '50%': { opacity: 0.55, boxShadow: '0 0 0 8px color-mix(in srgb, var(--gn-primary) 0%, transparent)' } },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}>Open My Attendance</Button>
        </Box>
        <ShiftClock status={status} value={clock(elapsed)} inTime={today?.loginTime} outTime={today?.logoutTime} nowTime={now.time} progress={progress} working={working} />
      </Box>

      {error && <Alert severity="error" sx={{ mb: 1.6 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 1.6 }} onClose={() => setNotice('')}>{notice}</Alert>}

      {loading && !data ? <Box sx={{ py: 3, display: 'grid', placeItems: 'center' }}><CircularProgress size={26} /></Box>
        : working && today ? (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.6, p: 2, borderRadius: '16px', border: '1px solid color-mix(in srgb, var(--gn-success) 35%, transparent)', bgcolor: 'color-mix(in srgb, var(--gn-success) 9%, transparent)' }}>
            <Box sx={{ flex: '1 1 260px' }}>
              <Typography sx={{ fontWeight: 800, color: 'var(--gn-success)' }}>Active shift running — {today.mode?.toUpperCase()} @ {today.location || '—'}</Typography>
              <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>Punched in at {time12(today.loginTime)}. Remember to punch out before you wrap up for the day.</Typography>
              {autoOutLabel && <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--gn-warning)' }}>You will be punched out automatically at {autoOutLabel} ({autoHours} hours after punch-in).</Typography>}
            </Box>
            <Autocomplete freeSolo size="small" options={data?.defaults.locations ?? []} inputValue={outLocation ?? today.location ?? ''} onInputChange={(_, v) => setOutLocation(v)} sx={{ flex: '1 1 180px' }}
              renderInput={(params) => <TextField {...params} label="Punch-out location" helperText={hereLabel} />} />
            <TextField size="small" placeholder="End-of-day handover note (optional)" value={handover} onChange={(e) => setHandover(e.target.value)} sx={{ flex: '1 1 240px' }} />
            <Button variant="contained" color="error" size="large" startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <LogOut size={18} />} disabled={busy}
              onClick={() => (elapsed / 60 < fullDayMin ? setConfirmOut(true) : void punchOut())} sx={{ height: 46, px: 3, borderRadius: '12px', fontWeight: 800 }}>Punch Out</Button>
          </Box>
        ) : done && today ? (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.6, p: 2, borderRadius: '16px', border: '1px solid color-mix(in srgb, var(--gn-info) 35%, transparent)', bgcolor: 'color-mix(in srgb, var(--gn-info) 8%, transparent)' }}>
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 800, color: 'var(--gn-primary-strong)' }}>Today’s attendance completed ({today.mode?.toUpperCase()} @ {today.location || '—'}{today.checkOutLocation && today.checkOutLocation !== today.location ? ` → ${today.checkOutLocation}` : ''})</Typography>
              <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>In: {time12(today.loginTime)} • Out: {time12(today.logoutTime)} • Logged: {duration(today.minutes)} ({today.minutes ?? 0} mins)</Typography>
            </Box>
            <StatusChip label={today.dayStatus} tone={statusTone(today.dayStatus)} />
            <Button variant="outlined" size="small" onClick={() => navigate('/attendance')}>Something wrong?</Button>
          </Box>
        ) : pendingToday && today ? (
          <Alert severity="info">A correction for today is waiting for approval. You can’t punch in again until it’s decided.</Alert>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'auto 1fr 1fr auto' }, gap: 1.6, alignItems: 'end' }}>
            <Box>
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.08em', color: 'var(--gn-text-3)', mb: 0.7 }}>WORK MODE</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                {MODES.map((m) => {
                  const Icon = MODE_ICON[m.value];
                  const active = mode === m.value;
                  return (
                    <Tooltip key={m.value} title={m.hint}>
                      <Box component="button" type="button" onClick={() => { setMode(m.value); if (m.value === 'WFH') setLocation('Home'); else if (location === 'Home') setLocation(data?.defaults.location ?? ''); }}
                        sx={{ width: 92, height: 58, display: 'grid', placeItems: 'center', alignContent: 'center', gap: 0.3, borderRadius: '14px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 750,
                          border: '1.5px solid', borderColor: active ? 'var(--gn-primary)' : 'var(--gn-border)', color: active ? 'var(--gn-primary-strong)' : 'var(--gn-text-2)',
                          bgcolor: active ? 'var(--gn-primary-soft)' : 'var(--gn-surface)', transition: 'all .15s', '&:hover': { borderColor: 'var(--gn-primary)' } }}>
                        <Icon size={18} />{m.value === 'Onsite' ? 'Client' : m.label}
                      </Box>
                    </Tooltip>
                  );
                })}
              </Box>
            </Box>
            <Autocomplete freeSolo options={data?.defaults.locations ?? []} inputValue={location} onInputChange={(_, v) => setLocation(v)}
              renderInput={(params) => <TextField {...params} label="Work location (optional)" placeholder="e.g. Bangalore" helperText={hereLabel} />} />
            <TextField label="Shift note (optional)" placeholder="Today’s primary focus…" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button variant="contained" color="success" size="large" disabled={busy} onClick={() => void punchIn()}
              startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <LogIn size={18} />} sx={{ height: 56, px: 3.4, borderRadius: '14px', fontWeight: 800 }}>Punch In</Button>
          </Box>
        )}

      <Dialog open={confirmOut} onClose={() => setConfirmOut(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Punch out early?</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14 }}>You have worked {duration(Math.floor(elapsed / 60))} today. A full day is {fullDayMin / 60} hours; under {halfDayMin / 60} hours counts as absent.</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirmOut(false)}>Keep working</Button>
          <Button variant="contained" color="error" onClick={() => void punchOut()}>Punch out anyway</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
