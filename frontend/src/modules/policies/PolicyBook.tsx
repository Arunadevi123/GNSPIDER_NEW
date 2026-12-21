import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { ALargeSmall, BookOpen, Check, PartyPopper, PenLine } from 'lucide-react';
import { HR_NOTE, POLICY_CHAPTERS, type PolicyPara } from './policyData';
import { blockKey } from './policySearch';
import './PolicyBook.css';

/* ------------------------------------------------------------------ */
/* Content blocks — the smallest units the paginator moves between pages */
/* ------------------------------------------------------------------ */

type Block =
  | { key: string; kind: 'contentsHead' }
  | { key: string; kind: 'contentsEntry'; chapter: number }
  | { key: string; kind: 'chapterHead'; chapter: number }
  | { key: string; kind: 'section'; heading: string; para: PolicyPara }
  | { key: string; kind: 'para'; heading: string; para: PolicyPara }
  | { key: string; kind: 'cont'; heading: string }
  | { key: string; kind: 'note' }
  | { key: string; kind: 'sign' };

type Page =
  | { kind: 'cover' }
  | { kind: 'owner' }
  | { kind: 'contents'; blocks: Block[] }
  | { kind: 'content'; chapter: number; blocks: Block[] }
  | { kind: 'backCover' };

/** Name shown on the "This handbook belongs to" page, the same for every login. */
const BOOK_OWNER = 'HR Administrator';

interface Layout {
  pages: Page[];
  chapterStarts: number[];
  chapterEnds: number[];
}

const CONTENTS_BLOCKS: Block[] = [
  { key: 'c-head', kind: 'contentsHead' },
  ...POLICY_CHAPTERS.map((_, i): Block => ({ key: `c-${i}`, kind: 'contentsEntry', chapter: i })),
];

const CHAPTER_BLOCKS: Block[][] = POLICY_CHAPTERS.map((ch, ci) => {
  const out: Block[] = [{ key: `h-${ci}`, kind: 'chapterHead', chapter: ci }];
  ch.sections.forEach((s, si) =>
    s.body.forEach((para, pi) =>
      out.push(
        pi === 0
          ? { key: blockKey(ci, si, pi), kind: 'section', heading: s.heading, para }
          : { key: blockKey(ci, si, pi), kind: 'para', heading: s.heading, para },
      ),
    ),
  );
  out.push({ key: `n-${ci}`, kind: 'note' });
  // The sign form sits right under the last policy's text, using the free space on that page.
  if (ci === POLICY_CHAPTERS.length - 1) out.push({ key: 'sign', kind: 'sign' });
  return out;
});

const CONT_SAMPLE: Block = { key: 'cont-sample', kind: 'cont', heading: 'Sample' };
const ALL_BLOCKS = [...CONTENTS_BLOCKS, ...CHAPTER_BLOCKS.flat(), CONT_SAMPLE];

/** Greedily fill pages; a page that opens mid-section gets a "(continued)" heading. */
function pack(blocks: Block[], heights: Record<string, number>, limit: number): Block[][] {
  const contH = heights[CONT_SAMPLE.key] ?? 0;
  const pages: Block[][] = [];
  let cur: Block[] = [];
  let used = 0;
  for (const b of blocks) {
    const h = heights[b.key] ?? 0;
    if (cur.length && used + h > limit) {
      pages.push(cur);
      cur = [];
      used = 0;
      if (b.kind === 'para' && b.heading) {
        cur.push({ key: `cont-${b.key}`, kind: 'cont', heading: b.heading });
        used += contH;
      }
    }
    cur.push(b);
    used += h;
  }
  if (cur.length) pages.push(cur);
  return pages;
}

