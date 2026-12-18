import React, { useState, useEffect, useMemo, useRef, useId } from 'react';
import {
  Search,
  X,
  Gauge,
  Calculator,
  ShieldAlert,
  Cpu,
  GitCompare,
  CheckCircle2,
  Scale,
  DollarSign,
  Sparkles,
  FileSearch,
  Calendar,
  Car,
  BookOpen,
  ArrowRight,
} from 'lucide-react';
import { VEHICLE_PRESETS } from '../../data/vehiclePresets';
import { OBD_CODES } from '../../data/obdCodes';
import { useGarage } from '../../context/GarageContext';
import { useUnits } from '../../context/UnitContext';

const PALETTE_TOOLS = [
  {
    id: 'overview',
    label: 'Overview',
    subtitle: 'Platform home, vehicle finder & benchmark summary',
    keywords: 'home start landing finder overview',
    icon: Gauge,
  },
  {
    id: 'tco',
    label: 'Cost Calculator',
    subtitle: '5-year True Cost to Own, depreciation & financing',
    keywords: 'tco true cost to own depreciation fuel insurance financing',
    icon: Calculator,
  },
  {
    id: 'risk',
    label: 'Maintenance',
    subtitle: 'Powertrain wear matrix & preventative repair horizons',
    keywords: 'maintenance risk matrix timing chain dpf wear reliability',
    icon: ShieldAlert,
  },
  {
    id: 'obd',
    label: 'OBD-II Lookup',
    subtitle: 'Diagnostic fault codes, root causes & workshop pricing',
    keywords: 'obd obd2 dtc fault check engine light scanner',
    icon: Cpu,
  },
  {
    id: 'compare',
    label: 'Compare',
    subtitle: 'Side-by-side 2-car & 3-car ownership cost comparison',
    keywords: 'compare versus vs side by side comparator',
    icon: GitCompare,
  },
  {
    id: 'checklist',
    label: 'PPI Checklist',
    subtitle: 'Pre-purchase inspection points & seller negotiation deductions',
    keywords: 'ppi pre-purchase inspection checklist negotiate deductions',
    icon: CheckCircle2,
  },
  {
    id: 'quote',
    label: 'Workshop Quote Checker',
    subtitle: 'Verify mechanic labor hours and parts markup fairness',
    keywords: 'quote checker mechanic invoice estimate labor fairness',
    icon: Scale,
  },
  {
    id: 'budget',
    label: 'Budget Matcher',
    subtitle: 'Match reliable cars to your monthly budget & commute',
    keywords: 'budget matcher monthly payment commute finder',
    icon: DollarSign,
  },
  {
    id: 'deal',
    label: 'Listing Deal Score',
    subtitle: 'Score used car ads, seller claims & red flags',
    keywords: 'deal analyzer score used car listing ad target offer',
    icon: Sparkles,
  },
  {
    id: 'vin',
    label: 'Free VIN Lookup',
    subtitle: 'Decode 17-character VINs, check digits & open recalls',
    keywords: 'vin lookup decoder recall check nhtsa wmi',
    icon: FileSearch,
  },
  {
    id: 'servicelog',
    label: 'Digital Service Log',
    subtitle: 'Log completed repairs & forecast upcoming sinking fund',
    keywords: 'service log history sinking fund maintenance tracker csv',
    icon: Calendar,
  },
  {
    id: 'vehicles',
    label: 'Vehicle Catalog',
    subtitle: 'Browse all 35 brands & 179+ benchmarked configurations',
    keywords: 'vehicles catalog directory brands models engines',
    icon: Car,
  },
  {
    id: 'guides',
    label: 'Buyer Guides',
    subtitle: 'In-depth used car inspection & reliability guides',
    keywords: 'guides articles blog buyer protection advice',
    icon: BookOpen,
  },
];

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

