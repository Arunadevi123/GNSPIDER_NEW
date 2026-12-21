import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleCheck, CircleX, ClipboardCheck, Hourglass, Plus, Users, X } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import CorrectionDialog from './CorrectionDialog';
import { attendanceApi, istNow, prettyDate, statusTone, time12, type AttendanceRow } from './attendanceApi';

const APPROVE_REMARKS = ['Verified with team lead', 'Matches client visit log', 'Approved — please punch on time'];
const REJECT_REMARKS = ['No proof of work for this day', 'Times do not match the DSR', 'Please apply leave for this day'];

const requestState = (r: AttendanceRow) => (r.status === 'Request Pending' ? 'Pending' : r.requestInfo?.decision === 'APPROVED' ? 'Approved' : r.requestInfo?.decision === 'REJECTED' ? 'Rejected' : r.dayStatus);
const requestedIn = (r: AttendanceRow) => r.requestInfo?.loginTime ?? r.loginTime;
const requestedOut = (r: AttendanceRow) => r.requestInfo?.logoutTime ?? r.logoutTime;
const wasRecorded = (r: AttendanceRow) => (r.requestInfo && !r.requestInfo.legacy ? `${time12(r.requestInfo.previousLogin)} → ${time12(r.requestInfo.previousLogout)}` : 'Old system — already entered');

