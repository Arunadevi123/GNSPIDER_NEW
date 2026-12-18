// Shared date helpers and plain-English date reading for the leave and WFH pages.
export const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00`);
export const todayIso = () => isoOf(new Date());
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return isoOf(d); };
export const isWeekend = (s: string) => { const g = parse(s).getDay(); return g === 0 || g === 6; };
export const fmt = (s: string, withYear = true) => (s ? parse(s).toLocaleDateString(undefined, { day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }) : '—');
export const dow = (s: string) => parse(s).toLocaleDateString(undefined, { weekday: 'short' });
export const eachDay = (a: string, b: string) => { const out: string[] = []; if (!a || !b || b < a) return out; for (let d = a; d <= b && out.length < 370; d = addDays(d, 1)) out.push(d); return out; };
export const isPending = (s: string) => /pending/i.test(s);
export const isRejected = (s: string) => /reject/i.test(s);
export const toneOfStatus = (s: string) => (isRejected(s) ? 'var(--gn-danger)' : isPending(s) ? 'var(--gn-warning)' : 'var(--gn-success)');

// Repair common UTF-8 text that was decoded as Windows-1252 before it reaches the UI.
export const repairLeaveText = (value: unknown) => String(value ?? '')
  .replace(/\u00e2\u20ac\u2122/g, '\u0027')
  .replace(/\u00e2\u20ac\u02dc/g, '\u2018')
  .replace(/\u00e2\u20ac\u0153/g, '\u201c')
  .replace(/\u00e2\u20ac\u009d/g, '\u201d')
  .replace(/\u00e2\u20ac\u201c/g, '\u2013')
  .replace(/\u00e2\u20ac\u201d/g, '\u2014')
  .replace(/\u00e2\u20ac\u00a6/g, '\u2026')
  .replace(/\u00c2\u00a0/g, ' ');

/* ---------- Plain-English quick entry ---------- */
export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function resolveDay(word: string, from = todayIso()): string | null {
  const w = word.trim().toLowerCase();
  if (w === 'today') return from;
  if (w === 'tomorrow' || w === 'tmrw') return addDays(from, 1);
  const wd = WEEKDAYS.findIndex((d) => w.replace(/^next /, '') === d || w.replace(/^next /, '') === d.slice(0, 3));
  if (wd >= 0) { let n = (wd - parse(from).getDay() + 7) % 7; if (n === 0 || w.startsWith('next ')) n = n || 7; return addDays(from, n); }
  const m = w.match(/^(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]{3,})?$/) || w.match(/^([a-z]{3,})\s*(\d{1,2})$/);
  if (m) {
    const [dayStr, monStr] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    const now = parse(from);
    const mi = monStr ? MONTHS.indexOf(monStr.slice(0, 3)) : now.getMonth();
    if (mi < 0) return null;
    let d = new Date(now.getFullYear(), mi, Number(dayStr));
    if (isoOf(d) < from) d = monStr ? new Date(now.getFullYear() + 1, mi, Number(dayStr)) : new Date(now.getFullYear(), mi + 1, Number(dayStr));
    return isoOf(d);
  }
  return null;
}
export interface Understood { type?: 'Casual Leave' | 'Sick Leave' | 'Comp-Off'; start?: string; end?: string; half?: boolean; reason?: string; chips: string[] }
export function understand(text: string): Understood | null {
  const t = ` ${text.toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ')} `;
  if (!t.trim()) return null;
  const out: Understood = { chips: [] };
  if (/\b(sick|fever|ill|unwell|doctor|hospital|stomach|headache|cold)\b/.test(t)) { out.type = 'Sick Leave'; out.chips.push('Sick leave'); }
  else if (/\b(comp ?off|compensatory)\b/.test(t)) { out.type = 'Comp-Off'; out.chips.push('Comp-Off'); }
  else if (/\b(casual|personal|family|trip|travel|function|wedding|marriage|vacation)\b/.test(t)) { out.type = 'Casual Leave'; out.chips.push('Casual leave'); }
  if (/\bhalf ?day\b/.test(t)) { out.half = true; out.chips.push('Half day'); }
  const dayWord = '(today|tomorrow|tmrw|(?:next )?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|\\d{1,2}(?:st|nd|rd|th)?(?: [a-z]{3,})?|[a-z]{3,} \\d{1,2})';
  const range = t.match(new RegExp(`(?:from )?${dayWord} (?:to|till|until|-) ${dayWord}`));
  const forN = t.match(/(?:for )?(\d+|two|three|four|five) days?/);
  const single = t.match(new RegExp(`(?:on )?${dayWord}`, 'g'));
  const num = (s: string) => ({ two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[s] ?? Number(s);
  if (range) {
    const a = resolveDay(range[1]); const b = a ? resolveDay(range[2], a) : null;
    if (a && b) { out.start = a; out.end = b; }
  } else if (single) {
    for (const cand of single) { const d = resolveDay(cand.replace(/^ ?on /, '').trim()); if (d) { out.start = d; out.end = d; break; } }
  }
  if (forN && out.start) { let left = num(forN[1]) - 1; let d = out.start; while (left > 0) { d = addDays(d, 1); if (!isWeekend(d)) left--; } out.end = d; }
  if (/\bnext week\b/.test(t) && !out.start) { const mon = resolveDay('next monday')!; out.start = mon; out.end = addDays(mon, 4); }
  if (out.start) out.chips.push(out.start === out.end ? fmt(out.start) : `${fmt(out.start, false)} → ${fmt(out.end!)}`);
  // Prefer an explicit "due to / because" clause; otherwise "for …" as long as it isn't a duration like "for 3 days".
  const because = text.match(/\b((?:because|due to)\b .+)$/i);
  const forClause = text.match(/\bfor\b (?!(?:\d+|two|three|four|five) days?\b)(.+)$/i);
  const raw = because ? because[1] : forClause ? forClause[1] : '';
  if (raw.trim()) { out.reason = `${raw.trim().replace(/[.\s]+$/, '').replace(/^./, (c) => c.toUpperCase())}. Kindly approve my request.`; out.chips.push('Reason'); }
  return out.chips.length ? out : null;
}

