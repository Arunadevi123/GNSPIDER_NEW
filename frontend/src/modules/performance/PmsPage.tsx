import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, MenuItem, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import { BriefcaseBusiness, CalendarRange, Check, Flag, Pencil, Send, Sparkles, Star, Building2, Target, UserRound, Users, type LucideIcon } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { COMPETENCY_LABEL, CYCLE_MONTHS, STAGES, pmsApi, pmsTeamApi, type CycleQuery, type Goal, type PmsOverview, type TeamOverview } from './pmsApi';
import PmsTeamView from './PmsTeamView';
import PmsHrView from './PmsHrView';
import { useAuth } from '../../contexts/useAuth';
import { ScoreBadge } from './PmsScore';
import { GoalsDialog, MonthDialog, RatingDialog } from './PmsDialogs';

const card = { p: { xs: 2, sm: 2.4 }, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--gn-border)' };

/** The employee's own appraisal: project evaluation per month, goals and self-assessment, each with AI help, then submit to the manager. */
export default function PmsPage() {
  const { user } = useAuth();
  const isHr = user?.role === 'ADMIN' || user?.role === 'HR';
  const [query, setQuery] = useState<CycleQuery>({});
  const [data, setData] = useState<PmsOverview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editMonth, setEditMonth] = useState<string | null>(null);
  const [editGoals, setEditGoals] = useState(false);
  const [editRating, setEditRating] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [team, setTeam] = useState<TeamOverview | null>(null);
  const [teamTick, setTeamTick] = useState(0);
  const [view, setView] = useState<'me' | 'team' | 'org'>(isHr ? 'org' : 'me');

  useEffect(() => {
    let active = true;
    pmsApi.overview(query)
      .then((d) => { if (active) { setData(d); setError(''); } })
      .catch((e: Error) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query]);

  // Anyone with direct reports also gets the "My team" tab (managers are matched by name, whatever their portal role).
  useEffect(() => {
    let active = true;
    pmsTeamApi.overview(query).then((t) => { if (active) setTeam(t); }).catch(() => { if (active) setTeam(null); });
    return () => { active = false; };
  }, [query, teamTick]);
  const hasTeam = !!team && team.members.length > 0;
  const showTeam = view === 'team' && hasTeam && !!team;
  const showOrg = view === 'org' && isHr;

  const q: CycleQuery = data ? { cycle: data.cycle.month, year: data.cycle.year } : query;
  const changeCycle = (patch: CycleQuery) => { setLoading(true); setNotice(''); setQuery({ ...q, ...patch }); };

  const submit = async () => {
    setSubmitting(true);
    try { setData(await pmsApi.submit(q)); setNotice('Submitted to your manager. You can still edit until your manager reviews it.'); }
    catch (e) { setError((e as Error).message); }
    finally { setSubmitting(false); setConfirmSubmit(false); }
  };

  const s = data?.status;
  const editable = s?.editable ?? false;
  const ai = !!data?.aiConfigured && editable;
  const parts = data && s ? [s.monthsDone > 0, s.goalsDone >= 6, s.ratingsDone >= data.competencies.length, s.reviewDone].filter(Boolean).length : 0;
  const percent = Math.round((parts / 4) * 100);
  const stageIndex = s ? Math.max(0, STAGES.indexOf(s.stage)) : 0;

  return (
    <>
      <PageHeader icon={showOrg ? Building2 : showTeam ? Users : Target} title={showOrg ? 'PMS — Organisation' : showTeam ? 'Team Appraisals' : 'My Appraisal'} tone="var(--gn-violet)"
        subtitle={showOrg ? 'Open the cycle, track every employee, close appraisals and calibrate ratings with AI.'
          : data ? `${data.cycle.label} cycle · ${data.cycle.period}${showTeam ? ' · review your team with AI help' : ''}` : 'Your performance review, with AI to help you write it.'}
        actions={!showTeam && !showOrg && editable && <Button variant="contained" startIcon={<Send size={17} />} disabled={!data || submitting} onClick={() => setConfirmSubmit(true)}>
          {s?.stage === 'Submitted by Employee' ? 'Submit again' : 'Submit to manager'}
        </Button>}>
        {!showOrg && <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.2, alignItems: 'center' }}>
          <TextField select size="small" label="Appraisal cycle" value={data?.cycle.month ?? ''} onChange={(e) => changeCycle({ cycle: e.target.value })} sx={{ minWidth: 180 }}
            slotProps={{ inputLabel: { shrink: true } }}>
            {CYCLE_MONTHS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Assessment year" value={data?.cycle.year ?? ''} onChange={(e) => changeCycle({ year: Number(e.target.value) })} sx={{ minWidth: 160 }}
            slotProps={{ inputLabel: { shrink: true } }}>
            {(data?.years ?? []).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
          </TextField>
          {loading && <CircularProgress size={22} />}
        </Box>}
      </PageHeader>

      {(hasTeam || isHr) && (
        <Tabs value={view} onChange={(_, v) => setView(v)} sx={{ mb: 2, '& .MuiTab-root': { fontWeight: 800, textTransform: 'none', fontSize: 15 } }}>
          {isHr && <Tab value="org" icon={<Building2 size={17} />} iconPosition="start" label="Organisation" />}
          <Tab value="me" icon={<Target size={17} />} iconPosition="start" label="My appraisal" />
          {hasTeam && <Tab value="team" icon={<Users size={17} />} iconPosition="start"
            label={<Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>My team {team && team.counts.pending > 0 && <Chip size="small" color="error" label={team.counts.pending} sx={{ height: 20, fontWeight: 800 }} />}</Box>} />}
        </Tabs>
      )}
      {showOrg ? <PmsHrView /> : showTeam ? <PmsTeamView key={`${q.cycle}-${q.year}`} team={team} query={q} onChanged={() => setTeamTick((t) => t + 1)} /> : <>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      {data && !data.aiConfigured && editable && <Alert severity="info" icon={<Sparkles size={18} />} sx={{ mb: 2 }}>AI writing help will appear here once the admin switches it on.</Alert>}
      {data && !editable && <Alert severity="warning" sx={{ mb: 2 }}>Your manager has reviewed this appraisal, so it is read-only now.</Alert>}

      {!data || !s ? (loading ? <Typography sx={{ color: 'var(--gn-text-3)' }}>Loading your appraisal…</Typography> : null) : (
        <Box sx={{ display: 'grid', gap: 2.2 }}>
          {/* Summary */}
          <Box sx={{ ...card, display: 'grid', gap: 2.4, gridTemplateColumns: { xs: '1fr', md: 'auto 1fr auto' }, alignItems: 'center', background: 'linear-gradient(120deg, rgba(91,61,245,.08), rgba(10,138,163,.08))' }}>
            <Box sx={{ display: 'flex', gap: 1.6, alignItems: 'center' }}>
              <Box sx={{ width: 58, height: 58, borderRadius: '18px', display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 800, fontSize: 21, background: 'linear-gradient(135deg,#5b3df5,#0a8aa3)' }}>
                {initials(data.profile.name)}
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: 18 }}>{data.profile.name}</Typography>
                <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{data.profile.designation || '—'} · {data.profile.employeeId}</Typography>
                <Typography sx={{ mt: 0.3, fontSize: 13, display: 'flex', gap: 0.6, alignItems: 'center' }}><UserRound size={14} /> Manager: <b>{data.profile.reportingManager || 'Not set'}</b></Typography>
              </Box>
            </Box>
            <Stepper index={stageIndex} />
            <Box sx={{ position: 'relative', width: 92, height: 92, justifySelf: 'center' }}>
              <CircularProgress variant="determinate" value={100} size={92} thickness={5} sx={{ color: 'rgba(91,61,245,.12)', position: 'absolute' }} />
              <CircularProgress variant="determinate" value={percent} size={92} thickness={5} sx={{ color: percent === 100 ? '#10b981' : '#5b3df5', position: 'absolute' }} />
              <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
                <Box><Typography sx={{ fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{percent}%</Typography><Typography sx={{ fontSize: 10.5, color: 'var(--gn-text-3)' }}>complete</Typography></Box>
              </Box>
            </Box>
          </Box>

          {/* Step 1: project evaluation */}
          <Section icon={BriefcaseBusiness} tone="#5b3df5" step={1} title="Project evaluation" done={s.monthsDone > 0} meta={`${s.monthsDone} of 12 months filled`}
            hint={ai ? 'Tip: open a month and press “Draft from my DSRs” — AI writes it from your daily status reports.' : undefined}>
            <Box sx={{ display: 'grid', gap: 1.4, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(3,1fr)', xl: 'repeat(4,1fr)' } }}>
              {data.cycle.months.map((month) => {
                const projects = data.evaluations[month] ?? [];
                return (
                  <Box key={month} sx={{ p: 1.8, borderRadius: '16px', border: '1px solid', borderColor: projects.length ? 'rgba(91,61,245,.35)' : 'var(--gn-border)', bgcolor: projects.length ? 'rgba(91,61,245,.04)' : 'transparent', display: 'flex', flexDirection: 'column', gap: 1, minHeight: 128, transition: 'all .2s', '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 14px 26px -20px #5b3df5' } }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Typography sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 0.7 }}><CalendarRange size={15} /> {month}</Typography>
                      {editable && <Button size="small" startIcon={<Pencil size={14} />} onClick={() => setEditMonth(month)}>{projects.length ? 'Edit' : 'Add'}</Button>}
                    </Box>
                    {projects.length === 0 ? <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>Not filled yet</Typography> : projects.map((p, i) => (
                      <Tooltip key={i} title={<span style={{ whiteSpace: 'pre-line' }}>{p.achievements}</span>}>
                        <Box>
                          <Box sx={{ display: 'flex', gap: 0.8, alignItems: 'center' }}>
                            <Typography noWrap sx={{ fontWeight: 700, fontSize: 13.5, flex: 1 }}>{p.projectName || 'Untitled project'}</Typography>
                            {p.billing && <Chip size="small" label={p.billing === 'Yes' ? 'Billable' : 'Non-billable'} sx={{ height: 20, fontSize: 11, bgcolor: p.billing === 'Yes' ? 'rgba(16,185,129,.14)' : 'rgba(100,116,139,.14)', color: p.billing === 'Yes' ? '#047857' : '#475569' }} />}
                          </Box>
                          {p.customerName && <Typography noWrap sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{p.customerName}</Typography>}
                        </Box>
                      </Tooltip>
                    ))}
                  </Box>
                );
              })}
            </Box>
          </Section>

          {/* Step 2: goals */}
          <Section icon={Flag} tone="#0a8aa3" step={2} title="Goal settings" done={s.goalsDone >= 6} meta={`${s.goalsDone} of 6 goals`}
            action={editable && <Button variant="outlined" size="small" startIcon={<Pencil size={14} />} onClick={() => setEditGoals(true)}>Edit goals</Button>}
            hint={ai ? 'AI can suggest goals from your role and this year’s work, and make each one SMART.' : undefined}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
              <GoalList title="Personal" goals={data.goals.personal} tone="#5b3df5" />
              <GoalList title="Organisation" goals={data.goals.organization} tone="#0a8aa3" />
            </Box>
          </Section>

          {/* Step 3: self-assessment */}
          <Section icon={Star} tone="#f59e0b" step={3} title="Self-assessment" done={s.ratingsDone >= data.competencies.length && s.reviewDone}
            meta={`${s.ratingsDone} of ${data.competencies.length} rated${data.rating?.selfRating ? ` · average ${data.rating.selfRating}/10` : ''}`}
            action={editable && <Button variant="outlined" size="small" startIcon={<Pencil size={14} />} onClick={() => setEditRating(true)}>Edit self-assessment</Button>}
            hint={ai ? 'AI can draft your self-review and suggest ratings, with the evidence for each.' : undefined}>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
              <Box sx={{ display: 'grid', gap: 0.6 }}>
                {data.competencies.map((c) => (
                  <Box key={c} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                    <Typography sx={{ fontSize: 14 }}>{COMPETENCY_LABEL[c] ?? c}</Typography>
                    <Box sx={{ width: 150 }}><ScoreBadge value={data.rating?.ratings[c] ?? 0} /></Box>
                  </Box>
                ))}
              </Box>
              <Box sx={{ p: 1.8, borderRadius: '16px', border: '1px dashed var(--gn-border-strong)', whiteSpace: 'pre-line', fontSize: 14, color: data.rating?.selfReview ? 'inherit' : 'var(--gn-text-3)' }}>
                {data.rating?.selfReview || 'Your self-review will appear here.'}
              </Box>
            </Box>
            {(data.rating?.managerRating || data.rating?.feedback) && (
              <Alert severity="success" sx={{ mt: 2 }}>
                Manager rating: <b>{data.rating?.managerRating ?? '—'}/10</b>{data.rating?.finalRating ? <> · Final rating: <b>{data.rating.finalRating}</b></> : null}
                {data.rating?.feedback && <Box sx={{ mt: 0.5 }}>{data.rating.feedback}</Box>}
              </Alert>
            )}
          </Section>
        </Box>
      )}

      </>}

      {data && <>
        <MonthDialog open={!!editMonth} month={editMonth ?? ''} projects={editMonth ? data.evaluations[editMonth] ?? [] : []} ai={ai}
          onClose={() => setEditMonth(null)} onSave={async (projects) => setData(await pmsApi.saveMonth(q, editMonth ?? '', projects))} />
        <GoalsDialog open={editGoals} personal={data.goals.personal} organization={data.goals.organization} timelines={data.timelines} ai={ai} query={q}
          onClose={() => setEditGoals(false)} onSave={async (p, o) => setData(await pmsApi.saveGoals(q, p, o))} />
        <RatingDialog open={editRating} competencies={data.competencies} ratings={data.rating?.ratings ?? {}} review={data.rating?.selfReview ?? ''} ai={ai} query={q}
          onClose={() => setEditRating(false)} onSave={async (r, v) => setData(await pmsApi.saveRating(q, r, v))} />
      </>}

      <Dialog open={confirmSubmit} onClose={() => !submitting && setConfirmSubmit(false)} maxWidth="xs" fullWidth>
        <Box sx={{ p: 3, display: 'grid', gap: 1.5 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 18 }}>Submit to {data?.profile.reportingManager || 'your manager'}?</Typography>
          <Typography sx={{ color: 'var(--gn-text-2)', fontSize: 14 }}>Your project evaluation, goals and self-assessment for the {data?.cycle.label} cycle go to your manager. You can keep editing until your manager reviews it.</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
            <Button onClick={() => setConfirmSubmit(false)} disabled={submitting}>Cancel</Button>
            <Button variant="contained" onClick={submit} disabled={submitting} startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <Send size={16} />}>Submit</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
}

