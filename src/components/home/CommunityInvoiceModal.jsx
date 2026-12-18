import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  X,
  FileText,
  Wrench,
  Landmark,
  Gauge,
  DollarSign,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { VEHICLE_PRESETS } from '../../data/vehiclePresets';
import { useUnits } from '../../context/UnitContext';
import { COMMUNITY_UNLOCK_STORAGE_KEY } from '../../data/communityInvoiceSeed';

export const COMMUNITY_INVOICES_STORAGE_KEY = 'shiftmetric_community_invoices_v1';

export const REPAIRED_ASSEMBLIES = [
  {
    id: 'timing-belt-water-pump',
    label: 'Timing Belt / Wet Belt & Water Pump',
    independentBase: { p10: 780, avg: 1140, p90: 1580 },
    dealershipBase: { p10: 1290, avg: 1850, p90: 2540 },
  },
  {
    id: 'dsg-zf-trans-service',
    label: 'DSG / ZF Automatic Transmission Fluid & Filter',
    independentBase: { p10: 360, avg: 540, p90: 780 },
    dealershipBase: { p10: 680, avg: 980, p90: 1390 },
  },
  {
    id: 'dpf-scr-cleaning',
    label: 'DPF / SCR Thermal Cleaning or Replacement',
    independentBase: { p10: 520, avg: 1180, p90: 2150 },
    dealershipBase: { p10: 1450, avg: 2680, p90: 4100 },
  },
  {
    id: 'hpfp-injectors',
    label: 'High-Pressure Fuel Injector / HPFP Set',
    independentBase: { p10: 980, avg: 1560, p90: 2350 },
    dealershipBase: { p10: 1850, avg: 2890, p90: 4250 },
  },
  {
    id: 'gdi-walnut-blasting',
    label: 'GDI Intake Valve Walnut Blasting & PCV',
    independentBase: { p10: 420, avg: 650, p90: 940 },
    dealershipBase: { p10: 790, avg: 1220, p90: 1680 },
  },
  {
    id: 'dmf-clutch-pack',
    label: 'Dual-Mass Flywheel & Clutch Pack',
    independentBase: { p10: 1120, avg: 1640, p90: 2290 },
    dealershipBase: { p10: 1950, avg: 2840, p90: 3890 },
  },
  {
    id: 'turbo-vnt-rebuild',
    label: 'Turbocharger / VNT Actuator Rebuild',
    independentBase: { p10: 890, avg: 1460, p90: 2180 },
    dealershipBase: { p10: 1780, avg: 2750, p90: 3980 },
  },
];

export function loadCommunityInvoices() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(COMMUNITY_INVOICES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCommunityInvoice(entry) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [entry];
    const existing = loadCommunityInvoices();
    const updated = [entry, ...existing];
    window.localStorage.setItem(COMMUNITY_INVOICES_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [entry];
  }
}

