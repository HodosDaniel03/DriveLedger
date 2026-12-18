import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  ArrowRight,
  Share2,
  Printer,
  Check,
  RotateCcw,
  Car,
  ChevronDown,
  FileText,
  AlertTriangle,
  Clock,
  Copy,
  X,
  MessageSquare,
} from 'lucide-react';
import { VEHICLE_PRESETS, getPresetById } from '../../data/vehiclePresets';
import { useUnits } from '../../context/UnitContext';
import { useGarage } from '../../context/GarageContext';
import { Card, RiskBadge } from '../common/OdometerPrimitives';
import { generatePpiChecklist } from '../../data/breakEvenAndPpi.js';
import {
  MAINTENANCE_COMPONENTS,
  evaluateComponentHealth,
  resolvePowertrainType,
  isPureElectric,
} from '../../data/maintenanceData.js';
import { estimateMileageAdjustedMarketValue } from '../../data/fixOrSellEngine.js';
import VinCheckBanner from '../monetization/VinCheckBanner';
import ToolEditorialSection from '../seo/ToolEditorialSection';
import VehicleInternalLinks from '../seo/VehicleInternalLinks';
import VehicleSelect from '../common/VehicleSelect';
import VehicleVisualCard from '../common/vehicle/VehicleVisualCard.jsx';
import {
  PPI_POPULAR_SHORTCUTS,
  sanitizeStep,
  groupStepsByStage,
  buildSellerNegotiationScript,
} from './ppi/ppiStages.js';
import PpiStickyBar from './ppi/PpiStickyBar.jsx';
import PpiVehiclePickerDialog from './ppi/PpiVehiclePickerDialog.jsx';
import PpiLiveGovLookupBar from './ppi/PpiLiveGovLookupBar.jsx';
import ZeroDeadEndBridge from '../common/ZeroDeadEndBridge.jsx';

export { generatePpiChecklist };

function readUrlNumericParam(name, allowZero = false) {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get(name);
    if (raw === null || raw.trim() === '') return null;
    const num = Number(raw);
    if (!Number.isFinite(num)) return null;
    if (allowZero ? num < 0 : num <= 0) return null;
    return Math.round(num);
  } catch {
    return null;
  }
}

function resolveValidPreset(id, garage) {
  if (!id || typeof id !== 'string') return null;
  if (typeof garage?.resolvePreset === 'function') {
    return garage.resolvePreset(id);
  }
  return VEHICLE_PRESETS.some((p) => p.id === id) ? getPresetById(id) : null;
}

function collectNonEmptyInspectorNotes(inspectionSteps = [], stepNotes = {}) {
  const seenIds = new Set();
  const entries = [];
  for (const step of inspectionSteps) {
    if (!step?.id) continue;
    seenIds.add(step.id);
    const trimmed = String(stepNotes[step.id] || '').trim();
    if (trimmed) {
      entries.push({ stepId: step.id, title: step.title, note: trimmed });
    }
  }
  for (const [stepId, rawNote] of Object.entries(stepNotes || {})) {
    if (seenIds.has(stepId)) continue;
    const trimmed = String(rawNote || '').trim();
    if (trimmed) {
      entries.push({ stepId, title: stepId, note: trimmed });
    }
  }
  return entries;
}

function buildFullInspectionSummaryReport({
  vehicle,
  askingPriceUsd,
  odometerMiles,
  negotiationTargets,
  reviewedCount = 0,
  totalCount = 0,
  naCount = 0,
  formatCurrency,
  formatDistance,
  inspectionSteps = [],
  stepNotes = {},
}) {
  const baseReport = buildSellerNegotiationScript({
    vehicle,
    askingPriceUsd,
    odometerMiles,
    negotiationTargets,
    reviewedCount,
    totalCount,
    naCount,
    formatCurrency,
    formatDistance,
  });
  if (!baseReport) return '';
  const noteEntries = collectNonEmptyInspectorNotes(inspectionSteps, stepNotes);
  if (noteEntries.length === 0) return baseReport;

  const noteLines = [
    '',
    'Inspector Notes:',
    ...noteEntries.map((entry) => `- ${entry.title}: ${entry.note}`),
  ];
  return `${baseReport}\n${noteLines.join('\n')}`;
}

function isOutsideRect(clientX, clientY, panelEl) {
  if (
    !panelEl ||
    typeof panelEl.getBoundingClientRect !== 'function' ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY)
  ) {
    return true;
  }
  const rect = panelEl.getBoundingClientRect();
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

function legacyCopyText(text) {
  if (typeof document === 'undefined' || !document.body) return false;
  const previousFocus = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
  } catch {
    return false;
  } finally {
    field.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') {
      try {
        previousFocus.focus({ preventScroll: true });
      } catch {
        // Safe guard
      }
    }
  }
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return legacyCopyText(text);
  } catch {
    return legacyCopyText(text);
  }
}

