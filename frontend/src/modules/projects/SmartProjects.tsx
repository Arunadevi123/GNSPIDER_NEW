import { memo, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputBase, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import {
  AlarmClock, CalendarClock, CircleAlert, CircleCheck, Columns3, FolderKanban, LayoutGrid, MapPin, Pencil, Plus,
  Rows3, Sparkles, Trash2, UserRound, Wand2, X, type LucideIcon,
} from 'lucide-react';
import type { AssignedProject } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { splitManagers } from './projectManagers';

/* ===================== Smart analysis ===================== */
type Health = 'On track' | 'Ending soon' | 'Overdue' | 'Needs info';
const HEALTH: Record<Health, { tone: string; icon: LucideIcon }> = {
  'On track': { tone: 'var(--gn-success)', icon: CircleCheck },
  'Ending soon': { tone: 'var(--gn-warning)', icon: AlarmClock },
  Overdue: { tone: 'var(--gn-danger)', icon: CalendarClock },
  'Needs info': { tone: 'var(--gn-t2)', icon: CircleAlert },
};
const PLACEHOLDER = /^(-|—|n\/?a|na|none|null|test|xxx+|tbd|\s*)$/i;
const blank = (v?: string) => !v || PLACEHOLDER.test(v.trim());
const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayDiff = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const milestoneSummary = (raw?: string) => {
  if (!raw) return '—';
  try {
    const rows = JSON.parse(raw) as Record<string, unknown>[];
    if (Array.isArray(rows)) {
      const labels = rows.map((row) => {
        const number = String(row.number ?? row.milestoneNumber ?? '').trim();
        const name = String(row.name ?? row.milestoneName ?? '').trim();
        return [number ? `MS${number}` : '', name].filter(Boolean).join('. ');
      }).filter(Boolean);
      if (labels.length) return labels.join(', ');
    }
  } catch { /* Keep legacy text as entered. */ }
  return raw;
};
const managersOf = (project: AssignedProject) => splitManagers(project.projectManager).filter((name) => !blank(name));
const managerLabel = (project: AssignedProject) => { const names = managersOf(project); return names.length > 1 ? `${names.length} managers: ${names.join(', ')}` : names[0] ?? ''; };
interface MilestoneDetail { number?: string; name?: string; deliverables?: string; startDate?: string; endDate?: string; status?: string; managers?: string }
const milestoneRows = (raw?: string): MilestoneDetail[] | null => {
  if (!raw) return null;
  try {
    const rows: unknown = JSON.parse(raw);
    return Array.isArray(rows) && rows.length > 0 && rows.every((row) => row && typeof row === 'object') ? rows as MilestoneDetail[] : null;
  } catch { return null; /* Legacy text is shown as entered. */ }
};
const isDone = (s?: string) => /complet|closed|done|delivered/i.test(s ?? '');

interface ProjectInsight { project: AssignedProject; health: Health; missing: string[]; progress: number | null; daysLeft: number | null }

function analyse(project: AssignedProject): ProjectInsight {
  const today = todayIso();
  const start = project.startDate?.slice(0, 10);
  const end = project.endDate?.slice(0, 10);
  const missing: string[] = [];
  if (blank(project.customerName)) missing.push('customer');
  if (!managersOf(project).length) missing.push('manager');
  if (blank(project.location)) missing.push('location');
  if (!start || !end) missing.push('dates');
  const daysLeft = end ? dayDiff(today, end) : null;
  let progress: number | null = null;
  if (start && end) { const total = dayDiff(start, end); progress = total > 0 ? Math.max(0, Math.min(100, Math.round((dayDiff(start, today) / total) * 100))) : null; }
  let health: Health = 'On track';
  if (daysLeft !== null && daysLeft < 0 && !isDone(project.status)) health = 'Overdue';
  else if (daysLeft !== null && daysLeft <= 30 && !isDone(project.status)) health = 'Ending soon';
  else if (missing.length) health = 'Needs info';
  return { project, health, missing, progress, daysLeft };
}

/* ===================== Plain-English search ===================== */
interface Token { key: 'manager' | 'location' | 'engagement' | 'status' | 'customer' | 'health' | 'text'; label: string; value: string }

function understand(query: string, projects: AssignedProject[]): Token[] {
  const q = ` ${query.toLowerCase().replace(/\s+/g, ' ').trim()} `;
  if (!q.trim()) return [];
  const tokens: Token[] = [];
  let rest = q;
  const take = (phrase: string) => { rest = rest.replace(` ${phrase} `, ' '); };
  const healthWords: [RegExp, Health][] = [[/\b(ending soon|ending|due soon|closing)\b/, 'Ending soon'], [/\b(overdue|late|delayed|past due)\b/, 'Overdue'], [/\b(missing|incomplete|needs info|no data|empty)\b/, 'Needs info'], [/\b(on track|healthy|good)\b/, 'On track']];
  for (const [re, h] of healthWords) { const m = rest.match(re); if (m) { tokens.push({ key: 'health', label: 'Health', value: h }); rest = rest.replace(m[0], ' '); } }
  const vocab = (key: Token['key'], label: string, values: (string | undefined)[]) => {
    const uniq = [...new Set(values.filter((v): v is string => Boolean(v && !blank(v))).map((v) => v.trim()))];
    for (const value of uniq.sort((a, b) => b.length - a.length)) {
      const lower = value.toLowerCase();
      const first = lower.split(/\s+/)[0];
      if (rest.includes(` ${lower} `)) { tokens.push({ key, label, value }); take(lower); }
      else if (key === 'manager' && first.length >= 3 && rest.includes(` ${first} `) && !tokens.some((t) => t.key === 'manager')) { tokens.push({ key, label, value }); take(first); }
    }
  };
  vocab('engagement', 'Engagement', projects.map((p) => p.engagementType));
  vocab('location', 'Location', projects.map((p) => p.location));
  vocab('manager', 'Manager', projects.flatMap(managersOf));
  vocab('status', 'Status', projects.map((p) => p.status));
  vocab('customer', 'Customer', projects.map((p) => p.customerName));
  const leftover = rest.replace(/\b(projects?|in|at|by|with|for|the|and|managed|show|me|all|which|are|is)\b/g, ' ').trim();
  if (leftover) tokens.push({ key: 'text', label: 'Text', value: leftover });
  return tokens;
}

function matches(i: ProjectInsight, tokens: Token[]) {
  return tokens.every((t) => {
    const p = i.project;
    switch (t.key) {
      case 'health': return i.health === t.value;
      case 'manager': return managersOf(p).includes(t.value);
      case 'location': return p.location?.trim() === t.value;
      case 'engagement': return p.engagementType?.trim() === t.value;
      case 'status': return p.status?.trim() === t.value;
      case 'customer': return p.customerName?.trim() === t.value;
      default: return [p.projectName, p.projectId, p.customerName, p.projectManager, p.location, p.engagementType, p.status, p.projectType].some((v) => String(v ?? '').toLowerCase().includes(t.value));
    }
  });
}

/* ===================== UI bits ===================== */
const TONES = ['var(--gn-t1)', 'var(--gn-t2)', 'var(--gn-t3)', 'var(--gn-t4)', 'var(--gn-t5)', 'var(--gn-t6)'];
const toneFor = (s: string) => TONES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];

