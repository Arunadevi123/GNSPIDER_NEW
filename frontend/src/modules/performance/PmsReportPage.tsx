import { useEffect, useMemo, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Chip, CircularProgress, IconButton, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import { ChartLine, Copy, Download, Eye, FileSpreadsheet, Sparkles, TriangleAlert, TrendingUp, Trophy } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { CYCLE_MONTHS, HR_STAGES, pmsHrApi, type CycleQuery, type CycleReport, type HrMember, type HrOverview } from './pmsApi';
import { ScoreBadge } from './PmsScore';
import PmsPager from './PmsPager';
import PmsHrDialog from './PmsHrDialog';

const STAGE_TONE: Record<string, string> = {
  'Not initiated': '#64748b', 'Initiated by HR': '#5b3df5', 'Submitted by Employee': '#e11d48', 'Reviewed by Manager': '#0a8aa3', 'PMS Done': '#10b981',
};
const card = { p: 2, borderRadius: '20px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-glass)' };

/** PMS summary report for HR and Admin: filter by employee, cycle, year and stage; per-employee Excel; AI-written cycle report. */
export default function PmsReportPage() {
  const [query, setQuery] = useState<CycleQuery>({});
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<HrOverview | null>(null);
  const [error, setError] = useState('');
  const [employee, setEmployee] = useState<HrMember | null>(null);
  const [stage, setStage] = useState('');
  const [manager, setManager] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [report, setReport] = useState<CycleReport | null>(null);
  const [writing, setWriting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    pmsHrApi.overview(query).then((d) => { if (active) { setData(d); setError(''); } }).catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [query, tick]);

  const q: CycleQuery = data ? { cycle: data.cycle.month, year: data.cycle.year } : query;
  const changeCycle = (patch: CycleQuery) => { setReport(null); setQuery({ ...q, ...patch }); };
  const managers = useMemo(() => [...new Set((data?.members ?? []).map((m) => m.managerName).filter(Boolean))].sort(), [data]);
  const rows = useMemo(() => (data?.members ?? []).filter((m) => (!employee || m.employeeId === employee.employeeId) && (!stage || m.stage === stage)
    && (!manager || m.managerName === manager)), [data, employee, stage, manager]);
  const safePage = Math.min(page, Math.max(0, Math.ceil(rows.length / rowsPerPage) - 1));
  const pageRows = rows.slice(safePage * rowsPerPage, safePage * rowsPerPage + rowsPerPage);
  const done = data?.stages['PMS Done'] ?? 0;
  const opened = data ? data.members.length - (data.stages['Not initiated'] ?? 0) : 0;
  const dcr = (data?.members ?? []).filter((m) => m.designationChange === 'Yes').length;
  const finals = (data?.members ?? []).map((m) => Number(m.finalRating)).filter((v) => v > 0);
  const avgFinal = finals.length ? Math.round((finals.reduce((a, b) => a + b, 0) / finals.length) * 10) / 10 : 0;

  const writeReport = async () => {
    setWriting(true); setError('');
    try { setReport(await pmsHrApi.aiReport(q)); } catch (e) { setError((e as Error).message); } finally { setWriting(false); }
  };
  const copyReport = async () => {
    if (!report) return;
    const text = [`${data?.cycle.label} appraisal cycle — summary`, '', report.executiveSummary, '', 'Highlights', ...report.highlights.map((h) => `• ${h}`), '',
      'Risks / open items', ...report.risks.map((h) => `• ${h}`), '', 'Recommendations', ...report.recommendations.map((h) => `• ${h}`)].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <PageHeader icon={ChartLine} title="PMS Report" tone="var(--gn-violet)"
        subtitle={data ? `${data.cycle.label} cycle · ${data.cycle.period}` : 'Appraisal summary for every employee.'}
        actions={<Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {data?.aiConfigured && <Button variant="outlined" startIcon={writing ? <CircularProgress size={15} /> : <Sparkles size={16} />} disabled={writing} onClick={writeReport}
            sx={{ bgcolor: '#fff' }}>{writing ? 'AI is writing…' : 'AI cycle report'}</Button>}
          <Button variant="contained" startIcon={<Download size={16} />} disabled={!data} onClick={() => pmsHrApi.export(q).catch((e: Error) => setError(e.message))}>Download all (Excel)</Button>
        </Box>}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.2, alignItems: 'center' }}>
          <Autocomplete size="small" sx={{ minWidth: 260 }} options={data?.members ?? []} value={employee} onChange={(_, m) => { setEmployee(m); setPage(0); }}
            getOptionLabel={(m) => `${m.name} (${m.employeeId})`} isOptionEqualToValue={(a, b) => a.employeeId === b.employeeId}
            renderInput={(p) => <TextField {...p} label="Employee name" placeholder="All employees" />} />
          <TextField select size="small" label="Appraisal cycle" value={data?.cycle.month ?? ''} onChange={(e) => changeCycle({ cycle: e.target.value })} sx={{ minWidth: 160 }} slotProps={{ inputLabel: { shrink: true } }}>
            {CYCLE_MONTHS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Assessment year" value={data?.cycle.year ?? ''} onChange={(e) => changeCycle({ year: Number(e.target.value) })} sx={{ minWidth: 140 }} slotProps={{ inputLabel: { shrink: true } }}>
            {(data?.years ?? []).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Stage" value={stage} onChange={(e) => { setStage(e.target.value); setPage(0); }} sx={{ minWidth: 190 }} slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
            <MenuItem value="">All stages</MenuItem>{HR_STAGES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Reporting manager" value={manager} onChange={(e) => { setManager(e.target.value); setPage(0); }} sx={{ minWidth: 190 }} slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
            <MenuItem value="">All managers</MenuItem>{managers.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
          </TextField>
          {!data && !error && <CircularProgress size={22} />}
        </Box>
      </PageHeader>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      {data && <Box sx={{ display: 'grid', gap: 2.2 }}>
        <Box sx={{ display: 'grid', gap: 1.4, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' } }}>
          {[
            { label: 'Appraisals opened', value: `${opened}/${data.members.length}`, tone: '#5b3df5' },
            { label: 'PMS done', value: `${done}`, tone: '#10b981' },
            { label: 'Average final rating', value: avgFinal ? `${avgFinal}/10` : '—', tone: '#0a8aa3' },
            { label: 'Designation changes', value: `${dcr}`, tone: '#f59e0b' },
          ].map((k) => (
            <Box key={k.label} sx={{ ...card, borderTop: `4px solid ${k.tone}` }}>
              <Typography sx={{ fontSize: 26, fontWeight: 800, color: k.tone, lineHeight: 1.1 }}>{k.value}</Typography>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)' }}>{k.label}</Typography>
            </Box>
          ))}
        </Box>

        {report && (
          <Box sx={{ ...card, borderColor: 'rgba(91,61,245,.35)', background: 'linear-gradient(140deg, rgba(91,61,245,.07), rgba(16,185,129,.05))', display: 'grid', gap: 1.4 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontWeight: 800, color: '#5b3df5', display: 'flex', gap: 0.8, alignItems: 'center', flex: 1 }}><Sparkles size={17} /> AI cycle report · {data.cycle.label}</Typography>
              <Button size="small" startIcon={<Copy size={14} />} onClick={copyReport}>{copied ? 'Copied' : 'Copy text'}</Button>
            </Box>
            <Typography sx={{ fontSize: 14 }}>{report.executiveSummary}</Typography>
            <Box sx={{ display: 'grid', gap: 1.4, gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' } }}>
              {[{ t: 'Highlights', i: <Trophy size={15} />, c: '#10b981', l: report.highlights }, { t: 'Risks / open items', i: <TriangleAlert size={15} />, c: '#e11d48', l: report.risks },
                { t: 'Recommendations', i: <TrendingUp size={15} />, c: '#0a8aa3', l: report.recommendations }].map((b) => (
                <Box key={b.t} sx={{ p: 1.5, borderRadius: '14px', bgcolor: 'var(--gn-surface-glass)', borderLeft: `4px solid ${b.c}` }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 13.5, color: b.c, display: 'flex', gap: 0.6, alignItems: 'center' }}>{b.i} {b.t}</Typography>
                  <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.4, display: 'grid', gap: 0.4 }}>{b.l.map((x, k) => <Typography component="li" key={k} sx={{ fontSize: 13 }}>{x}</Typography>)}</Box>
                </Box>
              ))}
            </Box>
            <Typography sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>Written by AI from stages and ratings only. Check the numbers before sharing.</Typography>
          </Box>
        )}

        <Box sx={{ ...card, overflowX: 'auto' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Typography sx={{ fontWeight: 800, flex: 1 }}>Summary report <Chip size="small" label={rows.length} sx={{ ml: 0.6 }} /></Typography>
            {rows.length > 0 && <PmsPager count={rows.length} page={safePage} rowsPerPage={rowsPerPage} onPage={setPage} onRowsPerPage={setRowsPerPage} />}
          </Box>
          <Box component="table" sx={{ width: '100%', minWidth: 1100, borderCollapse: 'collapse', '& th': { textAlign: 'left', fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', px: 1, py: 1, borderBottom: '1px solid var(--gn-border)', whiteSpace: 'nowrap' },
            '& td': { px: 1, py: 1, borderBottom: '1px solid var(--gn-border)', fontSize: 13.5, verticalAlign: 'top' }, '& tbody tr:hover': { bgcolor: 'rgba(91,61,245,.04)' } }}>
            <thead><tr>
              <th>Employee</th><th>Current designation</th><th>Year</th><th>Cycle</th><th>R.M.</th><th>Manager summary</th><th>Final</th><th>DCR</th><th>Stage</th><th>Export</th>
            </tr></thead>
            <tbody>
              {pageRows.map((m) => (
                <tr key={m.employeeId}>
                  <td><Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>{m.name}</Typography><Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{m.employeeId}</Typography></td>
                  <td>{m.designation || '—'}</td>
                  <td>{data.cycle.year}</td>
                  <td>{data.cycle.month}</td>
                  <td>{m.managerName || '—'}</td>
                  <td style={{ maxWidth: 320 }}>
                    {m.managerSummary ? (
                      <Tooltip title={<span style={{ whiteSpace: 'pre-line' }}>{m.managerSummary}</span>}>
                        <Typography sx={{ fontSize: 13, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.managerSummary}</Typography>
                      </Tooltip>
                    ) : <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>—</Typography>}
                  </td>
                  <td style={{ width: 120 }}><ScoreBadge value={m.finalRating ?? m.managerRating} /></td>
                  <td>{m.designationChange || '—'}</td>
                  <td><Chip size="small" label={m.stage} sx={{ fontWeight: 700, fontSize: 11, color: STAGE_TONE[m.stage] ?? '#64748b', bgcolor: `color-mix(in srgb, ${STAGE_TONE[m.stage] ?? '#64748b'} 12%, transparent)` }} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <Tooltip title="Download this appraisal (Excel)"><span><IconButton size="small" disabled={m.stage === 'Not initiated'}
                      onClick={() => pmsHrApi.exportEmployee(m.employeeId, m.name, q).catch((e: Error) => setError(e.message))}><FileSpreadsheet size={17} /></IconButton></span></Tooltip>
                    <Tooltip title="View / edit"><span><IconButton size="small" disabled={m.stage === 'Not initiated'} onClick={() => setOpen(m.employeeId)}><Eye size={17} /></IconButton></span></Tooltip>
                  </td>
                </tr>
              ))}
            </tbody>
          </Box>
          {rows.length === 0 && <Typography sx={{ py: 4, textAlign: 'center', color: 'var(--gn-text-3)' }}>No appraisals match these filters.</Typography>}
        </Box>
      </Box>}

      <PmsHrDialog employeeId={open} query={q} ai={!!data?.aiConfigured} onClose={() => setOpen(null)} onChanged={() => setTick((t) => t + 1)} />
    </>
  );
}