function PpiStageWithNotesGroup({
  stage,
  stepStatuses,
  onSetStatus,
  stepNotes,
  expandedNotes,
  onToggleNoteExpand,
  onChangeNote,
  formatCurrency,
  registerDetailsRef,
}) {
  const stageReviewed = stage.steps.filter((s) => Boolean(stepStatuses[s.id])).length;
  const stageFlagged = stage.steps.filter((s) => stepStatuses[s.id] === 'flag').length;

  return (
    <details
      open
      ref={(el) => {
        if (typeof registerDetailsRef === 'function') {
          registerDetailsRef(stage.id, el);
        }
      }}
      data-testid={`ppi-stage-${stage.id}`}
      className="dl-disclosure group rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] shadow-card print:border-gray-400 print:shadow-none"
    >
      <summary className="min-h-[52px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 select-none hover:bg-surface-subtle/60 dark:hover:bg-zinc-900/50 transition-colors rounded-2xl group-open:rounded-b-none">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-surface-subtle dark:bg-zinc-800 border border-border/80 dark:border-zinc-700 font-mono text-xs font-bold tabular-nums text-ink dark:text-zinc-100 inline-flex items-center justify-center shrink-0">
            {stage.stageNumber}
          </span>
          <div className="min-w-0">
            <span className="font-sans text-sm sm:text-base font-semibold tracking-tight text-ink dark:text-zinc-50 block truncate print:text-black">
              {stage.title}
            </span>
            <span className="hidden md:block font-sans text-xs text-muted dark:text-zinc-400 truncate print:hidden">
              {stage.description}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {stageFlagged > 0 && (
            <span className="inline-flex items-center rounded-md bg-rose-50/90 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/40 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
              {stageFlagged} flagged
            </span>
          )}
          <span className="inline-flex items-center rounded-md bg-surface-subtle dark:bg-zinc-800/80 text-ink dark:text-zinc-200 border border-border/80 dark:border-zinc-700/70 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums">
            {stageReviewed}/{stage.steps.length}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="w-4 h-4 text-muted dark:text-zinc-400 transition-transform duration-200 group-open:rotate-180 print:hidden"
          />
        </div>
      </summary>

      <div className="divide-y divide-border/70 dark:divide-zinc-800 border-t border-border/70 dark:border-zinc-800 print:border-gray-400">
        {stage.steps.map((s) => {
          const status = stepStatuses[s.id] || null;
          const isPass = status === 'pass';
          const isFlagged = status === 'flag';
          const isNa = status === 'na';
          const noteText = typeof stepNotes?.[s.id] === 'string' ? stepNotes[s.id] : '';
          const hasNote = noteText.trim().length > 0;
          const isNoteExpanded =
            expandedNotes?.[s.id] !== undefined ? Boolean(expandedNotes[s.id]) : hasNote;

          const rowToneClass = isFlagged
            ? 'bg-rose-50/50 dark:bg-rose-950/20 print:bg-white'
            : isPass
            ? 'bg-emerald-50/40 dark:bg-emerald-950/15 print:bg-white'
            : isNa
            ? 'bg-surface-subtle/60 dark:bg-zinc-900/40 opacity-80 print:bg-white'
            : 'bg-transparent';

          return (
            <div
              key={s.id}
              data-testid={`ppi-step-row-${s.id}`}
              className={`px-4 sm:px-5 py-4 space-y-2.5 transition-colors ${rowToneClass}`}
            >
              {/* Header row: #index, title, max 2 badges, and exposure */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono tabular-nums font-bold text-xs text-muted dark:text-zinc-400 shrink-0">
                    #{s.displayIndex}
                  </span>
                  <h3
                    className={`font-sans text-sm font-semibold tracking-tight print:text-black ${
                      isPass || isNa
                        ? 'line-through text-muted dark:text-zinc-400'
                        : 'text-ink dark:text-zinc-100'
                    }`}
                  >
                    {s.title}
                  </h3>
                  {s.isModelSpecific && (
                    <span className="inline-flex min-h-[22px] items-center px-2 py-0.5 rounded-md text-[11px] font-medium font-sans bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800/40 print:text-black print:border-black">
                      Known Model Flaw
                    </span>
                  )}
                  <RiskBadge level={s.riskLevel} label={s.riskLabel} />
                </div>

                <div className="font-sans text-xs font-semibold text-primary-700 dark:text-emerald-400 shrink-0 print:text-black">
                  Exposure:{' '}
                  <span className="font-mono tabular-nums">
                    {formatCurrency(s.minRepairUsd)}–{formatCurrency(s.maxRepairUsd)}
                  </span>
                </div>
              </div>

              {/* Focus & Inspection Procedure */}
              <p className="text-xs sm:text-[13px] text-body dark:text-zinc-300 leading-relaxed font-sans print:text-black">
                {s.focus}
              </p>

              <p className="rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 px-3 py-2 text-xs text-ink dark:text-zinc-200 leading-relaxed font-sans print:bg-gray-50 print:text-black">
                <strong>Inspection procedure:</strong> {s.inspectionMethod}
              </p>

              {/* Footer metadata + 3-state >= 44px controls */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-sans font-medium text-muted dark:text-zinc-400 print:text-gray-700 min-w-0">
                  <span className="break-words">{s.keyPids}</span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <Clock aria-hidden="true" className="w-3 h-3" />
                    {s.timeEst}
                  </span>
                  <button
                    type="button"
                    data-testid={`ppi-note-toggle-${s.id}`}
                    aria-expanded={isNoteExpanded}
                    aria-controls={`ppi-note-panel-${s.id}`}
                    onClick={(e) => {
                      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                      onToggleNoteExpand(s.id, isNoteExpanded);
                    }}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-sans font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer print:hidden ${
                      hasNote || isNoteExpanded
                        ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-[#183D22] dark:text-emerald-300'
                        : 'border-border/80 dark:border-zinc-700 bg-surface-subtle/80 dark:bg-zinc-900 text-ink dark:text-zinc-300 hover:bg-canvas dark:hover:bg-zinc-800'
                    }`}
                  >
                    <MessageSquare aria-hidden="true" className="w-3 h-3 shrink-0" />
                    <span>{hasNote ? 'Inspector Note (Saved)' : 'Inspector Note'}</span>
                  </button>
                </div>

                {/* Print-only status line */}
                <div className="hidden print:block font-mono text-xs font-semibold text-black">
                  {isFlagged
                    ? `[FLAGGED: -${formatCurrency(s.deductionUsd)}]`
                    : isPass
                    ? '[PASS]'
                    : isNa
                    ? '[N/A]'
                    : '[ ] Pass   [ ] Flag   [ ] N/A'}
                  {hasNote ? ` — Note: ${noteText.trim()}` : ''}
                </div>

                {/* Interactive >= 44px Pass / Flag / N/A controls */}
                <div
                  role="group"
                  aria-label={`Inspection result for ${s.title}`}
                  className="grid grid-cols-3 sm:inline-flex gap-2 shrink-0 print:hidden"
                >
                  <button
                    type="button"
                    aria-pressed={isPass ? 'true' : 'false'}
                    onClick={(e) => {
                      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                      onSetStatus(s.id, 'pass', e);
                    }}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-sans font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isPass
                        ? 'bg-[#183D22] text-white border-[#183D22] dark:bg-emerald-600 dark:border-emerald-500'
                        : 'bg-surface dark:bg-zinc-900 text-ink dark:text-zinc-200 border-border dark:border-zinc-700 hover:bg-surface-subtle dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Check aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>{isPass ? 'Passed' : 'Pass'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`flag-defect-${s.id}`}
                    aria-pressed={isFlagged ? 'true' : 'false'}
                    onClick={(e) => {
                      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                      onSetStatus(s.id, 'flag', e);
                    }}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-sans font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isFlagged
                        ? 'bg-score-poor text-white border-score-poor shadow-xs'
                        : 'bg-surface dark:bg-[#121215] text-danger-text dark:text-rose-300 border-[#F5C2C7] dark:border-rose-800 hover:bg-danger-bg dark:hover:bg-rose-950/30'
                    }`}
                  >
                    <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isFlagged ? 'Flagged' : 'Flag'}{' '}
                      <span className="font-mono tabular-nums">(-{formatCurrency(s.deductionUsd)})</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={isNa ? 'true' : 'false'}
                    onClick={(e) => {
                      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                      onSetStatus(s.id, 'na', e);
                    }}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-sans font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isNa
                        ? 'bg-zinc-700 text-white border-zinc-700 dark:bg-zinc-600 dark:border-zinc-500'
                        : 'bg-surface dark:bg-zinc-900 text-muted dark:text-zinc-300 border-border dark:border-zinc-700 hover:bg-surface-subtle dark:hover:bg-zinc-800'
                    }`}
                  >
                    <svg
                      aria-hidden="true"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-3.5 h-3.5 shrink-0"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <path d="m4.9 4.9 14.2 14.2" />
                    </svg>
                    <span>N/A</span>
                  </button>
                </div>
              </div>

              {/* Expandable Per-Step Inspector Note Input */}
              {isNoteExpanded && (
                <div id={`ppi-note-panel-${s.id}`} className="pt-2 print:hidden">
                  <label
                    htmlFor={`ppi-note-input-${s.id}`}
                    className="block font-sans text-[11px] font-medium text-muted dark:text-zinc-400 mb-1"
                  >
                    Inspector Note for {s.title}
                  </label>
                  <textarea
                    id={`ppi-note-input-${s.id}`}
                    data-testid={`ppi-note-input-${s.id}`}
                    rows={2}
                    value={noteText}
                    onChange={(e) => onChangeNote(s.id, e.target.value)}
                    placeholder="Record on-site findings, fault codes, paint readings, or seller remarks..."
                    className="w-full rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-3 py-2 text-xs font-sans text-ink dark:text-zinc-100 placeholder:text-muted/70 focus:border-[#183D22] dark:focus:border-emerald-500 outline-none"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function PpiSummaryWithNotesDialog({
  open,
  onClose,
  vehicle,
  askingPriceUsd,
  odometerMiles,
  negotiationTargets,
  reviewedCount,
  totalCount,
  naCount,
  formatCurrency,
  formatDistance,
  onShareLink,
  copyFeedback,
  onPrint,
  inspectionSteps,
  stepNotes,
}) {
  const dialogRef = useRef(null);
  const sheetRef = useRef(null);
  const scriptTimerRef = useRef(null);
  const [scriptCopyState, setScriptCopyState] = useState('idle');
  const dialogId = 'ppi-summary-dialog';

  useEffect(() => {
    return () => {
      if (scriptTimerRef.current) clearTimeout(scriptTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) setScriptCopyState('idle');
  }, [open]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const dialogEl =
      dialogRef.current ||
      (typeof document.getElementById === 'function' ? document.getElementById(dialogId) : null);
    if (!dialogEl) return undefined;

    if (open) {
      if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
        try {
          dialogEl.showModal();
        } catch {
          // Safe guard in mock DOM
        }
      }
    } else if (typeof dialogEl.close === 'function' && dialogEl.open) {
      try {
        dialogEl.close();
      } catch {
        // Safe guard
      }
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open || typeof document === 'undefined' || typeof HTMLDialogElement === 'undefined') {
      return undefined;
    }
    if ('closedBy' in HTMLDialogElement.prototype) return undefined;

    const dialogEl =
      dialogRef.current ||
      (typeof document.getElementById === 'function' ? document.getElementById(dialogId) : null);
    if (!dialogEl || typeof dialogEl.addEventListener !== 'function') return undefined;

    let pressedOutside = false;
    const handlePointerDown = (event) => {
      pressedOutside =
        event.target === dialogEl && isOutsideRect(event.clientX, event.clientY, sheetRef.current);
    };
    const handlePointerUp = (event) => {
      if (
        pressedOutside &&
        event.target === dialogEl &&
        isOutsideRect(event.clientX, event.clientY, sheetRef.current)
      ) {
        if (typeof onClose === 'function') onClose();
      }
      pressedOutside = false;
    };

    dialogEl.addEventListener('pointerdown', handlePointerDown);
    dialogEl.addEventListener('pointerup', handlePointerUp);
    return () => {
      if (typeof dialogEl.removeEventListener === 'function') {
        dialogEl.removeEventListener('pointerdown', handlePointerDown);
        dialogEl.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [open, onClose]);

  const sellerScript = useMemo(
    () =>
      buildFullInspectionSummaryReport({
        vehicle,
        askingPriceUsd,
        odometerMiles,
        negotiationTargets,
        reviewedCount,
        totalCount,
        naCount,
        formatCurrency,
        formatDistance,
        inspectionSteps,
        stepNotes,
      }),
    [
      vehicle,
      askingPriceUsd,
      odometerMiles,
      negotiationTargets,
      reviewedCount,
      totalCount,
      naCount,
      formatCurrency,
      formatDistance,
      inspectionSteps,
      stepNotes,
    ]
  );

  const nonEmptyNotes = useMemo(
    () => collectNonEmptyInspectorNotes(inspectionSteps, stepNotes),
    [inspectionSteps, stepNotes]
  );

  const handleCopyScript = async () => {
    if (!sellerScript) return;
    if (scriptTimerRef.current) clearTimeout(scriptTimerRef.current);
    const copied = await copyTextToClipboard(sellerScript);
    setScriptCopyState(copied ? 'copied' : 'failed');
    scriptTimerRef.current = setTimeout(() => {
      setScriptCopyState('idle');
    }, 2500);
  };

  if (!open || !vehicle) return null;

  const flaggedSteps = negotiationTargets?.flaggedSteps || [];

  return (
    <dialog
      ref={dialogRef}
      id={dialogId}
      closedby="any"
      aria-labelledby="ppi-summary-modal-title"
      data-testid="ppi-summary-dialog"
      onClose={() => {
        if (typeof onClose === 'function') onClose();
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          isOutsideRect(e.clientX, e.clientY, sheetRef.current) &&
          typeof onClose === 'function'
        ) {
          onClose();
        }
      }}
      className="dl-bottom-sheet-dialog sm:items-center sm:justify-center sm:p-4 print:hidden"
    >
      <div
        ref={sheetRef}
        className="w-full max-w-2xl max-h-[88dvh] rounded-t-2xl sm:rounded-2xl bg-surface dark:bg-[#121215] border-t border-x sm:border border-border dark:border-zinc-800 p-5 sm:p-6 shadow-xl overflow-y-auto safe-area-bottom space-y-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-border/80 dark:border-zinc-800">
          <div className="min-w-0">
            <h2
              id="ppi-summary-modal-title"
              className="font-sans text-lg font-bold tracking-tight text-ink dark:text-zinc-50"
            >
              Negotiation &amp; Print Summary
            </h2>
            <p className="font-sans text-xs sm:text-sm text-muted dark:text-zinc-400 mt-0.5 break-words">
              {vehicle.name} · <span className="font-mono tabular-nums">{formatDistance(odometerMiles)}</span> ·{' '}
              <span className="font-mono tabular-nums">
                {reviewedCount}/{totalCount}
              </span>{' '}
              checked
              {naCount > 0 ? ` (${naCount} N/A)` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close summary dialog"
            onClick={() => onClose && onClose()}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-muted hover:text-ink dark:hover:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-900 transition-colors shrink-0 cursor-pointer"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        {/* 4-Metric Negotiation Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border/70 dark:divide-zinc-800 rounded-xl bg-surface-subtle/70 dark:bg-zinc-900/60 border border-border/70 dark:border-zinc-800">
          <div className="p-3.5">
            <span className="block font-sans text-xs text-muted dark:text-zinc-400">Asking Price</span>
            <span className="mt-1 block font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50">
              {formatCurrency(askingPriceUsd)}
            </span>
          </div>
          <div className="p-3.5">
            <span className="block font-sans text-xs text-muted dark:text-zinc-400">Total Leverage</span>
            <span className="mt-1 block font-mono text-base font-bold tabular-nums text-rose-700 dark:text-rose-400">
              -{formatCurrency(negotiationTargets.totalDeductionUsd)}
            </span>
          </div>
          <div className="p-3.5 bg-[#183D22]/5 dark:bg-emerald-950/25">
            <span className="block font-sans text-xs font-medium text-[#183D22] dark:text-emerald-400">
              Opening Offer
            </span>
            <span className="mt-1 block font-mono text-base font-bold tabular-nums text-[#183D22] dark:text-emerald-300">
              {formatCurrency(negotiationTargets.recommendedOpeningOfferUsd)}
            </span>
          </div>
          <div className="p-3.5">
            <span className="block font-sans text-xs text-muted dark:text-zinc-400">Walk-Away Ceiling</span>
            <span className="mt-1 block font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50">
              {formatCurrency(negotiationTargets.walkAwayCeilingUsd)}
            </span>
          </div>
        </div>

        {/* Itemized Flagged Defects */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-sans text-sm font-semibold text-ink dark:text-zinc-100">
              Flagged Defects ({flaggedSteps.length})
            </h3>
            {negotiationTargets.wearReserveDeductionUsd > 0 && (
              <span className="font-mono text-xs tabular-nums text-muted dark:text-zinc-400">
                + Wear reserve -{formatCurrency(negotiationTargets.wearReserveDeductionUsd)}
              </span>
            )}
          </div>

          {flaggedSteps.length > 0 ? (
            <ul className="divide-y divide-border/70 dark:divide-zinc-800 rounded-xl border border-border/70 dark:border-zinc-800 bg-canvas/50 dark:bg-zinc-950/40">
              {flaggedSteps.map((item) => (
                <li key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="inline-flex items-center gap-2 font-sans font-medium text-ink dark:text-zinc-200 min-w-0">
                    <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400 shrink-0">
                    -{formatCurrency(item.deductionUsd)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl bg-surface-subtle/70 dark:bg-zinc-900/50 px-3.5 py-2.5 font-sans text-xs text-muted dark:text-zinc-400">
              No inspection defects flagged yet. Flag any discovered issues on-site to itemize repair deductions.
            </p>
          )}
        </div>

        {/* Non-Empty Inspector Notes */}
        {nonEmptyNotes.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-sans text-sm font-semibold text-ink dark:text-zinc-100">
              Inspector Notes ({nonEmptyNotes.length})
            </h3>
            <ul className="divide-y divide-border/70 dark:divide-zinc-800 rounded-xl border border-border/70 dark:border-zinc-800 bg-canvas/50 dark:bg-zinc-950/40">
              {nonEmptyNotes.map((entry) => (
                <li key={entry.stepId} className="px-3.5 py-2.5 text-xs space-y-0.5">
                  <span className="block font-sans font-semibold text-ink dark:text-zinc-200">
                    {entry.title}
                  </span>
                  <span className="block font-sans text-body dark:text-zinc-300">{entry.note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Copyable Seller Negotiation Script */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-sans text-sm font-semibold text-ink dark:text-zinc-100">
              Seller Negotiation Script
            </h3>
            <div className="flex items-center gap-2">
              <span role="status" className="font-sans text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {scriptCopyState === 'copied'
                  ? 'Copied to clipboard'
                  : scriptCopyState === 'failed'
                  ? 'Copy unavailable — select text below'
                  : ''}
              </span>
              <button
                type="button"
                onClick={handleCopyScript}
                className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 hover:bg-canvas dark:hover:bg-zinc-800 text-xs font-sans font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {scriptCopyState === 'copied' ? (
                  <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400" />
                )}
                <span>{scriptCopyState === 'copied' ? 'Copied' : 'Copy Script'}</span>
              </button>
            </div>
          </div>

          <pre
            id="ppi-seller-script"
            tabIndex={0}
            className="whitespace-pre-wrap break-words rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/80 border border-border/70 dark:border-zinc-800 p-3.5 font-sans text-xs leading-relaxed text-ink dark:text-zinc-200 max-h-48 overflow-y-auto"
          >
            {sellerScript}
          </pre>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border/80 dark:border-zinc-800">
          <button
            type="button"
            onClick={onShareLink}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 hover:bg-canvas dark:hover:bg-zinc-800 font-sans text-xs sm:text-sm font-semibold text-ink dark:text-zinc-100 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copyFeedback ? (
              <>
                <Check aria-hidden="true" className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Link copied!</span>
              </>
            ) : (
              <>
                <Share2 aria-hidden="true" className="w-4 h-4 text-muted dark:text-zinc-400" />
                <span>Share Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (typeof onClose === 'function') onClose();
              if (typeof onPrint === 'function') onPrint();
            }}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-sans text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Printer aria-hidden="true" className="w-4 h-4" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

function parseInitialStatusFromUrl() {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const map = {};
  const flaggedParam = params.get('flagged');
  if (flaggedParam) {
    flaggedParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((id) => {
        map[id] = 'flag';
      });
  }
  const naParam = params.get('na');
  if (naParam) {
    naParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((id) => {
        if (!map[id]) map[id] = 'na';
      });
  }
  return map;
}

export default function PreInspectionChecklist({
  presetId,
  hasSelectedVehicle = Boolean(presetId),
  currentOdometerMiles,
  initialOdometerMiles,
  standalone = false,
  onNavigateToObd,
  onNavigateToHybridObd,
  onNavigateToTco,
  onNavigateToRisk,
  onNavigateToRiskBracket,
  onNavigateToChecklist,
  onNavigateToCompare,
  onNavigateToVehicles,
  onSelectPreset,
}) {
  const {
    region,
    currencySymbol,
    distanceUnit,
    formatDistance,
    formatCurrency,
    convertMilesToRegion,
    convertRegionToMiles,
    convertUsdToRegion,
    convertRegionToUsd,
  } = useUnits();

  const garage = useGarage();

  const [selectedPreset, setSelectedPreset] = useState(() =>
    hasSelectedVehicle ? resolveValidPreset(presetId, garage) : null
  );
  const [draftPresetId, setDraftPresetId] = useState(() =>
    hasSelectedVehicle && resolveValidPreset(presetId, garage) ? presetId : null
  );
  const draftPreset = useMemo(() => resolveValidPreset(draftPresetId, garage), [draftPresetId, garage]);
  const isVehicleSelected = Boolean(selectedPreset);

  const initialSyncedValues = useMemo(() => {
    const urlOdo = readUrlNumericParam('odo', true);
    const urlPrice = readUrlNumericParam('price', false);
    const explicitPropRaw =
      initialOdometerMiles !== undefined && initialOdometerMiles !== null && initialOdometerMiles !== ''
        ? initialOdometerMiles
        : currentOdometerMiles;
    const propOdo =
      explicitPropRaw !== undefined &&
      explicitPropRaw !== null &&
      explicitPropRaw !== '' &&
      Number.isFinite(Number(explicitPropRaw)) &&
      Number(explicitPropRaw) > 0
        ? Math.round(Number(explicitPropRaw))
        : null;
    const overrides =
      selectedPreset && garage?.isProviderActive && typeof garage?.getVehicleOverrides === 'function'
        ? garage.getVehicleOverrides(selectedPreset.id) || {}
        : {};

    const resolvedOdo =
      urlOdo !== null
        ? urlOdo
        : propOdo !== null
          ? propOdo
          : overrides.odometerMiles !== undefined
            ? overrides.odometerMiles
            : selectedPreset
              ? Math.max(
                  0,
                  Number(selectedPreset.defaultOdometerMiles) >= 0
                    ? Math.round(Number(selectedPreset.defaultOdometerMiles))
                    : 75000
                )
              : 75000;

    const resolvedPrice =
      urlPrice !== null
        ? urlPrice
        : overrides.purchasePriceUsd !== undefined
          ? overrides.purchasePriceUsd
          : selectedPreset
            ? estimateMileageAdjustedMarketValue(selectedPreset, resolvedOdo)
            : 25000;

    return {
      odometerMiles: resolvedOdo,
      askingPriceUsd: resolvedPrice,
    };
    // Initial computation only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [odometerMiles, setOdometerMiles] = useState(initialSyncedValues.odometerMiles);
  const [askingPriceUsd, setAskingPriceUsd] = useState(initialSyncedValues.askingPriceUsd);

  // Draft input strings so clearing #ppi-asking-price / #ppi-odometer-input mid-edit doesn't snap back
  const [priceDraft, setPriceDraft] = useState(null);
  const [odoDraft, setOdoDraft] = useState(null);

  // Unified mutually exclusive step statuses: { [stepId]: 'pass' | 'flag' | 'na' }
  const [stepStatuses, setStepStatuses] = useState(parseInitialStatusFromUrl);

  // Local fallback notes & expand state per preset
  const [localPpiNotesByPreset, setLocalPpiNotesByPreset] = useState({});
  const [expandedNotesByPreset, setExpandedNotesByPreset] = useState({});

  const [copyFeedback, setCopyFeedback] = useState(false);
  const [summaryCopyFeedback, setSummaryCopyFeedback] = useState(false);
  const [showSwitchCarModal, setShowSwitchCarModal] = useState(false);
  const [showSummaryDialog, setShowSummaryDialog] = useState(false);

  const copyTimerRef = useRef(null);
  const summaryCopyTimerRef = useRef(null);
  const stageDetailsRefs = useRef({});
  const initialMountPresetRef = useRef(selectedPreset?.id || null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (summaryCopyTimerRef.current) clearTimeout(summaryCopyTimerRef.current);
    };
  }, []);

  const registerStageDetailsRef = useCallback((stageId, el) => {
    if (el) {
      stageDetailsRefs.current[stageId] = el;
    } else {
      delete stageDetailsRefs.current[stageId];
    }
  }, []);

  const expandAllStagesForPrint = useCallback(() => {
    Object.values(stageDetailsRefs.current).forEach((el) => {
      if (el && typeof el === 'object' && 'open' in el) {
        el.open = true;
      }
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handleBeforePrint = () => {
      expandAllStagesForPrint();
    };
    window.addEventListener('beforeprint', handleBeforePrint);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('beforeprint', handleBeforePrint);
      }
    };
  }, [expandAllStagesForPrint]);

  const persistVehicleOverrides = useCallback(
    (targetPresetId, partial) => {
      if (!targetPresetId) return;
      if (!garage?.isProviderActive || typeof garage?.updateVehicleOverrides !== 'function') return;
      const current =
        typeof garage.getVehicleOverrides === 'function'
          ? garage.getVehicleOverrides(targetPresetId) || {}
          : {};
      const diff = {};
      let hasDiff = false;
      for (const [key, rawVal] of Object.entries(partial)) {
        if (rawVal === undefined) continue;
        const nextVal =
          typeof rawVal === 'number' && Number.isFinite(rawVal) ? Math.round(rawVal) : rawVal;
        if (current[key] !== nextVal) {
          diff[key] = nextVal;
          hasDiff = true;
        }
      }
      if (hasDiff) {
        garage.updateVehicleOverrides(targetPresetId, diff);
      }
    },
    [garage]
  );

  const handleAskingPriceChange = useCallback(
    (nextUsd) => {
      const normalized = Math.max(0, Number(nextUsd) || 0);
      setAskingPriceUsd(normalized);
      if (selectedPreset?.id) {
        persistVehicleOverrides(selectedPreset.id, { purchasePriceUsd: normalized });
      }
    },
    [selectedPreset?.id, persistVehicleOverrides]
  );

  const handleOdometerChange = useCallback(
    (nextMiles) => {
      const normalized = Math.max(0, Number(nextMiles) || 0);
      setOdometerMiles(normalized);
      if (selectedPreset?.id) {
        persistVehicleOverrides(selectedPreset.id, { odometerMiles: normalized });
      }
    },
    [selectedPreset?.id, persistVehicleOverrides]
  );

  const hydrateFromPresetAndOverrides = useCallback(
    (preset) => {
      const overrides =
        garage?.isProviderActive && typeof garage?.getVehicleOverrides === 'function'
          ? garage.getVehicleOverrides(preset.id) || {}
          : {};
      const defaultOdo =
        Number(preset.defaultOdometerMiles) >= 0
          ? Math.round(Number(preset.defaultOdometerMiles))
          : 65000;
      const nextOdo =
        overrides.odometerMiles !== undefined ? overrides.odometerMiles : defaultOdo;
      const nextPrice =
        overrides.purchasePriceUsd !== undefined
          ? overrides.purchasePriceUsd
          : estimateMileageAdjustedMarketValue(preset, nextOdo);
      setOdometerMiles(nextOdo);
      setAskingPriceUsd(nextPrice);
    },
    [garage]
  );

  const applySelectedVehicle = (nextPresetId) => {
    const p = resolveValidPreset(nextPresetId, garage);
    setPriceDraft(null);
    setOdoDraft(null);
    if (!p) {
      setSelectedPreset(null);
      setDraftPresetId(null);
      setStepStatuses({});
      if (onSelectPreset) onSelectPreset(null);
      return;
    }
    setSelectedPreset(p);
    setDraftPresetId(p.id);
    hydrateFromPresetAndOverrides(p);
    setStepStatuses({});
    if (onSelectPreset) onSelectPreset(p.id);
  };

  useEffect(() => {
    if (presetId === undefined) return;
    if (!hasSelectedVehicle || !presetId) {
      if (selectedPreset !== null) {
        setSelectedPreset(null);
        setDraftPresetId(null);
        setStepStatuses({});
        setPriceDraft(null);
        setOdoDraft(null);
      }
      return;
    }
    const p = resolveValidPreset(presetId, garage);
    if (!p) {
      if (selectedPreset !== null) {
        setSelectedPreset(null);
        setDraftPresetId(null);
        setStepStatuses({});
        setPriceDraft(null);
        setOdoDraft(null);
      }
      return;
    }
    if (p.id !== selectedPreset?.id) {
      const isInitialHydratedMatch = initialMountPresetRef.current === p.id;
      initialMountPresetRef.current = null;
      setSelectedPreset(p);
      setDraftPresetId(p.id);
      setPriceDraft(null);
      setOdoDraft(null);
      if (!isInitialHydratedMatch) {
        hydrateFromPresetAndOverrides(p);
        setStepStatuses({});
      }
    }
  }, [presetId, hasSelectedVehicle, garage, selectedPreset, hydrateFromPresetAndOverrides]);

  const odometerKm = Math.round(odometerMiles * 1.609344);

  const inspectionSteps = useMemo(() => {
    if (!selectedPreset) return [];
    const raw = generatePpiChecklist(selectedPreset, odometerKm);
    return raw.map(sanitizeStep);
  }, [selectedPreset, odometerKm]);

  const isEv = useMemo(
    () =>
      Boolean(
        selectedPreset &&
          (isPureElectric(resolvePowertrainType(selectedPreset)) || selectedPreset.isEv)
      ),
    [selectedPreset]
  );

  const stageGroups = useMemo(
    () => groupStepsByStage(inspectionSteps, isEv),
    [inspectionSteps, isEv]
  );

  const handleSetStepStatus = useCallback((id, targetStatus, e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    setStepStatuses((prev) => {
      const next = { ...prev };
      if (next[id] === targetStatus) {
        delete next[id];
      } else {
        next[id] = targetStatus;
      }
      return next;
    });
  }, []);

  // Compute upcoming wear reserve exposure at current odometer (50% negotiation weight)
  const wearExposure = useMemo(() => {
    if (!selectedPreset) {
      return { scheduledWearDeductionUsd: 0, serviceReserve12MoUsd: 0 };
    }
    const pType = resolvePowertrainType(selectedPreset);
    const ev = isPureElectric(pType);
    const relevant = MAINTENANCE_COMPONENTS.filter((comp) =>
      ev
        ? comp.applicablePowertrains.includes('ev')
        : comp.applicablePowertrains.includes(selectedPreset.powertrain || 'diesel')
    );

    let scheduledWearDeductionUsd = 0;
    let serviceReserve12MoUsd = 0;

    for (const comp of relevant) {
      const health = evaluateComponentHealth({
        component: comp,
        physicalOdometerMiles: odometerMiles,
        urbanTripSharePct: 45,
        oilIntervalId: 'standard',
        serviceHistoryId: 'verified',
        transmissionId: selectedPreset.transmission || 'dct-dsg',
        powertrainType: pType,
        vehicle: selectedPreset,
      });
      if (!health) continue;
      const indieRange = health.scaledCostsUsd?.independent || comp.costsUsd?.independent || [500, 1100];
      const indieMid = Math.round(((indieRange[0] || 500) + (indieRange[1] || 1100)) / 2);
      if (health.status === 'CRITICAL') {
        scheduledWearDeductionUsd += Math.round(indieMid * 0.5);
        serviceReserve12MoUsd += Math.round(indieMid * 0.75);
      } else if (health.status === 'WARNING') {
        scheduledWearDeductionUsd += Math.round(indieMid * 0.25);
        serviceReserve12MoUsd += Math.round(indieMid * 0.35);
      }
    }

    return {
      scheduledWearDeductionUsd,
      serviceReserve12MoUsd: Math.max(450, serviceReserve12MoUsd),
    };
  }, [selectedPreset, odometerMiles]);

  // Live Negotiation Battlecard Calculations (N/A excluded from defect deductions)
  const negotiationTargets = useMemo(() => {
    const flaggedSteps = inspectionSteps.filter((s) => stepStatuses[s.id] === 'flag');
    const flaggedDefectsUsd = flaggedSteps.reduce((sum, s) => sum + (s.deductionUsd || 0), 0);
    const wearReserveDeductionUsd = wearExposure.scheduledWearDeductionUsd;
    const totalDeductionUsd = flaggedDefectsUsd + wearReserveDeductionUsd;

    const minFloorPrice = Math.round(askingPriceUsd * 0.45);
    const recommendedOpeningOfferUsd = Math.max(
      minFloorPrice,
      Math.round(askingPriceUsd - totalDeductionUsd)
    );
    const walkAwayCeilingUsd = Math.max(
      recommendedOpeningOfferUsd,
      Math.round(askingPriceUsd - flaggedDefectsUsd * 0.7 - wearReserveDeductionUsd * 0.35)
    );

    return {
      flaggedSteps,
      flaggedDefectsUsd,
      wearReserveDeductionUsd,
      totalDeductionUsd,
      recommendedOpeningOfferUsd,
      walkAwayCeilingUsd,
    };
  }, [inspectionSteps, stepStatuses, wearExposure, askingPriceUsd]);

  const reviewedCount = inspectionSteps.filter((s) => Boolean(stepStatuses[s.id])).length;
  const naCount = inspectionSteps.filter((s) => stepStatuses[s.id] === 'na').length;
  const totalCount = inspectionSteps.length;
  const progressPct = totalCount > 0 ? Math.round((reviewedCount / totalCount) * 100) : 0;

  const displayOdo = Math.round(convertMilesToRegion(odometerMiles));
  const displayAskingPrice = Math.round(convertUsdToRegion(askingPriceUsd));

  const handleShareLink = () => {
    if (!selectedPreset) return;
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mydriveledger.com';
      const activeFlagged = Object.keys(stepStatuses).filter((k) => stepStatuses[k] === 'flag');
      const activeNa = Object.keys(stepStatuses).filter((k) => stepStatuses[k] === 'na');
      const flaggedQuery =
        activeFlagged.length > 0 ? `&flagged=${encodeURIComponent(activeFlagged.join(','))}` : '';
      const naQuery = activeNa.length > 0 ? `&na=${encodeURIComponent(activeNa.join(','))}` : '';
      const shareUrl = `${origin}/checklist/${encodeURIComponent(selectedPreset.id)}?odo=${Math.round(odometerMiles)}&price=${Math.round(askingPriceUsd)}&reg=${encodeURIComponent(region || 'US')}${flaggedQuery}${naQuery}`;

      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(shareUrl);
        setCopyFeedback(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopyFeedback(false), 3000);
      } else if (typeof document !== 'undefined' && document.body && typeof document.execCommand === 'function') {
        const temp = document.createElement('textarea');
        temp.value = shareUrl;
        temp.setAttribute('readonly', '');
        temp.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
        document.body.append(temp);
        temp.select();
        document.execCommand('copy');
        temp.remove();
        setCopyFeedback(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopyFeedback(false), 3000);
      }
    } catch {
      // Fallback
    }
  };

  const handlePrint = () => {
    if (!selectedPreset) return;
    expandAllStagesForPrint();
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const stepNotes = useMemo(() => {
    if (!selectedPreset?.id) return {};
    if (garage?.isProviderActive && typeof garage?.getPpiStepNotes === 'function') {
      return garage.getPpiStepNotes(selectedPreset.id) || {};
    }
    return localPpiNotesByPreset[selectedPreset.id] || {};
  }, [selectedPreset?.id, garage, localPpiNotesByPreset]);

  const expandedNotes = useMemo(() => {
    if (!selectedPreset?.id) return {};
    return expandedNotesByPreset[selectedPreset.id] || {};
  }, [selectedPreset?.id, expandedNotesByPreset]);

  const handleToggleNoteExpand = useCallback(
    (stepId, currentlyExpanded) => {
      if (!selectedPreset?.id || !stepId) return;
      setExpandedNotesByPreset((prev) => ({
        ...prev,
        [selectedPreset.id]: {
          ...(prev[selectedPreset.id] || {}),
          [stepId]: !currentlyExpanded,
        },
      }));
    },
    [selectedPreset?.id]
  );

  const handleSetStepNote = useCallback(
    (stepId, note) => {
      if (!selectedPreset?.id || !stepId) return;
      setExpandedNotesByPreset((prev) => ({
        ...prev,
        [selectedPreset.id]: {
          ...(prev[selectedPreset.id] || {}),
          [stepId]: true,
        },
      }));
      if (garage?.isProviderActive && typeof garage?.setPpiStepNote === 'function') {
        garage.setPpiStepNote(selectedPreset.id, stepId, note);
      } else {
        setLocalPpiNotesByPreset((prev) => ({
          ...prev,
          [selectedPreset.id]: {
            ...(prev[selectedPreset.id] || {}),
            [stepId]: note,
          },
        }));
      }
    },
    [selectedPreset?.id, garage]
  );

  const nonEmptyInspectorNotes = useMemo(
    () => collectNonEmptyInspectorNotes(inspectionSteps, stepNotes),
    [inspectionSteps, stepNotes]
  );

  const handleCopyInspectionSummary = async () => {
    if (!selectedPreset) return;
    const report = buildFullInspectionSummaryReport({
      vehicle: selectedPreset,
      askingPriceUsd,
      odometerMiles,
      negotiationTargets,
      reviewedCount,
      totalCount,
      naCount,
      formatCurrency,
      formatDistance,
      inspectionSteps,
      stepNotes,
    });
    if (!report) return;
    const copied = await copyTextToClipboard(report);
    if (copied) {
      setSummaryCopyFeedback(true);
      if (summaryCopyTimerRef.current) clearTimeout(summaryCopyTimerRef.current);
      summaryCopyTimerRef.current = setTimeout(() => setSummaryCopyFeedback(false), 3000);
    }
  };

  const handleResetChecklist = () => {
    setStepStatuses({});
  };

  const [justSavedPpiGarage, setJustSavedPpiGarage] = useState(false);
  const isSavedInGarage = useMemo(() => {
    if (!isVehicleSelected || !selectedPreset) return false;
    if (justSavedPpiGarage) return true;
    return Boolean(
      garage?.savedVehicles?.some((v) => v.presetId === selectedPreset.id)
    );
  }, [isVehicleSelected, selectedPreset, justSavedPpiGarage, garage?.savedVehicles]);

  const handleSaveToGarageFromPpi = () => {
    if (!selectedPreset) return;
    if (garage?.saveVehicleToGarage) {
      garage.saveVehicleToGarage({
        presetId: selectedPreset.id,
        name: selectedPreset.name,
        odometerMiles,
        purchasePriceUsd: askingPriceUsd,
        scheduleMode: 'preventative',
      });
    }
    setJustSavedPpiGarage(true);
  };

  const HeadingTag = standalone ? 'h1' : 'h2';

  return (
    <section
      id="printable-checklist"
      className="space-y-6 pb-24 lg:pb-0 scroll-pb-[calc(5rem+env(safe-area-inset-bottom,0px))]"
    >
      {/* Clean Page Header (No Decorative Micro-Eyebrow or Extra Status Badges) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-border/80 dark:border-zinc-800 print:border-b-2 print:border-black min-w-0">
        <div className="min-w-0 max-w-2xl">
          <HeadingTag className="font-sans text-h1 font-bold tracking-tight text-ink dark:text-zinc-50 print:text-black break-words">
            {isVehicleSelected
              ? `${selectedPreset.name} | Field Inspection Checklist`
              : 'Pre-Purchase Inspection (PPI) | Field Inspection Checklist'}
          </HeadingTag>
          <p className="text-xs sm:text-sm text-body dark:text-zinc-400 mt-1.5 font-sans print:text-zinc-700 break-words">
            {isVehicleSelected ? (
              <>
                {selectedPreset.engineCode} · {selectedPreset.fuelType} ·{' '}
                <span className="font-mono tabular-nums">{formatDistance(odometerMiles)}</span> · Asking{' '}
                <span className="font-mono tabular-nums">{formatCurrency(askingPriceUsd)}</span>
              </>
            ) : (
              'Select a vehicle model to generate an engine-specific field inspection checklist, known defect warnings, and a live negotiation offer.'
            )}
          </p>
        </div>

        {/* Toolbar Actions (Max 1 Primary CTA) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          {isVehicleSelected && (
            <>
              <button
                type="button"
                onClick={handleShareLink}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl font-sans text-xs font-medium bg-surface dark:bg-zinc-900 hover:bg-surface-subtle dark:hover:bg-zinc-800 text-ink dark:text-zinc-200 border border-border dark:border-zinc-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Share state as URL link"
              >
                {copyFeedback ? (
                  <>
                    <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Link copied!</span>
                  </>
                ) : (
                  <>
                    <Share2 aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400" />
                    <span>Share link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl font-sans text-xs font-medium bg-surface dark:bg-zinc-900 hover:bg-surface-subtle dark:hover:bg-zinc-800 text-ink dark:text-zinc-200 border border-border dark:border-zinc-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Print checklist as PDF"
              >
                <Printer aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400" />
                <span>Print</span>
              </button>

              <button
                type="button"
                data-testid="ppi-open-summary-button"
                onClick={() => setShowSummaryDialog(true)}
                className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl font-sans text-xs font-semibold bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FileText aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Generate Printable / Negotiation Summary</span>
              </button>
            </>
          )}

          {onNavigateToObd && (
            <button
              type="button"
              onClick={() => onNavigateToObd()}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl font-sans text-xs font-medium bg-surface dark:bg-zinc-900 hover:bg-surface-subtle dark:hover:bg-zinc-800 text-ink dark:text-zinc-200 border border-border dark:border-zinc-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>OBD2 Code Lookup</span>
              <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400" />
            </button>
          )}
        </div>
      </div>

      {/* Persistent Accessible Vehicle Select (Always mounted for DOM sync & test compatibility) */}
      <div className="sr-only">
        <label htmlFor="ppi-vehicle-select">Select vehicle model</label>
        <select
          id="ppi-vehicle-select"
          value={selectedPreset ? selectedPreset.id : ''}
          onChange={(e) => applySelectedVehicle(e.target.value)}
          aria-label="Select vehicle model"
        >
          <option value="">Select a vehicle model...</option>
          {VEHICLE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.fuelType} · {p.engineCode})
            </option>
          ))}
          {(garage?.customVehicles || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.fuelType} · {p.engineCode})
            </option>
          ))}
        </select>
      </div>

      {/* Unselected Empty-State Picker */}
      {!isVehicleSelected && (
        <Card
          data-testid="ppi-empty-vehicle-picker"
          className="bg-surface-subtle/80 dark:bg-zinc-900/60 space-y-4 print:hidden"
        >
          <VehicleSelect
            selectedPresetId={draftPresetId}
            onSelectPreset={setDraftPresetId}
            onAutocompleteSelect={(id) => applySelectedVehicle(id)}
            showTelemetryStrip={false}
            dropdownInFlow={true}
            selectDropdownId="ppi-preset-sync"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-border/70 dark:border-zinc-800">
            <div className="min-w-0">
              <span className="block text-[11px] font-sans font-medium text-muted dark:text-zinc-400">
                {draftPreset ? 'Selected from dropdown:' : 'No vehicle selected yet:'}
              </span>
              <span
                className={`block font-sans text-xs sm:text-sm ${
                  draftPreset ? 'font-semibold text-ink dark:text-zinc-100 truncate' : 'text-muted dark:text-zinc-400'
                }`}
              >
                {draftPreset
                  ? draftPreset.name
                  : 'Search 179+ models above, use Make/Model/Engine, or pick a popular model below'}
              </span>
            </div>
            <button
              type="button"
              data-testid="ppi-apply-vehicle-button"
              disabled={!draftPreset}
              onClick={() => draftPreset && applySelectedVehicle(draftPreset.id)}
              className={`min-h-[44px] rounded-xl px-4 py-2 font-sans text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 shrink-0 ${
                draftPreset
                  ? 'bg-[#183D22] text-white hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer'
                  : 'bg-border dark:bg-zinc-800 text-muted dark:text-zinc-500 cursor-not-allowed'
              }`}
            >
              <Car aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>Generate PPI Checklist</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60 dark:border-zinc-800/70">
            <span className="text-[11px] font-sans font-medium text-muted dark:text-zinc-400 mr-1">
              Popular:
            </span>
            {PPI_POPULAR_SHORTCUTS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applySelectedVehicle(item.id)}
                className="min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-xl bg-surface dark:bg-zinc-900 border border-border/80 dark:border-zinc-800 text-xs font-sans font-medium text-body dark:text-zinc-200 hover:border-primary-600 dark:hover:border-emerald-500 hover:text-primary-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Selected Vehicle Summary & Field Parameters (Asking Price + Odometer) */}
      {isVehicleSelected && selectedPreset && (
        <div className="space-y-4 print:hidden">
          <VehicleVisualCard
            vehicle={selectedPreset}
            variant="hero"
            className="!p-4 sm:!p-5 !shadow-none bg-surface dark:bg-[#121215] border-border/80 dark:border-zinc-800 rounded-2xl hover:!translate-y-0 hover:!shadow-none"
            actionButtons={
              <div className="flex flex-wrap items-center justify-between w-full gap-3">
                <button
                  type="button"
                  data-testid="ppi-switch-car-button"
                  onClick={() => {
                    setDraftPresetId(selectedPreset.id);
                    setShowSwitchCarModal(true);
                  }}
                  className="min-h-[44px] sm:min-h-[38px] bg-[#183D22] text-white hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-xl px-4 py-2 font-sans text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Switch Car</span>
                </button>

                {onNavigateToTco && (
                  <button
                    type="button"
                    onClick={() => onNavigateToTco()}
                    className="min-h-[44px] sm:min-h-[38px] bg-surface-subtle dark:bg-zinc-900 rounded-xl px-3.5 py-2 font-sans text-xs sm:text-sm font-medium text-ink dark:text-zinc-200 hover:bg-canvas dark:hover:bg-zinc-800 border border-border dark:border-zinc-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>5-Year TCO Estimate</span>
                    <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400" />
                  </button>
                )}
              </div>
            }
          />

          {/* Compact Parameters Strip (Asking Price + Odometer) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-4 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="ppi-asking-price" className="font-sans text-xs sm:text-sm font-medium text-body dark:text-zinc-300">
                Seller Asking Price
              </label>
              <div className="flex items-center min-h-[44px] rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-3 py-1.5 focus-within:border-[#183D22] dark:focus-within:border-emerald-500">
                <span className="text-xs font-mono text-muted dark:text-zinc-400 mr-1.5">{currencySymbol}</span>
                <input
                  id="ppi-asking-price"
                  type="number"
                  min="500"
                  max="250000"
                  step="250"
                  value={priceDraft !== null ? priceDraft : displayAskingPrice}
                  onFocus={() => setPriceDraft(String(displayAskingPrice))}
                  onBlur={() => setPriceDraft(null)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setPriceDraft(raw);
                    if (raw === '') return;
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed)) {
                      handleAskingPriceChange(convertRegionToUsd(Math.max(500, parsed)));
                    }
                  }}
                  className="w-28 text-base sm:text-sm font-mono tabular-nums font-bold text-right bg-transparent text-ink dark:text-zinc-50 outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="ppi-odometer-input" className="font-sans text-xs sm:text-sm font-medium text-body dark:text-zinc-300">
                Current Odometer
              </label>
              <div className="flex items-center min-h-[44px] rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-3 py-1.5 focus-within:border-[#183D22] dark:focus-within:border-emerald-500">
                <input
                  id="ppi-odometer-input"
                  type="number"
                  min="0"
                  max="600000"
                  step="2500"
                  value={odoDraft !== null ? odoDraft : displayOdo}
                  onFocus={() => setOdoDraft(String(displayOdo))}
                  onBlur={() => setOdoDraft(null)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setOdoDraft(raw);
                    if (raw === '') return;
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed)) {
                      handleOdometerChange(convertRegionToMiles(Math.max(0, parsed)));
                    }
                  }}
                  className="w-28 text-base sm:text-sm font-mono tabular-nums font-bold text-right bg-transparent text-ink dark:text-zinc-50 outline-none"
                />
                <span className="text-xs font-sans text-muted dark:text-zinc-400 ml-1.5">{distanceUnit}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live UK Registration (DVSA MOT) & 17-Char US VIN Auto-Fill Bar */}
      <PpiLiveGovLookupBar
        onApplyOdometerMiles={(miles) => handleOdometerChange(miles)}
        onSelectMatchedPreset={(matchedId) => applySelectedVehicle(matchedId)}
      />

      {/* Step 0: Dynamic Geo-Routed Digital VIN & Odometer Rollback Verification */}
      <VinCheckBanner
        placement="ppi"
        vehicleName={isVehicleSelected ? selectedPreset.name : ''}
        purchasePriceUsd={isVehicleSelected ? askingPriceUsd : undefined}
        vehiclePriceFormatted={isVehicleSelected ? formatCurrency(askingPriceUsd) : undefined}
        odometerMiles={isVehicleSelected ? odometerMiles : undefined}
      />

      {isVehicleSelected && selectedPreset && (
        <>
          {/* Sticky Desktop Top + Mobile Bottom Progress & Leverage Bar */}
          <PpiStickyBar
            reviewedCount={reviewedCount}
            totalCount={totalCount}
            progressPct={progressPct}
            flaggedCount={negotiationTargets.flaggedSteps.length}
            naCount={naCount}
            totalDeductionUsd={negotiationTargets.totalDeductionUsd}
            recommendedOpeningOfferUsd={negotiationTargets.recommendedOpeningOfferUsd}
            formatCurrency={formatCurrency}
            onReset={handleResetChecklist}
            onOpenSummary={() => setShowSummaryDialog(true)}
          />

          {/* Printable Sheet Header (VISIBLE ONLY IN PRINT) */}
          <div className="hidden print:block border-b-2 border-black pb-4 mb-4">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-sans text-2xl font-bold uppercase tracking-tight text-black">
                  DriveLedger | Pre-Purchase Inspection &amp; Negotiation Battlecard
                </p>
                <p className="font-sans text-sm text-gray-700 mt-1">
                  Vehicle: <strong>{selectedPreset.name}</strong> · Engine: <strong>{selectedPreset.engineCode}</strong> · Powertrain: <strong>{selectedPreset.fuelType}</strong>
                </p>
                <p className="font-sans text-sm text-gray-700">
                  Odometer: <strong>{formatDistance(odometerMiles)}</strong> · Asking Price: <strong>{formatCurrency(askingPriceUsd)}</strong> · Date: <strong>{new Date().toLocaleDateString('en-US')}</strong>
                </p>
              </div>
              <div className="text-right text-xs text-gray-500 font-sans">
                mydriveledger.com/checklist
              </div>
            </div>
          </div>

          {/* Live Active Flagged Deductions & Target Offer Strip */}
          <div
            data-testid="ppi-live-negotiation-strip"
            aria-live="polite"
            className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border/70 dark:divide-zinc-800 rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] shadow-card print:hidden"
          >
            <div className="p-3.5 sm:px-4">
              <span className="block font-sans text-[11px] font-medium text-muted dark:text-zinc-400">
                Active Flagged Deductions
              </span>
              <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-100">
                {negotiationTargets.flaggedSteps.length}{' '}
                {negotiationTargets.flaggedSteps.length === 1 ? 'issue flagged' : 'issues flagged'}
              </span>
            </div>
            <div className="p-3.5 sm:px-4">
              <span className="block font-sans text-[11px] font-medium text-muted dark:text-zinc-400">
                Total Estimated Deduction
              </span>
              <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-danger-text dark:text-rose-400">
                -{formatCurrency(negotiationTargets.totalDeductionUsd)}
              </span>
            </div>
            <div className="p-3.5 sm:px-4 bg-[#183D22]/5 dark:bg-emerald-950/25 rounded-b-2xl sm:rounded-b-none sm:rounded-r-2xl">
              <span className="block font-sans text-[11px] font-medium text-[#183D22] dark:text-emerald-400">
                Live Adjusted Target Offer
              </span>
              <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-[#183D22] dark:text-emerald-300">
                {formatCurrency(negotiationTargets.recommendedOpeningOfferUsd)}
              </span>
            </div>
          </div>

          {/* 4 Collapsible Inspection Stages */}
          <div aria-label="Pre-purchase inspection stages" className="space-y-4">
            {stageGroups.map((stage) => (
              <PpiStageWithNotesGroup
                key={stage.id}
                stage={stage}
                stepStatuses={stepStatuses}
                onSetStatus={handleSetStepStatus}
                stepNotes={stepNotes}
                expandedNotes={expandedNotes}
                onToggleNoteExpand={handleToggleNoteExpand}
                onChangeNote={handleSetStepNote}
                formatCurrency={formatCurrency}
                registerDetailsRef={registerStageDetailsRef}
              />
            ))}
          </div>

          {/* Inline Negotiation Battlecard Summary (Mounted on Screen AND Print) */}
          <Card
            id="negotiation-battlecard-summary"
            data-testid="negotiation-battlecard-summary"
            className="scroll-mt-40 space-y-4 print:border-black print:bg-white print:shadow-none page-break-inside-avoid"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/80 dark:border-zinc-800 print:border-black">
              <div>
                <h2 className="font-sans text-base sm:text-lg font-bold tracking-tight text-ink dark:text-zinc-50 print:text-black">
                  Live Used-Car Negotiation Battlecard
                </h2>
                <p className="font-sans text-xs text-muted dark:text-zinc-400 print:text-black">
                  <span className="font-mono tabular-nums">100%</span> defect deduction +{' '}
                  <span className="font-mono tabular-nums">50%</span> due-milestone reserve
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  data-testid="ppi-copy-summary-button"
                  onClick={handleCopyInspectionSummary}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 hover:bg-canvas dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {summaryCopyFeedback ? (
                    <>
                      <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">Summary Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400" />
                      <span>Copy Inspection Summary</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="battlecard-open-summary-button"
                  onClick={() => setShowSummaryDialog(true)}
                  className="scroll-mt-40 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileText aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Open Negotiation &amp; Print Summary</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border/70 dark:divide-zinc-800 rounded-xl bg-surface-subtle/70 dark:bg-zinc-900/60 border border-border/70 dark:border-zinc-800 print:border-gray-400 print:bg-white">
              <div className="p-3.5">
                <span className="block font-sans text-xs text-muted dark:text-zinc-400 print:text-gray-600">
                  Seller Asking Price
                </span>
                <span className="mt-1 block text-base sm:text-lg font-bold font-mono tabular-nums text-ink dark:text-zinc-100 print:text-black">
                  {formatCurrency(askingPriceUsd)}
                </span>
              </div>

              <div className="p-3.5">
                <span className="block font-sans text-xs text-muted dark:text-zinc-400 print:text-gray-600">
                  Flagged + Wear Deductions
                </span>
                <span
                  data-testid="battlecard-total-deduction"
                  className="mt-1 block text-base sm:text-lg font-bold font-mono tabular-nums text-danger-text dark:text-rose-400 print:text-black"
                >
                  -{formatCurrency(negotiationTargets.totalDeductionUsd)}
                </span>
                <span className="block text-[11px] font-sans text-muted dark:text-zinc-400 mt-0.5">
                  <span className="font-mono tabular-nums">{negotiationTargets.flaggedSteps.length}</span> defects (
                  <span className="font-mono tabular-nums">-{formatCurrency(negotiationTargets.flaggedDefectsUsd)}</span>) · Wear (
                  <span className="font-mono tabular-nums">-{formatCurrency(negotiationTargets.wearReserveDeductionUsd)}</span>)
                </span>
              </div>

              <div className="p-3.5 bg-[#183D22]/5 dark:bg-emerald-950/25 print:bg-white">
                <span className="block font-sans text-xs font-medium text-[#183D22] dark:text-emerald-400 print:text-gray-700">
                  Recommended Opening Offer
                </span>
                <span
                  data-testid="battlecard-opening-offer"
                  className="mt-1 block text-lg sm:text-xl font-bold font-mono tabular-nums text-[#183D22] dark:text-emerald-300 print:text-black"
                >
                  {formatCurrency(negotiationTargets.recommendedOpeningOfferUsd)}
                </span>
              </div>

              <div className="p-3.5">
                <span className="block font-sans text-xs text-muted dark:text-zinc-400 print:text-gray-600">
                  Firm Walk-Away Ceiling
                </span>
                <span
                  data-testid="battlecard-walkaway-ceiling"
                  className="mt-1 block text-base sm:text-lg font-bold font-mono tabular-nums text-ink dark:text-zinc-100 print:text-black"
                >
                  {formatCurrency(negotiationTargets.walkAwayCeilingUsd)}
                </span>
              </div>
            </div>
          </Card>

          {/* Printable Notes & Signature Section (VISIBLE ONLY IN PRINT) */}
          <div className="hidden print:block pt-6 border-t-2 border-black mt-8 page-break-inside-avoid">
            <h3 className="text-sm font-bold uppercase text-black mb-2">
              On-Site Observations, Defects &amp; Negotiation Points (Written Notes):
            </h3>
            <div className="border border-gray-400 rounded min-h-28 w-full p-2 text-xs text-gray-800 mb-6">
              {nonEmptyInspectorNotes.length > 0 ? (
                <ul className="space-y-1">
                  {nonEmptyInspectorNotes.map((entry) => (
                    <li key={entry.stepId}>
                      <strong>{entry.title}:</strong> {entry.note}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-gray-500">
                  Notes: ....................................................................................................................................................................
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-8 text-xs text-black">
              <div>
                <p>Inspector / Buyer Signature: ___________________________</p>
              </div>
              <div className="text-right">
                <p>Seller / Dealer Acknowledgment: ___________________________</p>
              </div>
            </div>
          </div>

          {/* Native <dialog> Modals */}
          <PpiVehiclePickerDialog
            open={showSwitchCarModal}
            onClose={() => {
              setShowSwitchCarModal(false);
              setDraftPresetId(selectedPreset.id);
            }}
            selectedPresetId={selectedPreset.id}
            draftPresetId={draftPresetId}
            setDraftPresetId={setDraftPresetId}
            draftPreset={draftPreset}
            onSelectPreset={(id) => applySelectedVehicle(id)}
          />

          <PpiSummaryWithNotesDialog
            open={showSummaryDialog}
            onClose={() => setShowSummaryDialog(false)}
            vehicle={selectedPreset}
            askingPriceUsd={askingPriceUsd}
            odometerMiles={odometerMiles}
            negotiationTargets={negotiationTargets}
            reviewedCount={reviewedCount}
            totalCount={totalCount}
            naCount={naCount}
            formatCurrency={formatCurrency}
            formatDistance={formatDistance}
            onShareLink={handleShareLink}
            copyFeedback={copyFeedback}
            onPrint={handlePrint}
            inspectionSteps={inspectionSteps}
            stepNotes={stepNotes}
          />
        </>
      )}

      {/* Zero Dead-End Contextual Action Bridge */}
      <ZeroDeadEndBridge
        context="checklist"
        preset={isVehicleSelected ? selectedPreset : null}
        onOpenPrintSummary={isVehicleSelected ? () => setShowSummaryDialog(true) : undefined}
        onSaveToGarage={isVehicleSelected ? handleSaveToGarageFromPpi : undefined}
        isSavedInGarage={isSavedInGarage}
        onNavigateToTco={onNavigateToTco}
      />

      {/* Tucked Crawlable & Find-in-Page Searchable Editorial Methodology + Internal Links */}
      <details className="dl-disclosure group rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] px-5 sm:px-6 py-2 shadow-card print:hidden">
        <summary className="min-h-[48px] py-2.5 flex items-center justify-between gap-3 text-left font-sans text-xs sm:text-sm font-semibold text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors">
          <span>Inspection Methodology, Negotiation Guide &amp; Related Models</span>
          <ChevronDown
            aria-hidden="true"
            className="w-4 h-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <div className="pb-6 pt-2 space-y-6 border-t border-border/70 dark:border-zinc-800">
          <ToolEditorialSection
            tool="checklist"
            vehicleName={isVehicleSelected && selectedPreset ? selectedPreset.name : ''}
            className="!mt-2 !shadow-none !border-0 !p-0 !bg-transparent"
          />

          {isVehicleSelected && selectedPreset && (
            <VehicleInternalLinks
              vehicle={selectedPreset}
              onSelectPreset={(id) => applySelectedVehicle(id)}
              onNavigateToTco={onNavigateToTco}
              onNavigateToRisk={onNavigateToRisk}
              onNavigateToRiskBracket={onNavigateToRiskBracket}
              onNavigateToChecklist={onNavigateToChecklist}
              onNavigateToHybridObd={onNavigateToHybridObd}
              onNavigateToObd={onNavigateToObd}
              onNavigateToCompare={onNavigateToCompare}
              onNavigateToVehicles={onNavigateToVehicles}
            />
          )}
        </div>
      </details>
    </section>
  );
}