function HealthBadge({ health }: { health: Health }) {
  const { tone, icon: Icon } = HEALTH[health];
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.35, borderRadius: '99px', fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap', color: tone, bgcolor: `color-mix(in srgb, ${tone} 13%, transparent)`, border: `1px solid color-mix(in srgb, ${tone} 28%, transparent)` }}>
      <Icon size={12} strokeWidth={2.6} />{health}
    </Box>
  );
}

function Timeline({ i }: { i: ProjectInsight }) {
  if (i.progress === null) return <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: 'var(--gn-text-muted)' }}>No timeline set</Typography>;
  const tone = HEALTH[i.health].tone;
  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: 'var(--gn-text-3)', mb: 0.6 }}>
        <span>{fmt(i.project.startDate)} → {fmt(i.project.endDate)}</span>
        <span style={{ color: tone }}>{i.daysLeft !== null && i.daysLeft < 0 ? `${-i.daysLeft}d late` : `${i.daysLeft}d left`}</span>
      </Box>
      <Box sx={{ height: 7, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}>
        <Box sx={{ width: `${i.progress}%`, height: '100%', borderRadius: 9, background: i.health === 'On track' || i.health === 'Needs info' ? 'var(--gn-gradient)' : tone, transition: 'width .6s ease' }} />
      </Box>
    </Box>
  );
}

