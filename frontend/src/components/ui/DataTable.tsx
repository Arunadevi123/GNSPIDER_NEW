import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  Box, Button, Checkbox, Drawer, IconButton, InputBase, Menu, MenuItem, Popover, TextField, Tooltip, Typography, useMediaQuery,
} from '@mui/material';
import {
  ArrowDown, ArrowUp, ArrowUpDown, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Download,
  LayoutGrid, Rows3, Rows4, Search, SearchX, Sparkles, X, type LucideIcon,
} from 'lucide-react';
import StatusChip from './StatusChip';
import { downloadXlsx } from '../../utils/xlsx';

type Cell = string | number | null | undefined;

export interface Column<T> {
  key: string;
  label: string;
  value: (row: T) => Cell;
  render?: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  /** Hidden until the user turns it on in the Columns menu (keeps the page uncluttered). */
  hidden?: boolean;
  /** Renders as a coloured status pill. */
  status?: boolean;
  /** Long text: clamp to two lines in the table, full text in the detail panel. */
  long?: boolean;
}

export interface FilterDef<T> { key: string; label: string; value: (row: T) => string; options?: string[] }
export interface StatDef<T> { label: string; icon: LucideIcon; tone: string; value?: (rows: T[]) => ReactNode; match?: (row: T) => boolean; hint?: string }

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  getKey: (row: T, index: number) => string;
  filters?: FilterDef<T>[];
  onFilterChange?: (key: string, value: string) => void;
  dateFilter?: { label: string; value: (row: T) => string };
  stats?: StatDef<T>[];
  loading?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
  emptyAction?: ReactNode;
  exportName?: string;
  exportAction?: (rows: T[]) => void;
  exportLabel?: string;
  exportExtra?: ReactNode;
  exportDisabled?: boolean;
  /** With exportAction, also offer "Download list": the rows on screen as an Excel file (exportName.xlsx). */
  exportList?: boolean;
  rowActions?: (row: T) => ReactNode;
  toolbarExtra?: ReactNode;
  searchPlaceholder?: string;
  pageSizes?: number[];
}

const display = (v: Cell) => (v === null || v === undefined || v === '' ? '—' : String(v));

/** Numbers stay numbers in Excel; everything else is shown as on screen. */
const excelValue = (v: Cell) => (typeof v === 'number' ? v : display(v));

function Pill({ active, onClick, children, onClear, icon }: { active?: boolean; onClick: (el: HTMLElement) => void; children: ReactNode; onClear?: () => void; icon?: ReactNode }) {
  return (
    <Box component="button" type="button" onClick={(e) => onClick(e.currentTarget as HTMLElement)}
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.7, height: 38, px: 1.4, borderRadius: '12px', cursor: 'pointer', fontFamily: 'inherit',
        fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', transition: 'all .16s',
        color: active ? 'var(--gn-side-active-text)' : 'var(--gn-text-2)',
        bgcolor: active ? 'var(--gn-primary-soft)' : 'var(--gn-surface)',
        border: '1px solid', borderColor: active ? 'var(--gn-primary-soft-2)' : 'var(--gn-border)',
        '&:hover': { borderColor: 'var(--gn-primary)', color: 'var(--gn-side-active-text)' },
      }}>
      {icon}
      {children}
      {active && onClear
        ? <Box component="span" role="button" aria-label="Clear filter" onClick={(e) => { e.stopPropagation(); onClear(); }} sx={{ display: 'grid', ml: 0.2, p: 0.2, borderRadius: '6px', '&:hover': { bgcolor: 'var(--gn-primary-soft-2)' } }}><X size={13} /></Box>
        : <ChevronDown size={14} />}
    </Box>
  );
}

/**
 * The one data view used across the redesigned pages:
 * stat cards (click to filter) · search · filter chips · date range · sort · column picker ·
 * table/card views · density · detail panel · CSV export · pagination.
 */
