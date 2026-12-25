/** Key prefix of the form drafts FormMemory keeps in localStorage. */
export const FORM_MEMORY_PREFIX = 'gn-form-memory:';

/** Removes every saved form draft (all users): called on logout so nothing stays behind on a shared computer. */
export function clearFormMemory() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(FORM_MEMORY_PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch { /* Storage blocked: nothing to clear. */ }
}
