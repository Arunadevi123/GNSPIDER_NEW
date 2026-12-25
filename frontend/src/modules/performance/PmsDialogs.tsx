import { useState, type ReactNode } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, IconButton, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import { BriefcaseBusiness, Flag, Plus, Sparkles, Star, Trash2, Wand2, X, type LucideIcon } from 'lucide-react';
import { ScorePicker } from './PmsScore';
import { COMPETENCY_LABEL, pmsApi, type CompetencySuggestion, type CycleQuery, type Goal, type Project } from './pmsApi';

/* ---------- Shared shell ---------- */

function Shell({ open, onClose, icon: Icon, title, subtitle, aiAction, error, saving, onSave, children }: {
  open: boolean; onClose: () => void; icon: LucideIcon; title: string; subtitle?: string; aiAction?: ReactNode; error?: string; saving: boolean;
  onSave: () => void; children: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md" scroll="paper">
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'linear-gradient(120deg,#5b3df5,#0a8aa3)' }}>
        <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: '#5b3df5' }}><Icon size={21} /></Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</Typography>
          {subtitle && <Typography sx={{ fontSize: 13, opacity: 0.92 }}>{subtitle}</Typography>}
        </Box>
        {aiAction}
        <IconButton onClick={onClose} disabled={saving} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)', '&:hover': { bgcolor: 'rgba(255,255,255,.28)' } }}><X size={18} /></IconButton>
      </Box>
      <Box sx={{ p: 2.5, overflowY: 'auto', display: 'grid', gap: 2 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {children}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, px: 2.5, py: 2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        <Button variant="outlined" onClick={onClose} disabled={saving} sx={{ height: 44, borderRadius: '12px', px: 2.4 }}>Cancel</Button>
        <Button variant="contained" onClick={onSave} disabled={saving} sx={{ minWidth: 140, height: 44, borderRadius: '12px', fontWeight: 800 }}>
          {saving ? <CircularProgress size={20} color="inherit" /> : 'Save'}
        </Button>
      </Box>
    </Dialog>
  );
}

export function AiButton({ label, busy, disabled, onClick, light }: { label: string; busy: boolean; disabled?: boolean; onClick: () => void; light?: boolean }) {
  return (
    <Button size="small" onClick={onClick} disabled={busy || disabled}
      startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <Sparkles size={15} />}
      sx={light
        ? { color: '#fff', bgcolor: 'rgba(255,255,255,.18)', borderRadius: '10px', fontWeight: 700, px: 1.6, '&:hover': { bgcolor: 'rgba(255,255,255,.3)' }, '&.Mui-disabled': { color: 'rgba(255,255,255,.6)' } }
        : { color: '#5b3df5', bgcolor: 'rgba(91,61,245,.08)', borderRadius: '10px', fontWeight: 700, px: 1.4, '&:hover': { bgcolor: 'rgba(91,61,245,.16)' } }}>
      {busy ? 'AI is writing…' : label}
    </Button>
  );
}