function buildLayout(heights: Record<string, number>, bodyH: number): Layout {
  const limit = bodyH - 2;
  const pages: Page[] = [{ kind: 'cover' }, { kind: 'owner' }];
  pack(CONTENTS_BLOCKS, heights, limit).forEach((blocks) =>
    pages.push({ kind: 'contents', blocks }),
  );
  const chapterStarts: number[] = [];
  const chapterEnds: number[] = [];
  CHAPTER_BLOCKS.forEach((blocks, chapter) => {
    chapterStarts.push(pages.length);
    pack(blocks, heights, limit).forEach((b) =>
      pages.push({ kind: 'content', chapter, blocks: b }),
    );
    chapterEnds.push(pages.length - 1);
  });
  // If the last page lands on the left, the inside of the back cover fills the right-hand side.
  if (pages.length % 2 === 0) pages.push({ kind: 'backCover' });
  return { pages, chapterStarts, chapterEnds };
}

/** Identifies a page independently of pagination (keeps the reader in place after re-pagination). */
function pageKey(page: Page | undefined): string | null {
  if (!page) return null;
  if ('blocks' in page) return page.blocks.find((b) => b.kind !== 'cont')?.key ?? null;
  return page.kind;
}

function findPage(pages: Page[], key: string): number {
  return pages.findIndex((p) =>
    'blocks' in p ? p.blocks.some((b) => b.key === key) : p.kind === key,
  );
}

const TAB_COLORS = [
  '#0ea5e9',
  '#06b6d4',
  '#14b8a6',
  '#10b981',
  '#22c55e',
  '#84cc16',
  '#eab308',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#c026d3',
  '#a855f7',
  '#7c3aed',
];

/** Confetti for the thank-you burst; fixed pseudo-random values so every render is the same. */
const CONFETTI = Array.from({ length: 80 }, (_, i) => {
  const rnd = (n: number) => {
    const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    x: Math.round((rnd(1) - 0.5) * 1000),
    y: -Math.round(140 + rnd(2) * 360),
    rot: Math.round(rnd(3) * 900 - 450),
    delay: +(rnd(4) * 0.25).toFixed(2),
    w: Math.round(6 + rnd(5) * 6),
    h: Math.round(9 + rnd(6) * 9),
    round: rnd(7) > 0.7,
    color: ['#0ea5e9', '#22c55e', '#eab308', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#14b8a6'][
      i % 8
    ],
  };
});

/** How long the thank-you message stays before the book closes back to the cover. */
const THANKS_MS = 3200;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/* ------------------------------------------------------------------ */
/* Rendering helpers                                                    */
/* ------------------------------------------------------------------ */