export default function CommandPaletteDialog({
  open = false,
  onClose,
  onSelectPreset,
  onSelectObdCode,
  onSelectTab,
}) {
  const garage = useGarage();
  const { formatCurrency, formatDistance } = useUnits();

  const generatedId = useId();
  const cleanId = generatedId.replace(/:/g, '');
  const dialogId = `command-palette-dialog-${cleanId}`;
  const titleId = `${dialogId}-title`;
  const searchInputId = `${dialogId}-search`;

  const dialogRef = useRef(null);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const programmaticCloseCountRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const allVehicles = useMemo(() => {
    const custom = Array.isArray(garage?.customVehicles) ? garage.customVehicles : [];
    const seen = new Set();
    const combined = [];
    for (const v of [...custom, ...VEHICLE_PRESETS]) {
      if (v && v.id && !seen.has(v.id)) {
        seen.add(v.id);
        combined.push(v);
      }
    }
    return combined;
  }, [garage?.customVehicles]);

  const { matchedTools, matchedVehicles, matchedObd, flatItems } = useMemo(() => {
    const q = query.trim().toLowerCase();

    const tools = (
      q
        ? PALETTE_TOOLS.filter(
            (t) =>
              t.label.toLowerCase().includes(q) ||
              t.subtitle.toLowerCase().includes(q) ||
              t.keywords.toLowerCase().includes(q) ||
              t.id.toLowerCase().includes(q)
          )
        : PALETTE_TOOLS.slice(0, 6)
    ).slice(0, 13);

    const vehicles = (
      q
        ? allVehicles.filter(
            (v) =>
              (v.name && v.name.toLowerCase().includes(q)) ||
              (v.brand && v.brand.toLowerCase().includes(q)) ||
              (v.modelName && v.modelName.toLowerCase().includes(q)) ||
              (v.engineCode && v.engineCode.toLowerCase().includes(q)) ||
              (v.fuelType && v.fuelType.toLowerCase().includes(q))
          )
        : allVehicles.slice(0, 4)
    ).slice(0, 6);

    const obd = (
      q
        ? OBD_CODES.filter(
            (c) =>
              c.code.toLowerCase().includes(q) ||
              c.title.toLowerCase().includes(q) ||
              (c.systemCategory && c.systemCategory.toLowerCase().includes(q))
          )
        : OBD_CODES.slice(0, 3)
    ).slice(0, 5);

    const items = [
      ...tools.map((tool) => ({ kind: 'tool', key: `tool-${tool.id}`, data: tool })),
      ...vehicles.map((vehicle) => ({ kind: 'vehicle', key: `vehicle-${vehicle.id}`, data: vehicle })),
      ...obd.map((codeObj) => ({ kind: 'obd', key: `obd-${codeObj.code}`, data: codeObj })),
    ];

    return {
      matchedTools: tools,
      matchedVehicles: vehicles,
      matchedObd: obd,
      flatItems: items,
    };
  }, [query, allVehicles]);

  // Reset search state and focus input when opened
  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  // Clamp activeIndex when filtered list shrinks
  useEffect(() => {
    setActiveIndex((prev) => {
      if (flatItems.length === 0) return 0;
      return Math.min(prev, flatItems.length - 1);
    });
  }, [flatItems.length]);

  // Open / close native <dialog> via showModal() / close()
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const dialogEl =
      dialogRef.current ||
      (typeof document.getElementById === 'function' ? document.getElementById(dialogId) : null);
    if (!dialogEl) return undefined;

    const closeDialogProgrammatically = (el) => {
      if (!el) return;
      if (!el.isConnected) {
        programmaticCloseCountRef.current = 0;
        try {
          if (typeof el.close === 'function' && el.open) el.close();
        } catch {
          // Safe guard on detached dialog
        }
        return;
      }
      if (typeof el.close !== 'function' || !el.open) return;
      const isNativeDialog =
        typeof HTMLDialogElement !== 'undefined' && el instanceof HTMLDialogElement;
      if (isNativeDialog) {
        programmaticCloseCountRef.current += 1;
      }
      try {
        el.close();
      } catch {
        if (isNativeDialog && programmaticCloseCountRef.current > 0) {
          programmaticCloseCountRef.current -= 1;
        }
      }
    };

    if (open) {
      if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
        try {
          dialogEl.showModal();
        } catch {
          // Safe guard in mock DOM or already-open state
        }
      }
      const inputEl =
        inputRef.current ||
        (typeof document.getElementById === 'function' ? document.getElementById(searchInputId) : null);
      if (inputEl && typeof inputEl.focus === 'function') {
        try {
          inputEl.focus();
        } catch {
          // Safe guard
        }
      }
    } else {
      closeDialogProgrammatically(dialogEl);
    }

    return () => {
      closeDialogProgrammatically(dialogEl);
    };
  }, [open, dialogId, searchInputId]);

  // Coordinate bounding-box light-dismiss fallback ONLY when !('closedBy' in HTMLDialogElement.prototype)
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
        event.target === dialogEl &&
        isOutsideRect(event.clientX, event.clientY, panelRef.current);
    };

    const handlePointerUp = (event) => {
      if (
        pressedOutside &&
        event.target === dialogEl &&
        isOutsideRect(event.clientX, event.clientY, panelRef.current)
      ) {
        onClose?.();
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
  }, [open, dialogId, onClose]);

  const activateItem = (item) => {
    if (!item) return;
    if (item.kind === 'tool') {
      onSelectTab?.(item.data.id);
    } else if (item.kind === 'vehicle') {
      onSelectPreset?.(item.data.id);
    } else if (item.kind === 'obd') {
      onSelectObdCode?.(item.data.code);
    }
    onClose?.();
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      return;
    }
    if (e.key === 'Enter') {
      if (e.nativeEvent?.isComposing || e.isComposing) return;
      if (flatItems.length > 0 && flatItems[activeIndex]) {
        e.preventDefault();
        activateItem(flatItems[activeIndex]);
      }
    }
  };

  if (!open) {
    programmaticCloseCountRef.current = 0;
    return null;
  }

  let runningIndex = 0;

  return (
    <dialog
      ref={dialogRef}
      id={dialogId}
      closedby="any"
      aria-labelledby={titleId}
      data-testid="command-palette-dialog"
      onClose={() => {
        if (programmaticCloseCountRef.current > 0) {
          programmaticCloseCountRef.current -= 1;
          return;
        }
        if (!openRef.current) return;
        onClose?.();
      }}
      className="dl-bottom-sheet-dialog sm:items-start sm:justify-center sm:pt-16 sm:p-4"
    >
      <div
        ref={panelRef}
        className="w-full max-w-2xl max-h-[86dvh] rounded-t-2xl sm:rounded-2xl bg-surface dark:bg-[#121215] border-t border-x sm:border border-[#E6E6E1] dark:border-zinc-800 shadow-xl flex flex-col overflow-hidden safe-area-bottom"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-border/80 dark:border-zinc-800">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-sans text-sm font-semibold tracking-tight text-ink dark:text-zinc-50"
            >
              Quick Jump &amp; Global Search
            </h2>
            <p className="font-sans text-[11px] text-muted dark:text-zinc-400 truncate">
              Jump to any DriveLedger tool, vehicle preset, or OBD-II fault code
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close search palette"
            data-testid="command-palette-close"
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-900 text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors shrink-0"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {/* <search> Landmark */}
        <search className="px-4 sm:px-5 py-3 border-b border-border/80 dark:border-zinc-800 bg-canvas/60 dark:bg-zinc-900/50">
          <label htmlFor={searchInputId} className="sr-only">
            Search tools, vehicles, and OBD-II fault codes
          </label>
          <div className="flex items-center gap-2.5 rounded-xl border border-border-strong dark:border-zinc-700 bg-surface dark:bg-zinc-900 px-3 min-h-[44px] focus-within:border-[#183D22] dark:focus-within:border-emerald-500">
            <Search aria-hidden="true" className="w-4 h-4 text-muted dark:text-zinc-400 shrink-0" />
            <input
              ref={inputRef}
              id={searchInputId}
              type="search"
              data-testid="command-palette-input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              autoFocus
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Search tools, car models (e.g. Golf, Camry), or OBD-II codes (e.g. P0420)..."
              className="w-full flex-1 min-w-0 bg-transparent font-sans text-sm text-ink dark:text-zinc-50 placeholder:text-faint dark:placeholder:text-zinc-500 focus:outline-none py-2"
            />
          </div>
        </search>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-4">
          {flatItems.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="font-sans text-sm font-semibold text-ink dark:text-zinc-100">
                No matching tools, vehicles, or fault codes
              </p>
              <p className="font-sans text-xs text-muted dark:text-zinc-400">
                Try searching for a car brand, &ldquo;VIN&rdquo;, &ldquo;Quote&rdquo;, or an OBD-II code like &ldquo;P0420&rdquo;.
              </p>
            </div>
          ) : (
            <>
              {matchedTools.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-sans font-semibold uppercase tracking-wider text-muted dark:text-zinc-400">
                    Tools &amp; Calculators
                  </div>
                  <div className="space-y-0.5">
                    {matchedTools.map((tool) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      const IconComp = tool.icon;
                      return (
                        <button
                          key={`palette-tool-${tool.id}`}
                          type="button"
                          data-palette-index={idx}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateItem({ kind: 'tool', data: tool })}
                          className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                            isActive
                              ? 'bg-emerald-50 text-[#183D22] dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'text-ink dark:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-900'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isActive
                                  ? 'bg-[#183D22] text-white dark:bg-emerald-600'
                                  : 'bg-surface-subtle dark:bg-zinc-800 text-muted dark:text-zinc-400'
                              }`}
                            >
                              <IconComp aria-hidden="true" className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <span className="font-sans text-xs sm:text-sm font-semibold block truncate">
                                {tool.label}
                              </span>
                              <span className="font-sans text-[11px] text-muted dark:text-zinc-400 block truncate">
                                {tool.subtitle}
                              </span>
                            </div>
                          </div>
                          <ArrowRight
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-[#183D22] dark:text-emerald-300' : 'text-faint dark:text-zinc-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedVehicles.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-sans font-semibold uppercase tracking-wider text-muted dark:text-zinc-400">
                    Vehicles
                  </div>
                  <div className="space-y-0.5">
                    {matchedVehicles.map((vehicle) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`palette-vehicle-${vehicle.id}`}
                          type="button"
                          data-palette-index={idx}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateItem({ kind: 'vehicle', data: vehicle })}
                          className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                            isActive
                              ? 'bg-emerald-50 text-[#183D22] dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'text-ink dark:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-900'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isActive
                                  ? 'bg-[#183D22] text-white dark:bg-emerald-600'
                                  : 'bg-surface-subtle dark:bg-zinc-800 text-muted dark:text-zinc-400'
                              }`}
                            >
                              <Car aria-hidden="true" className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-sans text-xs sm:text-sm font-semibold truncate">
                                  {vehicle.name}
                                </span>
                                {vehicle.isCustom && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold bg-emerald-100 text-[#183D22] dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                                    Custom
                                  </span>
                                )}
                              </div>
                              <span className="font-sans text-[11px] text-muted dark:text-zinc-400 block truncate">
                                {vehicle.engineCode || vehicle.fuelType} · {formatDistance(vehicle.defaultOdometerMiles || 58000)}
                              </span>
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-xs font-semibold text-muted dark:text-zinc-300 shrink-0">
                            {formatCurrency(vehicle.purchasePriceUsd || 0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedObd.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-sans font-semibold uppercase tracking-wider text-muted dark:text-zinc-400">
                    OBD-II Fault Codes
                  </div>
                  <div className="space-y-0.5">
                    {matchedObd.map((obd) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`palette-obd-${obd.code}`}
                          type="button"
                          data-palette-index={idx}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateItem({ kind: 'obd', data: obd })}
                          className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                            isActive
                              ? 'bg-emerald-50 text-[#183D22] dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'text-ink dark:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-900'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-2 py-1 rounded-lg bg-surface-subtle dark:bg-zinc-800 font-mono text-xs font-bold text-ink dark:text-zinc-100 shrink-0">
                              {obd.code}
                            </span>
                            <div className="min-w-0">
                              <span className="font-sans text-xs sm:text-sm font-medium block truncate">
                                {obd.title}
                              </span>
                              <span className="font-sans text-[11px] text-muted dark:text-zinc-400 block truncate">
                                {obd.systemCategory}
                              </span>
                            </div>
                          </div>
                          <ArrowRight
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-[#183D22] dark:text-emerald-300' : 'text-faint dark:text-zinc-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer keyboard hint */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/60 flex items-center justify-between gap-2 text-[11px] font-sans text-muted dark:text-zinc-400">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Esc Close</span>
          </div>
          <span className="font-mono tabular-nums">
            {flatItems.length} result{flatItems.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>
    </dialog>
  );
}
