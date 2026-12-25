import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, CircularProgress, Dialog, FormControlLabel, IconButton, InputAdornment, MenuItem, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import { AlertTriangle, CalendarPlus, ClipboardPlus, Download, Info, ListChecks, Pencil, Search, Sparkles, Users } from 'lucide-react';
import { CYCLE_MONTHS, HR_STAGES, pmsHrApi, type Calibration, type CycleQuery, type HrOverview } from './pmsApi';
import { ScoreBadge } from './PmsScore';
import PmsPager from './PmsPager';
import PmsHrDialog from './PmsHrDialog';
import PmsCreateDialog from './PmsCreateDialog';

const STAGE_TONE: Record<string, string> = {
  'Not initiated': '#64748b', 'Initiated by HR': '#5b3df5', 'Submitted by Employee': '#e11d48', 'Reviewed by Manager': '#0a8aa3', 'PMS Done': '#10b981',
};
const STAGE_HINT: Record<string, string> = {
  'Not initiated': 'Not opened yet', 'Initiated by HR': 'Employee filling in', 'Submitted by Employee': 'Waiting for manager', 'Reviewed by Manager': 'Waiting for HR', 'PMS Done': 'Closed',
};
const card = { p: 2, borderRadius: '20px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-glass)' };

/** HR and Admin: every employee's appraisal for a cycle, opening the cycle, closing appraisals, Excel report and AI calibration. */
export default function PmsHrView() {
  const [query, setQuery] = useState<CycleQuery>({});
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<HrOverview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stage, setStage] = useState('');
  const [manager, setManager] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [initiateOpen, setInitiateOpen] = useState(false);
  const [createFor, setCreateFor] = useState<{ id?: string } | null>(null);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [calibrating, setCalibrating] = useState(false);

  useEffect(() => {
    let active = true;
    pmsHrApi.overview(query).then((d) => { if (active) { setData(d); setError(''); } }).catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [query, tick]);

  const q: CycleQuery = data ? { cycle: data.cycle.month, year: data.cycle.year } : query;
  const changeCycle = (patch: CycleQuery) => { setCalibration(null); setSelected([]); setQuery({ ...q, ...patch }); };
  const members = useMemo(() => (data?.members ?? []).filter((m) => (!stage || m.stage === stage) && (!manager || (m.managerName || 'No manager set') === manager)
    && (!search.trim() || `${m.name} ${m.employeeId} ${m.designation} ${m.managerName}`.toLowerCase().includes(search.trim().toLowerCase()))), [data, stage, manager, search]);
  const safePage = Math.min(page, Math.max(0, Math.ceil(members.length / rowsPerPage) - 1));
  const pageRows = members.slice(safePage * rowsPerPage, safePage * rowsPerPage + rowsPerPage);
  const maxBand = Math.max(1, ...(data?.distribution ?? []).map((d) => d.count));
  const total = data?.members.length ?? 0;

  const calibrate = async () => {
    setCalibrating(true); setError('');
    try { setCalibration(await pmsHrApi.aiCalibration(q)); } catch (e) { setError((e as Error).message); } finally { setCalibrating(false); }
  };

  return (
    <Box sx={{ display: 'grid', gap: 2.2 }}>
      <Box sx={{ display: 'flex', gap: 1.2, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField select size="small" label="Appraisal cycle" value={data?.cycle.month ?? ''} onChange={(e) => changeCycle({ cycle: e.target.value })} sx={{ minWidth: 170 }} slotProps={{ inputLabel: { shrink: true } }}>
          {CYCLE_MONTHS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Assessment year" value={data?.cycle.year ?? ''} onChange={(e) => changeCycle({ year: Number(e.target.value) })} sx={{ minWidth: 150 }} slotProps={{ inputLabel: { shrink: true } }}>
          {(data?.years ?? []).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
        </TextField>
        {data && <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{data.cycle.period}</Typography>}
        {!data && !error && <CircularProgress size={22} />}
        <Box sx={{ flex: 1 }} />
        {data?.aiConfigured && <Button variant="outlined" startIcon={calibrating ? <CircularProgress size={15} /> : <Sparkles size={16} />} disabled={calibrating} onClick={calibrate}
          sx={{ color: '#5b3df5', borderColor: 'rgba(91,61,245,.4)' }}>{calibrating ? 'AI is analysing…' : 'AI calibration insights'}</Button>}
        <Button variant="outlined" startIcon={<Download size={16} />} onClick={() => pmsHrApi.export(q).catch((e: Error) => setError(e.message))}>Download Excel</Button>
        <Button variant="outlined" startIcon={<CalendarPlus size={16} />} disabled={!data} onClick={() => setInitiateOpen(true)}>Start for many</Button>
        <Button variant="contained" startIcon={<ClipboardPlus size={16} />} disabled={!data} onClick={() => setCreateFor({})}>Create PMS</Button>
      </Box>

      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}

      {data && <>
        {/* Pipeline */}
        <Box sx={{ display: 'grid', gap: 1.4, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5,1fr)' } }}>
          {HR_STAGES.map((s) => {
            const tone = STAGE_TONE[s];
            const n = data.stages[s] ?? 0;
            const on = stage === s;
            return (
              <Box key={s} role="button" tabIndex={0} onClick={() => { setStage(on ? '' : s); setPage(0); }} onKeyDown={(e) => { if (e.key === 'Enter') { setStage(on ? '' : s); setPage(0); } }}
                sx={{ ...card, cursor: 'pointer', borderColor: on ? tone : 'var(--gn-border)', bgcolor: on ? `color-mix(in srgb, ${tone} 10%, transparent)` : card.bgcolor, transition: 'all .2s', '&:hover': { transform: 'translateY(-2px)', borderColor: tone } }}>
                <Typography sx={{ fontSize: 28, fontWeight: 800, color: tone, lineHeight: 1 }}>{n}</Typography>
                <Typography sx={{ fontSize: 13, fontWeight: 800, mt: 0.4 }}>{s}</Typography>
                <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{STAGE_HINT[s]}</Typography>
                <Box sx={{ mt: 1, height: 5, borderRadius: 5, bgcolor: 'var(--gn-surface-2)', overflow: 'hidden' }}><Box sx={{ width: `${total ? (n / total) * 100 : 0}%`, height: '100%', bgcolor: tone }} /></Box>
              </Box>
            );
          })}
        </Box>

        {/* AI calibration */}
        {calibration && (
          <Box sx={{ ...card, borderColor: 'rgba(91,61,245,.35)', background: 'linear-gradient(140deg, rgba(91,61,245,.07), rgba(10,138,163,.05))', display: 'grid', gap: 1.4 }}>
            <Typography sx={{ fontWeight: 800, color: '#5b3df5', display: 'flex', gap: 0.8, alignItems: 'center' }}><Sparkles size={17} /> AI calibration · {data.cycle.label}</Typography>
            <Typography sx={{ fontWeight: 700 }}>{calibration.headline}</Typography>
            <Box sx={{ display: 'grid', gap: 1.2, gridTemplateColumns: { xs: '1fr', md: 'repeat(2,1fr)' } }}>
              {calibration.insights.map((i, k) => {
                const tone = i.level === 'action' ? '#e11d48' : i.level === 'watch' ? '#f59e0b' : '#0a8aa3';
                return (
                  <Box key={k} sx={{ p: 1.5, borderRadius: '14px', bgcolor: 'var(--gn-surface-glass)', borderLeft: `4px solid ${tone}` }}>
                    <Typography sx={{ fontWeight: 800, fontSize: 14, display: 'flex', gap: 0.6, alignItems: 'center', color: tone }}>{i.level === 'info' ? <Info size={15} /> : <AlertTriangle size={15} />} {i.title}</Typography>
                    <Typography sx={{ fontSize: 13, mt: 0.4 }}>{i.detail}</Typography>
                    {i.people?.length > 0 && <Box sx={{ mt: 0.7, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>{i.people.map((p) => <Chip key={p} size="small" label={p} onClick={() => setSearch(p)} sx={{ height: 21, fontSize: 11 }} />)}</Box>}
                  </Box>
                );
              })}
            </Box>
            {calibration.nextSteps.length > 0 && <Box>
              <Typography sx={{ fontWeight: 800, fontSize: 13.5, display: 'flex', gap: 0.6, alignItems: 'center' }}><ListChecks size={15} /> Suggested next steps</Typography>
              <Box component="ol" sx={{ m: 0, mt: 0.4, pl: 2.6 }}>{calibration.nextSteps.map((s, k) => <Typography component="li" key={k} sx={{ fontSize: 13 }}>{s}</Typography>)}</Box>
            </Box>}
            <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>AI looked only at names, designations, managers, stages and ratings for this cycle. Use it to start the calibration discussion, not to decide.</Typography>
          </Box>
        )}

        {/* Distribution + managers */}
        <Box sx={{ display: 'grid', gap: 1.6, gridTemplateColumns: { xs: '1fr', md: '1fr 2fr' } }}>
          <Box sx={card}>
            <Typography sx={{ fontWeight: 800, mb: 1.4 }}>Rating spread <Typography component="span" sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>(final, else manager)</Typography></Typography>
            <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.2, height: 130 }}>
              {data.distribution.map((d, i) => (
                <Box key={d.band} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, height: '100%', justifyContent: 'flex-end' }}>
                  <Typography sx={{ fontSize: 12, fontWeight: 800 }}>{d.count}</Typography>
                  <Box sx={{ width: '100%', height: `${(d.count / maxBand) * 90}%`, minHeight: 3, borderRadius: '8px 8px 3px 3px', bgcolor: ['#e11d48', '#f97316', '#f59e0b', '#0a8aa3', '#10b981'][i] }} />
                  <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{d.band}</Typography>
                </Box>
              ))}
            </Box>
          </Box>
          <Box sx={{ ...card, overflowX: 'auto' }}>
            <Typography sx={{ fontWeight: 800, mb: 1 }}>Progress by manager</Typography>
            <Box sx={{ display: 'grid', gap: 0.7, minWidth: 420 }}>
              {data.managers.map((m) => (
                <Box key={m.manager} role="button" tabIndex={0} onClick={() => setManager(manager === m.manager ? '' : m.manager)} onKeyDown={(e) => e.key === 'Enter' && setManager(manager === m.manager ? '' : m.manager)}
                  sx={{ display: 'grid', gridTemplateColumns: '180px 1fr 70px', gap: 1.2, alignItems: 'center', cursor: 'pointer', p: 0.5, borderRadius: '8px', bgcolor: manager === m.manager ? 'rgba(91,61,245,.08)' : 'transparent' }}>
                  <Typography noWrap sx={{ fontSize: 13, fontWeight: 700 }}>{m.manager}</Typography>
                  <Box sx={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', bgcolor: 'var(--gn-surface-2)' }}>
                    {[['done', '#10b981'], ['reviewed', '#0a8aa3'], ['submitted', '#e11d48']].map(([k, c]) => (
                      <Box key={k} sx={{ width: `${(m[k as 'done'] / m.total) * 100}%`, bgcolor: c }} />
                    ))}
                  </Box>
                  <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)', textAlign: 'right' }}>{m.done}/{m.total} done</Typography>
                </Box>
              ))}
            </Box>
            <Typography sx={{ mt: 1, fontSize: 11.5, color: 'var(--gn-text-3)' }}>Green: PMS done · Teal: waiting for HR · Red: waiting for manager. Click a manager to filter.</Typography>
          </Box>
        </Box>

        {/* Employees */}
        <Box sx={card}>
          <Box sx={{ display: 'flex', gap: 1.2, flexWrap: 'wrap', alignItems: 'center', mb: 1.5 }}>
            <Typography sx={{ fontWeight: 800, display: 'flex', gap: 0.7, alignItems: 'center' }}><Users size={17} /> Employees <Chip size="small" label={members.length} /></Typography>
            <TextField size="small" placeholder="Search name, ID, manager" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} sx={{ minWidth: 240 }}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> } }} />
            {stage && <Chip label={stage} onDelete={() => setStage('')} />}
            {manager && <Chip label={`Manager: ${manager}`} onDelete={() => setManager('')} />}
            <Box sx={{ flex: 1 }} />
            {selected.length > 0 && <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#5b3df5' }}>{selected.length} selected for “Start for many”</Typography>}
            {members.length > 0 && <PmsPager count={members.length} page={safePage} rowsPerPage={rowsPerPage} onPage={setPage} onRowsPerPage={setRowsPerPage} />}
          </Box>
          <Box sx={{ overflowX: 'auto' }}>
            <Box component="table" sx={{ width: '100%', minWidth: 980, borderCollapse: 'collapse', '& th': { textAlign: 'left', fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', px: 1, py: 1, borderBottom: '1px solid var(--gn-border)', whiteSpace: 'nowrap' },
              '& td': { px: 1, py: 0.9, borderBottom: '1px solid var(--gn-border)', fontSize: 13.5, verticalAlign: 'middle' }, '& tbody tr:hover': { bgcolor: 'rgba(91,61,245,.04)' } }}>
              <thead><tr>
                <th><Checkbox size="small" title="Select this page" checked={pageRows.length > 0 && pageRows.every((m) => selected.includes(m.employeeId))}
                  onChange={(e) => setSelected(e.target.checked ? [...new Set([...selected, ...pageRows.map((m) => m.employeeId)])] : selected.filter((id) => !pageRows.some((m) => m.employeeId === id)))} /></th>
                <th>Employee</th><th>Manager</th><th>PE</th><th>Goals</th><th>Self</th><th>Manager</th><th>Final</th><th>Desig. change</th><th>Status</th><th />
              </tr></thead>
              <tbody>
                {pageRows.map((m) => (
                  <tr key={m.employeeId}>
                    <td><Checkbox size="small" checked={selected.includes(m.employeeId)} onChange={(e) => setSelected(e.target.checked ? [...selected, m.employeeId] : selected.filter((id) => id !== m.employeeId))} /></td>
                    <td><Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>{m.name}</Typography><Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{m.employeeId} · {m.designation || '—'}</Typography></td>
                    <td>{m.managerName || '—'}</td>
                    <td>{m.monthsDone}/12</td>
                    <td>{m.goalsDone}/6</td>
                    <td style={{ width: 120 }}><ScoreBadge value={m.selfRating} /></td>
                    <td style={{ width: 120 }}><ScoreBadge value={m.managerRating} /></td>
                    <td style={{ width: 120 }}><ScoreBadge value={m.finalRating} /></td>
                    <td>{m.designationChange || '—'}</td>
                    <td><Chip size="small" label={m.stage} sx={{ fontWeight: 700, fontSize: 11, color: STAGE_TONE[m.stage] ?? '#64748b', bgcolor: `color-mix(in srgb, ${STAGE_TONE[m.stage] ?? '#64748b'} 12%, transparent)` }} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <IconButton size="small" aria-label={`Edit PMS details for ${m.name}`} title={m.stage === 'Not initiated' ? 'Create PMS' : 'Edit PMS details'} onClick={() => setCreateFor({ id: m.employeeId })}>
                        {m.stage === 'Not initiated' ? <ClipboardPlus size={16} /> : <Pencil size={16} />}
                      </IconButton>
                      <Button size="small" variant={m.stage === 'Reviewed by Manager' ? 'contained' : 'text'} disabled={m.stage === 'Not initiated'} onClick={() => setOpen(m.employeeId)}>{m.stage === 'Reviewed by Manager' ? 'Finalise' : 'Open'}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Box>
            {members.length === 0 && <Typography sx={{ py: 4, textAlign: 'center', color: 'var(--gn-text-3)' }}>No employees in this view.</Typography>}
          </Box>
        </Box>
      </>}

      {createFor && data && <PmsCreateDialog key={createFor.id ?? 'new'} open employeeId={createFor.id} members={data.members} query={q}
        onClose={() => setCreateFor(null)} onSaved={(msg) => { setNotice(msg); setTick((t) => t + 1); }} />}
      <PmsHrDialog employeeId={open} query={q} ai={!!data?.aiConfigured} onClose={() => setOpen(null)} onChanged={() => setTick((t) => t + 1)} />
      {initiateOpen && data && <InitiateDialog label={data.cycle.label} selected={selected} total={total} onClose={() => setInitiateOpen(false)}
        onSubmit={async (body) => { const d = await pmsHrApi.initiate(q, body); setData(d); setNotice(d.message ?? 'Done.'); setSelected([]); setInitiateOpen(false); }} />}
    </Box>
  );
}

function InitiateDialog({ label, selected, total, onClose, onSubmit }: {
  label: string; selected: string[]; total: number; onClose: () => void; onSubmit: (b: { all: boolean; employeeIds: string[]; startDate: string; endDate: string }) => Promise<void>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [who, setWho] = useState(selected.length ? 'selected' : 'all');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    try { await onSubmit({ all: who === 'all', employeeIds: who === 'all' ? [] : selected, startDate, endDate }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <Box sx={{ p: 3, display: 'grid', gap: 1.8 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 18 }}>Start the {label} appraisal</Typography>
        <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-2)' }}>Employees see the cycle on their PMS page and can fill in project evaluation, goals and self-assessment. People who already have this cycle open only get the new dates.</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        <RadioGroup value={who} onChange={(e) => setWho(e.target.value)}>
          <FormControlLabel value="all" control={<Radio />} label={`All employees (${total})`} />
          <FormControlLabel value="selected" control={<Radio />} disabled={!selected.length} label={`Only the ${selected.length} selected`} />
        </RadioGroup>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: '1fr 1fr' }}>
          <TextField type="date" label="Start date" value={startDate} onChange={(e) => setStartDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField type="date" label="Last date" value={endDate} onChange={(e) => setEndDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="contained" onClick={go} disabled={busy || !startDate || !endDate} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <CalendarPlus size={16} />}>Start</Button>
        </Box>
      </Box>
    </Dialog>
  );
}
