import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, IconButton, MenuItem, Tab, Tabs, TextField, Typography } from '@mui/material';
import { BadgeCheck, CornerUpLeft, LockOpen, Save, Sparkles, X } from 'lucide-react';
import { COMPETENCY_LABEL, pmsHrApi, type CycleQuery, type FinalRecommendation, type FinalizeInput, type HrMemberView } from './pmsApi';
import { ScoreBadge } from './PmsScore';
import { AiButton } from './PmsDialogs';
import EvidencePanels from './PmsEvidence';

interface Props { employeeId: string | null; query: CycleQuery; ai: boolean; onClose: () => void; onChanged: () => void }

/** HR / Admin decision for one employee: self vs manager scores, manager summary, final rating and closing the appraisal. */
export default function PmsHrDialog({ employeeId, query, ai, onClose, onChanged }: Props) {
  const [view, setView] = useState<HrMemberView | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!employeeId) return undefined;
    let active = true;
    pmsHrApi.member(employeeId, query)
      .then((v) => { if (active) { setView(v); setError(''); } })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [employeeId, query]);

  const ready = view && view.profile.employeeId === employeeId;
  return (
    <Dialog open={!!employeeId} onClose={onClose} fullWidth maxWidth="lg" scroll="paper" slotProps={{ paper: { sx: { borderRadius: '22px', overflow: 'hidden' } } }}>
      {!ready ? (
        <Box sx={{ p: 5, display: 'grid', placeItems: 'center', gap: 2 }}>
          {error ? <><Alert severity="error">{error}</Alert><Button onClick={onClose}>Close</Button></> : <CircularProgress />}
        </Box>
      ) : <Body key={view.profile.employeeId} view={view} query={query} ai={ai} onClose={onClose} onSaved={(v) => { setView(v); onChanged(); }} />}
    </Dialog>
  );
}

