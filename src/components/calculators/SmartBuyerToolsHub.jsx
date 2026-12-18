import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Wrench,
  Calculator,
  Scale,
  Search,
  Calendar,
  Car,
  Plus,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  GitCompare,
  Sliders,
  Clock,
  DollarSign,
  Gauge,
  Download,
  FileText,
  RotateCcw,
  X,
  CheckSquare,
  Sparkles,
  Info,
} from 'lucide-react';
import { VEHICLE_PRESETS } from '../../data/vehiclePresets.js';
import { LABOR_RATE_TIERS } from '../../data/obdCodes.js';
import { resolvePowertrainType } from '../../data/powertrainTypes.js';
import {
  WORKSHOP_REPAIR_CATALOG,
  evaluateWorkshopQuote,
  matchVehiclesToBudget,
  SELLER_CLAIM_OPTIONS,
  LISTING_RED_FLAG_OPTIONS,
  parseListingClaimsFromText,
  analyzeListingDealScore,
  decodeVinOfflineAndMatch,
  fetchNhtsaVinAndRecalls,
  forecastServiceSinkingFund,
} from '../../data/smartToolsEngine.js';
import { useGarage, resolveVehiclePreset } from '../../context/GarageContext.jsx';
import { useUnits } from '../../context/UnitContext.jsx';
import {
  Card,
  PageHeader,
  Pill,
  RiskBadge,
  RangeSlider,
} from '../common/OdometerPrimitives.jsx';
import CustomVehicleModal from '../common/CustomVehicleModal.jsx';
import CloudGarageRemindersPanel from './garage/CloudGarageRemindersPanel.jsx';

const HUB_TABS = [
  { id: 'quote', label: 'Workshop Quote Checker', shortLabel: 'Quote Checker', icon: Wrench },
  { id: 'budget', label: 'Budget & Commute Matcher', shortLabel: 'Budget Matcher', icon: Calculator },
  { id: 'deal', label: 'Listing Deal Score', shortLabel: 'Listing Deal', icon: Scale },
  { id: 'vin', label: 'Free VIN & Recall Lookup', shortLabel: 'VIN & Recalls', icon: Search },
  { id: 'servicelog', label: 'Service Log & Sinking Fund', shortLabel: 'Service Log', icon: Calendar },
];

const SAMPLE_VINS = [
  { vin: '1HGCM82633A004352', label: '2003 Honda (US)' },
  { vin: '5YJ3E1EA6LF000001', label: '2020 Tesla (US)' },
  { vin: '4T1BF1FK3HU654321', label: '2017 Toyota (US)' },
  { vin: 'WBA3A5C58DF356789', label: '2013 BMW (DE)' },
];

const SERVICE_LOG_CATEGORIES = [
  { value: 'maintenance', label: 'Scheduled Maintenance' },
  { value: 'repair', label: 'Mechanical Repair' },
  { value: 'fluid-service', label: 'Fluids & Filtration' },
  { value: 'tires-brakes', label: 'Brakes, Tires & Suspension' },
  { value: 'inspection', label: 'PPI / Inspection / Emissions' },
];

