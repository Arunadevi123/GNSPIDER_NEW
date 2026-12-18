import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, InputAdornment, Paper, Stack, TextField, Typography } from '@mui/material';
import { AlertTriangle, CheckCircle2, Lightbulb, Plus, Rocket, Sparkles } from 'lucide-react';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { useLegacyModule } from '../../hooks/useLegacyModule';
import { legacyModuleApi } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';

type Row = Record<string, string>;
const RELEASE_VERSION_MESSAGE = 'This is the GNSpider 2.0 release. Enter a 2.0 version in Release Notes.';
const isVersionTwo = (value: string) => /^2\.0(?:\.\d+)*$/.test(value.trim());
const isTipRow = (row: Row) => {
  const notes = `${row.highlights ?? ''} ${row.newFeatures ?? ''} ${row.improvements ?? ''} ${row.bugFixes ?? ''}`;
  return Boolean(notes.trim()) && !/\b(admin|hr|manager|employee|all roles|everyone)\b/i.test(notes);
};
const columns: Column<Row>[] = [
  { key: 'id', label: 'SL. No.', value: (r) => r['id'] ?? '', width: '5%' },
  { key: 'product', label: 'Product', value: (r) => r['product'] ?? '', width: '8%' },
  { key: 'oldVersion', label: 'E.V.', value: (r) => r['oldVersion'] ?? '', width: '7%' },
  { key: 'version', label: 'N.V.', value: (r) => r['version'] ?? '', width: '7%' },
  { key: 'date', label: 'Release Date', value: (r) => r['date'] ?? '', width: '11%' },
  { key: 'highlights', label: 'Highlights', value: (r) => r['highlights'] ?? '', width: '18%', long: true },
  { key: 'newFeatures', label: 'New features', value: (r) => r['newFeatures'] ?? '', width: '24%', long: true },
  { key: 'improvements', label: 'Improvements', value: (r) => r['improvements'] ?? '', width: '20%', long: true },
  { key: 'bugFixes', label: 'Bug fixes', value: (r) => r['bugFixes'] ?? '', hidden: true },
  { key: 'deprecations', label: 'Deprecations', value: (r) => r['deprecations'] ?? '', hidden: true },
  { key: 'updatedBy', label: 'Updated by', value: (r) => r['updatedBy'] ?? '', hidden: true },
];

export default function ReleaseNotesPage() {
  const { user } = useAuth();
  return <AdminReleaseNotes canAdd={Boolean(user)} />;
}

