import { useState, type ReactNode } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import { BadgeCheck, CheckCircle2, Hourglass, Send, ShieldCheck, ShieldX, XCircle } from 'lucide-react';
import StatusChip from '../../components/ui/StatusChip';
import { errorMessage, prettyStamp, projectTaskApi, PENDING_APPROVAL, type ProjectTask } from './projectTaskApi';

/*
 * Closing a finished task takes four steps:
 *   1. The employee clicks "Project finished": the task waits for the project manager who gave it.
 *   2. The project manager sends it to the delivery manager, with a message ("Send to delivery manager").
 *   3. The delivery manager approves it, or says it is not completed and why (it goes back to the project manager).
 *   4. After the delivery manager approves, the project manager closes it ("Close task"); the employee's DSR entries
 *      on the project are approved with it.
 */

/** Where a finished task is in the sign-off, in one short line, with the latest message. */
export function CompletionStatus({ task }: { task: ProjectTask }) {
  if (task.status !== PENDING_APPROVAL) return null;
  const line = (icon: ReactNode, text: string, tone: string, note?: string, by?: string) => (
    <Box sx={{ mt: 0.5, maxWidth: 260, fontSize: 12, whiteSpace: 'normal' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontWeight: 800, color: tone }}>{icon}{text}</Box>
      {note && <Box sx={{ color: 'var(--gn-text-2)', overflowWrap: 'anywhere' }}>“{note}”{by ? <Box component="span" sx={{ color: 'var(--gn-text-3)' }}> — {by}</Box> : null}</Box>}
    </Box>
  );
  switch (task.dmStatus) {
    case 'Requested':
      return line(<Hourglass size={13} />, task.canDmReview ? 'Waiting for your approval' : 'With the delivery manager', 'var(--gn-violet)', task.dmRequestNote, task.dmRequestedBy);
    case 'Approved':
      return line(<ShieldCheck size={13} />, `Delivery manager approved${task.canApprove ? ' · close the task' : ' · project manager to close'}`, 'var(--gn-success)', task.dmNote, task.dmReviewedBy);
    case 'Rejected':
      return line(<ShieldX size={13} />, 'Delivery manager: not completed', 'var(--gn-danger)', task.dmNote, task.dmReviewedBy);
    default:
      return line(<Hourglass size={13} />, task.canApprove ? 'Finished · send to delivery manager' : 'Waiting for the project manager', 'var(--gn-warning)');
  }
}

type Ask = { kind: 'request' | 'approve' | 'reject'; task: ProjectTask } | null;

/**
 * The buttons for a finished task, depending on who is looking and where it is: the project manager sends it to the
 * delivery manager or closes it; the delivery manager approves it or says what is missing.
 */
