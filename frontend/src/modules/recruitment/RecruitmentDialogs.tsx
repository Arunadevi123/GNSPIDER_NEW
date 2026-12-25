import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, IconButton, MenuItem, TextField, Typography } from '@mui/material';
import { CalendarPlus, Check, ClipboardCheck, Mail, Sparkles, UserRound, X } from 'lucide-react';
import FormDialog from '../../components/ui/FormDialog';
import StatusChip from '../../components/ui/StatusChip';
import {
  RESULT_LABEL, STATUS_LABEL, recruitmentApi, type Candidate, type EmailLog, type Interview, type InterviewInput, type RecruitConfig, type RoundResult,
} from './aiRecruitmentApi';

const ROUND_NAMES = ['Technical Round 1', 'Technical Round 2', 'Managerial Round', 'HR Round', 'Client Round'];
const MODES = ['Online', 'In person', 'Phone'];

export function ScoreBar({ score }: { score?: number }) {
  if (score === undefined || score === null) return <Box component="span" sx={{ color: 'var(--gn-text-3)' }}>—</Box>;
  const color = score >= 75 ? 'var(--gn-success)' : score >= 60 ? 'var(--gn-primary)' : score >= 40 ? 'var(--gn-warning)' : 'var(--gn-danger)';
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 110 }}>
      <Box sx={{ flex: 1, height: 7, borderRadius: 9, bgcolor: 'var(--gn-surface-2)', overflow: 'hidden' }}>
        <Box sx={{ width: `${score}%`, height: '100%', bgcolor: color, borderRadius: 9 }} />
      </Box>
      <Box component="span" sx={{ fontWeight: 800, fontFamily: 'ui-monospace, monospace', fontSize: 13, color, minWidth: 26, textAlign: 'right' }}>{score}</Box>
    </Box>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box sx={{ mt: 2 }}>
      <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--gn-text-3)', mb: 0.8 }}>{title}</Typography>
      {children}
    </Box>
  );
}

function Shell({ open, onClose, title, subtitle, icon, children, footer }: { open: boolean; onClose: () => void; title: string; subtitle?: string; icon: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
        <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: 'var(--gn-primary-strong)' }}>{icon}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 20, fontWeight: 800 }}>{title}</Typography>
          {subtitle && <Typography noWrap sx={{ fontSize: 13, opacity: 0.92 }}>{subtitle}</Typography>}
        </Box>
        <IconButton onClick={onClose} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)' }}><X size={18} /></IconButton>
      </Box>
      <Box sx={{ p: 2.6, maxHeight: '68vh', overflow: 'auto' }}>{children}</Box>
      {footer && <Box sx={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 1, px: 2.5, py: 2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>{footer}</Box>}
    </Dialog>
  );
}

/* ------------------------------ Candidate details ------------------------------ */

type CandidateProps = { candidate: Candidate | null; onClose: () => void; onChanged: (c: Candidate) => void };

export function CandidateDialog(props: CandidateProps) {
  return props.candidate ? <CandidateBody key={props.candidate.id} {...props} candidate={props.candidate} /> : null;
}