export default function DataTable<T>(props: DataTableProps<T>) {
  const { rows, columns, getKey, filters = [], onFilterChange, dateFilter, stats = [], loading, emptyTitle = 'Nothing here yet', emptyHint, emptyAction, exportName = 'export', exportAction, exportLabel = 'Export', exportExtra, exportDisabled = false, exportList = false, rowActions, toolbarExtra, searchPlaceholder = 'Search…', pageSizes = [10, 25, 50] } = props;
  const compactScreen = useMediaQuery('(max-width:760px)');
  const searchRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [range, setRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [statIndex, setStatIndex] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => new Set(columns.filter((c) => c.hidden).map((c) => c.key)));
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [dense, setDense] = useState(false);
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<T | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const options = useMemo(() => Object.fromEntries(filters.map((f) => [f.key, f.options ?? Array.from(new Set(rows.map(f.value).filter(Boolean))).sort()])), [filters, rows]);
  const visibleColumns = columns.filter((c) => !hiddenCols.has(c.key));
  const effectiveView = compactScreen ? 'cards' : view;

  const baseFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      for (const f of filters) { const want = filterValues[f.key]; if (want && f.value(row) !== want) return false; }
      if (dateFilter && (range.from || range.to)) {
        const d = (dateFilter.value(row) ?? '').slice(0, 10);
        if (range.from && d < range.from) return false;
        if (range.to && d > range.to) return false;
      }
      if (q && !columns.some((c) => display(c.value(row)).toLowerCase().includes(q))) return false;
      return true;
    });
  }, [rows, filters, filterValues, dateFilter, range, query, columns]);

  const filtered = useMemo(() => {
    const stat = statIndex !== null ? stats[statIndex] : null;
    const list = stat?.match ? baseFiltered.filter(stat.match) : baseFiltered;
    if (!sort) return list;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return list;
    return [...list].sort((a, b) => {
      const va = col.value(a); const vb = col.value(b);
      const na = Number(va); const nb = Number(vb);
      const cmp = !Number.isNaN(na) && !Number.isNaN(nb) && va !== '' && vb !== '' ? na - nb : display(va).localeCompare(display(vb), undefined, { numeric: true });
      return cmp * sort.dir;
    });
  }, [baseFiltered, statIndex, stats, sort, columns]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const activeCount = Object.values(filterValues).filter(Boolean).length + (range.from || range.to ? 1 : 0) + (query ? 1 : 0) + (statIndex !== null ? 1 : 0);

  const clearAll = () => { setQuery(''); setFilterValues({}); filters.forEach((filter) => onFilterChange?.(filter.key, '')); setRange({ from: '', to: '' }); setStatIndex(null); setPage(0); };
  const toggleSort = (key: string) => setSort((s) => (!s || s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));

  const exportCsv = () => {
    downloadXlsx(exportName, columns.map((c) => c.label), filtered.map((r) => columns.map((c) => excelValue(c.value(r)))));
  };

  const renderCell = (col: Column<T>, row: T) => {
    if (col.render) return col.render(row);
    const v = col.value(row);
    if (col.status) return <StatusChip label={display(v)} />;
    if (col.long) return <Box sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', maxWidth: 360, color: 'var(--gn-text-2)' }}>{display(v)}</Box>;
    return display(v);
  };

  const pages = (() => {
    const out: (number | '…')[] = [];
    for (let i = 0; i < pageCount; i++) {
      if (i === 0 || i === pageCount - 1 || Math.abs(i - safePage) <= 1) out.push(i);
      else if (out[out.length - 1] !== '…') out.push('…');
    }
    return out;
  })();

  const pad = dense ? 0.9 : 1.6;

  return (
    <Box>
      {/* ---------- Stat cards ---------- */}
      {stats.length > 0 && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', md: `repeat(${Math.min(stats.length, 4)},minmax(0,1fr))` }, gap: 1.5, mb: 2 }}>
          {stats.map((s, i) => {
            const Icon = s.icon;
            const active = statIndex === i;
            const value = s.value ? s.value(baseFiltered) : s.match ? baseFiltered.filter(s.match).length : baseFiltered.length;
            const clickable = Boolean(s.match);
            return (
              <Box key={s.label} component={clickable ? 'button' : 'div'} type={clickable ? 'button' : undefined}
                onClick={clickable ? () => { setStatIndex(active ? null : i); setPage(0); } : undefined}
                sx={{
                  position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', gap: 1.5, p: 1.8, textAlign: 'left', fontFamily: 'inherit', color: 'inherit',
                  borderRadius: '18px', cursor: clickable ? 'pointer' : 'default', bgcolor: 'var(--gn-surface-glass)', backdropFilter: 'blur(12px)',
                  border: '1.5px solid', borderColor: active ? s.tone : 'var(--gn-border)', boxShadow: active ? `0 14px 28px -16px ${s.tone}` : 'var(--gn-shadow-sm)',
                  animation: 'gn-fade-up .45s cubic-bezier(.2,.7,.2,1) both', animationDelay: `${i * 60}ms`, transition: 'all .2s',
                  '&:hover': clickable ? { transform: 'translateY(-2px)', borderColor: s.tone } : undefined,
                }}>
                <Box sx={{ width: 44, height: 44, flexShrink: 0, borderRadius: '13px', display: 'grid', placeItems: 'center', color: active ? '#fff' : s.tone, bgcolor: active ? s.tone : `color-mix(in srgb, ${s.tone} 14%, transparent)`, transition: 'all .2s' }}><Icon size={20} /></Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.1, color: 'var(--gn-text)' }}>{loading ? '…' : value}</Typography>
                  <Typography noWrap sx={{ fontSize: 12.5, fontWeight: 650, color: 'var(--gn-text-3)' }}>{s.label}{active ? ' · filtered' : ''}</Typography>
                  {s.hint && <Typography sx={{ mt: 0.35, fontSize: 11.5, lineHeight: 1.35, color: 'var(--gn-text-muted)' }}>{s.hint}</Typography>}
                </Box>
                {active && <Box sx={{ position: 'absolute', top: 10, right: 10, color: s.tone }}><Check size={16} /></Box>}
              </Box>
            );
          })}
        </Box>
      )}

      <Box sx={{ borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', backdropFilter: 'blur(14px)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow-sm)', overflow: 'hidden' }}>
        {/* ---------- Toolbar ---------- */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, p: { xs: 1.4, sm: 1.8 }, borderBottom: '1px solid var(--gn-border)' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: { xs: '1 1 100%', sm: '0 1 260px' }, height: 38, px: 1.3, borderRadius: '12px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', transition: 'all .18s', '&:focus-within': { borderColor: 'var(--gn-primary)', boxShadow: '0 0 0 4px var(--gn-ring)' } }}>
            <Search size={16} color="var(--gn-text-3)" />
            <InputBase inputRef={searchRef} value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder={searchPlaceholder} inputProps={{ 'aria-label': 'Search' }} sx={{ flex: 1, fontSize: 13.5, color: 'var(--gn-text)' }} />
            {query ? <IconButton size="small" onClick={() => setQuery('')} aria-label="Clear search" sx={{ p: 0.3 }}><X size={14} /></IconButton>
              : <Box component="kbd" sx={{ px: 0.7, fontSize: 11, fontWeight: 700, fontFamily: 'inherit', color: 'var(--gn-text-muted)', border: '1px solid var(--gn-border)', borderRadius: '6px' }}>/</Box>}
          </Box>

          {filters.map((f) => (
            <Pill key={f.key} active={Boolean(filterValues[f.key])} onClick={(el) => setMenu({ el, key: f.key })} onClear={() => { setFilterValues((v) => ({ ...v, [f.key]: '' })); onFilterChange?.(f.key, ''); }}>
              {filterValues[f.key] ? <><Box component="span" sx={{ opacity: 0.7 }}>{f.label}:</Box> {filterValues[f.key]}</> : f.label}
            </Pill>
          ))}
          {dateFilter && (
            <Pill icon={<CalendarRange size={15} />} active={Boolean(range.from || range.to)} onClick={(el) => setMenu({ el, key: '__date' })} onClear={() => setRange({ from: '', to: '' })}>
              {range.from || range.to ? `${range.from || '…'} → ${range.to || '…'}` : dateFilter.label}
            </Pill>
          )}
          {activeCount > 0 && <Button size="small" onClick={clearAll} startIcon={<X size={14} />} sx={{ color: 'var(--gn-text-3)', fontWeight: 650 }}>Clear all</Button>}

          <Box sx={{ flex: 1 }} />
          {toolbarExtra}
          {!loading && filtered.length > pageSize && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, height: 38, px: 0.4, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
              <Tooltip title="Previous page"><span><IconButton size="small" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page" sx={{ width: 30, height: 30, borderRadius: '9px', color: 'var(--gn-primary-strong)' }}><ChevronLeft size={17} /></IconButton></span></Tooltip>
              <Typography sx={{ minWidth: 64, textAlign: 'center', fontSize: 12.5, fontWeight: 800, color: 'var(--gn-text)', fontVariantNumeric: 'tabular-nums' }}>{safePage + 1} <Box component="span" sx={{ color: 'var(--gn-text-muted)', fontWeight: 600 }}>/ {pageCount}</Box></Typography>
              <Tooltip title="Next page"><span><IconButton size="small" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page" sx={{ width: 30, height: 30, borderRadius: '9px', color: 'var(--gn-primary-strong)' }}><ChevronRight size={17} /></IconButton></span></Tooltip>
            </Box>
          )}
          {!compactScreen && (
            <Box sx={{ display: 'flex', p: 0.4, gap: 0.3, borderRadius: '12px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
              {([['table', Rows3, 'Table view'], ['cards', LayoutGrid, 'Card view']] as const).map(([v, Icon, label]) => (
                <Tooltip key={v} title={label}><IconButton size="small" aria-label={label} onClick={() => setView(v)} sx={{ borderRadius: '9px', width: 30, height: 30, color: view === v ? 'var(--gn-side-active-text)' : 'var(--gn-text-3)', bgcolor: view === v ? 'var(--gn-surface)' : 'transparent', boxShadow: view === v ? 'var(--gn-shadow-sm)' : 'none' }}><Icon size={16} /></IconButton></Tooltip>
              ))}
            </Box>
          )}
          {!compactScreen && view === 'table' && <Tooltip title={dense ? 'Comfortable rows' : 'Compact rows'}><IconButton onClick={() => setDense((d) => !d)} aria-label="Toggle row density" sx={{ width: 38, height: 38, borderRadius: '12px', border: '1px solid var(--gn-border)', color: dense ? 'var(--gn-primary)' : 'var(--gn-text-2)' }}><Rows4 size={16} /></IconButton></Tooltip>}
          <Tooltip title="Choose columns"><IconButton onClick={(e) => setMenu({ el: e.currentTarget, key: '__cols' })} aria-label="Choose columns" sx={{ width: 38, height: 38, borderRadius: '12px', border: '1px solid var(--gn-border)', color: 'var(--gn-text-2)' }}><Columns3 size={16} /></IconButton></Tooltip>
          {exportAction ? <><Box sx={{ display: 'flex', alignItems: 'center', mr: 0.6 }}>{exportExtra}</Box>
            {exportList && <Tooltip title="The rows on screen, as an Excel file (.xlsx)"><span><Button variant="outlined" onClick={exportCsv} disabled={!filtered.length} startIcon={<Download size={16} />} sx={{ height: 38, px: 1.8, mr: 0.6, borderRadius: '10px', fontWeight: 750, textTransform: 'none', whiteSpace: 'nowrap' }}>Download list</Button></span></Tooltip>}
            <Button onClick={() => exportAction(filtered)} disabled={!filtered.length || exportDisabled} aria-label={exportLabel} startIcon={<Download size={16} />} sx={{ height: 38, px: 2, borderRadius: '10px', color: '#fff', bgcolor: '#087bfa', fontWeight: 750, textTransform: 'none', boxShadow: '0 6px 16px rgba(8,123,250,.24)', '&:hover': { bgcolor: '#066de0' }, '&.Mui-disabled': { color: 'var(--gn-text-muted)', bgcolor: 'var(--gn-surface-3)' } }}>{exportLabel}</Button></>
            : <Tooltip title="Export to Excel (.xlsx)"><span><IconButton onClick={exportCsv} disabled={!filtered.length} aria-label="Export to Excel" sx={{ width: 38, height: 38, borderRadius: '12px', color: '#fff', background: 'var(--gn-gradient)', boxShadow: 'var(--gn-shadow-primary)', '&:hover': { filter: 'brightness(1.08)' }, '&.Mui-disabled': { background: 'var(--gn-surface-3)', boxShadow: 'none' } }}><Download size={16} /></IconButton></span></Tooltip>}
        </Box>

        {/* ---------- Body ---------- */}
        {loading ? (
          <Box sx={{ p: 2, display: 'grid', gap: 1.2 }}>
            {Array.from({ length: 5 }, (_, i) => <Box key={i} sx={{ height: 44, borderRadius: '12px', background: 'linear-gradient(90deg, var(--gn-surface-2) 25%, var(--gn-surface-3) 50%, var(--gn-surface-2) 75%)', backgroundSize: '200% 100%', animation: 'gn-shimmer 1.3s linear infinite', opacity: 1 - i * 0.15 }} />)}
          </Box>
        ) : filtered.length === 0 ? (
          <Box sx={{ py: 7, px: 2, textAlign: 'center' }}>
            <Box sx={{ position: 'relative', width: 84, height: 84, mx: 'auto', mb: 2, borderRadius: '26px', display: 'grid', placeItems: 'center', color: 'var(--gn-primary)', background: 'var(--gn-gradient-soft), var(--gn-surface)', border: '1px solid var(--gn-border)', animation: 'gn-float-y 4s ease-in-out infinite', '@keyframes gn-float-y': { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } } }}>
              {rows.length ? <SearchX size={34} /> : <Sparkles size={34} />}
            </Box>
            <Typography sx={{ fontSize: 17, fontWeight: 800, color: 'var(--gn-text)' }}>{rows.length ? 'No matches' : emptyTitle}</Typography>
            <Typography sx={{ mt: 0.6, fontSize: 14, color: 'var(--gn-text-3)', maxWidth: 420, mx: 'auto' }}>{rows.length ? 'Try a different search or clear the filters.' : emptyHint}</Typography>
            <Box sx={{ mt: 2 }}>{rows.length ? <Button variant="outlined" onClick={clearAll}>Clear filters</Button> : emptyAction}</Box>
          </Box>
        ) : effectiveView === 'cards' ? (
          <Box sx={{ p: { xs: 1.4, sm: 2 }, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 1.5 }}>
            {visible.map((row, i) => {
              const [first, ...rest] = visibleColumns;
              const statusCol = visibleColumns.find((c) => c.status);
              return (
                <Box key={getKey(row, i)} component="button" type="button" onClick={() => setDetail(row)}
                  sx={{ minWidth: 0, width: '100%', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', p: 1.8, borderRadius: '18px', cursor: 'pointer', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', transition: 'all .2s', animation: 'gn-fade-up .35s ease both', animationDelay: `${i * 30}ms`, '&:hover': { transform: 'translateY(-3px)', borderColor: 'var(--gn-primary)', boxShadow: 'var(--gn-glow)' }, '&:focus-visible': { outline: '2px solid var(--gn-primary)', outlineOffset: 2 } }}>
                  <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, mb: 1.2 }}>
                    <Box sx={{ minWidth: 0, flex: 1, fontSize: 14.5, fontWeight: 750, overflowWrap: 'anywhere' }}>{first && renderCell(first, row)}</Box>
                    {statusCol && statusCol !== first && renderCell(statusCol, row)}
                  </Box>
                  <Box sx={{ display: 'grid', gap: 0.6 }}>
                    {rest.filter((c) => c !== statusCol).map((c) => (
                      <Box key={c.key} sx={{ display: 'grid', gridTemplateColumns: 'minmax(72px, 34%) minmax(0, 1fr)', gap: 1, fontSize: 13, alignItems: 'start' }}>
                        <Box sx={{ minWidth: 0, color: 'var(--gn-text-3)', overflowWrap: 'anywhere' }}>{c.label}</Box>
                        <Box sx={{ minWidth: 0, color: 'var(--gn-text)', whiteSpace: 'normal', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{renderCell(c, row)}</Box>
                      </Box>
                    ))}
                  </Box>
                </Box>
              );
            })}
          </Box>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Box component="table" sx={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 13.5 }}>
              <Box component="thead">
                <Box component="tr">
                  {visibleColumns.map((c) => {
                    const sorted = sort?.key === c.key;
                    return (
                      <Box component="th" key={c.key} onClick={() => toggleSort(c.key)} aria-sort={sorted ? (sort!.dir === 1 ? 'ascending' : 'descending') : undefined}
                        sx={{ position: 'sticky', top: 0, zIndex: 1, px: 2, py: 1.3, textAlign: c.align ?? 'left', width: c.width, whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none', bgcolor: 'var(--gn-head-bg)', color: sorted ? 'var(--gn-head-active)' : 'var(--gn-head-text)', fontSize: 12, fontWeight: 800, letterSpacing: '.03em', borderBottom: '1px solid var(--gn-border)', '&:hover': { color: 'var(--gn-head-active)' }, '&:hover .gn-sort': { opacity: 1 } }}>
                        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                          {c.label}
                          <Box component="span" className="gn-sort" sx={{ display: 'grid', opacity: sorted ? 1 : 0, transition: 'opacity .15s' }}>{sorted ? (sort!.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ArrowUpDown size={13} />}</Box>
                        </Box>
                      </Box>
                    );
                  })}
                  {rowActions && <Box component="th" sx={{ position: 'sticky', top: 0, bgcolor: 'var(--gn-head-bg)', borderBottom: '1px solid var(--gn-border)', width: 1 }} />}
                </Box>
              </Box>
              <Box component="tbody">
                {visible.map((row, i) => (
                  <Box component="tr" key={getKey(row, i)} onClick={() => setDetail(row)}
                    sx={{ cursor: 'pointer', animation: 'gn-fade-in .3s ease both', animationDelay: `${i * 18}ms`, '& td': { transition: 'background-color .12s' }, '&:hover td': { bgcolor: 'var(--gn-row-hover)' }, '&:hover .gn-row-actions': { opacity: 1 } }}>
                    {visibleColumns.map((c) => (
                      <Box component="td" key={c.key} sx={{ px: 2, py: pad, textAlign: c.align ?? 'left', color: 'var(--gn-text)', borderBottom: '1px solid var(--gn-border)', verticalAlign: 'middle', whiteSpace: c.long ? 'normal' : 'nowrap', minWidth: c.long ? c.width : undefined }}>{renderCell(c, row)}</Box>
                    ))}
                    {rowActions && <Box component="td" onClick={(e) => e.stopPropagation()} sx={{ px: 1.5, py: pad, borderBottom: '1px solid var(--gn-border)', whiteSpace: 'nowrap' }}><Box className="gn-row-actions" sx={{ display: 'flex', gap: 0.5, opacity: 0.55, transition: 'opacity .15s' }}>{rowActions(row)}</Box></Box>}
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        )}

        {/* ---------- Footer ---------- */}
        {!loading && filtered.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, px: 2, py: 1.4, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
            <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>
              <b style={{ color: 'var(--gn-text)' }}>{safePage * pageSize + 1}–{Math.min((safePage + 1) * pageSize, filtered.length)}</b> of {filtered.length}{filtered.length !== rows.length ? ` (filtered from ${rows.length})` : ''}
            </Typography>
            <Box component="select" value={pageSize} onChange={(e: ChangeEvent<HTMLSelectElement>) => { setPageSize(Number(e.target.value)); setPage(0); }} aria-label="Rows per page"
              sx={{ height: 30, px: 1, borderRadius: '9px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', color: 'var(--gn-text-2)', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 650 }}>
              {pageSizes.map((s) => <option key={s} value={s}>{s} / page</option>)}
            </Box>
            <Box sx={{ flex: 1 }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }}>
              <IconButton size="small" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page" sx={{ borderRadius: '9px' }}><ChevronLeft size={17} /></IconButton>
              {pages.map((p, i) => p === '…' ? <Box key={`e${i}`} sx={{ px: 0.5, color: 'var(--gn-text-muted)' }}>…</Box> : (
                <Box key={p} component="button" type="button" onClick={() => setPage(p)} aria-current={p === safePage ? 'page' : undefined}
                  sx={{ minWidth: 32, height: 32, px: 0.8, border: 0, borderRadius: '9px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, color: p === safePage ? '#fff' : 'var(--gn-text-2)', background: p === safePage ? 'var(--gn-gradient)' : 'transparent', boxShadow: p === safePage ? 'var(--gn-shadow-primary)' : 'none', '&:hover': { bgcolor: p === safePage ? undefined : 'var(--gn-surface-hover)' } }}>{p + 1}</Box>
              ))}
              <IconButton size="small" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page" sx={{ borderRadius: '9px' }}><ChevronRight size={17} /></IconButton>
            </Box>
          </Box>
        )}
      </Box>

      {/* ---------- Menus ---------- */}
      <Menu anchorEl={menu?.el} open={Boolean(menu && menu.key !== '__date')} onClose={() => setMenu(null)} slotProps={{ paper: { sx: { minWidth: 220, maxHeight: 380 } } }}>
        {menu?.key === '__cols'
          ? [<Typography key="h" sx={{ px: 1.5, py: 0.8, fontSize: 11, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--gn-text-muted)' }}>Show columns</Typography>,
            ...columns.map((c) => (
              <MenuItem key={c.key} onClick={() => setHiddenCols((h) => { const n = new Set(h); if (n.has(c.key)) n.delete(c.key); else if (columns.length - n.size > 1) n.add(c.key); return n; })} sx={{ py: 0.3 }}>
                <Checkbox size="small" checked={!hiddenCols.has(c.key)} sx={{ p: 0.6, mr: 0.8 }} />{c.label}
              </MenuItem>
            ))]
          : menu && [
            <MenuItem key="__all" onClick={() => { setFilterValues((v) => ({ ...v, [menu.key]: '' })); onFilterChange?.(menu.key, ''); setPage(0); setMenu(null); }} sx={{ fontWeight: 700 }}>All</MenuItem>,
            ...(options[menu.key] ?? []).map((o) => {
              const f = filters.find((x) => x.key === menu.key)!;
              const count = rows.filter((r) => f.value(r) === o).length;
              return (
                <MenuItem key={o} selected={filterValues[menu.key] === o} onClick={() => { setFilterValues((v) => ({ ...v, [menu.key]: o })); onFilterChange?.(menu.key, o); setPage(0); setMenu(null); }} sx={{ justifyContent: 'space-between', gap: 2 }}>
                  <span>{o}</span><Box component="span" sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gn-text-muted)' }}>{count}</Box>
                </MenuItem>
              );
            })]}
      </Menu>
      <Popover open={menu?.key === '__date'} anchorEl={menu?.el} onClose={() => setMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} slotProps={{ paper: { sx: { mt: 1, p: 2, width: 300, borderRadius: '18px', border: '1px solid var(--gn-border)' } } }}>
        <Typography sx={{ fontWeight: 800, mb: 1.2 }}>{dateFilter?.label}</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6, mb: 1.5 }}>
          {[['Last 7 days', 7], ['Last 30 days', 30], ['Last 90 days', 90], ['This year', 0]].map(([label, days]) => (
            <Box key={label} component="button" type="button" onClick={() => {
              const to = new Date(); const from = new Date();
              if (days) from.setDate(from.getDate() - Number(days)); else from.setMonth(0, 1);
              const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              setRange({ from: f(from), to: f(to) }); setPage(0);
            }} sx={{ px: 1.2, py: 0.5, border: '1px solid var(--gn-border)', borderRadius: '99px', bgcolor: 'var(--gn-surface-2)', color: 'var(--gn-text-2)', fontFamily: 'inherit', fontSize: 12, fontWeight: 650, cursor: 'pointer', '&:hover': { borderColor: 'var(--gn-primary)', color: 'var(--gn-primary)' } }}>{label}</Box>
          ))}
        </Box>
        <Box sx={{ display: 'grid', gap: 1.2 }}>
          <TextField type="date" size="small" label="From" value={range.from} onChange={(e) => { setRange((r) => ({ ...r, from: e.target.value })); setPage(0); }} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField type="date" size="small" label="To" value={range.to} onChange={(e) => { setRange((r) => ({ ...r, to: e.target.value })); setPage(0); }} slotProps={{ inputLabel: { shrink: true } }} />
        </Box>
        <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
          <Button fullWidth variant="outlined" onClick={() => setRange({ from: '', to: '' })}>Reset</Button>
          <Button fullWidth variant="contained" onClick={() => setMenu(null)}>Apply</Button>
        </Box>
      </Popover>

      {/* ---------- Detail panel ---------- */}
      <Drawer anchor="right" open={Boolean(detail)} onClose={() => setDetail(null)} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 440 }, bgcolor: 'var(--gn-surface)', borderLeft: '1px solid var(--gn-border)' } } }}>
        {detail && (
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <Box sx={{ position: 'relative', p: 2.5, pb: 2, borderBottom: '1px solid var(--gn-border)', background: 'var(--gn-gradient-soft)' }}>
              <IconButton onClick={() => setDetail(null)} aria-label="Close details" sx={{ position: 'absolute', right: 12, top: 12 }}><X size={18} /></IconButton>
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--gn-text-3)' }}>Details</Typography>
              <Box sx={{ mt: 1, fontSize: 18, fontWeight: 800, pr: 5 }}>{columns[0] && renderCell(columns[0], detail)}</Box>
              {columns.find((c) => c.status) && <Box sx={{ mt: 1.2 }}>{renderCell(columns.find((c) => c.status)!, detail)}</Box>}
            </Box>
            <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5, display: 'grid', gap: 1.6, alignContent: 'start' }}>
              {columns.slice(1).map((c, i) => (
                <Box key={c.key} sx={{ animation: 'gn-fade-up .3s ease both', animationDelay: `${i * 25}ms` }}>
                  <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-text-3)', mb: 0.3 }}>{c.label}</Typography>
                  <Box sx={{ fontSize: 14.5, color: 'var(--gn-text)', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.status ? <StatusChip label={display(c.value(detail))} /> : c.render && !c.long ? c.render(detail) : display(c.value(detail))}</Box>
                </Box>
              ))}
            </Box>
            <Box sx={{ display: 'flex', gap: 1, p: 2, borderTop: '1px solid var(--gn-border)' }}>
              <Button fullWidth variant="outlined" startIcon={copied ? <Check size={15} /> : undefined} onClick={async () => {
                try { await navigator.clipboard.writeText(columns.map((c) => `${c.label}: ${display(c.value(detail))}`).join('\n')); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
              }}>{copied ? 'Copied' : 'Copy details'}</Button>
              {rowActions && <Box sx={{ display: 'flex', gap: 0.5 }}>{rowActions(detail)}</Box>}
              <Button fullWidth variant="contained" onClick={() => setDetail(null)}>Done</Button>
            </Box>
          </Box>
        )}
      </Drawer>
    </Box>
  );
}
