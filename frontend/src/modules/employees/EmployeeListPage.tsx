import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Alert, Autocomplete, Avatar, Box, Button, Checkbox, Chip, ListItemText, MenuItem, Skeleton, TextField, Tooltip, Typography } from '@mui/material';
import { AlertTriangle, Briefcase, LayoutGrid, Mail, MapPin, Rows3, Sparkle, UserCheck, UserMinus, UserPlus, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { employeeApi, employeeDetailsApi } from '../../api/authApi';
import type { UserRole } from '../../config/navigation';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { BarList, InsightCard, SmartSearch } from '../../components/ui/smart';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';

interface Employee {
  id: string; firstName: string; email: string; department: string; designation: string; location: string;
  joinDate: string; joinIso: string; status: 'Working' | 'Resigned'; lastDay: string;
}

const blank = { employeeId: '', firstName: '', email: '', password: '', department: 'Engineering', designation: '', location: 'Chennai', reportingManager: '', dateOfJoining: '', roles: ['EMPLOYEE'] as UserRole[] };
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ROLE_OPTIONS = ['ADMIN', 'HR', 'EMPLOYEE', 'PROJECT_MANAGER', 'MANAGER', 'TEAM_MANAGER'] as const;
const roleLabel = (role: UserRole) => (role === 'MANAGER' ? 'Delivery Manager' : role === 'TEAM_MANAGER' ? 'Manager' : role.replace('_', ' '));
const NOT_SET = 'Not set';
const text = (value: unknown, fallback = NOT_SET) => (value == null || String(value).trim() === '' ? fallback : String(value));
const toIso = (value: unknown) => { if (!value) return ''; const d = new Date(String(value)); return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10); };
const dateLabel = (value: unknown) => {
  if (!value) return NOT_SET;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
const tones = ['var(--gn-t1)', 'var(--gn-t2)', 'var(--gn-t3)', 'var(--gn-t4)', 'var(--gn-t5)', 'var(--gn-t6)'];
const statusTone = (e: Employee) => (e.status === 'Resigned' ? 'danger' : 'success') as 'danger' | 'success';
const toneOfName = (n: string) => tones[[...n].reduce((s, c) => s + c.charCodeAt(0), 0) % tones.length];
const tenure = (iso: string) => {
  if (!iso) return '';
  const months = Math.floor((Date.now() - new Date(iso).getTime()) / (30.44 * 86400000));
  return months < 1 ? 'joined this month' : months < 12 ? `${months} mo` : `${(months / 12).toFixed(months % 12 ? 1 : 0)} yrs`;
};

const deduplicateEmployees = (employees: Employee[]) => {
  const unique = new Map<string, Employee>();
  const completeness = (employee: Employee) => [employee.firstName, employee.email, employee.department, employee.designation, employee.location, employee.joinIso]
    .filter((field) => field && field !== NOT_SET).length;
  employees.forEach((employee, index) => {
    const id = employee.id.trim().toLocaleLowerCase();
    const key = id && id !== 'unknown id' && id !== NOT_SET
      ? `id:${id}`
      : `unknown:${employee.firstName.trim().toLocaleLowerCase()}:${employee.email.trim().toLocaleLowerCase()}:${index}`;
    const existing = unique.get(key);
    if (!existing || completeness(employee) > completeness(existing)) unique.set(key, employee);
  });
  return [...unique.values()];
};

export default function EmployeeListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN';
  /** Admins and HR add employees (HR cannot create administrators). */
  const canAddEmployee = isAdmin || user?.role === 'HR';
  const isEmployee = user?.role === 'EMPLOYEE';
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [focus, setFocus] = useState<'' | 'working' | 'resigned' | 'new' | 'missing'>('');
  const [view, setView] = useState<'people' | 'table'>('people');
  const [shownCount, setShownCount] = useState(24);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [leaving, setLeaving] = useState<Employee | null>(null);
  const [lastDay, setLastDay] = useState('');
  const [loadError, setLoadError] = useState('');

  const refreshEmployees = () => employeeDetailsApi.directory().then((records) => {
    const mapped = records.map((record): Employee => {
      const joinRaw = record.dateOfJoining || record.date_of_joining || record.joinDate;
      return {
        id: text(record.employeeId, 'Unknown ID'),
        firstName: text(record.name || [record.first_name, record.last_name].filter(Boolean).join(' '), 'Unknown'),
        email: text(record.email),
        department: text(record.department),
        designation: text(record.designation || record.designation_name || record.job_title),
        location: text(record.baseLocation || record.base_location || ((record.workLocation || record.work_location || '').toString().trim().toLowerCase() !== 'office' ? record.workLocation || record.work_location : '')),
        joinDate: dateLabel(joinRaw),
        joinIso: toIso(joinRaw),
        status: record.status === 'Resigned' ? 'Resigned' : 'Working',
        lastDay: text(record.lastWorkingDay, ''),
      };
    });
    const uniqueEmployees = deduplicateEmployees(mapped);
    setEmployees(uniqueEmployees.sort((a, b) => a.firstName.localeCompare(b.firstName)));
  }).catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Unable to load employee profiles.')).finally(() => setLoading(false));

  useEffect(() => { void refreshEmployees(); }, []);

  const ninetyDaysAgo = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - 90); return d.toISOString().slice(0, 10); }, []);
  const isMissing = (e: Employee) => [e.designation, e.department, e.location, e.email].includes(NOT_SET);

  const tokens = useMemo(() => understandQuery(query, [
    { key: 'designation', label: 'Designation', values: employees.map((e) => e.designation) },
    { key: 'department', label: 'Department', values: employees.map((e) => e.department) },
    { key: 'location', label: 'Location', values: employees.map((e) => e.location) },
    ...(isAdmin ? [{ key: 'status', label: 'Status', values: ['Working', 'Resigned'] }] : []),
    { key: 'name', label: 'Person', values: employees.map((e) => e.firstName), firstNameMatch: true },
  ], [
    { re: /\b(new joiners?|joined recently|new hires?|freshers?)\b/, key: 'focus', label: 'Show', value: 'New joiners' },
    { re: /\b(missing|incomplete|no designation|not set)\b/, key: 'focus', label: 'Show', value: 'Missing details' },
    { re: /\b(gmail)( users)?\b/, key: 'gmail', label: 'Email', value: 'Personal Gmail' },
    { re: /\bnames? starting with ([a-z])\b/, key: 'starts', label: 'Starts with', value: '' },
  ]).map((t) => (t.key === 'starts' ? { ...t, value: (query.toLowerCase().match(/\bnames? starting with ([a-z])\b/)?.[1] ?? '').toUpperCase() } : t))
    .filter((t) => !removed.includes(`${t.key}:${t.value}`)), [query, employees, removed, isAdmin]);

  const tokenFocus = tokens.find((t) => t.key === 'focus')?.value;
  const activeFocus = focus || (tokenFocus === 'New joiners' ? 'new' : tokenFocus === 'Missing details' ? 'missing' : '');

  const shown = useMemo(() => employees.filter((e) => tokens.every((t) => {
    switch (t.key) {
      case 'designation': return e.designation === t.value;
      case 'department': return e.department === t.value;
      case 'location': return e.location === t.value;
      case 'status': return e.status === t.value;
      case 'name': return e.firstName === t.value;
      case 'gmail': return e.email.toLowerCase().includes('@gmail.com');
      case 'starts': return e.firstName.toUpperCase().startsWith(t.value);
      case 'focus': return true;
      default: return `${e.firstName} ${e.id} ${e.email} ${e.designation} ${e.department} ${e.location}`.toLowerCase().includes(t.value);
    }
  }) && (activeFocus === 'working' ? e.status === 'Working' : activeFocus === 'resigned' ? e.status === 'Resigned' : activeFocus === 'new' ? e.joinIso >= ninetyDaysAgo : activeFocus === 'missing' ? isMissing(e) : true)),
  [employees, tokens, activeFocus, ninetyDaysAgo]);

  useEffect(() => setShownCount(24), [query, activeFocus]);

  const resigned = employees.filter((e) => e.status === 'Resigned').length;
  const newJoiners = employees.filter((e) => e.joinIso >= ninetyDaysAgo).length;
  const missing = employees.filter(isMissing).length;
  const roleMix = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((e) => { if (e.designation !== NOT_SET) m.set(e.designation, (m.get(e.designation) ?? 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value }));
  }, [shown]);
  const locMix = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((e) => { if (e.location !== NOT_SET) m.set(e.location, (m.get(e.location) ?? 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [shown]);
  const managerOptions = useMemo(() => [...new Set(employees.filter((e) => e.status === 'Working').map((e) => e.firstName).filter((n) => n !== 'Unknown'))].sort(), [employees]);
  const activeRole = tokens.find((t) => t.key === 'designation')?.value;

  const openProfile = (e: Employee) => {
    if (isEmployee) { if (e.id === user?.id) navigate('/profile'); return; }
    navigate(`/employee-profile/${encodeURIComponent(e.id)}`, { state: { employee: { name: e.firstName, employeeId: e.id, email: e.email, contact: '', designation: e.designation, image: '' }, returnTo: '/employees' } });
  };
  const canOpen = (e: Employee) => !isEmployee || e.id === user?.id;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.roles.length) { setSaveError('Choose at least one role.'); return; }
    setSaving(true); setSaveError('');
    try {
      await employeeApi.create({ employeeId: form.employeeId, name: form.firstName, email: form.email, password: form.password, department: form.department, designation: form.designation, location: form.location, roles: form.roles, reportingManager: form.reportingManager.trim() || undefined, dateOfJoining: form.dateOfJoining || todayIso() });
      await refreshEmployees(); setDialogOpen(false); setForm(blank);
    } catch (error) { setSaveError(error instanceof Error ? error.message : 'Unable to add the employee.'); }
    finally { setSaving(false); }
  };

  const openLeaving = (e: Employee) => { setSaveError(''); setLastDay(e.lastDay); setLeaving(e); };
  const saveLeaving = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!leaving) return;
    setSaving(true); setSaveError('');
    try {
      await employeeDetailsApi.markResigned(leaving.id, lastDay);
      await refreshEmployees(); setLeaving(null);
    } catch (error) { setSaveError(error instanceof Error ? error.message : 'Unable to save the resignation.'); }
    finally { setSaving(false); }
  };
  const markWorking = async (e: Employee) => {
    setLoadError('');
    try { await employeeDetailsApi.markWorking(e.id); await refreshEmployees(); }
    catch (error) { setLoadError(error instanceof Error ? error.message : 'Unable to change this employee back to working.'); }
  };

  const columns: Column<Employee>[] = [
    { key: 'name', label: 'Employee', value: (e) => e.firstName, render: (e) => canOpen(e)
      ? <Box component="button" type="button" title={`Open ${e.firstName}'s profile`} onClick={(ev) => { ev.stopPropagation(); openProfile(e); }}
          sx={{ p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', '&:hover > div > div:last-of-type > div:first-of-type': { color: 'var(--gn-primary-strong)', textDecoration: 'underline' }, '&:focus-visible': { outline: '2px solid var(--gn-primary)', borderRadius: '8px' } }}>
          <NameCell name={e.firstName} sub={e.email} />
        </Box>
      : <NameCell name={e.firstName} sub={e.email} /> },
    { key: 'id', label: 'Employee ID', value: (e) => e.id, render: (e) => <Box sx={{ fontWeight: 700 }}>{e.id}</Box> },
    { key: 'department', label: 'Department', value: (e) => e.department },
    { key: 'designation', label: 'Designation', value: (e) => e.designation },
    { key: 'location', label: 'Location', value: (e) => e.location },
    { key: 'join', label: 'Joined', value: (e) => e.joinIso || e.joinDate, render: (e) => e.joinDate },
    // Only administrators see who has resigned.
    ...(isAdmin ? [{ key: 'status', label: 'Status', value: (e) => e.status, render: (e) => <StatusChip label={e.status} tone={statusTone(e)} /> },
    { key: 'lastDay', label: 'Last working day', value: (e) => e.lastDay, render: (e) => (e.lastDay ? dateLabel(e.lastDay) : '—') }] satisfies Column<Employee>[] : []),
  ];

  const field = (label: string, key: Exclude<keyof typeof blank, 'roles'>, extra: Record<string, unknown> = {}) => (
    <TextField label={label} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} fullWidth {...extra} />
  );

  return (
    <>
      <PageHeader icon={Users} title="Employee directory" subtitle={loading ? 'Loading employees…' : `${employees.length} employees · ${new Set(employees.map((e) => e.location).filter((l) => l !== NOT_SET)).size} locations`}
        actions={canAddEmployee ? <Button variant="contained" startIcon={<UserPlus size={17} />} onClick={() => { setSaveError(''); setForm({ ...blank, dateOfJoining: todayIso() }); setDialogOpen(true); }}>Add employee</Button> : undefined}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “developers in Chennai” or “new joiners”"
          examples={['new joiners', 'missing details', 'names starting with D']} />
      </PageHeader>
      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: isAdmin ? 'repeat(4,1fr)' : 'repeat(3,1fr)' }, gap: 1.6, mb: 2.4 }}>
        {isAdmin ? <>
        <InsightCard icon={UserCheck} tone="var(--gn-primary)" title={`${employees.length - resigned} working`} detail="Currently in the company" active={activeFocus === 'working'} onClick={() => setFocus((f) => (f === 'working' ? '' : 'working'))} />
        <InsightCard icon={UserMinus} tone="var(--gn-danger)" title={`${resigned} resigned`} detail="Last working day is over" active={activeFocus === 'resigned'} onClick={() => setFocus((f) => (f === 'resigned' ? '' : 'resigned'))} />
        </> : <InsightCard icon={Users} tone="var(--gn-primary)" title={`${employees.length} Employees`} detail="All employees in the directory" active={!activeFocus} onClick={() => setFocus('')} />}
        <InsightCard icon={Sparkle} tone="var(--gn-success)" title={`${newJoiners} new joiners`} detail="Joined in the last 90 days" active={activeFocus === 'new'} onClick={() => setFocus((f) => (f === 'new' ? '' : 'new'))} />
        <InsightCard icon={AlertTriangle} tone="var(--gn-warning)" title={`${missing} profiles incomplete`} detail="Missing designation, department, location or email" active={activeFocus === 'missing'} onClick={() => setFocus((f) => (f === 'missing' ? '' : 'missing'))} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Briefcase size={14} /> Team make-up · click a role</Typography>
          {roleMix.length ? <BarList items={roleMix} active={activeRole} onPick={(r) => { setRemoved([]); setQuery(activeRole === r ? '' : r.toLowerCase()); }} format={(v) => `${v}`} /> : <Typography sx={{ color: 'var(--gn-text-3)' }}>No designations recorded.</Typography>}
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><MapPin size={14} /> Where employees are</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {locMix.map(([loc, n], i) => (
              <Box key={loc} component="button" type="button" onClick={() => { setRemoved([]); setQuery(loc.toLowerCase()); }}
                sx={{ flex: '1 1 140px', textAlign: 'left', p: 1.5, borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit', animation: 'gn-fade-up .4s ease both', animationDelay: `${i * 50}ms`, '&:hover': { borderColor: 'var(--gn-primary)' } }}>
                <Typography sx={{ fontSize: 26, fontWeight: 800, lineHeight: 1, color: tones[i % tones.length] }}>{n}</Typography>
                <Typography noWrap sx={{ mt: 0.5, fontSize: 13, fontWeight: 700, color: 'var(--gn-text-2)' }}>{loc}</Typography>
              </Box>
            ))}
            {!locMix.length && <Typography sx={{ color: 'var(--gn-text-3)' }}>No locations recorded.</Typography>}
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.6 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 16 }}>{shown.length} {shown.length === 1 ? 'Employee' : 'Employees'}</Typography>
        <Box sx={{ flex: 1 }} />
        <Box sx={{ display: 'flex', p: 0.4, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
          {([['people', LayoutGrid, 'Employees'], ['table', Rows3, 'Table']] as const).map(([v, Icon, l]) => (
            <Box key={v} component="button" type="button" onClick={() => setView(v)} sx={{ display: 'flex', alignItems: 'center', gap: 0.6, px: 1.4, py: 0.7, border: 0, borderRadius: '9px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 750, fontSize: 13, color: view === v ? '#fff' : 'var(--gn-text-2)', background: view === v ? 'var(--gn-gradient)' : 'transparent' }}><Icon size={15} />{l}</Box>
          ))}
        </Box>
      </Box>

      {view === 'table' ? (
        <DataTable rows={shown} columns={columns} loading={loading} exportName="employee-directory" getKey={(e, i) => `${e.id}-${i}`}
          filters={[{ key: 'designation', label: 'Designation', value: (e) => e.designation }, { key: 'location', label: 'Location', value: (e) => e.location }, ...(isAdmin ? [{ key: 'status', label: 'Status', value: (e: Employee) => e.status }] : [])]}
          rowActions={isAdmin ? (e) => (e.id === 'Unknown ID' ? null : (
            <Box sx={{ display: 'flex', gap: 0.5 }}>
              <Button size="small" onClick={() => openLeaving(e)}>{e.lastDay ? 'Change date' : 'Mark resigned'}</Button>
              {e.lastDay && <Button size="small" onClick={() => void markWorking(e)}>Mark working</Button>}
            </Box>
          )) : undefined}
          emptyTitle="No one matches" emptyHint="Remove a chip from the smart search above." />
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 1.6 }}>
            {loading && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} variant="rounded" height={190} sx={{ borderRadius: '20px' }} />)}
            {!loading && shown.slice(0, shownCount).map((e, i) => {
              const tone = toneOfName(e.firstName);
              const open = canOpen(e);
              return (
                <Tooltip key={`${e.id}-${i}`} title={open ? '' : 'Full profile access is limited to your own record'}>
                  <Box component="button" type="button" onClick={() => open && openProfile(e)}
                    sx={{ position: 'relative', p: 2, textAlign: 'left', fontFamily: 'inherit', color: 'inherit', borderRadius: '20px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', boxShadow: 'var(--gn-shadow-sm)', cursor: open ? 'pointer' : 'default', overflow: 'hidden', transition: 'transform .2s, box-shadow .2s, border-color .2s', animation: 'gn-fade-up .4s ease both', animationDelay: `${Math.min(i, 12) * 30}ms`, '&:hover': open ? { transform: 'translateY(-3px)', borderColor: tone, boxShadow: 'var(--gn-shadow)' } : undefined }}>
                    <Box sx={{ position: 'absolute', inset: '0 0 auto 0', height: 54, background: `linear-gradient(120deg, color-mix(in srgb, ${tone} 28%, transparent), transparent)` }} />
                    <Box sx={{ position: 'relative', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                      <Avatar sx={{ width: 56, height: 56, fontSize: 19, fontWeight: 800, bgcolor: tone, color: '#fff', border: '3px solid var(--gn-surface)' }}>{initials(e.firstName)}</Avatar>
                      {isAdmin && <StatusChip label={e.status} tone={statusTone(e)} />}
                    </Box>
                    <Typography noWrap sx={{ mt: 1.2, fontSize: 16, fontWeight: 800 }}>{e.firstName}</Typography>
                    <Typography noWrap sx={{ fontSize: 13, fontWeight: 650, color: e.designation === NOT_SET ? 'var(--gn-warning)' : 'var(--gn-text-2)' }}>{e.designation === NOT_SET ? 'Designation not set' : e.designation}</Typography>
                    <Box sx={{ mt: 1.4, display: 'grid', gap: 0.5, fontSize: 12.5, color: 'var(--gn-text-3)' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7, minWidth: 0 }}><Mail size={13} /><Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.email}</Box></Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}><MapPin size={13} />{e.location}{e.joinIso && <Box component="span" sx={{ ml: 'auto', fontWeight: 700 }}>{tenure(e.joinIso)}</Box>}</Box>
                    </Box>
                    <Box sx={{ mt: 1.2, pt: 1.1, borderTop: '1px dashed var(--gn-border)', display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 750, color: 'var(--gn-text-3)' }}>
                      <span>{e.id}</span>
                    </Box>
                  </Box>
                </Tooltip>
              );
            })}
          </Box>
          {!loading && !shown.length && <Box sx={{ ...panelSx, textAlign: 'center', py: 6 }}><Typography sx={{ fontWeight: 800, fontSize: 18 }}>No one matches</Typography><Typography sx={{ color: 'var(--gn-text-3)' }}>Remove a chip from the smart search above.</Typography></Box>}
          {shown.length > shownCount && <Box sx={{ textAlign: 'center', mt: 2.4 }}><Button variant="outlined" onClick={() => setShownCount((c) => c + 24)}>Show more · {shown.length - shownCount} left</Button></Box>}
        </>
      )}

      {leaving && (
        <FormDialog open onClose={() => setLeaving(null)} onSubmit={saveLeaving} title="Mark resigned" subtitle={`${leaving.firstName} · ${leaving.id}`} icon={UserMinus} submitLabel={saving ? 'Saving…' : 'Save'}>
          {saveError && <Alert severity="error" sx={{ gridColumn: '1 / -1' }}>{saveError}</Alert>}
          <TextField className="full" required type="date" label="Last working day" value={lastDay} onChange={(e) => setLastDay(e.target.value)} helperText="They show as Working until this day is over, then as Resigned." slotProps={{ inputLabel: { shrink: true } }} fullWidth />
        </FormDialog>
      )}
      {canAddEmployee && (
        <FormDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={save} title="Add employee" subtitle="They can sign in with the employee ID and this password" icon={UserPlus} submitLabel={saving ? 'Saving…' : 'Save employee'}>
          {saveError && <Alert severity="error" sx={{ gridColumn: '1 / -1' }}>{saveError}</Alert>}
          {field('Employee ID', 'employeeId', { required: true })}
          {field('Full name', 'firstName', { required: true })}
          {field('Work email', 'email', { required: true, type: 'email', slotProps: { htmlInput: { maxLength: 50 } } })}
          {field('Initial password', 'password', { required: true, type: 'password', slotProps: { htmlInput: { minLength: 8, maxLength: 72 } } })}
          <TextField select label="Roles" value={form.roles} required fullWidth
            helperText="Pick one or more. They sign in with the highest role and can switch to the others."
            onChange={(e) => { const value = e.target.value as unknown as UserRole[] | string; setForm({ ...form, roles: (typeof value === 'string' ? value.split(',') : value) as UserRole[] }); }}
            slotProps={{ select: { multiple: true, renderValue: (selected) => (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>{(selected as UserRole[]).map((role) => <Chip key={role} size="small" label={roleLabel(role)} />)}</Box>
            ) } }}>
            {ROLE_OPTIONS.filter((role) => isAdmin || role !== 'ADMIN').map((role) => (
              <MenuItem key={role} value={role}><Checkbox size="small" checked={form.roles.includes(role)} /><ListItemText primary={roleLabel(role)} /></MenuItem>
            ))}
          </TextField>
          {field('Department', 'department', { required: true, slotProps: { htmlInput: { maxLength: 50 } } })}
          {field('Designation', 'designation', { required: true, slotProps: { htmlInput: { maxLength: 50 } } })}
          {field('Location', 'location', { required: true })}
          {field('Date of joining', 'dateOfJoining', { required: true, type: 'date', slotProps: { inputLabel: { shrink: true } } })}
          <Autocomplete freeSolo options={managerOptions} value={form.reportingManager}
            onInputChange={(_, value) => setForm((current) => ({ ...current, reportingManager: value }))}
            renderInput={(params) => <TextField {...params} label="Reporting manager" helperText="Their leave, WFH and DSR go to this person." />} />
        </FormDialog>
      )}
    </>
  );
}