function PolishButton({ kind, text, onDone, onError, disabled }: { kind: 'achievement' | 'goal'; text: string; onDone: (t: string) => void; onError: (m: string) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Tooltip title={kind === 'goal' ? 'Make this goal SMART with AI' : 'Polish the wording with AI'}>
      <span>
        <IconButton size="small" disabled={busy || disabled || !text.trim()} sx={{ color: '#5b3df5' }} onClick={async () => {
          setBusy(true);
          try { onDone((await pmsApi.aiPolish(kind, text)).text); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
        }}>{busy ? <CircularProgress size={16} /> : <Wand2 size={17} />}</IconButton>
      </span>
    </Tooltip>
  );
}

/* ---------- Project evaluation month ---------- */

const emptyProject: Project = { projectName: '', customerName: '', achievements: '', billing: 'No' };

interface MonthProps { open: boolean; month: string; projects: Project[]; ai: boolean; onClose: () => void; onSave: (projects: Project[]) => Promise<void> }

export function MonthDialog(props: MonthProps) {
  return props.open ? <MonthBody key={props.month} {...props} /> : null;
}

function MonthBody({ open, month, projects: initial, ai, onClose, onSave }: MonthProps) {
  const [projects, setProjects] = useState<Project[]>(initial.length ? initial : [{ ...emptyProject }]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (i: number, patch: Partial<Project>) => setProjects((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const draft = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const result = await pmsApi.aiMonth(month);
      if (result.projects.length) {
        setProjects(result.projects.slice(0, 3).map((p) => ({ ...emptyProject, ...p, billing: p.billing === 'Yes' ? 'Yes' : 'No' })));
        setNote('Drafted from your daily status reports. Check every line and change anything before saving.');
      } else setError('The AI found nothing to write for this month.');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    setSaving(true); setError('');
    try { await onSave(projects.filter((p) => p.projectName.trim() || p.achievements.trim())); onClose(); } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Shell open={open} onClose={onClose} icon={BriefcaseBusiness} title={`Project evaluation · ${month}`} subtitle="Up to 3 projects you worked on this month"
      error={error} saving={saving} onSave={save}
      aiAction={ai && <AiButton light label="Draft from my DSRs" busy={busy} onClick={draft} />}>
      {note && <Alert severity="info" icon={<Sparkles size={18} />}>{note}</Alert>}
      {projects.map((p, i) => (
        <Box key={i} sx={{ p: 2, borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-glass)', display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 140px' } }}>
          <Box sx={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography sx={{ fontWeight: 800, color: '#5b3df5' }}>Project {i + 1}</Typography>
            {projects.length > 1 && <IconButton size="small" aria-label="Remove project" onClick={() => setProjects((list) => list.filter((_, j) => j !== i))}><Trash2 size={16} /></IconButton>}
          </Box>
          <TextField size="small" label="Project name" value={p.projectName} onChange={(e) => set(i, { projectName: e.target.value })} />
          <TextField size="small" label="Customer name" value={p.customerName} onChange={(e) => set(i, { customerName: e.target.value })} />
          <TextField size="small" select label="Billing" value={p.billing === 'Yes' ? 'Yes' : 'No'} onChange={(e) => set(i, { billing: e.target.value })}>
            <MenuItem value="Yes">Yes</MenuItem><MenuItem value="No">No</MenuItem>
          </TextField>
          <Box sx={{ gridColumn: '1 / -1', display: 'flex', gap: 1, alignItems: 'flex-start' }}>
            <TextField fullWidth multiline minRows={3} label="Project achievements" value={p.achievements} onChange={(e) => set(i, { achievements: e.target.value })}
              placeholder="- Delivered … for …&#10;- Reduced … by …" />
            {ai && <PolishButton kind="achievement" text={p.achievements} onDone={(t) => set(i, { achievements: t })} onError={setError} />}
          </Box>
        </Box>
      ))}
      {projects.length < 3 && <Button startIcon={<Plus size={16} />} onClick={() => setProjects((list) => [...list, { ...emptyProject }])} sx={{ justifySelf: 'start' }}>Add project</Button>}
    </Shell>
  );
}

/* ---------- Goals ---------- */

interface GoalsProps { open: boolean; personal: Goal[]; organization: Goal[]; timelines: string[]; ai: boolean; query: CycleQuery; onClose: () => void; onSave: (p: Goal[], o: Goal[]) => Promise<void> }

const three = (goals: Goal[]) => [0, 1, 2].map((i) => ({ description: goals[i]?.description ?? '', timeline: goals[i]?.timeline ?? '' }));

export function GoalsDialog(props: GoalsProps) {
  return props.open ? <GoalsBody {...props} /> : null;
}

function GoalsBody({ open, personal: p0, organization: o0, timelines, ai, query, onClose, onSave }: GoalsProps) {
  const [personal, setPersonal] = useState(three(p0));
  const [organization, setOrganization] = useState(three(o0));
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const suggest = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const plan = await pmsApi.aiGoals(query);
      setPersonal(three(plan.personalGoals)); setOrganization(three(plan.organizationGoals));
      setNote('AI suggested these from your role and your project work. Make them your own before saving.');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    setSaving(true); setError('');
    try { await onSave(personal, organization); onClose(); } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  const section = (title: string, goals: Goal[], setGoals: (g: Goal[]) => void, tone: string) => (
    <Box sx={{ display: 'grid', gap: 1.4 }}>
      <Typography sx={{ fontWeight: 800, color: tone }}>{title}</Typography>
      {goals.map((g, i) => (
        <Box key={i} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 150px auto' }, gap: 1, alignItems: 'flex-start' }}>
          <TextField multiline minRows={2} size="small" label={`${title.replace(' goals', '')} goal ${i + 1}`} value={g.description}
            onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
          <TextField select size="small" label="Timeline" value={g.timeline}
            onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, timeline: e.target.value } : x)))}>
            <MenuItem value="">—</MenuItem>
            {[...new Set([...timelines, ...(g.timeline ? [g.timeline] : [])])].map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
          </TextField>
          {ai ? <PolishButton kind="goal" text={g.description} onError={setError}
            onDone={(t) => setGoals(goals.map((x, j) => (j === i ? { ...x, description: t } : x)))} /> : <span />}
        </Box>
      ))}
    </Box>
  );

  return (
    <Shell open={open} onClose={onClose} icon={Flag} title="Goal settings" subtitle="3 personal and 3 organisation goals for the next cycle"
      error={error} saving={saving} onSave={save} aiAction={ai && <AiButton light label="Suggest goals" busy={busy} onClick={suggest} />}>
      {note && <Alert severity="info" icon={<Sparkles size={18} />}>{note}</Alert>}
      {section('Personal goals', personal, setPersonal, '#5b3df5')}
      {section('Organisation goals', organization, setOrganization, '#0a8aa3')}
    </Shell>
  );
}

