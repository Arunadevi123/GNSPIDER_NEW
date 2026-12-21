import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import SmartProjects from './SmartProjects';
import { joinManagers, splitManagers } from './projectManagers';
import { projectApi, type AssignedProject, type ProjectExecutionPlan, type ProjectPayload } from '../../api/authApi';

const emptyProject: ProjectPayload = {
  projectId: '', projectName: '', customerName: '', projectManager: '',
  location: '', engagementType: '', status: '', projectType: '', sowNumber: '', fullName: '',
  startDate: '', endDate: '', contactPerson: '', phoneNumber: '', emailAddress: '',
  milestonesJson: '', risksJson: '', wfhEligible: 'No',
};
type MilestoneRow = { number: string; name: string; deliverables: string; startDate: string; endDate: string; status: string; timeline: string; managers?: string };
type RiskRow = { risk: string; description: string; support: string };
const newMilestone = (): MilestoneRow => ({ number: '', name: '', deliverables: '', startDate: '', endDate: '', status: '', timeline: '', managers: '' });
const newRisk = (): RiskRow => ({ risk: '', description: '', support: '' });
function parseRows<T>(raw: string | undefined, fallback: T[], legacyRow: (value: string) => T): T[] {
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed as T[] : fallback;
  } catch {
    return [legacyRow(raw)];
  }
}

