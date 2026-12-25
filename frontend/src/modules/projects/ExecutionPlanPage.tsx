import { useCallback, useEffect, useMemo, useState } from 'react';
import ProjectActivityPage from '../projectTasks/ProjectActivityPage';
import type { ProjectTask } from '../projectTasks/projectTaskApi';
import { Alert, Autocomplete, Avatar, Box, Button, Chip, CircularProgress, Dialog, IconButton, InputBase, MenuItem, Skeleton, TextField, Tooltip, Typography } from '@mui/material';
import {
  AlarmClock, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Columns3, Copy, Flag, GanttChart, Pencil,
  Plus, Rows3, Save, Search, Trash2, TrendingUp, UserX, Users, Wand2, X,
} from 'lucide-react';
import { employeeDetailsApi, projectApi, type AssignedProject, type ProjectExecutionActivity, type ProjectExecutionPlan } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { splitManagers } from './projectManagers';

type Activity = ProjectExecutionActivity & { key: string };
const STATUSES = ['Open', 'In-Progress', 'Completed', 'On Hold'];
const LOADS = ['25%', '50%', '75%', '100%'];
const today = () => new Date().toISOString().slice(0, 10);
const iso = (v?: string) => (v ? String(v).slice(0, 10) : '');
const fmt = (v?: string) => (v ? new Date(`${iso(v)}T00:00:00`).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const days = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000);
const addDays = (d: string, n: number) => { const x = new Date(`${(d || today())}T00:00:00`); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const isDone = (a: ProjectExecutionActivity) => /complete|done|closed/i.test(a.activityStatus ?? '');
const isOverdue = (a: ProjectExecutionActivity) => !isDone(a) && !!a.endDate && iso(a.endDate) < today();
const lateBy = (a: ProjectExecutionActivity) => (isOverdue(a) ? days(iso(a.endDate), today()) : 0);
const people = (v?: string) => (v || '').split(',').map((x) => x.trim()).filter(Boolean);
const loadNum = (v?: string) => Number.parseFloat(String(v || '').replace('%', '')) || 0;
const statusTone = (s?: string) => (/complete/i.test(s ?? '') ? 'var(--gn-success)' : /progress/i.test(s ?? '') ? 'var(--gn-primary)' : /hold/i.test(s ?? '') ? 'var(--gn-warning)' : 'var(--gn-text-muted)');
let seq = 0;
const withKey = (a: ProjectExecutionActivity): Activity => ({ ...a, startDate: iso(a.startDate), endDate: iso(a.endDate), key: `a${++seq}` });
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export default function ExecutionPlanPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<AssignedProject[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [plan, setPlan] = useState<ProjectExecutionPlan | null>(null);
  const [rows, setRows] = useState<Activity[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<'timeline' | 'board' | 'table'>('timeline');
  const [focus, setFocus] = useState<'' | 'overdue' | 'unassigned' | 'done'>('');
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<string[]>([]);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [confirmLeave, setConfirmLeave] = useState<number | null>(null);
  /** The chosen project's tasks (from the Project activity table below), counted in the summary when there is no plan. */
  const [projectTasks, setProjectTasks] = useState<ProjectTask[]>([]);
  const takeTasks = useCallback((list: ProjectTask[]) => setProjectTasks(list), []);

  useEffect(() => {
    projectApi.mine()
      .then((items) => {
        const sorted = [...items].sort((a, b) => String(a.projectId ?? '').localeCompare(String(b.projectId ?? ''), undefined, { numeric: true }));
        setProjects(sorted);
        if (sorted.length) setSelectedId(sorted[0].id);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load projects.'))
      .finally(() => setLoading(false));
    employeeDetailsApi.directory().then((r) => setDirectory([...new Set(r.map((x) => String(x.name ?? '').trim()).filter(Boolean))].sort())).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (selectedId == null) return;
    setPlanLoading(true); setError(''); setNotice(''); setFocus(''); setQuery(''); setProjectTasks([]);
    projectApi.executionPlan(selectedId)
      .then((p) => { setPlan(p); setRows((p.activities ?? []).map(withKey)); setDirty(false); })
      .catch((e: unknown) => { setPlan(null); setRows([]); setError(e instanceof Error ? e.message : 'Unable to load the execution plan.'); })
      .finally(() => setPlanLoading(false));
  }, [selectedId]);

  const project = projects.find((p) => p.id === selectedId);
  const projIndex = projects.findIndex((p) => p.id === selectedId);
  const managerName = plan?.projectManager || project?.projectManager || '';
  /** Project Activity (giving project tasks to the team) is part of this page for these roles. */
  const canAssignActivity = ['ADMIN', 'PROJECT_MANAGER', 'TEAM_MANAGER'].includes(user?.role ?? '');
  const canEdit = user?.role === 'ADMIN' || (['PROJECT_MANAGER', 'TEAM_MANAGER', 'MANAGER'].includes(user?.role ?? '') && splitManagers(managerName).some((name) => name.toLowerCase() === (user?.name ?? '').trim().toLowerCase()));
  const switchProject = (id: number) => { if (dirty) setConfirmLeave(id); else setSelectedId(id); };

  /* ---------- Smart analysis ---------- */
  const total = rows.length;
  const done = rows.filter(isDone).length;
  const overdue = rows.filter(isOverdue);
  const unassigned = rows.filter((r) => !people(r.teamMember).length);
  const progress = total ? Math.round((done / total) * 100) : 0;
  const workload = useMemo(() => {
    const m = new Map<string, number>();
    rows.filter((r) => !isDone(r)).forEach((r) => people(r.teamMember).forEach((p) => m.set(p, (m.get(p) ?? 0) + loadNum(r.resourceLoading))));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const overloaded = workload.filter(([, v]) => v > 100);
  const pStart = iso(plan?.startDate || project?.startDate);
  const pEnd = iso(plan?.endDate || project?.endDate);
  const elapsed = pStart && pEnd ? Math.max(0, Math.min(100, Math.round((days(pStart, today()) / Math.max(1, days(pStart, pEnd))) * 100))) : 0;
  const verdict = !total ? 'No activities planned yet — add the first one to start tracking.'
    : overdue.length ? `${overdue.length} activit${overdue.length === 1 ? 'y is' : 'ies are'} past due (worst: ${Math.max(...overdue.map(lateBy))} days late). ${progress < elapsed ? 'Progress is behind the calendar.' : ''}`
    : progress >= elapsed ? 'On track — completed work is keeping pace with the calendar.' : 'No overdue items, but completion is behind the calendar.';

  /*
   * No plan activities yet but tasks were given on the project: the summary counts those tasks instead,
   * so the cards above and the table below tell the same story.
   */
  const taskMode = canAssignActivity && !rows.length && projectTasks.length > 0;
  const tTotal = projectTasks.length;
  const tDone = projectTasks.filter((t) => t.status === 'Completed').length;
  const tOverdue = projectTasks.filter((t) => t.status !== 'Completed' && iso(t.dueDate) && iso(t.dueDate) < today()).length;
  const tProgress = tTotal ? Math.round((tDone / tTotal) * 100) : 0;
  const tPeople = [...new Set(projectTasks.map((t) => t.employeeName).filter(Boolean))];
  const tWorkload = useMemo(() => {
    const m = new Map<string, number>();
    projectTasks.filter((t) => t.status !== 'Completed').forEach((t) => m.set(t.employeeName, (m.get(t.employeeName) ?? 0) + loadNum(t.resourceLoading ?? '')));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [projectTasks]);
  const tOverloaded = tWorkload.filter(([, v]) => v > 100);
  const tVerdict = `${tTotal} task${tTotal === 1 ? '' : 's'} given on this project — ${tDone} completed${tOverdue ? `, ${tOverdue} past due` : ''}.${tProgress < elapsed && tDone < tTotal ? ' Completion is behind the calendar.' : ''}`;
  const projectMilestones = (() => { try { const list: unknown = JSON.parse(project?.milestonesJson || '[]'); return Array.isArray(list) ? list.length : 0; } catch { return 0; } })();
  const sum = taskMode
    ? { verdict: tVerdict, progress: tProgress, done: tDone, total: tTotal, overdue: tOverdue, workload: tWorkload, overloaded: tOverloaded }
    : { verdict, progress, done, total, overdue: overdue.length, workload, overloaded };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => (focus === 'overdue' ? isOverdue(r) : focus === 'unassigned' ? !people(r.teamMember).length : focus === 'done' ? isDone(r) : true)
      && (!q || `${r.milestoneNumber} ${r.milestoneName} ${r.activityId} ${r.activity} ${r.teamMember} ${r.deliverable} ${r.activityStatus}`.toLowerCase().includes(q)));
  }, [rows, focus, query]);
  const milestones = useMemo(() => {
    const m = new Map<string, Activity[]>();
    shown.forEach((r) => { const k = `${r.milestoneNumber || '—'}|${r.milestoneName || 'Unnamed milestone'}`; m.set(k, [...(m.get(k) ?? []), r]); });
    return [...m.entries()].sort((a, b) => (Number(a[0].split('|')[0]) || 999) - (Number(b[0].split('|')[0]) || 999));
  }, [shown]);
  const range = useMemo(() => {
    const ds = shown.flatMap((r) => [iso(r.startDate), iso(r.endDate)]).filter(Boolean).sort();
    return ds.length ? { from: ds[0], to: ds[ds.length - 1] } : null;
  }, [shown]);
  const span = range ? Math.max(1, days(range.from, range.to)) : 1;
  const msOptions = useMemo(() => {
    const m = new Map<string, string>();
    rows.forEach((r) => { if (r.milestoneNumber) m.set(r.milestoneNumber, r.milestoneName ?? ''); });
    return [...m.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
  }, [rows]);
  const teamOptions = useMemo(() => [...new Set([...directory, ...rows.flatMap((r) => people(r.teamMember))])].sort(), [directory, rows]);

  /* ---------- Editing ---------- */
  const suggestId = (ms: string) => {
    const base = (plan?.projectName || project?.projectName || 'ACT').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
    const n = rows.filter((r) => r.milestoneNumber === ms).length + 1;
    return `${base}-M${ms || 0}-${String(n).padStart(3, '0')}`;
  };
  const commit = (a: Activity) => {
    const fixed = { ...a, delay: isOverdue(a) ? `${lateBy(a)} Days` : a.delay || '0 Days' };
    setRows((rs) => (rs.some((r) => r.key === a.key) ? rs.map((r) => (r.key === a.key ? fixed : r)) : [...rs, fixed]));
    setDirty(true);
  };
  const remove = (key: string) => { setRows((rs) => rs.filter((r) => r.key !== key)); setDirty(true); setEditing(null); };
  const savePlan = async () => {
    if (selectedId == null) return;
    setSaving(true); setError('');
    try {
      const saved = await projectApi.saveExecutionPlan(selectedId, rows.map(({ key: _k, ...r }) => r)); // eslint-disable-line @typescript-eslint/no-unused-vars
      setPlan(saved); setRows((saved.activities ?? []).map(withKey)); setDirty(false);
      setNotice(`Saved ${saved.activities?.length ?? 0} activities.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save the plan.');
    } finally { setSaving(false); }
  };

  const columns: Column<Activity>[] = [
    { key: 'ms', label: 'MS #', value: (r) => Number(r.milestoneNumber) || r.milestoneNumber || '', align: 'center', render: (r) => <Box sx={{ fontWeight: 800 }}>M{r.milestoneNumber || '—'}</Box> },
    { key: 'activity', label: 'Activity', value: (r) => r.activity, render: (r) => <Box><Box sx={{ fontWeight: 800 }}>{r.activity || '—'}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.activityId} · {r.milestoneName}</Box></Box>, long: true, width: 320 },
    { key: 'team', label: 'Team member', value: (r) => r.teamMember, render: (r) => people(r.teamMember).length ? people(r.teamMember).join(', ') : <Box component="span" sx={{ color: 'var(--gn-warning)', fontWeight: 700 }}>Unassigned</Box> },
    { key: 'deliverable', label: 'Deliverable', value: (r) => r.deliverable },
    { key: 'start', label: 'Start', value: (r) => iso(r.startDate), render: (r) => fmt(r.startDate) },
    { key: 'end', label: 'End', value: (r) => iso(r.endDate), render: (r) => <Box sx={{ color: isOverdue(r) ? 'var(--gn-danger)' : undefined, fontWeight: isOverdue(r) ? 800 : 500 }}>{fmt(r.endDate)}</Box> },
    { key: 'load', label: 'Load', value: (r) => r.resourceLoading, align: 'center' },
    { key: 'delay', label: 'Delay', value: (r) => (isOverdue(r) ? `${lateBy(r)} Days` : r.delay), render: (r) => (isOverdue(r) ? <Box sx={{ color: 'var(--gn-danger)', fontWeight: 800 }}>{lateBy(r)}d late</Box> : r.delay || '—') },
    { key: 'status', label: 'Status', value: (r) => r.activityStatus, render: (r) => <StatusChip label={r.activityStatus || 'Open'} /> },
  ];

  const activityChip = (r: Activity, compact = false) => (
    <Box key={r.key} component="button" type="button" onClick={() => setEditing(r)}
      sx={{ width: '100%', textAlign: 'left', p: 1.3, borderRadius: '14px', border: '1px solid', borderColor: isOverdue(r) ? 'color-mix(in srgb, var(--gn-danger) 45%, var(--gn-border))' : 'var(--gn-border)', bgcolor: 'var(--gn-surface)', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer', boxShadow: 'var(--gn-shadow-sm)', transition: 'transform .15s, border-color .15s', '&:hover': { transform: 'translateY(-2px)', borderColor: 'var(--gn-primary)' }, '&:hover .gn-edit': { opacity: 1 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: statusTone(r.activityStatus), flexShrink: 0 }} />
        <Typography noWrap sx={{ flex: 1, fontWeight: 800, fontSize: 13.5 }}>{r.activity || 'Untitled activity'}</Typography>
        <Pencil className="gn-edit" size={13} style={{ opacity: 0.35, transition: 'opacity .15s' }} />
      </Box>
      {!compact && <Typography noWrap sx={{ mt: 0.3, fontSize: 12, color: 'var(--gn-text-3)' }}>{r.activityId} · M{r.milestoneNumber}</Typography>}
      <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 650 }}>
        <Box sx={{ display: 'flex' }}>{people(r.teamMember).slice(0, 3).map((p, i) => <Tooltip key={p} title={p}><Avatar sx={{ width: 22, height: 22, fontSize: 9.5, fontWeight: 800, ml: i ? -0.6 : 0, border: '2px solid var(--gn-surface)', background: 'var(--gn-gradient)' }}>{initials(p)}</Avatar></Tooltip>)}</Box>
        {!people(r.teamMember).length && <Box component="span" sx={{ color: 'var(--gn-warning)' }}>Unassigned</Box>}
        <Box sx={{ ml: 'auto', color: isOverdue(r) ? 'var(--gn-danger)' : undefined }}>{isOverdue(r) ? `${lateBy(r)}d late` : fmt(r.endDate)}</Box>
      </Box>
    </Box>
  );

  return (
    <>
      <PageHeader icon={GanttChart} title="Project execution plan" subtitle={project ? `${project.projectId || ''} · ${project.projectName || ''}${managerName ? ` · managed by ${managerName}` : ''}` : loading ? 'Loading projects…' : 'No projects available'}
        actions={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, p: 0.5, borderRadius: '14px', bgcolor: 'var(--gn-surface)', boxShadow: 'var(--gn-shadow-sm)' }}>
            <Tooltip title="Previous project"><span><IconButton size="small" disabled={projIndex <= 0} onClick={() => switchProject(projects[projIndex - 1].id)} aria-label="Previous project"><ChevronLeft size={18} /></IconButton></span></Tooltip>
            <Autocomplete size="small" disableClearable options={projects} value={project ?? (projects[0] as AssignedProject | undefined) ?? (null as unknown as AssignedProject)}
              getOptionLabel={(p) => (p ? `${p.projectId || ''} · ${p.projectName || ''}` : '')} isOptionEqualToValue={(a, b) => a.id === b.id}
              onChange={(_, p) => p && switchProject(p.id)} sx={{ width: { xs: 200, md: 290 }, '& .MuiOutlinedInput-root': { borderRadius: '10px', fontWeight: 700 }, '& fieldset': { border: 0 } }}
              renderInput={(params) => <TextField {...params} placeholder="Find a project" />} />
            <Tooltip title="Next project"><span><IconButton size="small" disabled={projIndex < 0 || projIndex >= projects.length - 1} onClick={() => switchProject(projects[projIndex + 1].id)} aria-label="Next project"><ChevronRight size={18} /></IconButton></span></Tooltip>
          </Box>
        } />
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      {/* Project pulse */}
      <Box sx={{ ...panelSx, mb: 2.4, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.3fr 1fr' }, gap: 3, alignItems: 'center' }}>
        <Box>
          <Typography sx={panelTitle}><Wand2 size={14} /> Plan health</Typography>
          <Typography sx={{ fontSize: 17, fontWeight: 750, lineHeight: 1.4 }}>{planLoading ? 'Reading the plan…' : sum.verdict}</Typography>
          <Box sx={{ mt: 2, display: 'grid', gap: 1 }}>
            {[['Work completed', sum.progress, 'var(--gn-gradient)'], ['Calendar elapsed', elapsed, 'var(--gn-border-strong)']].map(([l, v, bg]) => (
              <Box key={l as string} sx={{ display: 'grid', gridTemplateColumns: '130px 1fr 44px', alignItems: 'center', gap: 1.2 }}>
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--gn-text-2)' }}>{l}</Typography>
                <Box sx={{ height: 10, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${v}%`, height: '100%', borderRadius: 9, background: bg as string, transition: 'width .7s ease' }} /></Box>
                <Typography sx={{ fontSize: 13, fontWeight: 800, textAlign: 'right' }}>{v}%</Typography>
              </Box>
            ))}
          </Box>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 1.2 }}>
          {[['Start', fmt(pStart)], ['End', fmt(pEnd)], ['Manager', managerName || '—'], ['Milestones', String(msOptions.length || plan?.milestones || projectMilestones || '—').replace('undefined', '—')]].map(([l, v]) => (
            <Box key={l} sx={{ p: 1.4, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)' }}>
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.06em' }}>{l}</Typography>
              <Typography noWrap title={v} sx={{ fontWeight: 800, fontSize: 15 }}>{planLoading ? '…' : v}</Typography>
            </Box>
          ))}
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        {/* Clicking Completed / Overdue also filters the Project activity table when the summary counts tasks. */}
        <InsightCard icon={CheckCircle2} tone="var(--gn-success)" title={`${sum.done} of ${sum.total} completed`} detail={`${sum.progress}% of ${taskMode ? 'assigned tasks' : 'planned activities'}`} active={focus === 'done'} onClick={() => setFocus((f) => (f === 'done' ? '' : 'done'))} />
        <InsightCard icon={AlarmClock} tone="var(--gn-danger)" title={`${sum.overdue} overdue`} detail="Past end date and not completed" active={focus === 'overdue'} onClick={() => setFocus((f) => (f === 'overdue' ? '' : 'overdue'))} />
        {taskMode
          ? <InsightCard icon={Users} tone="var(--gn-warning)" title={`${tPeople.length} team member${tPeople.length === 1 ? '' : 's'}`} detail={tPeople.slice(0, 2).join(', ') + (tPeople.length > 2 ? ` +${tPeople.length - 2}` : '')} />
          : <InsightCard icon={UserX} tone="var(--gn-warning)" title={`${unassigned.length} unassigned`} detail="No team member yet" active={focus === 'unassigned'} onClick={() => setFocus((f) => (f === 'unassigned' ? '' : 'unassigned'))} />}
        <InsightCard icon={TrendingUp} tone="var(--gn-t4, var(--gn-primary))" title={sum.overloaded.length ? `${sum.overloaded.length} over 100% loaded` : 'Load is balanced'} detail={sum.overloaded.length ? sum.overloaded.slice(0, 2).map(([p, v]) => `${p.split(' ')[0]} ${v}%`).join(' · ') : sum.workload[0] ? `Busiest: ${sum.workload[0][0]} (${sum.workload[0][1]}%)` : 'No open work'} />
      </Box>

      {/* Toolbar (for the plan); hidden when the project's tasks fill the box, which bring their own. */}
      {!(canAssignActivity && project && !rows.length && !planLoading) && <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2, mb: 1.8 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: '1 1 260px', maxWidth: 420, height: 42, px: 1.4, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
          <Search size={16} color="var(--gn-text-3)" />
          <InputBase value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search activity, person, deliverable…" fullWidth sx={{ fontSize: 14 }} />
          {query && <IconButton size="small" onClick={() => setQuery('')}><X size={14} /></IconButton>}
        </Box>
        <Box sx={{ display: 'flex', p: 0.4, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
          {([['timeline', GanttChart, 'Timeline'], ['board', Columns3, 'Board'], ['table', Rows3, 'Table']] as const).map(([v, Icon, l]) => (
            <Box key={v} component="button" type="button" onClick={() => setView(v)} sx={{ display: 'flex', alignItems: 'center', gap: 0.6, px: 1.4, py: 0.7, border: 0, borderRadius: '9px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 750, fontSize: 13, color: view === v ? '#fff' : 'var(--gn-text-2)', background: view === v ? 'var(--gn-gradient)' : 'transparent' }}><Icon size={15} />{l}</Box>
          ))}
        </Box>
        <Box sx={{ flex: 1 }} />
      </Box>}

      {/* No plan activities yet: the project's tasks and Assign task take this place (no separate empty box). */}
      {planLoading ? <Skeleton variant="rounded" height={320} sx={{ borderRadius: '22px' }} /> : canAssignActivity && project && !rows.length ? (
        <ProjectActivityPage embedded projectRef={project.id} onTasks={takeTasks} focus={focus === 'done' || focus === 'overdue' ? focus : ''} />
      ) : view === 'table' ? (
        <DataTable rows={shown} columns={columns} exportName={`execution-plan-${project?.projectId ?? ''}`} getKey={(r) => r.key}
          filters={[{ key: 'ms', label: 'Milestone', value: (r) => `M${r.milestoneNumber} ${r.milestoneName ?? ''}` }, { key: 'status', label: 'Status', value: (r) => r.activityStatus || 'Open' }]}
          rowActions={(r) => <Tooltip title={canEdit ? 'Edit' : 'View'}><IconButton size="small" onClick={() => setEditing(r)}><Pencil size={16} /></IconButton></Tooltip>}
          emptyTitle="No activities" />
      ) : view === 'board' ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: `repeat(${STATUSES.length}, minmax(0,1fr))` }, gap: 1.6 }}>
          {STATUSES.map((s) => {
            const items = shown.filter((r) => (r.activityStatus || 'Open').toLowerCase() === s.toLowerCase());
            return (
              <Box key={s} sx={{ p: 1.2, borderRadius: '18px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)', minHeight: 200 }}>
                <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.8, px: 0.6, mb: 1.2, fontWeight: 800, fontSize: 13.5 }}><Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: statusTone(s) }} />{s}<Box component="span" sx={{ ml: 'auto', color: 'var(--gn-text-3)' }}>{items.length}</Box></Typography>
                <Box sx={{ display: 'grid', gap: 1 }}>{items.map((r) => activityChip(r))}</Box>
              </Box>
            );
          })}
        </Box>
      ) : (
        <Box sx={{ ...panelSx, p: { xs: 1.6, md: 2.2 } }}>
          {!shown.length ? (
            <Box sx={{ py: 6, textAlign: 'center' }}>
              <ClipboardList size={36} color="var(--gn-primary)" />
              <Typography sx={{ mt: 1, fontWeight: 800, fontSize: 18 }}>{rows.length ? 'Nothing matches' : 'No activities planned yet'}</Typography>
              <Typography sx={{ color: 'var(--gn-text-3)', mb: 2 }}>{rows.length ? 'Clear the search or the selected card.' : 'Break the project into milestones and activities.'}</Typography>
            </Box>
          ) : (
            <>
              {range && (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '280px 1fr' }, mb: 1, fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>
                  <span />
                  <Box sx={{ display: { xs: 'none', md: 'flex' }, justifyContent: 'space-between' }}><span>{fmt(range.from)}</span><span>{fmt(range.to)}</span></Box>
                </Box>
              )}
              {milestones.map(([key, items], mi) => {
                const [num, name] = key.split('|');
                const mDone = items.filter(isDone).length;
                return (
                  <Box key={key} sx={{ mb: 2.2, animation: 'gn-fade-up .4s ease both', animationDelay: `${mi * 50}ms` }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                      <Box sx={{ px: 1.1, py: 0.3, borderRadius: '8px', fontSize: 12, fontWeight: 800, color: '#fff', background: 'var(--gn-gradient)' }}><Flag size={11} style={{ marginRight: 4, verticalAlign: -1 }} />M{num}</Box>
                      <Typography noWrap sx={{ fontWeight: 800, fontSize: 15 }}>{name}</Typography>
                      <Typography sx={{ ml: 'auto', fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>{mDone}/{items.length} done</Typography>
                    </Box>
                    {items.map((r) => {
                      const s = iso(r.startDate) || range?.from || ''; const e = iso(r.endDate) || s;
                      const left = range && s ? (days(range.from, s) / span) * 100 : 0;
                      const width = range && s ? Math.max(1.5, (Math.max(1, days(s, e)) / span) * 100) : 0;
                      return (
                        <Box key={r.key} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '280px 1fr' }, alignItems: 'center', gap: 1.2, py: 0.6, borderTop: '1px dashed var(--gn-border)' }}>
                          <Box component="button" type="button" onClick={() => setEditing(r)} sx={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.8, p: 0.6, border: 0, borderRadius: '10px', bgcolor: 'transparent', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer', '&:hover': { bgcolor: 'var(--gn-surface-2)' } }}>
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: statusTone(r.activityStatus), flexShrink: 0 }} />
                            <Box sx={{ minWidth: 0 }}>
                              <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 750 }}>{r.activity || 'Untitled activity'}</Typography>
                              <Typography noWrap sx={{ fontSize: 11.5, color: people(r.teamMember).length ? 'var(--gn-text-3)' : 'var(--gn-warning)', fontWeight: 600 }}>{people(r.teamMember).join(', ') || 'Unassigned'} · {r.resourceLoading || '—'}</Typography>
                            </Box>
                          </Box>
                          <Box sx={{ position: 'relative', height: 26, borderRadius: '8px', bgcolor: 'var(--gn-surface-2)', overflow: 'hidden' }}>
                            {range && today() >= range.from && today() <= range.to && <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: `${(days(range.from, today()) / span) * 100}%`, width: 2, bgcolor: 'var(--gn-danger)', opacity: 0.55, zIndex: 1 }} />}
                            <Tooltip title={`${fmt(r.startDate)} → ${fmt(r.endDate)} · ${r.activityStatus || 'Open'}${isOverdue(r) ? ` · ${lateBy(r)} days late` : ''}`}>
                              <Box onClick={() => setEditing(r)} sx={{ position: 'absolute', top: 4, bottom: 4, left: `${left}%`, width: `${width}%`, borderRadius: '6px', cursor: 'pointer', background: isDone(r) ? 'var(--gn-success)' : isOverdue(r) ? 'var(--gn-danger)' : 'var(--gn-gradient)', opacity: isDone(r) ? 0.75 : 1, transformOrigin: 'left', animation: 'gn-bar .6s cubic-bezier(.2,.8,.2,1) both', '@keyframes gn-bar': { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } } }} />
                            </Tooltip>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                );
              })}
              {range && <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>Red line = today · click any bar or row to edit</Typography>}
            </>
          )}
        </Box>
      )}

      {/* Unsaved changes bar */}
      {dirty && canEdit && (
        <Box sx={{ position: 'sticky', bottom: 16, zIndex: 5, mt: 2.4, mx: 'auto', maxWidth: 640, display: 'flex', alignItems: 'center', gap: 1.4, px: 2, py: 1.3, borderRadius: '18px', bgcolor: 'var(--gn-text)', color: 'var(--gn-surface)', boxShadow: '0 18px 40px -12px rgba(0,0,0,.45)', animation: 'gn-fade-up .3s ease both' }}>
          <Typography sx={{ flex: 1, fontWeight: 700, fontSize: 14 }}>You have unsaved changes to this plan</Typography>
          <Button size="small" onClick={() => selectedId != null && (setRows((plan?.activities ?? []).map(withKey)), setDirty(false))} sx={{ color: 'inherit !important', opacity: 0.8 }}>Discard</Button>
          <Button size="small" variant="contained" onClick={() => void savePlan()} disabled={saving} startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <Save size={15} />}>Save plan</Button>
        </Box>
      )}

      {editing && (
        <ActivityEditor key={editing.key} activity={editing} list={shown.length ? shown : rows} canEdit={canEdit} msOptions={msOptions} teamOptions={teamOptions} workload={workload}
          suggestId={suggestId} onClose={() => setEditing(null)} onNavigate={setEditing}
          onSave={(a, next) => { commit(a); setEditing(next ?? null); }} onDelete={() => remove(editing.key)}
          onDuplicate={(a) => { const copy = withKey({ ...a, activityId: suggestId(a.milestoneNumber ?? ''), activityStatus: 'Open' }); commit(copy); setEditing(copy); }} />
      )}

      {/* With plan activities, the project's tasks and Assign task follow straight after the plan. */}
      {canAssignActivity && project && rows.length > 0 && !planLoading && (
        <Box sx={{ mt: 2.4 }}><ProjectActivityPage embedded projectRef={project.id} onTasks={takeTasks} /></Box>
      )}

      <Dialog open={confirmLeave != null} onClose={() => setConfirmLeave(null)} maxWidth="xs" fullWidth slotProps={{ paper: { sx: { borderRadius: '22px' } } }}>
        <Box sx={{ p: 3, textAlign: 'center' }}>
          <Typography sx={{ fontSize: 19, fontWeight: 800 }}>Leave without saving?</Typography>
          <Typography sx={{ mt: 0.8, color: 'var(--gn-text-3)' }}>Your changes to this plan haven't been saved yet.</Typography>
          <Box sx={{ display: 'flex', gap: 1.2, mt: 2.4 }}>
            <Button fullWidth variant="outlined" onClick={() => { const id = confirmLeave; setConfirmLeave(null); setDirty(false); if (id != null) setSelectedId(id); }}>Discard</Button>
            <Button fullWidth variant="contained" onClick={async () => { const id = confirmLeave; setConfirmLeave(null); await savePlan(); if (id != null) setSelectedId(id); }}>Save &amp; switch</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  );
}