function ParaView({ para }: { para: PolicyPara }) {
  if (typeof para === 'string') return <div className="pb-li">{para}</div>;
  if ('p' in para) return <p className="pb-p">{para.p}</p>;
  if ('sub' in para) return <div className="pb-li pb-li--sub">{para.sub}</div>;
  const { columns, rows } = para.table;
  return (
    <table className="pb-table">
      {columns.length > 0 && (
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((c, ci) => (
              <td key={ci}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Everything a page needs to render itself. */
interface PageCtx {
  chapterStarts: number[];
  readIds: Set<string>;
  signerName: string;
  acknowledgedAt: string | null;
  agree: boolean;
  onAgree: (v: boolean) => void;
  onAcknowledge: () => void;
  onJump: (page: number) => void;
  onNext: () => void;
  onPrev: () => void;
}

function BlockView({ block, ctx }: { block: Block; ctx?: PageCtx }) {
  switch (block.kind) {
    case 'contentsHead':
      return (
        <div className="pb-block pb-contents-head">
          <h2 className="pb-contents-title">Policies</h2>
          <div className="pb-contents-sub">Contents · click a policy to open it</div>
        </div>
      );
    case 'contentsEntry': {
      const ch = POLICY_CHAPTERS[block.chapter];
      const start = ctx?.chapterStarts[block.chapter];
      const read = ctx?.readIds.has(ch.id);
      return (
        <div className="pb-block pb-entry-wrap">
          <button
            type="button"
            className={`pb-entry ${read ? 'is-read' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              if (start != null) ctx?.onJump(start);
            }}
          >
            <span className="pb-entry-no">{block.chapter + 1}.</span>
            <span className="pb-entry-title">{ch.shortTitle}</span>
            {read && (
              <Check className="pb-entry-tick" size={14} strokeWidth={3} aria-label="read" />
            )}
            <span className="pb-entry-dots" aria-hidden />
            <span className="pb-entry-page">{start ?? '00'}</span>
          </button>
        </div>
      );
    }
    case 'chapterHead': {
      const ch = POLICY_CHAPTERS[block.chapter];
      return (
        <div className="pb-block pb-chapter-head">
          <div className="pb-chapter-no" style={{ color: TAB_COLORS[block.chapter] }}>
            Policy {block.chapter + 1}
          </div>
          <h2 className="pb-chapter-title">{ch.title}</h2>
          <div className="pb-chapter-meta">Effective from {ch.effectiveFrom}</div>
        </div>
      );
    }
    case 'section':
      return (
        <div className="pb-block pb-section">
          {block.heading && <h3 className="pb-h">{block.heading}</h3>}
          <ParaView para={block.para} />
        </div>
      );
    case 'para':
      return (
        <div className="pb-block">
          <ParaView para={block.para} />
        </div>
      );
    case 'cont':
      return (
        <div className="pb-block pb-section pb-cont">
          <h3 className="pb-h">
            {block.heading} <span className="pb-cont-tag">(continued)</span>
          </h3>
        </div>
      );
    case 'note':
      return <div className="pb-block pb-note">{HR_NOTE}</div>;
    case 'sign':
      return <SignBlock ctx={ctx} />;
  }
}

type Side = 'left' | 'right';

/**
 * "Sign the handbook" — flows right after the Acknowledgement text. The signed state stays inside the
 * same card and is never taller than the form, so the measured page layout still holds.
 */
function SignBlock({ ctx }: { ctx?: PageCtx }) {
  const name = ctx?.signerName ?? 'Employee';
  return (
    <div className="pb-block pb-sign">
      <h2 className="pb-sign-title">
        <PenLine size={18} aria-hidden /> Sign the handbook
      </h2>
      <p className="pb-sign-text">
        By signing, you confirm the three points in the Acknowledgement section: you have reviewed
        these policies, you will report anything contrary to them, and you agree to abide by them.
      </p>
      <div className="pb-sign-card">
        {ctx?.acknowledgedAt ? (
          <div className="pb-sign-done">
            <div className="pb-stamp">
              <span className="pb-stamp-word">Acknowledged</span>
              <span className="pb-stamp-date">{formatDate(ctx.acknowledgedAt)}</span>
            </div>
            <div>
              <div className="pb-owner-name">{name}</div>
              <p className="pb-sign-thanks">
                You have acknowledged the GenNext Policies. Thank you — please keep following them,
                and contact the HR Department with any questions.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="pb-sign-label">Employee</div>
            <div className="pb-owner-name">{name}</div>
            <label className="pb-sign-check">
              <input
                type="checkbox"
                checked={ctx?.agree ?? false}
                onChange={(e) => ctx?.onAgree(e.target.checked)}
              />
              <span>
                I have read and understood the GenNext Policies and agree to abide by them.
              </span>
            </label>
            <button
              type="button"
              className="pb-sign-btn"
              disabled={!ctx?.agree}
              onClick={ctx?.onAcknowledge}
            >
              <PenLine size={15} aria-hidden /> I acknowledge
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function PageView({
  page,
  index,
  side,
  ctx,
  live,
}: {
  page: Page;
  index: number;
  side: Side;
  ctx: PageCtx;
  live: boolean;
}) {
  if (page.kind === 'cover') {
    return (
      <div className="pb-cover" onClick={live ? ctx.onNext : undefined}>
        <div className="pb-cover-frame">
          <div className="pb-cover-emblem">
            <BookOpen size={30} strokeWidth={1.8} aria-hidden />
          </div>
          <div className="pb-cover-kicker">Employee Handbook</div>
          <div className="pb-cover-title">
            <span className="pb-gen">Gen</span>
            <span className="pb-next">Next</span>
          </div>
          <div className="pb-cover-title pb-cover-title--2">Policies</div>
          <div className="pb-cover-line" aria-hidden />
          <div className="pb-cover-tagline">Solutions That Matters!</div>
          <div className="pb-cover-meta">
            {POLICY_CHAPTERS.length} policies · Effective from {POLICY_CHAPTERS[0].effectiveFrom}
          </div>
          <div className="pb-cover-hint">Click or press → to open the book</div>
        </div>
      </div>
    );
  }
  if (page.kind === 'backCover') {
    return (
      <div
        className={`pb-cover ${side === 'right' ? 'pb-cover--inside' : 'pb-cover--back'}`}
        onClick={live ? (side === 'right' ? ctx.onNext : ctx.onPrev) : undefined}
      >
        <div className="pb-cover-frame">
          <div className="pb-cover-emblem">
            <BookOpen size={26} strokeWidth={1.8} aria-hidden />
          </div>
          <div className="pb-cover-title pb-cover-title--small">
            <span className="pb-gen">Gen</span>
            <span className="pb-next">Next</span> PLM
          </div>
          <div className="pb-cover-tagline">Solutions That Matters!</div>
          <div className="pb-cover-meta">hr@gennextplm.com</div>
        </div>
      </div>
    );
  }

  const chapter = page.kind === 'content' ? page.chapter : -1;
  const running = chapter >= 0 ? `${chapter + 1}. ${POLICY_CHAPTERS[chapter].shortTitle}` : '';

  // Clicking the page itself turns it: right page → forward, left page → back.
  // Clicks on the page's own controls (contents links, the sign form) are left alone.
  const onPageClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, label, a, select, textarea')) return;
    if (side === 'right') ctx.onNext();
    else ctx.onPrev();
  };

  return (
    <div
      className={`pb-paper pb-paper--${side} ${live ? 'is-live' : ''}`}
      onClick={live ? onPageClick : undefined}
    >
      {running && <div className="pb-running">{running}</div>}
      <div className="pb-body">
        {page.kind === 'owner' ? (
          <div className="pb-owner">
            <div className="pb-owner-kicker">This handbook belongs to</div>
            <div className="pb-owner-name">{BOOK_OWNER}</div>
            <div className="pb-owner-rule" aria-hidden />
            <p className="pb-owner-text">
              These policies apply to every full-time employee of GenNext PLM. Read each chapter
              once — the contents page ticks off what you have read.
            </p>
            <p className="pb-owner-note">
              For any further clarifications, employees may contact the HR Department.
            </p>
          </div>
        ) : (
          page.blocks.map((b) => <BlockView key={b.key} block={b} ctx={ctx} />)
        )}
      </div>
      <div className="pb-folio">— {index} —</div>
      {side === 'right' && <div className="pb-curl" aria-hidden />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sizing                                                              */
/* ------------------------------------------------------------------ */

interface Dims {
  spread: boolean;
  tabs: boolean;
  pw: number;
  ph: number;
  padX: number;
  bodyH: number;
  fs: number;
}

/** Vertical room the stage needs around the book: 54px top + 22px bottom padding + the app's bottom padding and a little slack. */
const STAGE_CHROME = 110;

function computeDims(w: number, availH: number, fontSize: number): Dims | null {
  if (w <= 0) return null;
  const spread = w >= 900;
  const tabs = w >= 520;
  const side = (w >= 700 ? 64 : 8) + (tabs ? 34 : 0);
  const avail = w - 2 * side;
  let pw = Math.floor(Math.min(520, spread ? avail / 2 : avail));
  let ph = Math.round(pw * (spread ? 1.38 : 1.48));
  // Fit the book into what is left of the window below the stage's top, so the page doesn't scroll.
  const maxH = Math.max(360, availH - STAGE_CHROME);
  if (ph > maxH) {
    ph = maxH;
    if (spread) pw = Math.min(pw, Math.round(ph * 0.8));
  }
  const padX = pw < 400 ? 22 : 34;
  const fs = pw < 400 ? fontSize - 0.5 : fontSize;
  // 50px top (running head) + 46px bottom (folio)
  return { spread, tabs, pw, ph, padX, bodyH: ph - 96, fs };
}

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

/* ------------------------------------------------------------------ */
/* The book                                                            */
/* ------------------------------------------------------------------ */

type Flip =
  | { mode: 'spread'; from: number; to: number; target: number }
  | { mode: 'single'; from: number; to: number };

export interface PolicyBookHandle {
  jumpToBlock: (key: string) => void;
  jumpToChapter: (chapter: number) => void;
}

interface PolicyBookProps {
  ref?: Ref<PolicyBookHandle>;
  /** The logged-in employee's name, shown on the sign form. */
  signerName: string;
  readIds: Set<string>;
  onChapterRead: (id: string) => void;
  fontSize: number;
  canShrink: boolean;
  canGrow: boolean;
  onFontChange: (delta: number) => void;
  acknowledgedAt: string | null;
  onAcknowledge: () => void;
}

const FLIP_MS = 850;

export default function PolicyBook({
  ref,
  signerName,
  readIds,
  onChapterRead,
  fontSize,
  canShrink,
  canGrow,
  onFontChange,
  acknowledgedAt,
  onAcknowledge,
}: PolicyBookProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const swipeX = useRef<number | null>(null);
  const [box, setBox] = useState({ w: 0, availH: 800 });
  const [layout, setLayout] = useState<Layout | null>(null);
  const [page, setPage] = useState(0);
  const [flip, setFlip] = useState<Flip | null>(null);
  const [agree, setAgree] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const reduceMotion = usePrefersReducedMotion();
  const layoutRef = useRef<Layout | null>(null);
  const pageRef = useRef(0);
  useEffect(() => {
    layoutRef.current = layout;
    pageRef.current = page;
  }, [layout, page]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      // Distance from the top of the page to the stage, ignoring any scrolling.
      let top = 0;
      for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
        top += n.offsetTop;
      }
      const next = { w: el.clientWidth, availH: window.innerHeight - top };
      setBox((b) => (b.w === next.w && b.availH === next.availH ? b : next));
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const dims = useMemo(
    () => computeDims(box.w, box.availH, fontSize),
    [box.w, box.availH, fontSize],
  );

  // Measure every block at the current page width and text size, then paginate.
  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el || !dims) return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      const heights: Record<string, number> = {};
      el.querySelectorAll<HTMLElement>('[data-bk]').forEach((n) => {
        heights[n.dataset.bk as string] = n.getBoundingClientRect().height;
      });
      const nextLayout = buildLayout(heights, dims.bodyH);
      setLayout(nextLayout);
      // Re-pagination (resize, text size) shifts page numbers, so keep the reader on the same text.
      const old = layoutRef.current;
      if (old) {
        const key = pageKey(old.pages[pageRef.current]);
        setPage(key ? Math.max(0, findPage(nextLayout.pages, key)) : 0);
      }
    };
    run();
    document.fonts?.ready.then(run);
    return () => {
      cancelled = true;
    };
  }, [dims]);

  const pages = useMemo(() => layout?.pages ?? [], [layout]);
  const chapterStarts = useMemo(() => layout?.chapterStarts ?? [], [layout]);
  // Highest number of leaves that can be turned; with an odd page count the last page stays on the right.
  const leaves = Math.floor(pages.length / 2);
  const spread = dims?.spread ?? true;
  const safePage = Math.min(page, Math.max(0, pages.length - 1));

  // On phones (one page at a time) the inside back cover is skipped.
  const visibleSingle = useMemo(
    () => pages.map((_, i) => i).filter((i) => pages[i].kind !== 'backCover'),
    [pages],
  );
  const singleOf = useCallback(
    (p: number) =>
      visibleSingle.find((i) => i >= p) ?? visibleSingle[visibleSingle.length - 1] ?? 0,
    [visibleSingle],
  );

  const turned = Math.ceil(safePage / 2);
  const focusOfTurned = useCallback(
    (t: number) => Math.min(2 * t, pages.length - 1),
    [pages.length],
  );
  const curSingle = singleOf(safePage);

  const goTo = useCallback(
    (target: number, instant = false) => {
      if (!layout || flip) return;
      const tgt = Math.max(0, Math.min(pages.length - 1, target));
      if (spread) {
        const from = Math.ceil(safePage / 2);
        const to = Math.ceil(tgt / 2);
        if (from === to) return;
        if (instant || reduceMotion) setPage(tgt);
        else setFlip({ mode: 'spread', from, to, target: tgt });
      } else {
        const to = singleOf(tgt);
        if (to === curSingle) return;
        if (instant || reduceMotion) setPage(to);
        else setFlip({ mode: 'single', from: curSingle, to });
      }
    },
    [layout, flip, pages.length, spread, safePage, reduceMotion, singleOf, curSingle],
  );

  // Turning past the last page goes back to the start of the book.
  const next = useCallback(() => {
    if (spread) {
      goTo(turned < leaves ? focusOfTurned(turned + 1) : 0);
    } else {
      const i = visibleSingle.indexOf(curSingle);
      goTo(i >= 0 && i < visibleSingle.length - 1 ? visibleSingle[i + 1] : 0);
    }
  }, [spread, turned, leaves, goTo, focusOfTurned, visibleSingle, curSingle]);

  const prev = useCallback(() => {
    if (spread) {
      if (turned > 0) goTo(focusOfTurned(turned - 1));
    } else {
      const i = visibleSingle.indexOf(curSingle);
      if (i > 0) goTo(visibleSingle[i - 1]);
    }
  }, [spread, turned, goTo, focusOfTurned, visibleSingle, curSingle]);

  const reveal = () => rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /* ---- signing: thank-you burst, then back to the cover ---- */
  const goToRef = useRef(goTo);
  useEffect(() => {
    goToRef.current = goTo;
  }, [goTo]);

  const finishThanks = useCallback(() => {
    setCelebrate(false);
    goToRef.current(0);
  }, []);

  useEffect(() => {
    if (!celebrate) return;
    const t = window.setTimeout(finishThanks, THANKS_MS);
    return () => window.clearTimeout(t);
  }, [celebrate, finishThanks]);

  const handleAcknowledge = () => {
    onAcknowledge();
    setAgree(false);
    setCelebrate(true);
  };

  useImperativeHandle(
    ref,
    () => ({
      jumpToBlock: (key) => {
        const i = findPage(pages, key);
        if (i >= 0) {
          reveal();
          goTo(i);
        }
      },
      jumpToChapter: (chapter) => {
        const i = chapterStarts[chapter];
        if (i != null) {
          reveal();
          goTo(i);
        }
      },
    }),
    [pages, chapterStarts, goTo],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') next();
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev]);

  const onLeafEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if (!flip || !e.animationName.startsWith('pb-turn')) return;
    setPage(flip.mode === 'spread' ? flip.target : flip.to);
    setFlip(null);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') swipeX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (swipeX.current == null) return;
    const dx = e.clientX - swipeX.current;
    swipeX.current = null;
    if (dx < -50) next();
    else if (dx > 50) prev();
  };

  const ctx: PageCtx = {
    chapterStarts,
    readIds,
    signerName,
    acknowledgedAt,
    agree,
    onAgree: setAgree,
    onAcknowledge: handleAcknowledge,
    onJump: goTo,
    onNext: next,
    onPrev: prev,
  };

  const render = (i: number | null, side: Side, live = true) =>
    i == null || i < 0 || i >= pages.length ? null : (
      <PageView page={pages[i]} index={i} side={side} ctx={ctx} live={live} />
    );

  /* ---- what sits where ---- */
  let leftIdx: number | null = null;
  let rightIdx: number | null;
  let leafFront: number | null = null;
  let leafBack: number | null = null;
  let leafDir: 'fwd' | 'back' | null = null;
  let restTurned = turned;

  if (spread) {
    if (flip?.mode === 'spread') {
      restTurned = flip.to;
      if (flip.to > flip.from) {
        leftIdx = flip.from > 0 ? 2 * flip.from - 1 : null;
        rightIdx = 2 * flip.to < pages.length ? 2 * flip.to : null;
        leafFront = 2 * flip.from;
        leafBack = 2 * flip.to - 1;
        leafDir = 'fwd';
      } else {
        leftIdx = flip.to > 0 ? 2 * flip.to - 1 : null;
        rightIdx = 2 * flip.from < pages.length ? 2 * flip.from : null;
        leafFront = 2 * flip.to;
        leafBack = 2 * flip.from - 1;
        leafDir = 'back';
      }
    } else {
      leftIdx = turned > 0 ? 2 * turned - 1 : null;
      rightIdx = 2 * turned < pages.length ? 2 * turned : null;
    }
  } else if (flip?.mode === 'single') {
    if (flip.to > flip.from) {
      rightIdx = flip.to;
      leafFront = flip.from;
      leafDir = 'fwd';
    } else {
      rightIdx = flip.from;
      leafFront = flip.to;
      leafDir = 'back';
    }
  } else {
    rightIdx = curSingle;
  }

  const isOpen = spread
    ? restTurned > 0 && 2 * restTurned < pages.length
    : pages[curSingle]?.kind !== 'cover' && pages[curSingle]?.kind !== 'backCover';

  /* ---- reading progress: a policy counts as read once its last page is on screen ---- */
  const visibleNow = flip ? [] : spread ? [leftIdx, rightIdx] : [curSingle];
  const visibleSig = visibleNow.join(',');
  useEffect(() => {
    if (!layout || !visibleSig) return;
    const shown = visibleSig.split(',').filter(Boolean).map(Number);
    layout.chapterEnds.forEach((end, ci) => {
      if (shown.includes(end)) onChapterRead(POLICY_CHAPTERS[ci].id);
    });
  }, [layout, visibleSig, onChapterRead]);

  /* ---- which policy is open (highlights its tab) ---- */
  const focus = spread ? (2 * turned < pages.length ? 2 * turned : 2 * turned - 1) : curSingle;
  const focusPage = pages[focus];
  const leftPage = spread && leftIdx != null ? pages[leftIdx] : undefined;
  const currentChapter =
    focusPage?.kind === 'content'
      ? focusPage.chapter
      : leftPage?.kind === 'content'
        ? leftPage.chapter
        : -1;

  const tabStep = dims ? (dims.ph - 36) / POLICY_CHAPTERS.length : 0;
  const rootStyle = dims
    ? ({
        '--pw': `${dims.pw}px`,
        '--ph': `${dims.ph}px`,
        '--padx': `${dims.padX}px`,
        '--fs': `${dims.fs}px`,
        '--bodyh': `${dims.bodyH}px`,
        '--pb-dur': `${FLIP_MS}ms`,
      } as CSSProperties)
    : undefined;

  return (
    <div
      ref={rootRef}
      className={`pb-root ${dims && dims.pw < 420 ? 'is-narrow' : ''}`}
      style={rootStyle}
    >
      <div
        ref={stageRef}
        className="pb-stage"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        {dims && layout && (
          <div
            className={`pb-book ${spread ? 'pb-book--spread' : 'pb-book--single'} ${flip ? 'is-flipping' : ''}`}
          >
            {spread && isOpen && <div className="pb-edges pb-edges--left" aria-hidden />}
            {spread && isOpen && <div className="pb-edges pb-edges--right" aria-hidden />}

            {spread && <div className="pb-slot pb-slot--left">{render(leftIdx, 'left')}</div>}
            <div className="pb-slot pb-slot--right">{render(rightIdx, 'right')}</div>
            {spread && isOpen && <div className="pb-spine" aria-hidden />}

            {leafDir && leafFront != null && (
              <div className={`pb-leaf pb-leaf--${leafDir}`} onAnimationEnd={onLeafEnd} aria-hidden>
                <div className="pb-face pb-face--front">{render(leafFront, 'right', false)}</div>
                <div className="pb-face pb-face--back">
                  {spread ? (
                    render(leafBack, 'left', false)
                  ) : (
                    <div className="pb-paper pb-paper--left" />
                  )}
                </div>
              </div>
            )}

            {dims.tabs &&
              isOpen &&
              POLICY_CHAPTERS.map((ch, i) => (
                <button
                  key={ch.id}
                  type="button"
                  className={`pb-tab ${i === currentChapter ? 'is-active' : ''}`}
                  style={{
                    top: 18 + i * tabStep,
                    height: tabStep - 4,
                    ['--tab-c' as string]: TAB_COLORS[i],
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    goTo(chapterStarts[i]);
                  }}
                  aria-label={`Open policy ${i + 1}: ${ch.title}`}
                >
                  <span className="pb-tab-no">{i + 1}</span>
                  <span className="pb-tab-label">{ch.shortTitle}</span>
                </button>
              ))}
          </div>
        )}
        {/* Text size, top-right corner of the book area */}
        <div className="pb-fontctl">
          <button
            type="button"
            className="pb-icon-btn"
            onClick={() => onFontChange(-1)}
            disabled={!canShrink}
            aria-label="Smaller text"
            title="Smaller text"
          >
            <ALargeSmall size={17} aria-hidden />
            <span className="pb-icon-sup">−</span>
          </button>
          <button
            type="button"
            className="pb-icon-btn"
            onClick={() => onFontChange(1)}
            disabled={!canGrow}
            aria-label="Larger text"
            title="Larger text"
          >
            <ALargeSmall size={17} aria-hidden />
            <span className="pb-icon-sup">+</span>
          </button>
        </div>

        {/* Thank-you burst after signing; closes the book back to the cover on its own (or on click). */}
        {celebrate && (
          <div className="pb-thanks" role="status" onClick={finishThanks}>
            {!reduceMotion && (
              <div className="pb-confetti" aria-hidden>
                {CONFETTI.map((c, i) => (
                  <span
                    key={i}
                    style={{
                      ['--x' as string]: `${c.x}px`,
                      ['--y' as string]: `${c.y}px`,
                      ['--r' as string]: `${c.rot}deg`,
                      width: c.w,
                      height: c.round ? c.w : c.h,
                      borderRadius: c.round ? '50%' : 2,
                      background: c.color,
                      animationDelay: `${c.delay}s`,
                    }}
                  />
                ))}
              </div>
            )}
            <div className="pb-thanks-card">
              <PartyPopper size={40} className="pb-thanks-icon" aria-hidden />
              <div className="pb-thanks-title">Thank you, {signerName}!</div>
              <div className="pb-thanks-text">You have acknowledged the GenNext Policies.</div>
              <div className="pb-thanks-sub">Taking you back to the start…</div>
            </div>
          </div>
        )}
      </div>

      {/* Off-screen copy of every block at the real page width, used only to measure heights for
          pagination. The zero-size clip keeps it from making the page taller (and scrollable). */}
      {dims && (
        <div className="pb-measure-clip" aria-hidden inert>
          <div ref={measureRef} className="pb-measure" style={{ width: dims.pw - 2 * dims.padX }}>
            {ALL_BLOCKS.map((b) => (
              <div key={b.key} data-bk={b.key}>
                <BlockView block={b} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
