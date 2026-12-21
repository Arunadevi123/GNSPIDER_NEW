import { useMemo, useRef, useState } from 'react';
import { BookOpen, Search, Sparkles, X } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PolicyBook, { type PolicyBookHandle } from './PolicyBook';
import { POLICY_CHAPTERS } from './policyData';
import { queryTerms, searchPolicies, wordKey } from './policySearch';
import { FONT_SIZES, usePolicyProgress } from './usePolicyProgress';
import './PoliciesPage.css';

const SUGGESTIONS = [
  'How many hours per day?',
  'Probation for freshers',
  'Gift limit',
  'When is salary paid?',
  'Who can work remotely?',
  'Travel reimbursement deadline',
];

/** Shortens a long paragraph around its first matching word. */
function snippet(text: string, keys: Set<string>) {
  const m = [...text.matchAll(/[A-Za-z0-9]+/g)].find(
    (w) => w[0].length > 1 && keys.has(wordKey(w[0])),
  );
  const at = m?.index ?? 0;
  const start = Math.max(0, at - 70);
  const end = Math.min(text.length, start + 220);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

function Highlight({ text, keys }: { text: string; keys: Set<string> }) {
  return (
    <>
      {text
        .split(/([A-Za-z0-9]+)/)
        .map((part, i) =>
          part.length > 1 && keys.has(wordKey(part)) ? (
            <mark key={i}>{part}</mark>
          ) : (
            <span key={i}>{part}</span>
          ),
        )}
    </>
  );
}

export default function PoliciesPage() {
  const { user } = useAuth();
  const progress = usePolicyProgress(user?.id);
  const bookRef = useRef<PolicyBookHandle>(null);
  const [query, setQuery] = useState('');
  const readCount = POLICY_CHAPTERS.filter((c) => progress.readIds.has(c.id)).length;
  const total = POLICY_CHAPTERS.length;

  const hits = useMemo(() => searchPolicies(query), [query]);
  const termKeys = useMemo(() => new Set(queryTerms(query).map(wordKey)), [query]);

  return (
    <div className="pp-page">
      <div className="pp-top">
        <section className="pp-hero" aria-label="Reading progress">
          <div className="pp-hero-icon">
            <BookOpen size={22} aria-hidden />
          </div>
          <div className="pp-hero-body">
            <h1 className="pp-hero-title">
              <span className="pp-gen">Gen</span>Next Policies
            </h1>
            <div className="pp-hero-sub">
              You have read {readCount} of {total} policies
              {progress.acknowledgedAt ? ' · Acknowledged' : ''}
            </div>
            <div
              className="pp-progress"
              role="progressbar"
              aria-label="Policies read"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={readCount}
            >
              <div
                className="pp-progress-fill"
                style={{ width: `${(readCount / total) * 100}%` }}
              />
            </div>
          </div>
        </section>

        <section className="pp-ask" aria-label="Ask the handbook">
          <form
            className="pp-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (hits[0]) bookRef.current?.jumpToBlock(hits[0].blockKey);
            }}
          >
            <Sparkles size={16} className="pp-search-spark" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Ask the handbook — e.g. "How many hours per day?" or "gift limit"'
              aria-label="Ask the handbook"
            />
            {query ? (
              <button
                type="button"
                className="pp-search-btn"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : (
              <Search size={16} className="pp-search-icon" aria-hidden />
            )}
          </form>

          {!query && (
            <div className="pp-chips">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="pp-chip" onClick={() => setQuery(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}

          {query && (
            <ul className="pp-hits" aria-live="polite">
              {hits.length === 0 && (
                <li className="pp-hit-empty">No matching policy text. Try other words.</li>
              )}
              {hits.map((h) => (
                <li key={h.blockKey}>
                  <button
                    type="button"
                    className="pp-hit"
                    onClick={() => bookRef.current?.jumpToBlock(h.blockKey)}
                  >
                    <span className="pp-hit-where">
                      {h.chapter + 1}. {POLICY_CHAPTERS[h.chapter].shortTitle}
                      {h.heading && ` · ${h.heading}`}
                    </span>
                    <span className="pp-hit-text">
                      <Highlight text={snippet(h.text, termKeys)} keys={termKeys} />
                    </span>
                    <span className="pp-hit-open">Open page →</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <PolicyBook
        ref={bookRef}
        signerName={user?.name || 'Employee'}
        readIds={progress.readIds}
        onChapterRead={progress.markRead}
        fontSize={progress.fontSize}
        canShrink={progress.fontStep > 0}
        canGrow={progress.fontStep < FONT_SIZES.length - 1}
        onFontChange={progress.changeFont}
        acknowledgedAt={progress.acknowledgedAt}
        onAcknowledge={progress.acknowledge}
      />
    </div>
  );
}
