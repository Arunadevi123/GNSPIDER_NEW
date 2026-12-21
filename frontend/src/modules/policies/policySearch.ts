import { POLICY_CHAPTERS, type PolicyPara } from './policyData';

/** Stable id for one paragraph of the handbook; the book uses the same ids for its pages. */
export const blockKey = (chapter: number, section: number, para: number) =>
  para === 0 ? `s-${chapter}-${section}` : `p-${chapter}-${section}-${para}`;

export function paraText(p: PolicyPara): string {
  if (typeof p === 'string') return p;
  if ('p' in p) return p.p;
  if ('sub' in p) return p.sub;
  return [...p.table.columns, ...p.table.rows.flat()].join(' ').replace(/•/g, '');
}

const STOP = new Set(
  'a an the is are am be to of for in on at by and or how many much what when where who whom which can do does did i my me we our you your per with from as it this that there any some about policy policies get'.split(
    ' ',
  ),
);

/** Words are compared by their first five letters (ignoring a plural "s"), so "gift" finds "gifts", "salary" finds "salaries". */
export const wordKey = (w: string) => {
  const s = w.toLowerCase();
  return (s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s).slice(0, 5);
};
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

interface Entry {
  chapter: number;
  heading: string;
  text: string;
  blockKey: string;
  keys: Set<string>;
  headKeys: Set<string>;
}

const ENTRIES: Entry[] = POLICY_CHAPTERS.flatMap((ch, ci) =>
  ch.sections.flatMap((s, si) =>
    s.body.map((para, pi) => {
      const text = paraText(para);
      return {
        chapter: ci,
        heading: s.heading,
        text,
        blockKey: blockKey(ci, si, pi),
        keys: new Set(words(text).map(wordKey)),
        headKeys: new Set(words(`${ch.title} ${ch.shortTitle} ${s.heading}`).map(wordKey)),
      };
    }),
  ),
);

export interface SearchHit {
  chapter: number;
  heading: string;
  text: string;
  blockKey: string;
}

export function queryTerms(q: string): string[] {
  return [...new Set(words(q).filter((w) => w.length > 1 && !STOP.has(w)))];
}

/** Everyday words people type, mapped to the word keys the handbook actually uses. */
const SYNONYMS: Record<string, string[]> = {
  limit: ['value', 'more', 'above', 'rupee', 'maxim'],
  paid: ['payme'],
  pay: ['payme', 'salar'],
  deadl: ['withi'],
  wfh: ['remot'],
  holid: ['leave'],
};

/** Keyword search over every paragraph; paragraphs matching more of the words rank higher. */
export function searchPolicies(q: string, limit = 4): SearchHit[] {
  const terms = queryTerms(q).map(wordKey);
  if (!terms.length) return [];
  return ENTRIES.map((e) => {
    let score = 0;
    let matched = 0;
    for (const t of terms) {
      const alts = [t, ...(SYNONYMS[t] ?? [])];
      const textHits = alts.filter((a) => e.keys.has(a)).length;
      const inText = textHits > 0;
      const inHead = alts.some((a) => e.headKeys.has(a));
      if (inText) score += 2 + 0.5 * (textHits - 1);
      if (inHead) score += 1.5;
      if (inText || inHead) matched += 1;
    }
    if (matched === terms.length) score += 3;
    return { e, score, matched };
  })
    .filter((r) => r.matched > 0 && r.score >= 2)
    .sort((a, b) => b.score - a.score || a.e.text.length - b.e.text.length)
    .slice(0, limit)
    .map(({ e }) => ({
      chapter: e.chapter,
      heading: e.heading,
      text: e.text,
      blockKey: e.blockKey,
    }));
}
