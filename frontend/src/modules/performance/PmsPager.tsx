import { TablePagination } from '@mui/material';

const PAGE_SIZES = [25, 50, 100, 200];

/** Rows-per-page (25/50/100/200) with previous / next, first / last page buttons. */
export default function PmsPager({ count, page, rowsPerPage, onPage, onRowsPerPage }: {
  count: number; page: number; rowsPerPage: number; onPage: (page: number) => void; onRowsPerPage: (size: number) => void;
}) {
  return (
    <TablePagination component="div" count={count} page={page} rowsPerPage={rowsPerPage} rowsPerPageOptions={PAGE_SIZES}
      onPageChange={(_, p) => onPage(p)} onRowsPerPageChange={(e) => { onRowsPerPage(Number(e.target.value)); onPage(0); }}
      showFirstButton showLastButton labelRowsPerPage="Rows per page"
      labelDisplayedRows={({ from, to, count: total }) => `${from}–${to} of ${total}`}
      sx={{ border: 0, overflow: 'visible', '& .MuiTablePagination-toolbar': { px: 0, minHeight: 40 }, '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': { fontSize: 13, fontWeight: 600 } }} />
  );
}
