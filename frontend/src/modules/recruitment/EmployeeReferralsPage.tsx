import { useEffect, useState } from 'react';
import { Alert, Button, TextField } from '@mui/material';
import { Plus, UserPlus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { useLegacyModule } from '../../hooks/useLegacyModule';
import { legacyModuleApi } from '../../api/authApi';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'date', label: 'Date', value: (r) => r['date'] ?? '' },
  { key: 'empName', label: 'Referred by', value: (r) => r['empName'] ?? '' },
  { key: 'candidate', label: 'Candidate', value: (r) => r['candidate'] ?? '' },
  { key: 'email', label: 'Email', value: (r) => r['email'] ?? '', hidden: true },
  { key: 'contact', label: 'Contact', value: (r) => r['contact'] ?? '', hidden: true },
  { key: 'company', label: 'Current company', value: (r) => r['company'] ?? '' },
  { key: 'yoe', label: 'Experience', value: (r) => r['yoe'] ?? '' },
  { key: 'skills', label: 'Skills', value: (r) => r['skills'] ?? '', hidden: true },
  { key: 'source', label: 'Referral source', value: (r) => r['source'] ?? '', hidden: true },
  { key: 'shortlist', label: 'Shortlist status', value: (r) => r['shortlistStatus'] ?? '' },
];

export default function EmployeeReferralsPage() {
  const { rows: serverRows, loading, error } = useLegacyModule<Row>('referrals');
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Row>({});
  const [saveError, setSaveError] = useState('');
  useEffect(() => setRows(serverRows), [serverRows]);
  return (
    <>
      <PageHeader icon={UserPlus} title="Employee referrals" subtitle="Refer great people you know — track every referral here." tone="var(--gn-violet)" actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setOpen(true)}>Add referral</Button>} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="employee-referrals"
        filters={[{ key: 'empName', label: 'Referred by', value: (r) => String(r['empName'] ?? '') }]} dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No referrals yet" emptyHint="Know someone who would be a great fit? Add a referral to get started." emptyAction={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setOpen(true)}>Add referral</Button>} />
      <FormDialog open={open} onClose={() => setOpen(false)} icon={UserPlus} title="Add referral" subtitle="Saved to MySQL under your employee profile."
        onSubmit={async (e) => { e.preventDefault(); setSaveError(''); try { const saved = await legacyModuleApi.create<Row>('referrals', draft); setRows((r) => [saved, ...r]); setDraft({}); setOpen(false); } catch (reason) { setSaveError(reason instanceof Error ? reason.message : 'Unable to save the referral.'); } }}>
        {columns.filter((c) => !/action|sl\./i.test(c.label)).map((c, i) => (
          <TextField key={c.key} className={i === 0 ? 'full' : undefined} label={c.label} type={/date/i.test(c.key) ? 'date' : 'text'} slotProps={{ inputLabel: { shrink: /date/i.test(c.key) || undefined } }} value={draft[c.key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [c.key]: e.target.value }))} required={c.key === 'candidate'} />
        ))}
      </FormDialog>
    </>
  );
}
