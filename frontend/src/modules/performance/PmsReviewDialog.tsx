import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, IconButton, MenuItem, Tab, Tabs, TextField, Typography } from '@mui/material';
import { ClipboardCheck, Lightbulb, MessageCircleQuestion, Scale, Send, Sparkles, ThumbsUp, TrendingUp, X } from 'lucide-react';
import { COMPETENCY_DESC, COMPETENCY_LABEL, pmsTeamApi, type CycleQuery, type ManagerBrief, type MemberView } from './pmsApi';
import { ScoreBadge, ScorePicker } from './PmsScore';
import { AiButton } from './PmsDialogs';
import EvidencePanels from './PmsEvidence';

interface Props { employeeId: string | null; query: CycleQuery; ai: boolean; onClose: () => void; onChanged: () => void }

/** Manager's review of one team member: evidence on the left, AI brief on the right, manager ratings + summary, then Submit to HR. */
export default function PmsReviewDialog({ employeeId, query, ai, onClose, onChanged }: Props) {
  const [view, setView] = useState<MemberView | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!employeeId) return undefined;
    let active = true;
    pmsTeamApi.member(employeeId, query)
      .then((v) => { if (active) { setView(v); setError(''); } })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [employeeId, query]);

  return (
    <Dialog open={!!employeeId} onClose={onClose} fullWidth maxWidth="lg" scroll="paper" slotProps={{ paper: { sx: { borderRadius: '22px', overflow: 'hidden' } } }}>
      {!view || view.profile.employeeId !== employeeId ? (
        <Box sx={{ p: 5, display: 'grid', placeItems: 'center', gap: 2 }}>
          {error && view?.profile.employeeId !== employeeId ? <><Alert severity="error">{error}</Alert><Button onClick={onClose}>Close</Button></> : <CircularProgress />}
        </Box>
      ) : <ReviewBody key={view.profile.employeeId} view={view} query={query} ai={ai} onClose={onClose} onSaved={(v) => { setView(v); onChanged(); }} />}
    </Dialog>
  );
}