/* ---------------- Activity editor popup ---------------- */
interface EditorProps {
  activity: Activity; list: Activity[]; canEdit: boolean; msOptions: [string, string][]; teamOptions: string[]; workload: [string, number][];
  suggestId: (ms: string) => string; onClose: () => void; onNavigate: (a: Activity) => void;
  onSave: (a: Activity, next?: Activity) => void; onDelete: () => void; onDuplicate: (a: Activity) => void;
}

function ActivityEditor({ activity, list, canEdit, msOptions, teamOptions, workload, suggestId, onClose, onNavigate, onSave, onDelete, onDuplicate }: EditorProps) {
  const [a, setA] = useState<Activity>(activity);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const idx = list.findIndex((r) => r.key === activity.key);
  const isNew = idx === -1;
  const prev = idx > 0 ? list[idx - 1] : undefined;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : undefined;
  const set = (patch: Partial<Activity>) => setA((x) => ({ ...x, ...patch }));
  const changed = JSON.stringify(a) !== JSON.stringify(activity);
  const team = people(a.teamMember);
  const duration = a.startDate && a.endDate ? days(a.startDate, a.endDate) : 0;
  const late = isOverdue(a) ? lateBy(a) : 0;
  const warnings = [
    !a.activity?.trim() && 'Give the activity a name',
    !team.length && 'No one is assigned',
    a.startDate && a.endDate && a.endDate < a.startDate && 'End date is before start date',
    ...team.filter((p) => (workload.find(([n]) => n === p)?.[1] ?? 0) > 100).map((p) => `${p.split(' ')[0]} is already over 100% loaded`),
  ].filter(Boolean) as string[];
  const valid = !!a.activity?.trim() && !(a.startDate && a.endDate && a.endDate < a.startDate);
  const go = (target?: Activity) => { if (!target) return; if (changed && canEdit && valid) onSave(a, target); else onNavigate(target); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canEdit && valid) onSave(a);
      if (e.altKey && e.key === 'ArrowRight') go(next);
      if (e.altKey && e.key === 'ArrowLeft') go(prev);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const label = (t: string) => <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.7 }}>{t}</Typography>;
  const pill = (active: boolean, tone = 'var(--gn-primary)') => ({ px: 1.4, py: 0.6, borderRadius: '99px', border: '1.5px solid', borderColor: active ? tone : 'var(--gn-border)', bgcolor: active ? `color-mix(in srgb, ${tone} 14%, var(--gn-surface))` : 'var(--gn-surface)', color: active ? tone : 'var(--gn-text-2)', fontFamily: 'inherit', fontWeight: 750, fontSize: 13, cursor: canEdit ? 'pointer' : 'default' });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: '24px', overflow: 'hidden' } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, px: 3, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
        <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.22)' }}>{isNew ? <Plus size={22} /> : <Pencil size={20} />}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 19, fontWeight: 800 }}>{isNew ? 'New activity' : canEdit ? 'Edit activity' : 'Activity details'}</Typography>
          <Typography noWrap sx={{ fontSize: 13, opacity: 0.9 }}>{isNew ? 'Fill the essentials — ID and delay are worked out for you' : `${idx + 1} of ${list.length} · ${a.activityId || ''}`}</Typography>
        </Box>
        {!isNew && <>
          <Tooltip title="Previous activity (Alt ←)"><span><IconButton disabled={!prev} onClick={() => go(prev)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronLeft size={18} /></IconButton></span></Tooltip>
          <Tooltip title="Next activity (Alt →)"><span><IconButton disabled={!next} onClick={() => go(next)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronRight size={18} /></IconButton></span></Tooltip>
        </>}
        <IconButton onClick={onClose} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
      </Box>

      <Box sx={{ p: 3, display: 'grid', gap: 2.4, maxHeight: '68vh', overflow: 'auto' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '150px 1fr 220px' }, gap: 1.6 }}>
          <Box>{label('Milestone #')}
            <TextField select fullWidth size="small" disabled={!canEdit} value={a.milestoneNumber ?? ''} onChange={(e) => {
              const ms = e.target.value; const nm = msOptions.find(([n]) => n === ms)?.[1];
              set({ milestoneNumber: ms, milestoneName: nm ?? (ms === activity.milestoneNumber ? activity.milestoneName : ''), activityId: isNew || ms !== activity.milestoneNumber ? suggestId(ms) : activity.activityId });
            }}>
              {[...new Set([...msOptions.map(([n]) => n), String((Number(msOptions[msOptions.length - 1]?.[0]) || 0) + 1)])].map((n) => <MenuItem key={n} value={n}>M{n}{msOptions.some(([m]) => m === n) ? '' : ' (new)'}</MenuItem>)}
            </TextField>
          </Box>
          <Box>{label('Milestone name')}<TextField fullWidth size="small" disabled={!canEdit} value={a.milestoneName ?? ''} onChange={(e) => set({ milestoneName: e.target.value })} placeholder="e.g. UAT & sign-off" /></Box>
          <Box>{label('Activity ID')}
            <TextField fullWidth size="small" disabled={!canEdit} value={a.activityId ?? ''} onChange={(e) => set({ activityId: e.target.value })}
              slotProps={{ input: { endAdornment: canEdit ? <Tooltip title="Suggest an ID"><IconButton size="small" onClick={() => set({ activityId: suggestId(a.milestoneNumber ?? '') })}><Wand2 size={15} /></IconButton></Tooltip> : undefined } }} />
          </Box>
        </Box>

        <Box>{label('Activity')}<TextField fullWidth multiline minRows={2} disabled={!canEdit} autoFocus={isNew} value={a.activity ?? ''} onChange={(e) => set({ activity: e.target.value })} placeholder="What needs to happen?" /></Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.4fr 1fr' }, gap: 1.6 }}>
          <Box>{label('Team members')}
            <Autocomplete multiple freeSolo size="small" disabled={!canEdit} options={teamOptions} value={team} onChange={(_, v) => set({ teamMember: (v as string[]).join(', ') })}
              renderValue={(value, getItemProps) => value.map((option, index) => {
                const load = workload.find(([n]) => n === option)?.[1] ?? 0;
                const { key, ...rest } = getItemProps({ index });
                return <Chip key={key} {...rest} size="small" avatar={<Avatar sx={{ background: 'var(--gn-gradient)', color: '#fff !important', fontSize: '10px !important', fontWeight: 800 }}>{initials(option)}</Avatar>} label={`${option}${load ? ` · ${load}%` : ''}`} color={load > 100 ? 'error' : 'default'} />;
              })}
              renderInput={(params) => <TextField {...params} placeholder={team.length ? '' : 'Type a name'} />} />
          </Box>
          <Box>{label('Deliverable')}<TextField fullWidth size="small" disabled={!canEdit} value={a.deliverable ?? ''} onChange={(e) => set({ deliverable: e.target.value })} placeholder="e.g. Signed-off build" /></Box>
        </Box>

        <Box>
          {label(`Schedule${duration > 0 ? ` · ${duration} days` : ''}`)}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2 }}>
            <TextField type="date" size="small" disabled={!canEdit} value={a.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value })} slotProps={{ htmlInput: { 'aria-label': 'Start date' } }} />
            <ChevronRight size={16} color="var(--gn-text-3)" />
            <TextField type="date" size="small" disabled={!canEdit} value={a.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value })} slotProps={{ htmlInput: { 'aria-label': 'End date' } }} />
            {canEdit && [['+1 week', 7], ['+2 weeks', 14], ['+1 month', 30]].map(([l, n]) => (
              <Box key={l as string} component="button" type="button" onClick={() => set({ endDate: addDays(a.startDate || today(), n as number) })} sx={pill(false)}>{l}</Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.3fr' }, gap: 2 }}>
          <Box>{label('Resource loading')}
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>{LOADS.map((l) => <Box key={l} component="button" type="button" disabled={!canEdit} onClick={() => set({ resourceLoading: l })} sx={pill(a.resourceLoading === l)}>{l}</Box>)}</Box>
          </Box>
          <Box>{label('Status')}
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>{STATUSES.map((s) => <Box key={s} component="button" type="button" disabled={!canEdit} onClick={() => set({ activityStatus: s })} sx={pill((a.activityStatus || 'Open').toLowerCase() === s.toLowerCase(), statusTone(s))}>{s}</Box>)}</Box>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, px: 1.4, py: 0.8, borderRadius: '12px', bgcolor: late ? 'color-mix(in srgb, var(--gn-danger) 10%, var(--gn-surface))' : 'var(--gn-surface-2)', color: late ? 'var(--gn-danger)' : 'var(--gn-text-2)', fontWeight: 750, fontSize: 13 }}>
            <CalendarClock size={15} />{late ? `Delay worked out: ${late} days past the end date` : isDone(a) ? 'Completed — no delay' : 'On schedule — delay 0 days'}
          </Box>
          {warnings.map((w) => <Box key={w} sx={{ display: 'flex', alignItems: 'center', gap: 0.6, px: 1.3, py: 0.8, borderRadius: '12px', bgcolor: 'color-mix(in srgb, var(--gn-warning) 12%, var(--gn-surface))', color: 'var(--gn-warning)', fontWeight: 750, fontSize: 13 }}><Users size={14} />{w}</Box>)}
        </Box>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        {canEdit && !isNew && (confirmDelete
          ? <><Button color="error" variant="contained" size="small" onClick={onDelete} startIcon={<Trash2 size={15} />}>Yes, delete</Button><Button size="small" onClick={() => setConfirmDelete(false)}>Keep</Button></>
          : <><Tooltip title="Delete"><IconButton color="error" onClick={() => setConfirmDelete(true)}><Trash2 size={18} /></IconButton></Tooltip>
            <Tooltip title="Duplicate"><IconButton onClick={() => onDuplicate(a)}><Copy size={17} /></IconButton></Tooltip></>)}
        <Typography sx={{ display: { xs: 'none', md: 'block' }, ml: 1, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>{canEdit ? 'Ctrl+Enter to apply · Alt+←/→ to move' : 'Read-only — only the project manager can edit'}</Typography>
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" onClick={onClose}>{canEdit ? 'Cancel' : 'Close'}</Button>
        {canEdit && !isNew && next && <Button variant="outlined" disabled={!valid} onClick={() => onSave(a, next)} endIcon={<ChevronRight size={16} />}>Apply &amp; next</Button>}
        {canEdit && <Button variant="contained" disabled={!valid} onClick={() => onSave(a)} startIcon={<CheckCircle2 size={16} />}>{isNew ? 'Add to plan' : 'Apply'}</Button>}
      </Box>
    </Dialog>
  );
}