export default function AttendanceRequestPage() {
  const { user } = useAuth();
  const approver = ['ADMIN', 'HR', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'].includes(user?.role ?? '');
  const isAdmin = user?.role === 'ADMIN';
  const me = (user?.id ?? '').trim().toUpperCase();
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'queue' | 'mine'>(approver ? 'queue' : 'mine');
  const [focus, setFocus] = useState<'' | 'Pending' | 'Approved' | 'Rejected'>('');
  const [creating, setCreating] = useState(false);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const today = istNow().date;

  const load = useCallback(() => {
    return attendanceApi.requests().then(setRows).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load requests.')).finally(() => setLoading(false));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const scoped = useMemo(() => rows.filter((r) => {
    const own = r.employeeId.trim().toUpperCase() === me;
    return tab === 'mine' ? own : !own || isAdmin;
  }), [rows, tab, me, isAdmin]);
  const shown = useMemo(() => (focus ? scoped.filter((r) => requestState(r) === focus) : scoped), [scoped, focus]);
  const queue = useMemo(() => shown.filter((r) => r.canDecide), [shown]);
  const count = (s: string) => scoped.filter((r) => requestState(r) === s).length;
  const reviewing = rows.find((r) => r.id === reviewId) ?? null;
  const position = reviewing ? queue.findIndex((r) => r.id === reviewing.id) : -1;

  const open = (id: number | null) => { setReviewId(id); setRemark(''); };
  const decide = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!reviewing) return;
    if (decision === 'REJECTED' && !remark.trim()) { setError('Add a remark so the employee knows why it was rejected.'); return; }
    setSaving(true); setError('');
    try {
      const updated = await attendanceApi.decide(reviewing.id, decision, remark.trim());
      const remaining = queue.filter((r) => r.id !== reviewing.id);
      setRows((list) => list.map((r) => (r.id === updated.id ? { ...updated, canDecide: false } : r)));
      setNotice(`${decision === 'APPROVED' ? 'Approved' : 'Rejected'} ${reviewing.employeeName}'s correction for ${prettyDate(reviewing.date)}.`);
      open(remaining[Math.min(Math.max(0, position), remaining.length - 1)]?.id ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save the decision.'); } finally { setSaving(false); }
  };

  const columns: Column<AttendanceRow>[] = [
    { key: 'employee', label: 'Employee', value: (r) => r.employeeName, render: (r) => <NameCell name={r.employeeName} sub={r.employeeId} /> },
    { key: 'date', label: 'Date', value: (r) => r.date, render: (r) => <Box><Box sx={{ fontWeight: 800 }}>{prettyDate(r.date)}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.weekday}</Box></Box> },
    { key: 'recorded', label: 'Was recorded', value: wasRecorded, render: (r) => <Box sx={{ color: 'var(--gn-text-3)', fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }}>{wasRecorded(r)}</Box> },
    { key: 'requested', label: 'Requested', value: (r) => `${time12(requestedIn(r))} → ${time12(requestedOut(r))}`, render: (r) => <Box sx={{ fontWeight: 800, fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>{time12(requestedIn(r))} → {time12(requestedOut(r))}</Box> },
    { key: 'reason', label: 'Reason', value: (r) => r.requestInfo?.reason ?? '', long: true, width: 220 },
    { key: 'state', label: 'Status', value: (r) => requestState(r), render: (r) => <Tooltip title={r.requestInfo?.decisionRemark ? `${r.requestInfo.decidedBy}: ${r.requestInfo.decisionRemark}` : ''}><span><StatusChip label={requestState(r)} tone={statusTone(requestState(r))} /></span></Tooltip> },
    { key: 'remark', label: 'Approver remark', value: (r) => (r.requestInfo?.decisionRemark ? `${r.requestInfo.decisionRemark} — ${r.requestInfo.decidedBy}` : ''), hidden: true, long: true },
    { key: 'requestedAt', label: 'Requested on', value: (r) => r.requestInfo?.requestedAt ?? '', hidden: true },
  ];

  const pendingCount = count('Pending');
  return (
    <>
      <PageHeader icon={ClipboardCheck} title="Attendance Request" tone="var(--gn-warning)"
        subtitle={tab === 'queue' ? `${pendingCount} correction${pendingCount === 1 ? '' : 's'} waiting for a decision` : 'Ask to fix a missed or wrong punch. Your manager approves it.'}
        actions={<>
          {approver && (
            <Box sx={{ display: 'flex', p: 0.4, borderRadius: '12px', bgcolor: 'rgba(255,255,255,.22)', ':root[data-theme="dark"] &': { bgcolor: 'var(--gn-surface-3)' } }}>
              {([['queue', 'Team queue'], ['mine', 'My requests']] as const).map(([v, label]) => (
                <Button key={v} size="small" onClick={() => { setTab(v); setFocus(''); }} sx={{ borderRadius: '9px', px: 1.6, fontWeight: 800, color: tab === v ? 'var(--gn-primary-strong)' : 'var(--gn-ph-title)', bgcolor: tab === v ? 'var(--gn-surface)' : 'transparent', '&:hover': { bgcolor: tab === v ? 'var(--gn-surface)' : 'rgba(255,255,255,.15)' } }}>{label}</Button>
              ))}
            </Box>
          )}
          <Button variant="contained" startIcon={<Plus size={17} />} onClick={() => setCreating(true)}>New request</Button>
        </>} />

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Hourglass} tone="var(--gn-warning)" title={`${pendingCount} waiting`} detail={tab === 'queue' ? (queue.length ? 'Review them one by one' : 'Inbox zero') : 'Awaiting your manager'} active={focus === 'Pending'} onClick={() => setFocus((f) => (f === 'Pending' ? '' : 'Pending'))} />
        <InsightCard icon={CircleCheck} tone="var(--gn-success)" title={`${count('Approved')} approved`} detail="Times were updated" active={focus === 'Approved'} onClick={() => setFocus((f) => (f === 'Approved' ? '' : 'Approved'))} />
        <InsightCard icon={CircleX} tone="var(--gn-danger)" title={`${count('Rejected')} rejected`} detail="See the approver’s remark" active={focus === 'Rejected'} onClick={() => setFocus((f) => (f === 'Rejected' ? '' : 'Rejected'))} />
        <InsightCard icon={Users} tone="var(--gn-primary)" title={`${scoped.length} in total`} detail={tab === 'queue' ? 'Requests from your team' : 'All your requests'} active={focus === ''} onClick={() => setFocus('')} />
      </Box>

      {tab === 'queue' && queue.length > 0 && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.4 }}>
          <Button variant="contained" color="warning" endIcon={<ArrowRight size={16} />} onClick={() => open(queue[0].id)}>Review {queue.length} pending</Button>
        </Box>
      )}

      <DataTable rows={shown} columns={columns} loading={loading} getKey={(r) => String(r.id)} exportName="attendance-requests"
        filters={[{ key: 'state', label: 'Status', value: requestState }, ...(tab === 'queue' ? [{ key: 'employee', label: 'Employee', value: (r: AttendanceRow) => r.employeeName }] : [])]}
        dateFilter={{ label: 'Date', value: (r) => r.date }} searchPlaceholder="Search employee, date or reason…"
        emptyTitle={tab === 'queue' ? 'No requests from your team' : 'You have no correction requests'} emptyHint="Missed a punch? Click New request."
        rowActions={(r) => (r.canDecide
          ? <Button size="small" variant="outlined" onClick={() => open(r.id)}>Review</Button>
          : <Tooltip title="Details"><IconButton size="small" onClick={() => open(r.id)} aria-label="View request"><ArrowRight size={16} /></IconButton></Tooltip>)} />

      {/* ---------- Review popup with Previous / Next ---------- */}
      <Dialog open={reviewing !== null} onClose={() => open(null)} maxWidth="sm" fullWidth>
        {reviewing && (
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontSize: 20, fontWeight: 800 }}>{reviewing.canDecide ? 'Review correction' : 'Correction details'}</Typography>
                <Typography sx={{ fontSize: 13, opacity: 0.92 }}>{position >= 0 ? `Request ${position + 1} of ${queue.length}` : requestState(reviewing)}</Typography>
              </Box>
              <IconButton onClick={() => open(null)} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)' }}><X size={18} /></IconButton>
            </Box>
            <Box sx={{ p: 2.5, display: 'grid', gap: 2 }}>
              <NameCell name={reviewing.employeeName} sub={`${reviewing.employeeId} · ${reviewing.weekday}, ${prettyDate(reviewing.date)}`} />
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.4 }}>
                <Compare label="Was recorded" value={wasRecorded(reviewing)} />
                <Compare label="Requested" strong value={`${time12(requestedIn(reviewing))} → ${time12(requestedOut(reviewing))}`} />
              </Box>
              {reviewing.requestInfo?.reason && <Box sx={{ p: 1.6, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)' }}>REASON</Typography><Typography sx={{ color: 'var(--gn-text)' }}>{reviewing.requestInfo.reason}</Typography></Box>}
              {reviewing.requestInfo?.decisionRemark && <Alert severity={reviewing.requestInfo.decision === 'APPROVED' ? 'success' : 'error'}><b>{reviewing.requestInfo.decidedBy}</b> ({reviewing.requestInfo.decidedAt}): {reviewing.requestInfo.decisionRemark}</Alert>}
              {reviewing.canDecide && (
                <>
                  <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>
                    Approving sets these times and recalculates the day (Present / Half Day). Rejecting {reviewing.requestInfo && !reviewing.requestInfo.legacy ? 'keeps the times as they were' : 'marks this day Absent'}.
                  </Typography>
                  <TextField label="Remark (required to reject)" multiline minRows={2} value={remark} onChange={(e) => setRemark(e.target.value)} />
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.7 }}>
                    {[...APPROVE_REMARKS, ...REJECT_REMARKS].map((t) => (
                      <Box key={t} component="button" type="button" onClick={() => setRemark(t)} sx={{ px: 1.1, py: 0.35, borderRadius: '99px', border: '1px solid var(--gn-border)', bgcolor: remark === t ? 'var(--gn-primary-soft)' : 'var(--gn-surface-2)', color: 'var(--gn-text-2)', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{t}</Box>
                    ))}
                  </Box>
                </>
              )}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2.5, py: 2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
              <Button size="small" startIcon={<ChevronLeft size={16} />} disabled={position <= 0} onClick={() => open(queue[position - 1].id)}>Previous</Button>
              <Button size="small" endIcon={<ChevronRight size={16} />} disabled={position < 0 || position >= queue.length - 1} onClick={() => open(queue[position + 1].id)}>Next</Button>
              <Box sx={{ flex: 1 }} />
              {reviewing.canDecide ? (
                <>
                  <Button variant="outlined" color="error" disabled={saving} onClick={() => void decide('REJECTED')} startIcon={<X size={16} />}>Reject</Button>
                  <Button variant="contained" color="success" disabled={saving} onClick={() => void decide('APPROVED')} startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <Check size={16} />}>Approve</Button>
                </>
              ) : <StatusChip label={requestState(reviewing)} tone={statusTone(requestState(reviewing))} />}
            </Box>
          </Box>
        )}
      </Dialog>

      {creating && <CorrectionDialog today={today} onClose={() => setCreating(false)}
        onSaved={(row) => { setCreating(false); setTab('mine'); setNotice(`Correction for ${prettyDate(row.date)} sent for approval.`); void load(); }} />}
    </>
  );
}

function Compare({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Box sx={{ p: 1.4, borderRadius: '14px', border: '1px solid', borderColor: strong ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: strong ? 'var(--gn-primary-soft)' : 'var(--gn-surface)' }}>
      <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)' }}>{label.toUpperCase()}</Typography>
      <Typography sx={{ fontWeight: 800, color: 'var(--gn-text)', fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>{value}</Typography>
    </Box>
  );
}
