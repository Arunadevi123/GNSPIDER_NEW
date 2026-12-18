import { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField, Tooltip } from '@mui/material';
import { Check, ClipboardCheck, X } from 'lucide-react';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { repairLeaveText } from './leaveSmart';

interface LeaveRequest {
  id: number;
  employee: string;
  start: string;
  end: string;
  type: string;
  days: number;
  reason: string;
  status: string;
  rejectReason: string;
}

const isPending = (status: string) => /pending|submitted|requested/i.test(status);
const formatDate = (value: string) => value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export default function LeaveApprovalsPage() {
  const [rows, setRows] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [month, setMonth] = useState('');
  const [review, setReview] = useState<LeaveRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = () => {
    setLoading(true);
    setError('');
    const now = new Date();
    const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    return workforceApi.leaveRequests(month || undefined).then((records: WorkforceRecord[]) => {
      setRows(records.map((record) => ({
      id: Number(record.id), employee: String(record.employeeName ?? '').trim(),
      start: String(record.startDate ?? '').slice(0, 10), end: String(record.endDate ?? record.startDate ?? '').slice(0, 10),
      type: String(record.leaveType ?? 'Leave'), days: Number(record.numberOfDays ?? 0),
      reason: repairLeaveText(record.reason), status: String(record.status ?? 'Request Pending'), rejectReason: repairLeaveText(record.rejectReason),
      })).sort((a, b) => Number(b.start.slice(0, 7) === currentMonth) - Number(a.start.slice(0, 7) === currentMonth)
        || Number(isPending(b.status)) - Number(isPending(a.status))
        || b.start.localeCompare(a.start)));
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load leave requests.')).finally(() => setLoading(false));
  };

  useEffect(() => { void load(); }, [month]);

  const pendingCount = useMemo(() => rows.filter((row) => isPending(row.status)).length, [rows]);
  const decide = async (row: LeaveRequest, status: 'APPROVED' | 'REJECTED', reason = '') => {
    setError(''); setBusyId(row.id);
    try {
      await workforceApi.decideLeave(row.id, status, reason);
      setRows((current) => current.map((item) => item.id === row.id ? {
        ...item, status: status === 'APPROVED' ? 'Approved by Manager' : 'Rejected by Manager', rejectReason: reason,
      } : item));
      setNotice(`${status === 'APPROVED' ? 'Approved' : 'Rejected'} ${row.employee}'s ${row.type.toLowerCase()} request.`);
      setReview(null); setRejectReason('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save the decision.');
    } finally { setBusyId(null); }
  };

  const columns: Column<LeaveRequest>[] = [
    { key: 'employee', label: 'Employee', value: (row) => row.employee, render: (row) => <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Avatar sx={{ width: 32, height: 32, fontSize: 12, fontWeight: 800, background: 'var(--gn-gradient)' }}>{row.employee.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</Avatar><Box sx={{ fontWeight: 750 }}>{row.employee}</Box></Box> },
    { key: 'dates', label: 'Dates', value: (row) => `${row.start} ${row.end}`, render: (row) => <Box sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{row.start === row.end ? formatDate(row.start) : `${formatDate(row.start)} – ${formatDate(row.end)}`}</Box> },
    { key: 'type', label: 'Leave type', value: (row) => row.type },
    { key: 'days', label: 'Days', value: (row) => row.days, align: 'center' },
    { key: 'reason', label: 'Reason', value: (row) => row.reason, long: true },
    { key: 'status', label: 'Status', value: (row) => row.status, render: (row) => <Tooltip title={row.rejectReason ? `Reason: ${row.rejectReason}` : ''}><span><StatusChip label={row.status} /></span></Tooltip> },
  ];

  return <>
    <PageHeader icon={ClipboardCheck} title="Leave approvals" subtitle={loading ? 'Loading requests…' : `${pendingCount} request${pendingCount === 1 ? '' : 's'} waiting for review`} />
    {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
    {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
    <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.2 }}>
      <TextField type="month" size="small" label="Filter by month" value={month} onChange={(event) => setMonth(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      {month && <Button onClick={() => setMonth('')}>Show all months</Button>}
    </Box>
    <DataTable rows={rows} columns={columns} loading={loading} exportName="leave-approvals" getKey={(row) => String(row.id)} pageSizes={[25, 50, 100]}
      filters={[{ key: 'type', label: 'Leave type', value: (row) => row.type }, { key: 'status', label: 'Status', value: (row) => row.status }]}
      dateFilter={{ label: 'Start date', value: (row) => row.start }} searchPlaceholder="Search employee or reason…"
      rowActions={(row) => {
        const pending = isPending(row.status);
        return <Box sx={{ display: 'flex', gap: 0.3 }}>
        <Tooltip title={pending ? 'Approve' : 'Already reviewed'}><span><IconButton size="small" color="success" disabled={!pending || busyId === row.id} onClick={() => void decide(row, 'APPROVED')} aria-label="Approve leave"><Check size={17} /></IconButton></span></Tooltip>
        <Tooltip title={pending ? 'Reject' : 'Already reviewed'}><span><IconButton size="small" disabled={!pending || busyId === row.id} onClick={() => { setReview(row); setRejectReason(''); }} aria-label="Reject leave"><X size={17} /></IconButton></span></Tooltip>
        </Box>;
      }}
      emptyTitle="No leave requests" emptyHint="Leave requests will appear here when employees apply." />
    <Dialog open={Boolean(review)} onClose={() => !busyId && setReview(null)} fullWidth maxWidth="sm">
      <DialogTitle>Reject leave request</DialogTitle>
      <DialogContent>
        <Box sx={{ mb: 1.5, color: 'var(--gn-text-2)' }}>{review?.employee} · {review?.type} · {review && (review.start === review.end ? formatDate(review.start) : `${formatDate(review.start)} – ${formatDate(review.end)}`)}</Box>
        <TextField autoFocus fullWidth multiline minRows={3} label="Reason for rejection" value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} />
      </DialogContent>
      <DialogActions sx={{ p: 2.5, pt: 0 }}>
        <Button onClick={() => setReview(null)} disabled={Boolean(busyId)}>Cancel</Button>
        <Button color="error" variant="contained" disabled={!rejectReason.trim() || Boolean(busyId)} onClick={() => review && void decide(review, 'REJECTED', rejectReason.trim())} startIcon={busyId ? <CircularProgress size={16} color="inherit" /> : undefined}>Reject request</Button>
      </DialogActions>
    </Dialog>
  </>;
}
