import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, FormControl, MenuItem, Select, Tooltip, Typography } from '@mui/material';
import { CalendarDays, ClipboardList, Clock, Hourglass, Layers, UserX } from 'lucide-react';
import { projectApi, workforceApi, type AssignedProject, type WorkforceRecord } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { BarList, InsightCard, SmartSearch } from '../../components/ui/smart';
import ActivityFeed from '../dashboard/ActivityFeed';
import { buildFeed } from '../dashboard/feedData';
import { useAuth } from '../../contexts/useAuth';
import { useNavigate } from 'react-router-dom';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';

type SummaryRow = {
  id: number; employeeId: string; projectType: string; shortCode: string; projectName: string; manager: string; employee: string;
  activity: string; activitySummary: string; hours: string; hoursNum: number; status: string; date: string; projectStatus: string;
};

const value = (record: WorkforceRecord, key: string) => String(record[key] ?? '').trim();
const isPending = (s: string) => /pend|submit|review|wait/i.test(s);
const shortDate = (d: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export default function DsrSummaryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<AssignedProject[]>([]);
  const [sourceRows, setSourceRows] = useState<WorkforceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [selectedExportMonth, setSelectedExportMonth] = useState('');
  const [timesheetMonths, setTimesheetMonths] = useState<{ month: string; entryCount: number; approvedCount: number }[]>([]);
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [focus, setFocus] = useState<'' | 'pending' | 'long' | 'quiet'>('');
  const [day, setDay] = useState('');

  const [leaveRows, setLeaveRows] = useState<WorkforceRecord[]>([]);
  const [wfhRows, setWfhRows] = useState<WorkforceRecord[]>([]);
  useEffect(() => {
    workforceApi.leaveRequests().then(setLeaveRows).catch(() => setLeaveRows([]));
    workforceApi.wfhRequests().then(setWfhRows).catch(() => setWfhRows([]));
  }, []);
  useEffect(() => {
    Promise.all([workforceApi.dsr(), projectApi.assigned()])
      .then(([reports, assignedProjects]) => { setSourceRows(reports); setProjects(assignedProjects); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load the DSR summary.'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!user?.id) {
      setTimesheetMonths([]);
      setSelectedExportMonth('');
      return;
    }
    workforceApi.dsrTimesheetMonths()
      .then((months) => {
        setTimesheetMonths(months);
        setSelectedExportMonth((current) => current && months.some((item) => item.month === current)
          ? current
          : months[0]?.month ?? '');
      })
      .catch((reason: unknown) => {
        setTimesheetMonths([]);
        setExportError(reason instanceof Error ? reason.message : 'Unable to load your submitted timesheet months.');
      });
  }, [user?.id]);

  const rows = useMemo<SummaryRow[]>(() => {
    const projectMap = new Map(projects.map((item) => [(item.projectName || '').trim().toLowerCase(), item]));
    return sourceRows.map((record, index) => {
      const projectName = value(record, 'project');
      const projectInfo = projectMap.get(projectName.toLowerCase());
      const hours = value(record, 'workHours') || '0';
      return {
        id: Number(record.id ?? index),
        employeeId: value(record, 'employeeId'),
        projectType: projectInfo?.projectType || '-',
        shortCode: projectInfo?.projectId || '-',
        projectName: projectName || '-',
        manager: value(record, 'reportingManager') || '-',
        employee: value(record, 'employeeName') || '-',
        activity: value(record, 'projectTask') || value(record, 'projectTaskSummary') || '-',
        activitySummary: value(record, 'projectTaskSummary') || '-',
        hours, hoursNum: Number.parseFloat(hours) || 0,
        status: value(record, 'status') || '-',
        date: value(record, 'date').slice(0, 10),
        projectStatus: projectInfo?.status || '-',
      };
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [sourceRows, projects]);

  const exportMonths = useMemo(() => timesheetMonths
    .filter((item) => /^\d{4}-\d{2}$/.test(item.month))
    .map((item) => item.month), [timesheetMonths]);
  const monthOptionLabel = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const monthRows = useMemo(() => selectedExportMonth
    ? rows.filter((row) => row.date.startsWith(selectedExportMonth))
    : rows, [rows, selectedExportMonth]);
  const latest = monthRows[0]?.date ?? '';
  const selectedMonthStatus = timesheetMonths.find((item) => item.month === selectedExportMonth);
  const selectedMonthEntries = Number(selectedMonthStatus?.entryCount ?? 0);
  const selectedMonthApproved = selectedMonthEntries > 0
    && Number(selectedMonthStatus?.approvedCount ?? 0) === selectedMonthEntries;
  /** People whose most recent DSR is more than 7 days before the newest report in the system. */
  const quietPeople = useMemo(() => {
    if (!latest) return new Set<string>();
    const last = new Map<string, string>();
    monthRows.forEach((r) => { if (r.employee !== '-' && (!last.has(r.employee) || r.date > last.get(r.employee)!)) last.set(r.employee, r.date); });
    const cutoff = new Date(`${latest}T00:00:00`); cutoff.setDate(cutoff.getDate() - 7);
    const iso = cutoff.toISOString().slice(0, 10);
    return new Set([...last.entries()].filter(([, d]) => d < iso).map(([p]) => p));
  }, [monthRows, latest]);

  const tokens = useMemo(() => understandQuery(query, [
    { key: 'project', label: 'Project', values: monthRows.map((r) => r.projectName) },
    { key: 'status', label: 'DSR status', values: monthRows.map((r) => r.status) },
    { key: 'employee', label: 'Employee', values: monthRows.map((r) => r.employee), firstNameMatch: true },
    { key: 'manager', label: 'Manager', values: monthRows.map((r) => r.manager) },
    { key: 'type', label: 'Type', values: monthRows.map((r) => r.projectType) },
  ], [
    { re: /\b(pending|waiting|not approved|to review)\b/, key: 'focus', label: 'Show', value: 'Pending' },
    { re: /\b(long days?|overtime|more than 9)\b/, key: 'focus', label: 'Show', value: 'Long days' },
    { re: /\b(quiet|missing|not reporting|inactive)\b/, key: 'focus', label: 'Show', value: 'Not reporting' },
    { re: /\b(today)\b/, key: 'when', label: 'When', value: 'Latest day' },
    { re: /\b(this week|last 7 days|week)\b/, key: 'when', label: 'When', value: 'Last 7 days' },
  ], true).filter((t) => !removed.includes(`${t.key}:${t.value}`)), [query, monthRows, removed]);

  const tokenFocus = tokens.find((t) => t.key === 'focus')?.value;
  const activeFocus = focus || (tokenFocus === 'Pending' ? 'pending' : tokenFocus === 'Long days' ? 'long' : tokenFocus === 'Not reporting' ? 'quiet' : '');
  const weekAgo = useMemo(() => { if (!latest) return ''; const d = new Date(`${latest}T00:00:00`); d.setDate(d.getDate() - 6); return d.toISOString().slice(0, 10); }, [latest]);

  const shown = useMemo(() => monthRows.filter((r) => tokens.every((t) => {
    switch (t.key) {
      case 'project': return r.projectName === t.value;
      case 'status': return r.status === t.value;
      case 'employee': return r.employee === t.value;
      case 'manager': return r.manager === t.value;
      case 'type': return r.projectType === t.value;
      case 'month': return r.date.slice(5, 7) === t.value;
      case 'yearMonth': return r.date.startsWith(t.value);
      case 'when': return t.value === 'Latest day' ? r.date === latest : r.date >= weekAgo;
      case 'focus': return true;
      default: return `${r.projectName} ${r.employee} ${r.manager} ${r.activity} ${r.status} ${r.shortCode}`.toLowerCase().includes(t.value);
    }
  }) && (!day || r.date === day)
    && (activeFocus === 'pending' ? isPending(r.status) : activeFocus === 'long' ? r.hoursNum > 9 : activeFocus === 'quiet' ? quietPeople.has(r.employee) : true)),
  [monthRows, tokens, day, activeFocus, quietPeople, latest, weekAgo]);

  const hours = shown.reduce((s, r) => s + r.hoursNum, 0);
  const pending = shown.filter((r) => isPending(r.status)).length;
  const longDays = shown.filter((r) => r.hoursNum > 9).length;
  const byProject = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((r) => m.set(r.projectName, (m.get(r.projectName) ?? 0) + r.hoursNum));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([label, v]) => ({ label, value: v }));
  }, [shown]);
  /** Last 21 calendar days ending at the newest report: how many DSRs were filed each day. */
  const strip = useMemo(() => {
    if (!latest) return [];
    const counts = new Map<string, number>();
    monthRows.forEach((r) => counts.set(r.date, (counts.get(r.date) ?? 0) + 1));
    const out: { date: string; count: number; weekend: boolean }[] = [];
    for (let i = 20; i >= 0; i--) {
      const d = new Date(`${latest}T00:00:00`); d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      out.push({ date: iso, count: counts.get(iso) ?? 0, weekend: d.getDay() === 0 || d.getDay() === 6 });
    }
    return out;
  }, [monthRows, latest]);
  const stripMax = Math.max(1, ...strip.map((s) => s.count));
  const activeProject = tokens.find((t) => t.key === 'project')?.value;

  const feed = useMemo(() => buildFeed({
    leaves: leaveRows, wfh: wfhRows, dsr: sourceRows, profiles: [], selfName: user?.name,
    leavePath: user?.role === 'EMPLOYEE' ? '/leave' : user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'TEAM_MANAGER' ? '/leave-approvals' : '/leave-summary', wfhPath: user?.role === 'EMPLOYEE' ? '/wfh-request' : '/wfh-summary',
    dsrPath: user?.role === 'EMPLOYEE' ? '/reports' : '/dsr-summary',
  }), [leaveRows, wfhRows, sourceRows, user?.name, user?.role]);

  // Same headings and order as the original DSR Summary screen.
  const columns: Column<SummaryRow>[] = [
    { key: 'type', label: 'Project Type', value: (r) => r.projectType, render: (r) => (r.projectType !== '-' ? <Box sx={{ display: 'inline-flex', px: 1, py: 0.3, borderRadius: '8px', fontSize: 12, fontWeight: 800, bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-primary-strong)' }}>{r.projectType}</Box> : <Box sx={{ color: 'var(--gn-text-muted)' }}>—</Box>) },
    { key: 'code', label: 'Project Short Code', value: (r) => r.shortCode, render: (r) => <Box sx={{ fontWeight: 700, color: 'var(--gn-text-2)', whiteSpace: 'nowrap' }}>{r.shortCode !== '-' ? r.shortCode : '—'}</Box> },
    { key: 'project', label: 'Project Name', value: (r) => r.projectName, render: (r) => <Box sx={{ fontWeight: 800 }}>{r.projectName}</Box> },
    { key: 'manager', label: 'Manager Name', value: (r) => r.manager },
    { key: 'employee', label: 'Employee Name', value: (r) => r.employee, render: (r) => <Box sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{r.employee}</Box> },
    { key: 'activity', label: 'Activity', value: (r) => r.activity, long: true, width: 180 },
    { key: 'hours', label: 'Work Hours', value: (r) => r.hoursNum, align: 'center', render: (r) => <Box sx={{ fontWeight: 800, color: r.hoursNum > 9 ? 'var(--gn-danger)' : 'var(--gn-text)' }}>{r.hours}</Box> },
    { key: 'status', label: 'DSR Status', value: (r) => (r.status === '-' ? 'No status' : r.status), render: (r) => (r.status === '-' ? <Box sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-muted)' }}>No status</Box> : <StatusChip label={r.status} />) },
    { key: 'date', label: 'DSR Date', value: (r) => r.date, render: (r) => <Box sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{shortDate(r.date)}</Box> },
  ];

  const exportTimesheet = async () => {
    if (!selectedExportMonth) return;
    setExportError('');
    try {
      const { blob, filename } = await workforceApi.exportDsrTimesheet(selectedExportMonth);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : 'Unable to download this timesheet.');
    }
  };

  return (
    <>
      <PageHeader icon={ClipboardList} title="DSR Summary" subtitle={loading ? 'Reading every daily status report…' : `${monthRows.length.toLocaleString()} reports${selectedExportMonth ? ` · ${monthOptionLabel(selectedExportMonth)}` : ''} · newest ${shortDate(latest)}`}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “pending this week” or “ARDC long days”"
          examples={['pending this week', 'long days', 'not reporting']} />
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {exportError && <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setExportError('')}>{exportError}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Clock} tone="var(--gn-primary)" title={`${Math.round(hours).toLocaleString()} hours reported`} detail={`${shown.length.toLocaleString()} reports · ${new Set(shown.map((r) => r.employee)).size} people`} />
        <InsightCard icon={Hourglass} tone="var(--gn-warning)" title={`${pending.toLocaleString()} waiting for review`} detail="Click to see only pending DSRs" active={activeFocus === 'pending'} onClick={() => setFocus((f) => (f === 'pending' ? '' : 'pending'))} />
        <InsightCard icon={Layers} tone="var(--gn-danger)" title={`${longDays} long days`} detail="Single reports above 9 hours" active={activeFocus === 'long'} onClick={() => setFocus((f) => (f === 'long' ? '' : 'long'))} />
        <InsightCard icon={UserX} tone="var(--gn-t4, var(--gn-primary))" title={`${quietPeople.size} not reporting lately`} detail="No DSR in the 7 days before the newest one" active={activeFocus === 'quiet'} onClick={() => setFocus((f) => (f === 'quiet' ? '' : 'quiet'))} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '2fr 3fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Layers size={14} /> Where the hours go · click a project</Typography>
          {byProject.length ? <BarList items={byProject} active={activeProject} onPick={(p) => { setRemoved([]); setQuery(activeProject === p ? '' : p.toLowerCase()); }} format={(v) => `${Math.round(v)}h`} /> : <Typography sx={{ color: 'var(--gn-text-3)' }}>Nothing in this view.</Typography>}
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><CalendarDays size={14} /> Reports filed · last 3 weeks {day && <Box component="button" type="button" onClick={() => setDay('')} sx={{ ml: 'auto', border: 0, bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-primary-strong)', borderRadius: '99px', px: 1.2, py: 0.3, fontFamily: 'inherit', fontWeight: 800, fontSize: 11.5, cursor: 'pointer', textTransform: 'none', letterSpacing: 0 }}>{shortDate(day)} ✕</Box>}</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(21, 1fr)', alignItems: 'end', gap: 0.6, height: 170 }}>
            {strip.map((s, i) => (
              <Tooltip key={s.date} title={`${shortDate(s.date)} · ${s.count} report${s.count === 1 ? '' : 's'}`}>
                <Box component="button" type="button" onClick={() => setDay((d) => (d === s.date ? '' : s.date))} sx={{ p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 0.5 }}>
                  <Box sx={{ width: '100%', height: `${Math.max(3, (s.count / stripMax) * 100)}%`, borderRadius: '7px 7px 3px 3px', background: day === s.date ? 'var(--gn-primary-strong)' : s.weekend ? 'var(--gn-surface-3)' : 'var(--gn-gradient)', opacity: day && day !== s.date ? 0.4 : 1, transformOrigin: 'bottom', animation: 'gn-grow .5s ease both', animationDelay: `${i * 25}ms`, '@keyframes gn-grow': { from: { transform: 'scaleY(0)' }, to: { transform: 'scaleY(1)' } } }} />
                  <Typography component="span" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.05, gap: 0.2, fontSize: 9, fontWeight: 700, color: s.weekend ? 'var(--gn-text-muted)' : 'var(--gn-text-3)' }}>
                    <Box component="span">{new Date(`${s.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</Box>
                    <Box component="span">{Number(s.date.slice(8))}</Box>
                  </Typography>
                </Box>
              </Tooltip>
            ))}
          </Box>
        </Box>
      </Box>

      <Box sx={{ ...panelSx, mb: 2.4 }}>
        <ActivityFeed events={feed} holidays={[]} onOpen={(path) => navigate(path)} />
      </Box>

      {selectedExportMonth && selectedMonthEntries > 0 && !selectedMonthApproved && <Alert severity="info" sx={{ mb: 1.5 }}>
        The {monthOptionLabel(selectedExportMonth)} timesheet will be available after the reporting manager approves all {selectedMonthEntries} DSR {selectedMonthEntries === 1 ? 'entry' : 'entries'}.
      </Alert>}

      <DataTable rows={shown} columns={columns} loading={loading} exportName="dsr-summary" getKey={(r, i) => `${r.id}-${i}`}
        exportLabel="Export" exportDisabled={!selectedMonthApproved} exportExtra={
          <FormControl size="small" sx={{ minWidth: { xs: 130, sm: 158 } }}>
            <Select value={selectedExportMonth} displayEmpty onChange={(event) => setSelectedExportMonth(event.target.value)} inputProps={{ 'aria-label': 'Timesheet export month' }} sx={{ height: 38, borderRadius: '10px', bgcolor: 'var(--gn-surface)', fontSize: 13, '& .MuiSelect-select': { py: 0.8 } }}>
              <MenuItem value="" disabled>Select month</MenuItem>
              {exportMonths.map((month) => <MenuItem key={month} value={month}>{monthOptionLabel(month)}</MenuItem>)}
              {!exportMonths.length && <MenuItem value="" disabled>No submitted months</MenuItem>}
            </Select>
          </FormControl>
        } exportAction={() => void exportTimesheet()}
        filters={[{ key: 'project', label: 'Project', value: (r) => r.projectName }, { key: 'status', label: 'DSR status', value: (r) => r.status }, { key: 'employee', label: 'Employee', value: (r) => r.employee }]}
        dateFilter={{ label: 'DSR date', value: (r) => r.date }}
        emptyTitle="No reports match" emptyHint="Try removing a chip from the smart search above." />
    </>
  );
}
