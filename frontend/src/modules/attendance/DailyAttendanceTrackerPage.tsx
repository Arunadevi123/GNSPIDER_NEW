import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, TextField, Tooltip, Typography } from '@mui/material';
import { AlarmClock, CircleCheck, Clock, LogOut, MapPin, RefreshCw, TriangleAlert, Timer, UserX, Users } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { InsightCard, SmartSearch } from '../../components/ui/smart';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';
import DeviceLocation from './DeviceLocation';
import LocationPopover from './LocationPopover';
import { attendanceApi, duration, istNow, modeTone, prettyDate, statusTone, time12, type Tracker, type TrackerPerson } from './attendanceApi';

type Focus = '' | 'Working' | 'Logged Out' | 'Not Logged In';

export default function DailyAttendanceTrackerPage() {
  const [data, setData] = useState<Tracker | null>(null);
  const [date, setDate] = useState(() => istNow().date);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState<Focus>('');
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [refreshedAt, setRefreshedAt] = useState('');

  const load = useCallback((d: string) => {
    return attendanceApi.tracker(d).then((t) => { setData(t); setRefreshedAt(istNow().time); setError(''); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load the tracker.')).finally(() => setLoading(false));
  }, []);
  useEffect(() => { void load(date); }, [date, load]);
  // Live: refresh every minute while looking at today.
  useEffect(() => {
    if (!data?.isToday) return;
    const t = window.setInterval(() => void load(date), 60_000);
    return () => window.clearInterval(t);
  }, [data?.isToday, date, load]);

  const people = useMemo(() => data?.people ?? [], [data]);
  const tokens = useMemo(() => understandQuery(query.replace(/\b(today|right now|now|currently)\b/gi, ' '), [
    { key: 'employee', label: 'Employee', values: people.map((p) => p.employeeName), firstNameMatch: true },
    { key: 'location', label: 'Location', values: people.map((p) => p.location ?? '') },
    { key: 'designation', label: 'Designation', values: people.map((p) => p.designation ?? '') },
  ], [
    { re: /\b(not logged in|not punched in|absent|missing today|yet to (log|punch) in)\b/, key: 'status', label: 'Status', value: 'Not Logged In' },
    { re: /\b(logged out|punched out|left)\b/, key: 'status', label: 'Status', value: 'Logged Out' },
    { re: /\b(working|working now|online|in office now)\b/, key: 'status', label: 'Status', value: 'Working' },
    { re: /\b(wfh|work from home|from home|remote)\b/, key: 'mode', label: 'Mode', value: 'WFH' },
    { re: /\b(onsite|on site|client|client site)\b/, key: 'mode', label: 'Mode', value: 'Onsite' },
    { re: /\b(office)\b/, key: 'mode', label: 'Mode', value: 'Office' },
    { re: /\b(late|late comers?|came late)\b/, key: 'late', label: 'Show', value: 'Late today' },
    { re: /\b(miss(ed|ing)? punch.?outs?|forgot to punch out|often miss)\b/, key: 'missed', label: 'Show', value: 'Often miss punch-out' },
  ]).filter((t) => !removed.includes(`${t.key}:${t.value}`)), [query, people, removed]);

  const shown = useMemo(() => people.filter((p) => (!focus || p.status === focus) && tokens.every((t) => {
    switch (t.key) {
      case 'employee': return p.employeeName === t.value;
      case 'location': return p.location === t.value;
      case 'designation': return p.designation === t.value;
      case 'status': return p.status === t.value;
      case 'mode': return p.mode === t.value;
      case 'late': return p.late;
      case 'missed': return p.missedPunchOuts30 >= 2;
      default: return `${p.employeeId} ${p.employeeName} ${p.designation} ${p.location} ${p.mode}`.toLowerCase().includes(t.value);
    }
  })), [people, focus, tokens]);

  const working = people.filter((p) => p.status === 'Working');
  const out = people.filter((p) => p.status === 'Logged Out');
  const notIn = people.filter((p) => p.status === 'Not Logged In');
  const late = people.filter((p) => p.late);
  const longest = [...people].filter((p) => p.minutes != null).sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0)).slice(0, 3);
  const oftenMissing = [...people].filter((p) => p.missedPunchOuts30 >= 2).sort((a, b) => b.missedPunchOuts30 - a.missedPunchOuts30).slice(0, 4);
  const present = working.length + out.length;
  const expected = people.length;
  const pct = expected ? Math.round((present / expected) * 100) : 0;

  const columns: Column<TrackerPerson>[] = [
    { key: 'employeeId', label: 'Emp ID', value: (p) => p.employeeId, render: (p) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontSize: 12.5, fontWeight: 800, color: 'var(--gn-primary-strong)' }}>{p.employeeId}</Box> },
    { key: 'name', label: 'Employee name', value: (p) => p.employeeName, render: (p) => <NameCell name={p.employeeName} sub={p.designation || undefined} /> },
    { key: 'designation', label: 'Designation', value: (p) => p.designation ?? '', hidden: true },
    { key: 'status', label: 'Status', value: (p) => p.status, render: (p) => <StatusChip label={p.status} tone={statusTone(p.status)} /> },
    { key: 'location', label: 'Location / mode', value: (p) => `${p.location ?? ''} ${p.mode ?? ''}`, render: (p) => {
      const cell = (
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, whiteSpace: 'nowrap' }}>
          <MapPin size={14} color={p.checkInGps ? 'var(--gn-success)' : 'var(--gn-text-3)'} />{p.location || '—'}
          {p.mode && <Box component="span" sx={{ px: 0.8, py: 0.2, borderRadius: '7px', fontSize: 11, fontWeight: 800, color: modeTone(p.mode), bgcolor: `color-mix(in srgb, ${modeTone(p.mode)} 13%, transparent)` }}>{p.mode === 'Onsite' ? 'CLIENT_SITE' : p.mode.toUpperCase()}</Box>}
        </Box>);
      return p.loginTime
        ? <Tooltip title="Click to see the current location address"><span><LocationPopover title="Punch-in location" entered={p.location} mode={p.mode} time={time12(p.loginTime)} gps={p.checkInGps} address={p.checkInAddress}>{cell}</LocationPopover></span></Tooltip>
        : cell;
    } },
    { key: 'outLocation', label: 'Punch-out location', value: (p) => p.checkOutLocation ?? '', render: (p) => (p.logoutTime
      ? <LocationPopover title="Punch-out location" entered={p.checkOutLocation} time={time12(p.logoutTime)} gps={p.checkOutGps} address={p.checkOutAddress}>
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, whiteSpace: 'nowrap' }}><MapPin size={14} color={p.checkOutGps ? 'var(--gn-success)' : 'var(--gn-text-3)'} />{p.checkOutLocation || '—'}</Box>
        </LocationPopover>
      : '—') },
    { key: 'inCurrent', label: 'Punch-in current location', value: (p) => p.checkInAddress ?? '', hidden: true,
      render: (p) => (p.loginTime ? <DeviceLocation gps={p.checkInGps} address={p.checkInAddress} label="Punch-in current location" /> : '—') },
    { key: 'outCurrent', label: 'Punch-out current location', value: (p) => p.checkOutAddress ?? '', hidden: true,
      render: (p) => (p.logoutTime ? <DeviceLocation gps={p.checkOutGps} address={p.checkOutAddress} label="Punch-out current location" /> : '—') },
    { key: 'in', label: 'Punch in', value: (p) => time12(p.loginTime), render: (p) => (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontFamily: 'ui-monospace, monospace', fontWeight: 700, color: p.late ? 'var(--gn-warning)' : 'inherit' }}>
        <Clock size={13} />{time12(p.loginTime)}{p.late && <Tooltip title={`After ${data?.settings.lateAfter ?? '09:45'} IST`}><Box component="span" sx={{ fontSize: 10.5, fontWeight: 800 }}>LATE</Box></Tooltip>}
      </Box>) },
    { key: 'out', label: 'Punch out', value: (p) => time12(p.logoutTime), render: (p) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700 }}>{time12(p.logoutTime)}</Box> },
    { key: 'hours', label: 'Hours', value: (p) => duration(p.minutes), render: (p) => <Box sx={{ fontWeight: 800, color: 'var(--gn-primary-strong)' }}>{duration(p.minutes)}{p.status === 'Working' && p.minutes != null ? ' ⏱' : ''}</Box> },
    { key: 'missed', label: 'Missed punch-outs (30d)', value: (p) => p.missedPunchOuts30, align: 'center', hidden: true },
  ];

  return (
    <>
      <PageHeader icon={Users} title="Live Team Status" tone="var(--gn-accent)"
        subtitle={`Real-time punch status of your team · ${data ? prettyDate(data.date) : '…'}${refreshedAt ? ` · updated ${time12(refreshedAt)}` : ''}`}
        actions={<>
          <TextField type="date" size="small" value={date} onChange={(e) => { if (e.target.value) { setLoading(true); setDate(e.target.value); } }} slotProps={{ htmlInput: { max: istNow().date, 'aria-label': 'Date' } }}
            sx={{ bgcolor: 'var(--gn-surface)', borderRadius: '12px', '& fieldset': { border: 0 } }} />
          <Button variant="contained" startIcon={<RefreshCw size={16} />} onClick={() => { setLoading(true); void load(date); }} disabled={loading}>Refresh</Button>
        </>}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “who is WFH today” or “late in Pune”"
          examples={['who is WFH today', 'late', 'not logged in', 'often miss punch-out']} />
      </PageHeader>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data?.weekend && <Alert severity="info" sx={{ mb: 2 }}>{prettyDate(data.date)} is a weekend — most people won’t punch in.</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Users} tone="var(--gn-primary)" title={`${people.length} total active staff`} detail="Show everyone" active={focus === ''} onClick={() => setFocus('')} />
        <InsightCard icon={CircleCheck} tone="var(--gn-success)" title={`${working.length} working now`} detail={data?.isToday ? 'Punched in, not yet out' : 'No punch-out recorded'} active={focus === 'Working'} onClick={() => setFocus((f) => (f === 'Working' ? '' : 'Working'))} />
        <InsightCard icon={LogOut} tone="var(--gn-info)" title={`${out.length} punched out`} detail="Day completed" active={focus === 'Logged Out'} onClick={() => setFocus((f) => (f === 'Logged Out' ? '' : 'Logged Out'))} />
        <InsightCard icon={UserX} tone="var(--gn-warning)" title={`${notIn.length} not logged in`} detail="No punch yet" active={focus === 'Not Logged In'} onClick={() => setFocus((f) => (f === 'Not Logged In' ? '' : 'Not Logged In'))} />
      </Box>

      {/* ---------- Team insights ---------- */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Users size={14} /> Present vs expected</Typography>
          <Typography sx={{ fontSize: 28, fontWeight: 800, color: 'var(--gn-text)' }}>{present} <Box component="span" sx={{ fontSize: 15, color: 'var(--gn-text-3)' }}>of {expected}</Box></Typography>
          <Box sx={{ height: 10, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden', my: 1 }}><Box sx={{ width: `${pct}%`, height: '100%', background: 'var(--gn-gradient)', transition: 'width .6s' }} /></Box>
          <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{pct}% punched in · {late.length} late after {data?.settings.lateAfter ?? '09:45'}</Typography>
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Timer size={14} /> Longest shifts</Typography>
          {longest.length ? longest.map((p, i) => (
            <Box key={p.employeeId} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.6, borderTop: i ? '1px dashed var(--gn-border)' : 0 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 13.5, color: 'var(--gn-text)' }}>{p.employeeName}</Typography>
              <Typography sx={{ fontWeight: 800, fontSize: 13.5, color: 'var(--gn-primary-strong)' }}>{duration(p.minutes)}{p.status === 'Working' ? ' · live' : ''}</Typography>
            </Box>)) : <Typography sx={{ fontSize: 13, color: 'var(--gn-text-muted)' }}>No shifts yet.</Typography>}
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><TriangleAlert size={14} /> Often miss punch-out (30 days)</Typography>
          {oftenMissing.length ? oftenMissing.map((p, i) => (
            <Box key={p.employeeId} component="button" type="button" onClick={() => setQuery(p.employeeName)}
              sx={{ display: 'flex', width: '100%', justifyContent: 'space-between', py: 0.6, px: 0, border: 0, borderTop: i ? '1px dashed var(--gn-border)' : 0, bgcolor: 'transparent', fontFamily: 'inherit', cursor: 'pointer' }}>
              <Typography sx={{ fontWeight: 700, fontSize: 13.5, color: 'var(--gn-text)' }}>{p.employeeName}</Typography>
              <Typography sx={{ fontWeight: 800, fontSize: 13.5, color: 'var(--gn-danger)' }}>{p.missedPunchOuts30}×</Typography>
            </Box>)) : <Typography sx={{ fontSize: 13, color: 'var(--gn-text-muted)', display: 'flex', alignItems: 'center', gap: 0.6 }}><AlarmClock size={14} /> Everyone punches out properly.</Typography>}
        </Box>
      </Box>

      <DataTable rows={shown} columns={columns} loading={loading} getKey={(p) => p.employeeId} exportName={`live-team-status-${date}`}
        filters={[{ key: 'mode', label: 'Mode', value: (p) => p.mode ?? '' }, { key: 'location', label: 'Location', value: (p) => p.location ?? '' }]}
        searchPlaceholder="Search by Emp ID, name, designation or location…" pageSizes={[25, 50, 100]}
        emptyTitle="Nobody matches" emptyHint="Clear the search or the status filter to see everyone." />
    </>
  );
}
