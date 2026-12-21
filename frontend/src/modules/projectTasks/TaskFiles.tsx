import { useState } from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import { FileSpreadsheet, FileText, Paperclip, X } from 'lucide-react';
import { errorMessage, projectTaskApi, type TaskFile } from './projectTaskApi';

const MAX_FILES = 5;
const MAX_MB = 10;

const sizeLabel = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const FileIcon = ({ name }: { name: string }) => (/\.pdf$/i.test(name) ? <FileText size={15} /> : <FileSpreadsheet size={15} />);

/** The files of one entry; clicking one downloads it. */
export function TaskFileLinks({ files }: { files: TaskFile[] }) {
  const [error, setError] = useState('');
  if (!files.length) return null;
  const download = async (file: TaskFile) => {
    setError('');
    try {
      await projectTaskApi.downloadFile(file);
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to download this file.'));
    }
  };
  return (
    <Box sx={{ display: 'grid', justifyItems: 'start' }}>
      {files.map((file) => (
        <Button key={file.id} size="small" title={`Download ${file.name}`} startIcon={<FileIcon name={file.name} />} onClick={() => void download(file)}
          sx={{ p: 0.3, minWidth: 0, textAlign: 'left', textTransform: 'none', overflowWrap: 'anywhere' }}>{file.name}</Button>
      ))}
      {error && <Typography role="alert" sx={{ fontSize: 12.5, color: 'var(--gn-danger)' }}>{error}</Typography>}
    </Box>
  );
}

interface PickerProps {
  /** Files already saved on the entry. */
  saved: TaskFile[];
  added: File[];
  onAdd: (files: File[]) => void;
  onRemoveSaved: (id: number) => void;
  onRemoveAdded: (index: number) => void;
}

/** Lets the employee attach Excel and PDF files to an entry. They are sent when the entry is saved. */
export function TaskFilePicker({ saved, added, onAdd, onRemoveSaved, onRemoveAdded }: PickerProps) {
  const [error, setError] = useState('');
  const choose = (chosen: File[]) => {
    const wrong = chosen.find((file) => !/\.(xlsx|xls|pdf)$/i.test(file.name));
    const large = chosen.find((file) => file.size > MAX_MB * 1024 * 1024);
    if (wrong) setError(`${wrong.name} is not an Excel or PDF file.`);
    else if (large) setError(`${large.name} is larger than ${MAX_MB} MB.`);
    else if (saved.length + added.length + chosen.length > MAX_FILES) setError(`You can attach up to ${MAX_FILES} files.`);
    else { setError(''); onAdd(chosen); }
  };
  const rows = [
    ...saved.map((file) => ({ key: `saved-${file.id}`, name: file.name, size: file.size, remove: () => onRemoveSaved(file.id) })),
    ...added.map((file, index) => ({ key: `added-${index}`, name: file.name, size: file.size, remove: () => onRemoveAdded(index) })),
  ];
  return (
    <Box sx={{ display: 'grid', gap: 0.8 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2 }}>
        <Button component="label" size="small" variant="outlined" startIcon={<Paperclip size={15} />}>
          Attach Excel or PDF
          <input hidden multiple type="file" accept=".xlsx,.xls,.pdf" onChange={(event) => { choose([...(event.target.files ?? [])]); event.target.value = ''; }} />
        </Button>
        <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>Up to {MAX_FILES} files, {MAX_MB} MB each</Typography>
      </Box>
      {rows.map((row) => (
        <Box key={row.key} sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1.2, border: '1px solid var(--gn-border)', borderRadius: '10px' }}>
          <FileIcon name={row.name} />
          <Typography sx={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{row.name}</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)', whiteSpace: 'nowrap' }}>{sizeLabel(row.size)}</Typography>
          <IconButton size="small" aria-label={`Remove ${row.name}`} onClick={() => { setError(''); row.remove(); }}><X size={15} /></IconButton>
        </Box>
      ))}
      {error && <Typography role="alert" sx={{ fontSize: 13, color: 'var(--gn-danger)' }}>{error}</Typography>}
    </Box>
  );
}
