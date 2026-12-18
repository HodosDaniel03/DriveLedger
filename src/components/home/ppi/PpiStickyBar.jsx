import React from 'react';
import { FileText, RotateCcw, TrendingDown } from 'lucide-react';

export default function PpiStickyBar({
  reviewedCount,
  totalCount,
  progressPct,
  flaggedCount,
  naCount,
  totalDeductionUsd,
  recommendedOpeningOfferUsd,
  formatCurrency,
  onReset,
  onOpenSummary,
}) {
  const flagLabel = flaggedCount === 1 ? 'flag' : 'flags';
  const safeMax = Math.max(1, totalCount || 1);
  const clampedPct = Math.max(0, Math.min(100, Number(progressPct) || 0));

  return (
    <>
      {/* Desktop Sticky Top Linear Progress & Live Haggle Counter Bar */}
      <div
        data-testid="ppi-desktop-sticky-bar"
        className="hidden lg:flex lg:flex-col lg:sticky lg:top-[5.25rem] z-20 gap-2.5 rounded-2xl border border-border/90 dark:border-zinc-800 bg-surface/95 dark:bg-[#121215]/95 backdrop-blur-md px-5 py-3 shadow-sm print:hidden"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="inline-flex items-center justify-center rounded-xl bg-[#183D22] dark:bg-emerald-600 text-white px-2.5 py-1 font-mono text-xs font-bold tabular-nums shrink-0">
              {clampedPct}%
            </span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-xs">
              <span className="font-semibold text-ink dark:text-zinc-100">
                <span className="font-mono tabular-nums">
                  {reviewedCount} / {totalCount}
                </span>{' '}
                checked
              </span>
              <span
                className={`font-medium ${
                  flaggedCount > 0
                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                    : 'text-muted dark:text-zinc-400'
                }`}
              >
                <span className="font-mono tabular-nums">{flaggedCount}</span> {flagLabel}
              </span>
              {naCount > 0 && (
                <span className="text-muted dark:text-zinc-400">
                  <span className="font-mono tabular-nums">{naCount}</span> N/A
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              data-testid="ppi-live-haggle-counter"
              className="flex items-center gap-3 text-xs font-sans border-r border-border/80 dark:border-zinc-800 pr-3"
            >
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/50 px-2.5 py-1">
                <TrendingDown aria-hidden="true" className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
                <span className="text-rose-800 dark:text-rose-300 font-medium">
                  Justified Discount:
                </span>
                <span className="font-mono font-bold tabular-nums text-rose-700 dark:text-rose-300">
                  -{formatCurrency(totalDeductionUsd)}
                </span>
              </div>
              <div>
                <span className="text-muted dark:text-zinc-400 mr-1.5">Target Offer</span>
                <span className="font-mono font-bold tabular-nums text-ink dark:text-zinc-50">
                  {formatCurrency(recommendedOpeningOfferUsd)}
                </span>
              </div>
            </div>

            {reviewedCount > 0 && (
              <button
                type="button"
                onClick={onReset}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-sans font-medium text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-900 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSummary}
              className="min-h-[40px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Summary &amp; Offer</span>
            </button>
          </div>
        </div>

        {/* Semantic <progress> + Visual Linear Completion Track */}
        <div className="relative w-full">
          <progress
            value={reviewedCount}
            max={safeMax}
            aria-label="Inspection checklist completion"
            className="sr-only"
          >
            {clampedPct}%
          </progress>
          <div
            aria-hidden="true"
            className="h-1.5 w-full rounded-full bg-surface-subtle dark:bg-zinc-800 overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[#183D22] dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Mobile Compact Sticky Bottom Bar with Top Linear Progress Strip & Live Haggle Counter */}
      <div
        data-testid="ppi-mobile-sticky-bar"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-border dark:border-zinc-800 bg-surface/95 dark:bg-zinc-950/95 backdrop-blur-md shadow-lg safe-area-x print:hidden"
      >
        <div
          aria-hidden="true"
          className="h-1 w-full bg-surface-subtle dark:bg-zinc-800 overflow-hidden"
        >
          <div
            className="h-full bg-[#183D22] dark:bg-emerald-500 transition-all duration-300"
            style={{ width: `${clampedPct}%` }}
          />
        </div>
        <div className="px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[11px] font-medium tabular-nums text-muted dark:text-zinc-400 truncate">
              {reviewedCount}/{totalCount} ({clampedPct}%) ·{' '}
              <span className={flaggedCount > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}>
                {flaggedCount} {flagLabel}
              </span>
              {naCount > 0 ? ` · ${naCount} N/A` : ''}
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50 truncate">
              <span className="text-rose-700 dark:text-rose-400">
                -{formatCurrency(totalDeductionUsd)}
              </span>{' '}
              · Offer {formatCurrency(recommendedOpeningOfferUsd)}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSummary}
            className="min-h-[44px] shrink-0 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-2 font-sans text-xs font-semibold transition-colors cursor-pointer"
          >
            Summary ↑
          </button>
        </div>
      </div>
    </>
  );
}