function CandidateBody({ candidate: c, onClose, onChanged }: CandidateProps & { candidate: Candidate }) {
  const [contact, setContact] = useState({ name: c.name ?? '', email: c.email ?? '', phone: c.phone ?? '' });
  const [note, setNote] = useState(c.decisionNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emails, setEmails] = useState<EmailLog[]>([]);

  useEffect(() => { recruitmentApi.emails(c.id).then(setEmails).catch(() => setEmails([])); }, [c.id, c.emailsSent]);

  const locked = ['INTERVIEWING', 'SELECTED', 'NOT_SELECTED'].includes(c.status);
  const run = async (task: () => Promise<Candidate | Candidate[]>) => {
    setBusy(true); setError('');
    try { const r = await task(); onChanged(Array.isArray(r) ? r[0] : r); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  };

  return (
    <Shell open onClose={onClose} title={c.name || 'Candidate'} subtitle={`${c.jobRole ?? ''} · ${c.resumeFileName ?? ''}`} icon={<UserRound size={21} />}
      footer={!locked && (
        <>
          {c.status !== 'NEW' && <Button variant="outlined" disabled={busy} onClick={() => run(() => recruitmentApi.decide([c.id], 'NEW'))}>Undo decision</Button>}
          <Button variant="outlined" color="error" disabled={busy} startIcon={<X size={16} />} onClick={() => run(() => recruitmentApi.decide([c.id], 'REJECTED', note))}>Reject</Button>
          <Button variant="contained" color="success" disabled={busy} startIcon={<Check size={16} />} onClick={() => run(() => recruitmentApi.decide([c.id], 'SHORTLISTED', note))}>Shortlist</Button>
        </>
      )}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
        <StatusChip label={STATUS_LABEL[c.status]} />
        {c.aiStatus === 'DONE' && <Chip size="small" icon={<Sparkles size={13} />} color={c.aiRecommendation === 'SHORTLIST' ? 'success' : 'error'} variant="outlined"
          label={`AI suggests: ${c.aiRecommendation === 'SHORTLIST' ? 'Shortlist' : 'Reject'} · score ${c.aiScore}`} />}
        {c.duplicateOf && <Chip size="small" color="warning" label={`Possible duplicate of candidate #${c.duplicateOf}`} />}
        {c.decidedBy && <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>Decided by {c.decidedBy} on {c.decidedAt}</Typography>}
      </Box>

      {c.aiStatus === 'FAILED' && <Alert severity="warning" sx={{ mt: 2 }}>AI could not screen this resume: {c.aiError}</Alert>}
      {c.aiSummary && (
        <Section title="AI summary">
          <Typography sx={{ lineHeight: 1.6 }}>{c.aiSummary}</Typography>
          {c.aiReasons.length > 0 && <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.4, color: 'var(--gn-text-2)', fontSize: 14 }}>{c.aiReasons.map((r) => <li key={r}>{r}</li>)}</Box>}
        </Section>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        <Section title="Matched skills">
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>{c.matchedSkills.length ? c.matchedSkills.map((s) => <Chip key={s} size="small" color="success" variant="outlined" label={s} />) : '—'}</Box>
        </Section>
        <Section title="Missing skills">
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>{c.missingSkills.length ? c.missingSkills.map((s) => <Chip key={s} size="small" color="error" variant="outlined" label={s} />) : '—'}</Box>
        </Section>
      </Box>
      <Section title="Profile">
        <Typography sx={{ fontSize: 14 }}>
          {c.experienceYears ?? '—'} yrs experience · {c.currentCompany || 'Company not given'} · {c.currentLocation || 'Location not given'}
        </Typography>
        {c.skills.length > 0 && <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)', mt: 0.5 }}>Skills: {c.skills.join(', ')}</Typography>}
      </Section>

      <Section title="Contact (used for interview emails)">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr auto' }, gap: 1.2, alignItems: 'center' }}>
          <TextField size="small" label="Name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
          <TextField size="small" label="Email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
          <TextField size="small" label="Phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
          <Button variant="outlined" disabled={busy} onClick={() => run(() => recruitmentApi.updateContact(c.id, contact))}>Save</Button>
        </Box>
      </Section>
      {!locked && (
        <Section title="HR note (optional, saved with your decision)">
          <TextField fullWidth size="small" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Strong in Angular, check notice period" />
        </Section>
      )}
      <Section title="Resume">
        <Button size="small" variant="text" href={recruitmentApi.resumeUrl(c.id)} target="_blank" rel="noreferrer">Open {c.resumeFileName}</Button>
      </Section>
      {emails.length > 0 && (
        <Section title={`Emails sent (${emails.length})`}>
          {emails.map((m) => (
            <Box key={m.id} sx={{ fontSize: 13, py: 0.6, borderBottom: '1px dashed var(--gn-border)' }}>
              <b>{m.sentAt}</b> · {m.subject} · from {m.fromName} &lt;{m.fromEmail}&gt; to {m.toEmail} · <Box component="span" sx={{ color: m.status === 'SENT' ? 'var(--gn-success)' : 'var(--gn-danger)', fontWeight: 800 }}>{m.status}</Box>
            </Box>
          ))}
        </Section>
      )}
    </Shell>
  );
}

/* ------------------------------ Schedule a round ------------------------------ */

const blankInput = (round: number): InterviewInput => ({
  roundName: ROUND_NAMES[Math.min(round - 1, ROUND_NAMES.length - 1)], scheduledAt: '', durationMinutes: 45, mode: 'Online', meetingLink: '', venue: '', interviewer: '',
});

type ScheduleTarget = { candidate: Candidate; interview?: Interview };
type ScheduleProps = { target: ScheduleTarget | null; onClose: () => void; onSaved: (i: Interview) => void };

export function ScheduleDialog(props: ScheduleProps) {
  return props.target ? <ScheduleBody key={`${props.target.candidate.id}-${props.target.interview?.id ?? 'new'}`} {...props} target={props.target} /> : null;
}

function ScheduleBody({ target, onClose, onSaved }: ScheduleProps & { target: ScheduleTarget }) {
  const i0 = target.interview;
  const [form, setForm] = useState<InterviewInput>(i0
    ? { roundName: i0.roundName, scheduledAt: i0.scheduledAt, durationMinutes: i0.durationMinutes, mode: i0.mode, meetingLink: i0.meetingLink ?? '', venue: i0.venue ?? '', interviewer: i0.interviewer ?? '' }
    : blankInput(target.candidate.interviews.length + 1));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: keyof InterviewInput, value: string | number) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <FormDialog open onClose={onClose} icon={CalendarPlus} submitLabel={busy ? 'Saving…' : target.interview ? 'Save changes' : 'Schedule'}
      title={target.interview ? 'Reschedule interview' : `Schedule round ${target.candidate.interviews.length + 1}`}
      subtitle={`${target.candidate.name} · ${target.candidate.jobRole ?? ''}`}
      onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError('');
        try {
          const saved = target.interview ? await recruitmentApi.reschedule(target.interview.id, form) : await recruitmentApi.schedule(target.candidate.id, form);
          onSaved(saved);
        } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save.'); } finally { setBusy(false); }
      }}>
      {error && <Alert severity="error" className="full">{error}</Alert>}
      <TextField select label="Round" value={ROUND_NAMES.includes(form.roundName) ? form.roundName : '__custom'} onChange={(e) => set('roundName', e.target.value === '__custom' ? '' : e.target.value)}>
        {ROUND_NAMES.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
        <MenuItem value="__custom">Other…</MenuItem>
      </TextField>
      {!ROUND_NAMES.includes(form.roundName)
        ? <TextField label="Round name" required value={form.roundName} onChange={(e) => set('roundName', e.target.value)} />
        : <TextField label="Interviewer(s)" value={form.interviewer} onChange={(e) => set('interviewer', e.target.value)} placeholder="e.g. Ravi K, Priya S" />}
      <TextField label="Date & time (IST)" type="datetime-local" required value={form.scheduledAt} onChange={(e) => set('scheduledAt', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField label="Duration (minutes)" type="number" required value={form.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value))} />
      <TextField select label="Mode" value={form.mode} onChange={(e) => set('mode', e.target.value)}>
        {MODES.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
      </TextField>
      {form.mode === 'Online'
        ? <TextField label="Meeting link" required value={form.meetingLink} onChange={(e) => set('meetingLink', e.target.value)} placeholder="Teams / Meet / Zoom link" />
        : <TextField label={form.mode === 'Phone' ? 'Phone note (optional)' : 'Venue'} required={form.mode !== 'Phone'} value={form.venue} onChange={(e) => set('venue', e.target.value)} />}
      {!ROUND_NAMES.includes(form.roundName) && <TextField className="full" label="Interviewer(s)" value={form.interviewer} onChange={(e) => set('interviewer', e.target.value)} />}
    </FormDialog>
  );
}

