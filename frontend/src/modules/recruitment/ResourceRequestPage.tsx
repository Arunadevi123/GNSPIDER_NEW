import { useEffect, useState } from 'react';
import { Alert, Button, TextField } from '@mui/material';
import { Plus, UserRoundPlus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { legacyModuleApi } from '../../api/authApi';
import { useLegacyModule } from '../../hooks/useLegacyModule';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'date', label: 'Request date', value: (r) => r['date'] ?? '' },
  { key: 'requestedBy', label: 'Requested by', value: (r) => r['requestedBy'] ?? '' },
  { key: 'role', label: 'Role', value: (r) => r['role'] ?? '' },
  { key: 'skillset', label: 'Skill set', value: (r) => r['skillset'] ?? '' },
  { key: 'yoe', label: 'Experience', value: (r) => r['yoe'] ?? '', hidden: true },
  { key: 'location', label: 'Location', value: (r) => r['location'] ?? '', hidden: true },
  { key: 'approvalStatus', label: 'Approval status', value: (r) => r['hrStatus'] ?? r['status'] ?? '', status: true },
];

export default function ResourceRequestPage() {
  const { rows: serverRows, loading, error } = useLegacyModule<Row>('resource-requests');
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Row>({});
  const [saveError, setSaveError] = useState('');
  useEffect(() => setRows(serverRows), [serverRows]);
  return (
    <>
      <PageHeader icon={UserRoundPlus} title="Resource requests" subtitle="Request new team members and follow their approval." tone="var(--gn-violet)" actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setOpen(true)}>Raise request</Button>} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="resource-requests"
        filters={[{ key: 'approvalStatus', label: 'Status', value: (r) => String(r['approvalStatus'] ?? '') }]} dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No resource requests" emptyHint="Need more hands on a project? Raise a request and track its approval here." emptyAction={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setOpen(true)}>Raise request</Button>} />
      <FormDialog open={open} onClose={() => setOpen(false)} icon={UserRoundPlus} title="Raise request" subtitle="Saved to MySQL and available to HR for review."
        onSubmit={async (e) => { e.preventDefault(); setSaveError(''); try { const saved = await legacyModuleApi.create<Row>('resource-requests', draft); setRows((r) => [saved, ...r]); setDraft({}); setOpen(false); } catch (reason) { setSaveError(reason instanceof Error ? reason.message : 'Unable to save the request.'); } }}>
        {columns.filter((c) => !/action|sl\./i.test(c.label)).map((c, i) => (
          <TextField key={c.key} className={i === 0 ? 'full' : undefined} label={c.label} type={/date/i.test(c.key) ? 'date' : 'text'} slotProps={{ inputLabel: { shrink: /date/i.test(c.key) || undefined } }} value={draft[c.key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value }))} required={c.key === 'role'} />
        ))}
      </FormDialog>
    </>
  );
}
