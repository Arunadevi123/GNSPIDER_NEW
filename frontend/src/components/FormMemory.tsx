import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, Snackbar } from '@mui/material';
import { FORM_MEMORY_PREFIX } from './formMemoryStore';

/*
 * Remembers what someone types in any form, on every page, like a draft: close the dialog or leave the page, open
 * it again, and the text is back. Saved per user in this browser (localStorage), never on the server.
 *
 * - Text, number, date, email and phone fields and text areas are remembered; passwords, file pickers and search
 *   boxes are not. A field can opt out with data-no-memory on it or on any parent.
 * - A field is filled back only when it is empty, or still shows the value it had when the person started typing
 *   (so an edit form for a different record is never overwritten).
 * - After a successful submit (the dialog or form goes away) the draft is cleared. "Discard" undoes a restore.
 * - Drafts older than 14 days are dropped, and all drafts are removed on logout (clearFormMemory in formMemoryStore).
 */

const PREFIX = FORM_MEMORY_PREFIX;
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const TEXT_TYPES = new Set(['text', 'email', 'tel', 'number', 'date', 'month', 'time', 'datetime-local', 'url', '']);
/** Buttons that save: after one is clicked and its dialog / form closes, the draft is done. */
const SAVE_WORDS = /^(submit|save|send|apply|add|create|update|assign|post|raise|confirm|approve|reject|request|book|close task|done|ok)\b/i;

interface Saved { value: string; original: string }
interface Scope { at: number; fields: Record<string, Saved> }

type Field = HTMLInputElement | HTMLTextAreaElement;

const storageKey = (user: string, path: string, scope: string) => `${PREFIX}${user}|${path}|${scope}`;

function read(key: string): Scope | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const scope = JSON.parse(raw) as Scope;
    if (!scope || Date.now() - scope.at > MAX_AGE_MS) { localStorage.removeItem(key); return null; }
    return scope;
  } catch { return null; }
}

function write(key: string, scope: Scope) {
  try {
    if (Object.keys(scope.fields).length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ ...scope, at: Date.now() }));
  } catch { /* Storage full or blocked: drafts are a convenience only. */ }
}

function isRemembered(el: Element): el is Field {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
  if (el.disabled || el.readOnly || el.getAttribute('aria-hidden') === 'true' || el.closest('[data-no-memory]')) return false;
  if (el instanceof HTMLInputElement) {
    if (!TEXT_TYPES.has(el.type)) return false; // password, file, checkbox, hidden, search…
    if (el.classList.contains('MuiSelect-nativeInput') || el.getAttribute('role') === 'combobox') return false;
  }
  const hint = `${el.placeholder} ${el.getAttribute('aria-label') ?? ''}`;
  return !/search|filter/i.test(hint);
}

/** The dialog or form a field belongs to, named by its title so each form keeps its own draft. */
function scopeOf(el: Element): { root: Element; name: string } {
  const dialog = el.closest('[role="dialog"]');
  if (dialog) {
    const title = dialog.querySelector('h2, .MuiDialogTitle-root, h1, h3')?.textContent?.trim();
    return { root: dialog, name: `dialog:${(title || 'dialog').slice(0, 80)}` };
  }
  const form = el.closest('form');
  if (form) return { root: form, name: `form:${(form.getAttribute('aria-label') || form.querySelector('h1, h2, h3')?.textContent || 'form').trim().slice(0, 80)}` };
  return { root: document.querySelector('main') ?? document.body, name: 'page' };
}

/** A field's name inside its scope: its label (or name / aria-label / placeholder), without the required star. */
function fieldBase(el: Field, root: Element) {
  const label = el.id ? root.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : null;
  return (el.name || label || el.getAttribute('aria-label') || el.placeholder || el.type || 'field').replace(/\s*\*\s*$/, '').trim();
}

/** A stable key for a field inside its scope: its name, numbered when several fields share it. */
function fieldKey(el: Field, root: Element): string {
  const base = fieldBase(el, root);
  const same = [...root.querySelectorAll('input, textarea')].filter((other) => isRemembered(other) && fieldBase(other, root) === base);
  return `${base}#${Math.max(0, same.indexOf(el))}`;
}