function EmployeeProjectExecutionPlan() {
  const [projects, setProjects] = useState<AssignedProject[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [plan, setPlan] = useState<ProjectExecutionPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);
  const [error, setError] = useState('');

  const loadProjects = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const items = await projectApi.assigned();
      setProjects(items);
      if (selectedId && !items.some((project) => String(project.id) === selectedId)) {
        setSelectedId('');
        setPlan(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load assigned project IDs.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects(true);
  }, []);

  useEffect(() => {
    if (!selectedId) { setPlan(null); return; }
    setPlanLoading(true);
    setError('');
    projectApi.executionPlan(Number(selectedId)).then(setPlan)
      .catch((reason: unknown) => { setPlan(null); setError(reason instanceof Error ? reason.message : 'Unable to load the project plan.'); })
      .finally(() => setPlanLoading(false));
  }, [selectedId]);

  const displayDate = (value?: string) => value ? new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const activities = plan?.activities ?? [];
  const inputSx = { '& .MuiOutlinedInput-root': { bgcolor: 'var(--gn-surface)' } };
  return <Box sx={{ width: '100%', minHeight: '100%', color: 'var(--gn-text)' }}>
    <Box sx={{ minHeight: 60, mb: 1.5, px: 2.2, py: 1, display: 'flex', alignItems: 'center', bgcolor: 'var(--gn-brand-fill)', borderRadius: 1.5 }}>
      <Typography component="h1" sx={{ color: 'var(--gn-text)', fontSize: 25, fontWeight: 800 }}>Project Execution Plan</Typography>
    </Box>
    {error && <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError('')}>{error}</Alert>}
    <Paper variant="outlined" sx={{ mb: 1.5, overflow: 'hidden', borderColor: 'var(--gn-border)', borderRadius: 1.5 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,minmax(0,1fr))' }, '& > *': { minWidth: 0 } }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(100px,.65fr) minmax(0,1.2fr)', borderBottom: '1px solid var(--gn-border)' }}>
          <Typography sx={{ p: 1.25, fontWeight: 700, alignSelf: 'center' }}>Project ID</Typography>
          <TextField select size="small" value={selectedId} onChange={(event) => setSelectedId(event.target.value)} disabled={loading} sx={{ m: .7, ...inputSx }} slotProps={{ select: { onOpen: () => void loadProjects() } }}>
            <MenuItem value="">Select Project ID</MenuItem>
            {projects.map((project) => <MenuItem key={project.id} value={String(project.id)}>{project.projectId || project.projectName || `Project ${project.id}`}</MenuItem>)}
            {!projects.length && !loading && <MenuItem value="__none__" disabled>No assigned project IDs found</MenuItem>}
          </TextField>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(100px,.65fr) minmax(0,1.2fr)', borderBottom: '1px solid var(--gn-border)' }}>
          <Typography sx={{ p: 1.25, fontWeight: 700, alignSelf: 'center' }}>Start Date</Typography>
          <TextField size="small" value={displayDate(plan?.startDate)} sx={{ m: .7, ...inputSx }} slotProps={{ input: { readOnly: true } }} />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(100px,.65fr) minmax(0,1.2fr)', borderBottom: '1px solid var(--gn-border)' }}>
          <Typography sx={{ p: 1.25, fontWeight: 700, alignSelf: 'center' }}>Project Manager</Typography>
          <TextField size="small" value={plan?.projectManager ?? ''} placeholder="Project Manager" sx={{ m: .7, ...inputSx }} slotProps={{ input: { readOnly: true } }} />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(100px,.65fr) minmax(0,1.2fr)' }}>
          <Typography sx={{ p: 1.25, fontWeight: 700, alignSelf: 'center' }}>Project Name</Typography>
          <TextField size="small" value={plan?.projectName ?? ''} placeholder="Project Name" sx={{ m: .7, ...inputSx }} slotProps={{ input: { readOnly: true } }} />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(100px,.65fr) minmax(0,1.2fr)' }}>
          <Typography sx={{ p: 1.25, fontWeight: 700, alignSelf: 'center' }}>End Date</Typography>
          <TextField size="small" value={displayDate(plan?.endDate)} sx={{ m: .7, ...inputSx }} slotProps={{ input: { readOnly: true } }} />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(100px,.65fr) minmax(0,1.2fr)' }}>
          <Typography sx={{ p: 1.25, fontWeight: 700, alignSelf: 'center' }}>Milestones</Typography>
          <TextField size="small" value={activities.length || plan?.milestones || ''} placeholder="Number of Milestones" sx={{ m: .7, ...inputSx }} slotProps={{ input: { readOnly: true } }} />
        </Box>
      </Box>
    </Paper>
    <Paper variant="outlined" sx={{ overflow: 'hidden', borderColor: 'var(--gn-border)', borderRadius: 1.5 }}>
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="medium" sx={{ minWidth: 1120, '& th': { bgcolor: 'var(--gn-brand-fill)', color: 'var(--gn-text)', fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap', borderRight: '1px solid rgba(8,45,59,.13)' }, '& td': { fontSize: 13, color: 'var(--gn-text)', borderColor: 'var(--gn-border)' } }}>
          <TableHead><TableRow>{['MS #', 'Milestone Name', 'Activity ID', 'Activity', 'Team Member', 'Deliverable', 'Start Date', 'End Date', 'Resource Loading', 'Delay', 'Activity Status'].map((label) => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
          <TableBody>
            {planLoading ? <TableRow><TableCell colSpan={11} align="center" sx={{ py: 4 }}><CircularProgress size={24} /></TableCell></TableRow> : activities.map((row, index) => <TableRow key={`${row.activityId}-${index}`} hover>
              <TableCell>{row.milestoneNumber || '—'}</TableCell><TableCell>{row.milestoneName || '—'}</TableCell><TableCell>{row.activityId || '—'}</TableCell><TableCell>{row.activity || '—'}</TableCell><TableCell>{row.teamMember || '—'}</TableCell><TableCell>{row.deliverable || '—'}</TableCell><TableCell>{displayDate(row.startDate)}</TableCell><TableCell>{displayDate(row.endDate)}</TableCell><TableCell>{row.resourceLoading || '—'}</TableCell><TableCell>{row.delay || '—'}</TableCell><TableCell>{row.activityStatus || '—'}</TableCell>
            </TableRow>)}
            {!planLoading && !activities.length && <TableRow><TableCell colSpan={11} align="center" sx={{ py: 4, color: 'var(--gn-text-2)' }}>{loading ? 'Loading assigned projects…' : projects.length ? 'No execution activities are available for this project.' : 'No projects are assigned to your account.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>
    </Paper>
  </Box>;
}

export default function ProjectAccessPage() {
  const { user } = useAuth();
  return user?.role === 'EMPLOYEE' ? <EmployeeProjectExecutionPlan /> : <ProjectAccessAdminPage />;
}

function ProjectAccessAdminPage() {
  const { user } = useAuth();
  const canManageProjects = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [projects, setProjects] = useState<AssignedProject[]>([]);
  const [projectManagers, setProjectManagers] = useState<{ employeeId: string; employeeName: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AssignedProject | null>(null);
  const [editing, setEditing] = useState<AssignedProject | null>(null);
  const [draft, setDraft] = useState<ProjectPayload>(emptyProject);
  const [milestones, setMilestones] = useState<MilestoneRow[]>([newMilestone()]);
  const [risks, setRisks] = useState<RiskRow[]>([newRisk()]);
  const [saving, setSaving] = useState(false);

  const refresh = async () => {
    setProjects(await projectApi.assigned());
  };

  useEffect(() => {
    refresh().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load projects.'))
      .finally(() => setLoading(false));
    if (canManageProjects) projectApi.projectManagers().then(setProjectManagers)
      .catch(() => setProjectManagers([]));
  }, []);

  const projectManagerOptions = useMemo(
    () => [...new Set([...projectManagers.map((manager) => manager.employeeName.trim()), ...projects.flatMap((project) => splitManagers(project.projectManager))].filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [projectManagers, projects],
  );

  const selectedManagers = splitManagers(draft.projectManager);
  const changeManagers = (names: string[]) => {
    setDraft((current) => ({ ...current, projectManager: joinManagers(names) }));
    // A manager taken off the project no longer works on its milestones.
    setMilestones((items) => items.map((item) => ({ ...item, managers: joinManagers(splitManagers(item.managers).filter((name) => names.includes(name))) })));
  };

  const openAdd = useCallback(() => {
    setEditing(null);
    setDraft(emptyProject);
    setMilestones([newMilestone()]);
    setRisks([newRisk()]);
    setError('');
    setDialogOpen(true);
  }, []);
  const openEdit = useCallback((project: AssignedProject) => {
    setEditing(project);
    setDraft({
      projectId: project.projectId ?? '',
      projectName: project.projectName ?? '',
      customerName: project.customerName ?? '',
      projectManager: project.projectManager ?? '',
      location: project.location ?? '',
      engagementType: project.engagementType ?? 'OnSite',
      status: project.status ?? 'In-Progress',
      projectType: project.projectType ?? '',
      sowNumber: project.sowNumber ?? '',
      fullName: project.fullName ?? '',
      startDate: project.startDate?.slice(0, 10) ?? '',
      endDate: project.endDate?.slice(0, 10) ?? '',
      contactPerson: project.contactPerson ?? '',
      phoneNumber: project.phoneNumber ?? '',
      emailAddress: project.emailAddress ?? '',
      milestonesJson: project.milestonesJson ?? '',
      risksJson: project.risksJson ?? '',
      wfhEligible: project.wfhEligible ?? 'No',
    });
    setMilestones(parseRows(project.milestonesJson, [newMilestone()], (value) => ({ ...newMilestone(), name: value })));
    setRisks(parseRows(project.risksJson, [newRisk()], (value) => ({ ...newRisk(), risk: value })));
    setError('');
    setDialogOpen(true);
  }, []);
  const saveProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...draft,
        milestonesJson: JSON.stringify(milestones.filter((row) => Object.values(row).some((value) => value?.trim()))),
        risksJson: JSON.stringify(risks.filter((row) => Object.values(row).some((value) => value?.trim()))),
      };
      const saved = editing
        ? await projectApi.update(editing.id, payload)
        : await projectApi.create(payload);
      setProjects((current) => editing
        ? current.map((project) => project.id === saved.id ? saved : project)
        : [saved, ...current.filter((project) => project.id !== saved.id)]);
      setDialogOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the project.');
    } finally {
      setSaving(false);
    }
  };
  const removeProject = async () => {
    if (!deleteTarget) return;
    try {
      await projectApi.delete(deleteTarget.id);
      setProjects((current) => current.filter((project) => project.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete the project.');
      setDeleteTarget(null);
    }
  };

  return <Box sx={{ width: '100%', minHeight: '100%', color: 'var(--gn-text)' }}>
    {error && !dialogOpen && <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError('')}>{error}</Alert>}
    <SmartProjects projects={projects} loading={loading} canEdit={canManageProjects} defaultView={['MANAGER', 'PROJECT_MANAGER', 'TEAM_MANAGER'].includes(user?.role ?? '') ? 'table' : 'cards'} onAdd={openAdd} onEdit={openEdit} onDelete={setDeleteTarget} />

    <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="lg" slotProps={{ paper: { sx: { maxHeight: '95vh', borderRadius: 1.5 } } }}>
      <Box component="form" onSubmit={saveProject}>
        <DialogTitle sx={{ px: 2, py: 1.4, fontSize: 20, fontWeight: 700, display: 'flex', alignItems: 'center' }}>
          {editing ? 'Edit Project' : 'Add Project'}
          <IconButton aria-label="Close" onClick={() => !saving && setDialogOpen(false)} sx={{ ml: 'auto', color: 'var(--gn-text)' }}><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 2, bgcolor: 'var(--gn-surface)', '&:first-of-type': { pt: 2 }, '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--gn-primary)' }, '& .MuiInputLabel-root.Mui-focused': { color: '#087e8c' } }}>
          <Stack spacing={2.2}>
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <Box>
              <Typography sx={{ mb: 1.2, color: 'var(--gn-text)', fontSize: 15, fontWeight: 700 }}>Project Details...</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))', md: 'repeat(12,minmax(0,1fr))' }, gap: 1.2, '& > *': { minWidth: 0 } }}>
                <TextField select size="small" label="Project Type" required value={draft.projectType} onChange={(event) => setDraft({ ...draft, projectType: event.target.value })} sx={{ gridColumn: { md: 'span 3' } }}>
                  {['Implementation', 'Support', 'Enhancement', 'Other'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
                <TextField size="small" label="Project ID / SOW NO." value={draft.projectId} onChange={(event) => setDraft({ ...draft, projectId: event.target.value })} sx={{ gridColumn: { md: 'span 3' } }} />
                <TextField size="small" label="Project Short Code" required value={draft.projectName} onChange={(event) => setDraft({ ...draft, projectName: event.target.value })} sx={{ gridColumn: { md: 'span 3' } }} />
                <TextField size="small" label="Project Name" value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })} sx={{ gridColumn: { md: 'span 3' } }} />
                <TextField select size="small" label="Project Location" value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} sx={{ gridColumn: { md: 'span 2' } }}>
                  {['Bangalore', 'Chennai', 'Pune', 'Singapore', 'Remote', 'Other'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
                <Box sx={{ gridColumn: { md: 'span 3' }, minWidth: 0 }}>
                  <Typography sx={{ ml: 1, mb: .35, color: 'var(--gn-text-2)', fontSize: 12, lineHeight: 1 }}>Start Date</Typography>
                  <TextField fullWidth size="small" type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} slotProps={{ htmlInput: { 'aria-label': 'Start Date' } }} />
                </Box>
                <Box sx={{ gridColumn: { md: 'span 3' }, minWidth: 0 }}>
                  <Typography sx={{ ml: 1, mb: .35, color: 'var(--gn-text-2)', fontSize: 12, lineHeight: 1 }}>End Date</Typography>
                  <TextField fullWidth size="small" type="date" value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} slotProps={{ htmlInput: { 'aria-label': 'End Date' } }} />
                </Box>
                <TextField select size="small" label="Project Managers" required value={selectedManagers} onChange={(event) => changeManagers(event.target.value as unknown as string[])} sx={{ gridColumn: { md: 'span 2' } }}
                  slotProps={{ select: { multiple: true, renderValue: (value) => { const names = value as string[]; return names.length > 1 ? `${names.length} · ${names.join(', ')}` : names.join(', '); } } }}>
                  {[...new Set([...projectManagerOptions, ...selectedManagers])].map((name) => <MenuItem key={name} value={name} dense><Checkbox size="small" checked={selectedManagers.includes(name)} sx={{ p: 0.5, mr: 0.5 }} />{name}</MenuItem>)}
                </TextField>
                <TextField select size="small" label="Engagement Type" value={draft.engagementType} onChange={(event) => setDraft({ ...draft, engagementType: event.target.value })} sx={{ gridColumn: { md: 'span 2' } }}>
                  {['OnSite', 'OffSite', 'Hybrid'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
              </Box>
            </Box>

            <Box>
              <Typography sx={{ mb: 1.2, color: 'var(--gn-text)', fontSize: 15, fontWeight: 700 }}>Client Information...</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', md: 'repeat(4,minmax(0,1fr))' }, gap: 1.2 }}>
                <TextField size="small" label="Customer Name" required value={draft.customerName} onChange={(event) => setDraft({ ...draft, customerName: event.target.value })} />
                <TextField size="small" label="Contact Person" value={draft.contactPerson} onChange={(event) => setDraft({ ...draft, contactPerson: event.target.value })} />
                <TextField size="small" label="Phone Number" value={draft.phoneNumber} onChange={(event) => setDraft({ ...draft, phoneNumber: event.target.value })} />
                <TextField size="small" type="email" label="Email Address" value={draft.emailAddress} onChange={(event) => setDraft({ ...draft, emailAddress: event.target.value })} />
              </Box>
            </Box>

            <Box>
              <Typography sx={{ mb: 1, color: 'var(--gn-text)', fontSize: 15, fontWeight: 700 }}>Milestone Details...</Typography>
              <TableContainer sx={{ border: '1px solid var(--gn-border)', overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 1110, '& th': { bgcolor: 'var(--gn-primary-soft-2) !important', color: 'var(--gn-text) !important', fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap', borderRight: '1px solid #8ce7f1' }, '& .MuiTableHead-root .MuiTableCell-root': { backgroundColor: 'var(--gn-primary-soft-2) !important', color: 'var(--gn-text) !important' }, '& td': { p: .7, borderRight: '1px solid var(--gn-border)' } }}>
                  <TableHead><TableRow>{['MS/WP#', 'MS/WP Name', 'Deliverables', 'Project Managers', 'Start Date', 'End Date', 'MS/WP Status', 'Timeline (M)', 'Action'].map((label) => <TableCell key={label} align="center">{label}</TableCell>)}</TableRow></TableHead>
                  <TableBody>{milestones.map((row, index) => <TableRow key={index}>
                    <TableCell><TextField size="small" placeholder="MS/WP#" value={row.number} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, number: event.target.value } : item))} sx={{ minWidth: 78 }} /></TableCell>
                    <TableCell><TextField size="small" placeholder="MS/WP Name" value={row.name} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} sx={{ minWidth: 120 }} /></TableCell>
                    <TableCell><TextField size="small" placeholder="Deliverables" value={row.deliverables} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, deliverables: event.target.value } : item))} sx={{ minWidth: 115 }} /></TableCell>
                    <TableCell><TextField select size="small" value={splitManagers(row.managers)} onChange={(event) => { const names = event.target.value as unknown as string[]; setMilestones((items) => items.map((item, i) => i === index ? { ...item, managers: joinManagers(names) } : item)); }} sx={{ width: 180 }}
                      slotProps={{ select: { multiple: true, displayEmpty: true, 'aria-label': 'Milestone project managers', renderValue: (value) => { const names = value as string[]; return names.length ? `${names.length} · ${names.join(', ')}` : 'Select'; } } }}>
                      {selectedManagers.length ? [...new Set([...selectedManagers, ...splitManagers(row.managers)])].map((name) => <MenuItem key={name} value={name} dense><Checkbox size="small" checked={splitManagers(row.managers).includes(name)} sx={{ p: 0.5, mr: 0.5 }} />{name}</MenuItem>) : <MenuItem disabled value="">Select project managers above first</MenuItem>}
                    </TextField></TableCell>
                    <TableCell><TextField size="small" type="date" value={row.startDate} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, startDate: event.target.value } : item))} sx={{ minWidth: 125 }} /></TableCell>
                    <TableCell><TextField size="small" type="date" value={row.endDate} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, endDate: event.target.value } : item))} sx={{ minWidth: 125 }} /></TableCell>
                    <TableCell><TextField select size="small" value={row.status} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, status: event.target.value } : item))} sx={{ minWidth: 115 }}>{['Not-Started', 'In-Progress', 'Completed'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></TableCell>
                    <TableCell><TextField size="small" type="number" placeholder="Timeline (M)" value={row.timeline} onChange={(event) => setMilestones((items) => items.map((item, i) => i === index ? { ...item, timeline: event.target.value } : item))} sx={{ minWidth: 100 }} /></TableCell>
                    <TableCell align="center"><IconButton aria-label="Remove milestone" onClick={() => setMilestones((items) => items.length > 1 ? items.filter((_, i) => i !== index) : [newMilestone()])} sx={{ color: 'var(--gn-text)', bgcolor: '#df1237', borderRadius: 1, '&:hover': { bgcolor: '#c80f31' } }}><Trash2 size={17} /></IconButton></TableCell>
                  </TableRow>)}</TableBody>
                </Table>
              </TableContainer>
              <Button onClick={() => setMilestones((items) => [...items, newMilestone()])} sx={{ mt: 1, minWidth: 36, width: 36, height: 36, p: 0, color: 'var(--gn-text)', bgcolor: 'var(--gn-brand-fill)', '&:hover': { bgcolor: 'color-mix(in srgb, var(--gn-primary) 30%, var(--gn-surface))' } }} aria-label="Add milestone"><Plus size={20} /></Button>
            </Box>

            <Box>
              <Typography sx={{ mb: 1, color: 'var(--gn-text)', fontSize: 15, fontWeight: 700 }}>Risk Details...</Typography>
              <TableContainer sx={{ border: '1px solid var(--gn-border)', overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 650, '& th': { bgcolor: 'var(--gn-primary-soft-2) !important', color: 'var(--gn-text) !important', fontWeight: 700, fontSize: 13, borderRight: '1px solid #8ce7f1' }, '& .MuiTableHead-root .MuiTableCell-root': { backgroundColor: 'var(--gn-primary-soft-2) !important', color: 'var(--gn-text) !important' }, '& td': { p: .7, borderRight: '1px solid var(--gn-border)' } }}>
                  <TableHead><TableRow>{['Risks', 'Risks Description', 'Support Needed', 'Action'].map((label) => <TableCell key={label} align="center">{label}</TableCell>)}</TableRow></TableHead>
                  <TableBody>{risks.map((row, index) => <TableRow key={index}>
                    <TableCell><TextField size="small" placeholder="Risks" value={row.risk} onChange={(event) => setRisks((items) => items.map((item, i) => i === index ? { ...item, risk: event.target.value } : item))} fullWidth /></TableCell>
                    <TableCell><TextField size="small" placeholder="Risks Description" value={row.description} onChange={(event) => setRisks((items) => items.map((item, i) => i === index ? { ...item, description: event.target.value } : item))} fullWidth /></TableCell>
                    <TableCell><TextField size="small" placeholder="Support Needed" value={row.support} onChange={(event) => setRisks((items) => items.map((item, i) => i === index ? { ...item, support: event.target.value } : item))} fullWidth /></TableCell>
                    <TableCell align="center"><IconButton aria-label="Remove risk" onClick={() => setRisks((items) => items.length > 1 ? items.filter((_, i) => i !== index) : [newRisk()])} sx={{ color: 'var(--gn-text)', bgcolor: '#df1237', borderRadius: 1, '&:hover': { bgcolor: '#c80f31' } }}><Trash2 size={17} /></IconButton></TableCell>
                  </TableRow>)}</TableBody>
                </Table>
              </TableContainer>
              <Button onClick={() => setRisks((items) => [...items, newRisk()])} sx={{ mt: 1, minWidth: 36, width: 36, height: 36, p: 0, color: 'var(--gn-text)', bgcolor: 'var(--gn-brand-fill)', '&:hover': { bgcolor: 'color-mix(in srgb, var(--gn-primary) 30%, var(--gn-surface))' } }} aria-label="Add risk"><Plus size={20} /></Button>
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-end' } }}>
              <Box>
                <Typography sx={{ mb: 1, color: 'var(--gn-text)', fontSize: 15, fontWeight: 700 }}>Project Status...</Typography>
                <TextField select size="small" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })} sx={{ minWidth: 190 }}>
                  {['Not-Started', 'In-Progress', 'Completed'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
              </Box>
              <Box sx={{ minWidth: 160 }}>
                <Typography sx={{ mb: 1, color: 'var(--gn-text)', fontSize: 15, fontWeight: 700 }}>WFH Eligible...</Typography>
                <TextField select size="small" value={draft.wfhEligible} onChange={(event) => setDraft({ ...draft, wfhEligible: event.target.value })} fullWidth>
                  {['Yes', 'No'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
              </Box>
              <Box sx={{ flex: 1 }} />
              <Button type="submit" disabled={saving} variant="contained" sx={{ minWidth: 165, bgcolor: 'var(--gn-brand-fill)', color: 'var(--gn-text)', fontWeight: 700, textTransform: 'none', '&:hover': { bgcolor: 'color-mix(in srgb, var(--gn-primary) 30%, var(--gn-surface))' } }}>
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Add Project'}
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
      </Box>
    </Dialog>
    <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)}>
      <DialogTitle>Delete project?</DialogTitle>
      <DialogContent><Typography>Delete {deleteTarget?.projectName || 'this project'} from the project list?</Typography></DialogContent>
      <DialogActions><Button onClick={() => setDeleteTarget(null)}>Cancel</Button><Button onClick={() => void removeProject()} color="error" variant="contained">Delete</Button></DialogActions>
    </Dialog>
  </Box>;
}
