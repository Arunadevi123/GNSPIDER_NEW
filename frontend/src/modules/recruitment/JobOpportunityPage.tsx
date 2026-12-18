import { useEffect, useState } from 'react';
import { Alert, Button, TextField } from '@mui/material';
import { BriefcaseBusiness, Plus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { useLegacyModule } from '../../hooks/useLegacyModule';
import { legacyModuleApi } from '../../api/authApi';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'reqId', label: 'Request ID', value: (r) => r['requestId'] ?? '' },
  { key: 'date', label: 'Date', value: (r) => r['date'] ?? '' },
  { key: 'role', label: 'Role', value: (r) => r['role'] ?? '' },
  { key: 'yoe', label: 'Experience', value: (r) => r['yoe'] ?? '' },
  { key: 'skills', label: 'Skills', value: (r) => r['skills'] ?? '' },
  { key: 'tool', label: 'Application tool', value: (r) => r['applicationTool'] ?? '', hidden: true },
  { key: 'responsibilities', label: 'Responsibilities', value: (r) => r['responsibilities'] ?? '', hidden: true },
  { key: 'location', label: 'Location', value: (r) => r['location'] ?? '' },
  { key: 'closed', label: 'Status', value: (r) => r['status'] ?? '' },
];

export default function JobOpportunityPage() {
  const { rows: serverRows, loading, error } = useLegacyModule<Row>('job-opportunities');
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Row>({});
  const [saveError, setSaveError] = useState('');
  useEffect(() => setRows(serverRows), [serverRows]);
  return (
    <>
      <PageHeader icon={BriefcaseBusiness} title="Open positions" subtitle="Open roles and resource requests across GenNext." tone="var(--gn-primary)" actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setOpen(true)}>New position</Button>} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="open-positions"
        filters={[{ key: 'location', label: 'Location', value: (r) => String(r['location'] ?? '') }]} dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No open positions" emptyHint="Create a position to start receiving applications and referrals." emptyAction={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setOpen(true)}>New position</Button>} />
      <FormDialog open={open} onClose={() => setOpen(false)} icon={BriefcaseBusiness} title="New position" subtitle="Saved to MySQL and shown to employees and hiring teams."
        onSubmit={async (e) => { e.preventDefault(); setSaveError(''); try { const saved = await legacyModuleApi.create<Row>('job-opportunities', { requestId: draft.reqId ?? '', date: draft.date ?? '', role: draft.role ?? '', yoe: draft.yoe ?? '', skills: draft.skills ?? '', applicationTool: draft.tool ?? '', responsibilities: draft.responsibilities ?? '', location: draft.location ?? '', status: 'Open' }); setRows((r) => [saved, ...r]); setDraft({}); setOpen(false); } catch (reason) { setSaveError(reason instanceof Error ? reason.message : 'Unable to save the position.'); } }}>
        {columns.filter((c) => !/action|sl\./i.test(c.label)).map((c, i) => (
          <TextField key={c.key} className={i === 0 ? 'full' : undefined} label={c.label} type={/date/i.test(c.key) ? 'date' : 'text'} slotProps={{ inputLabel: { shrink: /date/i.test(c.key) || undefined } }} value={draft[c.key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value }))} required={c.key === 'role'} />
        ))}
      </FormDialog>
    </>
  );
}
