import { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Box, Button, CircularProgress, InputBase, Typography } from '@mui/material';
import { ArrowRight, Check, CheckCheck, Clock, Inbox, Keyboard, ShieldAlert, ShieldCheck, UserCog, X } from 'lucide-react';
import { profileChangeRequestApi, type ProfileChangeRequest } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import { InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';

const labelFor = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
/** Fields that move money or identity get a closer look. */
const SENSITIVE = /bank|account|ifsc|pan|aadhaar|aadhar|passport|salary|uan|pf|email|mobile|phone|dob|birth|name/i;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
const ago = (iso: string) => {
  if (!iso) return '—';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};
const QUICK_NOTES = ['Verified with documents', 'Please attach proof', 'Value looks incorrect', 'Contact HR to discuss'];

type Assessed = ProfileChangeRequest & { fields: string[]; sensitive: string[]; ageDays: number };

export default function ProfileChangeApprovalsPage() {
  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState<'' | 'APPROVED' | 'REJECTED' | 'BULK'>('');
  const [filter, setFilter] = useState<'all' | 'sensitive' | 'safe' | 'old'>('all');
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [done, setDone] = useState(0);

  const refresh = () => {
    setLoading(true);
    profileChangeRequestApi.listPending()
      .then(setRequests)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load profile change requests.'))
      .finally(() => setLoading(false));
  };
  useEffect(refresh, []);

  const assessed = useMemo<Assessed[]>(() => requests.map((r) => {
    const fields = Object.keys(r.changes ?? {});
    return { ...r, fields, sensitive: fields.filter((f) => SENSITIVE.test(f)), ageDays: r.submittedAt ? Math.floor((Date.now() - new Date(r.submittedAt).getTime()) / 86400000) : 0 };
  }).sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || '')), [requests]);

  const queue = assessed.filter((r) => filter === 'sensitive' ? r.sensitive.length > 0 : filter === 'safe' ? r.sensitive.length === 0 : filter === 'old' ? r.ageDays > 7 : true);
  const selected = queue.find((r) => r.id === selectedId) ?? queue[0] ?? null;
  const safe = assessed.filter((r) => r.sensitive.length === 0);
  const old = assessed.filter((r) => r.ageDays > 7).length;

  const decide = async (status: 'APPROVED' | 'REJECTED') => {
    if (!selected) return;
    setSaving(status); setError('');
    try {
      await profileChangeRequestApi.review(selected.id, status, comment);
      const idx = queue.findIndex((r) => r.id === selected.id);
      setSelectedId(queue[idx + 1]?.id ?? queue[idx - 1]?.id ?? null);
      setRequests((list) => list.filter((r) => r.id !== selected.id));
      setComment(''); setDone((d) => d + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to review this request.');
    } finally { setSaving(''); }
  };

  const approveSafe = async () => {
    setSaving('BULK'); setError('');
    try {
      for (const r of safe) await profileChangeRequestApi.review(r.id, 'APPROVED', 'Approved in bulk — no sensitive fields');
      setDone((d) => d + safe.length); setConfirmBulk(false); refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Bulk approval stopped part-way.'); refresh();
    } finally { setSaving(''); }
  };

  // Keyboard: J/K move, A approve, R reject (ignored while typing a comment).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea') || saving) return;
      const idx = queue.findIndex((r) => r.id === selected?.id);
      if (e.key === 'j' || e.key === 'ArrowDown') { setSelectedId(queue[Math.min(queue.length - 1, idx + 1)]?.id ?? null); setComment(''); }
      else if (e.key === 'k' || e.key === 'ArrowUp') { setSelectedId(queue[Math.max(0, idx - 1)]?.id ?? null); setComment(''); }
      else if (e.key === 'a') void decide('APPROVED');
      else if (e.key === 'r') void decide('REJECTED');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <PageHeader icon={UserCog} title="Profile approvals" subtitle={loading ? 'Loading the queue…' : assessed.length ? `${assessed.length} change request${assessed.length === 1 ? '' : 's'} waiting · oldest first` : 'Queue is clear'}
        actions={safe.length > 0 && !confirmBulk ? <Button variant="contained" startIcon={<CheckCheck size={17} />} onClick={() => setConfirmBulk(true)}>Approve {safe.length} low-risk</Button>
          : confirmBulk ? <Box sx={{ display: 'flex', gap: 1 }}><Button variant="outlined" onClick={() => setConfirmBulk(false)} disabled={saving === 'BULK'}>Cancel</Button><Button variant="contained" color="success" onClick={approveSafe} disabled={saving === 'BULK'} startIcon={saving === 'BULK' ? <CircularProgress size={15} color="inherit" /> : <Check size={17} />}>Confirm — approve {safe.length}</Button></Box> : undefined} />
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Inbox} tone="var(--gn-primary)" title={`${assessed.length} in queue`} detail={done ? `${done} reviewed this session` : 'Everything waiting for HR'} active={filter === 'all'} onClick={() => setFilter('all')} />
        <InsightCard icon={ShieldAlert} tone="var(--gn-danger)" title={`${assessed.length - safe.length} touch sensitive data`} detail="Bank, ID, contact or name fields" active={filter === 'sensitive'} onClick={() => setFilter((f) => (f === 'sensitive' ? 'all' : 'sensitive'))} />
        <InsightCard icon={ShieldCheck} tone="var(--gn-success)" title={`${safe.length} low-risk`} detail="Safe to approve quickly" active={filter === 'safe'} onClick={() => setFilter((f) => (f === 'safe' ? 'all' : 'safe'))} />
        <InsightCard icon={Clock} tone="var(--gn-warning)" title={`${old} older than a week`} detail="Employees are waiting on these" active={filter === 'old'} onClick={() => setFilter((f) => (f === 'old' ? 'all' : 'old'))} />
      </Box>

      {loading ? <Box sx={{ ...panelSx, minHeight: 260, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>
        : !queue.length ? (
          <Box sx={{ ...panelSx, py: 7, textAlign: 'center' }}>
            <Box sx={{ width: 74, height: 74, mx: 'auto', mb: 2, borderRadius: '24px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)', animation: 'gn-pop .5s ease both' }}><CheckCheck size={34} /></Box>
            <Typography sx={{ fontSize: 20, fontWeight: 800 }}>{filter === 'all' ? 'All caught up' : 'Nothing in this group'}</Typography>
            <Typography sx={{ color: 'var(--gn-text-3)', mt: 0.5 }}>{filter === 'all' ? 'New profile change requests will appear here.' : 'Pick another card above to see the rest of the queue.'}</Typography>
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '340px 1fr' }, gap: 2, alignItems: 'start' }}>
            <Box sx={{ ...panelSx, p: 1.2, maxHeight: { md: 640 }, overflow: 'auto' }}>
              <Typography sx={{ ...panelTitle, px: 1, pt: 0.8 }}>Queue · {queue.length}</Typography>
              {queue.map((r, i) => {
                const active = r.id === selected?.id;
                return (
                  <Box key={r.id} component="button" type="button" onClick={() => { setSelectedId(r.id); setComment(''); }}
                    sx={{ width: '100%', display: 'flex', gap: 1.3, alignItems: 'center', p: 1.3, mb: 0.6, border: '1.5px solid', borderColor: active ? 'var(--gn-primary)' : 'transparent', borderRadius: '14px', bgcolor: active ? 'var(--gn-primary-soft)' : 'transparent', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit', animation: 'gn-fade-up .35s ease both', animationDelay: `${Math.min(i, 10) * 30}ms`, '&:hover': { bgcolor: active ? 'var(--gn-primary-soft)' : 'var(--gn-surface-2)' } }}>
                    <Avatar sx={{ width: 40, height: 40, fontSize: 14, fontWeight: 800, background: 'var(--gn-gradient)' }}>{initials(r.employeeName || '')}</Avatar>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography noWrap sx={{ fontWeight: 800, fontSize: 14 }}>{r.employeeName || '—'}</Typography>
                      <Typography noWrap sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.employeeId} · {r.fields.length} field{r.fields.length === 1 ? '' : 's'} · {ago(r.submittedAt)}</Typography>
                    </Box>
                    {r.sensitive.length > 0 ? <ShieldAlert size={17} color="var(--gn-danger)" /> : <ShieldCheck size={17} color="var(--gn-success)" />}
                  </Box>
                );
              })}
            </Box>

            {selected && (
              <Box key={selected.id} sx={{ ...panelSx, p: 0, overflow: 'hidden', animation: 'gn-fade-up .35s ease both' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, p: 2.4, borderBottom: '1px solid var(--gn-border)' }}>
                  <Avatar sx={{ width: 54, height: 54, fontSize: 18, fontWeight: 800, background: 'var(--gn-gradient)' }}>{initials(selected.employeeName || '')}</Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontSize: 20, fontWeight: 800 }}>{selected.employeeName}</Typography>
                    <Typography sx={{ color: 'var(--gn-text-3)', fontSize: 13 }}>{selected.employeeId} · submitted {selected.submittedAt ? new Date(selected.submittedAt).toLocaleString() : '—'}</Typography>
                  </Box>
                  <Box sx={{ px: 1.4, py: 0.6, borderRadius: '99px', fontSize: 12.5, fontWeight: 800, color: selected.sensitive.length ? 'var(--gn-danger)' : 'var(--gn-success)', bgcolor: selected.sensitive.length ? 'color-mix(in srgb, var(--gn-danger) 12%, transparent)' : 'color-mix(in srgb, var(--gn-success) 12%, transparent)' }}>
                    {selected.sensitive.length ? `Check carefully · ${selected.sensitive.length} sensitive` : 'Low risk'}
                  </Box>
                </Box>

                <Box sx={{ p: 2.4, display: 'grid', gap: 1.2 }}>
                  {selected.fields.map((key) => {
                    const before = selected.currentValues?.[key] || '';
                    const after = selected.changes[key] || '';
                    const hot = SENSITIVE.test(key);
                    return (
                      <Box key={key} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '170px 1fr 28px 1fr' }, alignItems: 'center', gap: 1.2, p: 1.4, borderRadius: '14px', border: '1px solid', borderColor: hot ? 'color-mix(in srgb, var(--gn-danger) 35%, var(--gn-border))' : 'var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
                        <Typography sx={{ fontWeight: 800, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 0.6 }}>{hot && <ShieldAlert size={14} color="var(--gn-danger)" />}{labelFor(key)}</Typography>
                        <Box sx={{ px: 1.2, py: 0.8, borderRadius: '10px', bgcolor: 'var(--gn-surface)', color: 'var(--gn-text-3)', textDecoration: before ? 'line-through' : 'none', overflowWrap: 'anywhere', fontSize: 13.5 }}>{before || 'empty'}</Box>
                        <Box sx={{ display: { xs: 'none', sm: 'grid' }, placeItems: 'center', color: 'var(--gn-primary)' }}><ArrowRight size={18} /></Box>
                        <Box sx={{ px: 1.2, py: 0.8, borderRadius: '10px', bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-text)', fontWeight: 750, overflowWrap: 'anywhere', fontSize: 13.5 }}>{after || 'empty'}</Box>
                      </Box>
                    );
                  })}

                  <Box sx={{ mt: 1 }}>
                    <Typography sx={{ ...panelTitle, mb: 1 }}>Note to employee (optional)</Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mb: 1 }}>
                      {QUICK_NOTES.map((n) => <Box key={n} component="button" type="button" onClick={() => setComment(n)} sx={{ px: 1.3, py: 0.5, borderRadius: '99px', border: '1px solid', borderColor: comment === n ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: comment === n ? 'var(--gn-primary-soft)' : 'var(--gn-surface)', color: 'var(--gn-text-2)', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{n}</Box>)}
                    </Box>
                    <InputBase multiline minRows={2} fullWidth value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a short note…" sx={{ p: 1.4, borderRadius: '14px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', fontSize: 14, '&.Mui-focused': { borderColor: 'var(--gn-primary)' } }} />
                  </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, px: 2.4, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
                  <Typography sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', gap: 0.6, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}><Keyboard size={14} /> A approve · R reject · J/K next/previous</Typography>
                  <Box sx={{ flex: 1 }} />
                  <Button variant="outlined" color="error" disabled={!!saving} onClick={() => decide('REJECTED')} startIcon={saving === 'REJECTED' ? <CircularProgress size={15} color="inherit" /> : <X size={17} />}>Reject</Button>
                  <Button variant="contained" disabled={!!saving} onClick={() => decide('APPROVED')} startIcon={saving === 'APPROVED' ? <CircularProgress size={15} color="inherit" /> : <Check size={17} />}>Approve &amp; apply</Button>
                </Box>
              </Box>
            )}
          </Box>
        )}
    </>
  );
}
