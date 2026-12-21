import { useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Snackbar, TextField, Tooltip, Typography } from '@mui/material';
import { Activity, AlertTriangle, CheckCircle2, Circle, Clock3, Flame, Headphones, Lightbulb, Pencil, Plus, Save, Send, Ticket, TicketPlus, UserRound, X } from 'lucide-react';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { useLegacyModule } from '../../hooks/useLegacyModule';
import { legacyModuleApi } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';

type TicketRecord = { id?: number; number: string; type: string; description: string; priority: string; createdBy: string; created: string; updated?: string; assignTo: string; status: string; hrRemarks: string; managerRemarks: string; employeeRemarks: string; supportComments: string; assigneeId?: string; image?: string | null };
const isOpen = (ticket: TicketRecord) => !/closed|completed|resolved/i.test(ticket.status ?? '');
const columns: Column<TicketRecord>[] = [
  { key: 'number', label: 'Ticket', value: (ticket) => ticket.number, render: (ticket) => <Box><Box sx={{ fontWeight: 800 }}>{ticket.number}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{ticket.type}</Box></Box> },
  { key: 'description', label: 'Issue', value: (ticket) => ticket.description, long: true },
  { key: 'priority', label: 'Priority', value: (ticket) => ticket.priority, render: (ticket) => <StatusChip label={ticket.priority} /> },
  { key: 'createdBy', label: 'Raised by', value: (ticket) => ticket.createdBy },
  { key: 'assignTo', label: 'Assigned to', value: (ticket) => ticket.assignTo },
  { key: 'status', label: 'Status', value: (ticket) => ticket.status, status: true },
  { key: 'image', label: 'Ticket image', value: (ticket) => ticket.image ? 'Attached' : '—' },
  { key: 'hrRemarks', label: 'HR remarks', value: (ticket) => ticket.hrRemarks, long: true },
  { key: 'managerRemarks', label: 'Manager remarks', value: (ticket) => ticket.managerRemarks, hidden: true, long: true },
  { key: 'employeeRemarks', label: 'Employee remarks', value: (ticket) => ticket.employeeRemarks, hidden: true, long: true },
  { key: 'supportComments', label: 'Support comments', value: (ticket) => ticket.supportComments, hidden: true, long: true },
  { key: 'created', label: 'Raised on', value: (ticket) => String(ticket.created ?? '').slice(0, 10), hidden: true },
];
const createColumns: Column<TicketRecord>[] = [
  columns[0],
  { key: 'description', label: 'Issue', value: (ticket) => ticket.description, long: true },
  columns[2],
  { key: 'createdBy', label: 'Raised by', value: (ticket) => ticket.createdBy },
  { key: 'assignTo', label: 'Assigned to', value: (ticket) => ticket.assignTo },
  { key: 'status', label: 'Status', value: (ticket) => ticket.status, status: true },
  { key: 'latestReply', label: 'Latest reply', value: (ticket) => ticket.supportComments || ticket.hrRemarks || ticket.managerRemarks || ticket.employeeRemarks || '—', long: true },
];

