import { useEffect, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import { BellRing } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { popupApi, type LoginPopupRow } from '../api/authApi';

/** Shows, once after login, the projects and tasks this person was given since they last clicked Got it. */
export default function LoginPopup() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<LoginPopupRow[]>([]);

  useEffect(() => {
    let alive = true;
    popupApi.mine().then((data) => { if (alive) setRows(data); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const close = (path?: string) => {
    setRows([]);
    popupApi.markSeen().catch(() => undefined);
    if (path) navigate(path);
  };

  const firstPath = rows.find((row) => row.path)?.path;
  return (
    <Dialog open={rows.length > 0} onClose={() => close()} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <BellRing size={20} /> {rows.length === 1 ? 'You have a new assignment' : `You have ${rows.length} new assignments`}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          {rows.map((row) => (
            <Box key={row.id} sx={{ p: 1.5, borderRadius: 1.5, border: 1, borderColor: 'divider' }}>
              <Typography sx={{ fontWeight: 700 }}>{row.title}</Typography>
              {row.message && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{row.message}</Typography>}
              {row.createdAt && <Typography variant="caption" color="text.secondary">{row.createdAt}</Typography>}
            </Box>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        {firstPath && <Button onClick={() => close(firstPath)}>Open</Button>}
        <Button variant="contained" onClick={() => close()}>Got it</Button>
      </DialogActions>
    </Dialog>
  );
}
