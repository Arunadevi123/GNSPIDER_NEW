import { useMemo, useState } from 'react';
import { Alert, Box, Chip, TextField, Typography } from '@mui/material';
import { AlarmClock, AlertTriangle, BarChart3, CheckCircle2, Clock3, Flame, Repeat2, Sparkles, Ticket, UserRound } from 'lucide-react';
import DataTable, { type Column, type StatDef } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { useLegacyModule } from '../../hooks/useLegacyModule';

type TicketSummary = { id?: number; number: string; type: string; priority: string; description: string; createdBy: string; assignTo: string; manager: string; hrRemarks: string; managerRemarks: string; employeeRemarks: string; supportComments: string; status: string; created: string; updated?: string };
const isOpen = (ticket: TicketSummary) => !/closed|completed|resolved/i.test(ticket.status ?? '');
const isSolved = (ticket: TicketSummary) => !isOpen(ticket);
const resolutionDays = (ticket: TicketSummary) => {
  const created = new Date(ticket.created).getTime();
  const updated = new Date(ticket.updated ?? '').getTime();
  if (!Number.isFinite(created) || !Number.isFinite(updated) || updated < created) return null;
  return Math.max(0, Math.round((updated - created) / 86_400_000));
};
const hasReply = (ticket: TicketSummary) => Boolean(ticket.hrRemarks || ticket.managerRemarks || ticket.employeeRemarks || ticket.supportComments);
const columns: Column<TicketSummary>[] = [
  { key: 'number', label: 'Ticket No.', value: (ticket) => ticket.number, render: (ticket) => <Box sx={{ fontWeight: 850 }}>{ticket.number}</Box> },
  { key: 'type', label: 'Type', value: (ticket) => ticket.type },
  { key: 'priority', label: 'Priority', value: (ticket) => ticket.priority, render: (ticket) => <StatusChip label={ticket.priority} /> },
  { key: 'description', label: 'Description', value: (ticket) => ticket.description, long: true },
  { key: 'createdBy', label: 'Created by', value: (ticket) => ticket.createdBy, render: (ticket) => <NameCell name={ticket.createdBy} sub={String(ticket.created ?? '').slice(0, 10)} /> },
  { key: 'assignTo', label: 'Assign to', value: (ticket) => ticket.assignTo },
  { key: 'manager', label: 'Manager', value: (ticket) => ticket.manager, hidden: true },
  { key: 'hrRemarks', label: 'HR remarks', value: (ticket) => ticket.hrRemarks, long: true },
  { key: 'managerRemarks', label: 'Manager remarks', value: (ticket) => ticket.managerRemarks, hidden: true, long: true },
  { key: 'employeeRemarks', label: 'Employee remarks', value: (ticket) => ticket.employeeRemarks, hidden: true, long: true },
  { key: 'supportComments', label: 'Support comments', value: (ticket) => ticket.supportComments, hidden: true, long: true },
  { key: 'status', label: 'Status', value: (ticket) => ticket.status, status: true },
  { key: 'created', label: 'Created date', value: (ticket) => ticket.created, hidden: true },
];

function issueTheme(ticket: TicketSummary) {
  const text = `${ticket.type} ${ticket.description}`.toLowerCase();
  if (/dsr|daily status/.test(text)) return 'DSR';
  if (/leave|holiday|wfh/.test(text)) return 'Leave';
  if (/pay|salary|pf|allowance/.test(text)) return 'Pay & benefits';
  if (/vpn|network|login|password|computer|laptop/.test(text)) return 'Access & IT';
  return ticket.type || 'General';
}