function Body({ view, query, ai, onClose, onSaved }: { view: HrMemberView; query: CycleQuery; ai: boolean; onClose: () => void; onSaved: (v: HrMemberView) => void }) {
  const r = view.review;
  const managerAvg = r.managerRating ?? 0;
  const [tab, setTab] = useState(0);
  const [finalRating, setFinalRating] = useState(r.finalRating != null ? String(r.finalRating) : '');
  const [designationChange, setDesignationChange] = useState(r.designationChange);
  const [levelChange, setLevelChange] = useState(r.levelChange);
  const [salaryRevisionDate, setSalaryRevisionDate] = useState(r.salaryRevisionDate?.slice(0, 10) ?? '');
  const [rec, setRec] = useState<FinalRecommendation | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const self = view.rating?.ratings ?? {};
  const reviewed = r.stage === 'Reviewed by Manager' || r.stage === 'PMS Done';

  const recommend = async () => {
    setBusy('ai'); setError('');
    try { setRec(await pmsHrApi.aiFinal(view.profile.employeeId, query)); } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const act = async (action: FinalizeInput['action']) => {
    setBusy(action); setError(''); setNotice('');
    try {
      const v = await pmsHrApi.finalize(view.profile.employeeId, query, { finalRating, designationChange, levelChange, salaryRevisionDate, action });
      onSaved(v);
      if (action === 'save') setNotice('Saved.'); else onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'linear-gradient(120deg,#0f172a,#5b3df5 60%,#10b981)' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 20, fontWeight: 800 }}>{view.profile.name}</Typography>
          <Typography sx={{ fontSize: 13, opacity: 0.9 }}>{view.profile.designation || '—'} · {view.profile.employeeId} · Manager: {view.profile.reportingManager || '—'} · {view.cycle.label}</Typography>
        </Box>
        <Chip label={r.stage} sx={{ bgcolor: 'rgba(255,255,255,.18)', color: '#fff', fontWeight: 700 }} />
        {ai && reviewed && <AiButton light label="AI final recommendation" busy={busy === 'ai'} onClick={recommend} />}
        <IconButton onClick={onClose} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)' }}><X size={18} /></IconButton>
      </Box>

      <Box sx={{ overflowY: 'auto', p: 2.5, display: 'grid', gap: 2 }}>
        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
        {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ borderBottom: '1px solid var(--gn-border)' }}>
          <Tab label="Final decision" /><Tab label={`Project evaluation (${view.status.monthsDone})`} /><Tab label={`Goals (${view.status.goalsDone})`} /><Tab label="Self-review" />
        </Tabs>

        {tab === 0 && <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: rec ? '7fr 5fr' : '1fr' }, alignItems: 'start' }}>
          <Box sx={{ display: 'grid', gap: 2, minWidth: 0 }}>
            <Box sx={{ borderRadius: '16px', border: '1px solid var(--gn-border)', overflow: 'hidden' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 1, px: 1.6, py: 1, bgcolor: 'var(--gn-surface-2)', fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)' }}>
                <span>COMPETENCY</span><span>EMPLOYEE</span><span>MANAGER</span>
              </Box>
              {view.competencies.map((c) => {
                const gap = (r.scores[c] ?? 0) && (self[c] ?? 0) ? (self[c] ?? 0) - (r.scores[c] ?? 0) : 0;
                return (
                  <Box key={c} sx={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 1, px: 1.6, py: 0.9, alignItems: 'center', borderTop: '1px solid var(--gn-border)', bgcolor: Math.abs(gap) >= 3 ? 'rgba(245,158,11,.08)' : 'transparent' }}>
                    <Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{COMPETENCY_LABEL[c] ?? c}{Math.abs(gap) >= 3 && <Chip size="small" label={`gap ${gap > 0 ? '+' : ''}${gap}`} sx={{ ml: 0.8, height: 18, fontSize: 10.5, bgcolor: 'rgba(245,158,11,.18)' }} />}</Typography>
                    <ScoreBadge value={self[c]} />
                    <ScoreBadge value={r.scores[c]} />
                  </Box>
                );
              })}
              <Box sx={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 1, px: 1.6, py: 1, borderTop: '2px solid var(--gn-border)', alignItems: 'center' }}>
                <Typography sx={{ fontWeight: 800 }}>Average</Typography><ScoreBadge value={view.rating?.selfRating} /><ScoreBadge value={managerAvg} />
              </Box>
            </Box>
            <Box sx={{ p: 1.8, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)' }}>
              <Typography sx={{ fontWeight: 800, mb: 0.5 }}>Manager summary</Typography>
              <Typography sx={{ fontSize: 13.5, whiteSpace: 'pre-line', color: r.summary ? 'inherit' : 'var(--gn-text-3)' }}>{r.summary || 'No summary yet.'}</Typography>
              <Typography sx={{ mt: 1, fontSize: 12.5, color: 'var(--gn-text-3)' }}>Manager recommends — designation change: <b>{r.designationChange || '—'}</b> · level change: <b>{r.levelChange || '—'}</b></Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' } }}>
              <TextField label="Final rating (1–10)" type="number" value={finalRating} onChange={(e) => setFinalRating(e.target.value)}
                slotProps={{ htmlInput: { min: 1, max: 10, step: 0.1 } }}
                helperText={managerAvg ? <Button size="small" sx={{ p: 0, minWidth: 0 }} onClick={() => setFinalRating(String(managerAvg))}>Use manager average ({managerAvg})</Button> : ' '} />
              <TextField type="date" label="Salary revision date" value={salaryRevisionDate} onChange={(e) => setSalaryRevisionDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField select label="Designation change" value={designationChange} onChange={(e) => setDesignationChange(e.target.value)}>
                <MenuItem value="">—</MenuItem><MenuItem value="Yes">Yes</MenuItem><MenuItem value="No">No</MenuItem>
              </TextField>
              <TextField select label="Level change" value={levelChange} onChange={(e) => setLevelChange(e.target.value)}>
                <MenuItem value="">—</MenuItem><MenuItem value="Yes">Yes</MenuItem><MenuItem value="No">No</MenuItem>
              </TextField>
            </Box>
          </Box>

          {rec && (
            <Box sx={{ p: 2, borderRadius: '18px', border: '1px solid rgba(91,61,245,.3)', background: 'linear-gradient(160deg, rgba(91,61,245,.07), rgba(16,185,129,.06))', display: 'grid', gap: 1.4 }}>
              <Typography sx={{ fontWeight: 800, color: '#5b3df5', display: 'flex', gap: 0.8, alignItems: 'center' }}><Sparkles size={17} /> AI recommendation</Typography>
              <ScoreBadge label="Final" value={rec.finalRating} />
              <Typography sx={{ fontSize: 13 }}>Designation change: <b>{rec.designationChange}</b> · Level change: <b>{rec.levelChange}</b></Typography>
              <Typography sx={{ fontSize: 13.5 }}>{rec.rationale}</Typography>
              {rec.checks.length > 0 && <Box>
                <Typography sx={{ fontWeight: 800, fontSize: 13, color: '#f59e0b' }}>Check before closing</Typography>
                <Box component="ul" sx={{ m: 0, pl: 2.4 }}>{rec.checks.map((c, i) => <Typography component="li" key={i} sx={{ fontSize: 13 }}>{c}</Typography>)}</Box>
              </Box>}
              <Button variant="outlined" onClick={() => { setFinalRating(String(rec.finalRating)); setDesignationChange(rec.designationChange); setLevelChange(rec.levelChange); }}>Apply to the form</Button>
              <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>AI suggests from the manager review and the work records. HR decides.</Typography>
            </Box>
          )}
        </Box>}
        <EvidencePanels view={view} tab={tab} />
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1, px: 2.5, py: 2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        <Button startIcon={busy === 'reopen' ? <CircularProgress size={16} /> : <LockOpen size={16} />} disabled={!!busy || r.stage === 'Not initiated'} onClick={() => act('reopen')}>Reopen for employee</Button>
        {reviewed && <Button startIcon={busy === 'back-to-manager' ? <CircularProgress size={16} /> : <CornerUpLeft size={16} />} disabled={!!busy} onClick={() => act('back-to-manager')}>Send back to manager</Button>}
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" startIcon={busy === 'save' ? <CircularProgress size={16} /> : <Save size={16} />} disabled={!!busy || r.stage === 'Not initiated'} onClick={() => act('save')}>Save</Button>
        <Button variant="contained" color="success" startIcon={busy === 'done' ? <CircularProgress size={16} color="inherit" /> : <BadgeCheck size={16} />} disabled={!!busy || !reviewed} onClick={() => act('done')} sx={{ fontWeight: 800 }}>
          {r.stage === 'PMS Done' ? 'Update closed appraisal' : 'Close as PMS Done'}
        </Button>
      </Box>
    </>
  );
}