function triggerTextDownload(filename, content, mimeType) {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function formatPowertrainBadge(vehicle) {
  const pt = resolvePowertrainType(vehicle);
  if (pt === 'EV') return 'EV';
  if (pt === 'PHEV') return 'PHEV';
  if (pt === 'HEV') return 'HEV';
  if (pt === 'ICE_DIESEL') return 'Diesel';
  return 'Petrol';
}

function getQuoteVerdictMeta(verdict) {
  if (verdict === 'great-price') {
    return {
      tone: 'good',
      cardBorder: 'border-emerald-300/80 dark:border-emerald-800/60',
      badgeBg: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50',
      Icon: CheckCircle2,
    };
  }
  if (verdict === 'fair') {
    return {
      tone: 'good',
      cardBorder: 'border-emerald-200/80 dark:border-emerald-800/40',
      badgeBg: 'bg-[#F7F7F4] dark:bg-emerald-950/30 text-[#183D22] dark:text-emerald-300 border-[#183D22]/25 dark:border-emerald-800/40',
      Icon: ShieldCheck,
    };
  }
  if (verdict === 'slightly-high') {
    return {
      tone: 'warn',
      cardBorder: 'border-amber-300/80 dark:border-amber-800/50',
      badgeBg: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/50',
      Icon: AlertTriangle,
    };
  }
  return {
    tone: 'risk',
    cardBorder: 'border-rose-300/80 dark:border-rose-800/50',
    badgeBg: 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/50',
    Icon: ShieldAlert,
  };
}

function getDealTierMeta(tier) {
  if (tier === 'strong-buy') {
    return {
      label: 'Strong Buy',
      tone: 'good',
      accentClass: 'text-emerald-700 dark:text-emerald-400',
      borderClass: 'border-emerald-300/80 dark:border-emerald-800/60',
    };
  }
  if (tier === 'fair-deal') {
    return {
      label: 'Fair Deal',
      tone: 'good',
      accentClass: 'text-[#183D22] dark:text-emerald-400',
      borderClass: 'border-border dark:border-zinc-800',
    };
  }
  if (tier === 'caution') {
    return {
      label: 'Caution',
      tone: 'warn',
      accentClass: 'text-amber-700 dark:text-amber-400',
      borderClass: 'border-amber-300/80 dark:border-amber-800/60',
    };
  }
  return {
    label: 'Walk Away',
    tone: 'risk',
    accentClass: 'text-rose-700 dark:text-rose-400',
    borderClass: 'border-rose-300/80 dark:border-rose-800/60',
  };
}

function VehicleSelectorBar({
  selectId,
  label = 'Active Vehicle',
  activeVehicleId,
  customVehicles,
  onChangeVehicleId,
  onOpenCustomModal,
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
      <div className="flex-1 min-w-0">
        <label
          htmlFor={selectId}
          className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
        >
          {label}
        </label>
        <select
          id={selectId}
          value={activeVehicleId}
          onChange={(e) => onChangeVehicleId(e.target.value)}
          className="min-h-[44px] w-full cursor-pointer truncate rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 py-2 px-3 font-sans text-sm font-medium text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
        >
          {customVehicles.length > 0 && (
            <optgroup label="My Custom Garage Vehicles">
              {customVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} (Custom)
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Benchmarked Catalog Vehicles">
            {VEHICLE_PRESETS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.fuelType})
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <button
        type="button"
        onClick={onOpenCustomModal}
        className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#183D22]/30 dark:border-emerald-700/60 bg-[#F7F7F4] dark:bg-emerald-950/40 px-4 py-2 font-sans text-xs sm:text-sm font-semibold text-[#183D22] dark:text-emerald-300 hover:bg-[#183D22] hover:text-white dark:hover:bg-emerald-700 dark:hover:text-white transition-colors cursor-pointer"
      >
        <Plus className="w-4 h-4" aria-hidden="true" />
        <span>+ Custom Car</span>
      </button>
    </div>
  );
}

export default function SmartBuyerToolsHub({
  activeToolTab = 'quote',
  onSelectToolTab,
  selectedPresetId,
  hasSelectedVehicle,
  onSelectPreset,
  onNavigateToTco,
  onNavigateToRisk,
  onNavigateToObd,
  onNavigateToChecklist,
  onNavigateToCompare,
  onNavigateToSellerDossier,
}) {
  const garage = useGarage();
  const {
    region,
    currencySymbol,
    distanceUnit,
    formatCurrency,
    formatDistance,
    convertUsdToRegion,
    convertRegionToUsd,
    convertMilesToRegion,
    convertRegionToMiles,
  } = useUnits();

  const validTabIds = useMemo(() => new Set(HUB_TABS.map((t) => t.id)), []);
  const normalizedInitialTab = validTabIds.has(activeToolTab) ? activeToolTab : 'quote';
  const [currentTab, setCurrentTab] = useState(normalizedInitialTab);

  useEffect(() => {
    if (activeToolTab && validTabIds.has(activeToolTab) && activeToolTab !== currentTab) {
      setCurrentTab(activeToolTab);
    }
  }, [activeToolTab, validTabIds]);

  const selectTab = (tabId) => {
    if (!validTabIds.has(tabId)) return;
    setCurrentTab(tabId);
    onSelectToolTab?.(tabId);
  };

  const panelsContainerRef = useRef(null);
  const supportsUntilFound =
    typeof HTMLElement !== 'undefined' && 'onbeforematch' in HTMLElement.prototype;

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const container = panelsContainerRef.current;
    if (!container || typeof container.querySelectorAll !== 'function') return undefined;

    const panels =
      typeof HTMLElement !== 'undefined'
        ? container.querySelectorAll('[role="tabpanel"]')
        : container.querySelectorAll((el) => el.getAttribute?.('role') === 'tabpanel');

    panels.forEach((panel) => {
      const tabId = panel.getAttribute('data-tab-id');
      if (tabId === currentTab) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', supportsUntilFound ? 'until-found' : '');
      }
    });

    if (!supportsUntilFound || typeof container.addEventListener !== 'function') return undefined;

    const handleBeforeMatch = (event) => {
      let node = event.target;
      while (node && node !== container) {
        if (node.getAttribute && node.getAttribute('role') === 'tabpanel') {
          const matchedTab = node.getAttribute('data-tab-id');
          if (matchedTab && validTabIds.has(matchedTab)) {
            selectTab(matchedTab);
          }
          break;
        }
        node = node.parentNode;
      }
    };

    container.addEventListener('beforematch', handleBeforeMatch);
    return () => {
      if (typeof container.removeEventListener === 'function') {
        container.removeEventListener('beforematch', handleBeforeMatch);
      }
    };
  }, [currentTab, supportsUntilFound]);

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % HUB_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + HUB_TABS.length) % HUB_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = HUB_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = HUB_TABS[nextIdx];
      selectTab(targetTab.id);
      if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
        const btn = document.getElementById(`smart-tool-tab-${targetTab.id}`);
        if (btn && typeof btn.focus === 'function') {
          btn.focus();
          if (typeof btn.scrollIntoView === 'function') {
            btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
      }
    }
  };

  // Shared active vehicle ID (supports both VEHICLE_PRESETS and garage.customVehicles)
  const defaultVehicleId =
    (hasSelectedVehicle && selectedPresetId) ||
    garage.selectedPresetId ||
    VEHICLE_PRESETS[1]?.id ||
    VEHICLE_PRESETS[0]?.id ||
    'vw-golf-20-tdi';

  const [activeVehicleId, setActiveVehicleId] = useState(defaultVehicleId);

  useEffect(() => {
    if (hasSelectedVehicle && selectedPresetId) {
      const resolved = resolveVehiclePreset(selectedPresetId, garage.customVehicles);
      if (resolved && resolved.id !== activeVehicleId) {
        setActiveVehicleId(resolved.id);
      }
    }
  }, [hasSelectedVehicle, selectedPresetId]);

  const activeVehicle = useMemo(
    () =>
      resolveVehiclePreset(activeVehicleId, garage.customVehicles) ||
      VEHICLE_PRESETS[0],
    [activeVehicleId, garage.customVehicles]
  );

  const handleSelectVehicle = (nextId) => {
    if (!nextId) return;
    setActiveVehicleId(nextId);
    garage.setSelectedPresetId(nextId);
    onSelectPreset?.(nextId);
  };

  const [customModalOpen, setCustomModalOpen] = useState(false);

  const handleCustomVehicleCreated = (created) => {
    if (!created?.id) return;
    setActiveVehicleId(created.id);
    onSelectPreset?.(created.id);
  };

  // ============================================================================
  // TOOL A: WORKSHOP QUOTE CHECKER STATE & COMPUTATION
  // ============================================================================
  const [quoteServiceId, setQuoteServiceId] = useState(WORKSHOP_REPAIR_CATALOG[0].id);
  const [quoteTier, setQuoteTier] = useState('independent');
  const [quotedTotalUsdBase, setQuotedTotalUsdBase] = useState(1180);
  const [quotedTotalInput, setQuotedTotalInput] = useState(() =>
    String(Math.round(convertUsdToRegion(1180)))
  );
  const [quotedLaborInput, setQuotedLaborInput] = useState('');
  const [quotedPartsInput, setQuotedPartsInput] = useState('');
  const [copiedQuestions, setCopiedQuestions] = useState(false);

  useEffect(() => {
    if (quotedTotalInput !== '') {
      setQuotedTotalInput(String(Math.round(convertUsdToRegion(quotedTotalUsdBase))));
    }
  }, [region]);

  const quoteResult = useMemo(() => {
    const hasTotal = quotedTotalInput.trim() !== '';
    const totalUsd = hasTotal
      ? Math.round(convertRegionToUsd(Number(quotedTotalInput) || 0))
      : undefined;
    const laborUsd =
      quotedLaborInput.trim() !== ''
        ? Math.round(convertRegionToUsd(Number(quotedLaborInput) || 0))
        : undefined;
    const partsUsd =
      quotedPartsInput.trim() !== ''
        ? Math.round(convertRegionToUsd(Number(quotedPartsInput) || 0))
        : undefined;

    return evaluateWorkshopQuote({
      vehicle: activeVehicle,
      serviceId: quoteServiceId,
      quotedTotalUsd: totalUsd,
      quotedLaborUsd: laborUsd,
      quotedPartsUsd: partsUsd,
      workshopTier: quoteTier,
    });
  }, [
    activeVehicle,
    quoteServiceId,
    quoteTier,
    quotedTotalInput,
    quotedLaborInput,
    quotedPartsInput,
    convertRegionToUsd,
  ]);

  const quoteVerdictMeta = getQuoteVerdictMeta(quoteResult.verdict);
  const quoteScaleMax = Math.max(
    1,
    Math.round(quoteResult.fairTotalRangeUsd[1] * 1.45),
    quoteResult.quotedTotalUsd
  );
  const fairMinPct = Math.min(100, Math.round((quoteResult.fairTotalRangeUsd[0] / quoteScaleMax) * 100));
  const fairMaxPct = Math.min(100, Math.round((quoteResult.fairTotalRangeUsd[1] / quoteScaleMax) * 100));
  const quotedMarkerPct = Math.min(
    98,
    Math.max(2, Math.round((quoteResult.quotedTotalUsd / quoteScaleMax) * 100))
  );

  const handleCopyQuestions = async () => {
    const textBlock = [
      `Workshop Verification Checklist - ${quoteResult.service.label} (${activeVehicle.shortName || activeVehicle.name})`,
      ...quoteResult.mechanicQuestions.map((q, i) => `${i + 1}. ${q}`),
    ].join('\n');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textBlock);
      }
      setCopiedQuestions(true);
      setTimeout(() => setCopiedQuestions(false), 2000);
    } catch {
      setCopiedQuestions(true);
      setTimeout(() => setCopiedQuestions(false), 2000);
    }
  };

  // ============================================================================
  // TOOL B: BUDGET & COMMUTE MATCHER STATE & COMPUTATION
  // ============================================================================
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState(550);
  const [budgetInputLocal, setBudgetInputLocal] = useState(() =>
    String(Math.round(convertUsdToRegion(550)))
  );
  const [annualDistanceMiles, setAnnualDistanceMiles] = useState(12000);
  const [annualDistanceLocal, setAnnualDistanceLocal] = useState(() =>
    String(Math.round(convertMilesToRegion(12000)))
  );
  const [urbanSharePct, setUrbanSharePct] = useState(40);
  const [maxPriceUsd, setMaxPriceUsd] = useState(48000);
  const [maxPriceLocal, setMaxPriceLocal] = useState(() =>
    String(Math.round(convertUsdToRegion(48000)))
  );
  const [budgetBodyType, setBudgetBodyType] = useState('all');
  const [budgetPowertrain, setBudgetPowertrain] = useState('all');
  const [budgetFinanceType, setBudgetFinanceType] = useState('loan');

  useEffect(() => {
    setBudgetInputLocal(String(Math.round(convertUsdToRegion(monthlyBudgetUsd))));
    setAnnualDistanceLocal(String(Math.round(convertMilesToRegion(annualDistanceMiles))));
    setMaxPriceLocal(String(Math.round(convertUsdToRegion(maxPriceUsd))));
  }, [region]);

  const budgetMatchResult = useMemo(() => {
    return matchVehiclesToBudget({
      monthlyBudgetUsd,
      annualDistanceMiles,
      urbanSharePct,
      bodyType: budgetBodyType,
      powertrainPref: budgetPowertrain,
      financeType: budgetFinanceType,
      maxPurchasePriceUsd: maxPriceUsd,
      customVehicles: garage.customVehicles,
    });
  }, [
    monthlyBudgetUsd,
    annualDistanceMiles,
    urbanSharePct,
    budgetBodyType,
    budgetPowertrain,
    budgetFinanceType,
    maxPriceUsd,
    garage.customVehicles,
  ]);

  const budgetSliderMinLocal = Math.round(convertUsdToRegion(200));
  const budgetSliderMaxLocal = Math.round(convertUsdToRegion(2000));
  const budgetCurrentLocal = Math.round(convertUsdToRegion(monthlyBudgetUsd));

  // ============================================================================
  // TOOL C: LISTING DEAL SCORE STATE & COMPUTATION
  // ============================================================================
  const activeOverrides = garage.getVehicleOverrides(activeVehicle.id);
  const syncedPriceUsd =
    activeOverrides.purchasePriceUsd ?? activeVehicle.purchasePriceUsd ?? 25000;
  const syncedOdoMiles =
    activeOverrides.odometerMiles ?? activeVehicle.defaultOdometerMiles ?? 48000;

  const [dealAskingPriceLocal, setDealAskingPriceLocal] = useState(() =>
    String(Math.round(convertUsdToRegion(syncedPriceUsd)))
  );
  const [dealOdometerLocal, setDealOdometerLocal] = useState(() =>
    String(Math.round(convertMilesToRegion(syncedOdoMiles)))
  );
  const [listingText, setListingText] = useState('');
  const [selectedClaims, setSelectedClaims] = useState([]);
  const [selectedRedFlags, setSelectedRedFlags] = useState([]);

  useEffect(() => {
    const nextPriceUsd =
      activeOverrides.purchasePriceUsd ?? activeVehicle.purchasePriceUsd ?? 25000;
    const nextOdoMiles =
      activeOverrides.odometerMiles ?? activeVehicle.defaultOdometerMiles ?? 48000;
    setDealAskingPriceLocal(String(Math.round(convertUsdToRegion(nextPriceUsd))));
    setDealOdometerLocal(String(Math.round(convertMilesToRegion(nextOdoMiles))));
  }, [
    activeVehicle.id,
    activeOverrides.purchasePriceUsd,
    activeOverrides.odometerMiles,
    region,
  ]);

  const parsedListingSignals = useMemo(
    () => parseListingClaimsFromText(listingText),
    [listingText]
  );

  const dealEvaluation = useMemo(() => {
    const askingPriceUsd = Math.round(
      convertRegionToUsd(Number(dealAskingPriceLocal) || 0)
    );
    const odometerMiles = Math.round(
      convertRegionToMiles(Number(dealOdometerLocal) || 0)
    );
    return analyzeListingDealScore({
      vehicle: activeVehicle,
      askingPriceUsd,
      odometerMiles,
      claimedCompletedServices: selectedClaims,
      redFlags: selectedRedFlags,
      listingText,
    });
  }, [
    activeVehicle,
    dealAskingPriceLocal,
    dealOdometerLocal,
    selectedClaims,
    selectedRedFlags,
    listingText,
    convertRegionToUsd,
    convertRegionToMiles,
  ]);

  const dealTierMeta = getDealTierMeta(dealEvaluation.scoreTier);

  const toggleClaimOption = (claimId) => {
    setSelectedClaims((prev) =>
      prev.includes(claimId) ? prev.filter((id) => id !== claimId) : [...prev, claimId]
    );
  };

  const toggleRedFlagOption = (flagId) => {
    setSelectedRedFlags((prev) =>
      prev.includes(flagId) ? prev.filter((id) => id !== flagId) : [...prev, flagId]
    );
  };

  // ============================================================================
  // TOOL D: FREE VIN & RECALL LOOKUP STATE & COMPUTATION
  // ============================================================================
  const [vinInput, setVinInput] = useState('1HGCM82633A004352');
  const [nhtsaState, setNhtsaState] = useState({
    loading: false,
    vin: null,
    result: null,
  });

  const offlineVinDecode = useMemo(
    () => decodeVinOfflineAndMatch(vinInput),
    [vinInput]
  );

  const runLiveNhtsaLookup = async (targetVin = vinInput) => {
    const clean = String(targetVin || '').trim().toUpperCase();
    if (!decodeVinOfflineAndMatch(clean).isValidFormat) return;
    setNhtsaState({ loading: true, vin: clean, result: null });
    const res = await fetchNhtsaVinAndRecalls(clean);
    setNhtsaState({ loading: false, vin: clean, result: res });
  };

  const handleVinFormSubmit = (e) => {
    e.preventDefault();
    runLiveNhtsaLookup(vinInput);
  };

  const activeNhtsaResult =
    nhtsaState.vin === offlineVinDecode.vin ? nhtsaState.result : null;
  const resolvedMatchedPresets =
    activeNhtsaResult?.matchedPresets?.length > 0
      ? activeNhtsaResult.matchedPresets
      : offlineVinDecode.matchedPresets;
  const resolvedBestPreset =
    activeNhtsaResult?.bestPreset || offlineVinDecode.bestPreset;

  // ============================================================================
  // TOOL E: SERVICE LOG & SINKING FUND STATE & COMPUTATION
  // ============================================================================
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [logOdoLocal, setLogOdoLocal] = useState(() =>
    String(Math.round(convertMilesToRegion(syncedOdoMiles)))
  );
  const [logCategory, setLogCategory] = useState('maintenance');
  const [logTitle, setLogTitle] = useState('');
  const [logCostLocal, setLogCostLocal] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [importFeedback, setImportFeedback] = useState(null);

  const syncedAnnualMiles =
    activeOverrides.annualDistanceMiles ?? activeVehicle.annualDistanceMiles ?? 12000;
  const [sinkingAnnualLocal, setSinkingAnnualLocal] = useState(() =>
    String(Math.round(convertMilesToRegion(syncedAnnualMiles)))
  );

  useEffect(() => {
    setLogOdoLocal(String(Math.round(convertMilesToRegion(syncedOdoMiles))));
    setSinkingAnnualLocal(String(Math.round(convertMilesToRegion(syncedAnnualMiles))));
  }, [activeVehicle.id, syncedOdoMiles, syncedAnnualMiles, region]);

  const activeServiceLogs = garage.getServiceLogs(activeVehicle.id);
  const activeCompletedMilestones = garage.getCompletedMilestones(activeVehicle.id);

  const sinkingForecast = useMemo(() => {
    return forecastServiceSinkingFund({
      vehicle: activeVehicle,
      currentOdometerMiles: syncedOdoMiles,
      annualDistanceMiles: syncedAnnualMiles,
      serviceLogs: activeServiceLogs,
      completedMilestones: activeCompletedMilestones,
    });
  }, [
    activeVehicle,
    syncedOdoMiles,
    syncedAnnualMiles,
    activeServiceLogs,
    activeCompletedMilestones,
  ]);

  const handleAddServiceLog = (e) => {
    e.preventDefault();
    const cleanTitle = logTitle.trim();
    if (!cleanTitle) return;
    const odometerMiles = Math.round(
      convertRegionToMiles(Number(logOdoLocal) || 0)
    );
    const costUsd = Number(
      convertRegionToUsd(Number.parseFloat(logCostLocal) || 0).toFixed(2)
    );
    garage.addServiceLogEntry(activeVehicle.id, {
      date: logDate || new Date().toISOString().slice(0, 10),
      odometerMiles,
      category: logCategory,
      title: cleanTitle,
      costUsd,
      notes: logNotes.trim(),
    });
    setLogTitle('');
    setLogCostLocal('');
    setLogNotes('');
  };

  const handleExportCsv = () => {
    const csv = garage.exportServiceLogsCsv(activeVehicle.id);
    triggerTextDownload(
      `driveledger-service-log-${activeVehicle.id}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportBackupJson = () => {
    const json = garage.exportGarageBackupJson();
    triggerTextDownload(
      'driveledger-garage-backup.json',
      json,
      'application/json;charset=utf-8'
    );
  };

  const handleImportBackupFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = garage.importGarageBackupJson(String(reader.result || ''));
      setImportFeedback(result);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Smart Buyer & Owner Tools"
        subtitle="Audit workshop repair quotes, match cars to your true monthly all-in budget, score used listings, decode VINs & recalls offline, and fund upcoming 30k-mile services."
      />

      <Card className="!p-4 sm:!p-6">
        {/* Single-Row Horizontally Scrollable Accessible Tablist */}
        <div
          role="tablist"
          aria-label="Smart Buyer and Owner Tools"
          className="flex items-center overflow-x-auto no-scrollbar border-b border-border/80 dark:border-zinc-800 gap-1"
        >
          {HUB_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`smart-tool-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`smart-tool-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`dl-tab-underline shrink-0 whitespace-nowrap min-h-[44px] px-3 sm:px-4 inline-flex items-center gap-2 font-sans text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  selected
                    ? 'text-[#183D22] dark:text-emerald-400 font-semibold'
                    : 'text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Panels Container (Zero padding/border/background directly on role="tabpanel" for hidden="until-found") */}
        <div ref={panelsContainerRef} id="smart-buyer-tools-panels">
          {/* ================================================================
              PANEL A: WORKSHOP QUOTE CHECKER
             ================================================================ */}
          <div
            role="tabpanel"
            id="smart-tool-panel-quote"
            data-tab-id="quote"
            aria-labelledby="smart-tool-tab-quote"
            {...(currentTab !== 'quote'
              ? { hidden: supportsUntilFound ? 'until-found' : true }
              : {})}
          >
            <div className="pt-5 space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Inputs Column */}
                <div className="lg:col-span-5 space-y-4 rounded-2xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/50 p-4 sm:p-5">
                  <VehicleSelectorBar
                    selectId="quote-vehicle-select"
                    label="Vehicle for Wear-Scaled Estimate"
                    activeVehicleId={activeVehicle.id}
                    customVehicles={garage.customVehicles}
                    onChangeVehicleId={handleSelectVehicle}
                    onOpenCustomModal={() => setCustomModalOpen(true)}
                  />

                  <div>
                    <label
                      htmlFor="quote-service-select"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Repair Procedure
                    </label>
                    <select
                      id="quote-service-select"
                      value={quoteServiceId}
                      onChange={(e) => setQuoteServiceId(e.target.value)}
                      className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
                    >
                      {WORKSHOP_REPAIR_CATALOG.map((proc) => (
                        <option key={proc.id} value={proc.id}>
                          {proc.label} ({proc.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-tier-select"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Workshop Tier
                    </label>
                    <select
                      id="quote-tier-select"
                      value={quoteTier}
                      onChange={(e) => setQuoteTier(e.target.value)}
                      className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
                    >
                      {LABOR_RATE_TIERS.map((tier) => (
                        <option key={tier.id} value={tier.id}>
                          {tier.label} ({formatCurrency(tier.rateUsdPerHr)}/hr)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="quote-total-input"
                        className="font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Quoted Total ({currencySymbol})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setQuotedTotalUsdBase(quoteResult.fairMidpointUsd);
                          setQuotedTotalInput(
                            String(Math.round(convertUsdToRegion(quoteResult.fairMidpointUsd)))
                          );
                        }}
                        className="font-sans text-[11px] font-semibold text-[#183D22] dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Reset to fair midpoint
                      </button>
                    </div>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <span className="mr-1.5 font-mono text-sm font-semibold text-muted dark:text-zinc-400">
                        {currencySymbol}
                      </span>
                      <input
                        id="quote-total-input"
                        type="text"
                        inputMode="numeric"
                        value={quotedTotalInput}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9]/g, '');
                          setQuotedTotalInput(cleaned);
                          if (cleaned !== '') {
                            setQuotedTotalUsdBase(
                              Math.round(convertRegionToUsd(Number(cleaned) || 0))
                            );
                          }
                        }}
                        placeholder="Leave blank to sum Labor + Parts"
                        className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="quote-labor-input"
                        className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Optional Labor ({currencySymbol})
                      </label>
                      <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                        <span className="mr-1 font-mono text-xs text-muted dark:text-zinc-400">
                          {currencySymbol}
                        </span>
                        <input
                          id="quote-labor-input"
                          type="text"
                          inputMode="numeric"
                          value={quotedLaborInput}
                          onChange={(e) =>
                            setQuotedLaborInput(e.target.value.replace(/[^0-9]/g, ''))
                          }
                          placeholder="Auto"
                          className="w-full bg-transparent font-mono text-sm tabular-nums text-ink dark:text-zinc-100 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="quote-parts-input"
                        className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Optional Parts ({currencySymbol})
                      </label>
                      <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                        <span className="mr-1 font-mono text-xs text-muted dark:text-zinc-400">
                          {currencySymbol}
                        </span>
                        <input
                          id="quote-parts-input"
                          type="text"
                          inputMode="numeric"
                          value={quotedPartsInput}
                          onChange={(e) =>
                            setQuotedPartsInput(e.target.value.replace(/[^0-9]/g, ''))
                          }
                          placeholder="Auto"
                          className="w-full bg-transparent font-mono text-sm tabular-nums text-ink dark:text-zinc-100 outline-none"
                        />
                      </div>
                    </div>
                  </div>
                  <p className="font-sans text-[11px] text-muted dark:text-zinc-400">
                    Clear Quoted Total to evaluate the sum of Labor + Parts automatically.
                  </p>
                </div>

                {/* Fairness Verdict Column */}
                <div className="lg:col-span-7 space-y-4">
                  <div
                    className={`rounded-2xl border bg-surface dark:bg-[#121215] p-5 space-y-4 ${quoteVerdictMeta.cardBorder}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-sans text-xs font-semibold ${quoteVerdictMeta.badgeBg}`}
                          >
                            <quoteVerdictMeta.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{quoteResult.verdictLabel}</span>
                          </span>
                          <Pill tone="neutral">{activeVehicle.shortName || activeVehicle.name}</Pill>
                        </div>
                        <h3 className="font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50 pt-1">
                          {quoteResult.service.label}
                        </h3>
                        <p className="font-sans text-xs text-muted dark:text-zinc-400 leading-relaxed">
                          {quoteResult.service.description}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-sans text-[11px] font-medium text-muted dark:text-zinc-400">
                          Potential Savings
                        </div>
                        <div className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#183D22] dark:text-emerald-400">
                          {formatCurrency(quoteResult.potentialSavingsUsd)}
                        </div>
                        <div className="font-mono text-xs tabular-nums text-muted dark:text-zinc-400">
                          {quoteResult.deltaPct >= 0 ? `+${quoteResult.deltaPct}%` : `${quoteResult.deltaPct}%`} vs midpoint
                        </div>
                      </div>
                    </div>

                    {/* Fair Range Visual Bar */}
                    <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 border border-border/70 dark:border-zinc-800 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs font-sans">
                        <span className="font-medium text-muted dark:text-zinc-400">
                          Fair Range Benchmark
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-ink dark:text-zinc-100">
                          {formatCurrency(quoteResult.fairTotalRangeUsd[0])} –{' '}
                          {formatCurrency(quoteResult.fairTotalRangeUsd[1])}
                        </span>
                      </div>
                      <div className="relative h-3 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="absolute inset-y-0 rounded-full bg-[#183D22]/80 dark:bg-emerald-500/70"
                          style={{
                            left: `${fairMinPct}%`,
                            width: `${Math.max(4, fairMaxPct - fairMinPct)}%`,
                          }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-1 bg-amber-500 dark:bg-amber-400 shadow"
                          style={{ left: `calc(${quotedMarkerPct}% - 2px)` }}
                          title={`Your quote: ${formatCurrency(quoteResult.quotedTotalUsd)}`}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-muted dark:text-zinc-400">
                        <span>Quoted: {formatCurrency(quoteResult.quotedTotalUsd)}</span>
                        <span>Midpoint: {formatCurrency(quoteResult.fairMidpointUsd)}</span>
                      </div>
                    </div>

                    {/* Breakdown Metrics */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-border/80 dark:border-zinc-800 p-3">
                        <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                          Fair Labor Range
                        </div>
                        <div className="mt-1 font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50">
                          {formatCurrency(quoteResult.fairLaborRangeUsd[0])} –{' '}
                          {formatCurrency(quoteResult.fairLaborRangeUsd[1])}
                        </div>
                      </div>
                      <div className="rounded-xl border border-border/80 dark:border-zinc-800 p-3">
                        <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                          Fair OE Parts Range
                        </div>
                        <div className="mt-1 font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50">
                          {formatCurrency(quoteResult.fairPartsRangeUsd[0])} –{' '}
                          {formatCurrency(quoteResult.fairPartsRangeUsd[1])}
                        </div>
                      </div>
                      <div className="rounded-xl border border-border/80 dark:border-zinc-800 p-3">
                        <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                          Labor Hours · Wear Scale
                        </div>
                        <div className="mt-1 font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50">
                          {quoteResult.service.laborHoursRange[0]}–{quoteResult.service.laborHoursRange[1]}h ·{' '}
                          {Number(activeVehicle.maintenanceWearFactor || 1).toFixed(2)}x
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3 Mechanic Verification Questions + 1-Click Copy */}
                  <div className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#183D22] dark:text-emerald-400" aria-hidden="true" />
                        <h4 className="font-sans text-sm font-semibold text-ink dark:text-zinc-50">
                          3 Mechanic Verification Questions Before Approving Work
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyQuestions}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-[#F7F7F4] dark:bg-zinc-900 px-3 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 hover:border-[#183D22] dark:hover:border-emerald-500 transition-colors cursor-pointer"
                      >
                        {copiedQuestions ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy Questions</span>
                          </>
                        )}
                      </button>
                    </div>
                    <ol className="space-y-2 list-decimal list-inside font-sans text-xs sm:text-sm text-body dark:text-zinc-300 leading-relaxed">
                      {quoteResult.mechanicQuestions.map((q, idx) => (
                        <li key={idx} className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/60 px-3.5 py-2.5">
                          {q}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ================================================================
              PANEL B: BUDGET & COMMUTE MATCHER
             ================================================================ */}
          <div
            role="tabpanel"
            id="smart-tool-panel-budget"
            data-tab-id="budget"
            aria-labelledby="smart-tool-tab-budget"
            {...(currentTab !== 'budget'
              ? { hidden: supportsUntilFound ? 'until-found' : true }
              : {})}
          >
            <div className="pt-5 space-y-6">
              <div className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/50 p-4 sm:p-5 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="budget-monthly-input"
                        className="font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Monthly All-In Budget ({currencySymbol})
                      </label>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#183D22] dark:text-emerald-400">
                        {formatCurrency(monthlyBudgetUsd)}/mo
                      </span>
                    </div>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <span className="mr-1.5 font-mono text-sm font-semibold text-muted dark:text-zinc-400">
                        {currencySymbol}
                      </span>
                      <input
                        id="budget-monthly-input"
                        type="text"
                        inputMode="numeric"
                        value={budgetInputLocal}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9]/g, '');
                          setBudgetInputLocal(cleaned);
                          const numLocal = Number(cleaned);
                          if (Number.isFinite(numLocal) && numLocal >= 0) {
                            setMonthlyBudgetUsd(Math.round(convertRegionToUsd(numLocal)));
                          }
                        }}
                        className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                    </div>
                    <RangeSlider
                      id="budget-monthly-slider"
                      label="Slide Monthly Budget"
                      value={Math.min(budgetSliderMaxLocal, Math.max(budgetSliderMinLocal, budgetCurrentLocal))}
                      min={budgetSliderMinLocal}
                      max={budgetSliderMaxLocal}
                      step={10}
                      display={`${currencySymbol}${budgetCurrentLocal.toLocaleString('en-US')}`}
                      onChange={(valLocal) => {
                        setBudgetInputLocal(String(valLocal));
                        setMonthlyBudgetUsd(Math.round(convertRegionToUsd(valLocal)));
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="budget-annual-distance-input"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Annual Distance ({distanceUnit})
                    </label>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <input
                        id="budget-annual-distance-input"
                        type="text"
                        inputMode="numeric"
                        value={annualDistanceLocal}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9]/g, '');
                          setAnnualDistanceLocal(cleaned);
                          const numLocal = Number(cleaned);
                          if (Number.isFinite(numLocal) && numLocal >= 0) {
                            setAnnualDistanceMiles(Math.round(convertRegionToMiles(numLocal)));
                          }
                        }}
                        className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                      <span className="ml-2 shrink-0 font-sans text-xs text-muted dark:text-zinc-400">
                        {distanceUnit}/yr
                      </span>
                    </div>
                  </div>

                  <RangeSlider
                    id="budget-urban-share-slider"
                    label="Urban Driving Share %"
                    value={urbanSharePct}
                    min={0}
                    max={100}
                    step={5}
                    display={`${urbanSharePct}%`}
                    minLabel="0% Highway"
                    maxLabel="100% City"
                    onChange={(val) => setUrbanSharePct(val)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor="budget-max-price-input"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Max Purchase Price ({currencySymbol})
                    </label>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <span className="mr-1.5 font-mono text-sm text-muted dark:text-zinc-400">
                        {currencySymbol}
                      </span>
                      <input
                        id="budget-max-price-input"
                        type="text"
                        inputMode="numeric"
                        value={maxPriceLocal}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9]/g, '');
                          setMaxPriceLocal(cleaned);
                          const numLocal = Number(cleaned);
                          if (Number.isFinite(numLocal) && numLocal >= 0) {
                            setMaxPriceUsd(Math.round(convertRegionToUsd(numLocal)));
                          }
                        }}
                        className="w-full bg-transparent font-mono text-sm tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="budget-body-filter"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Body Style Filter
                    </label>
                    <select
                      id="budget-body-filter"
                      value={budgetBodyType}
                      onChange={(e) => setBudgetBodyType(e.target.value)}
                      className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100"
                    >
                      <option value="all">All Body Styles</option>
                      <option value="sedan">Sedan</option>
                      <option value="hatchback">Hatchback</option>
                      <option value="suv">SUV</option>
                      <option value="wagon">Wagon</option>
                      <option value="truck">Truck</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="budget-powertrain-filter"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Powertrain Filter
                    </label>
                    <select
                      id="budget-powertrain-filter"
                      value={budgetPowertrain}
                      onChange={(e) => setBudgetPowertrain(e.target.value)}
                      className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100"
                    >
                      <option value="all">All Powertrains</option>
                      <option value="ev">Pure Electric (EV)</option>
                      <option value="hybrid">All Hybrids (HEV + PHEV)</option>
                      <option value="hev">Self-Charging Hybrid (HEV)</option>
                      <option value="phev">Plug-In Hybrid (PHEV)</option>
                      <option value="petrol">ICE Petrol</option>
                      <option value="diesel">ICE Diesel</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="budget-finance-filter"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Acquisition Mode
                    </label>
                    <select
                      id="budget-finance-filter"
                      value={budgetFinanceType}
                      onChange={(e) => setBudgetFinanceType(e.target.value)}
                      className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100"
                    >
                      <option value="loan">Auto Loan</option>
                      <option value="cash">Cash Purchase</option>
                      <option value="lease">Lease</option>
                    </select>
                  </div>
                </div>

                {urbanSharePct >= 65 && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 text-xs font-sans text-amber-900 dark:text-amber-200"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                    <div>
                      <strong className="font-semibold">
                        High Urban DPF Soot Risk ({urbanSharePct}% city driving):
                      </strong>{' '}
                      Diesel powertrains cannot reliably complete active DPF regeneration on short urban commutes and receive a -22 suitability penalty with a DPF warning badge.
                    </div>
                  </div>
                )}
              </div>

              {/* Ranked Candidate Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-sans text-xs sm:text-sm text-body dark:text-zinc-300">
                  Showing top <strong className="font-mono tabular-nums">{budgetMatchResult.candidates.length}</strong> ranked matches (
                  <strong className="font-mono tabular-nums text-[#183D22] dark:text-emerald-400">
                    {budgetMatchResult.strictMatchesCount}
                  </strong>{' '}
                  strictly within {formatCurrency(monthlyBudgetUsd)}/mo all-in).
                </p>
              </div>

              {budgetMatchResult.candidates.length === 0 ? (
                <div className="rounded-2xl border border-border/80 dark:border-zinc-800 p-6 text-center font-sans text-sm text-muted dark:text-zinc-400">
                  No vehicles match the selected filters. Raise the Max Purchase Price or widen the Body Style / Powertrain filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {budgetMatchResult.candidates.map((candidate, index) => (
                    <article
                      key={candidate.preset.id}
                      className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-4 sm:p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="font-mono text-[11px] font-bold text-[#183D22] dark:text-emerald-400">
                                #{index + 1}
                              </span>
                              <Pill tone="neutral">{formatPowertrainBadge(candidate.preset)}</Pill>
                              {candidate.withinBudget ? (
                                <Pill tone="good">Within Budget</Pill>
                              ) : (
                                <Pill tone="warn">
                                  +{formatCurrency(Math.abs(candidate.budgetDeltaUsd))}/mo over
                                </Pill>
                              )}
                              {candidate.dpfUrbanWarning && (
                                <Pill tone="risk">DPF Urban Warning</Pill>
                              )}
                            </div>
                            <h3 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50 truncate">
                              {candidate.preset.shortName || candidate.preset.name}
                            </h3>
                            <p className="font-mono text-xs tabular-nums text-muted dark:text-zinc-400">
                              Benchmark Price: {formatCurrency(candidate.purchasePriceUsd)} · Reliability{' '}
                              {candidate.reliabilityScore}/100 · Fit {candidate.suitabilityScore}/100
                            </p>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="font-mono text-lg font-bold tabular-nums text-[#183D22] dark:text-emerald-400">
                              {formatCurrency(candidate.monthlyAllInUsd)}
                            </div>
                            <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                              per month all-in
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-2.5 text-center">
                          <div>
                            <div className="font-sans text-[10px] text-muted dark:text-zinc-400">
                              Fuel / Energy
                            </div>
                            <div className="font-mono text-xs font-semibold tabular-nums text-ink dark:text-zinc-100">
                              {formatCurrency(candidate.monthlyFuelUsd)}/mo
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10px] text-muted dark:text-zinc-400">
                              Maintenance
                            </div>
                            <div className="font-mono text-xs font-semibold tabular-nums text-ink dark:text-zinc-100">
                              {formatCurrency(candidate.monthlyMaintenanceUsd)}/mo
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10px] text-muted dark:text-zinc-400">
                              Depreciation
                            </div>
                            <div className="font-mono text-xs font-semibold tabular-nums text-ink dark:text-zinc-100">
                              {formatCurrency(candidate.monthlyDepreciationUsd)}/mo
                            </div>
                          </div>
                        </div>

                        <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
                          {candidate.fitReason}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/70 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectVehicle(candidate.preset.id);
                            onNavigateToTco?.(candidate.preset.id);
                          }}
                          className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-700 dark:hover:bg-emerald-600 px-3 py-2 font-sans text-xs font-semibold text-white transition-colors cursor-pointer"
                        >
                          <span>Inspect 5-Yr TCO</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectVehicle(candidate.preset.id);
                            onNavigateToCompare?.(candidate.preset.id);
                          }}
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-xs font-semibold text-ink dark:text-zinc-100 hover:border-[#183D22] dark:hover:border-emerald-500 transition-colors cursor-pointer"
                        >
                          <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Compare</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ================================================================
              PANEL C: LISTING DEAL SCORE
             ================================================================ */}
          <div
            role="tabpanel"
            id="smart-tool-panel-deal"
            data-tab-id="deal"
            aria-labelledby="smart-tool-tab-deal"
            {...(currentTab !== 'deal'
              ? { hidden: supportsUntilFound ? 'until-found' : true }
              : {})}
          >
            <div className="pt-5 space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Listing Inputs & Checkboxes */}
                <div className="lg:col-span-7 space-y-4 rounded-2xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/50 p-4 sm:p-5">
                  <VehicleSelectorBar
                    selectId="deal-vehicle-select"
                    label="Target Vehicle Model"
                    activeVehicleId={activeVehicle.id}
                    customVehicles={garage.customVehicles}
                    onChangeVehicleId={handleSelectVehicle}
                    onOpenCustomModal={() => setCustomModalOpen(true)}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="deal-asking-price-input"
                        className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Seller Asking Price ({currencySymbol})
                      </label>
                      <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                        <span className="mr-1.5 font-mono text-sm font-semibold text-muted dark:text-zinc-400">
                          {currencySymbol}
                        </span>
                        <input
                          id="deal-asking-price-input"
                          type="text"
                          inputMode="numeric"
                          value={dealAskingPriceLocal}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9]/g, '');
                            setDealAskingPriceLocal(cleaned);
                            if (cleaned !== '') {
                              garage.updateVehicleOverrides(activeVehicle.id, {
                                purchasePriceUsd: Math.round(
                                  convertRegionToUsd(Number(cleaned) || 0)
                                ),
                              });
                            }
                          }}
                          className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="deal-odometer-input"
                        className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Listing Odometer ({distanceUnit})
                      </label>
                      <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                        <input
                          id="deal-odometer-input"
                          type="text"
                          inputMode="numeric"
                          value={dealOdometerLocal}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9]/g, '');
                            setDealOdometerLocal(cleaned);
                            if (cleaned !== '') {
                              garage.updateVehicleOverrides(activeVehicle.id, {
                                odometerMiles: Math.round(
                                  convertRegionToMiles(Number(cleaned) || 0)
                                ),
                              });
                            }
                          }}
                          className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                        />
                        <span className="ml-2 shrink-0 font-sans text-xs text-muted dark:text-zinc-400">
                          {distanceUnit}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="deal-listing-textarea"
                        className="font-sans text-xs font-medium text-muted dark:text-zinc-400"
                      >
                        Paste Seller Listing Description (Auto-Detects Claims & Red Flags)
                      </label>
                      {listingText && (
                        <button
                          type="button"
                          onClick={() => setListingText('')}
                          className="font-sans text-[11px] font-medium text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                        >
                          Clear text
                        </button>
                      )}
                    </div>
                    <textarea
                      id="deal-listing-textarea"
                      rows={3}
                      value={listingText}
                      onChange={(e) => setListingText(e.target.value)}
                      placeholder="Paste ad copy here (e.g., '1 owner, timing belt & water pump done, DSG service at 60k, quick sale as-is')..."
                      className="w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 p-3 font-sans text-xs sm:text-sm text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  {/* Interactive Claim Checkboxes */}
                  <div className="space-y-2">
                    <div className="font-sans text-xs font-semibold text-ink dark:text-zinc-200">
                      Seller Maintenance & Ownership Claims
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SELLER_CLAIM_OPTIONS.map((opt) => {
                        const autoMatched = parsedListingSignals.claimedServices.includes(opt.id);
                        const checked = selectedClaims.includes(opt.id) || autoMatched;
                        return (
                          <label
                            key={opt.id}
                            htmlFor={`deal-claim-${opt.id}`}
                            className="flex items-start gap-2 rounded-xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-zinc-900 px-3 py-2 text-xs font-sans text-body dark:text-zinc-300 cursor-pointer hover:border-[#183D22]/40"
                          >
                            <input
                              id={`deal-claim-${opt.id}`}
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleClaimOption(opt.id)}
                              className="mt-0.5 h-4 w-4 rounded border-border-strong text-[#183D22] focus:ring-[#183D22]"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="font-medium text-ink dark:text-zinc-100">
                                {opt.label}
                              </span>
                              <span className="ml-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                                +{formatCurrency(opt.creditUsd)}
                              </span>
                              {autoMatched && (
                                <span className="ml-1.5 inline-block rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  Detected
                                </span>
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Red-Flag Checkboxes */}
                  <div className="space-y-2">
                    <div className="font-sans text-xs font-semibold text-rose-800 dark:text-rose-300">
                      Listing Risk Signals & Red Flags
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {LISTING_RED_FLAG_OPTIONS.map((opt) => {
                        const autoMatched = parsedListingSignals.redFlags.includes(opt.id);
                        const checked = selectedRedFlags.includes(opt.id) || autoMatched;
                        return (
                          <label
                            key={opt.id}
                            htmlFor={`deal-flag-${opt.id}`}
                            className="flex items-start gap-2 rounded-xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-zinc-900 px-3 py-2 text-xs font-sans text-body dark:text-zinc-300 cursor-pointer hover:border-rose-400/60"
                          >
                            <input
                              id={`deal-flag-${opt.id}`}
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRedFlagOption(opt.id)}
                              className="mt-0.5 h-4 w-4 rounded border-border-strong text-rose-600 focus:ring-rose-600"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="font-medium text-ink dark:text-zinc-100">
                                {opt.label}
                              </span>
                              <span className="ml-1.5 font-mono text-[11px] text-rose-700 dark:text-rose-400">
                                -{formatCurrency(opt.penaltyUsd)}
                              </span>
                              {autoMatched && (
                                <span className="ml-1.5 inline-block rounded bg-rose-50 dark:bg-rose-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                  Detected
                                </span>
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Deal Score Output Column */}
                <div className="lg:col-span-5 space-y-4">
                  <div
                    className={`rounded-2xl border bg-surface dark:bg-[#121215] p-5 space-y-4 ${dealTierMeta.borderClass}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <Pill tone={dealTierMeta.tone}>{dealTierMeta.label}</Pill>
                        <div className="mt-2 font-sans text-xs text-muted dark:text-zinc-400">
                          Negotiation Deal Score
                        </div>
                      </div>
                      <div className="text-right">
                        <span
                          className={`font-mono text-3xl sm:text-4xl font-bold tabular-nums ${dealTierMeta.accentClass}`}
                        >
                          {dealEvaluation.dealScore}
                        </span>
                        <span className="font-mono text-sm text-muted dark:text-zinc-400">
                          /100
                        </span>
                      </div>
                    </div>

                    <p className="font-sans text-xs sm:text-sm text-body dark:text-zinc-300 leading-relaxed">
                      {dealEvaluation.summaryVerdict}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-2.5">
                      <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3">
                        <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                          Fair Market
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50">
                          {formatCurrency(dealEvaluation.fairMarketUsd)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40 p-3">
                        <div className="font-sans text-[11px] text-emerald-800 dark:text-emerald-300">
                          Adjusted Target Offer
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-900 dark:text-emerald-200">
                          {formatCurrency(dealEvaluation.adjustedTargetOfferUsd)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/40 p-3">
                        <div className="font-sans text-[11px] text-rose-800 dark:text-rose-300">
                          Walk-Away Ceiling
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-900 dark:text-rose-200">
                          {formatCurrency(dealEvaluation.walkAwayCeilingUsd)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs font-mono tabular-nums pt-2 border-t border-border/70 dark:border-zinc-800">
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Verified Claims Credit: +{formatCurrency(dealEvaluation.verifiedCreditUsd)}
                      </span>
                      <span className="text-rose-700 dark:text-rose-400">
                        Risk Penalty: -{formatCurrency(dealEvaluation.riskPenaltyUsd)}
                      </span>
                    </div>
                  </div>

                  {/* Required Proof Invoices Checklist */}
                  <div className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-sans text-sm font-semibold text-ink dark:text-zinc-50">
                        Required Proof Invoices Checklist
                      </h4>
                      {onNavigateToChecklist && (
                        <button
                          type="button"
                          onClick={() => onNavigateToChecklist(activeVehicle.id)}
                          className="font-sans text-xs font-semibold text-[#183D22] dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Full PPI Checklist →
                        </button>
                      )}
                    </div>
                    <ul className="space-y-2">
                      {dealEvaluation.requiredProofDocs.map((doc, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/60 px-3 py-2 font-sans text-xs text-body dark:text-zinc-300"
                        >
                          <CheckSquare
                            className="w-4 h-4 shrink-0 mt-0.5 text-[#183D22] dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>{doc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ================================================================
              PANEL D: FREE VIN & RECALL LOOKUP
             ================================================================ */}
          <div
            role="tabpanel"
            id="smart-tool-panel-vin"
            data-tab-id="vin"
            aria-labelledby="smart-tool-tab-vin"
            {...(currentTab !== 'vin'
              ? { hidden: supportsUntilFound ? 'until-found' : true }
              : {})}
          >
            <div className="pt-5 space-y-5">
              <div className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/50 p-4 sm:p-5 space-y-4">
                <search>
                  <form onSubmit={handleVinFormSubmit} className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                      <div className="flex-1 min-w-0">
                        <label
                          htmlFor="vin-lookup-input"
                          className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                        >
                          17-Character Vehicle Identification Number (VIN)
                        </label>
                        <input
                          id="vin-lookup-input"
                          type="text"
                          value={vinInput}
                          onChange={(e) =>
                            setVinInput(
                              e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17)
                            )
                          }
                          autoCorrect="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          maxLength={17}
                          placeholder="e.g., 1HGCM82633A004352"
                          className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3.5 py-2 font-mono text-sm sm:text-base font-semibold tracking-wider text-ink dark:text-zinc-100 uppercase focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={!offlineVinDecode.isValidFormat || nhtsaState.loading}
                        className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2 font-sans text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
                      >
                        <Search className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {nhtsaState.loading ? 'Checking NHTSA...' : 'Check Live NHTSA Recalls'}
                        </span>
                      </button>
                    </div>
                  </form>
                </search>

                {/* 4 Quick Sample VIN Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-sans text-xs font-medium text-muted dark:text-zinc-400">
                    Sample VINs:
                  </span>
                  {SAMPLE_VINS.map((sample) => (
                    <button
                      key={sample.vin}
                      type="button"
                      onClick={() => setVinInput(sample.vin)}
                      className="min-h-[34px] rounded-lg border border-border-strong bg-surface dark:bg-zinc-900 px-2.5 py-1 font-sans text-xs font-medium text-ink dark:text-zinc-200 hover:border-[#183D22] dark:hover:border-emerald-500 transition-colors cursor-pointer"
                    >
                      <span className="font-semibold">{sample.label}</span>{' '}
                      <span className="font-mono text-[11px] text-muted dark:text-zinc-400">
                        {sample.vin.slice(0, 6)}...
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Instant Offline ISO-3779 Decode + Matched Preset */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50">
                      Instant Offline ISO-3779 Decode
                    </h3>
                    {offlineVinDecode.isValidFormat ? (
                      offlineVinDecode.isCheckDigitValid ? (
                        <Pill tone="good">Check Digit Valid</Pill>
                      ) : (
                        <Pill tone="warn">Check Digit Mismatch</Pill>
                      )
                    ) : (
                      <Pill tone="risk">Invalid Format</Pill>
                    )}
                  </div>

                  {offlineVinDecode.validationErrors.length > 0 && (
                    <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/50 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-xs font-sans text-amber-900 dark:text-amber-200 space-y-1">
                      {offlineVinDecode.validationErrors.map((err, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{err}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3">
                      <dt className="font-sans text-muted dark:text-zinc-400">Manufacturer</dt>
                      <dd className="mt-1 font-sans font-semibold text-ink dark:text-zinc-100">
                        {activeNhtsaResult?.brand || offlineVinDecode.brand || 'Unrecognized WMI'}
                        {offlineVinDecode.manufacturer ? ` (${offlineVinDecode.manufacturer})` : ''}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3">
                      <dt className="font-sans text-muted dark:text-zinc-400">Country / Region</dt>
                      <dd className="mt-1 font-sans font-semibold text-ink dark:text-zinc-100">
                        {activeNhtsaResult?.country || offlineVinDecode.country || offlineVinDecode.plantRegion}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3">
                      <dt className="font-sans text-muted dark:text-zinc-400">Model Year</dt>
                      <dd className="mt-1 font-mono font-bold tabular-nums text-ink dark:text-zinc-100">
                        {activeNhtsaResult?.modelYear || offlineVinDecode.modelYear || '—'}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3">
                      <dt className="font-sans text-muted dark:text-zinc-400">Check Digit Integrity</dt>
                      <dd className="mt-1 font-mono font-semibold text-ink dark:text-zinc-100">
                        {offlineVinDecode.isValidFormat
                          ? offlineVinDecode.isCheckDigitValid
                            ? `Verified ('${offlineVinDecode.expectedCheckDigit}')`
                            : `Expected '${offlineVinDecode.expectedCheckDigit}' at pos 9`
                          : 'Awaiting 17 valid chars'}
                      </dd>
                    </div>
                  </dl>

                  {activeNhtsaResult && (
                    <div className="rounded-xl border border-border/80 dark:border-zinc-800 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-xs font-semibold text-ink dark:text-zinc-100">
                          Live NHTSA vPIC & Safety Recalls
                        </span>
                        <Pill tone={activeNhtsaResult.onlineFetched ? 'good' : 'neutral'}>
                          {activeNhtsaResult.onlineFetched ? 'Live NHTSA Data' : 'Offline Fallback'}
                        </Pill>
                      </div>
                      {activeNhtsaResult.error && (
                        <p className="font-sans text-xs text-muted dark:text-zinc-400">
                          {activeNhtsaResult.error}
                        </p>
                      )}
                      {activeNhtsaResult.nhtsaData && (
                        <p className="font-sans text-xs text-body dark:text-zinc-300">
                          {activeNhtsaResult.nhtsaData.modelYear}{' '}
                          {activeNhtsaResult.nhtsaData.make} {activeNhtsaResult.nhtsaData.model || ''}{' '}
                          {activeNhtsaResult.nhtsaData.displacementL
                            ? `· ${activeNhtsaResult.nhtsaData.displacementL}L`
                            : ''}{' '}
                          {activeNhtsaResult.nhtsaData.fuelTypePrimary || ''}
                        </p>
                      )}
                      {activeNhtsaResult.onlineFetched && (
                        <div className="pt-1">
                          {activeNhtsaResult.recalls.length === 0 ? (
                            <p className="font-sans text-xs text-emerald-700 dark:text-emerald-400">
                              0 open NHTSA safety recall campaigns returned for this model year.
                            </p>
                          ) : (
                            <ul className="space-y-2 max-h-48 overflow-y-auto">
                              {activeNhtsaResult.recalls.map((rec, idx) => (
                                <li
                                  key={idx}
                                  className="rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/40 p-2.5 text-xs font-sans"
                                >
                                  <div className="font-semibold text-rose-900 dark:text-rose-200">
                                    #{rec.campaignNumber} · {rec.component}
                                  </div>
                                  {rec.summary && (
                                    <p className="mt-1 text-body dark:text-zinc-300 line-clamp-3">
                                      {rec.summary}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Matched Catalog Preset Card */}
                <div className="lg:col-span-6 rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 space-y-4">
                  <h3 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50">
                    Matched DriveLedger Telemetry Profile
                  </h3>

                  {resolvedBestPreset ? (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-[#183D22]/25 dark:border-emerald-800/50 bg-[#F7F7F4] dark:bg-emerald-950/20 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50">
                            {resolvedBestPreset.name}
                          </span>
                          <Pill tone="good">{resolvedBestPreset.fuelType}</Pill>
                        </div>
                        <p className="font-mono text-xs tabular-nums text-muted dark:text-zinc-400">
                          {resolvedBestPreset.year} · {resolvedBestPreset.powerHp} HP · Benchmark{' '}
                          {formatCurrency(resolvedBestPreset.purchasePriceUsd)}
                        </p>
                        {resolvedBestPreset.knownRiskNotes && (
                          <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
                            {resolvedBestPreset.knownRiskNotes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectVehicle(resolvedBestPreset.id);
                            onNavigateToTco?.(resolvedBestPreset.id);
                          }}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 font-sans text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
                        >
                          <span>Load Vehicle into Calculators</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                        {onNavigateToObd && resolvedBestPreset.commonObdCodes?.[0] && (
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectVehicle(resolvedBestPreset.id);
                              onNavigateToObd(resolvedBestPreset.commonObdCodes[0]);
                            }}
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3.5 py-2 font-sans text-xs font-semibold text-ink dark:text-zinc-100 hover:border-[#183D22] transition-colors cursor-pointer"
                          >
                            <span>Inspect {resolvedBestPreset.commonObdCodes[0]}</span>
                          </button>
                        )}
                      </div>

                      {resolvedMatchedPresets.length > 1 && (
                        <div className="space-y-1.5 pt-2 border-t border-border/70 dark:border-zinc-800">
                          <div className="font-sans text-xs font-medium text-muted dark:text-zinc-400">
                            Other {resolvedBestPreset.brand} Catalog Matches:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {resolvedMatchedPresets.slice(1, 5).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  handleSelectVehicle(m.id);
                                  onNavigateToTco?.(m.id);
                                }}
                                className="min-h-[34px] rounded-lg border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900 px-2.5 py-1 font-sans text-xs text-ink dark:text-zinc-200 hover:border-[#183D22] cursor-pointer"
                              >
                                {m.shortName || m.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="font-sans text-xs sm:text-sm text-muted dark:text-zinc-400">
                      Enter a valid 17-character VIN to match the manufacturer against the DriveLedger vehicle telemetry database.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ================================================================
              PANEL E: DIGITAL SERVICE LOG & SINKING FUND
             ================================================================ */}
          <div
            role="tabpanel"
            id="smart-tool-panel-servicelog"
            data-tab-id="servicelog"
            aria-labelledby="smart-tool-tab-servicelog"
            {...(currentTab !== 'servicelog'
              ? { hidden: supportsUntilFound ? 'until-found' : true }
              : {})}
          >
            <div className="pt-5 space-y-6">
              <div className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/50 p-4 sm:p-5 space-y-4">
                <VehicleSelectorBar
                  selectId="servicelog-vehicle-select"
                  label="Service Ledger Vehicle"
                  activeVehicleId={activeVehicle.id}
                  customVehicles={garage.customVehicles}
                  onChangeVehicleId={handleSelectVehicle}
                  onOpenCustomModal={() => setCustomModalOpen(true)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="servicelog-sinking-odo"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Current Odometer ({distanceUnit})
                    </label>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <input
                        id="servicelog-sinking-odo"
                        type="text"
                        inputMode="numeric"
                        value={logOdoLocal}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9]/g, '');
                          setLogOdoLocal(cleaned);
                          if (cleaned !== '') {
                            garage.updateVehicleOverrides(activeVehicle.id, {
                              odometerMiles: Math.round(
                                convertRegionToMiles(Number(cleaned) || 0)
                              ),
                            });
                          }
                        }}
                        className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                      <span className="ml-2 font-sans text-xs text-muted dark:text-zinc-400">
                        {distanceUnit}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="servicelog-sinking-annual"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Annual Driving ({distanceUnit}/yr)
                    </label>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <input
                        id="servicelog-sinking-annual"
                        type="text"
                        inputMode="numeric"
                        value={sinkingAnnualLocal}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9]/g, '');
                          setSinkingAnnualLocal(cleaned);
                          if (cleaned !== '') {
                            garage.updateVehicleOverrides(activeVehicle.id, {
                              annualDistanceMiles: Math.round(
                                convertRegionToMiles(Number(cleaned) || 0)
                              ),
                            });
                          }
                        }}
                        className="w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                      <span className="ml-2 font-sans text-xs text-muted dark:text-zinc-400">
                        {distanceUnit}/yr
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Next Major Expense Countdown & Monthly Sinking Fund Card */}
              <div className="rounded-2xl border border-[#183D22]/25 dark:border-emerald-800/50 bg-surface dark:bg-[#121215] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Pill tone="good">30,000-Mile Sinking Fund Forecast</Pill>
                    <h3 className="mt-2 font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50">
                      Next Major Expense Countdown & Monthly Reserve
                    </h3>
                  </div>
                  <div className="text-right">
                    <div className="font-sans text-xs text-muted dark:text-zinc-400">
                      Recommended Monthly Reserve
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#183D22] dark:text-emerald-400">
                      {formatCurrency(sinkingForecast.recommendedMonthlySinkingFundUsd)}
                      <span className="text-sm font-normal text-muted dark:text-zinc-400">/mo</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3.5">
                    <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                      Next Milestone Countdown
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50">
                      {sinkingForecast.nextMilestone
                        ? `${formatDistance(sinkingForecast.milesRemaining)} · ~${sinkingForecast.monthsRemaining} mo`
                        : 'All upcoming cleared'}
                    </div>
                    {sinkingForecast.nextMilestone && (
                      <div className="mt-0.5 font-sans text-[11px] text-muted dark:text-zinc-400 truncate">
                        {sinkingForecast.nextMilestone.title}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3.5">
                    <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                      30k-Mile Upcoming Forecast
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50">
                      {formatCurrency(sinkingForecast.totalUpcomingCostUsd)}
                    </div>
                    <div className="mt-0.5 font-sans text-[11px] text-muted dark:text-zinc-400">
                      {sinkingForecast.upcomingMilestones.length} milestone checkpoint(s)
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/70 p-3.5">
                    <div className="font-sans text-[11px] text-muted dark:text-zinc-400">
                      Total Logged Spend
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50">
                      {formatCurrency(sinkingForecast.totalLoggedSpendUsd)}
                    </div>
                    <div className="mt-0.5 font-sans text-[11px] text-muted dark:text-zinc-400">
                      {activeServiceLogs.length} recorded invoice(s)
                    </div>
                  </div>
                </div>

                {sinkingForecast.upcomingMilestones.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {sinkingForecast.upcomingMilestones.slice(0, 4).map((ms) => (
                      <div
                        key={ms.miles}
                        className="rounded-xl border border-border/80 dark:border-zinc-800 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-sans text-xs font-semibold text-ink dark:text-zinc-100 truncate">
                            {ms.title}
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-muted dark:text-zinc-400">
                            At {formatDistance(ms.miles)} ({formatDistance(ms.milesRemaining)} left)
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono text-xs font-bold tabular-nums text-[#183D22] dark:text-emerald-400">
                          {formatCurrency(ms.estimatedCostUsd)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cloud Garage Sync, MOT/Insurance Deadlines, .ics Export & Public Seller Dossier */}
              <CloudGarageRemindersPanel
                activeVehicle={activeVehicle}
                odometerMiles={Math.round(convertRegionToMiles(Number(logOdoLocal) || 0))}
                sinkingForecast={sinkingForecast}
                activeServiceLogs={activeServiceLogs}
                onOpenSellerDossierPath={onNavigateToSellerDossier}
              />

              {/* Add Service Log Entry Form */}
              <form
                onSubmit={handleAddServiceLog}
                className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50">
                    Log Completed Maintenance or Repair
                  </h3>
                  {onNavigateToRisk && (
                    <button
                      type="button"
                      onClick={() => onNavigateToRisk(activeVehicle.id)}
                      className="font-sans text-xs font-semibold text-[#183D22] dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Open Risk Matrix →
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label
                      htmlFor="servicelog-date"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Service Date
                    </label>
                    <input
                      id="servicelog-date"
                      type="date"
                      value={logDate}
                      onChange={(e) => setLogDate(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-mono text-xs sm:text-sm text-ink dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="servicelog-category"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Category
                    </label>
                    <select
                      id="servicelog-category"
                      value={logCategory}
                      onChange={(e) => setLogCategory(e.target.value)}
                      className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-xs sm:text-sm font-medium text-ink dark:text-zinc-100"
                    >
                      {SERVICE_LOG_CATEGORIES.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label
                      htmlFor="servicelog-title"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Service / Invoice Title
                    </label>
                    <input
                      id="servicelog-title"
                      type="text"
                      value={logTitle}
                      onChange={(e) => setLogTitle(e.target.value)}
                      placeholder="e.g., DSG Fluid & Filter Service"
                      required
                      className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm text-ink dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="servicelog-cost"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Invoice Cost ({currencySymbol})
                    </label>
                    <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
                      <span className="mr-1 font-mono text-xs text-muted dark:text-zinc-400">
                        {currencySymbol}
                      </span>
                      <input
                        id="servicelog-cost"
                        type="text"
                        inputMode="decimal"
                        value={logCostLocal}
                        onChange={(e) =>
                          setLogCostLocal(e.target.value.replace(/[^0-9.]/g, ''))
                        }
                        placeholder="0"
                        className="w-full bg-transparent font-mono text-sm tabular-nums text-ink dark:text-zinc-100 outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="servicelog-notes"
                      className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
                    >
                      Workshop & Part Notes (Optional)
                    </label>
                    <input
                      id="servicelog-notes"
                      type="text"
                      value={logNotes}
                      onChange={(e) => setLogNotes(e.target.value)}
                      placeholder="e.g., OEM Pentosin fluid, invoice #4821"
                      className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm text-ink dark:text-zinc-100"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-700 dark:hover:bg-emerald-600 px-5 py-2 font-sans text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add Service Entry</span>
                  </button>
                </div>
              </form>

              {/* Service Log Table & Backup Controls */}
              <div className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50">
                    Recorded Service History ({activeServiceLogs.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-[#F7F7F4] dark:bg-zinc-900 px-3 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 hover:border-[#183D22] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportBackupJson}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-[#F7F7F4] dark:bg-zinc-900 px-3 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 hover:border-[#183D22] cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Backup JSON</span>
                    </button>
                    <label
                      htmlFor="servicelog-import-json"
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-[#F7F7F4] dark:bg-zinc-900 px-3 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 hover:border-[#183D22] cursor-pointer"
                    >
                      <span>Import JSON</span>
                      <input
                        id="servicelog-import-json"
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportBackupFile}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {importFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-sans ${
                      importFeedback.ok
                        ? 'border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                        : 'border-rose-200 dark:border-rose-800/50 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {importFeedback.ok
                      ? `Imported garage backup (${importFeedback.savedVehiclesCount} saved, ${importFeedback.customVehiclesCount} custom vehicle(s)).`
                      : importFeedback.error}
                  </div>
                )}

                {activeServiceLogs.length === 0 ? (
                  <p className="rounded-xl bg-[#F7F7F4] dark:bg-zinc-900/60 p-4 text-center font-sans text-xs sm:text-sm text-muted dark:text-zinc-400">
                    No service log entries recorded yet for {activeVehicle.shortName || activeVehicle.name}. Add your first invoice above.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm font-sans">
                      <thead>
                        <tr className="border-b border-border/80 dark:border-zinc-800 text-xs text-muted dark:text-zinc-400">
                          <th className="py-2 pr-3 font-medium">Date</th>
                          <th className="py-2 pr-3 font-medium">Odometer</th>
                          <th className="py-2 pr-3 font-medium">Service</th>
                          <th className="py-2 pr-3 font-medium text-right">Cost</th>
                          <th className="py-2 pl-2 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 dark:divide-zinc-800/70">
                        {activeServiceLogs.map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs tabular-nums text-muted dark:text-zinc-400 whitespace-nowrap">
                              {entry.date}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-xs tabular-nums text-ink dark:text-zinc-200 whitespace-nowrap">
                              {formatDistance(entry.odometerMiles)}
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium text-ink dark:text-zinc-100">
                                {entry.title}
                              </div>
                              {entry.notes && (
                                <div className="text-[11px] text-muted dark:text-zinc-400">
                                  {entry.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono font-semibold tabular-nums text-ink dark:text-zinc-100 whitespace-nowrap">
                              {formatCurrency(entry.costUsd)}
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <button
                                type="button"
                                aria-label={`Remove service entry ${entry.title}`}
                                onClick={() =>
                                  garage.removeServiceLogEntry(activeVehicle.id, entry.id)
                                }
                                className="inline-flex items-center justify-center rounded-lg p-1.5 text-muted hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <X className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <CustomVehicleModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onCreated={handleCustomVehicleCreated}
      />
    </div>
  );
}