function MilestoneList({ raw }: { raw?: string }) {
  const rows = milestoneRows(raw);
  if (!rows) return <Typography sx={{ mt: .3, fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{raw && raw !== '[]' ? raw : '—'}</Typography>;
  return (
    <Box sx={{ display: 'grid', gap: 1, mt: .8 }}>
      {rows.map((row, index) => {
        const names = splitManagers(row.managers);
        return (
          <Box key={index} sx={{ p: 1.2, borderRadius: 2, bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)' }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 800 }}>{[row.number, row.name].filter(Boolean).join(' · ') || `Milestone ${index + 1}`}</Typography>
              {row.status && <StatusChip label={row.status} />}
              <Typography sx={{ ml: 'auto', fontSize: 12.5, color: 'var(--gn-text-3)' }}>{fmt(row.startDate)} → {fmt(row.endDate)}</Typography>
            </Box>
            {row.deliverables && <Typography sx={{ mt: .4, fontSize: 13 }}>Deliverables: {row.deliverables}</Typography>}
            <Typography sx={{ mt: .4, fontSize: 13, fontWeight: 650 }}>Project managers ({names.length}): {names.join(', ') || 'Not assigned'}</Typography>
          </Box>
        );
      })}
    </Box>
  );
}

function Insight({ icon: Icon, tone, title, detail, active, onClick }: { icon: LucideIcon; tone: string; title: ReactNode; detail: string; active?: boolean; onClick?: () => void }) {
  return (
    <Box component={onClick ? 'button' : 'div'} type={onClick ? 'button' : undefined} onClick={onClick}
      sx={{ display: 'flex', gap: 1.4, p: 1.8, textAlign: 'left', fontFamily: 'inherit', color: 'inherit', borderRadius: '18px', cursor: onClick ? 'pointer' : 'default', bgcolor: 'var(--gn-surface)', border: '1.5px solid', borderColor: active ? tone : 'var(--gn-border)', boxShadow: active ? `0 14px 28px -16px ${tone}` : 'var(--gn-shadow-sm)', transition: 'all .2s', '&:hover': onClick ? { transform: 'translateY(-2px)', borderColor: tone } : undefined }}>
      <Box sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: '12px', display: 'grid', placeItems: 'center', color: active ? '#fff' : tone, bgcolor: active ? tone : `color-mix(in srgb, ${tone} 14%, transparent)` }}><Icon size={19} /></Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--gn-text)', lineHeight: 1.3 }}>{title}</Typography>
        <Typography sx={{ mt: 0.3, fontSize: 12.5, color: 'var(--gn-text-3)' }}>{detail}</Typography>
      </Box>
    </Box>
  );
}

/* ===================== Main ===================== */
interface Props {
  projects: AssignedProject[];
  loading: boolean;
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (p: AssignedProject) => void;
  onDelete: (p: AssignedProject) => void;
  defaultView?: View;
}

type View = 'cards' | 'board' | 'table';
type GroupBy = 'health' | 'projectManager' | 'location' | 'engagementType';
const GROUPS: [GroupBy, string][] = [['health', 'Health'], ['projectManager', 'Manager'], ['location', 'Location'], ['engagementType', 'Engagement']];

