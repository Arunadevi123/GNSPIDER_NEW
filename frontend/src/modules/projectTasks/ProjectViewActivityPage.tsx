import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Tooltip, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tab, Tabs, TextField, Typography,
} from '@mui/material';
import { AlarmClock, ArrowLeft, BadgeCheck, CheckCircle2, CircleCheck, Eye, XCircle, ClipboardCheck, FolderCheck, FolderKanban, Hourglass, ListChecks, } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { panelSx } from '../../components/ui/smartKit';
import { splitManagers } from '../projects/projectManagers';
import TeamOverview from './TeamOverview';
import { CompletionActions, CompletionStatus } from './CompletionFlow';
import {
  errorMessage, finishedOnTime, prettyStamp, isOverdue, plural, prettyDate, priorityTone, projectClosed, projectLabel, projectTaskApi, statusTone, workingDays, type ProjectTask, type TaskProject,
} from './projectTaskApi';

type Focus = '' | 'open' | 'pending' | 'overdue' | 'done';
const PENDING = 'Pending Approval';

export default function ProjectViewActivityPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const employeeView = user?.role === 'EMPLOYEE';
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(() => (location.state as { message?: string } | null)?.message ?? '');
  const [project, setProject] = useState('');
  const [employee, setEmployee] = useState('');
  const [focus, setFocus] = useState<Focus>('');
  const [manager, setManager] = useState('');
  const [tab, setTab] = useState<'tasks' | 'teams'>('tasks');
  const [allProjects, setAllProjects] = useState<TaskProject[]>([]);
  const seesAllManagers = user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'HR';
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<ProjectTask | null>(null);
  const [reason, setReason] = useState('');
  /** The task opened with the eye icon. */
  const [viewing, setViewing] = useState<ProjectTask | null>(null);
  /** Employee closing their work: one task, or all their open tasks of a project. */
  const [closing, setClosing] = useState<{ title: string; tasks: ProjectTask[]; manager: string } | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);
  /** A manager moving one project's finished tasks a step on: to the delivery manager, approved by them, or closed. */
  const [projectStep, setProjectStep] = useState<{ kind: 'request' | 'dmApprove' | 'close'; title: string; tasks: ProjectTask[] } | null>(null);
  const [stepNote, setStepNote] = useState('');

  const load = useCallback(() => Promise.all([projectTaskApi.tasks(), employeeView ? null : projectTaskApi.options()])
    .then(([nextTasks, options]) => { setTasks(nextTasks); setAllProjects(options?.projects ?? []); })
    .catch((reason: unknown) => setError(errorMessage(reason, 'Unable to load project tasks.')))
    .finally(() => setLoading(false)), [employeeView]);
  useEffect(() => { void load(); }, [load]);

  const sendBack = async () => {
    if (!rejecting || !reason.trim()) return;
    setBusyId(rejecting.id); setError('');
    try {
      const saved = await projectTaskApi.reject(rejecting.id, reason.trim());
      setTasks((current) => current.map((t) => (t.id === saved.id ? saved : t)));
      setMessage(`Sent "${rejecting.task}" back to ${rejecting.employeeName}.`);
      setRejecting(null); setReason('');
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to send this task back.'));
    } finally { setBusyId(null); }
  };

  // Step 1 of the sign-off: the employee closes their tasks; each waits for the project manager (✓ / ✗), who sends it
  // to the delivery manager (Completion Approvals); after the delivery manager approves, the project manager closes it.
  const closeWork = async () => {
    if (!closing) return;
    setCloseBusy(true); setError('');
    try {
      for (const t of closing.tasks) await projectTaskApi.setStatus(t.id, 'Completed');
      setMessage(`Sent ${plural(closing.tasks.length, 'task')} of ${closing.title} to ${closing.manager} for approval. After the delivery manager approves, the project manager closes ${closing.tasks.length === 1 ? 'it' : 'them'}.`);
      setClosing(null);
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to close this work.'));
      await load();
    } finally { setCloseBusy(false); }
  };
  const closable = (t: ProjectTask) => employeeView && t.mine && t.status !== 'Completed' && t.status !== PENDING;
  const askClose = (title: string, list: ProjectTask[]) => setClosing({ title, tasks: list, manager: list[0]?.assignedBy || list[0]?.projectManager || 'your project manager' });
  /** The employee's close icon for a set of tasks (a project row, or one task), or where they are in the sign-off. */
  const closeIcon = (title: string, list: ProjectTask[]) => {
    const mine = list.filter((t) => t.mine);
    const open = mine.filter(closable);
    if (open.length) {
      return <Tooltip title={list.length === 1 ? 'Close this task: send it to your project manager for approval' : `Close the project: send your ${plural(open.length, 'open task')} to your project manager for approval`}>
        <span><IconButton size="small" color="success" aria-label={`Close ${title}`} onClick={(e) => { e.stopPropagation(); askClose(title, open); }}><FolderCheck size={19} /></IconButton></span>
      </Tooltip>;
    }
    if (mine.some((t) => t.status === PENDING)) {
      const withDm = mine.some((t) => t.status === PENDING && t.dmStatus === 'Requested');
      return <Tooltip title={withDm ? 'With the delivery manager for approval' : 'Waiting for the project manager'}><span><IconButton size="small" disabled aria-label="Waiting for approval"><Hourglass size={18} /></IconButton></span></Tooltip>;
    }
    if (mine.length && mine.every((t) => t.status === 'Completed')) {
      return <Tooltip title="Approved and closed"><span><IconButton size="small" color="success" disabled aria-label="Closed"><BadgeCheck size={19} /></IconButton></span></Tooltip>;
    }
    return null;
  };

  const runProjectStep = async () => {
    if (!projectStep) return;
    const { kind, title, tasks: list } = projectStep;
    const note = stepNote.trim();
    setCloseBusy(true); setError('');
    try {
      for (const t of list) {
        if (kind === 'request') await projectTaskApi.requestDm(t.id, note);
        else if (kind === 'dmApprove') await projectTaskApi.dmApprove(t.id, note);
        else await projectTaskApi.approve(t.id);
      }
      setMessage(kind === 'request' ? `Sent ${title} (${plural(list.length, 'task')}) to the delivery manager for approval.`
        : kind === 'dmApprove' ? `Approved ${title} (${plural(list.length, 'task')}). The project manager can now close it.`
          : `Closed ${title}: ${plural(list.length, 'task')} completed.`);
      setProjectStep(null); setStepNote('');
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to save this step.'));
      await load();
    } finally { setCloseBusy(false); }
  };
  /** The manager's icon for one project: only that project's tasks move. */
  const projectAction = (title: string, rows: ProjectTask[]) => {
    const pend = rows.filter((t) => t.status === PENDING);
    const dmToApprove = pend.filter((t) => t.canDmReview && t.dmStatus === 'Requested');
    const toClose = pend.filter((t) => t.canApprove && t.dmStatus === 'Approved');
    const toSend = pend.filter((t) => t.canApprove && !t.canDmReview && (!t.dmStatus || t.dmStatus === 'Rejected'));
    const step = (kind: NonNullable<typeof projectStep>['kind'], list: ProjectTask[]) => (e: React.MouseEvent) => { e.stopPropagation(); setStepNote(''); setProjectStep({ kind, title, tasks: list }); };
    if (dmToApprove.length) return <Tooltip title={`Approve the completion of this project (${plural(dmToApprove.length, 'task')})`}><span><IconButton size="small" color="success" aria-label={`Approve ${title}`} onClick={step('dmApprove', dmToApprove)}><CheckCircle2 size={20} /></IconButton></span></Tooltip>;
    if (toClose.length) return <Tooltip title={`The delivery manager approved: close this project (${plural(toClose.length, 'task')})`}><span><IconButton size="small" color="success" aria-label={`Close ${title}`} onClick={step('close', toClose)}><FolderCheck size={20} /></IconButton></span></Tooltip>;
    if (toSend.length) return <Tooltip title={`Approve: send this project (${plural(toSend.length, 'finished task')}) to the delivery manager`}><span><IconButton size="small" color="success" aria-label={`Send ${title} to the delivery manager`} onClick={step('request', toSend)}><CheckCircle2 size={20} /></IconButton></span></Tooltip>;
    if (pend.some((t) => t.dmStatus === 'Requested')) return <Tooltip title="With the delivery manager"><span><IconButton size="small" disabled aria-label="With the delivery manager"><Hourglass size={18} /></IconButton></span></Tooltip>;
    if (rows.length && rows.every((t) => t.status === 'Completed')) return <Tooltip title="Approved and closed"><span><IconButton size="small" color="success" disabled aria-label="Closed"><BadgeCheck size={20} /></IconButton></span></Tooltip>;
    return <Tooltip title={pend.length ? 'Waiting for the project manager' : 'Waiting for the employees to close their tasks'}><span><IconButton size="small" disabled aria-label="Not ready to close"><FolderCheck size={19} /></IconButton></span></Tooltip>;
  };
  const projectInfo = useMemo(() => new Map(allProjects.map((p) => [p.id, p])), [allProjects]);
  const createdBy = (ref: number) => projectInfo.get(ref)?.assignedBy?.trim() || '';

  const teamsTab = tab === 'teams';
  // The teams tab also lists projects and managers that have no tasks yet.
  const projects = useMemo(() => [...new Map([...(teamsTab ? allProjects.map((p): [number, string] => [p.id, projectLabel(p)]) : []), ...tasks.filter((t) => !projectClosed(t)).map((t): [number, string] => [t.projectRef, projectLabel(t)])]).entries()], [tasks, allProjects, teamsTab]);
  const employees = useMemo(() => [...new Map(tasks.map((t) => [t.employeeId, t.employeeName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [tasks]);
  const managers = useMemo(() => [...new Set([...(teamsTab ? allProjects : []), ...tasks].flatMap((row) => splitManagers(row.projectManager)))].filter((name) => /\p{L}/u.test(name)).sort((a, b) => a.localeCompare(b)), [tasks, allProjects, teamsTab]);
  const changeTab = (next: typeof tab) => { setTab(next); setProject(''); setManager(''); setEmployee(''); };
  const scoped = tasks.filter((t) => (!manager || splitManagers(t.projectManager).includes(manager)) && (!project || String(t.projectRef) === project) && (!employee || t.employeeId === employee));
  const isOpen = (t: ProjectTask) => t.status !== 'Completed' && t.status !== PENDING;
  const shown = scoped.filter((t) => focus === '' || (focus === 'open' ? isOpen(t) : focus === 'pending' ? t.status === PENDING : focus === 'done' ? t.status === 'Completed' : isOverdue(t)));
  const groups = new Map<number, ProjectTask[]>();
  shown.forEach((t) => groups.set(t.projectRef, [...(groups.get(t.projectRef) ?? []), t]));
  const toggle = (next: Focus) => setFocus((current) => (current === next ? '' : next));

  return (
    <>
      <PageHeader icon={ListChecks} title="Project View Activity" subtitle={employeeView ? 'Tasks your project managers gave you, project by project' : 'Tasks given to employees, project by project'}
        actions={employeeView ? undefined : <Button variant="contained" onClick={() => void navigate('/project-tracking')}>Open tracking</Button>} />
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      {!employeeView && (
        <Tabs value={tab} onChange={(_, value: typeof tab) => changeTab(value)} sx={{ mb: 1.6 }}>
          <Tab value="tasks" label="Tasks" />
          <Tab value="teams" label={seesAllManagers ? 'Managers & teams' : 'My projects & teams'} />
        </Tabs>
      )}
      {!teamsTab && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5,1fr)' }, gap: 1.6, mb: 2 }}>
        <InsightCard icon={FolderKanban} tone="var(--gn-primary)" title={plural(new Set(scoped.map((t) => t.projectRef)).size, 'project')} detail={`${scoped.length} tasks in total`} active={!focus} onClick={() => setFocus('')} />
        <InsightCard icon={ClipboardCheck} tone="var(--gn-warning)" title={`${scoped.filter(isOpen).length} open`} detail="Assigned or in progress" active={focus === 'open'} onClick={() => toggle('open')} />
        <InsightCard icon={Hourglass} tone="var(--gn-violet)" title={`${scoped.filter((t) => t.status === PENDING).length} ${employeeView ? 'waiting' : 'to approve'}`}
          detail={employeeView ? 'Waiting for manager approval' : scoped.some((t) => t.canDmReview) ? `${scoped.filter((t) => t.canDmReview).length} sent to you by project managers` : 'Finished by employees'} active={focus === 'pending'} onClick={() => toggle('pending')} />
        <InsightCard icon={AlarmClock} tone="var(--gn-danger)" title={`${scoped.filter(isOverdue).length} overdue`} detail="Past the completion date" active={focus === 'overdue'} onClick={() => toggle('overdue')} />
        <InsightCard icon={CircleCheck} tone="var(--gn-success)" title={`${scoped.filter((t) => t.status === 'Completed').length} completed`} detail="Approved by the project manager" active={focus === 'done'} onClick={() => toggle('done')} />
      </Box>}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.4, mb: 2 }}>
        <TextField select size="small" label="Project" value={project} onChange={(e) => setProject(e.target.value)} sx={{ minWidth: 240, bgcolor: 'var(--gn-surface)' }}>
          <MenuItem value="">All projects</MenuItem>
          {projects.map(([id, label]) => <MenuItem key={id} value={String(id)}>{label}</MenuItem>)}
        </TextField>
        {seesAllManagers && (
          <TextField select size="small" label="Project manager" value={manager} onChange={(e) => setManager(e.target.value)} sx={{ minWidth: 220, bgcolor: 'var(--gn-surface)' }}>
            <MenuItem value="">All project managers</MenuItem>
            {managers.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
          </TextField>
        )}
        {!employeeView && (
          <TextField select size="small" label="Employee" value={employee} onChange={(e) => setEmployee(e.target.value)} sx={{ minWidth: 220, bgcolor: 'var(--gn-surface)' }}>
            <MenuItem value="">All employees</MenuItem>
            {employees.map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          </TextField>
        )}
      </Box>

      {loading ? <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}><CircularProgress size={28} /></Box> : teamsTab ? (
        <TeamOverview projects={allProjects} tasks={scoped} manager={seesAllManagers ? manager : user?.name.trim() ?? ''} project={project} employee={employee} />
      ) : groups.size === 0 ? (
        <Box sx={{ ...panelSx, py: 7, textAlign: 'center' }}>
          <Typography sx={{ fontSize: 17, fontWeight: 800 }}>{tasks.length ? 'No tasks match these filters' : 'No project tasks yet'}</Typography>
          <Typography sx={{ mt: 0.5, color: 'var(--gn-text-3)' }}>{tasks.length ? 'Clear a filter to see more.' : employeeView ? 'Your project manager’s tasks will appear here.' : 'Assign a task in Project Activity to see it here.'}</Typography>
        </Box>
      ) : !project ? (
        // First the projects; picking one opens its tasks below.
        <Box sx={{ ...panelSx, p: 0, overflow: 'hidden' }}>
          <TableContainer>
            <Table size="small" sx={{ minWidth: 900, '& th': { bgcolor: 'var(--gn-brand-fill)', color: 'var(--gn-text)', fontWeight: 800, whiteSpace: 'nowrap' }, '& td': { borderColor: 'var(--gn-border)' } }}>
              <TableHead><TableRow>{['Project', 'Project manager', 'Start', 'End', 'Tasks', 'Open', employeeView ? 'Waiting' : 'To approve', 'Overdue', 'Progress', ...(employeeView ? [] : ['Created by']), 'Action'].map((h, i) => <TableCell key={i} align={i >= 4 && i <= 7 ? 'right' : h === 'Action' ? 'center' : 'left'}>{h}</TableCell>)}</TableRow></TableHead>
              <TableBody>
                {[...groups.entries()].map(([ref, rows]) => {
                  const first = rows[0];
                  const done = rows.filter((t) => t.status === 'Completed').length;
                  const open = () => setProject(String(ref));
                  return (
                    <TableRow key={ref} hover onClick={open} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') open(); }} sx={{ cursor: 'pointer' }}>
                      <TableCell>
                        <Box sx={{ fontWeight: 800, color: 'var(--gn-primary)' }}>{first.projectFullName?.trim() || first.projectName || 'Project'}</Box>
                        <Box sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{projectLabel(first)}</Box>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 260, whiteSpace: 'normal' }}>{first.projectManagers || first.projectManager || '—'}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{prettyDate(first.projectStart)}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{prettyDate(first.projectEnd)}</TableCell>
                      <TableCell align="right">{rows.length}</TableCell>
                      <TableCell align="right">{rows.filter(isOpen).length}</TableCell>
                      <TableCell align="right">{rows.filter((t) => t.status === PENDING).length}</TableCell>
                      <TableCell align="right" sx={{ color: rows.some(isOverdue) ? 'var(--gn-danger)' : undefined, fontWeight: rows.some(isOverdue) ? 800 : undefined }}>{rows.filter(isOverdue).length}</TableCell>
                      <TableCell><StatusChip label={`${done} of ${rows.length} completed`} tone={done === rows.length ? 'success' : 'info'} /></TableCell>
                      {!employeeView && <TableCell sx={{ whiteSpace: 'nowrap' }}>{createdBy(ref) || '—'}</TableCell>}
                      <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                        {employeeView ? closeIcon(first.projectFullName?.trim() || first.projectName || 'this project', rows) : projectAction(first.projectFullName?.trim() || first.projectName || 'this project', rows)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      ) : [...groups.entries()].map(([ref, rows]) => {
        const first = rows[0];
        const all = scoped.filter((t) => t.projectRef === ref);
        return (
          <Box key={ref} sx={{ ...panelSx, p: 0, mb: 2, overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, p: 2 }}>
              <Button size="small" variant="outlined" startIcon={<ArrowLeft size={15} />} onClick={() => setProject('')}>All projects</Button>
              <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
                <Typography sx={{ fontSize: 17, fontWeight: 800 }}>{first.projectFullName?.trim() || first.projectName || 'Project'}</Typography>
                <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{projectLabel(first)}</Typography>
              </Box>
              <Box><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Project manager</Typography><Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{first.projectManagers || first.projectManager || '—'}</Typography></Box>
              {!employeeView && createdBy(ref) && <Box><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Created by</Typography><Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{createdBy(ref)}</Typography></Box>}
              <Box><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Project start and end</Typography><Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{prettyDate(first.projectStart)} → {prettyDate(first.projectEnd)}</Typography></Box>
              {!employeeView && (projectInfo.get(ref)?.milestoneList?.length ?? 0) > 0 && <Box><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Milestones</Typography><Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{projectInfo.get(ref)?.milestoneList?.length}</Typography></Box>}
              {!employeeView && <Box onClick={(e) => e.stopPropagation()}>{projectAction(first.projectFullName?.trim() || first.projectName || 'this project', all)}</Box>}
              <StatusChip label={`${all.filter((t) => t.status === 'Completed').length} of ${all.length} completed`} tone={all.every((t) => t.status === 'Completed') ? 'success' : 'info'} />
            </Box>
            <TableContainer>
              <Table size="small" sx={{ minWidth: 1180, '& th': { bgcolor: 'var(--gn-brand-fill)', color: 'var(--gn-text)', fontWeight: 800, whiteSpace: 'nowrap' }, '& td': { borderColor: 'var(--gn-border)', verticalAlign: 'top' }}}>
                <TableHead><TableRow>{['Employee', 'Project task', 'Description', 'Reporting Manager', 'Start', 'Complete on', 'Days', 'Priority', 'Status', 'Worked', 'Action'].map((h, i) => <TableCell key={i} align={h === 'Action' ? 'center' : undefined}>{h}</TableCell>)}</TableRow></TableHead>
                <TableBody>
                  {rows.map((t) => (
                    <TableRow key={t.id} hover>
                      <TableCell><NameCell name={t.employeeName} sub={t.employeeId} /></TableCell>
                      <TableCell sx={{ minWidth: 150, maxWidth: 220, fontWeight: 750, overflowWrap: 'anywhere' }}>{t.task}</TableCell>
                      <TableCell sx={{ minWidth: 200, maxWidth: 280, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.description || '—'}</TableCell>
                      <TableCell sx={{ minWidth: 130 }}>{t.projectManager || '—'}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{prettyDate(t.startDate)}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{prettyDate(t.dueDate)}{isOverdue(t) && <Box sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-danger)' }}>Overdue</Box>}</TableCell>
                      <TableCell>{workingDays(t.startDate, t.dueDate)}</TableCell>
                      <TableCell><StatusChip label={t.priority} tone={priorityTone(t.priority)} /></TableCell>
                      <TableCell sx={{ minWidth: 150 }}>
                        <StatusChip label={t.status} tone={statusTone(t.status)} />
                        {t.status === 'Completed' && t.completedOn && <Box sx={{ mt: 0.4, fontSize: 12, color: 'var(--gn-text-3)' }}>{prettyDate(t.completedOn)}<Box sx={{ fontWeight: 800, color: finishedOnTime(t) ? 'var(--gn-success)' : 'var(--gn-danger)' }}>{finishedOnTime(t) ? 'On time' : 'Late'}</Box></Box>}
                        {t.status === PENDING && <Box sx={{ mt: 0.4, fontSize: 12, color: 'var(--gn-text-3)' }}>Finished {prettyDate(t.completedOn)}</Box>}
                        <CompletionStatus task={t} />
                        {t.reviewNote && t.status !== 'Completed' && t.status !== PENDING && <Box sx={{ mt: 0.4, fontSize: 12, color: 'var(--gn-danger)', maxWidth: 220, overflowWrap: 'anywhere' }}>Sent back: {t.reviewNote}</Box>}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{t.daysWorked} day{t.daysWorked === 1 ? '' : 's'} · {t.hours}h{t.leaveDays > 0 && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{t.leaveDays} on leave</Box>}</TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        {t.status === PENDING && (t.canApprove || t.canDmReview) ? (
                          <CompletionActions iconsOnly task={t} onSendBack={(task) => { setRejecting(task); setReason(''); }}
                            onDone={(saved, text) => { setTasks((current) => current.map((x) => (x.id === saved.id ? saved : x))); setMessage(text); void load(); }}
                            onError={setError} />
                        ) : t.canApprove || t.canDmReview ? (
                          t.status === 'Completed'
                            ? <Tooltip title="Approved and closed"><span><IconButton size="small" color="success" disabled aria-label="Approved"><BadgeCheck size={20} /></IconButton></span></Tooltip>
                            : (
                              <Tooltip title="Approve or reject once the employee clicks Project finished">
                                <Box component="span" sx={{ display: 'inline-flex', gap: 0.5 }}>
                                  <IconButton size="small" disabled aria-label="Approve"><CheckCircle2 size={20} /></IconButton>
                                  <IconButton size="small" disabled aria-label="Reject"><XCircle size={20} /></IconButton>
                                </Box>
                              </Tooltip>
                            )
                        ) : (
                          <Box component="span" sx={{ display: 'inline-flex', gap: 0.5 }}>
                            {employeeView && closeIcon(`"${t.task}"`, [t])}
                            <Tooltip title="View details"><IconButton size="small" color="primary" aria-label={`View ${t.task}`} onClick={() => setViewing(t)}><Eye size={17} /></IconButton></Tooltip>
                          </Box>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        );
      })}
      <Dialog open={Boolean(closing)} onClose={() => !closeBusy && setClosing(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Close {closing?.title}?</DialogTitle>
        <DialogContent>
          <Typography>
            {closing ? `${plural(closing.tasks.length, 'task')} go${closing.tasks.length === 1 ? 'es' : ''} to ${closing.manager} for approval. ` : ''}
            The project manager sends it to the delivery manager; after the delivery manager approves, the project manager closes it and your DSR entries on it are approved.
          </Typography>
          {closing && closing.tasks.length > 1 && (
            <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2.4, color: 'var(--gn-text-2)', fontSize: 13.5 }}>{closing.tasks.map((t) => <li key={t.id}>{t.task}</li>)}</Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setClosing(null)} disabled={closeBusy}>Not yet</Button>
          <Button variant="contained" color="success" disabled={closeBusy} startIcon={<FolderCheck size={16} />} onClick={() => void closeWork()}>Close and send for approval</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(projectStep)} onClose={() => !closeBusy && setProjectStep(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 800 }}>
          {projectStep?.kind === 'request' ? `Send ${projectStep.title} to the delivery manager?` : projectStep?.kind === 'dmApprove' ? `Approve ${projectStep?.title}?` : `Close ${projectStep?.title}?`}
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1.2, color: 'var(--gn-text-3)', fontSize: 13.5 }}>
            {projectStep?.kind === 'request' ? 'Only this project’s finished tasks go to the delivery manager (Completion Approvals).'
              : projectStep?.kind === 'dmApprove' ? 'The project manager can then close these tasks.'
                : 'These tasks become Completed and the employees’ DSR entries on them are approved. The details stay on this page.'}
          </Typography>
          {projectStep && (
            <Box component="ul" sx={{ mt: 0, mb: 1.5, pl: 2.4, color: 'var(--gn-text-2)', fontSize: 13.5 }}>
              {projectStep.tasks.map((t) => <li key={t.id}>{t.task} · {t.employeeName}</li>)}
            </Box>
          )}
          {projectStep && projectStep.kind !== 'close' && (
            <TextField fullWidth multiline minRows={2} label={projectStep.kind === 'request' ? 'Message to the delivery manager (optional)' : 'Message to the project manager (optional)'}
              value={stepNote} onChange={(e) => setStepNote(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setProjectStep(null)} disabled={closeBusy}>Cancel</Button>
          <Button variant="contained" color="success" disabled={closeBusy} onClick={() => void runProjectStep()}>
            {projectStep?.kind === 'request' ? 'Send' : projectStep?.kind === 'dmApprove' ? 'Approve' : 'Close project'}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!rejecting} onClose={() => setRejecting(null)} fullWidth maxWidth="sm">
        <DialogTitle>Send task back</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1.5, color: 'var(--gn-text-3)' }}>{rejecting ? `"${rejecting.task}" goes back to ${rejecting.employeeName} as In-Progress.` : ''}</Typography>
          <TextField autoFocus fullWidth multiline minRows={3} label="What still needs to be done?" value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejecting(null)}>Cancel</Button>
          <Button variant="contained" color="error" disabled={!reason.trim() || busyId === rejecting?.id} onClick={() => void sendBack()}>Send back</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(viewing)} onClose={() => setViewing(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 800 }}>{viewing?.task}</DialogTitle>
        <DialogContent>
          {viewing && (
            <Box sx={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 1.1, fontSize: 14, '& > :nth-of-type(odd)': { color: 'var(--gn-text-3)', fontWeight: 700 } }}>
              {([
                ['Project', `${viewing.projectFullName?.trim() || viewing.projectName || ''} (${projectLabel(viewing)})`],
                ['Employee', `${viewing.employeeName} (${viewing.employeeId})`],
                ['Activity', viewing.activityType === 'Milestone' ? `Milestone ${viewing.milestone ?? ''}` : 'Project activity'],
                ['Activity ID', viewing.activityCode],
                ['Description', viewing.description],
                ['Deliverable', viewing.deliverable],
                ['Resource loading', viewing.resourceLoading],
                ['Project manager', viewing.projectManager],
                ['Assigned by', viewing.assignedBy],
                ['Schedule', `${prettyDate(viewing.startDate)} → ${prettyDate(viewing.dueDate)} · ${workingDays(viewing.startDate, viewing.dueDate)} working days`],
                ['Priority', viewing.priority],
                ['Status', viewing.status],
                ['Worked', `${plural(viewing.daysWorked, 'day')} · ${viewing.hours}h`],
                ['Created on', viewing.createdAt ? prettyStamp(viewing.createdAt) : ''],
                ['Finished on', viewing.finishedAt ? prettyStamp(viewing.finishedAt) : viewing.completedOn ? prettyDate(viewing.completedOn) : ''],
                ['Closed on', viewing.closedAt ? `${prettyStamp(viewing.closedAt)}${viewing.closedBy ? ` by ${viewing.closedBy}` : ''}` : ''],
              ] as [string, string | undefined][]).filter(([, v]) => v && v.trim()).flatMap(([k, v]) => [
                <Box key={`${k}-k`}>{k}</Box>,
                <Box key={`${k}-v`} sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{v}</Box>,
              ])}
            </Box>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setViewing(null)}>Close</Button></DialogActions>
      </Dialog>
    </>
  );
}