/* ---------- Self-assessment ---------- */

interface RatingProps { open: boolean; competencies: string[]; ratings: Record<string, number>; review: string; ai: boolean; query: CycleQuery; onClose: () => void; onSave: (r: Record<string, number>, review: string) => Promise<void> }

export function RatingDialog(props: RatingProps) {
  return props.open ? <RatingBody {...props} /> : null;
}

function RatingBody({ open, competencies, ratings: r0, review: v0, ai, query, onClose, onSave }: RatingProps) {
  const [ratings, setRatings] = useState<Record<string, number>>({ ...r0 });
  const [review, setReview] = useState(v0);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const draft = async () => {
    setBusy(true); setError('');
    try {
      const result = await pmsApi.aiSelfReview(query);
      setReview(result.review);
      const next: Record<string, number> = { ...ratings };
      const why: Record<string, string> = {};
      result.ratings.forEach((s: CompetencySuggestion) => {
        if (competencies.includes(s.competency)) { next[s.competency] = Math.min(10, Math.max(1, s.rating)); why[s.competency] = s.reason; }
      });
      setRatings(next); setReasons(why);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    setSaving(true); setError('');
    try { await onSave(ratings, review); onClose(); } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Shell open={open} onClose={onClose} icon={Star} title="Self-assessment" subtitle="Rate yourself 1–10 and write a short self-review"
      error={error} saving={saving} onSave={save} aiAction={ai && <AiButton light label="Draft my self-review" busy={busy} onClick={draft} />}>
      {Object.keys(reasons).length > 0 && <Alert severity="info" icon={<Sparkles size={18} />}>AI suggested ratings from your project evaluations and goals. You decide the final numbers.</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
        {competencies.map((c) => (
          <Box key={c} sx={{ p: 1.4, borderRadius: '14px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-glass)' }}>
            <Box sx={{ display: 'grid', gap: 0.8 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{COMPETENCY_LABEL[c] ?? c}</Typography>
              <ScorePicker value={ratings[c] || 0} onChange={(v) => setRatings((r) => ({ ...r, [c]: v }))} />
            </Box>
            {reasons[c] && <Typography sx={{ mt: 0.5, fontSize: 12, color: 'var(--gn-text-3)' }}>✨ {reasons[c]}</Typography>}
          </Box>
        ))}
      </Box>
      <TextField multiline minRows={6} label="Self-review" value={review} onChange={(e) => setReview(e.target.value)}
        helperText="Your key contributions this year, what you learned, and what you will focus on next." />
    </Shell>
  );
}