export function CompletionActions({ task, onDone, onError, onSendBack, iconsOnly = false }: {
  task: ProjectTask;
  /** Show the project manager's steps as approve (✓) and reject (✗) icons. */
  iconsOnly?: boolean;
  onDone: (saved: ProjectTask, message: string) => void;
  onError: (message: string) => void;
  /** Send back to the employee (the page's own reason dialog). */
  onSendBack?: (task: ProjectTask) => void;
}) {
  const [ask, setAsk] = useState<Ask>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (task.status !== PENDING_APPROVAL) return null;

  const run = async (work: () => Promise<ProjectTask>, message: (saved: ProjectTask) => string) => {
    setBusy(true);
    try {
      const saved = await work();
      onDone(saved, message(saved));
      setAsk(null);
    } catch (reason) {
      onError(errorMessage(reason, 'Unable to save this decision.'));
    } finally {
      setBusy(false);
    }
  };
  const open = (kind: NonNullable<Ask>['kind']) => { setNote(''); setAsk({ kind, task }); };
  const submit = () => {
    if (!ask) return;
    const text = note.trim();
    if (ask.kind === 'request') void run(() => projectTaskApi.requestDm(task.id, text), () => `Sent "${task.task}" (${task.employeeName}) to the delivery manager for approval.`);
    if (ask.kind === 'approve') void run(() => projectTaskApi.dmApprove(task.id, text), () => `Approved the completion of "${task.task}". The project manager can now close it.`);
    if (ask.kind === 'reject' && text) void run(() => projectTaskApi.dmReject(task.id, text), () => `Sent "${task.task}" back to the project manager as not completed.`);
  };
  const close = () => void run(() => projectTaskApi.approve(task.id), (saved) => {
    const dsr = saved.dsrApproved ?? 0;
    return `Closed "${task.task}" for ${task.employeeName}. It is now completed${dsr ? `, and ${dsr} DSR ${dsr === 1 ? 'entry was' : 'entries were'} approved too` : ''}.${saved.projectClosed ? ' All tasks of this project are done, so the project is closed.' : ''}`;
  });

  let buttons: ReactNode = null;
  if (task.canDmReview) {
    buttons = (
      <>
        <Tooltip title="Completed: approve, and let the project manager close it"><span><IconButton size="small" color="success" disabled={busy} onClick={() => open('approve')} aria-label="Approve completion"><CheckCircle2 size={20} /></IconButton></span></Tooltip>
        <Tooltip title="Not completed: tell the project manager what is missing"><span><IconButton size="small" color="error" disabled={busy} onClick={() => open('reject')} aria-label="Not completed"><XCircle size={20} /></IconButton></span></Tooltip>
      </>
    );
  } else if (task.canApprove && iconsOnly) {
    // ✓ moves the task one step on (to the delivery manager, then closed); ✗ sends it back to the employee.
    const approve = task.dmStatus === 'Approved'
      ? <Tooltip title="Approve: the delivery manager approved, so close the task (Completed)"><span><IconButton size="small" color="success" disabled={busy} onClick={close} aria-label="Approve and close the task"><CheckCircle2 size={20} /></IconButton></span></Tooltip>
      : task.dmStatus === 'Requested'
        ? <Tooltip title="Waiting for the delivery manager"><span><IconButton size="small" disabled aria-label="With the delivery manager"><Hourglass size={19} /></IconButton></span></Tooltip>
        : <Tooltip title={task.dmStatus === 'Rejected' ? 'Approve again: send to the delivery manager' : 'Approve: send to the delivery manager'}><span><IconButton size="small" color="success" disabled={busy} onClick={() => open('request')} aria-label="Approve and send to the delivery manager"><CheckCircle2 size={20} /></IconButton></span></Tooltip>;
    buttons = (
      <>
        {approve}
        {onSendBack && <Tooltip title={task.dmStatus === 'Requested' ? 'With the delivery manager' : 'Reject: send back to the employee'}><span><IconButton size="small" color="error" disabled={busy || task.dmStatus === 'Requested'} onClick={() => onSendBack(task)} aria-label="Reject and send back to the employee"><XCircle size={20} /></IconButton></span></Tooltip>}
      </>
    );
  } else if (task.canApprove) {
    if (task.dmStatus === 'Approved') {
      buttons = <Tooltip title="The delivery manager approved: close the employee's task"><span><Button size="small" variant="contained" color="success" disabled={busy} startIcon={<BadgeCheck size={15} />} onClick={close} sx={{ whiteSpace: 'nowrap' }}>Close task</Button></span></Tooltip>;
    } else if (task.dmStatus === 'Requested') {
      buttons = <StatusChip label="With delivery manager" tone="violet" />;
    } else {
      buttons = (
        <>
          <Tooltip title="Tell the delivery manager this task is completed"><span><Button size="small" variant="contained" disabled={busy} startIcon={<Send size={14} />} onClick={() => open('request')} sx={{ whiteSpace: 'nowrap' }}>{task.dmStatus === 'Rejected' ? 'Send again' : 'Send to delivery manager'}</Button></span></Tooltip>
          {onSendBack && <Tooltip title="Not finished: send back to the employee"><span><IconButton size="small" color="error" disabled={busy} onClick={() => onSendBack(task)} aria-label="Send back to employee"><XCircle size={20} /></IconButton></span></Tooltip>}
        </>
      );
    }
  }
  if (!buttons) return null;

  const titles = { request: 'Send to delivery manager', approve: 'Approve this completion?', reject: 'Not completed yet?' } as const;
  const labels = { request: 'Message to the delivery manager (optional)', approve: 'Message to the project manager (optional)', reject: 'What is not completed? *' } as const;
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
      {buttons}
      <Dialog open={Boolean(ask)} onClose={() => !busy && setAsk(null)} fullWidth maxWidth="sm">
        <DialogTitle>{ask ? titles[ask.kind] : ''}</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1.5, color: 'var(--gn-text-3)', fontSize: 13.5 }}>
            “{task.task}” · {task.employeeName}{task.projectName ? ` · ${task.projectName}` : ''}
            {task.completedOn ? ` · finished ${task.completedOn}` : ''}
          </Typography>
          {ask?.kind !== 'request' && task.dmRequestNote && (
            <Box sx={{ mb: 1.5, p: 1.2, borderRadius: '10px', bgcolor: 'var(--gn-surface-2)', fontSize: 13 }}>
              <b>{task.dmRequestedBy || 'Project manager'}</b> <Box component="span" sx={{ color: 'var(--gn-text-3)' }}>{prettyStamp(task.dmRequestedAt)}</Box>
              <Box sx={{ whiteSpace: 'pre-wrap' }}>{task.dmRequestNote}</Box>
            </Box>
          )}
          {ask?.kind === 'request' && task.dmStatus === 'Rejected' && task.dmNote && (
            <Box sx={{ mb: 1.5, p: 1.2, borderRadius: '10px', bgcolor: 'color-mix(in srgb, var(--gn-danger) 10%, transparent)', fontSize: 13 }}>
              <b>Last time the delivery manager said:</b> <Box sx={{ whiteSpace: 'pre-wrap' }}>{task.dmNote}</Box>
            </Box>
          )}
          <TextField autoFocus fullWidth multiline minRows={3} label={ask ? labels[ask.kind] : ''} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={ask?.kind === 'reject' ? 'e.g. UAT sign-off from the client is still pending.' : ask?.kind === 'request' ? 'e.g. All deliverables handed over and tested.' : ''}
            slotProps={{ htmlInput: { maxLength: 500 } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsk(null)} disabled={busy}>Cancel</Button>
          <Button variant="contained" color={ask?.kind === 'reject' ? 'error' : ask?.kind === 'approve' ? 'success' : 'primary'}
            disabled={busy || (ask?.kind === 'reject' && !note.trim())} onClick={submit}>
            {ask?.kind === 'request' ? 'Send' : ask?.kind === 'approve' ? 'Approve' : 'Send back'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