/* ------------------------------ AI-written invitation ------------------------------ */

type RoundTarget = { candidate: Candidate; interview: Interview };
type InviteProps = { target: RoundTarget | null; config: RecruitConfig | null; onClose: () => void; onSent: (i: Interview) => void };

export function InviteDialog(props: InviteProps) {
  return props.target ? <InviteBody key={props.target.interview.id} {...props} target={props.target} /> : null;
}

function InviteBody({ target, config, onClose, onSent }: InviteProps & { target: RoundTarget }) {
  const [from, setFrom] = useState(config?.defaultSender ?? '');
  const [to, setTo] = useState(target.candidate.email ?? '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [note, setNote] = useState('');
  const [drafting, setDrafting] = useState(Boolean(config?.aiConfigured));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const applyDraft = (d: { subject: string; body: string; to: string }) => { setSubject(d.subject); setBody(d.body); if (d.to) setTo(d.to); };
  const draft = async (extra?: string) => {
    setDrafting(true); setError('');
    try { applyDraft(await recruitmentApi.draftInvite(target.interview.id, extra)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to write the email.'); } finally { setDrafting(false); }
  };

  // The AI writes a first draft as soon as the dialog opens.
  useEffect(() => {
    if (!config?.aiConfigured) return;
    let live = true;
    recruitmentApi.draftInvite(target.interview.id)
      .then((d) => { if (live) applyDraft(d); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'Unable to write the email.'); })
      .finally(() => { if (live) setDrafting(false); });
    return () => { live = false; };
  }, [config?.aiConfigured, target.interview.id]);

  const noMailbox = !config?.senders.length;
  return (
    <Shell open onClose={onClose} icon={<Mail size={21} />} title="Interview invitation" subtitle={`${target.candidate.name} · ${target.interview.roundName}`}
      footer={(
        <>
          <Button variant="outlined" onClick={onClose}>Cancel</Button>
          <Button variant="contained" disabled={sending || drafting || noMailbox || !subject || !body || !to} startIcon={sending ? <CircularProgress size={16} /> : <Mail size={16} />}
            onClick={async () => {
              setSending(true); setError('');
              try { onSent(await recruitmentApi.sendInvite(target.interview.id, { from, to, subject, body })); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to send.'); } finally { setSending(false); }
            }}>
            {sending ? 'Sending…' : 'Send invitation'}
          </Button>
        </>
      )}>
      {noMailbox && <Alert severity="warning" sx={{ mb: 2 }}>No company mailbox is set up for sending yet. Ask the admin to add the mailbox passwords on the server.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.6 }}>
        <TextField select label="Send from" value={from} onChange={(e) => setFrom(e.target.value)} disabled={noMailbox}
          helperText={`Shown to the candidate as "${config?.me.name ?? ''}"`}>
          {(config?.senders ?? []).map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
        <TextField label="To (candidate)" value={to} onChange={(e) => setTo(e.target.value)} helperText="Taken from the resume. Correct it if needed." />
        <TextField sx={{ gridColumn: '1 / -1' }} label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <Box sx={{ gridColumn: '1 / -1', position: 'relative' }}>
          <TextField fullWidth multiline minRows={12} label="Message" value={body} onChange={(e) => setBody(e.target.value)} disabled={drafting} />
          {drafting && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: 'color-mix(in srgb, var(--gn-surface) 75%, transparent)', borderRadius: '12px' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><CircularProgress size={18} /><Typography sx={{ fontWeight: 700 }}>AI is writing the invitation…</Typography></Box>
            </Box>
          )}
        </Box>
        {config?.aiConfigured && (
          <Box sx={{ gridColumn: '1 / -1', display: 'flex', gap: 1, alignItems: 'center' }}>
            <TextField fullWidth size="small" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional instruction for the AI, e.g. mention parking is at Gate 2" />
            <Button variant="outlined" startIcon={<Sparkles size={16} />} disabled={drafting} onClick={() => draft(note)} sx={{ whiteSpace: 'nowrap' }}>Rewrite with AI</Button>
          </Box>
        )}
        <Typography sx={{ gridColumn: '1 / -1', fontSize: 12.5, color: 'var(--gn-text-3)' }}>
          A calendar invite (.ics) for the interview time is attached automatically. Review the AI text before sending; you can edit anything.
        </Typography>
      </Box>
    </Shell>
  );
}

/* ------------------------------ Record a round's result ------------------------------ */

type ResultProps = { target: RoundTarget | null; onClose: () => void; onSaved: (i: Interview) => void };

export function ResultDialog(props: ResultProps) {
  return props.target ? <ResultBody key={props.target.interview.id} {...props} target={props.target} /> : null;
}

function ResultBody({ target, onClose, onSaved }: ResultProps & { target: RoundTarget }) {
  const [result, setResult] = useState<RoundResult>('CLEARED');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  return (
    <FormDialog open onClose={onClose} icon={ClipboardCheck} title={`Result: ${target.interview.roundName}`} subtitle={target.candidate.name} submitLabel="Save result"
      onSubmit={async (e) => {
        e.preventDefault(); setError('');
        try { onSaved(await recruitmentApi.recordResult(target.interview.id, result, feedback)); } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save.'); }
      }}>
      {error && <Alert severity="error" className="full">{error}</Alert>}
      <TextField select className="full" label="Result" value={result} onChange={(e) => setResult(e.target.value as RoundResult)}
        helperText={result === 'CLEARED' ? 'Candidate moves on; schedule the next round next.' : result === 'SELECTED' ? 'Final selection: candidate is ready for the offer letter.' : result === 'REJECTED' ? 'Candidate is marked Not selected.' : 'Candidate did not attend; you can schedule again.'}>
        {(['CLEARED', 'SELECTED', 'REJECTED', 'NO_SHOW'] as RoundResult[]).map((r) => <MenuItem key={r} value={r}>{r === 'CLEARED' ? 'Cleared – go to next round' : r === 'SELECTED' ? 'Selected – final' : RESULT_LABEL[r]}</MenuItem>)}
      </TextField>
      <TextField className="full" multiline minRows={4} label="Feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Strengths, concerns, rating…" />
    </FormDialog>
  );
}