function monthLabel(key: string) {
  const [year, month] = key.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

export default function TicketSummaryPage() {
  const { rows: tickets, loading, error } = useLegacyModule<TicketSummary>('tickets');
  const [query, setQuery] = useState('');

  const visibleTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tickets;
    const openOnly = /\bopen\b/.test(q);
    const criticalOnly = /\bcritical\b/.test(q);
    const slowOnly = /\bslow\b|over a month|30 days/.test(q);
    const noReplyOnly = /no reply|no response/.test(q);
    const solvedOnly = /\bsolved\b|\bclosed\b|\bcompleted\b/.test(q);
    const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const monthIndex = monthNames.findIndex((month) => q.includes(month));
    const terms = q.split(/\s+/).filter((term) => !['open', 'critical', 'slow', 'over', 'a', 'month', '30', 'days', 'no', 'reply', 'response', 'solved', 'closed', 'completed', 'in', 'from', 'during', 'tickets', 'ticket', ...monthNames].includes(term));
    return tickets.filter((ticket) => {
      if (openOnly && !isOpen(ticket)) return false;
      if (criticalOnly && !/critical/i.test(ticket.priority)) return false;
      if (slowOnly && !(isSolved(ticket) && (resolutionDays(ticket) ?? 0) > 30)) return false;
      if (noReplyOnly && hasReply(ticket)) return false;
      if (solvedOnly && !isSolved(ticket)) return false;
      if (monthIndex >= 0 && new Date(ticket.created).getMonth() !== monthIndex) return false;
      const searchable = [ticket.number, ticket.type, ticket.priority, ticket.description, ticket.createdBy, ticket.assignTo, ticket.manager, ticket.status].join(' ').toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });
  }, [query, tickets]);

  const reportType = [...new Set(visibleTickets.map((ticket) => ticket.type).filter(Boolean))].map((type) => ({ type, count: visibleTickets.filter((ticket) => ticket.type === type).length })).sort((a, b) => b.count - a.count)[0];
  const reportAssignee = [...new Set(visibleTickets.map((ticket) => ticket.assignTo).filter(Boolean))].map((name) => ({ name, count: visibleTickets.filter((ticket) => ticket.assignTo === name).length })).sort((a, b) => b.count - a.count)[0];
  const visibleSolved = visibleTickets.filter(isSolved);
  const visibleDurations = visibleSolved.map(resolutionDays).filter((days): days is number => days !== null);
  const reportAverage = visibleDurations.length ? Math.round(visibleDurations.reduce((sum, days) => sum + days, 0) / visibleDurations.length) : null;
  const oldestOpen = visibleTickets.filter(isOpen).sort((a, b) => new Date(a.created).getTime() - new Date(b.created).getTime())[0];
  const periodKeys = [...new Set(visibleTickets.map((ticket) => String(ticket.created ?? '').slice(0, 7)).filter((key) => /^\d{4}-\d{2}$/.test(key)))].sort().slice(-5);
  const monthly = periodKeys.map((key) => ({
    key,
    raised: visibleTickets.filter((ticket) => String(ticket.created ?? '').startsWith(key)).length,
    solved: visibleTickets.filter((ticket) => String(ticket.updated ?? ticket.created).startsWith(key) && isSolved(ticket)).length,
  }));
  const maxMonthValue = Math.max(1, ...monthly.flatMap((month) => [month.raised, month.solved]));
  const owners = [...new Set(visibleSolved.map((ticket) => ticket.assignTo || 'Unassigned'))].map((name) => {
    const owned = visibleSolved.filter((ticket) => (ticket.assignTo || 'Unassigned') === name);
    const durations = owned.map(resolutionDays).filter((days): days is number => days !== null);
    return { name, count: owned.length, average: durations.length ? Math.round(durations.reduce((sum, days) => sum + days, 0) / durations.length) : null };
  }).sort((a, b) => b.count - a.count).slice(0, 4);
  const ownerMax = Math.max(1, ...owners.map((owner) => owner.count));
  const types = [...new Set(visibleTickets.map((ticket) => ticket.type).filter(Boolean))].map((type) => ({ name: type, count: visibleTickets.filter((ticket) => ticket.type === type).length })).sort((a, b) => b.count - a.count).slice(0, 5);
  const typeMax = Math.max(1, ...types.map((type) => type.count));
  const themes = [...new Set(visibleTickets.map(issueTheme))].map((name) => ({ name, tickets: visibleTickets.filter((ticket) => issueTheme(ticket) === name) })).sort((a, b) => b.tickets.length - a.tickets.length).slice(0, 3);
  const totalStats: StatDef<TicketSummary>[] = [
    { label: 'Tickets', icon: Ticket, tone: 'var(--gn-pink)' },
    { label: 'Open', icon: Clock3, tone: 'var(--gn-info)', match: isOpen, hint: `${visibleSolved.length} solved` },
    { label: 'Critical', icon: Flame, tone: 'var(--gn-danger)', match: (ticket) => /critical/i.test(ticket.priority) },
    { label: 'Solved', icon: CheckCircle2, tone: 'var(--gn-success)', match: isSolved },
  ];

  const periodText = periodKeys.length ? `${monthLabel(periodKeys[0])} – ${monthLabel(periodKeys[periodKeys.length - 1])}` : 'an unknown period';
  const reportSentence = visibleTickets.length
    ? `${visibleTickets.length} tickets from ${periodText} · ${reportType?.type ?? 'No type'} is the top topic (${reportType?.count ?? 0}) · ${reportAssignee?.name ?? 'No assignee'} handles the most (${reportAssignee?.count ?? 0}) · solved in ${reportAverage ?? '—'} days on average · ${visibleTickets.filter(isOpen).length ? `${visibleTickets.filter(isOpen).length} still open — oldest is ${oldestOpen?.number ?? '—'}` : 'nothing is open'}.`
    : 'No tickets match this report. Clear the search to see all tickets.';

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box sx={{ position: 'relative', overflow: 'hidden', mb: 2.2, p: { xs: 2.2, sm: 3 }, borderRadius: '24px', color: '#fff', background: 'linear-gradient(120deg, #08bfd0 0%, #00a9c8 70%, #149cbe 100%)', boxShadow: '0 16px 34px -20px rgba(0,164,194,.75)' }}>
        <Box aria-hidden sx={{ position: 'absolute', width: 260, height: 260, right: -80, top: -110, border: '1px solid rgba(255,255,255,.24)', borderRadius: '50%', boxShadow: '0 0 0 34px rgba(255,255,255,.06), 0 0 0 70px rgba(255,255,255,.04)' }} />
        <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', alignItems: 'center', gap: 1.4 }}>
          <Box sx={{ display: 'grid', placeItems: 'center', width: 52, height: 52, borderRadius: '16px', color: 'var(--gn-pink)', bgcolor: '#fff' }}><BarChart3 size={25} /></Box>
          <Box><Typography component="h2" sx={{ fontSize: 23, fontWeight: 850 }}>Ticket Summary</Typography><Typography sx={{ fontSize: 13.5, opacity: 0.94 }}>Every Help Desk ticket · filter, read the story, export</Typography></Box>
          <TextField fullWidth placeholder={'Ask in plain words — e.g. “anu solved in march” or “slow gnspider”'} value={query} onChange={(event) => setQuery(event.target.value)} sx={{ gridColumn: '1 / -1', mt: 0.5, maxWidth: 780, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '15px', color: '#173640' }, '& .MuiInputBase-input': { color: '#173640' }, '& .MuiInputBase-input::placeholder': { color: '#526d7b', opacity: 1 } }} />
          <Box sx={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap', fontSize: 12.5 }}><b>Try:</b>{['open', 'slow', 'no reply', 'critical'].map((sample) => <Chip key={sample} label={sample} size="small" clickable onClick={() => setQuery(sample)} sx={{ color: '#fff', border: '1px solid rgba(255,255,255,.5)', bgcolor: 'rgba(255,255,255,.12)' }} />)}</Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.3, p: { xs: 1.8, sm: 2.2 }, mb: 2.2, borderRadius: '20px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
        <Box sx={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 40, height: 40, borderRadius: '13px', color: '#fff', bgcolor: 'var(--gn-primary)' }}><Sparkles size={19} /></Box>
        <Box><Typography sx={{ fontSize: 11.5, fontWeight: 850, letterSpacing: '.08em', color: 'var(--gn-text-3)' }}>THIS REPORT IN ONE LINE</Typography><Typography sx={{ mt: 0.35, fontSize: 14, fontWeight: 750, lineHeight: 1.5 }}>{reportSentence}</Typography></Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.5, mb: 2.2 }}>
        {[
          { main: `${visibleTickets.length} tickets`, detail: `${visibleTickets.filter(isOpen).length} open · ${visibleTickets.filter(isSolved).length} solved`, icon: Ticket, tone: 'var(--gn-primary)' },
          { main: visibleTickets.length ? `${Math.round(visibleSolved.length / visibleTickets.length * 100)}% solved` : '—', detail: `Average ${reportAverage ?? '—'} days to solve`, icon: CheckCircle2, tone: 'var(--gn-success)' },
          { main: `${visibleTickets.filter((ticket) => isSolved(ticket) && (resolutionDays(ticket) ?? 0) > 30).length} took over a month`, detail: 'Solved, but slowly — worth a look', icon: AlarmClock, tone: 'var(--gn-warning)' },
          { main: `${visibleTickets.filter((ticket) => isOpen(ticket) && (Date.now() - new Date(ticket.created).getTime()) / 86_400_000 > 30).length} open over 30 days`, detail: 'Needs a push or a decision', icon: AlertTriangle, tone: 'var(--gn-danger)' },
        ].map(({ main, detail, icon: Icon, tone }) => <Box key={main} sx={{ display: 'flex', alignItems: 'center', gap: 1.2, p: 1.6, minWidth: 0, borderRadius: '18px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}><Box sx={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 40, height: 40, borderRadius: '13px', color: tone, bgcolor: 'var(--gn-surface-2)' }}><Icon size={19} /></Box><Box sx={{ minWidth: 0 }}><Typography noWrap sx={{ fontWeight: 850, fontSize: 13.5 }}>{main}</Typography><Typography noWrap sx={{ color: 'var(--gn-text-3)', fontSize: 11.5 }}>{detail}</Typography></Box></Box>)}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.55fr .8fr .8fr' }, gap: 1.5, mb: 2.2 }}>
        <Box sx={{ minHeight: 250, p: 2.2, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ mb: 1, fontSize: 12, fontWeight: 850, letterSpacing: '.08em', color: 'var(--gn-text-2)' }}><BarChart3 size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; RAISED VS SOLVED BY MONTH</Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1, fontSize: 11.5, color: 'var(--gn-text-2)' }}><span style={{ color: 'var(--gn-primary)' }}>●</span> Raised <span style={{ color: 'var(--gn-success)' }}>●</span> Solved</Box>
          {monthly.length ? <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${monthly.length}, minmax(0, 1fr))`, gap: 1, alignItems: 'end', height: 165, pt: 1 }}>
            {monthly.map((month) => <Box key={month.key} sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 0.6 }}><Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 0.4, height: 130, width: '100%', justifyContent: 'center' }}><Box title={`${month.raised} raised`} sx={{ width: 12, maxWidth: '35%', height: `${Math.max(3, month.raised / maxMonthValue * 100)}%`, borderRadius: '5px 5px 0 0', bgcolor: 'var(--gn-primary)' }} /><Box title={`${month.solved} solved`} sx={{ width: 12, maxWidth: '35%', height: `${Math.max(3, month.solved / maxMonthValue * 100)}%`, borderRadius: '5px 5px 0 0', bgcolor: 'var(--gn-success)' }} /></Box><Typography noWrap sx={{ fontSize: 10.5, color: 'var(--gn-text-3)' }}>{monthLabel(month.key)}</Typography></Box>)}
          </Box> : <Typography sx={{ mt: 5, textAlign: 'center', color: 'var(--gn-text-3)', fontSize: 13 }}>Monthly ticket activity will appear here.</Typography>}
        </Box>

        <Box sx={{ minHeight: 250, p: 2.2, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ mb: 1.4, fontSize: 12, fontWeight: 850, letterSpacing: '.08em', color: 'var(--gn-text-2)' }}><UserRound size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; BY OWNER · AVG DAYS</Typography>
          {owners.map((owner) => <Box key={owner.name} sx={{ display: 'grid', gridTemplateColumns: 'minmax(70px, 1fr) auto 40px', alignItems: 'center', gap: 0.8, mb: 1 }}><Typography noWrap sx={{ fontSize: 12, fontWeight: 700 }}>{owner.name} · {owner.average ?? '—'}d</Typography><Box sx={{ width: 52, height: 9, borderRadius: 8, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${owner.count / ownerMax * 100}%`, height: '100%', borderRadius: 8, bgcolor: 'var(--gn-primary)' }} /></Box><Typography sx={{ textAlign: 'right', fontSize: 12, fontWeight: 800 }}>{owner.count}</Typography></Box>)}
          {!owners.length && <Typography sx={{ mb: 2, color: 'var(--gn-text-3)', fontSize: 13 }}>No resolved ticket data yet.</Typography>}
          <Typography sx={{ mt: 1.6, mb: 1, fontSize: 11.5, fontWeight: 850, letterSpacing: '.08em', color: 'var(--gn-text-2)' }}>BY TYPE</Typography>
          {types.map((type) => <Box key={type.name} sx={{ display: 'grid', gridTemplateColumns: 'minmax(65px, 1fr) 46px 20px', alignItems: 'center', gap: 0.8, mb: 0.7 }}><Typography noWrap sx={{ fontSize: 11.5 }}>{type.name}</Typography><Box sx={{ height: 8, borderRadius: 8, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${type.count / typeMax * 100}%`, height: '100%', borderRadius: 8, bgcolor: 'var(--gn-primary)' }} /></Box><Typography sx={{ textAlign: 'right', fontSize: 11.5, fontWeight: 800 }}>{type.count}</Typography></Box>)}
        </Box>

        <Box sx={{ minHeight: 250, p: 2.2, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ mb: 1.4, fontSize: 12, fontWeight: 850, letterSpacing: '.08em', color: 'var(--gn-text-2)' }}><Repeat2 size={14} style={{ verticalAlign: 'middle' }} /> &nbsp; KEEPS COMING BACK</Typography>
          {themes.map(({ name, tickets: themeTickets }) => <Box key={name} sx={{ p: 1, mb: 0.7, borderRadius: '13px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><Typography sx={{ fontSize: 12.5, fontWeight: 850 }}>“{name}” · {themeTickets.length} tickets</Typography><Typography sx={{ mt: 0.25, fontSize: 11.5, color: 'var(--gn-text-3)' }}>{themeTickets.slice(0, 4).map((ticket) => ticket.number).join(', ')}</Typography></Box>)}
          {themes.length ? <Typography sx={{ mt: 0.8, fontSize: 11.5, color: 'var(--gn-text-3)' }}>Recurring issues may need a permanent fix.</Typography> : <Typography sx={{ color: 'var(--gn-text-3)', fontSize: 13 }}>No recurring themes yet.</Typography>}
        </Box>
      </Box>

      <DataTable rows={visibleTickets} columns={columns} loading={loading} exportName="ticket-summary" getKey={(ticket) => ticket.number} searchPlaceholder="Search ticket, description or person…"
        filters={[{ key: 'createdBy', label: 'Created By', value: (ticket) => ticket.createdBy }, { key: 'assignTo', label: 'Assign To', value: (ticket) => ticket.assignTo }, { key: 'type', label: 'Type', value: (ticket) => ticket.type }, { key: 'status', label: 'Status', value: (ticket) => ticket.status }]}
        dateFilter={{ label: 'Date', value: (ticket) => ticket.created }} stats={totalStats}
        emptyTitle="No tickets in this report" emptyHint="Try clearing the filters or changing your search." />
    </Box>
  );
}