function SmartProjects({ projects, loading, canEdit, defaultView = 'cards', onAdd, onEdit, onDelete }: Props) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [removed, setRemoved] = useState<string[]>([]);
  const [view, setView] = useState<View>(defaultView);
  const [groupBy, setGroupBy] = useState<GroupBy>('health');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState('');
  const [selectedProject, setSelectedProject] = useState<AssignedProject | null>(null);

  const insights = useMemo(() => projects.map(analyse), [projects]);
  const tokens = useMemo(() => understand(deferredQuery, projects).filter((t) => !removed.includes(`${t.key}:${t.value}`)), [deferredQuery, projects, removed]);
  const shown = useMemo(() => insights.filter((i) => matches(i, tokens) && (!selectedProjectFilter || String(i.project.id) === selectedProjectFilter)), [insights, tokens, selectedProjectFilter]);

  const count = (h: Health) => insights.filter((i) => i.health === h).length;
  const managers = useMemo(() => {
    const m = new Map<string, number>();
    projects.forEach((p) => managersOf(p).forEach((name) => m.set(name, (m.get(name) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [projects]);
  const engagement = useMemo(() => {
    const m = new Map<string, number>();
    projects.forEach((p) => { const k = blank(p.engagementType) ? 'Not set' : p.engagementType!.trim(); m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [projects]);
  const locations = new Set(projects.map((p) => p.location?.trim()).filter((v) => v && !blank(v))).size;

  const setHealthFilter = (h: Health) => {
    const active = tokens.some((t) => t.key === 'health' && t.value === h);
    setRemoved([]);
    setQuery(active ? '' : h.toLowerCase());
  };
  const activeHealth = tokens.find((t) => t.key === 'health')?.value;

  const actions = (p: AssignedProject) => canEdit ? (
    <>
      <Tooltip title="Edit"><IconButton size="small" onClick={(e) => { e.stopPropagation(); onEdit(p); }} sx={{ color: 'var(--gn-primary-strong)', bgcolor: 'var(--gn-primary-soft)', '&:hover': { bgcolor: 'var(--gn-primary-soft-2)' } }}><Pencil size={15} /></IconButton></Tooltip>
      <Tooltip title="Delete"><IconButton size="small" onClick={(e) => { e.stopPropagation(); onDelete(p); }} sx={{ color: 'var(--gn-danger)', bgcolor: 'var(--gn-danger-soft)' }}><Trash2 size={15} /></IconButton></Tooltip>
    </>
  ) : null;

  const Card = ({ i, compact = false, index = 0 }: { i: ProjectInsight; compact?: boolean; index?: number }) => {
    const p = i.project;
    const name = p.projectName || p.projectId || `Project ${p.id}`;
    const tone = toneFor(name);
    return (
      <Box onClick={() => setSelectedProject(p)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedProject(p); } }}
        sx={{ position: 'relative', p: compact ? 1.6 : 2, borderRadius: '20px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', cursor: canEdit ? 'pointer' : 'default', boxShadow: 'var(--gn-shadow-sm)',
          animation: 'gn-fade-up .4s ease both', animationDelay: `${Math.min(index, 14) * 35}ms`, transition: 'transform .22s, box-shadow .22s, border-color .22s',
          '&:hover': { transform: 'translateY(-3px)', borderColor: 'var(--gn-primary)', boxShadow: 'var(--gn-glow)' }, '&:hover .gn-card-actions': { opacity: 1 } }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.3 }}>
          <Box sx={{ width: compact ? 38 : 46, height: compact ? 38 : 46, flexShrink: 0, borderRadius: '14px', display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 800, fontSize: compact ? 13 : 15, background: `linear-gradient(140deg, ${tone}, color-mix(in srgb, ${tone} 60%, #04161d))` }}>
            {name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'P'}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="button" type="button" onClick={(event) => { event.stopPropagation(); setSelectedProject(p); }} noWrap sx={{ display: 'block', p: 0, border: 0, bgcolor: 'transparent', textAlign: 'left', cursor: 'pointer', font: 'inherit', fontSize: compact ? 14.5 : 16, fontWeight: 800, color: 'var(--gn-text)', '&:hover': { color: 'var(--gn-primary-strong)', textDecoration: 'underline' } }}>{name}</Typography>
            <Typography noWrap sx={{ fontSize: 13, color: p.customerName?.trim() && p.customerName.trim() !== '-' ? 'var(--gn-text-3)' : 'var(--gn-text-muted)', fontStyle: p.customerName?.trim() && p.customerName.trim() !== '-' ? 'normal' : 'italic' }}>{p.customerName?.trim() && p.customerName.trim() !== '-' ? p.customerName : 'Customer not set'}</Typography>
          </Box>
          <HealthBadge health={i.health} />
        </Box>
        {!compact && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 1.6 }}>
            {[[UserRound, managerLabel(p)], [MapPin, p.location], [FolderKanban, p.engagementType]].map(([Icon, v], k) => {
              const I = Icon as LucideIcon;
              return <Box key={k} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.4, borderRadius: '9px', fontSize: 12.5, fontWeight: 650, color: blank(v as string) ? 'var(--gn-text-muted)' : 'var(--gn-text-2)', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><I size={13} />{blank(v as string) ? '—' : (v as string)}</Box>;
            })}
            {p.status && <StatusChip label={p.status} />}
          </Box>
        )}
        <Box sx={{ mt: compact ? 1.2 : 1.8 }}><Timeline i={i} /></Box>
        {i.missing.length > 0 && !compact && (
          <Typography sx={{ mt: 1.2, fontSize: 12, fontWeight: 700, color: 'var(--gn-t2)', display: 'flex', alignItems: 'center', gap: 0.5 }}><Sparkles size={12} /> Fill in or correct: {i.missing.join(', ')}</Typography>
        )}
        {canEdit && <Box className="gn-card-actions" sx={{ position: 'absolute', right: 12, top: 12, boxShadow: 'var(--gn-shadow)', display: 'flex', gap: 0.5, opacity: 0, transition: 'opacity .15s', bgcolor: 'var(--gn-surface)', borderRadius: '10px', p: 0.3 }}>{actions(p)}</Box>}
      </Box>
    );
  };

  // A project with several managers is listed under each of them.
  const groupKeys = (i: ProjectInsight): string[] => {
    if (groupBy === 'health') return [i.health];
    if (groupBy === 'projectManager') { const names = managersOf(i.project); return names.length ? names : ['Not set']; }
    return [blank(i.project[groupBy]) ? 'Not set' : i.project[groupBy]!.trim()];
  };
  const groups = useMemo(() => {
    const m = new Map<string, ProjectInsight[]>();
    shown.forEach((i) => groupKeys(i).forEach((k) => m.set(k, [...(m.get(k) ?? []), i])));
    const order = groupBy === 'health' ? ['Overdue', 'Ending soon', 'Needs info', 'On track'] : [];
    return [...m.entries()].sort((a, b) => (order.length ? order.indexOf(a[0]) - order.indexOf(b[0]) : b[1].length - a[1].length));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, groupBy]);

  const columns: Column<ProjectInsight>[] = [
    { key: 'name', label: 'Project Short Code', value: (i) => i.project.projectName || i.project.projectId || '', render: (i) => <Box><Box component="button" type="button" onClick={() => setSelectedProject(i.project)} sx={{ p: 0, border: 0, bgcolor: 'transparent', color: 'var(--gn-text)', font: 'inherit', fontWeight: 800, textAlign: 'left', cursor: 'pointer', '&:hover': { color: 'var(--gn-primary-strong)', textDecoration: 'underline' } }}>{i.project.projectName || '—'}</Box></Box> },
    { key: 'manager', label: 'Project Managers', value: (i) => managersOf(i.project).join(', '), render: (i) => { const names = managersOf(i.project); return names.length ? <Box sx={{ display: 'grid', gap: 0.6 }}>{names.length > 1 && <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-primary-strong)' }}>{names.length} project managers</Typography>}{names.map((name) => <NameCell key={name} name={name} />)}</Box> : '—'; } },
    { key: 'location', label: 'Project Location', value: (i) => i.project.location ?? '' },
    { key: 'engagement', label: 'Engagement Type', value: (i) => i.project.engagementType ?? '' },
    { key: 'milestone', label: 'Milestone Detail', value: (i) => milestoneSummary(i.project.milestonesJson), long: true },
    { key: 'timeline', label: 'MS Start - End Date', value: (i) => `${i.project.startDate ?? ''} ${i.project.endDate ?? ''}`, render: (i) => <Box sx={{ minWidth: 220 }}><Timeline i={i} /></Box> },
    { key: 'status', label: 'Project Status', value: (i) => i.project.status ?? '', status: true },
    { key: 'id', label: 'Project ID / SOW', value: (i) => i.project.projectId ?? '', hidden: true },
  ];

  // Closed projects reach only delivery managers and admins (the server leaves them out for everyone else).
  const closedCount = projects.filter((p) => ['closed', 'completed'].includes((p.status ?? '').trim().toLowerCase())).length;
  return (
    <>
      <PageHeader icon={FolderKanban} title="Projects" subtitle={loading ? 'Loading projects…' : `${projects.length} projects created${closedCount ? ` (${projects.length - closedCount} open · ${closedCount} closed)` : ''} · ${managers.length} managers · ${locations} locations`}
        actions={canEdit && <Button variant="contained" startIcon={<Plus size={17} />} onClick={onAdd}>New project</Button>}>
        {/* Plain-English search */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, maxWidth: 760, height: 54, pl: 1, pr: 0.8, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow)', '&:focus-within': { boxShadow: '0 0 0 5px rgba(255,255,255,.35), var(--gn-shadow)' } }}>
          <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: '11px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)' }}><Wand2 size={18} /></Box>
          <InputBase value={query} onChange={(e) => { setQuery(e.target.value); setRemoved([]); }} fullWidth placeholder="Describe what you’re looking for — e.g. “navin bangalore onsite” or “ending soon”"
            inputProps={{ 'aria-label': 'Smart project search' }} sx={{ fontSize: 15, color: 'var(--gn-text)' }} />
          {query && <IconButton size="small" onClick={() => { setQuery(''); setRemoved([]); }} aria-label="Clear"><X size={16} /></IconButton>}
        </Box>
        {tokens.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.8, mt: 1.2 }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: 'var(--gn-ph-sub)', display: 'flex', alignItems: 'center', gap: 0.5 }}><Sparkles size={13} /> Understood as</Typography>
            {tokens.map((t) => (
              <Box key={`${t.key}:${t.value}`} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, pl: 1.2, pr: 0.5, py: 0.4, borderRadius: '99px', bgcolor: 'var(--gn-surface)', color: 'var(--gn-text)', fontSize: 12.5, fontWeight: 700, boxShadow: 'var(--gn-shadow-sm)', animation: 'gn-pop .3s ease both' }}>
                <Box component="span" sx={{ color: 'var(--gn-text-3)' }}>{t.label}:</Box>{t.value}
                <IconButton size="small" onClick={() => setRemoved((r) => [...r, `${t.key}:${t.value}`])} aria-label={`Remove ${t.label}`} sx={{ p: 0.3 }}><X size={12} /></IconButton>
              </Box>
            ))}
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-ph-sub)' }}>→ {shown.length} match{shown.length === 1 ? '' : 'es'}</Typography>
          </Box>
        )}
      </PageHeader>

      {/* Insights */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <Insight icon={CircleAlert} tone="var(--gn-t2)" title={`${count('Needs info')} need information`} detail="Missing or placeholder customer, manager, location or dates" active={activeHealth === 'Needs info'} onClick={() => setHealthFilter('Needs info')} />
        <Insight icon={CalendarClock} tone="var(--gn-danger)" title={`${count('Overdue')} overdue`} detail="End date passed, still in progress" active={activeHealth === 'Overdue'} onClick={() => setHealthFilter('Overdue')} />
        <Insight icon={AlarmClock} tone="var(--gn-warning)" title={`${count('Ending soon')} ending in 30 days`} detail="Plan hand-over and resource release" active={activeHealth === 'Ending soon'} onClick={() => setHealthFilter('Ending soon')} />
        <Insight icon={UserRound} tone="var(--gn-primary)" title={managers[0] ? `${managers[0][0]} leads ${managers[0][1]}` : 'No managers yet'} detail={managers[0] ? 'Highest project load — click to see them' : 'Assign managers to projects'} active={tokens.some((t) => t.key === 'manager')} onClick={managers[0] ? () => { setRemoved([]); setQuery(managers[0][0].toLowerCase()); } : undefined} />
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.2 }}><TextField select size="small" label="Filter by project" value={selectedProjectFilter} onChange={(event) => setSelectedProjectFilter(event.target.value)} sx={{ minWidth: 240, bgcolor: 'var(--gn-surface)' }}><MenuItem value="">All projects</MenuItem>{projects.map((project) => <MenuItem key={project.id} value={String(project.id)}>{project.projectName || project.projectId || ('Project ' + project.id)}</MenuItem>)}</TextField></Box>

      {/* Engagement mix + view controls */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mb: 2 }}>
        <Box sx={{ flex: '1 1 320px', minWidth: 0 }}>
          <Box sx={{ display: 'flex', height: 10, borderRadius: 9, overflow: 'hidden', bgcolor: 'var(--gn-surface-3)' }}>
            {engagement.map(([k, v], idx) => <Tooltip key={k} title={`${k}: ${v}`}><Box sx={{ width: `${(v / Math.max(1, projects.length)) * 100}%`, bgcolor: TONES[idx % TONES.length], transition: 'width .5s' }} /></Tooltip>)}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.6, mt: 0.8 }}>
            {engagement.map(([k, v], idx) => (
              <Box key={k} component="button" type="button" onClick={() => { setRemoved([]); setQuery(k === 'Not set' ? '' : k.toLowerCase()); }} sx={{ display: 'flex', alignItems: 'center', gap: 0.6, p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)', '&:hover': { color: 'var(--gn-primary-strong)' } }}>
                <Box sx={{ width: 9, height: 9, borderRadius: '3px', bgcolor: TONES[idx % TONES.length] }} />{k} · {v}
              </Box>
            ))}
          </Box>
        </Box>
        {view === 'board' && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>Group by</Typography>
            {GROUPS.map(([k, l]) => (
              <Box key={k} component="button" type="button" onClick={() => setGroupBy(k)} sx={{ height: 32, px: 1.3, borderRadius: '10px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, border: '1px solid', borderColor: groupBy === k ? 'var(--gn-primary)' : 'var(--gn-border)', color: groupBy === k ? '#fff' : 'var(--gn-text-2)', background: groupBy === k ? 'var(--gn-gradient)' : 'var(--gn-surface)' }}>{l}</Box>
            ))}
          </Box>
        )}
        <Box sx={{ display: 'flex', p: 0.4, gap: 0.3, borderRadius: '13px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)' }}>
          {([['cards', LayoutGrid, 'Cards'], ['board', Columns3, 'Board'], ['table', Rows3, 'Table']] as const).map(([v, Icon, l]) => (
            <Box key={v} component="button" type="button" onClick={() => setView(v)} sx={{ display: 'flex', alignItems: 'center', gap: 0.6, height: 34, px: 1.4, border: 0, borderRadius: '10px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 750, color: view === v ? '#fff' : 'var(--gn-text-2)', background: view === v ? 'var(--gn-gradient)' : 'transparent', boxShadow: view === v ? 'var(--gn-shadow-primary)' : 'none', transition: 'all .15s' }}><Icon size={15} />{l}</Box>
          ))}
        </Box>
      </Box>

      {/* Results */}
      {loading ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 1.6 }}>
          {Array.from({ length: 6 }, (_, k) => <Box key={k} sx={{ height: 170, borderRadius: '20px', background: 'linear-gradient(90deg,var(--gn-surface-2) 25%,var(--gn-surface-3) 50%,var(--gn-surface-2) 75%)', backgroundSize: '200% 100%', animation: 'gn-shimmer 1.3s linear infinite' }} />)}
        </Box>
      ) : view === 'table' ? (
        <DataTable rows={shown} columns={columns} getKey={(i) => String(i.project.id)} exportName="projects" rowActions={canEdit ? (i) => actions(i.project) : undefined}
          emptyTitle="No projects yet" emptyHint="Create your first project to see it here." />
      ) : shown.length === 0 ? (
        <Box sx={{ py: 8, textAlign: 'center', borderRadius: '22px', border: '1px dashed var(--gn-border-strong)', bgcolor: 'var(--gn-surface)' }}>
          <Sparkles size={32} color="var(--gn-primary)" />
          <Typography sx={{ mt: 1, fontSize: 17, fontWeight: 800 }}>{projects.length ? 'No projects match that' : 'No projects yet'}</Typography>
          <Typography sx={{ color: 'var(--gn-text-3)' }}>{projects.length ? 'Try a manager name, a location, or words like “overdue” and “ending soon”.' : 'Create your first project to see it here.'}</Typography>
          {projects.length > 0 && <Button sx={{ mt: 1.5 }} variant="outlined" onClick={() => { setQuery(''); setRemoved([]); }}>Show all projects</Button>}
        </Box>
      ) : view === 'cards' ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,330px),1fr))', gap: 1.6 }}>
          {shown.map((i, idx) => <Card key={i.project.id} i={i} index={idx} />)}
        </Box>
      ) : (
        <Box sx={{ display: 'flex', gap: 1.6, overflowX: 'auto', pb: 1, alignItems: 'flex-start' }}>
          {groups.map(([k, list]) => {
            const tone = groupBy === 'health' ? HEALTH[k as Health]?.tone ?? 'var(--gn-primary)' : toneFor(k);
            return (
              <Box key={k} sx={{ flex: '0 0 300px', p: 1.2, borderRadius: '20px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 0.6, pb: 1.2 }}>
                  <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: tone, boxShadow: `0 0 0 4px color-mix(in srgb, ${tone} 20%, transparent)` }} />
                  <Typography noWrap sx={{ flex: 1, fontWeight: 800, fontSize: 14.5 }}>{k}</Typography>
                  <Box sx={{ px: 1, py: 0.2, borderRadius: '99px', fontSize: 12, fontWeight: 800, color: tone, bgcolor: `color-mix(in srgb, ${tone} 14%, transparent)` }}>{list.length}</Box>
                </Box>
                <Box sx={{ display: 'grid', gap: 1 }}>{list.map((i, idx) => <Card key={i.project.id} i={i} compact index={idx} />)}</Box>
              </Box>
            );
          })}
        </Box>
      )}
      <Dialog open={Boolean(selectedProject)} onClose={() => setSelectedProject(null)} fullWidth maxWidth="md">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: 850 }}>
          {selectedProject?.projectName || selectedProject?.projectId || 'Project details'}
          <IconButton aria-label="Close project details" onClick={() => setSelectedProject(null)} sx={{ ml: 'auto' }}><X size={19} /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {selectedProject && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
            {[
              ['Project ID / SOW', selectedProject.projectId || selectedProject.sowNumber],
              ['Customer', selectedProject.customerName],
              [`Project managers (${managersOf(selectedProject).length})`, managersOf(selectedProject).join(', ')],
              ['Status', selectedProject.status],
              ['Created on', fmt(selectedProject.createdOn)],
              ['Location', selectedProject.location],
              ['Engagement', selectedProject.engagementType],
              ['Project type', selectedProject.projectType],
              ['Start date', fmt(selectedProject.startDate)],
              ['End date', fmt(selectedProject.endDate)],
              ['Contact person', selectedProject.contactPerson],
              ['Phone', selectedProject.phoneNumber],
              ['Email', selectedProject.emailAddress],
              ['WFH eligible', selectedProject.wfhEligible],
            ].map(([label, value]) => <Box key={label} sx={{ p: 1.2, borderRadius: 2, bgcolor: 'var(--gn-surface-2)' }}><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>{label}</Typography><Typography sx={{ mt: .3, fontSize: 13.5, fontWeight: 650, overflowWrap: 'anywhere' }}>{value || '—'}</Typography></Box>)}
            <Box sx={{ gridColumn: '1 / -1', p: 1.2, borderRadius: 2, bgcolor: 'var(--gn-surface-2)' }}><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Milestones</Typography><MilestoneList raw={selectedProject.milestonesJson} /></Box>
            <Box sx={{ gridColumn: '1 / -1', p: 1.2, borderRadius: 2, bgcolor: 'var(--gn-surface-2)' }}><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Risks</Typography><Typography sx={{ mt: .3, fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{selectedProject.risksJson || '—'}</Typography></Box>
          </Box>}
        </DialogContent>
        <DialogActions><Button onClick={() => setSelectedProject(null)}>Close</Button>{canEdit && selectedProject && <Button variant="contained" onClick={() => { const project = selectedProject; setSelectedProject(null); onEdit(project); }}>Edit project</Button>}</DialogActions>
      </Dialog>
    </>
  );
}

export default memo(SmartProjects);
