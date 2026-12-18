import type { SxProps } from '@mui/material';

/* ---------- Plain-English query understanding (runs in the browser) ---------- */
export interface SmartToken { key: string; label: string; value: string }
export interface SmartField { key: string; label: string; values: string[]; firstNameMatch?: boolean }
export interface SmartKeyword { re: RegExp; key: string; label: string; value: string }

const STOP = /\b(show|me|all|the|in|at|by|with|for|and|of|from|who|which|are|is|on|entries|records|rows|list|please)\b/g;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Turns "sreerag ardc october approved" into structured filters, leaving the rest as free text. */
export function understandQuery(query: string, fields: SmartField[], keywords: SmartKeyword[] = [], withMonths = false): SmartToken[] {
  let rest = ` ${query.toLowerCase().replace(/[,]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  if (!rest.trim()) return [];
  const tokens: SmartToken[] = [];
  for (const k of keywords) {
    const m = rest.match(k.re);
    if (m && !tokens.some((t) => t.key === k.key)) { tokens.push({ key: k.key, label: k.label, value: k.value }); rest = rest.replace(m[0], ' '); }
  }
  if (withMonths) {
    MONTHS.forEach((name, i) => {
      const re = new RegExp(`\\b(${name}|${name.slice(0, 3)})\\b`);
      const m = rest.match(re);
      if (m && !tokens.some((t) => t.key === 'month')) { tokens.push({ key: 'month', label: 'Month', value: String(i + 1).padStart(2, '0') }); rest = rest.replace(m[0], ' '); }
    });
    const ym = rest.match(/\b(20\d\d)-(\d\d)\b/);
    if (ym) { tokens.push({ key: 'yearMonth', label: 'Month', value: `${ym[1]}-${ym[2]}` }); rest = rest.replace(ym[0], ' '); }
  }
  for (const f of fields) {
    const uniq = [...new Set(f.values.map((v) => v.trim()).filter((v) => v && v !== '-'))].sort((a, b) => b.length - a.length);
    for (const value of uniq) {
      const lower = value.toLowerCase();
      if (lower.length >= 2 && rest.includes(` ${lower} `)) { tokens.push({ key: f.key, label: f.label, value }); rest = rest.replace(` ${lower} `, ' '); break; }
    }
    if (f.firstNameMatch && !tokens.some((t) => t.key === f.key)) {
      for (const value of uniq) {
        const first = value.toLowerCase().split(/\s+/)[0];
        if (first.length >= 3 && rest.includes(` ${first} `)) { tokens.push({ key: f.key, label: f.label, value }); rest = rest.replace(` ${first} `, ' '); break; }
      }
    }
  }
  const leftover = rest.replace(STOP, ' ').replace(/\s+/g, ' ').trim();
  if (leftover) tokens.push({ key: 'text', label: 'Text', value: leftover });
  return tokens;
}

export const monthLabel = (mm: string) => MONTHS[Number(mm) - 1]?.replace(/^./, (c) => c.toUpperCase()) ?? mm;


export const panelSx = { p: { xs: 2, sm: 2.4 }, borderRadius: '22px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow-sm)' } as const satisfies SxProps;
export const panelTitle = { fontSize: 12, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gn-text-3)', display: 'flex', alignItems: 'center', gap: 0.8, mb: 1.6 } as const;