/** Sets a controlled React input the way typing does, so the page's own state updates. */
function setValue(el: Field, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export default function FormMemory({ userId }: { userId: string }) {
  const { pathname } = useLocation();
  const [restored, setRestored] = useState<{ key: string; fields: { el: Field; original: string }[] } | null>(null);
  /** The value a field showed before the person typed in it this time. */
  const originals = useRef(new WeakMap<Field, string>());

  useEffect(() => {
    if (!userId) return;
    // Remember the starting value of a field when it is first focused.
    const onFocus = (event: FocusEvent) => {
      const el = event.target as Element;
      if (isRemembered(el) && !originals.current.has(el)) originals.current.set(el, el.value);
    };
    const onInput = (event: Event) => {
      const el = event.target as Element;
      if (!isRemembered(el) || !event.isTrusted) return;
      const { root, name } = scopeOf(el);
      const key = storageKey(userId, pathname, name);
      const scope = read(key) ?? { at: Date.now(), fields: {} };
      const fk = fieldKey(el, root);
      const original = scope.fields[fk]?.original ?? originals.current.get(el) ?? '';
      if (el.value === original) delete scope.fields[fk];
      else scope.fields[fk] = { value: el.value, original };
      write(key, scope);
    };
    // A save button: if its dialog / form is gone a moment later, the save worked and the draft is cleared.
    const onSave = (target: Element | null) => {
      if (!target) return;
      const field = target.closest('[role="dialog"], form')?.querySelector('input, textarea');
      const { root, name } = field ? scopeOf(field) : { root: target.closest('[role="dialog"], form') ?? document.body, name: '' };
      if (!name) return;
      const key = storageKey(userId, pathname, name);
      // A save can take several seconds (the database is far away), so keep checking for up to 20 s
      // instead of once: otherwise a slow save leaves the old draft behind and it comes back next time.
      const started = Date.now();
      const check = () => {
        // Saved when the dialog / form is gone, or (a form on the page itself) when the page reset its fields.
        const scope = read(key);
        if (!scope) return;
        const gone = !root.isConnected || !root.querySelector('input, textarea');
        const fields = [...root.querySelectorAll('input, textarea')].filter(isRemembered);
        const reset = !gone && Object.entries(scope.fields).every(([fk, saved]) => {
          const el = fields.find((f) => fieldKey(f, root) === fk);
          return !el || el.value === '' || el.value === saved.original;
        });
        if (gone || reset) { localStorage.removeItem(key); return; }
        if (Date.now() - started < 20000) window.setTimeout(check, 500);
      };
      window.setTimeout(check, 500);
    };
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element).closest('button');
      if (button && (button.type === 'submit' || SAVE_WORDS.test(button.textContent?.trim() ?? ''))) onSave(button);
    };
    const onSubmit = (event: Event) => onSave(event.target as Element);

    // Fill fields back when a form or dialog appears.
    const restore = () => {
      const groups = new Map<string, { el: Field; original: string }[]>();
      document.querySelectorAll('input, textarea').forEach((node) => {
        if (!isRemembered(node) || (node as HTMLElement).dataset.gnRestored) return;
        const el = node as Field;
        el.dataset.gnRestored = '1';
        const { root, name } = scopeOf(el);
        const key = storageKey(userId, pathname, name);
        const saved = read(key)?.fields[fieldKey(el, root)];
        if (!saved || saved.value === el.value) return;
        if (el.value !== '' && el.value !== saved.original) return; // A different record: leave it alone.
        originals.current.set(el, saved.original);
        const original = el.value;
        setValue(el, saved.value);
        groups.set(key, [...(groups.get(key) ?? []), { el, original }]);
      });
      const first = [...groups.entries()][0];
      if (first) setRestored({ key: first[0], fields: first[1] });
    };
    let pending = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(pending);
      // Wait for the dialog's own state to settle (it often fills fields right after opening).
      pending = window.setTimeout(restore, 120);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    pending = window.setTimeout(restore, 300);

    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    return () => {
      observer.disconnect();
      window.clearTimeout(pending);
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, [userId, pathname]);

  const discard = () => {
    if (!restored) return;
    localStorage.removeItem(restored.key);
    restored.fields.forEach(({ el, original }) => { if (el.isConnected) setValue(el, original); });
    setRestored(null);
  };

  return (
    <Snackbar open={Boolean(restored)} autoHideDuration={6000} onClose={(_, reason) => { if (reason !== 'clickaway') setRestored(null); }}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} message="Restored what you typed earlier"
      action={<Button size="small" color="inherit" onClick={discard}>Discard</Button>} />
  );
}