function daysBetween(start: string, end: string) {
  const from = new Date(start).getTime();
  const to = new Date(end).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

const ticketTypes = ['General', 'GNSpider', 'Leaves', 'PF', 'Pay Role', 'Allowance', 'IT / Infra'];
const priorities = ['Low', 'Medium', 'High', 'Critical'];

export default function TicketRequestPage({ createMode = false }: { createMode?: boolean }) {
  const { user } = useAuth();
  const canSolveAssigned = ['EMPLOYEE', 'ADMIN', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER', 'DELIVERY_MANAGER'].includes(user?.role ?? '');
  const { rows: serverTickets, loading, error } = useLegacyModule<TicketRecord>('tickets');
  const [addedTickets, setAddedTickets] = useState<TicketRecord[]>([]);
  const tickets = useMemo(() => {
    const localById = new Map(addedTickets.filter((ticket) => ticket.id !== undefined).map((ticket) => [ticket.id, ticket]));
    return [...addedTickets, ...serverTickets.filter((ticket) => !localById.has(ticket.id))];
  }, [addedTickets, serverTickets]);
  const [query, setQuery] = useState('');
  const [issue, setIssue] = useState('');
  const [selectedType, setSelectedType] = useState('General');
  const [selectedPriority, setSelectedPriority] = useState('Medium');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<TicketRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const [actionError, setActionError] = useState('');
  const [solvingTicketId, setSolvingTicketId] = useState<number | null>(null);
  const canEditHrRemarks = user?.role === 'HR' || user?.role === 'ADMIN';
  const [editingHrRemarkId, setEditingHrRemarkId] = useState<number | null>(null);
  const [hrRemarkDraft, setHrRemarkDraft] = useState('');
  const [savingHrRemarkId, setSavingHrRemarkId] = useState<number | null>(null);
  const [createdNumber, setCreatedNumber] = useState('');
  const openTickets = tickets.filter(isOpen);
  const newTickets = tickets.filter((ticket) => /^new$/i.test(ticket.status ?? ''));
  const inProgress = tickets.filter((ticket) => /progress|working/i.test(ticket.status ?? ''));
  const completed = tickets.filter((ticket) => /completed|resolved/i.test(ticket.status ?? ''));
  const closed = tickets.filter((ticket) => /closed/i.test(ticket.status ?? ''));
  const staleOpen = openTickets.filter((ticket) => {
    const age = daysBetween(ticket.created, new Date().toISOString());
    return age !== null && age > 7;
  });
  const resolutionDays = tickets.filter((ticket) => !isOpen(ticket)).map((ticket) => daysBetween(ticket.created, ticket.updated ?? '')).filter((days): days is number => days !== null);
  const avgResolution = resolutionDays.length ? Math.round(resolutionDays.reduce((sum, days) => sum + days, 0) / resolutionDays.length) : null;
  const owners = [...new Set(openTickets.map((ticket) => ticket.createdBy).filter(Boolean))]
    .map((name) => ({ name, count: openTickets.filter((ticket) => ticket.createdBy === name).length }))
    .sort((a, b) => b.count - a.count).slice(0, 4);
  const maxOwner = Math.max(1, ...owners.map((owner) => owner.count));
  const categories = [...new Set(tickets.map((ticket) => ticket.type).filter(Boolean))]
    .map((type) => ({ type, count: tickets.filter((ticket) => ticket.type === type).length }))
    .sort((a, b) => b.count - a.count).slice(0, 5);
  const maxCategory = Math.max(1, ...categories.map((category) => category.count));
  const actionColumn: Column<TicketRecord> = {
    key: 'action',
    label: 'Action',
    value: (ticket) => isOpen(ticket) ? (canSolveAssigned ? 'Solve' : '') : (ticket.status || 'Completed'),
    render: (ticket) => !isOpen(ticket)
      ? <Tooltip title={ticket.status || "Completed"}><CheckCircle2 size={18} color="var(--gn-success)" aria-label={ticket.status || "Completed"} /></Tooltip>
      : canSolveAssigned
        ? <Tooltip title="Solve ticket"><span><IconButton size="small" aria-label={`Solve ${ticket.number}`} disabled={!ticket.id || solvingTicketId === ticket.id} onClick={(event) => { event.stopPropagation(); void solveTicket(ticket); }}><Circle size={18} color="var(--gn-text-3)" /></IconButton></span></Tooltip>
        : null,
  };
  const hrRemarksColumn: Column<TicketRecord> = {
    ...columns[7],
    render: (ticket) => canEditHrRemarks
      ? editingHrRemarkId === ticket.id
        ? <Box sx={{ display: 'flex', alignItems: 'center', gap: .5, minWidth: 220 }}><TextField size="small" value={hrRemarkDraft} onChange={(event) => setHrRemarkDraft(event.target.value)} slotProps={{ htmlInput: { maxLength: 2000 } }} autoFocus /><IconButton size="small" aria-label="Save HR remarks" disabled={!ticket.id || savingHrRemarkId === ticket.id} onClick={(event) => { event.stopPropagation(); void saveHrRemarks(ticket); }}><Save size={16} color="var(--gn-success)" /></IconButton><IconButton size="small" aria-label="Cancel editing HR remarks" onClick={(event) => { event.stopPropagation(); setEditingHrRemarkId(null); }}><X size={16} /></IconButton></Box>
        : <Box component="button" type="button" onClick={(event) => { event.stopPropagation(); setEditingHrRemarkId(ticket.id ?? null); setHrRemarkDraft(ticket.hrRemarks || ''); }} sx={{ p: 0, border: 0, bgcolor: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'text', minWidth: 100, width: '100%' }}>{ticket.hrRemarks || 'Click to add HR remarks'}</Box>
      : (ticket.hrRemarks || '—'),
  };
  const ticketColumns = [...columns.slice(0, 7), hrRemarksColumn, actionColumn, ...columns.slice(8)];

  const visibleTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || /^(my )?tickets?$/.test(q)) return tickets;
    const wantsOpen = /\bopen\b/.test(q);
    const wantsCritical = /\bcritical\b/.test(q);
    const wantsPortal = /\bportal\b/.test(q);
    const terms = q.replace(/\b(open|critical|my|tickets?|portal)\b/g, ' ').split(/\s+/).filter(Boolean);
    return tickets.filter((ticket) => {
      if (wantsOpen && !isOpen(ticket)) return false;
      if (wantsCritical && !/critical/i.test(ticket.priority)) return false;
      if (wantsPortal && !/gnspider/i.test(ticket.type) && !/portal/i.test(ticket.description)) return false;
      const text = [ticket.number, ticket.type, ticket.description, ticket.priority, ticket.createdBy, ticket.assignTo, ticket.status].join(' ').toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  }, [query, tickets]);

  const guessedType = (text: string) => {
    if (/leave|holiday|wfh|lop/i.test(text)) return 'Leaves';
    if (/provident fund|\bpf\b/i.test(text)) return 'PF';
    if (/salary|payroll|pay role|payslip/i.test(text)) return 'Pay Role';
    if (/allowance|reimburse/i.test(text)) return 'Allowance';
    if (/vpn|network|laptop|computer|email|login|password|infra/i.test(text)) return 'IT / Infra';
    if (/gnspider|portal|project|dsr|daily status|pms/i.test(text)) return 'GNSpider';
    return 'General';
  };
  const similarTickets = issue.trim().length > 8
    ? tickets.filter((ticket) => ticket.description && ticket.description.toLowerCase().split(/\W+/).filter((word) => word.length > 4).some((word) => issue.toLowerCase().includes(word))).slice(0, 2)
    : [];
  const raiseTicket = async () => {
    setCreateError('');
    setSaving(true);
    try {
      const values = { type: selectedType, priority: selectedPriority, description: issue.trim() };
      const saved = editingTicket?.id
        ? await legacyModuleApi.update<Record<string, unknown>>('tickets', editingTicket.id, values)
        : await legacyModuleApi.create<Record<string, unknown>>('tickets', values);
      const ticket: TicketRecord = { ...saved, id: Number(saved.id ?? editingTicket?.id), type: String(saved.type ?? selectedType), priority: String(saved.priority ?? selectedPriority), description: String(saved.description ?? issue), number: String(saved.number ?? editingTicket?.number ?? ''), status: String(saved.status ?? 'New'), createdBy: String(saved.createdBy ?? ''), created: String(saved.created ?? new Date().toISOString()), assignTo: String(saved.assignTo ?? ''), hrRemarks: String(saved.hrRemarks ?? ''), managerRemarks: String(saved.managerRemarks ?? ''), employeeRemarks: String(saved.employeeRemarks ?? ''), supportComments: String(saved.supportComments ?? ''), assigneeId: String(saved.assigneeId ?? '') };
      setAddedTickets((existing) => [ticket, ...existing.filter((item) => item.id !== ticket.id)]);
      setCreatedNumber(editingTicket ? `${ticket.number} updated` : ticket.number);
      setIssue('');
      setEditingTicket(null);
      setReviewOpen(false);
    } catch (reason) {
      setCreateError(reason instanceof Error ? reason.message : 'Unable to create the ticket.');
    } finally {
      setSaving(false);
    }
  };

  const saveHrRemarks = async (ticket: TicketRecord) => {
    if (!ticket.id) return;
    setActionError('');
    setSavingHrRemarkId(ticket.id);
    try {
      const saved = await legacyModuleApi.updateTicketHrRemarks(ticket.id, hrRemarkDraft);
      setAddedTickets((current) => [...current.filter((item) => item.id !== ticket.id), { ...ticket, ...saved } as TicketRecord]);
      setEditingHrRemarkId(null);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to save HR remarks.');
    } finally {
      setSavingHrRemarkId(null);
    }
  };

  const solveTicket = async (ticket: TicketRecord) => {
    if (!ticket.id) return;
    setActionError('');
    setSolvingTicketId(ticket.id);
    try {
      const saved = await legacyModuleApi.solveTicket(ticket.id);
      setAddedTickets((current) => [
        ...current.filter((item) => item.id !== ticket.id),
        { ...ticket, ...saved, id: ticket.id, status: String(saved.status ?? 'Closed') } as TicketRecord,
      ]);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to mark the ticket as solved.');
    } finally {
      setSolvingTicketId(null);
    }
  };

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {actionError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setActionError('')}>{actionError}</Alert>}

      <Box sx={{ position: 'relative', overflow: 'hidden', mb: 2.5, p: { xs: 2.2, sm: 3 }, borderRadius: '24px', color: '#fff', background: 'linear-gradient(120deg, #08bfd0 0%, #00a9c8 70%, #149cbe 100%)', boxShadow: '0 16px 34px -20px rgba(0,164,194,.75)' }}>
        <Box aria-hidden sx={{ position: 'absolute', width: 260, height: 260, right: -80, top: -110, border: '1px solid rgba(255,255,255,.24)', borderRadius: '50%', boxShadow: '0 0 0 34px rgba(255,255,255,.06), 0 0 0 70px rgba(255,255,255,.04)' }} />
        <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: createMode ? 'auto minmax(0,1fr) auto' : 'auto minmax(0,1fr)', alignItems: 'center', gap: 1.4 }}>
          <Box sx={{ display: 'grid', placeItems: 'center', width: 52, height: 52, borderRadius: '16px', color: 'var(--gn-pink)', bgcolor: '#fff' }}><Headphones size={25} /></Box>
          <Box><Typography component="h2" sx={{ fontSize: 23, fontWeight: 850 }}>{createMode ? 'Create Ticket' : 'Ticket Request'}</Typography><Typography sx={{ fontSize: 13.5, opacity: 0.94 }}>{createMode ? `Your tickets · ${openTickets.length} open · ${tickets.length - openTickets.length} solved${avgResolution === null ? '' : ` · usually solved in ${avgResolution} days`}` : `Tickets raised in your view · ${openTickets.length} open · ${tickets.length - openTickets.length} solved`}</Typography></Box>
          {createMode && <Button variant="contained" startIcon={<Plus size={17}/>} onClick={() => { setEditingTicket(null); setReviewOpen(true); }} sx={{ bgcolor: '#fff !important', color: '#006b7b !important', fontWeight: 800, border: '2px solid #ffffff', boxShadow: '0 4px 12px rgba(0,45,58,.35)', '&:hover': { bgcolor: '#eafcff !important', boxShadow: '0 6px 16px rgba(0,45,58,.42)' }, '&:focus-visible': { outline: '3px solid #073d55', outlineOffset: 2 } }}>Raise a ticket</Button>}
          <TextField fullWidth placeholder={'Ask in plain words — e.g. “open critical” or “portal tickets”'} value={query} onChange={(event) => setQuery(event.target.value)} sx={{ gridColumn: '1 / -1', mt: 0.5, maxWidth: 780, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '15px', color: '#173640' }, '& .MuiInputBase-input': { color: '#173640' }, '& .MuiInputBase-input::placeholder': { color: '#526d7b', opacity: 1 } }} />
          <Box sx={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap', fontSize: 12.5 }}><b>Try:</b>{['open critical', 'my tickets', 'portal'].map((sample) => <Chip key={sample} label={sample} size="small" clickable onClick={() => setQuery(sample)} sx={{ color: '#fff', border: '1px solid rgba(255,255,255,.5)', bgcolor: 'rgba(255,255,255,.12)' }} />)}</Box>
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.12fr .88fr' }, gap: 2, mb: 2.5 }}>
        {createMode && <Box sx={{ minHeight: 245, p: { xs: 2, sm: 2.5 }, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ mb: 1.5, fontSize: 12, fontWeight: 850, letterSpacing: '.09em', color: 'var(--gn-text-2)' }}><TicketPlus size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; TELL US WHAT’S WRONG — WE’LL FILL IN THE REST</Typography>
          <TextField fullWidth multiline minRows={3} placeholder="e.g. My PF for November is not credited yet, please check" value={issue} onChange={(event) => { setIssue(event.target.value.slice(0, 500)); setSelectedType(guessedType(event.target.value)); }} slotProps={{ htmlInput: { maxLength: 500 } }} />
          <Typography sx={{ mt: .7, fontSize: 12, color: 'var(--gn-text-3)' }}>{issue.length}/500 · say what happened and what you expected</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mt: 1.2, flexWrap: 'wrap' }}>
            <Typography sx={{ fontSize: 12, color: 'var(--gn-text-2)' }}>Try: “VPN not working since morning”, “salary slip missing”, “DSR issue”</Typography>
            <Button variant="contained" startIcon={<Send size={16}/>} disabled={!issue.trim()} onClick={() => { setSelectedType(guessedType(issue)); setReviewOpen(true); }}>Review &amp; raise ticket</Button>
          </Box>
        </Box>}
        {!createMode && <Box sx={{ minHeight: 245, p: { xs: 2, sm: 2.5 }, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ mb: 1.3, fontSize: 12, fontWeight: 850, letterSpacing: '.09em', color: 'var(--gn-text-2)' }}><UserRound size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; OPEN TICKETS BY OWNER</Typography>
          {owners.length ? owners.map(({ name, count }) => <Box key={name} sx={{ display: 'grid', gridTemplateColumns: '140px 1fr 28px', alignItems: 'center', gap: 1, mb: 1.2 }}><Typography noWrap sx={{ fontSize: 13, fontWeight: 700 }}>{name}</Typography><Box sx={{ height: 10, borderRadius: 8, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${count / maxOwner * 100}%`, height: '100%', borderRadius: 8, bgcolor: 'var(--gn-primary)' }} /></Box><Typography sx={{ textAlign: 'right', fontSize: 13, fontWeight: 800 }}>{count}</Typography></Box>) : <Typography sx={{ mb: 1.7, color: 'var(--gn-text-3)', fontSize: 13 }}>No open tickets.</Typography>}
          <Typography sx={{ mt: 1.8, mb: 1, fontSize: 12, fontWeight: 850, letterSpacing: '.09em', color: 'var(--gn-text-2)' }}><Lightbulb size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; SMART TRIAGE</Typography>
          <Box sx={{ display: 'grid', gap: 0.7 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, borderRadius: '13px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><Chip size="small" color={staleOpen.length ? 'warning' : 'success'} label={staleOpen.length} /><Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>{staleOpen.length ? 'open tickets are older than a week' : 'No open ticket is older than a week'}</Typography></Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, borderRadius: '13px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><Chip size="small" color={completed.length ? 'success' : 'info'} label={completed.length} /><Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>{completed.length ? 'solved tickets may need your confirmation' : 'No solved ticket is waiting for confirmation'}</Typography></Box>
          </Box>
        </Box>
        }

        <Box sx={{ minHeight: 245, p: { xs: 2, sm: 2.5 }, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ mb: 1.5, fontSize: 12, fontWeight: 850, letterSpacing: '.09em', color: 'var(--gn-text-2)' }}><Activity size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; WHERE TICKETS ARE</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 0.7 }}>
            {[
              { label: 'New', count: newTickets.length, color: 'var(--gn-info)' },
              { label: 'In Progress', count: inProgress.length, color: 'var(--gn-warning)' },
              { label: 'Completed', count: completed.length, color: 'var(--gn-success)' },
              { label: 'Closed', count: closed.length, color: 'var(--gn-text-2)' },
            ].map((stage) => <Box key={stage.label} sx={{ p: 1, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><Typography sx={{ fontSize: 22, fontWeight: 850, color: stage.color }}>{stage.count}</Typography><Typography noWrap sx={{ fontSize: 11, fontWeight: 750 }}>{stage.label}</Typography></Box>)}
          </Box>
          <Typography sx={{ mt: 1.8, mb: 1, fontSize: 12, fontWeight: 850, letterSpacing: '.09em', color: 'var(--gn-text-2)' }}>WHAT PEOPLE ASK ABOUT</Typography>
          {categories.length ? categories.map(({ type, count }) => <Box key={type} sx={{ display: 'grid', gridTemplateColumns: 'minmax(70px, 120px) 1fr auto', alignItems: 'center', gap: 1, mb: 0.8 }}><Typography noWrap sx={{ fontSize: 12.5, fontWeight: 700 }}>{type}</Typography><Box sx={{ height: 9, borderRadius: 8, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${count / maxCategory * 100}%`, height: '100%', borderRadius: 8, bgcolor: 'var(--gn-primary)' }} /></Box><Typography sx={{ fontSize: 12, fontWeight: 800 }}>{count}</Typography></Box>) : <Typography sx={{ color: 'var(--gn-text-3)', fontSize: 13 }}>Ticket categories will show here.</Typography>}
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.5, mb: 2.5 }}>
        {[
          { label: `${openTickets.length} open tickets`, detail: openTickets.length ? 'Oldest raised ' + Math.max(0, ...openTickets.map((ticket) => daysBetween(ticket.created, new Date().toISOString()) ?? 0)) + ' days ago' : 'Nothing open', icon: Clock3, tone: 'var(--gn-info)' },
          { label: `${newTickets.length} waiting on you`, detail: 'New tickets nobody has picked up', icon: UserRound, tone: 'var(--gn-warning)' },
          { label: `${openTickets.filter((ticket) => /critical/i.test(ticket.priority)).length} critical & open`, detail: 'Look at these first', icon: Flame, tone: 'var(--gn-danger)' },
          { label: avgResolution === null ? 'No solved tickets yet' : `~${avgResolution} days to solve`, detail: `${tickets.length - openTickets.length} solved so far`, icon: CheckCircle2, tone: 'var(--gn-success)' },
        ].map(({ label, detail, icon: Icon, tone }) => <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1.2, p: 1.6, minWidth: 0, borderRadius: '18px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}><Box sx={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 38, height: 38, borderRadius: '12px', color: tone, bgcolor: 'var(--gn-surface-2)' }}><Icon size={18} /></Box><Box sx={{ minWidth: 0 }}><Typography noWrap sx={{ fontWeight: 850, fontSize: 13.5 }}>{label}</Typography><Typography noWrap sx={{ color: 'var(--gn-text-3)', fontSize: 11.5 }}>{detail}</Typography></Box></Box>)}
      </Box>

      <DataTable rows={visibleTickets} columns={createMode ? createColumns : ticketColumns} loading={loading} exportName="ticket-requests" getKey={(ticket) => ticket.number} searchPlaceholder="Search ticket, issue or person…"
        filters={[{ key: 'type', label: 'Type', value: (ticket) => ticket.type }, { key: 'priority', label: 'Priority', value: (ticket) => ticket.priority }, { key: 'status', label: 'Status', value: (ticket) => ticket.status }]}
        dateFilter={{ label: 'Raised on', value: (ticket) => ticket.created }}
        rowActions={createMode ? (ticket) => /^new$/i.test(ticket.status) && <IconButton aria-label="Edit my ticket" size="small" onClick={() => { setEditingTicket(ticket); setIssue(ticket.description); setSelectedType(ticket.type); setSelectedPriority(ticket.priority); setCreateError(''); setReviewOpen(true); }}><Pencil size={16}/></IconButton> : undefined}
        stats={[
          { label: 'Tickets', icon: Ticket, tone: 'var(--gn-pink)' },
          { label: 'Open', icon: Clock3, tone: 'var(--gn-info)', match: isOpen },
          { label: 'Critical', icon: AlertTriangle, tone: 'var(--gn-danger)', match: (ticket) => /critical/i.test(ticket.priority) },
          { label: 'Solved', icon: CheckCircle2, tone: 'var(--gn-success)', match: (ticket) => !isOpen(ticket) },
        ]} emptyTitle={createMode ? 'No tickets yet' : 'No ticket requests'} emptyHint={createMode ? 'Tickets you submit will appear here.' : 'Tickets raised by the people in your Help Desk view will appear here.'} />
      {createMode && <Dialog open={reviewOpen} onClose={() => { if (!saving) { setReviewOpen(false); setEditingTicket(null); } }} fullWidth maxWidth="md">
        <DialogTitle sx={{ color: '#fff', bgcolor: '#09b9cc', pr: 7 }}><Box sx={{ display: 'flex', gap: 1.2, alignItems: 'center' }}><Box sx={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 2, bgcolor: 'rgba(255,255,255,.2)' }}>{editingTicket ? <Pencil size={20}/> : <Plus size={22}/>}</Box><Box><Typography variant="h6" sx={{ fontWeight: 800 }}>{editingTicket ? 'Edit my ticket' : 'Raise a ticket'}</Typography><Typography variant="body2">Review the details we guessed from your words.</Typography></Box></Box><IconButton onClick={() => { setReviewOpen(false); setEditingTicket(null); }} sx={{ position: 'absolute', right: 12, top: 12, color: '#fff' }}><X size={20}/></IconButton></DialogTitle>
        <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography sx={{ mb: 1, fontSize: 12, fontWeight: 850, letterSpacing: '.08em' }}>TYPE · SUGGESTED FROM YOUR MESSAGE</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: .8, mb: 2.5 }}>{ticketTypes.map((type) => <Chip key={type} label={type} clickable onClick={() => setSelectedType(type)} color={selectedType === type ? 'primary' : 'default'} variant={selectedType === type ? 'filled' : 'outlined'} />)}</Box>
          <Typography sx={{ mb: 1, fontSize: 12, fontWeight: 850, letterSpacing: '.08em' }}>PRIORITY</Typography>
          <Box sx={{ display: 'flex', gap: .8, mb: 2.5 }}>{priorities.map((priority) => <Chip key={priority} label={priority} clickable onClick={() => setSelectedPriority(priority)} color={selectedPriority === priority ? (priority === 'Critical' ? 'error' : 'primary') : 'default'} variant={selectedPriority === priority ? 'filled' : 'outlined'} sx={{ minWidth: 76 }} />)}</Box>
          <Typography sx={{ mb: 1, fontSize: 12, fontWeight: 850, letterSpacing: '.08em' }}>DESCRIBE THE PROBLEM</Typography>
          <TextField fullWidth multiline minRows={3} value={issue} onChange={(event) => { setIssue(event.target.value.slice(0, 500)); setSelectedType(guessedType(event.target.value)); }} slotProps={{ htmlInput: { maxLength: 500 } }} helperText={`${issue.length}/500 characters`} />
          {similarTickets.length > 0 && <Box sx={{ mt: 2, p: 1.7, borderRadius: 2, bgcolor: '#fff7e9', color: '#6d4b18' }}><Typography sx={{ fontWeight: 800, mb: .5 }}>Similar tickets from your history</Typography>{similarTickets.map((ticket) => <Typography key={ticket.number} variant="body2" sx={{ mt: .35 }}><b>{ticket.number}</b> — {ticket.description}</Typography>)}</Box>}
          {createError && <Alert severity="error" sx={{ mt: 2 }}>{createError}</Alert>}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}><Button onClick={() => { setReviewOpen(false); setEditingTicket(null); }} disabled={saving}>Cancel</Button><Button variant="contained" startIcon={<Send size={16}/>} onClick={raiseTicket} disabled={saving || !issue.trim()}>{saving ? 'Saving…' : editingTicket ? 'Save changes' : 'Raise ticket'}</Button></DialogActions>
      </Dialog>}
      <Snackbar open={Boolean(createdNumber)} autoHideDuration={4500} onClose={() => setCreatedNumber('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} message={`Ticket ${createdNumber} submitted`} />
    </Box>
  );
}





