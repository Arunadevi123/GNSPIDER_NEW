/** A project can have several managers; they are stored as one comma-separated string. */
export const splitManagers = (value?: string): string[] =>
  [...new Set((value ?? '').split(',').map((name) => name.trim()).filter(Boolean))];

export const joinManagers = (names: string[]): string => splitManagers(names.join(',')).join(', ');
