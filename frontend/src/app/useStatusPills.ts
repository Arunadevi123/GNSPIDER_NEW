import { useEffect } from 'react';

const RULES: [RegExp, string][] = [
  [/\b(rejected|declined|cancell?ed|absent|failed|overdue|inactive|lop)\b/i, 'danger'],
  [/\b(pending|in progress|in-progress|open|on hold|awaiting|under review|scheduled|draft|new)\b/i, 'warning'],
  [/\b(approved|active|completed?|present|resolved|closed|done|success|selected|submitted|paid)\b/i, 'success'],
];

function tag(root: ParentNode) {
  root.querySelectorAll<HTMLTableCellElement>('.gn-page tbody td').forEach((cell) => {
    if (cell.children.length > 0) { if (cell.dataset.gnStatus) delete cell.dataset.gnStatus; return; }
    const text = (cell.textContent ?? '').trim();
    if (!text || text.length > 24) { if (cell.dataset.gnStatus) delete cell.dataset.gnStatus; return; }
    const match = RULES.find(([re]) => re.test(text));
    if (match) { if (cell.dataset.gnStatus !== match[1]) cell.dataset.gnStatus = match[1]; }
    else if (cell.dataset.gnStatus) delete cell.dataset.gnStatus;
  });
}

/**
 * Adds a `data-gn-status` attribute to table cells whose text is a status word
 * (Approved / Pending / Rejected…), so every existing table gets coloured status
 * pills without changing each page. Only an attribute is touched — React-owned
 * text and classes are left alone.
 */
export function useStatusPills() {
  useEffect(() => {
    let timer = 0;
    // Wait until the page stops changing (tables render in bursts), then tag once.
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => tag(document), 120); };
    const target = document.querySelector('.gn-shell-main') ?? document.body;
    const observer = new MutationObserver(schedule);
    observer.observe(target, { childList: true, subtree: true, characterData: true });
    schedule();
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, []);
}
