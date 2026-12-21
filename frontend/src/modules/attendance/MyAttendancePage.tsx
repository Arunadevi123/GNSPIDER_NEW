import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Tooltip, Typography } from '@mui/material';
import {
  AlarmClock, Briefcase, Building2, Cake, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Clock, Hourglass, House, List, ListChecks, LogIn, LogOut,
  MapPin, PartyPopper, Sparkles, Ticket, TriangleAlert, Timer, UserRound,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { BarList, InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import GpsLink from './GpsLink';
import CorrectionDialog, { type CorrectionPrefill } from './CorrectionDialog';
import {
  attendanceApi, clock, duration, istNow, modeTone, monthName, MODES, prettyDate, quoteOfDay, readGps, secondsOf, shiftMonth, statusTone, time12,
  type AttendanceRow, type Birthday, type MyAttendance, type WorkMode,
} from './attendanceApi';

const MODE_ICON = { Office: Building2, Onsite: Briefcase, WFH: House } as const;

export default function MyAttendancePage() {
  const [data, setData] = useState<MyAttendance | null>(null);
  const [month, setMonth] = useState(() => istNow().date.slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<WorkMode>('Office');
  const [location, setLocation] = useState('');
  const [outLocation, setOutLocation] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [handover, setHandover] = useState('');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [now, setNow] = useState(istNow());
  const [confirmOut, setConfirmOut] = useState(false);
  const [correction, setCorrection] = useState<CorrectionPrefill | null>(null);
  const [showBirthdays, setShowBirthdays] = useState(false);
  const navigate = useNavigate();

  const load = useCallback((m: string, first = false) => {
    return attendanceApi.me(m).then((d) => {
      setData(d);
      if (first) {
        const lastMode = (d.defaults.mode as WorkMode) || 'Office';
        setMode(MODES.some((x) => x.value === lastMode) ? lastMode : 'Office');
        setLocation(lastMode === 'WFH' ? 'Home' : d.defaults.location ?? '');
      }
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load your attendance.')).finally(() => setLoading(false));
  }, []);

  useEffect(() => { void load(month, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = window.setInterval(() => setNow(istNow()), 1000); return () => window.clearInterval(t); }, []);

  const changeMonth = (delta: number) => { const next = shiftMonth(month, delta); setMonth(next); setLoading(true); void load(next); };

  const today = data?.today;
  const working = Boolean(today?.loginTime && !today?.logoutTime && today.dayStatus === 'Working');
  const done = Boolean(today?.loginTime && today?.logoutTime);
  const pendingToday = today?.dayStatus === 'Request Pending';
  const doneSeconds = done ? secondsOf(today?.logoutTime) - secondsOf(today?.loginTime) : 0;
  const elapsed = working ? Math.max(0, now.seconds - secondsOf(today?.loginTime)) : done ? (doneSeconds > 0 ? doneSeconds : (today?.minutes ?? 0) * 60) : 0;
  const settings = data?.settings;
  const fullDayMin = (settings?.fullDayHours ?? 8) * 60;
  const halfDayMin = (settings?.halfDayHours ?? 4) * 60;
  const progress = Math.min(100, (elapsed / 60 / fullDayMin) * 100);

  // People usually leave from where they started, so that place is suggested.
  const outPlace = (outLocation ?? today?.location ?? '').trim();
  const gpsNote = (gps?: string) => (gps ? '' : ' Your device location was not available, so only the location you entered was saved.');

  const punchIn = async () => {
    if (!location.trim()) { setError('Please enter your work location before punching in.'); return; }
    setBusy(true); setError('');
    try {
      const gps = await readGps();
      await attendanceApi.punchIn({ mode, location: location.trim(), gps, note: note.trim() || undefined });
      setNote('');
      setNotice(`Punched in at ${time12(istNow().time)} — have a great day!${gpsNote(gps)}`);
      await load(month);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to punch in.'); } finally { setBusy(false); }
  };

  const punchOut = async () => {
    setConfirmOut(false);
    if (!outPlace) { setError('Please enter your location before punching out.'); return; }
    setBusy(true); setError('');
    try {
      const gps = await readGps();
      const row = await attendanceApi.punchOut({ location: outPlace, gps, note: handover.trim() || undefined });
      setHandover(''); setOutLocation(null);
      setNotice(`Punched out. You logged ${duration(row.minutes)} today — ${row.status ?? row.dayStatus}.${gpsNote(gps)}`);
      await load(month);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to punch out.'); } finally { setBusy(false); }
  };

  const log = useMemo(() => data?.log ?? [], [data]);
  const birthdaysToday = useMemo(() => (data?.birthdays ?? []).filter((b) => b.daysUntil === 0), [data]);
  const upcoming = useMemo(() => (data?.birthdays ?? []).filter((b) => b.daysUntil <= 30).slice(0, 5), [data]);
  const stats = useMemo(() => {
    const closed = log.filter((r) => r.logoutTime && r.minutes != null);
    const avg = closed.length ? Math.round(closed.reduce((s, r) => s + (r.minutes ?? 0), 0) / closed.length) : 0;
    return {
      present: log.filter((r) => r.dayStatus === 'Present').length,
      half: log.filter((r) => r.dayStatus === 'Half Day').length,
      avg,
      pending: log.filter((r) => r.dayStatus === 'Request Pending').length,
      issues: log.filter((r) => ['Missed Punch-out', 'Absent'].includes(r.dayStatus)).length,
      modes: (['Office', 'Onsite', 'WFH'] as const).map((m) => ({ label: m === 'Onsite' ? 'Client / Onsite' : m, value: log.filter((r) => r.mode === m).length })),
    };
  }, [log]);

  const askCorrection = (row?: AttendanceRow, date?: string) => setCorrection({
    date: row?.date ?? date, loginTime: row?.loginTime, logoutTime: row?.logoutTime, mode: row?.mode, location: row?.location,
    reason: row?.dayStatus === 'Missed Punch-out' ? 'Forgot to punch out' : row ? '' : 'Forgot to punch in',
  });

  const columns: Column<AttendanceRow>[] = [
    { key: 'date', label: 'Date', value: (r) => r.date, render: (r) => <Box><Box sx={{ fontWeight: 800, fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>{r.date}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.weekday}</Box></Box> },
    { key: 'mode', label: 'Mode', value: (r) => r.mode ?? '', render: (r) => <ModeTag mode={r.mode} /> },
    { key: 'location', label: 'In location', value: (r) => r.location ?? '', render: (r) => <Box>{r.location || '—'}<GpsLink gps={r.checkInGps} label="Punch-in location" /></Box> },
    { key: 'outLocation', label: 'Out location', value: (r) => r.checkOutLocation ?? '', render: (r) => <Box>{r.checkOutLocation || '—'}<GpsLink gps={r.checkOutGps} label="Punch-out location" /></Box> },
    { key: 'in', label: 'In', value: (r) => time12(r.loginTime), render: (r) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700, color: r.late ? 'var(--gn-warning)' : 'inherit' }}>{time12(r.loginTime)}{r.late && <Tooltip title={`After ${settings?.lateAfter ?? '09:45'} — counted as late`}><Box component="span" sx={{ ml: 0.6, fontSize: 11, fontWeight: 800 }}>LATE</Box></Tooltip>}</Box> },
    { key: 'out', label: 'Out', value: (r) => time12(r.logoutTime), render: (r) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700 }}>{time12(r.logoutTime)}</Box> },
    { key: 'duration', label: 'Duration', value: (r) => (r.dayStatus === 'Working' ? 'Active' : duration(r.minutes)), render: (r) => <Box sx={{ fontWeight: 800, color: 'var(--gn-primary-strong)', fontFamily: 'ui-monospace, monospace' }}>{r.dayStatus === 'Working' ? 'Active' : duration(r.minutes)}</Box> },
    { key: 'status', label: 'Status', value: (r) => r.dayStatus, render: (r) => <StatusChip label={r.dayStatus} tone={statusTone(r.dayStatus)} /> },
    { key: 'note', label: 'Note', value: (r) => r.note ?? '', hidden: true, long: true },
  ];

  return (
    <>
      <PageHeader icon={Clock} title="My Attendance" tone="var(--gn-success)"
        subtitle={data ? `Welcome back, ${data.profile.name}${data.profile.designation ? ` (${data.profile.designation})` : ''}` : 'Punch in, punch out and see your month at a glance.'}
        actions={<ShiftClock status={working ? 'PUNCHED IN' : done ? 'PUNCHED OUT' : pendingToday ? 'REQUEST PENDING' : 'NOT PUNCHED IN'} value={clock(elapsed)} inTime={today?.loginTime} outTime={today?.logoutTime} nowTime={now.time} progress={progress} working={working} />}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, px: 1.1, py: 0.3, borderRadius: '99px', bgcolor: 'rgba(255,255,255,.2)', color: 'var(--gn-ph-title)', fontSize: 12, fontWeight: 800, ':root[data-theme="dark"] &': { bgcolor: 'var(--gn-surface-3)' } }}>
          <Sparkles size={13} /> Daily Focus • Excellence
        </Box>
        <Typography sx={{ mt: 0.8, fontSize: { xs: 18, sm: 22 }, fontWeight: 800, color: 'var(--gn-ph-title)', letterSpacing: '-0.02em' }}>“{quoteOfDay(now.date)}”</Typography>
        <Typography sx={{ mt: 0.4, fontSize: 12.5, fontWeight: 700, color: 'var(--gn-ph-sub)', fontFamily: 'ui-monospace, monospace' }}>
          {new Date(`${now.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()} · {time12(now.time).replace(/(\d\d:\d\d)/, `$1:${now.time.slice(6, 8)}`)} IST
        </Typography>
      </PageHeader>

      {birthdaysToday.length > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, flexWrap: 'wrap', mb: 2, px: 2.2, py: 1.6, borderRadius: '18px', color: '#fff', background: 'linear-gradient(100deg, #f59e0b, #ec4899 55%, #6366f1)', boxShadow: 'var(--gn-shadow)' }}>
          <Box sx={{ width: 42, height: 42, borderRadius: '12px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.22)' }}><PartyPopper size={22} /></Box>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.08em', opacity: 0.9 }}>BIRTHDAY CELEBRATION TODAY AT GENNEXT!</Typography>
            <Typography sx={{ fontSize: 18, fontWeight: 800 }}>Happy Birthday {birthdaysToday.map((b) => `${b.name}${b.location ? ` (${b.location})` : ''}`).join(', ')}!</Typography>
          </Box>
          <Button size="small" onClick={() => setShowBirthdays(true)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.22)', '&:hover': { bgcolor: 'rgba(255,255,255,.32)' } }}>View all birthdays</Button>
        </Box>
      )}

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      {data?.missedPunchOut && (
        <Alert severity="warning" icon={<TriangleAlert size={20} />} sx={{ mb: 2, borderRadius: '16px', alignItems: 'center' }}
          action={<Button color="warning" variant="contained" size="small" onClick={() => askCorrection(data.missedPunchOut)}>Request correction</Button>}>
          <b>You didn’t punch out on {data.missedPunchOut.weekday}, {prettyDate(data.missedPunchOut.date)}</b> (punched in at {time12(data.missedPunchOut.loginTime)}). Send a correction so the day counts.
        </Alert>
      )}

      {/* ---------- Counters ---------- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 1.6 }}>
        <InsightCard icon={ListChecks} tone="var(--gn-info)" title={`${data?.counters.openTasks ?? 0} open assigned tasks`} detail="Open or in-progress activities" onClick={() => navigate('/projects')} />
        <InsightCard icon={Ticket} tone="var(--gn-violet)" title={`${data?.counters.openTickets ?? 0} open help-desk tickets`} detail="Raised by you, not yet closed" onClick={() => navigate('/tickets')} />
        <InsightCard icon={Briefcase} tone="var(--gn-warning)" title={`${data?.counters.pendingLeaves ?? 0} pending leave request${data?.counters.pendingLeaves === 1 ? '' : 's'}`} detail="Waiting for your manager" onClick={() => navigate('/leave')} />
        <InsightCard icon={UserRound} tone="var(--gn-success)" title={`Personal info: ${data?.counters.profileStatus ?? '—'}`} detail={data?.counters.profileStatus === 'Under review' ? 'HR is reviewing your changes' : 'Request changes from My Profile'} onClick={() => navigate('/profile')} />
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={CircleCheck} tone="var(--gn-success)" title={`${stats.present} present day${stats.present === 1 ? '' : 's'}`} detail={`${stats.half} half day${stats.half === 1 ? '' : 's'} · ${monthName(month)}`} />
        <InsightCard icon={Timer} tone="var(--gn-primary)" title={`${duration(stats.avg)} average`} detail={`Full day is ${settings?.fullDayHours ?? 8}h or more`} />
        <InsightCard icon={AlarmClock} tone={data?.latePattern.count ? 'var(--gn-warning)' : 'var(--gn-success)'} title={data?.latePattern.message ?? '—'} detail={`Late means after ${settings?.lateAfter ?? '09:45'} IST`} />
        <InsightCard icon={Hourglass} tone={stats.pending ? 'var(--gn-warning)' : 'var(--gn-info)'} title={`${stats.pending} request${stats.pending === 1 ? '' : 's'} pending`} detail={stats.issues ? `${stats.issues} day${stats.issues === 1 ? '' : 's'} need attention` : 'Nothing needs fixing'} />
      </Box>

      {/* ---------- Punch console ---------- */}
      <Box sx={{ ...panelSx, mb: 2.4 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2 }}>
          <Box>
            <Typography sx={{ fontSize: 17, fontWeight: 800, color: 'var(--gn-text)' }}>Daily Attendance Console</Typography>
            <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>Record your punch-in and punch-out with work mode and location. Times are in IST. Allow location access when your browser asks, so your device location is saved too.</Typography>
          </Box>
          <Box sx={{ px: 1.2, py: 0.5, borderRadius: '10px', bgcolor: 'var(--gn-surface-3)', fontFamily: 'ui-monospace, monospace', fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)', whiteSpace: 'nowrap' }}>{now.date}</Box>
        </Box>

        {loading && !data ? <Box sx={{ py: 3, display: 'grid', placeItems: 'center' }}><CircularProgress size={26} /></Box>
          : working && today ? (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.6, p: 2, borderRadius: '16px', border: '1px solid color-mix(in srgb, var(--gn-success) 35%, transparent)', bgcolor: 'color-mix(in srgb, var(--gn-success) 9%, transparent)' }}>
              <Box sx={{ flex: '1 1 260px' }}>
                <Typography sx={{ fontWeight: 800, color: 'var(--gn-success)' }}>Active shift running — {today.mode?.toUpperCase()} @ {today.location || '—'}</Typography>
                <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>Punched in at {time12(today.loginTime)}. Remember to punch out before you wrap up for the day.</Typography>
              </Box>
              <Autocomplete freeSolo size="small" options={data?.defaults.locations ?? []} inputValue={outLocation ?? today.location ?? ''} onInputChange={(_, v) => setOutLocation(v)} sx={{ flex: '1 1 180px' }}
                renderInput={(params) => <TextField {...params} label="Punch-out location" required />} />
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
              <Button variant="outlined" size="small" onClick={() => askCorrection(today)}>Something wrong?</Button>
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
                renderInput={(params) => <TextField {...params} label="Work location" required placeholder="e.g. Bangalore" />} />
              <TextField label="Shift note (optional)" placeholder="Today’s primary focus…" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button variant="contained" color="success" size="large" disabled={busy} onClick={() => void punchIn()}
                startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <LogIn size={18} />} sx={{ height: 56, px: 3.4, borderRadius: '14px', fontWeight: 800 }}>Punch In</Button>
            </Box>
          )}
      </Box>

      {/* ---------- Log + insights ---------- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0,1fr) 300px' }, gap: 2.4, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1.6 }}>
            <Typography sx={{ fontSize: 17, fontWeight: 800, color: 'var(--gn-text)', mr: 'auto' }}>My Attendance Log · {monthName(month)}</Typography>
            <Button size="small" variant="outlined" startIcon={<ChevronLeft size={16} />} onClick={() => changeMonth(-1)}>Previous</Button>
            <Button size="small" variant="outlined" endIcon={<ChevronRight size={16} />} disabled={month >= now.date.slice(0, 7)} onClick={() => changeMonth(1)}>Next</Button>
            <Box sx={{ display: 'flex', p: 0.4, borderRadius: '12px', bgcolor: 'var(--gn-surface-3)' }}>
              {(['list', 'calendar'] as const).map((v) => (
                <Button key={v} size="small" onClick={() => setView(v)} startIcon={v === 'list' ? <List size={15} /> : <CalendarDays size={15} />}
                  sx={{ borderRadius: '9px', px: 1.4, color: view === v ? 'var(--gn-primary-strong)' : 'var(--gn-text-3)', bgcolor: view === v ? 'var(--gn-surface)' : 'transparent', boxShadow: view === v ? 'var(--gn-shadow-sm)' : 'none' }}>
                  {v === 'list' ? 'List' : 'Calendar'}
                </Button>
              ))}
            </Box>
          </Box>
          {view === 'list'
            ? <DataTable rows={log} columns={columns} loading={loading} getKey={(r) => String(r.id)} exportName={`my-attendance-${month}`}
                filters={[{ key: 'mode', label: 'Mode', value: (r) => r.mode ?? '' }, { key: 'status', label: 'Status', value: (r) => r.dayStatus }]}
                searchPlaceholder="Search date, location or status…" emptyTitle="No attendance this month" emptyHint="Your punches for this month will appear here."
                rowActions={(r) => (['Missed Punch-out', 'Absent', 'Half Day'].includes(r.dayStatus) ? <Button size="small" onClick={() => askCorrection(r)}>Fix</Button> : null)} />
            : <MonthCalendar month={month} rows={log} today={now.date} onPick={(date, row) => askCorrection(row, date)} />}
        </Box>

        <Box sx={{ display: 'grid', gap: 2 }}>
          <Box sx={panelSx}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.4 }}>
              <Typography sx={{ ...panelTitle, mb: 0 }}><Cake size={14} /> Team birthdays</Typography>
              <Button size="small" onClick={() => setShowBirthdays(true)}>View calendar ({data?.birthdays.length ?? 0})</Button>
            </Box>
            <Box sx={{ display: 'grid', gap: 1 }}>
              {upcoming.length ? upcoming.map((b) => <BirthdayRow key={b.employeeId} b={b} />) : <Typography sx={{ fontSize: 13, color: 'var(--gn-text-muted)' }}>No birthdays in the next 30 days.</Typography>}
            </Box>
          </Box>
          <Box sx={panelSx}>
            <Typography sx={panelTitle}><MapPin size={14} /> Where you worked</Typography>
            <BarList items={stats.modes} format={(v) => `${v} day${v === 1 ? '' : 's'}`} />
          </Box>
          <Box sx={panelSx}>
            <Typography sx={panelTitle}><Sparkles size={14} /> Smart insights</Typography>
            <Box sx={{ display: 'grid', gap: 1.2, fontSize: 13.5, color: 'var(--gn-text-2)' }}>
              <Insight tone={data?.latePattern.count ? 'var(--gn-warning)' : 'var(--gn-success)'} text={data?.latePattern.message ?? '—'} />
              {stats.issues > 0 && <Insight tone="var(--gn-danger)" text={`${stats.issues} day${stats.issues === 1 ? '' : 's'} with a missed punch-out or marked absent — use Fix to raise a correction.`} />}
              {stats.avg > 0 && <Insight tone="var(--gn-primary)" text={stats.avg >= fullDayMin ? `Your average of ${duration(stats.avg)} meets the full-day mark.` : `Your average of ${duration(stats.avg)} is below the ${settings?.fullDayHours ?? 8}h full day.`} />}
              <Insight tone="var(--gn-text-3)" text={`Rules: full day ≥ ${settings?.fullDayHours ?? 8}h · half day ${settings?.halfDayHours ?? 4}–${settings?.fullDayHours ?? 8}h · late after ${settings?.lateAfter ?? '09:45'} IST · one punch-in per day.`} />
            </Box>
          </Box>
        </Box>
      </Box>

      <Dialog open={confirmOut} onClose={() => setConfirmOut(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Punch out now?</DialogTitle>
        <DialogContent>
          <Typography sx={{ color: 'var(--gn-text-2)' }}>
            You’ve worked <b>{duration(Math.floor(elapsed / 60))}</b> today. That counts as a <b>{elapsed / 60 >= halfDayMin ? 'Half Day' : 'Absent'}</b> — a full day needs {settings?.fullDayHours ?? 8} hours. You can only punch out once per day.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirmOut(false)}>Keep working</Button>
          <Button variant="contained" color="error" onClick={() => void punchOut()}>Punch out anyway</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={showBirthdays} onClose={() => setShowBirthdays(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}><Cake size={20} /> All company birthdays</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 1 }}>
          {(data?.birthdays ?? []).map((b) => <BirthdayRow key={b.employeeId} b={b} />)}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={() => setShowBirthdays(false)}>Close</Button></DialogActions>
      </Dialog>

      {correction !== null && <CorrectionDialog prefill={correction} today={now.date} onClose={() => setCorrection(null)}
        onSaved={(row) => { setCorrection(null); setNotice(`Correction for ${prettyDate(row.date)} sent for approval.`); void load(month); }} />}
    </>
  );
}

/* Dark navy shift card (same look in light and dark mode); the status dot carries the colour. */
const SHIFT_DOT: Record<string, string> = { 'PUNCHED IN': '#22c55e', 'PUNCHED OUT': '#38bdf8', 'REQUEST PENDING': '#fbbf24', 'NOT PUNCHED IN': '#fbbf24' };

function ShiftClock({ status, value, inTime, outTime, nowTime, progress, working }: { status: string; value: string; inTime?: string; outTime?: string; nowTime: string; progress: number; working: boolean }) {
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

function BirthdayRow({ b }: { b: Birthday }) {
  const today = b.daysUntil === 0;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.2, borderRadius: '14px', border: '1px solid', borderColor: today ? 'color-mix(in srgb, var(--gn-pink) 40%, transparent)' : 'var(--gn-border)', background: today ? 'linear-gradient(100deg, color-mix(in srgb, #f59e0b 12%, var(--gn-surface)), color-mix(in srgb, var(--gn-pink) 12%, var(--gn-surface)))' : 'var(--gn-surface-2)' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 800, fontSize: 13.5, color: 'var(--gn-text)' }}>{b.name}</Typography>
        <Typography noWrap sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{[b.designation, b.location].filter(Boolean).join(' • ') || '—'}</Typography>
      </Box>
      {today
        ? <Box sx={{ px: 1.1, py: 0.3, borderRadius: '99px', bgcolor: 'var(--gn-pink)', color: '#fff', fontSize: 11.5, fontWeight: 800 }}>Today!</Box>
        : <Box sx={{ textAlign: 'right' }}>
            <Typography sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 800, fontSize: 13, color: 'var(--gn-primary-strong)' }}>{prettyDate(b.date, false)}</Typography>
            <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-muted)' }}>in {b.daysUntil}d</Typography>
          </Box>}
    </Box>
  );
}

function ModeTag({ mode }: { mode?: string }) {
  if (!mode) return <span>—</span>;
  const tone = modeTone(mode);
  return <Box component="span" sx={{ px: 1, py: 0.3, borderRadius: '8px', fontSize: 11.5, fontWeight: 800, letterSpacing: '.03em', color: tone, bgcolor: `color-mix(in srgb, ${tone} 13%, transparent)` }}>{mode === 'Onsite' ? 'CLIENT SITE' : mode.toUpperCase()}</Box>;
}

function Insight({ tone, text }: { tone: string; text: string }) {
  return <Box sx={{ display: 'flex', gap: 1 }}><Box sx={{ width: 4, flexShrink: 0, borderRadius: 4, bgcolor: tone }} /><span>{text}</span></Box>;
}

function MonthCalendar({ month, rows, today, onPick }: { month: string; rows: AttendanceRow[]; today: string; onPick: (date: string, row?: AttendanceRow) => void }) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
  const byDate = new Map<string, AttendanceRow>();
  [...rows].reverse().forEach((r) => byDate.set(r.date, r));
  const cells = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const color = (s: string) => `var(--gn-${statusTone(s) === 'neutral' ? 'text-3' : statusTone(s)})`;
  return (
    <Box sx={panelSx}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0,1fr))', gap: 0.8 }}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <Typography key={d} sx={{ textAlign: 'center', fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)' }}>{d}</Typography>)}
        {cells.map((date, i) => {
          if (!date) return <Box key={`blank-${i}`} />;
          const row = byDate.get(date);
          const weekend = [5, 6].includes((offset + Number(date.slice(8)) - 1) % 7);
          const future = date > today;
          const fixable = !future && !weekend && (!row || ['Missed Punch-out', 'Absent', 'Half Day'].includes(row.dayStatus));
          const tone = row ? color(row.dayStatus) : 'var(--gn-border-strong)';
          return (
            <Tooltip key={date} title={row ? `${row.dayStatus} · ${time12(row.loginTime)} → ${time12(row.logoutTime)}${fixable ? ' · click to request a fix' : ''}` : future ? '' : weekend ? 'Weekend' : 'No punch · click to request a correction'}>
              <Box component={fixable ? 'button' : 'div'} type={fixable ? 'button' : undefined} onClick={fixable ? () => onPick(date, row) : undefined}
                sx={{ minHeight: 78, p: 0.9, textAlign: 'left', fontFamily: 'inherit', borderRadius: '12px', cursor: fixable ? 'pointer' : 'default', color: 'var(--gn-text)',
                  border: '1.5px solid', borderColor: date === today ? 'var(--gn-primary)' : row ? `color-mix(in srgb, ${tone} 40%, transparent)` : 'var(--gn-border)',
                  bgcolor: row ? `color-mix(in srgb, ${tone} 9%, var(--gn-surface))` : weekend || future ? 'var(--gn-surface-2)' : 'var(--gn-surface)', opacity: future ? 0.5 : 1,
                  '&:hover': fixable ? { borderColor: 'var(--gn-primary)' } : undefined }}>
                <Box sx={{ fontSize: 13, fontWeight: 800 }}>{Number(date.slice(8))}</Box>
                {row ? (
                  <>
                    <Box sx={{ fontSize: 11, fontWeight: 800, color: tone, lineHeight: 1.3 }}>{row.dayStatus}</Box>
                    <Box sx={{ fontSize: 11, color: 'var(--gn-text-3)' }}>{row.dayStatus === 'Working' ? 'Active' : duration(row.minutes)}{row.late ? ' · late' : ''}</Box>
                  </>
                ) : !future && !weekend && <Box sx={{ fontSize: 11, color: 'var(--gn-text-muted)' }}>No punch</Box>}
              </Box>
            </Tooltip>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.6, mt: 1.6 }}>
        {['Present', 'Half Day', 'Working', 'Request Pending', 'Missed Punch-out'].map((s) => (
          <Box key={s} sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontSize: 12, fontWeight: 700, color: 'var(--gn-text-3)' }}><Box sx={{ width: 10, height: 10, borderRadius: 3, bgcolor: color(s) }} />{s}</Box>
        ))}
      </Box>
    </Box>
  );
}