function AdminReleaseNotes({ canAdd }: { canAdd: boolean }) {
  const { rows: serverRows, loading, error } = useLegacyModule<Row>('release-notes');
  const [rows, setRows] = useState<Row[]>([]);
  const [summaryFilter, setSummaryFilter] = useState<'latest' | 'fix' | 'check' | 'tips' | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Row>({});
  const [saveError, setSaveError] = useState('');
  const [smartQuery, setSmartQuery] = useState('');
  useEffect(() => setRows(serverRows), [serverRows]);
  const orderedRows = useMemo(() => [...rows].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))), [rows]);
  const latest = orderedRows[0];
  const visibleRows = useMemo(() => {
    const terms = smartQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const selectedRows = summaryFilter === 'latest' ? orderedRows.filter((row) => row === latest)
      : summaryFilter === 'fix' ? orderedRows.filter((row) => !row.product || !row.version || !row.date)
        : summaryFilter === 'check' ? orderedRows.filter((row) => !row.highlights)
          : summaryFilter === 'tips' ? orderedRows.filter(isTipRow) : orderedRows;
    if (!terms.length) return selectedRows;
    return selectedRows.filter((row) => terms.every((term) => Object.values(row).join(' ').toLowerCase().includes(term)));
  }, [orderedRows, smartQuery, summaryFilter, latest]);
  const qualityChecks = orderedRows.flatMap((row) => {
    const issues: { kind: 'CHECK' | 'TIP'; text: string; row: Row }[] = [];
    if (!row.version || !row.date) issues.push({ kind: 'CHECK', text: `${row.version || 'Release'}: version or release date is missing.`, row });
    if (!row.highlights) issues.push({ kind: 'CHECK', text: `${row.version || 'Release'} · ${row.date || 'No date'}: add a release highlight.`, row });
    const notes = `${row.highlights ?? ''} ${row.newFeatures ?? ''} ${row.improvements ?? ''} ${row.bugFixes ?? ''}`;
    if (notes.trim() && !/\b(admin|hr|manager|employee|all roles|everyone)\b/i.test(notes)) issues.push({ kind: 'TIP', text: `${row.version || 'Release'} · ${row.date || 'No date'}: clarify which roles the changes apply to.`, row });
    return issues;
  }).slice(0, 4);
  const mustFixCount = orderedRows.filter((row) => !row.product || !row.version || !row.date).length;
  const checkCount = orderedRows.filter((row) => !row.highlights).length;
  const tipCount = Math.max(0, qualityChecks.filter((check) => check.kind === 'TIP').length);
  const releaseVersions = new Set(orderedRows.map((row) => row.version).filter(Boolean)).size;
  return (
    <>
      <Box sx={{ width: '100%', maxWidth: 1800, mx: 'auto', px: { xs: 1, sm: 1.5 }, pb: 2, boxSizing: 'border-box' }}>
        <Box sx={{ position: 'relative', overflow: 'hidden', mb: 2, p: { xs: 2, sm: 2.7 }, borderRadius: '24px', color: '#fff', background: 'linear-gradient(115deg,#12c8d8,#08a8c0)', boxShadow: '0 15px 30px -18px rgba(0,164,194,.75)' }}>
          <Box aria-hidden sx={{ position: 'absolute', width: 230, height: 230, right: -55, top: -100, border: '1px solid rgba(255,255,255,.28)', borderRadius: '50%', boxShadow: '0 0 0 34px rgba(255,255,255,.06), 0 0 0 68px rgba(255,255,255,.04)' }} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ position: 'relative', alignItems: { sm: 'center' } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1 }}><Box sx={{ display: 'grid', placeItems: 'center', width: 52, height: 52, flexShrink: 0, borderRadius: '16px', color: 'var(--gn-pink)', bgcolor: '#fff' }}><Rocket size={24}/></Box><Box><Typography component="h1" sx={{ fontSize: 23, fontWeight: 850 }}>Manage Release Notes</Typography><Typography sx={{ fontSize: 13, opacity: .95 }}>{rows.length} releases · versions {releaseVersions ? `${releaseVersions} tracked` : '—'} · {qualityChecks.length} things to check</Typography></Box></Box>
            {canAdd && <Button variant="contained" startIcon={<Plus size={17}/>} onClick={() => { setDraft({}); setSaveError(''); setOpen(true); }} sx={{ bgcolor: '#fff !important', color: '#006b7b !important', fontWeight: 800, border: '1px solid rgba(255,255,255,.95)', boxShadow: '0 5px 14px rgba(0,54,68,.28)', '&:hover': { bgcolor: '#eafcff !important', boxShadow: '0 7px 18px rgba(0,54,68,.35)' } }}>Add release</Button>}
          </Stack>
          <Box sx={{ position: 'relative', mt: 1.8, maxWidth: 780 }}><TextField fullWidth size="small" placeholder={'Ask in plain words — e.g. “issues”, “leave 1.0.6”, “dsr fixes”'} value={smartQuery} onChange={(event) => setSmartQuery(event.target.value)} slotProps={{ input: { startAdornment: <InputAdornment position="start"><Sparkles size={18}/></InputAdornment> } }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '14px' } }} /></Box>
          <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: .8, flexWrap: 'wrap', mt: 1.1, fontSize: 12.5 }}><b>Try:</b>{['issues', 'dsr', 'fixes'].map((sample) => <Chip key={sample} label={sample} clickable size="small" onClick={() => setSmartQuery(sample)} sx={{ color: '#fff', border: '1px solid rgba(255,255,255,.52)', bgcolor: 'rgba(255,255,255,.12)' }}/>)}</Box>
        </Box>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
      <Box sx={{ width: '100%', maxWidth: 1800, mx: 'auto', px: { xs: 1, sm: 1.5 }, boxSizing: 'border-box' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(4,1fr)' }, gap: 1.4, mb: 2 }}>
        {[
          { key: 'latest' as const, icon: Rocket, color: '#04b4ce', title: latest?.version ? `v${latest.version} is live` : 'No releases yet', detail: `${latest?.date ? `Latest release ${latest.date}` : 'Add the first release'} · ${releaseVersions} versions so far` },
          { key: 'fix' as const, icon: AlertTriangle, color: '#fb5c62', title: `${mustFixCount} must fix`, detail: 'Missing product, version or date' },
          { key: 'check' as const, icon: CheckCircle2, color: '#f59e0b', title: `${checkCount} to check`, detail: 'Highlights and release details' },
          { key: 'tips' as const, icon: Lightbulb, color: '#18b8cc', title: `${tipCount} tips`, detail: 'Clarify which roles changes apply to' },
        ].map(({ key, icon: Icon, color, title, detail }) => <Paper key={key} component="button" type="button" aria-pressed={summaryFilter === key} onClick={() => setSummaryFilter((current) => current === key ? null : key)} sx={{ p: 1.6, borderRadius: 3, display: 'flex', alignItems: 'center', gap: 1.2, textAlign: 'left', font: 'inherit', cursor: 'pointer', border: `1px solid ${summaryFilter === key ? color : 'var(--gn-border)'}`, boxShadow: summaryFilter === key ? `0 0 0 2px ${color}20` : 'none', transition: 'border-color .15s, box-shadow .15s', '&:hover': { borderColor: color } }}><Box sx={{ width: 40, height: 40, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 2, color, bgcolor: `${color}18` }}><Icon size={19}/></Box><Box sx={{ minWidth: 0 }}><Typography sx={{ fontSize: 14, fontWeight: 800 }}>{title}</Typography><Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{detail}</Typography></Box></Paper>)}
      </Box>
      <Paper sx={{ p: { xs: 1.6, sm: 2 }, mb: 2, borderRadius: 3, border: '1px solid var(--gn-border)' }}>
        <Typography sx={{ mb: 1.2, fontSize: 12, fontWeight: 850, letterSpacing: '.08em', color: 'var(--gn-text-2)' }}><Sparkles size={14} style={{ verticalAlign: 'middle' }}/> &nbsp; SMART QUALITY CHECK · {mustFixCount} NEEDS ATTENTION</Typography>
        {qualityChecks.length ? <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: .9 }}>{qualityChecks.map((check, index) => <Box key={`${check.kind}-${index}`} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.2, borderRadius: 2, border: '1px solid #d8edf1', borderLeft: `4px solid ${check.kind === 'CHECK' ? '#f59e0b' : '#10b8cb'}`, bgcolor: 'var(--gn-surface-2)' }}><Box sx={{ flex: 1, minWidth: 0 }}><Typography sx={{ fontSize: 10, fontWeight: 900, color: check.kind === 'CHECK' ? '#b56a00' : '#079bb4' }}>{check.kind}</Typography><Typography sx={{ fontSize: 12.5, fontWeight: 650 }}>{check.text}</Typography></Box></Box>)}</Box> : <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>All release notes look good.</Typography>}
      </Paper>
      <DataTable rows={visibleRows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="release-notes"
         dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No release notes yet" emptyHint="Publish your first release note to keep everyone in the loop." emptyAction={canAdd ? <Button variant="contained" startIcon={<Plus size={17} />} onClick={() => { setDraft({}); setOpen(true); }}>Add release</Button> : undefined} />
      </Box>
      {canAdd && <FormDialog open={open} onClose={() => setOpen(false)} icon={Rocket} title='Add release note' subtitle="Release updates are available to employees after saving."
        onSubmit={async (e) => { e.preventDefault(); setSaveError(''); if (!isVersionTwo(draft.version ?? '')) { setSaveError(RELEASE_VERSION_MESSAGE); return; } try { const saved = await legacyModuleApi.create<Row>('release-notes', draft); setRows((r) => [saved, ...r]); setDraft({}); setOpen(false); } catch (reason) { setSaveError(reason instanceof Error ? reason.message : 'Unable to save the release note.'); } }}>
        {saveError && <Alert severity="error" className="full">{saveError}</Alert>}
        {columns.filter((c) => !['id', 'updatedBy'].includes(c.key)).map((c, i) => {
          const invalidVersion = c.key === 'version' && Boolean(draft.version) && !isVersionTwo(draft.version);
          return <TextField key={c.key} className={i === 0 ? 'full' : undefined} label={c.label} type={/date/i.test(c.key) ? 'date' : 'text'} slotProps={{ inputLabel: { shrink: /date/i.test(c.key) || undefined } }} value={draft[c.key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value }))} error={invalidVersion} helperText={invalidVersion ? RELEASE_VERSION_MESSAGE : undefined} required={c.key === 'product' || c.key === 'version'} />;
        })}
      </FormDialog>}
    </>
  );
}