function Stepper({ index }: { index: number }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, minWidth: 0 }}>
      {STAGES.map((stage, i) => {
        const done = i < index;
        const current = i === index;
        return (
          <Box key={stage} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative' }}>
            {i > 0 && <Box sx={{ position: 'absolute', top: 15, right: '50%', width: '100%', height: 3, borderRadius: 3, bgcolor: i <= index ? '#5b3df5' : 'var(--gn-border)' }} />}
            <Box sx={{ position: 'relative', width: 32, height: 32, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 13,
              color: done || current ? '#fff' : 'var(--gn-text-3)', bgcolor: done ? '#10b981' : current ? '#5b3df5' : 'var(--gn-surface-2)', border: '2px solid', borderColor: done ? '#10b981' : current ? '#5b3df5' : 'var(--gn-border)' }}>
              {done ? <Check size={16} /> : i + 1}
            </Box>
            <Typography sx={{ mt: 0.6, fontSize: 12, fontWeight: current ? 800 : 600, color: current ? '#5b3df5' : 'var(--gn-text-3)', lineHeight: 1.2 }}>{stage === 'Draft' ? 'Your draft' : stage}</Typography>
          </Box>
        );
      })}
    </Box>
  );
}

function Section({ icon: Icon, tone, step, title, meta, done, action, hint, children }: {
  icon: LucideIcon; tone: string; step: number; title: string; meta: string; done: boolean; action?: ReactNode; hint?: string; children: ReactNode;
}) {
  return (
    <Box sx={card}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, flexWrap: 'wrap', mb: hint ? 1 : 2 }}>
        <Box sx={{ width: 42, height: 42, borderRadius: '13px', display: 'grid', placeItems: 'center', color: '#fff', background: `linear-gradient(135deg, ${tone}, color-mix(in srgb, ${tone} 55%, #0d1022))` }}><Icon size={20} /></Box>
        <Box sx={{ flex: 1, minWidth: 180 }}>
          <Typography sx={{ fontSize: 11, fontWeight: 800, letterSpacing: '.12em', color: tone }}>STEP {step}</Typography>
          <Typography sx={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}>{title}</Typography>
        </Box>
        <Chip size="small" icon={done ? <Check size={14} /> : undefined} label={meta}
          sx={{ fontWeight: 700, bgcolor: done ? 'rgba(16,185,129,.14)' : 'var(--gn-surface-2)', color: done ? '#047857' : 'var(--gn-text-2)' }} />
        {action}
      </Box>
      {hint && <Typography sx={{ mb: 2, fontSize: 13, color: '#5b3df5', display: 'flex', gap: 0.7, alignItems: 'center' }}><Sparkles size={14} /> {hint}</Typography>}
      {children}
    </Box>
  );
}

function GoalList({ title, goals, tone }: { title: string; goals: Goal[]; tone: string }) {
  return (
    <Box sx={{ display: 'grid', gap: 1 }}>
      <Typography sx={{ fontWeight: 800, color: tone }}>{title} goals</Typography>
      {goals.map((g, i) => (
        <Box key={i} sx={{ display: 'flex', gap: 1.2, p: 1.4, borderRadius: '14px', border: '1px solid var(--gn-border)', borderLeft: `4px solid ${tone}` }}>
          <Typography sx={{ fontWeight: 800, color: tone }}>{i + 1}</Typography>
          <Typography sx={{ flex: 1, minWidth: 0, fontSize: 14, whiteSpace: 'pre-line', color: g.description ? 'inherit' : 'var(--gn-text-3)' }}>{g.description || 'Not set yet'}</Typography>
          {g.timeline && <Chip size="small" label={g.timeline} sx={{ height: 22, fontSize: 11.5 }} />}
        </Box>
      ))}
    </Box>
  );
}
