import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, MenuItem, Tab, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import {
  BadgeCheck, CalendarClock, CalendarPlus, Check, ClipboardCheck, Download, Eye, FileSpreadsheet, FileText, Mail, RefreshCw, Sparkles, Trash2,
  UploadCloud, UserCheck, UserX, Users, X,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { panelSx } from '../../components/ui/smartKit';
import { RESULT_LABEL, STATUS_LABEL, recruitmentApi, type Candidate, type Interview, type Job, type RecruitConfig } from './aiRecruitmentApi';
import { CandidateDialog, InviteDialog, ResultDialog, ScheduleDialog, ScoreBar } from './RecruitmentDialogs';

const IN_INTERVIEWS = ['SHORTLISTED', 'INTERVIEWING', 'SELECTED', 'NOT_SELECTED'];
const ACCEPT = '.pdf,.docx,.txt';
const BATCH = 10;

const pendingRound = (c: Candidate) => c.interviews.find((i) => i.result === 'PENDING');
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function AiRecruitmentPage() {
  const [config, setConfig] = useState<RecruitConfig | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState<number | ''>('');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [detail, setDetail] = useState<Candidate | null>(null);
  const [scheduleFor, setScheduleFor] = useState<{ candidate: Candidate; interview?: Interview } | null>(null);
  const [inviteFor, setInviteFor] = useState<{ candidate: Candidate; interview: Interview } | null>(null);
  const [resultFor, setResultFor] = useState<{ candidate: Candidate; interview: Interview } | null>(null);

  const job = jobs.find((j) => j.id === jobId);

  const loadCandidates = useCallback(async (id: number | '') => {
    if (id === '') { setCandidates([]); return; }
    setCandidates(await recruitmentApi.candidates(id));
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [cfg, list] = await Promise.all([recruitmentApi.config(), recruitmentApi.jobs()]);
        setConfig(cfg); setJobs(list);
        const saved = Number(localStorage.getItem('gn-ai-recruit-job'));
        const first = list.find((j) => j.id === saved) ?? list[0];
        if (first) { setJobId(first.id); await loadCandidates(first.id); }
      } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load recruitment.'); } finally { setLoading(false); }
    })();
  }, [loadCandidates]);

  // While the AI is still reading resumes, refresh every few seconds.
  const screening = candidates.filter((c) => c.aiStatus === 'PENDING' || c.aiStatus === 'RUNNING').length;
  useEffect(() => {
    if (!screening || jobId === '') return;
    const timer = window.setInterval(() => { void loadCandidates(jobId).catch(() => undefined); }, 4000);
    return () => window.clearInterval(timer);
  }, [screening, jobId, loadCandidates]);

  const refreshJobs = () => recruitmentApi.jobs().then(setJobs).catch(() => undefined);
  const replace = (c: Candidate) => { setCandidates((list) => list.map((x) => (x.id === c.id ? c : x))); setDetail((d) => (d?.id === c.id ? c : d)); void refreshJobs(); };
  const reload = async () => { if (jobId !== '') await loadCandidates(jobId); void refreshJobs(); };
  const act = async (label: string, task: () => Promise<unknown>, done?: string) => {
    setBusy(label); setError(''); setNotice('');
    try { await task(); if (done) setNotice(done); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(''); }
  };

  const upload = async (files: File[]) => {
    if (jobId === '' || !files.length) return;
    await act('upload', async () => {
      const skipped: string[] = [];
      let added = 0;
      for (let i = 0; i < files.length; i += BATCH) {
        const result = await recruitmentApi.upload(jobId, files.slice(i, i + BATCH));
        for (const r of result) { if ('skipped' in r) skipped.push(...r.skipped); else added += 1; }
        await loadCandidates(jobId);
      }
      setNotice(`${added} resume${added === 1 ? '' : 's'} uploaded.${config?.aiConfigured ? ' The AI is screening them now; results appear here as they finish.' : ''}${skipped.length ? ` Skipped: ${skipped.join('; ')}` : ''}`);
      void refreshJobs();
    });
  };

  const acceptAll = () => act('accept', async () => {
    if (jobId === '') return;
    const r = await recruitmentApi.acceptAi(jobId);
    await reload();
    setNotice(`Done: ${r.shortlisted} shortlisted and ${r.rejected} rejected as the AI suggested. The screening Excel file is downloading.`);
    await recruitmentApi.exportScreening(jobId);
  });

  const toReview = candidates.filter((c) => c.status === 'NEW' && c.aiStatus === 'DONE').length;
  const interviewRows = useMemo(() => candidates.filter((c) => IN_INTERVIEWS.includes(c.status)), [candidates]);

  /* ---------------- Screening table ---------------- */
  const screeningColumns: Column<Candidate>[] = [
    { key: 'name', label: 'Candidate', value: (c) => `${c.name ?? ''} ${c.email ?? ''}`, render: (c) => <NameCell name={c.name || c.resumeFileName || 'Candidate'} sub={c.email || c.resumeFileName} /> },
    { key: 'score', label: 'AI match', value: (c) => c.aiScore ?? -1, render: (c) => {
      if (c.aiStatus === 'PENDING' || c.aiStatus === 'RUNNING') return <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, color: 'var(--gn-text-3)', fontSize: 13 }}><CircularProgress size={14} />Reading…</Box>;
      if (c.aiStatus === 'FAILED') return <Tooltip title={c.aiError ?? ''}><Chip size="small" color="warning" label="AI failed" /></Tooltip>;
      if (c.aiStatus === 'SKIPPED') return <Chip size="small" label="AI off" />;
      return <ScoreBar score={c.aiScore} />;
    } },
    { key: 'ai', label: 'AI suggests', value: (c) => c.aiRecommendation ?? '', render: (c) => (c.aiRecommendation
      ? <Chip size="small" variant="outlined" color={c.aiRecommendation === 'SHORTLIST' ? 'success' : 'error'} label={c.aiRecommendation === 'SHORTLIST' ? 'Shortlist' : 'Reject'} />
      : '—') },
    { key: 'exp', label: 'Experience', value: (c) => c.experienceYears ?? '', render: (c) => (c.experienceYears !== undefined && c.experienceYears !== null ? `${c.experienceYears} yrs` : '—') },
    { key: 'matched', label: 'Matched skills', value: (c) => c.matchedSkills.join(', '), render: (c) => (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, maxWidth: 280 }}>
        {c.matchedSkills.slice(0, 3).map((s) => <Chip key={s} size="small" label={s} sx={{ height: 22, fontSize: 11.5 }} />)}
        {c.matchedSkills.length > 3 && <Chip size="small" label={`+${c.matchedSkills.length - 3}`} sx={{ height: 22, fontSize: 11.5 }} />}
      </Box>) },
    { key: 'missing', label: 'Missing skills', value: (c) => c.missingSkills.join(', '), hidden: true },
    { key: 'summary', label: 'AI summary', value: (c) => c.aiSummary ?? '', hidden: true, long: true },
    { key: 'status', label: 'Status', value: (c) => STATUS_LABEL[c.status], render: (c) => <StatusChip label={STATUS_LABEL[c.status]} /> },
    { key: 'company', label: 'Current company', value: (c) => c.currentCompany ?? '', hidden: true },
    { key: 'uploaded', label: 'Uploaded', value: (c) => c.createdAt ?? '', hidden: true },
  ];

  const screeningActions = (c: Candidate) => {
    const open = ['NEW', 'SHORTLISTED', 'REJECTED'].includes(c.status);
    return (
      <Box sx={{ display: 'flex', gap: 0.3, justifyContent: 'flex-end' }}>
        <Tooltip title="View AI details"><IconButton size="small" onClick={() => setDetail(c)}><Eye size={16} /></IconButton></Tooltip>
        {open && c.status !== 'SHORTLISTED' && <Tooltip title="Shortlist"><IconButton size="small" color="success" disabled={!!busy} onClick={() => act('decide', async () => (await recruitmentApi.decide([c.id], 'SHORTLISTED')).forEach(replace))}><Check size={16} /></IconButton></Tooltip>}
        {open && c.status !== 'REJECTED' && <Tooltip title="Reject"><IconButton size="small" color="error" disabled={!!busy} onClick={() => act('decide', async () => (await recruitmentApi.decide([c.id], 'REJECTED')).forEach(replace))}><X size={16} /></IconButton></Tooltip>}
        {config?.aiConfigured && (c.aiStatus === 'FAILED' || c.aiStatus === 'SKIPPED') && <Tooltip title="Screen again with AI"><IconButton size="small" onClick={() => act('rescreen', async () => replace(await recruitmentApi.rescreen(c.id)))}><RefreshCw size={16} /></IconButton></Tooltip>}
        <Tooltip title="Open resume"><IconButton size="small" component="a" href={recruitmentApi.resumeUrl(c.id)} target="_blank" rel="noreferrer"><FileText size={16} /></IconButton></Tooltip>
        {open && <Tooltip title="Delete"><IconButton size="small" onClick={() => { if (window.confirm(`Delete ${c.name || 'this candidate'} and their resume?`)) void act('delete', async () => { await recruitmentApi.remove(c.id); setCandidates((l) => l.filter((x) => x.id !== c.id)); void refreshJobs(); }); }}><Trash2 size={16} /></IconButton></Tooltip>}
      </Box>
    );
  };

  /* ---------------- Interviews table ---------------- */
  const interviewColumns: Column<Candidate>[] = [
    { key: 'name', label: 'Candidate', value: (c) => `${c.name ?? ''} ${c.email ?? ''}`, render: (c) => <NameCell name={c.name || 'Candidate'} sub={c.email || 'No email: open details to add one'} /> },
    { key: 'score', label: 'AI match', value: (c) => c.aiScore ?? -1, render: (c) => <ScoreBar score={c.aiScore} /> },
    { key: 'rounds', label: 'Rounds', value: (c) => c.interviews.map((i) => `${i.roundName}: ${RESULT_LABEL[i.result]}`).join('; '), render: (c) => (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, maxWidth: 340 }}>
        {c.interviews.length === 0 && <Box component="span" sx={{ color: 'var(--gn-text-3)', fontSize: 13 }}>Not scheduled yet</Box>}
        {c.interviews.map((i) => (
          <Tooltip key={i.id} title={`${when(i.scheduledAt)} · ${i.mode}${i.interviewer ? ` · ${i.interviewer}` : ''}${i.feedback ? ` · ${i.feedback}` : ''}`}>
            <Chip size="small" sx={{ height: 22, fontSize: 11.5 }} label={`R${i.roundNo} ${RESULT_LABEL[i.result]}`}
              color={i.result === 'SELECTED' || i.result === 'CLEARED' ? 'success' : i.result === 'REJECTED' ? 'error' : i.result === 'NO_SHOW' ? 'warning' : 'default'} />
          </Tooltip>
        ))}
      </Box>) },
    { key: 'next', label: 'Upcoming', value: (c) => pendingRound(c)?.scheduledAt ?? '', render: (c) => {
      const p = pendingRound(c);
      return p ? <Box><Box sx={{ fontWeight: 700, fontSize: 13 }}>{when(p.scheduledAt)}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{p.roundName} · {p.invitesSent ? `invite sent ×${p.invitesSent}` : 'invite not sent'}</Box></Box> : '—';
    } },
    { key: 'emails', label: 'Emails sent', value: (c) => c.emailsSent, align: 'center' },
    { key: 'status', label: 'Status', value: (c) => STATUS_LABEL[c.status], render: (c) => <StatusChip label={STATUS_LABEL[c.status]} /> },
  ];

  const interviewActions = (c: Candidate) => {
    const p = pendingRound(c);
    const canSchedule = !p && ['SHORTLISTED', 'INTERVIEWING'].includes(c.status);
    return (
      <Box sx={{ display: 'flex', gap: 0.6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {canSchedule && <Button size="small" variant="contained" startIcon={<CalendarPlus size={15} />} onClick={() => setScheduleFor({ candidate: c })}>Schedule {c.interviews.length ? 'next round' : 'interview'}</Button>}
        {p && <Button size="small" variant={p.invitesSent ? 'outlined' : 'contained'} startIcon={<Mail size={15} />} onClick={() => setInviteFor({ candidate: c, interview: p })}>{p.invitesSent ? 'Resend invite' : 'Send invite'}</Button>}
        {p && <Button size="small" variant="outlined" startIcon={<ClipboardCheck size={15} />} onClick={() => setResultFor({ candidate: c, interview: p })}>Result</Button>}
        {p && <Tooltip title="Reschedule"><IconButton size="small" onClick={() => setScheduleFor({ candidate: c, interview: p })}><CalendarClock size={16} /></IconButton></Tooltip>}
        <Tooltip title="Details"><IconButton size="small" onClick={() => setDetail(c)}><Eye size={16} /></IconButton></Tooltip>
      </Box>
    );
  };

  /* ---------------- Reports numbers ---------------- */
  const rounds = useMemo(() => {
    const map = new Map<number, { name: string; held: number; cleared: number; selected: number; rejected: number; pending: number }>();
    for (const c of candidates) for (const i of c.interviews) {
      const r = map.get(i.roundNo) ?? { name: i.roundName, held: 0, cleared: 0, selected: 0, rejected: 0, pending: 0 };
      if (i.result === 'PENDING') r.pending += 1; else if (i.result !== 'NO_SHOW') r.held += 1;
      if (i.result === 'CLEARED') r.cleared += 1;
      if (i.result === 'SELECTED') r.selected += 1;
      if (i.result === 'REJECTED') r.rejected += 1;
      map.set(i.roundNo, r);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [candidates]);
  const count = (s: string) => candidates.filter((c) => c.status === s).length;

  return (
    <>
      <PageHeader icon={Sparkles} title="AI Recruitment" tone="var(--gn-violet)"
        subtitle="Upload resumes, let AI match them to the position, confirm, schedule interviews and send AI-written invitations."
        actions={(
          <TextField select size="small" value={jobId} label="Position" sx={{ minWidth: 260, bgcolor: '#fff', borderRadius: '12px' }}
            onChange={(e) => { const id = Number(e.target.value); setJobId(id); localStorage.setItem('gn-ai-recruit-job', String(id)); void act('load', () => loadCandidates(id)); }}>
            {jobs.map((j) => <MenuItem key={j.id} value={j.id}>{j.role}{j.location ? ` · ${j.location}` : ''}{j.counts.total ? ` (${j.counts.total})` : ''}</MenuItem>)}
          </TextField>
        )} />

      <Box sx={{ display: 'grid', gap: 2 }}>
        {config && !config.aiConfigured && <Alert severity="info">AI screening is not switched on yet: the server needs its Anthropic API key (ANTHROPIC_API_KEY). Until then, resumes are stored and HR can shortlist or reject them manually.</Alert>}
        {config && !config.senders.length && <Alert severity="info">No company mailbox is set up for sending yet, so invitations cannot be emailed. The admin adds the mailbox passwords on the server.</Alert>}
        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
        {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}

        {!loading && jobs.length === 0 && (
          <Box sx={{ ...panelSx, textAlign: 'center', py: 5 }}>
            <Typography sx={{ fontWeight: 800, fontSize: 18 }}>Create a position first</Typography>
            <Typography sx={{ color: 'var(--gn-text-3)', mt: 0.5 }}>The AI matches resumes against a position's skills, experience and location.</Typography>
            <Button component={RouterLink} to="/job-opportunity" variant="contained" sx={{ mt: 2 }}>Add a position</Button>
          </Box>
        )}

        {job && (
          <Box sx={{ ...panelSx, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.4fr 1fr' }, gap: 2 }}>
            <Box>
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--gn-text-3)' }}>What the AI matches against</Typography>
              <Typography sx={{ fontWeight: 800, fontSize: 18, mt: 0.4 }}>{job.role}</Typography>
              <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-2)', mt: 0.4 }}>
                <b>Skills:</b> {job.skills || '—'} · <b>Experience:</b> {job.yoe || '—'} · <b>Location:</b> {job.location || '—'}
              </Typography>
              <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)', mt: 0.6 }}>
                Resumes scoring {config?.shortlistScore ?? 60}+ are suggested for shortlisting. HR confirms every decision. <RouterLink to="/job-opportunity">Edit positions</RouterLink>
              </Typography>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }}>
              {[['To review', count('NEW'), 'var(--gn-warning)'], ['Shortlisted', count('SHORTLISTED') + count('INTERVIEWING'), 'var(--gn-primary)'], ['Selected', count('SELECTED'), 'var(--gn-success)']].map(([label, value, color]) => (
                <Box key={label as string} sx={{ p: 1.4, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)', textAlign: 'center' }}>
                  <Typography sx={{ fontSize: 24, fontWeight: 900, color: color as string }}>{value as number}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 700 }}>{label as string}</Typography>
                </Box>
              ))}
            </Box>
          </Box>
        )}

        {job && (
          <Box sx={panelSx}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: '1px solid var(--gn-border)' }}>
              <Tab icon={<Users size={16} />} iconPosition="start" label={`1. Screen resumes${toReview ? ` (${toReview} to review)` : ''}`} />
              <Tab icon={<CalendarPlus size={16} />} iconPosition="start" label={`2. Interviews (${interviewRows.length})`} />
              <Tab icon={<FileSpreadsheet size={16} />} iconPosition="start" label="3. Reports" />
            </Tabs>

            {tab === 0 && (
              <Box sx={{ display: 'grid', gap: 2 }}>
                <Box onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); void upload([...e.dataTransfer.files]); }}
                  onClick={() => fileInput.current?.click()}
                  sx={{ border: '2px dashed', borderColor: dragging ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: dragging ? 'var(--gn-primary-soft)' : 'var(--gn-surface-2)', borderRadius: '18px', p: 3, textAlign: 'center', cursor: 'pointer', transition: 'all .15s' }}>
                  {busy === 'upload' ? <CircularProgress size={28} /> : <UploadCloud size={30} color="var(--gn-primary)" />}
                  <Typography sx={{ fontWeight: 800, mt: 1 }}>{busy === 'upload' ? 'Uploading…' : 'Drop resumes here or click to choose'}</Typography>
                  <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>PDF or Word (.docx), up to 5 MB each. You can select many at once.</Typography>
                  <input ref={fileInput} hidden type="file" multiple accept={ACCEPT} onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ''; }} />
                </Box>
                {screening > 0 && <Alert severity="info" icon={<CircularProgress size={18} />}>AI is reading {screening} resume{screening === 1 ? '' : 's'}… this page updates by itself.</Alert>}
                <DataTable rows={candidates} columns={screeningColumns} getKey={(c) => String(c.id)} loading={loading || busy === 'load'}
                  rowActions={screeningActions} exportName="candidates" searchPlaceholder="Search name, email or skill…"
                  emptyTitle="No resumes yet" emptyHint="Upload resumes above; the AI scores each one against this position."
                  filters={[{ key: 'status', label: 'Status', value: (c) => STATUS_LABEL[c.status] }, { key: 'ai', label: 'AI suggests', value: (c) => (c.aiRecommendation === 'SHORTLIST' ? 'Shortlist' : c.aiRecommendation === 'REJECT' ? 'Reject' : 'Not screened') }]}
                  stats={[
                    { label: 'Uploaded', icon: Users, tone: 'var(--gn-primary)' },
                    { label: 'To review', icon: Eye, tone: 'var(--gn-warning)', match: (c) => c.status === 'NEW' },
                    { label: 'Shortlisted', icon: UserCheck, tone: 'var(--gn-success)', match: (c) => c.status !== 'NEW' && c.status !== 'REJECTED' },
                    { label: 'Rejected', icon: UserX, tone: 'var(--gn-danger)', match: (c) => c.status === 'REJECTED' },
                  ]}
                  toolbarExtra={(
                    <Box sx={{ display: 'flex', gap: 1 }}>
                      <Tooltip title="Shortlist or reject every screened candidate exactly as the AI suggested, then download the Excel file">
                        <span><Button variant="contained" startIcon={busy === 'accept' ? <CircularProgress size={15} /> : <BadgeCheck size={16} />} disabled={!toReview || !!busy} onClick={acceptAll}>Accept AI suggestions ({toReview})</Button></span>
                      </Tooltip>
                      <Button variant="outlined" startIcon={<Download size={16} />} onClick={() => act('export', () => recruitmentApi.exportScreening(jobId || undefined))}>Excel</Button>
                    </Box>
                  )} />
              </Box>
            )}

            {tab === 1 && (
              <DataTable rows={interviewRows} columns={interviewColumns} getKey={(c) => String(c.id)} rowActions={interviewActions} exportName="interviews"
                emptyTitle="No shortlisted candidates yet" emptyHint="Shortlist candidates in step 1; they appear here for interview scheduling."
                filters={[{ key: 'status', label: 'Status', value: (c) => STATUS_LABEL[c.status] }]}
                stats={[
                  { label: 'Shortlisted', icon: Users, tone: 'var(--gn-primary)' },
                  { label: 'Interviewing', icon: CalendarClock, tone: 'var(--gn-violet)', match: (c) => c.status === 'INTERVIEWING' },
                  { label: 'Selected', icon: UserCheck, tone: 'var(--gn-success)', match: (c) => c.status === 'SELECTED' },
                  { label: 'Not selected', icon: UserX, tone: 'var(--gn-danger)', match: (c) => c.status === 'NOT_SELECTED' },
                ]}
                toolbarExtra={<Button variant="outlined" startIcon={<Download size={16} />} onClick={() => act('export', () => recruitmentApi.exportInterviews(jobId || undefined))}>Excel report</Button>} />
            )}

            {tab === 2 && (
              <Box sx={{ display: 'grid', gap: 2 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                  {[
                    { title: 'Screening results', text: 'Shortlisted, rejected and still-to-review candidates on separate sheets, with AI score, matched and missing skills, AI summary and who decided.', run: () => recruitmentApi.exportScreening(jobId || undefined) },
                    { title: 'Interview report', text: 'Per-round summary (held, cleared, selected, rejected, no-show), per-candidate rounds and invites sent, the full interview log and every email sent.', run: () => recruitmentApi.exportInterviews(jobId || undefined) },
                  ].map((r) => (
                    <Box key={r.title} sx={{ p: 2.2, borderRadius: '18px', border: '1px solid var(--gn-border)', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><FileSpreadsheet size={20} color="var(--gn-success)" /><Typography sx={{ fontWeight: 800 }}>{r.title}</Typography></Box>
                      <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-2)', flex: 1 }}>{r.text}</Typography>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button variant="contained" startIcon={<Download size={16} />} onClick={() => act('export', r.run)}>This position</Button>
                        <Button variant="outlined" onClick={() => act('export', r.title.startsWith('Screening') ? () => recruitmentApi.exportScreening() : () => recruitmentApi.exportInterviews())}>All positions</Button>
                      </Box>
                    </Box>
                  ))}
                </Box>
                <Box>
                  <Typography sx={{ fontWeight: 800, mb: 1 }}>Rounds for {job.role}</Typography>
                  {rounds.length === 0 ? <Typography sx={{ color: 'var(--gn-text-3)' }}>No interviews scheduled yet.</Typography> : (
                    <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, '& th, & td': { textAlign: 'left', p: 1, borderBottom: '1px solid var(--gn-border)' }, '& th': { color: 'var(--gn-text-3)', fontSize: 12, textTransform: 'uppercase' } }}>
                      <thead><tr><th>Round</th><th>Held</th><th>Cleared</th><th>Selected</th><th>Rejected</th><th>Result pending</th></tr></thead>
                      <tbody>{rounds.map(([no, r]) => <tr key={no}><td><b>R{no}</b> {r.name}</td><td>{r.held}</td><td>{r.cleared}</td><td>{r.selected}</td><td>{r.rejected}</td><td>{r.pending}</td></tr>)}</tbody>
                    </Box>
                  )}
                </Box>
              </Box>
            )}
          </Box>
        )}
      </Box>

      <CandidateDialog candidate={detail} onClose={() => setDetail(null)} onChanged={replace} />
      <ScheduleDialog target={scheduleFor} onClose={() => setScheduleFor(null)} onSaved={async (i) => {
        const c = scheduleFor?.candidate; setScheduleFor(null); await reload();
        if (c && config?.senders.length) setInviteFor({ candidate: { ...c, interviews: [...c.interviews.filter((x) => x.id !== i.id), i] }, interview: i });
        setNotice('Interview saved. Review and send the invitation.');
      }} />
      <InviteDialog target={inviteFor} config={config} onClose={() => setInviteFor(null)} onSent={async () => { const name = inviteFor?.candidate.name; setInviteFor(null); await reload(); setNotice(`Invitation sent to ${name}.`); }} />
      <ResultDialog target={resultFor} onClose={() => setResultFor(null)} onSaved={async (i) => { setResultFor(null); await reload(); setNotice(`Result saved: ${RESULT_LABEL[i.result]}.`); }} />
    </>
  );
}