function ReviewBody({ view, query, ai, onClose, onSaved }: { view: MemberView; query: CycleQuery; ai: boolean; onClose: () => void; onSaved: (v: MemberView) => void }) {
  const r = view.review;
  const editable = r.editable;
  const [tab, setTab] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({ ...r.scores });
  const [summary, setSummary] = useState(r.summary);
  const [designationChange, setDesignationChange] = useState(r.designationChange);
  const [levelChange, setLevelChange] = useState(r.levelChange);
  const [brief, setBrief] = useState<ManagerBrief | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'' | 'brief' | 'summary' | 'save' | 'submit'>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const self = view.rating?.ratings ?? {};
  const avg = (() => { const v = Object.values(scores).filter(Boolean); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : 0; })();

  const getBrief = async () => {
    setBusy('brief'); setError('');
    try {
      const b = await pmsTeamApi.aiBrief(view.profile.employeeId, query);
      setBrief(b);
      setReasons(Object.fromEntries(b.suggestedRatings.map((s) => [s.competency, `${s.rating}/10 — ${s.reason}`])));
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const applySuggested = () => {
    if (!brief) return;
    setScores((cur) => ({ ...cur, ...Object.fromEntries(brief.suggestedRatings.filter((s) => view.competencies.includes(s.competency)).map((s) => [s.competency, Math.min(10, Math.max(1, s.rating))])) }));
    setNotice('AI suggestions copied into your ratings. Adjust any you disagree with — the final ratings are yours.');
  };
  const draftSummary = async () => {
    setBusy('summary'); setError('');
    try { setSummary((await pmsTeamApi.aiSummary(view.profile.employeeId, query, { scores, notes: summary, designationChange })).summary); }
    catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const save = async (submit: boolean) => {
    setBusy(submit ? 'submit' : 'save'); setError(''); setNotice('');
    try {
      const v = await pmsTeamApi.saveReview(view.profile.employeeId, query, { scores, summary, designationChange, levelChange, submit });
      onSaved(v);
      if (submit) onClose(); else setNotice('Draft saved.');
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'linear-gradient(120deg,#1e3a8a,#5b3df5 55%,#0a8aa3)' }}>
        <Box sx={{ width: 50, height: 50, borderRadius: '15px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: '#5b3df5', fontWeight: 800, fontSize: 18 }}>{initials(view.profile.name)}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 20, fontWeight: 800 }}>{view.profile.name}</Typography>
          <Typography sx={{ fontSize: 13, opacity: 0.9 }}>{view.profile.designation || '—'} · {view.profile.employeeId} · {view.cycle.label} cycle</Typography>
        </Box>
        <Chip label={r.stage} sx={{ bgcolor: 'rgba(255,255,255,.18)', color: '#fff', fontWeight: 700 }} />
        {ai && <AiButton light label={brief ? 'Refresh AI brief' : 'AI review brief'} busy={busy === 'brief'} onClick={getBrief} />}
        <IconButton onClick={onClose} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)' }}><X size={18} /></IconButton>
      </Box>

      <Box sx={{ overflowY: 'auto', p: 2.5, display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: brief ? '7fr 5fr' : '1fr' }, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0, display: 'grid', gap: 2 }}>
          {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
          {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
          {!editable && <Alert severity="info">{r.stage === 'PMS Done' ? 'This appraisal is closed.' : 'You can review once the employee submits their appraisal.'}</Alert>}
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ borderBottom: '1px solid var(--gn-border)' }}>
            <Tab label="Ratings & summary" /><Tab label={`Project evaluation (${view.status.monthsDone})`} /><Tab label={`Goals (${view.status.goalsDone})`} /><Tab label="Self-review" />
          </Tabs>

          {tab === 0 && <>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Box sx={{ width: 220 }}><ScoreBadge label="Self avg" value={view.rating?.selfRating} /></Box>
              <Box sx={{ width: 220 }}><ScoreBadge label="Your avg" value={avg} /></Box>
            </Box>
            <Box sx={{ display: 'grid', gap: 1 }}>
              {view.competencies.map((c) => (
                <Box key={c} sx={{ p: 1.4, borderRadius: '14px', border: '1px solid var(--gn-border)', display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1.3fr 120px 1.4fr' }, alignItems: 'center' }}>
                  <Box>
                    <Typography sx={{ fontWeight: 800, fontSize: 14 }}>{COMPETENCY_LABEL[c] ?? c}</Typography>
                    <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{COMPETENCY_DESC[c]}</Typography>
                  </Box>
                  <Box><Typography sx={{ fontSize: 11, color: 'var(--gn-text-3)', fontWeight: 700 }}>EMPLOYEE</Typography><ScoreBadge value={self[c]} /></Box>
                  <Box>
                    <Typography sx={{ fontSize: 11, color: 'var(--gn-text-3)', fontWeight: 700, mb: 0.4 }}>YOUR RATING</Typography>
                    <ScorePicker value={scores[c] || 0} disabled={!editable} onChange={(v) => setScores((s) => ({ ...s, [c]: v }))} />
                    {reasons[c] && <Typography sx={{ mt: 0.5, fontSize: 11.5, color: '#5b3df5' }}>✨ AI: {reasons[c]}</Typography>}
                  </Box>
                </Box>
              ))}
            </Box>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              <TextField select label="Designation change" value={designationChange} disabled={!editable} onChange={(e) => setDesignationChange(e.target.value)}>
                <MenuItem value="">—</MenuItem><MenuItem value="Yes">Yes</MenuItem><MenuItem value="No">No</MenuItem>
              </TextField>
              <TextField select label="Level change" value={levelChange} disabled={!editable} onChange={(e) => setLevelChange(e.target.value)}>
                <MenuItem value="">—</MenuItem><MenuItem value="Yes">Yes</MenuItem><MenuItem value="No">No</MenuItem>
              </TextField>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.8 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography sx={{ fontWeight: 800 }}>Manager summary</Typography>
                {ai && editable && <AiButton label={summary.trim() ? 'Rewrite with AI (uses your notes)' : 'Draft summary with AI'} busy={busy === 'summary'} onClick={draftSummary} />}
              </Box>
              <TextField multiline minRows={6} value={summary} disabled={!editable} onChange={(e) => setSummary(e.target.value)}
                placeholder="Write the summary, or jot a few notes and let AI turn them into a summary that matches your ratings." />
            </Box>
          </>}

          <EvidencePanels view={view} tab={tab} />
        </Box>

        {brief && (
          <Box sx={{ position: { md: 'sticky' }, top: 0, p: 2, borderRadius: '18px', border: '1px solid rgba(91,61,245,.3)', background: 'linear-gradient(160deg, rgba(91,61,245,.07), rgba(10,138,163,.06))', display: 'grid', gap: 1.6 }}>
            <Typography sx={{ fontWeight: 800, color: '#5b3df5', display: 'flex', gap: 0.8, alignItems: 'center' }}><Sparkles size={17} /> AI review brief</Typography>
            <Typography sx={{ fontSize: 13.5 }}>{brief.snapshot}</Typography>
            <BriefList icon={<ThumbsUp size={15} />} title="Strengths" items={brief.strengths} tone="#10b981" />
            <BriefList icon={<TrendingUp size={15} />} title="Growth areas" items={brief.growthAreas} tone="#f59e0b" />
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: 13, display: 'flex', gap: 0.6, alignItems: 'center', color: '#0a8aa3' }}><Scale size={15} /> Self-rating vs evidence</Typography>
              <Typography sx={{ fontSize: 13, mt: 0.4 }}>{brief.selfVsEvidence}</Typography>
            </Box>
            <BriefList icon={<MessageCircleQuestion size={15} />} title="Ask in the appraisal conversation" items={brief.conversationQuestions} tone="#5b3df5" />
            {editable && <Button variant="outlined" startIcon={<Lightbulb size={16} />} onClick={() => { applySuggested(); setTab(0); }}>Use AI suggested ratings</Button>}
            <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>AI reads only this employee’s appraisal records. It suggests; you decide.</Typography>
          </Box>
        )}
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, px: 2.5, py: 2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        <Button variant="outlined" onClick={onClose} sx={{ borderRadius: '12px' }}>Close</Button>
        {editable && <>
          <Button variant="outlined" startIcon={busy === 'save' ? <CircularProgress size={16} /> : <ClipboardCheck size={16} />} disabled={!!busy} onClick={() => save(false)} sx={{ borderRadius: '12px' }}>Save draft</Button>
          <Button variant="contained" startIcon={busy === 'submit' ? <CircularProgress size={16} color="inherit" /> : <Send size={16} />} disabled={!!busy} onClick={() => save(true)} sx={{ borderRadius: '12px', fontWeight: 800 }}>
            {r.stage === 'Reviewed by Manager' ? 'Update & resubmit to HR' : 'Submit to HR'}
          </Button>
        </>}
      </Box>
    </>
  );
}

function BriefList({ icon, title, items, tone }: { icon: ReactNode; title: string; items: string[]; tone: string }) {
  if (!items?.length) return null;
  return (
    <Box>
      <Typography sx={{ fontWeight: 800, fontSize: 13, display: 'flex', gap: 0.6, alignItems: 'center', color: tone }}>{icon} {title}</Typography>
      <Box component="ul" sx={{ m: 0, mt: 0.4, pl: 2.4, display: 'grid', gap: 0.4 }}>
        {items.map((t, i) => <Typography component="li" key={i} sx={{ fontSize: 13 }}>{t}</Typography>)}
      </Box>
    </Box>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
}