function getOrdinalSuffix(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function calculateInvoiceAuditStats({
  assemblyLabel,
  workshopTier = 'independent',
  amountPaid = 1200,
  wearFactor = 1.0,
}) {
  const assembly =
    REPAIRED_ASSEMBLIES.find((a) => a.label === assemblyLabel || a.id === assemblyLabel) ||
    REPAIRED_ASSEMBLIES[0];

  // Scale benchmark smoothly by powertrain wear factor (damped so typical 1.28 wear factor gives realistic figures)
  const scale = 0.78 + Number(wearFactor || 1.15) * 0.22;
  const tierBase =
    workshopTier === 'dealership' ? assembly.dealershipBase : assembly.independentBase;
  const oppositeTierBase =
    workshopTier === 'dealership' ? assembly.independentBase : assembly.dealershipBase;

  const p10 = Math.round((tierBase.p10 * scale) / 10) * 10;
  const avg = Math.round((tierBase.avg * scale) / 10) * 10;
  const p90 = Math.round((tierBase.p90 * scale) / 10) * 10;
  const oppositeAvg = Math.round((oppositeTierBase.avg * scale) / 10) * 10;

  const paid = Math.max(1, Number(amountPaid) || avg);
  const diffFromAvg = paid - avg;
  const pctDiff = Math.round((Math.abs(diffFromAvg) / avg) * 100);
  const isBelowAvg = diffFromAvg <= 0;

  // Compute statistical percentile (P1 to P99) anchored at P10, P50 (avg), P90
  let percentile;
  if (paid <= p10) {
    const ratio = Math.max(0, paid / Math.max(1, p10));
    percentile = Math.max(1, Math.round(ratio * 10));
  } else if (paid <= avg) {
    const ratio = (paid - p10) / Math.max(1, avg - p10);
    percentile = Math.round(10 + ratio * 40);
  } else if (paid <= p90) {
    const ratio = (paid - avg) / Math.max(1, p90 - avg);
    percentile = Math.round(50 + ratio * 40);
  } else {
    const excessRatio = Math.min(1, (paid - p90) / Math.max(1, p90 * 0.5));
    percentile = Math.min(99, Math.round(90 + excessRatio * 9));
  }

  // Position along the visual gauge bar (0% to 100%, where P10 is at 12%, P50 is at 50%, P90 is at 88%)
  let pinPositionPct;
  if (paid <= p10) {
    pinPositionPct = Math.max(4, (paid / Math.max(1, p10)) * 12);
  } else if (paid <= avg) {
    pinPositionPct = 12 + ((paid - p10) / Math.max(1, avg - p10)) * 38;
  } else if (paid <= p90) {
    pinPositionPct = 50 + ((paid - avg) / Math.max(1, p90 - avg)) * 38;
  } else {
    pinPositionPct = Math.min(96, 88 + ((paid - p90) / Math.max(1, p90 * 0.5)) * 8);
  }

  let verdictBadge = 'Fair Market Benchmark';
  let verdictTone = 'neutral';
  if (percentile <= 35) {
    verdictBadge = 'Great Value';
    verdictTone = 'positive';
  } else if (percentile >= 70) {
    verdictBadge =
      workshopTier === 'dealership' ? 'Dealership Markup Detected' : 'Above Regional Benchmark';
    verdictTone = 'warning';
  }

  const tierLabel =
    workshopTier === 'dealership' ? 'franchise dealership' : 'independent specialist';

  const calloutText = isBelowAvg
    ? `You paid $${paid.toLocaleString()}. That is ${pctDiff}% lower than our ${tierLabel} average ($${avg.toLocaleString()}) for this powertrain! (${getOrdinalSuffix(percentile)} Percentile - ${verdictBadge})`
    : `You paid $${paid.toLocaleString()}. That is ${pctDiff}% above our ${tierLabel} average ($${avg.toLocaleString()}) for this powertrain: ${verdictBadge}. (${getOrdinalSuffix(percentile)} Percentile)`;

  return {
    paid,
    p10,
    avg,
    p90,
    oppositeAvg,
    diffFromAvg,
    pctDiff,
    isBelowAvg,
    percentile,
    ordinalPercentile: getOrdinalSuffix(percentile),
    pinPositionPct: Math.round(pinPositionPct * 10) / 10,
    verdictBadge,
    verdictTone,
    calloutText,
  };
}

function isOutsidePanelRect(clientX, clientY, panelEl) {
  if (!panelEl || typeof panelEl.getBoundingClientRect !== 'function' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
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

export default function CommunityInvoiceModal({ isOpen, onClose, onInvoiceSubmitted }) {
  const {
    currencySymbol,
    distanceUnit,
    formatCurrency,
    formatDistance,
    convertRegionToUsd,
    convertRegionToMiles,
  } = useUnits();
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [customVehicleName, setCustomVehicleName] = useState('');
  const [assemblyLabel, setAssemblyLabel] = useState(REPAIRED_ASSEMBLIES[0].label);
  const [workshopTier, setWorkshopTier] = useState('independent');
  const [invoiceAmount, setInvoiceAmount] = useState('1200');
  const [odometerMiles, setOdometerMiles] = useState('64500');
  const [ownerName, setOwnerName] = useState('');
  const [ownerNote, setOwnerNote] = useState('');
  const [submittedAudit, setSubmittedAudit] = useState(null);
  const dialogRef = useRef(null);
  const panelRef = useRef(null);
  const programmaticCloseCountRef = useRef(0);

  const closeDialogProgrammatically = (dialogEl) => {
    if (!dialogEl) return;
    if (!dialogEl.isConnected) {
      programmaticCloseCountRef.current = 0;
      try {
        if (typeof dialogEl.close === 'function' && dialogEl.open) {
          dialogEl.close();
        }
      } catch {
        // Safe guard on detached dialog
      }
      return;
    }
    if (typeof dialogEl.close !== 'function' || !dialogEl.open) return;
    const isNativeDialog =
      typeof HTMLDialogElement !== 'undefined' && dialogEl instanceof HTMLDialogElement;
    if (isNativeDialog) {
      programmaticCloseCountRef.current += 1;
    }
    try {
      dialogEl.close();
    } catch {
      if (isNativeDialog && programmaticCloseCountRef.current > 0) {
        programmaticCloseCountRef.current -= 1;
      }
    }
  };

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return undefined;

    if (isOpen) {
      if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
        try {
          dialogEl.showModal();
        } catch {
          // Safe guard in mock DOM or already-open state
        }
      }
    } else {
      closeDialogProgrammatically(dialogEl);
    }
    return () => {
      closeDialogProgrammatically(dialogEl);
    };
  }, [isOpen]);

  // Light-dismiss for full-viewport <dialog> overlays (supplements closedby="any" Esc/back-gesture)
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined' || typeof HTMLDialogElement === 'undefined') {
      return undefined;
    }

    const dialogEl = dialogRef.current;
    if (!dialogEl || typeof dialogEl.addEventListener !== 'function') return undefined;

    let pressedOutside = false;
    let suppressNextClick = false;

    const handlePointerDown = (event) => {
      pressedOutside =
        event.target === dialogEl &&
        isOutsidePanelRect(event.clientX, event.clientY, panelRef.current);
      suppressNextClick = !pressedOutside;
    };

    const handlePointerUp = (event) => {
      if (
        pressedOutside &&
        event.target === dialogEl &&
        isOutsidePanelRect(event.clientX, event.clientY, panelRef.current)
      ) {
        suppressNextClick = true;
        if (typeof onClose === 'function') onClose();
      }
      pressedOutside = false;
    };

    const handleDialogClick = (event) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      if (
        event.target === dialogEl &&
        !Number.isFinite(event.clientX) &&
        typeof onClose === 'function'
      ) {
        onClose();
      }
    };

    dialogEl.addEventListener('pointerdown', handlePointerDown);
    dialogEl.addEventListener('pointerup', handlePointerUp);
    dialogEl.addEventListener('click', handleDialogClick);
    return () => {
      if (typeof dialogEl.removeEventListener === 'function') {
        dialogEl.removeEventListener('pointerdown', handlePointerDown);
        dialogEl.removeEventListener('pointerup', handlePointerUp);
        dialogEl.removeEventListener('click', handleDialogClick);
      }
    };
  }, [isOpen, onClose]);

  const selectedPreset = useMemo(() => {
    if (!selectedPresetId || selectedPresetId === 'custom') return null;
    return VEHICLE_PRESETS.find((p) => p.id === selectedPresetId) || null;
  }, [selectedPresetId]);

  const liveAuditPreview = useMemo(() => {
    return calculateInvoiceAuditStats({
      assemblyLabel,
      workshopTier,
      amountPaid: Math.round(convertRegionToUsd(Number(invoiceAmount) || 0)),
      wearFactor: selectedPreset?.maintenanceWearFactor || 1.0,
    });
  }, [assemblyLabel, workshopTier, invoiceAmount, selectedPreset, convertRegionToUsd]);

  if (!isOpen) {
    programmaticCloseCountRef.current = 0;
    return null;
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    const numericAmountLocal = Math.max(25, Number(invoiceAmount) || 1200);
    const numericAmountUsd = Math.max(25, Math.round(convertRegionToUsd(numericAmountLocal)));
    const numericOdoLocal = Math.max(100, Number(odometerMiles) || 60000);
    const numericOdoMiles = Math.max(100, Math.round(convertRegionToMiles(numericOdoLocal)));
    const vehicleDisplayName =
      selectedPresetId === 'custom' && customVehicleName.trim()
        ? customVehicleName.trim()
        : selectedPreset?.shortName || selectedPreset?.name || 'Custom Vehicle';

    const stats = calculateInvoiceAuditStats({
      assemblyLabel,
      workshopTier,
      amountPaid: numericAmountUsd,
      wearFactor: selectedPreset?.maintenanceWearFactor || 1.0,
    });

    const savingsOrDeltaText = stats.isBelowAvg
      ? `${formatCurrency(Math.abs(stats.diffFromAvg))} Below ${workshopTier === 'dealership' ? 'Dealer' : 'Specialist'} Avg (${stats.ordinalPercentile} Pct)`
      : `${formatCurrency(Math.abs(stats.diffFromAvg))} Above Avg · ${stats.ordinalPercentile} Percentile`;

    const defaultNote = stats.isBelowAvg
      ? `Completed ${assemblyLabel} at an ${workshopTier === 'dealership' ? 'authorized dealership' : 'independent specialist'} for ${formatCurrency(numericAmountUsd)} (${stats.pctDiff}% under the ${formatCurrency(stats.avg)} powertrain median).`
      : `Logged ${formatCurrency(numericAmountUsd)} invoice for ${assemblyLabel} (${workshopTier === 'dealership' ? 'Franchise Dealership' : 'Independent Specialist'}). Benchmark median was ${formatCurrency(stats.avg)}.`;

    const newEntry = {
      id: `inv-${Date.now()}`,
      name: ownerName.trim() || 'Anonymous Owner',
      role:
        workshopTier === 'dealership'
          ? 'Franchise Dealership Quote'
          : 'Independent Specialist Quote',
      vehicle: vehicleDisplayName,
      presetId: selectedPresetId,
      assembly: assemblyLabel,
      workshopTier,
      amountPaid: numericAmountUsd,
      verifiedOdometer: formatDistance(numericOdoMiles),
      odometerMiles: numericOdoMiles,
      rating: stats.percentile <= 75 ? 5 : 4,
      savingsText: savingsOrDeltaText,
      review: ownerNote.trim() || defaultNote,
      stats,
      createdAt: new Date().toISOString(),
      isCommunitySubmission: true,
    };

    saveCommunityInvoice(newEntry);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(COMMUNITY_UNLOCK_STORAGE_KEY, '1');
      }
      if (typeof fetch === 'function' && selectedPresetId && selectedPresetId !== 'custom') {
        const assemblyObj =
          REPAIRED_ASSEMBLIES.find((a) => a.label === assemblyLabel) || REPAIRED_ASSEMBLIES[0];
        fetch('/api/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            presetId: selectedPresetId,
            assemblyId: assemblyObj.id,
            workshopTier: workshopTier === 'dealership' ? 'dealer' : 'independent',
            amountLocal: numericAmountLocal,
            odometerKm: Math.round(numericOdoMiles * 1.60934),
            repairYear: new Date().getUTCFullYear(),
            isVerifiedReceipt: false,
          }),
        }).catch(() => {});
      }
    } catch {
      // Safe local fallback
    }
    setSubmittedAudit(newEntry);
    if (onInvoiceSubmitted) {
      onInvoiceSubmitted(newEntry);
    }
  };

  const handleReset = () => {
    setSubmittedAudit(null);
  };

  const activeStats = submittedAudit ? submittedAudit.stats : liveAuditPreview;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="community-invoice-modal-title"
      onClose={() => {
        if (programmaticCloseCountRef.current > 0) {
          programmaticCloseCountRef.current -= 1;
          return;
        }
        if (typeof onClose === 'function') onClose();
      }}
      className="dl-bottom-sheet-dialog sm:items-center sm:justify-center sm:p-4 print:hidden"
    >
      <div
        ref={panelRef}
        className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-surface dark:bg-[#121215] border border-border dark:border-zinc-800 shadow-2xl text-ink dark:text-zinc-100"
      >
        {/* Top Modal Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 sm:px-6 py-4 bg-surface/95 dark:bg-zinc-900/95 backdrop-blur border-b border-border dark:border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-emerald-950/60 border border-primary-100 dark:border-emerald-800 flex items-center justify-center text-primary-600 dark:text-emerald-400 shrink-0">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1
                id="community-invoice-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-ink dark:text-zinc-100 truncate"
              >
                Compare Your Workshop Quote &amp; Price Spread
              </h1>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-lg text-muted dark:text-zinc-400 hover:text-ink dark:hover:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-6">
          {/* Post-Submission Statistical Percentile & Price Spread Visualization */}
          {submittedAudit && (
            <div
              data-testid="invoice-audit-result"
              className="p-5 rounded-xl bg-surface-subtle dark:bg-[#09090B] border-2 border-primary-600/40 dark:border-emerald-500/50 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 text-[11px] font-sans font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Saved locally in your browser</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border ${
                    activeStats.verdictTone === 'positive'
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40'
                      : activeStats.verdictTone === 'warning'
                      ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border-amber-200 dark:border-amber-800/40'
                      : 'bg-surface dark:bg-zinc-800/80 text-body dark:text-zinc-300 border-border dark:border-zinc-700/60'
                  }`}
                >
                  {activeStats.ordinalPercentile} Percentile - {activeStats.verdictBadge}
                </span>
              </div>

              {/* Dynamic Callout Headline */}
              <div className="p-3.5 rounded-lg bg-surface dark:bg-[#121215] border border-border dark:border-zinc-800 flex items-start gap-3">
                {activeStats.isBelowAvg ? (
                  <TrendingDown className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <TrendingUp className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-ink dark:text-zinc-100 leading-relaxed">
                    {activeStats.calloutText}
                  </p>
                  <p className="text-[11px] text-muted dark:text-zinc-400 font-sans">
                    Compared against our regional cost estimates for {submittedAudit.vehicle} ·{' '}
                    {submittedAudit.workshopTier === 'dealership'
                      ? `Independent Specialist median estimate is ${formatCurrency(activeStats.oppositeAvg)}`
                      : `Franchise Dealership median estimate is ${formatCurrency(activeStats.oppositeAvg)}`}
                  </p>
                </div>
              </div>

              {/* Horizontal Percentile Gauge Bar (P10 / P50 / P90 + User Invoice Pin) */}
              <div className="pt-2 pb-1">
                <div className="flex items-center justify-between text-[11px] font-sans text-muted dark:text-zinc-400 mb-2">
                  <span>Statistical Price Spread ({submittedAudit.assembly})</span>
                  <span className="font-bold text-ink dark:text-zinc-200">
                    Your Invoice: <span className="font-mono tabular-nums">{formatCurrency(activeStats.paid)}</span>
                  </span>
                </div>

                <div className="relative h-9 pt-3">
                  {/* Track Background */}
                  <div className="h-3 w-full rounded-full bg-gradient-to-r from-emerald-500/30 via-amber-500/25 to-rose-500/40 dark:from-emerald-500/25 dark:via-amber-500/20 dark:to-rose-500/35 border border-border dark:border-zinc-800 relative">
                    {/* P10 Marker */}
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-zinc-400 dark:bg-zinc-500"
                      style={{ left: '12%' }}
                      title={`P10 Low: ${formatCurrency(activeStats.p10)}`}
                    />
                    {/* P50 Median Marker */}
                    <div
                      className="absolute -top-1 -bottom-1 w-0.5 bg-ink dark:bg-zinc-200"
                      style={{ left: '50%' }}
                      title={`P50 Median: ${formatCurrency(activeStats.avg)}`}
                    />
                    {/* P90 Marker */}
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-zinc-400 dark:bg-zinc-500"
                      style={{ left: '88%' }}
                      title={`P90 High: ${formatCurrency(activeStats.p90)}`}
                    />

                    {/* User Invoice Pin */}
                    <div
                      className="absolute -top-2.5 -translate-x-1/2 flex flex-col items-center transition-[left] duration-300 ease-out motion-reduce:transition-none"
                      style={{ left: `${activeStats.pinPositionPct}%` }}
                    >
                      <div
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums font-bold text-white shadow ${
                          activeStats.isBelowAvg ? 'bg-emerald-700' : 'bg-amber-700'
                        }`}
                      >
                        {formatCurrency(activeStats.paid)}
                      </div>
                      <div
                        className={`w-3 h-3 rounded-full border-2 border-white dark:border-zinc-900 shadow ${
                          activeStats.isBelowAvg ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Benchmark Labels Row */}
                <div className="grid grid-cols-3 text-[11px] font-sans mt-2 pt-2 border-t border-border/60 dark:border-zinc-800">
                  <div>
                    <span className="text-muted dark:text-zinc-400 block">P10 (Low)</span>
                    <span className="font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(activeStats.p10)}
                    </span>
                  </div>
                  <div className="text-center">
                    <span className="text-muted dark:text-zinc-400 block">P50 (Median)</span>
                    <span className="font-bold font-mono tabular-nums text-ink dark:text-zinc-100">
                      {formatCurrency(activeStats.avg)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-muted dark:text-zinc-400 block">P90 (High)</span>
                    <span className="font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {formatCurrency(activeStats.p90)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border dark:border-zinc-800">
                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 text-xs font-sans font-semibold text-primary-600 dark:text-emerald-400 hover:underline"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Compare Another Workshop Quote</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-sans font-semibold bg-primary-600 hover:bg-primary-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white transition-colors"
                >
                  Done &amp; View Saved Notes
                </button>
              </div>
            </div>
          )}

          {/* Invoice Input Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Vehicle Model Selector */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="invoice-vehicle-select"
                  className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                >
                  Vehicle Model &amp; Powertrain
                </label>
                <select
                  id="invoice-vehicle-select"
                  required
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm text-ink dark:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 dark:focus-visible:outline-emerald-400"
                >
                  <option value="">Select a vehicle model...</option>
                  {VEHICLE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name} ({preset.fuelType})
                    </option>
                  ))}
                  <option value="custom">+ Custom Vehicle / Unlisted Trim</option>
                </select>
              </div>

              {selectedPresetId === 'custom' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="invoice-custom-vehicle"
                    className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                  >
                    Custom Vehicle Make, Model &amp; Engine
                  </label>
                  <input
                    id="invoice-custom-vehicle"
                    type="text"
                    required
                    placeholder="e.g. Volvo XC60 B5 AWD Mild Hybrid"
                    value={customVehicleName}
                    onChange={(e) => setCustomVehicleName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm text-ink dark:text-zinc-100"
                  />
                </div>
              )}

              {/* Repaired Assembly / Service */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="invoice-assembly-select"
                  className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                >
                  Repaired Assembly / Service Benchmark
                </label>
                <div className="relative">
                  <select
                    id="invoice-assembly-select"
                    value={assemblyLabel}
                    onChange={(e) => setAssemblyLabel(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm text-ink dark:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 dark:focus-visible:outline-emerald-400"
                  >
                    {REPAIRED_ASSEMBLIES.map((item) => (
                      <option key={item.id} value={item.label}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Workshop Tier */}
              <div className="sm:col-span-2">
                <span className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5">
                  Workshop Tier
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    aria-pressed={workshopTier === 'independent'}
                    onClick={() => setWorkshopTier('independent')}
                    className={`min-h-[44px] p-3 rounded-xl border text-left transition-colors duration-150 flex items-center gap-2.5 ${
                      workshopTier === 'independent'
                        ? 'bg-primary-50 dark:bg-emerald-950/60 border-primary-600 dark:border-emerald-500 text-ink dark:text-zinc-100 shadow-sm'
                        : 'bg-surface-subtle dark:bg-[#09090B] border-border-strong dark:border-zinc-800 text-muted dark:text-zinc-400 hover:border-ink/40 dark:hover:border-zinc-600'
                    }`}
                  >
                    <Wrench className="w-4 h-4 text-primary-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-bold">Independent Specialist</div>
                      <div className={`text-[11px] font-sans ${workshopTier === 'independent' ? 'text-body dark:text-zinc-300' : 'text-muted dark:text-zinc-400'}`}>
                        OEM Parts · Specialist Labor
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={workshopTier === 'dealership'}
                    onClick={() => setWorkshopTier('dealership')}
                    className={`min-h-[44px] p-3 rounded-xl border text-left transition-colors duration-150 flex items-center gap-2.5 ${
                      workshopTier === 'dealership'
                        ? 'bg-primary-50 dark:bg-emerald-950/60 border-primary-600 dark:border-emerald-500 text-ink dark:text-zinc-100 shadow-sm'
                        : 'bg-surface-subtle dark:bg-[#09090B] border-border-strong dark:border-zinc-800 text-muted dark:text-zinc-400 hover:border-ink/40 dark:hover:border-zinc-600'
                    }`}
                  >
                    <Landmark className="w-4 h-4 text-primary-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-bold">Franchise Dealership</div>
                      <div className={`text-[11px] font-sans ${workshopTier === 'dealership' ? 'text-body dark:text-zinc-300' : 'text-muted dark:text-zinc-400'}`}>
                        Main Dealer Service Desk
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Invoice Amount Paid */}
              <div>
                <label
                  htmlFor="invoice-amount-input"
                  className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                >
                  Invoice Amount Paid ({currencySymbol})
                </label>
                <div className="relative">
                  <DollarSign className="w-4 h-4 text-muted dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="invoice-amount-input"
                    type="number"
                    min="25"
                    max="25000"
                    step="10"
                    required
                    value={invoiceAmount}
                    onChange={(e) => setInvoiceAmount(e.target.value)}
                    className="w-full min-h-[44px] pl-9 pr-3.5 py-2.5 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm font-mono tabular-nums text-ink dark:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 dark:focus-visible:outline-emerald-400"
                  />
                </div>
              </div>

              {/* Odometer Reading */}
              <div>
                <label
                  htmlFor="invoice-odometer-input"
                  className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                >
                  Odometer Reading ({distanceUnit})
                </label>
                <div className="relative">
                  <Gauge className="w-4 h-4 text-muted dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="invoice-odometer-input"
                    type="number"
                    min="100"
                    max="500000"
                    step="100"
                    required
                    value={odometerMiles}
                    onChange={(e) => setOdometerMiles(e.target.value)}
                    className="w-full min-h-[44px] pl-9 pr-3.5 py-2.5 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm font-mono tabular-nums text-ink dark:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 dark:focus-visible:outline-emerald-400"
                  />
                </div>
              </div>

              {/* Driver Handle & Repair Note */}
              <div>
                <label
                  htmlFor="invoice-driver-name"
                  className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                >
                  Your Name or Initials (Optional)
                </label>
                <input
                  id="invoice-driver-name"
                  type="text"
                  placeholder="e.g. Alex M. (or leave blank)"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm text-ink dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="invoice-owner-note"
                  className="block text-xs font-sans font-semibold text-body dark:text-zinc-300 mb-1.5"
                >
                  Repair / Parts Note (Optional)
                </label>
                <input
                  id="invoice-owner-note"
                  type="text"
                  placeholder="e.g. Replaced OEM Pierburg pump + Continental belt"
                  value={ownerNote}
                  onChange={(e) => setOwnerNote(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-subtle dark:bg-[#09090B] border border-border-strong dark:border-border-strong text-base sm:text-sm text-ink dark:text-zinc-100"
                />
              </div>
            </div>

            {/* Live Pre-Submission Statistical Benchmark Bar */}
            {!submittedAudit && (
              <div className="p-4 rounded-xl bg-surface-subtle/70 dark:bg-[#09090B]/70 border border-border dark:border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-sans gap-2">
                  <span className="text-muted dark:text-zinc-400">
                    Live Benchmark Preview ({workshopTier === 'dealership' ? 'Dealership' : 'Specialist'}):
                  </span>
                  <span className="font-bold text-primary-600 dark:text-emerald-400">
                    {liveAuditPreview.ordinalPercentile} Percentile ({liveAuditPreview.verdictBadge})
                  </span>
                </div>
                <div className="grid grid-cols-3 text-[11px] font-sans text-muted dark:text-zinc-400">
                  <span>P10 Low: <span className="font-mono tabular-nums">{formatCurrency(liveAuditPreview.p10)}</span></span>
                  <span className="text-center font-semibold text-ink dark:text-zinc-200">
                    P50 Avg: <span className="font-mono tabular-nums">{formatCurrency(liveAuditPreview.avg)}</span>
                  </span>
                  <span className="text-right">P90 High: <span className="font-mono tabular-nums">{formatCurrency(liveAuditPreview.p90)}</span></span>
                </div>
              </div>
            )}

            {/* Submit & Cancel Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-border dark:border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-lg text-xs font-sans font-semibold text-muted dark:text-zinc-300 hover:bg-surface-subtle dark:hover:bg-zinc-800 transition-colors"
              >
                Close
              </button>
              <button
                type="submit"
                className="min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-lg text-xs font-sans font-semibold bg-primary-600 hover:bg-primary-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white shadow-sm flex items-center gap-2 transition-colors duration-150"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compare &amp; Save Locally</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
}
