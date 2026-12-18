import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import { House, Send } from 'lucide-react';
import { workforceApi } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../contexts/useAuth';

export default function WfhApplicationPage() {
  const { user } = useAuth();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [projectName, setProjectName] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!startDate || !endDate || endDate < startDate || !reason.trim()) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      let days = 0;
      for (const date = new Date(`${startDate}T00:00:00`); date <= new Date(`${endDate}T00:00:00`); date.setDate(date.getDate() + 1)) {
        if (date.getDay() !== 0 && date.getDay() !== 6) days += 1;
      }
      await workforceApi.submitWfh({ startDate, endDate, numberOfDays: String(Math.max(days, 1)), reason: reason.trim(), projectName: projectName.trim() });
      setStartDate(''); setEndDate(''); setProjectName(''); setReason('');
      setSuccess('Your WFH request was submitted. Track it from the WFH module.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to submit your WFH request.');
    } finally { setSaving(false); }
  };

  return <>
    <PageHeader icon={House} title="WFH Request" subtitle="Request work from home and provide the dates and project details." tone="var(--gn-accent)" />
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {success && <Alert severity="success" onClose={() => setSuccess('')} sx={{ mb: 2 }}>{success}</Alert>}
    {user?.role !== 'EMPLOYEE' ? <Alert severity="info">WFH requests can be submitted from an employee account.</Alert> : (
      <Box component="form" onSubmit={submit} sx={{ maxWidth: 900, p: { xs: 2, md: 3 }, border: '1px solid var(--gn-border)', borderRadius: '20px', bgcolor: 'var(--gn-surface)', boxShadow: 'var(--gn-shadow-sm)' }}>
        <Typography sx={{ mb: 2, color: 'var(--gn-text-2)', fontSize: 14 }}>Choose your WFH dates and add a reason for your reporting manager.</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
          <TextField label="Start Date" type="date" required value={startDate} onChange={(event) => { setStartDate(event.target.value); if (!endDate || endDate < event.target.value) setEndDate(event.target.value); }} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField label="End Date" type="date" required value={endDate} onChange={(event) => setEndDate(event.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: startDate } }} />
          <TextField label="Project Name (optional)" value={projectName} onChange={(event) => setProjectName(event.target.value)} />
          <TextField label="WFH Reason" required value={reason} onChange={(event) => setReason(event.target.value)} multiline minRows={2} />
          <Box sx={{ gridColumn: { sm: '1 / -1' }, display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" variant="contained" disabled={saving || !startDate || !endDate || endDate < startDate || !reason.trim()} startIcon={<Send size={16} />}>
              {saving ? 'Submitting…' : 'Submit WFH Request'}
            </Button>
          </Box>
        </Box>
      </Box>
    )}
  </>;
}
