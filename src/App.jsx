import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { UnitProvider, useUnits } from './context/UnitContext';
import { GarageProvider, useGarage, resolveVehiclePreset } from './context/GarageContext';
import Navbar, { WORKSPACE_TABS } from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import ScrollToTop from './components/common/ScrollToTop';
import CommandPaletteDialog from './components/common/CommandPaletteDialog';
import HomePage from './pages/HomePage';
import DynamicSeoHead from './components/seo/DynamicSeoHead';
import LegalModal from './components/legal/LegalModal';
import { openPrivacySettings } from './components/legal/CookieConsentBanner';
import {
  resolveLegalPolicyKey,
  WORKSPACE_LEGAL_NOTICE_LINE,
} from './data/legalPolicies';
import { VEHICLE_PRESETS, getPresetById } from './data/vehiclePresets';
import { OBD_CODES } from './data/obdCodes';
import { GUIDES_DATA } from './data/guidesData';
import {
  parseCompareMatchupPath,
  parseRiskMileagePath,
  isObdCompatibleWithVehicle,
} from './data/seoMatrixData';
import { parseBrandHubPath, getBrandBySlug } from './data/brandDirectory';
import {
  stripRegionPrefix,
  buildRegionalPath,
  isGlobalNonRegionalPath,
} from './data/regionalMarkets';

// Eagerly import primary calculators & editorial pages so crawlers and reviewers never hit a Suspense loading flash
import TcoCalculator from './components/calculators/TcoCalculator';
import MaintenanceRiskMatrix from './components/calculators/MaintenanceRiskMatrix';
import ObdEstimator from './components/calculators/ObdEstimator';
import TechnicalMethodologyGuide from './components/seo/TechnicalMethodologyGuide';
import VehicleComparator from './components/calculators/VehicleComparator';
import PreInspectionChecklist from './components/home/PreInspectionChecklist';
import SmartBuyerToolsHub from './components/calculators/SmartBuyerToolsHub';
import CarFinderQuiz from './components/calculators/CarFinderQuiz';
import PublicSellerDossierPage from './pages/PublicSellerDossierPage';
import ViralContentStudioPage from './pages/ViralContentStudioPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import GuidesPage from './pages/GuidesPage';
import VehiclesCatalogPage from './pages/VehiclesCatalogPage';

const BlogPage = lazy(() => import('./pages/BlogPage'));

const BENCHMARK_DEFAULT_PRESET_A = 'vw-golf-20-tdi';
const BENCHMARK_DEFAULT_PRESET_B = 'toyota-camry-hybrid';

const PATH_TO_TAB = {
  '/': 'overview',
  '/overview': 'overview',
  '/tco': 'tco',
  '/risk-matrix': 'risk',
  '/obd-estimator': 'obd',
  '/compare': 'compare',
  '/checklist': 'checklist',
  '/car-finder': 'finder',
  '/quote-checker': 'quote',
  '/budget-matcher': 'budget',
  '/deal-analyzer': 'deal',
  '/vin-lookup': 'vin',
  '/service-log': 'servicelog',
  '/studio': 'studio',
  '/vehicles': 'vehicles',
  '/methodology': 'methodology',
  '/reviews': 'methodology',
  '/blog': 'guides',
  '/guides': 'guides',
  '/about': 'about',
  '/contact': 'contact',
};

const TAB_TO_PATH = {
  overview: '/',
  tco: '/tco',
  risk: '/risk-matrix',
  obd: '/obd-estimator',
  compare: '/compare',
  checklist: '/checklist',
  finder: '/car-finder',
  quote: '/quote-checker',
  budget: '/budget-matcher',
  deal: '/deal-analyzer',
  vin: '/vin-lookup',
  servicelog: '/service-log',
  studio: '/studio',
  dossier: '/dossier',
  vehicles: '/vehicles',
  methodology: '/methodology',
  reviews: '/methodology',
  blog: '/guides',
  guides: '/guides',
  about: '/about',
  contact: '/contact',
};

const VALID_TABS = [
  'overview',
  'tco',
  'risk',
  'obd',
  'compare',
  'checklist',
  'finder',
  'quote',
  'budget',
  'deal',
  'vin',
  'servicelog',
  'studio',
  'dossier',
  'vehicles',
  'methodology',
  'reviews',
  'blog',
  'guides',
  'about',
  'contact',
];

const SMART_TOOL_TABS = ['quote', 'budget', 'deal', 'vin', 'servicelog'];

const HYBRID_OBD_REGEX = /^\/obd\/([^/]+)\/([^/]+)\/?$/i;
const GUIDE_PATH_REGEX = /^\/guides(?:\/([a-z0-9-]+))?\/?$/i;
const SELLER_DOSSIER_PATH_REGEX = /^\/dossier\/([a-zA-Z0-9_-]+)\/?$/;

function parseSellerDossierPath(pathname) {
  if (!pathname || typeof pathname !== 'string') return null;
  const { barePath } = stripRegionPrefix(pathname);
  const match = barePath.match(SELLER_DOSSIER_PATH_REGEX);
  if (!match) return null;
  return {
    tab: 'dossier',
    slug: match[1],
  };
}

function parseGuidePath(pathname) {
  if (!pathname || typeof pathname !== 'string') return null;
  const match = pathname.match(GUIDE_PATH_REGEX);
  if (!match) return null;
  return {
    tab: 'guides',
    slug: match[1] || null,
  };
}

function safeDecodeUriComponent(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return null;
  }
}

function parseHybridObdPath(pathname, customVehicles = []) {
  if (!pathname || typeof pathname !== 'string') return null;
  const { barePath } = stripRegionPrefix(pathname);
  const match = barePath.match(HYBRID_OBD_REGEX);
  if (!match) return null;
  const rawPreset = safeDecodeUriComponent(match[1]);
  const rawCodeDecoded = safeDecodeUriComponent(match[2]);
  if (!rawPreset || !rawCodeDecoded) return null;
  const rawCode = rawCodeDecoded.toUpperCase();
  const matchedPreset = resolveVehiclePreset(rawPreset, customVehicles);
  const matchedCode = OBD_CODES.find((c) => c.code === rawCode);
  const isCompatible =
    matchedPreset && matchedCode ? isObdCompatibleWithVehicle(matchedPreset, matchedCode) : false;
  return {
    tab: 'obd',
    preset: isCompatible ? matchedPreset.id : null,
    code: isCompatible ? matchedCode.code : null,
  };
}

const CLEAN_VEHICLE_PATH_REGEX = /^\/(tco|risk-matrix|checklist)\/([^/]+)\/?$/i;

function parseCleanVehiclePath(pathname, customVehicles = []) {
  if (!pathname || typeof pathname !== 'string') return null;
  if (parseRiskMileagePath(pathname)) return null;
  const { barePath } = stripRegionPrefix(pathname);
  const match = barePath.match(CLEAN_VEHICLE_PATH_REGEX);
  if (!match) return null;
  const prefix = match[1].toLowerCase();
  const decodedPreset = safeDecodeUriComponent(match[2]);
  if (!decodedPreset) return null;
  const matchedPreset = resolveVehiclePreset(decodedPreset, customVehicles);
  if (!matchedPreset) return null;
  const tabMap = {
    tco: 'tco',
    'risk-matrix': 'risk',
    checklist: 'checklist',
  };
  return {
    tab: tabMap[prefix] || 'tco',
    preset: matchedPreset.id,
  };
}

function parseCompareMatchupWithCustom(pathname, customVehicles = []) {
  const builtIn = parseCompareMatchupPath(pathname);
  if (builtIn) return builtIn;
  if (!pathname || typeof pathname !== 'string' || !Array.isArray(customVehicles) || customVehicles.length === 0) {
    return null;
  }
  const { barePath } = stripRegionPrefix(pathname);
  const match = barePath.match(/^\/compare\/([^/]+)\/?$/i);
  if (!match) return null;
  const slug = safeDecodeUriComponent(match[1]);
  if (!slug) return null;
  const lowerSlug = slug.toLowerCase();
  const separator = '-vs-';
  let idx = lowerSlug.indexOf(separator);
  while (idx !== -1) {
    const candidateA = lowerSlug.slice(0, idx);
    const candidateB = lowerSlug.slice(idx + separator.length);
    const resolvedA = resolveVehiclePreset(candidateA, customVehicles);
    const resolvedB = resolveVehiclePreset(candidateB, customVehicles);
    if (resolvedA && resolvedB && resolvedA.id !== resolvedB.id) {
      return {
        tab: 'compare',
        presetA: resolvedA.id,
        presetB: resolvedB.id,
        slug: `${resolvedA.id}-vs-${resolvedB.id}`,
      };
    }
    idx = lowerSlug.indexOf(separator, idx + 1);
  }
  return null;
}

function resolveCompatibleObdCode(presetId, candidateCode, customVehicles = []) {
  const candidateObj = candidateCode
    ? OBD_CODES.find((c) => c.code === String(candidateCode).toUpperCase())
    : null;
  if (!presetId) {
    return candidateObj ? candidateObj.code : 'P0420';
  }
  const preset = resolveVehiclePreset(presetId, customVehicles);
  if (!preset) {
    return candidateObj ? candidateObj.code : 'P0420';
  }
  if (candidateObj && isObdCompatibleWithVehicle(preset, candidateObj)) {
    return candidateObj.code;
  }
  const preferred = (preset.commonObdCodes || []).find((code) => {
    const obj = OBD_CODES.find((c) => c.code === code);
    return obj && isObdCompatibleWithVehicle(preset, obj);
  });
  if (preferred) return preferred;
  const firstCompat = OBD_CODES.find((c) => isObdCompatibleWithVehicle(preset, c));
  return firstCompat ? firstCompat.code : 'P0420';
}

function isKnownApplicationPath(pathname, searchParams, customVehicles = []) {
  if (!pathname || pathname === '/') return true;
  const { hasExplicitRegion, barePath } = stripRegionPrefix(pathname);
  if (hasExplicitRegion && isGlobalNonRegionalPath(barePath)) {
    return false;
  }
  const qTab = searchParams?.get?.('tab');
  if (qTab && VALID_TABS.includes(qTab)) return true;
  if (barePath === '/' || PATH_TO_TAB[barePath]) return true;
  if (!hasExplicitRegion && resolveLegalPolicyKey(barePath)) return true;
  const hybrid = parseHybridObdPath(barePath, customVehicles);
  if (hybrid && hybrid.preset && hybrid.code) return true;
  if (parseCompareMatchupWithCustom(barePath, customVehicles)) return true;
  if (parseRiskMileagePath(barePath)) return true;
  if (parseCleanVehiclePath(barePath, customVehicles)) return true;
  if (parseSellerDossierPath(barePath)) return true;
  if (parseBrandHubPath(pathname)) return true;
  if (!hasExplicitRegion) {
    const guideMatch = parseGuidePath(barePath);
    if (guideMatch) {
      if (!guideMatch.slug) return true;
      return GUIDES_DATA.some((g) => g.slug === guideMatch.slug);
    }
  }
  return false;
}

function findExplicitPresetFromLocation(params, pathname, customVehicles = []) {
  const qPreset = params.get('preset') || params.get('presetA');
  if (qPreset) {
    const resolved = resolveVehiclePreset(qPreset, customVehicles);
    if (resolved) return resolved.id;
  }
  const qEngine = params.get('engine');
  if (qEngine) {
    const match = VEHICLE_PRESETS.find(
      (p) => p.id === qEngine || p.engineCode?.toLowerCase().includes(qEngine.toLowerCase())
    );
    if (match) return match.id;
  }
  const hybrid = parseHybridObdPath(pathname, customVehicles);
  if (hybrid?.preset) return hybrid.preset;
  const matchup = parseCompareMatchupWithCustom(pathname, customVehicles);
  if (matchup?.presetA) return matchup.presetA;
  const riskMileage = parseRiskMileagePath(pathname);
  if (riskMileage?.preset) return riskMileage.preset;
  const cleanVehicle = parseCleanVehiclePath(pathname, customVehicles);
  if (cleanVehicle?.preset) return cleanVehicle.preset;
  return null;
}

function findExplicitObdCodeFromLocation(params, pathname, customVehicles = []) {
  const qCode = params.get('code')?.toUpperCase();
  if (qCode && OBD_CODES.some((c) => c.code === qCode)) return qCode;
  const hybrid = parseHybridObdPath(pathname, customVehicles);
  if (hybrid?.code) return hybrid.code;
  return null;
}

function DriveLedgerWorkspace() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { region, setRegion } = useUnits();
  const garage = useGarage();
  const customVehicles = Array.isArray(garage?.customVehicles) ? garage.customVehicles : [];
  const customVehiclesRef = useRef(customVehicles);
  customVehiclesRef.current = customVehicles;
  const regionRef = useRef(region);
  regionRef.current = region;

  const resolveValidPresetId = useCallback((id) => {
    if (!id || typeof id !== 'string') return null;
    const resolved = resolveVehiclePreset(id, customVehiclesRef.current);
    if (resolved) return resolved.id;
    if (/^custom-[a-z0-9-]+$/i.test(id)) return id;
    return null;
  }, []);

  // Derive initial tab from URL query param, programmatic SEO paths, or pathname
  const resolveInitialTab = () => {
    const qTab = searchParams.get('tab');
    if (qTab && VALID_TABS.includes(qTab)) {
      return qTab === 'blog' ? 'guides' : qTab;
    }
    const guideMatch = parseGuidePath(location.pathname);
    if (guideMatch) return 'guides';
    const dossierMatch = parseSellerDossierPath(location.pathname);
    if (dossierMatch) return 'dossier';
    const hybrid = parseHybridObdPath(location.pathname, customVehicles);
    if (hybrid) return 'obd';
    const matchup = parseCompareMatchupWithCustom(location.pathname, customVehicles);
    if (matchup) return 'compare';
    const riskMileage = parseRiskMileagePath(location.pathname);
    if (riskMileage) return 'risk';
    const cleanVehicle = parseCleanVehiclePath(location.pathname, customVehicles);
    if (cleanVehicle) return cleanVehicle.tab;
    const brandMatch = parseBrandHubPath(location.pathname);
    if (brandMatch) return 'vehicles';
    const { barePath } = stripRegionPrefix(location.pathname);
    return PATH_TO_TAB[barePath] || 'overview';
  };

  const initialExplicitPreset = findExplicitPresetFromLocation(
    searchParams,
    location.pathname,
    customVehicles
  );
  const initialExplicitCode = findExplicitObdCodeFromLocation(
    searchParams,
    location.pathname,
    customVehicles
  );

  const resolveInitialSecondaryPreset = () => {
    const qPresetB = searchParams.get('presetB');
    const resolvedB = qPresetB ? resolveVehiclePreset(qPresetB, customVehicles) : null;
    if (resolvedB) return resolvedB.id;
    const matchup = parseCompareMatchupWithCustom(location.pathname, customVehicles);
    if (matchup?.presetB) return matchup.presetB;
    return null;
  };

  const resolveInitialRiskOdometer = () => {
    const riskMileage = parseRiskMileagePath(location.pathname);
    if (riskMileage?.odometerMiles) return { miles: riskMileage.odometerMiles, slug: riskMileage.mileageSlug };
    const qOdo = Number(searchParams.get('odo'));
    if (qOdo > 0) return { miles: Math.round(qOdo), slug: null };
    return { miles: null, slug: null };
  };

  const resolveInitialLegalModal = () => {
    const pathVal =
      location.pathname || (typeof window !== 'undefined' ? window.location.pathname : '');
    const pathPolicy = resolveLegalPolicyKey(pathVal);
    if (pathPolicy) return pathPolicy;
    const hashVal =
      location.hash || (typeof window !== 'undefined' ? window.location.hash : '');
    return resolveLegalPolicyKey(hashVal);
  };

  const [activeTab, setActiveTabState] = useState(resolveInitialTab);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isNotFoundRoute, setIsNotFoundRoute] = useState(
    () => !isKnownApplicationPath(location.pathname, searchParams, customVehicles)
  );
  const [hasSelectedObdCode, setHasSelectedObdCode] = useState(Boolean(initialExplicitCode));
  const [selectedPresetId, setSelectedPresetIdState] = useState(
    () => initialExplicitPreset || null
  );
  const hasSelectedVehicle = Boolean(selectedPresetId);
  const [secondaryPresetId, setSecondaryPresetIdState] = useState(resolveInitialSecondaryPreset);
  const [riskOdometerOverride, setRiskOdometerOverride] = useState(resolveInitialRiskOdometer);
  const [selectedObdCode, setSelectedObdCodeState] = useState(() =>
    initialExplicitCode || resolveCompatibleObdCode(initialExplicitPreset, null, customVehicles)
  );
  const selectedPresetIdRef = useRef(selectedPresetId);
  selectedPresetIdRef.current = selectedPresetId;
  const secondaryPresetIdRef = useRef(secondaryPresetId);
  secondaryPresetIdRef.current = secondaryPresetId;
  const selectedObdCodeRef = useRef(selectedObdCode);
  selectedObdCodeRef.current = selectedObdCode;
  const hasSelectedObdCodeRef = useRef(hasSelectedObdCode);
  hasSelectedObdCodeRef.current = hasSelectedObdCode;
  const [activeGuideSlug, setActiveGuideSlug] = useState(() => parseGuidePath(location.pathname)?.slug || null);
  const [activeBrandSlug, setActiveBrandSlug] = useState(() => parseBrandHubPath(location.pathname)?.brandSlug || null);
  const [activeDossierSlug, setActiveDossierSlug] = useState(() => parseSellerDossierPath(location.pathname)?.slug || null);
  const [activeLegalModal, setActiveLegalModal] = useState(resolveInitialLegalModal);

  // Restore ?reg=US|UK|EU query parameter from shared links
  useEffect(() => {
    const regParam = searchParams.get('reg')?.toUpperCase();
    if (regParam && ['US', 'UK', 'EU'].includes(regParam) && regParam !== regionRef.current) {
      setRegion(regParam);
    }
  }, [searchParams, setRegion]);

  // Global Cmd+K / Ctrl+K shortcut for CommandPaletteDialog
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handleGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && typeof e.key === 'string' && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleGlobalKeyDown);
      }
    };
  }, []);

  // Keep URL query parameters synchronized for programmatic SEO & deep-link sharing
  // without polluting URLs when no vehicle or OBD code has been selected.
  useEffect(() => {
    const parsed = stripRegionPrefix(location.pathname);
    if (parsed.hasExplicitRegion && parsed.region && parsed.region !== regionRef.current) {
      setRegion(parsed.region);
    }
  }, [location.pathname, setRegion]);

  const syncUrlParams = useCallback(
    (
      nextTab,
      nextPreset,
      nextCode,
      nextSecondaryPreset = secondaryPresetId,
      explicitPreset = hasSelectedVehicle,
      explicitCode = hasSelectedObdCode
    ) => {
      const activePathInfo = stripRegionPrefix(
        typeof window !== 'undefined' ? window.location?.pathname || location.pathname : location.pathname
      );
      const prefixIfRegional = (bareTarget) =>
        activePathInfo.hasExplicitRegion && activePathInfo.region
          ? buildRegionalPath(bareTarget, activePathInfo.region)
          : bareTarget;

      if (nextTab === 'compare' && nextPreset && nextSecondaryPreset && nextSecondaryPreset !== nextPreset) {
        const bothBuiltIn =
          VEHICLE_PRESETS.some((p) => p.id === nextPreset) &&
          VEHICLE_PRESETS.some((p) => p.id === nextSecondaryPreset);
        if (bothBuiltIn) {
          navigate(prefixIfRegional(`/compare/${nextPreset}-vs-${nextSecondaryPreset}`), { replace: true });
        } else {
          const params = new URLSearchParams();
          params.set('tab', 'compare');
          params.set('preset', nextPreset);
          params.set('presetB', nextSecondaryPreset);
          navigate(`${prefixIfRegional('/compare')}?${params.toString()}`, { replace: true });
        }
        return;
      }
      if (['about', 'contact', 'methodology', 'reviews'].includes(nextTab)) {
        navigate(TAB_TO_PATH[nextTab] || `/${nextTab}`, { replace: true });
        return;
      }
      if (nextTab === 'vehicles') {
        navigate(prefixIfRegional('/vehicles'), { replace: true });
        return;
      }
      if (nextTab === 'guides') {
        navigate(activeGuideSlug ? `/guides/${activeGuideSlug}` : '/guides', { replace: true });
        return;
      }
      if (nextTab === 'overview' && (!explicitPreset || !nextPreset)) {
        navigate(prefixIfRegional('/'), { replace: true });
        return;
      }
      const includeCode = nextTab === 'obd' && Boolean(explicitCode) && Boolean(nextCode);
      if (
        nextTab === 'obd' &&
        explicitPreset &&
        includeCode &&
        nextPreset &&
        typeof window !== 'undefined' &&
        /^\/(?:(?:us|uk|eu)\/)?obd\//i.test(window.location?.pathname || '')
      ) {
        navigate(prefixIfRegional(`/obd/${nextPreset}/${String(nextCode).toLowerCase()}`), { replace: true });
        return;
      }
      const targetPath = TAB_TO_PATH[nextTab] || '/tco';
      if ((!explicitPreset || !nextPreset) && !includeCode) {
        navigate(prefixIfRegional(targetPath), { replace: true });
        return;
      }
      if (
        explicitPreset &&
        nextPreset &&
        (nextTab === 'tco' || nextTab === 'risk' || nextTab === 'checklist')
      ) {
        navigate(prefixIfRegional(`${targetPath}/${nextPreset}`), { replace: true });
        return;
      }
      const params = new URLSearchParams();
      params.set('tab', nextTab);
      if (explicitPreset && nextPreset) {
        params.set('preset', nextPreset);
      }
      if (includeCode) {
        params.set('code', nextCode);
      }
      navigate(`${prefixIfRegional(targetPath)}?${params.toString()}`, { replace: true });
    },
    [navigate, location.pathname, secondaryPresetId, activeGuideSlug, hasSelectedVehicle, hasSelectedObdCode]
  );

  const handleSelectGuide = (slug) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    setActiveGuideSlug(slug);
    setActiveTabState('guides');
    if (slug) {
      navigate(`/guides/${slug}`, { replace: false });
    } else {
      navigate('/guides', { replace: false });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tabId) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    if (tabId === 'guides') {
      setActiveGuideSlug(null);
    }
    if (tabId === 'vehicles') {
      setActiveBrandSlug(null);
    }
    const currentPreset = selectedPresetIdRef.current;
    syncUrlParams(
      tabId,
      currentPreset,
      selectedObdCodeRef.current,
      secondaryPresetIdRef.current,
      Boolean(currentPreset),
      hasSelectedObdCodeRef.current
    );
    setActiveTabState(tabId);
    if (tabId !== 'risk') {
      setRiskOdometerOverride({ miles: null, slug: null });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPreset = (presetId) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const validId = resolveValidPresetId(presetId);
    const currentCode = selectedObdCodeRef.current;
    const currentExplicitCode = hasSelectedObdCodeRef.current;
    const compatCode = validId
      ? resolveCompatibleObdCode(validId, currentCode, customVehiclesRef.current)
      : currentExplicitCode
        ? currentCode
        : 'P0420';
    selectedPresetIdRef.current = validId;
    selectedObdCodeRef.current = compatCode;
    syncUrlParams(activeTab, validId, compatCode, secondaryPresetIdRef.current, Boolean(validId), currentExplicitCode);
    setSelectedPresetIdState(validId);
    if (compatCode !== currentCode) {
      setSelectedObdCodeState(compatCode);
    }
    setRiskOdometerOverride({ miles: null, slug: null });
  };

  const handleSelectSecondaryPreset = (presetBId) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const validBId = resolveValidPresetId(presetBId);
    secondaryPresetIdRef.current = validBId;
    setSecondaryPresetIdState(validBId);
    const currentA = selectedPresetIdRef.current;
    if (activeTab === 'compare') {
      if (currentA && validBId && validBId !== currentA) {
        syncUrlParams('compare', currentA, selectedObdCodeRef.current, validBId, true, hasSelectedObdCodeRef.current);
      } else {
        navigate('/compare', { replace: true });
      }
    }
  };

  const handleSelectObdCode = (code) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    hasSelectedObdCodeRef.current = true;
    selectedObdCodeRef.current = code;
    setHasSelectedObdCode(true);
    const currentPreset = selectedPresetIdRef.current;
    syncUrlParams(activeTab, currentPreset, code, secondaryPresetIdRef.current, Boolean(currentPreset), true);
    setSelectedObdCodeState(code);
  };

  const handleNavigateToPresetTco = (presetId) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const explicitId = resolveValidPresetId(presetId);
    const targetPreset = explicitId || selectedPresetIdRef.current || null;
    const currentCode = selectedObdCodeRef.current;
    const compatCode = targetPreset
      ? resolveCompatibleObdCode(targetPreset, currentCode, customVehiclesRef.current)
      : currentCode;
    const nextExplicitPreset = Boolean(targetPreset);
    selectedPresetIdRef.current = targetPreset;
    selectedObdCodeRef.current = compatCode;
    syncUrlParams('tco', targetPreset, compatCode, secondaryPresetIdRef.current, nextExplicitPreset, hasSelectedObdCodeRef.current);
    setSelectedPresetIdState(targetPreset);
    if (compatCode !== currentCode) {
      setSelectedObdCodeState(compatCode);
    }
    setActiveTabState('tco');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToObd = (code) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const explicit = Boolean(code);
    const currentPreset = selectedPresetIdRef.current;
    const targetCode =
      code || resolveCompatibleObdCode(currentPreset, selectedObdCodeRef.current, customVehiclesRef.current);
    const nextExplicitCode = explicit || hasSelectedObdCodeRef.current;
    if (explicit) {
      hasSelectedObdCodeRef.current = true;
      setHasSelectedObdCode(true);
    }
    selectedObdCodeRef.current = targetCode;
    syncUrlParams('obd', currentPreset, targetCode, secondaryPresetIdRef.current, Boolean(currentPreset), nextExplicitCode);
    setSelectedObdCodeState(targetCode);
    setActiveTabState('obd');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToHybridObd = (presetId, code) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const targetPreset = resolveValidPresetId(presetId) || selectedPresetIdRef.current;
    const normalizedCode = code ? String(code).toUpperCase() : selectedObdCodeRef.current;
    const targetCode = OBD_CODES.some((c) => c.code === normalizedCode)
      ? normalizedCode
      : resolveCompatibleObdCode(targetPreset, selectedObdCodeRef.current, customVehiclesRef.current);
    hasSelectedObdCodeRef.current = true;
    selectedObdCodeRef.current = targetCode;
    if (!targetPreset) {
      setHasSelectedObdCode(true);
      syncUrlParams('obd', null, targetCode, secondaryPresetIdRef.current, false, true);
      setSelectedObdCodeState(targetCode);
      setActiveTabState('obd');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    selectedPresetIdRef.current = targetPreset;
    navigate(`/obd/${targetPreset}/${targetCode.toLowerCase()}`, {
      replace: true,
    });
    setHasSelectedObdCode(true);
    setSelectedPresetIdState(targetPreset);
    setSelectedObdCodeState(targetCode);
    setActiveTabState('obd');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToRiskMatrix = (preset) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const rawId = typeof preset === 'string' ? preset : preset?.id;
    const explicitId = resolveValidPresetId(rawId);
    const pId = explicitId || selectedPresetIdRef.current || null;
    const currentCode = selectedObdCodeRef.current;
    const compatCode = pId
      ? resolveCompatibleObdCode(pId, currentCode, customVehiclesRef.current)
      : currentCode;
    const nextExplicitPreset = Boolean(pId);
    const mileageSlug = typeof preset === 'object' ? preset?.mileageSlug : null;
    const odoMiles = typeof preset === 'object' ? preset?.defaultOdometerMiles : null;
    selectedPresetIdRef.current = pId;
    selectedObdCodeRef.current = compatCode;
    if (pId && mileageSlug && odoMiles) {
      navigate(`/risk-matrix/${pId}/${mileageSlug}`, { replace: false });
      setRiskOdometerOverride({ miles: odoMiles, slug: mileageSlug });
    } else {
      syncUrlParams('risk', pId, compatCode, secondaryPresetIdRef.current, nextExplicitPreset, hasSelectedObdCodeRef.current);
      setRiskOdometerOverride({ miles: null, slug: null });
    }
    setSelectedPresetIdState(pId);
    if (compatCode !== currentCode) {
      setSelectedObdCodeState(compatCode);
    }
    setActiveTabState('risk');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToRiskBracket = (presetId, bracketSlug, miles) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const pId = resolveValidPresetId(presetId) || selectedPresetIdRef.current;
    if (!pId) {
      navigate('/risk-matrix', { replace: false });
      setActiveTabState('risk');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const currentCode = selectedObdCodeRef.current;
    const compatCode = resolveCompatibleObdCode(pId, currentCode, customVehiclesRef.current);
    selectedPresetIdRef.current = pId;
    selectedObdCodeRef.current = compatCode;
    setSelectedPresetIdState(pId);
    if (compatCode !== currentCode) {
      setSelectedObdCodeState(compatCode);
    }
    setRiskOdometerOverride({ miles: miles || null, slug: bracketSlug || null });
    navigate(`/risk-matrix/${pId}/${bracketSlug}`, { replace: false });
    setActiveTabState('risk');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToChecklist = (presetId) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const explicitId = resolveValidPresetId(presetId);
    const targetPreset = explicitId || selectedPresetIdRef.current || null;
    const currentCode = selectedObdCodeRef.current;
    const compatCode = targetPreset
      ? resolveCompatibleObdCode(targetPreset, currentCode, customVehiclesRef.current)
      : currentCode;
    const nextExplicitPreset = Boolean(targetPreset);
    selectedPresetIdRef.current = targetPreset;
    selectedObdCodeRef.current = compatCode;
    syncUrlParams('checklist', targetPreset, compatCode, secondaryPresetIdRef.current, nextExplicitPreset, hasSelectedObdCodeRef.current);
    setSelectedPresetIdState(targetPreset);
    if (compatCode !== currentCode) {
      setSelectedObdCodeState(compatCode);
    }
    setActiveTabState('checklist');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToCompare = (presetAId, presetBId) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const pA = resolveValidPresetId(presetAId) || selectedPresetIdRef.current;
    const pB = resolveValidPresetId(presetBId) || secondaryPresetIdRef.current;
    const currentCode = selectedObdCodeRef.current;
    const compatCode = pA
      ? resolveCompatibleObdCode(pA, currentCode, customVehiclesRef.current)
      : currentCode;
    if (pA) {
      selectedPresetIdRef.current = pA;
      selectedObdCodeRef.current = compatCode;
      setSelectedPresetIdState(pA);
      if (compatCode !== currentCode) {
        setSelectedObdCodeState(compatCode);
      }
    }
    if (pA && pB && pB !== pA) {
      secondaryPresetIdRef.current = pB;
      setSecondaryPresetIdState(pB);
      const bothBuiltIn =
        VEHICLE_PRESETS.some((p) => p.id === pA) &&
        VEHICLE_PRESETS.some((p) => p.id === pB);
      if (bothBuiltIn) {
        navigate(`/compare/${pA}-vs-${pB}`, { replace: false });
      } else {
        const params = new URLSearchParams();
        params.set('tab', 'compare');
        params.set('preset', pA);
        params.set('presetB', pB);
        navigate(`/compare?${params.toString()}`, { replace: false });
      }
    } else {
      if (pA && pB === pA) {
        secondaryPresetIdRef.current = null;
        setSecondaryPresetIdState(null);
      }
      navigate('/compare', { replace: false });
    }
    setActiveTabState('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateToVehicles = (brandSlug = null) => {
    setIsNotFoundRoute(false);
    setActiveLegalModal(null);
    const resolvedBrand = brandSlug ? getBrandBySlug(brandSlug) : null;
    if (resolvedBrand) {
      setActiveBrandSlug(resolvedBrand.slug);
      navigate(`/vehicles/${resolvedBrand.slug}`, { replace: false });
    } else {
      setActiveBrandSlug(null);
      navigate('/vehicles', { replace: false });
    }
    setActiveTabState('vehicles');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const prevNonLegalUrlRef = useRef(null);

  const handleOpenLegalModal = useCallback((policyKey) => {
    if (!policyKey) return;
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (!resolveLegalPolicyKey(window.location.pathname)) {
        prevNonLegalUrlRef.current = `${window.location.pathname}${window.location.search}`;
      }
      window.history.pushState(
        null,
        '',
        `/${policyKey}${window.location.search}`
      );
    }
    setActiveLegalModal(policyKey);
  }, []);

  // Synchronize state when location or search parameters change via router
  useEffect(() => {
    setIsNotFoundRoute(!isKnownApplicationPath(location.pathname, searchParams, customVehicles));
    const guideMatch = parseGuidePath(location.pathname);
    const dossierMatch = parseSellerDossierPath(location.pathname);
    const hybrid = parseHybridObdPath(location.pathname, customVehicles);
    const matchup = parseCompareMatchupWithCustom(location.pathname, customVehicles);
    const riskMileage = parseRiskMileagePath(location.pathname);
    const cleanVehicle = parseCleanVehiclePath(location.pathname, customVehicles);
    const brandMatch = parseBrandHubPath(location.pathname);

    if (guideMatch) {
      setActiveGuideSlug(guideMatch.slug);
    } else {
      setActiveGuideSlug(null);
    }

    if (brandMatch) {
      setActiveBrandSlug(brandMatch.brandSlug);
    } else {
      setActiveBrandSlug(null);
    }

    if (dossierMatch) {
      setActiveDossierSlug(dossierMatch.slug);
    } else {
      setActiveDossierSlug(null);
    }

    const qTab =
      searchParams.get('tab') ||
      (guideMatch
        ? 'guides'
        : dossierMatch
          ? 'dossier'
          : hybrid
          ? 'obd'
          : matchup
            ? 'compare'
            : riskMileage
              ? 'risk'
              : cleanVehicle
                ? cleanVehicle.tab
                : brandMatch
                  ? 'vehicles'
                  : (() => {
                      const { barePath } = stripRegionPrefix(location.pathname);
                      const normalizedBare =
                        barePath && barePath.length > 1 && barePath.endsWith('/')
                          ? barePath.slice(0, -1)
                          : barePath;
                      return PATH_TO_TAB[normalizedBare] || PATH_TO_TAB[barePath];
                    })());
    if (qTab && VALID_TABS.includes(qTab)) {
      const resolved = qTab === 'blog' ? 'guides' : qTab;
      setActiveTabState((prev) => (prev !== resolved ? resolved : prev));
    }

    const explicitPreset = findExplicitPresetFromLocation(
      searchParams,
      location.pathname,
      customVehicles
    );
    if (explicitPreset) {
      setSelectedPresetIdState((prev) => (prev !== explicitPreset ? explicitPreset : prev));
    }

    const qPresetB = searchParams.get('presetB') || matchup?.presetB;
    const resolvedPresetB = qPresetB ? resolveVehiclePreset(qPresetB, customVehicles) : null;
    if (resolvedPresetB) {
      setSecondaryPresetIdState((prev) => (prev !== resolvedPresetB.id ? resolvedPresetB.id : prev));
    }

    if (riskMileage?.odometerMiles) {
      setRiskOdometerOverride({ miles: riskMileage.odometerMiles, slug: riskMileage.mileageSlug });
    } else if (Number(searchParams.get('odo')) > 0) {
      setRiskOdometerOverride({ miles: Math.round(Number(searchParams.get('odo'))), slug: null });
    } else {
      setRiskOdometerOverride({ miles: null, slug: null });
    }

    const explicitCode = findExplicitObdCodeFromLocation(
      searchParams,
      location.pathname,
      customVehicles
    );
    if (explicitCode) {
      setHasSelectedObdCode(true);
      setSelectedObdCodeState((prev) => (prev !== explicitCode ? explicitCode : prev));
    }

    const pathPolicy = resolveLegalPolicyKey(location.pathname);
    if (pathPolicy) {
      setActiveLegalModal(pathPolicy);
    } else {
      const hashPolicy = resolveLegalPolicyKey(
        location.hash || (typeof window !== 'undefined' ? window.location.hash : '')
      );
      setActiveLegalModal(hashPolicy || null);
    }
  }, [location.pathname, location.hash, searchParams, customVehicles]);

  // Sync if user navigates via browser back/forward (popstate) or URL hashchange (#privacy, #terms, etc.)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handleHashChange = () => {
      const policyKey =
        resolveLegalPolicyKey(window.location.hash) ||
        resolveLegalPolicyKey(window.location.pathname);
      setActiveLegalModal(policyKey);
    };
    const handlePopState = () => {
      const applyPopState = () => {
        const currentCustom = customVehiclesRef.current;
        const params = new URLSearchParams(window.location.search || '');
        setIsNotFoundRoute(!isKnownApplicationPath(window.location.pathname, params, currentCustom));
        const regParam = params.get('reg')?.toUpperCase();
        if (regParam && ['US', 'UK', 'EU'].includes(regParam) && regParam !== regionRef.current) {
          setRegion(regParam);
        }
        const guideMatch = parseGuidePath(window.location.pathname);
        const dossierMatch = parseSellerDossierPath(window.location.pathname);
        const hybrid = parseHybridObdPath(window.location.pathname, currentCustom);
        const matchup = parseCompareMatchupWithCustom(window.location.pathname, currentCustom);
        const riskMileage = parseRiskMileagePath(window.location.pathname);
        const cleanVehicle = parseCleanVehiclePath(window.location.pathname, currentCustom);
        const brandMatch = parseBrandHubPath(window.location.pathname);
        if (guideMatch) {
          setActiveGuideSlug(guideMatch.slug);
        } else {
          setActiveGuideSlug(null);
        }
        if (brandMatch) {
          setActiveBrandSlug(brandMatch.brandSlug);
        } else {
          setActiveBrandSlug(null);
        }
        if (dossierMatch) {
          setActiveDossierSlug(dossierMatch.slug);
        } else {
          setActiveDossierSlug(null);
        }
        const qTab =
          params.get('tab') ||
          (guideMatch
            ? 'guides'
            : dossierMatch
              ? 'dossier'
              : hybrid
              ? 'obd'
              : matchup
                ? 'compare'
                : riskMileage
                  ? 'risk'
                  : cleanVehicle
                    ? cleanVehicle.tab
                    : brandMatch
                      ? 'vehicles'
                      : (() => {
                          const { barePath } = stripRegionPrefix(window.location.pathname);
                          const normalizedBare =
                            barePath && barePath.length > 1 && barePath.endsWith('/')
                              ? barePath.slice(0, -1)
                              : barePath;
                          return PATH_TO_TAB[normalizedBare] || PATH_TO_TAB[barePath];
                        })()) ||
          'overview';
        const resolved = qTab === 'blog' ? 'guides' : qTab;
        setActiveTabState(
          VALID_TABS.includes(resolved) ? resolved : 'overview'
        );

        const explicitPreset = findExplicitPresetFromLocation(
          params,
          window.location.pathname,
          currentCustom
        );
        const nextPreset = explicitPreset || null;
        selectedPresetIdRef.current = nextPreset;
        setSelectedPresetIdState(nextPreset);

        const qPresetB = params.get('presetB') || matchup?.presetB;
        const resolvedSecondary = qPresetB ? resolveVehiclePreset(qPresetB, currentCustom) : null;
        const nextSecondary = resolvedSecondary ? resolvedSecondary.id : null;
        secondaryPresetIdRef.current = nextSecondary;
        setSecondaryPresetIdState(nextSecondary);

        if (riskMileage?.odometerMiles) {
          setRiskOdometerOverride({ miles: riskMileage.odometerMiles, slug: riskMileage.mileageSlug });
        } else if (Number(params.get('odo')) > 0) {
          setRiskOdometerOverride({ miles: Math.round(Number(params.get('odo'))), slug: null });
        } else {
          setRiskOdometerOverride({ miles: null, slug: null });
        }

        const explicitCode = findExplicitObdCodeFromLocation(
          params,
          window.location.pathname,
          currentCustom
        );
        const nextCode =
          explicitCode || resolveCompatibleObdCode(explicitPreset, null, currentCustom);
        hasSelectedObdCodeRef.current = Boolean(explicitCode);
        selectedObdCodeRef.current = nextCode;
        setHasSelectedObdCode(Boolean(explicitCode));
        setSelectedObdCodeState(nextCode);

        const policyKey =
          resolveLegalPolicyKey(window.location.pathname) ||
          resolveLegalPolicyKey(window.location.hash);
        setActiveLegalModal(policyKey);
      };
      if (typeof React.__batch === 'function') {
        React.__batch(applyPopState);
      } else {
        applyPopState();
      }
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('popstate', handlePopState);
        window.removeEventListener('hashchange', handleHashChange);
      }
    };
  }, []);

  const currentPathname =
    (typeof window !== 'undefined' && window.location?.pathname) || location.pathname || '/';
  const isDirectLegalPath = Boolean(activeLegalModal && resolveLegalPolicyKey(currentPathname));

  const handleSelectLegalPolicy = useCallback(
    (policyKey) => {
      if (policyKey === 'about' || policyKey === 'contact') {
        setActiveLegalModal(null);
        handleSelectTab(policyKey);
        return;
      }
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        const currentPathPolicy = resolveLegalPolicyKey(window.location.pathname);
        if (currentPathPolicy) {
          window.history.replaceState(null, '', `/${policyKey}${window.location.search}`);
        } else {
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${window.location.search}#${policyKey}`
          );
        }
      }
      setActiveLegalModal(policyKey);
    },
    [handleSelectTab]
  );

  const handleCloseLegalModal = useCallback(() => {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const currentPathPolicy = resolveLegalPolicyKey(window.location.pathname);
      if (currentPathPolicy) {
        const restoreUrl =
          prevNonLegalUrlRef.current ||
          (window.location.search ? `/${window.location.search}` : '/');
        prevNonLegalUrlRef.current = null;
        window.history.replaceState(null, '', restoreUrl);
      } else if (window.location.hash) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}`
        );
      }
    }
    setActiveLegalModal(null);
  }, []);

  // When visiting /do-not-sell, trigger Google CMP revocation message if available.
  useEffect(() => {
    if (activeLegalModal === 'do-not-sell') {
      openPrivacySettings();
    }
  }, [activeLegalModal]);

  return (
    <div id="top" className="min-h-screen scroll-pt-28 lg:scroll-pt-32 bg-canvas text-body selection:bg-primary-100 selection:text-primary-800 antialiased dark:bg-[#09090B] dark:text-zinc-300">
      <ScrollToTop />
      {/* Dynamic Programmatic SEO Meta Tags & Schema.org JSON-LD */}
      <DynamicSeoHead
        activeTab={activeTab}
        activeGuideSlug={activeGuideSlug}
        activeBrandSlug={activeBrandSlug}
        selectedPresetId={selectedPresetId}
        secondaryPresetId={secondaryPresetId}
        mileageBracketSlug={riskOdometerOverride?.slug}
        selectedObdCode={selectedObdCode}
        activeLegalPolicy={activeLegalModal}
        hasSelectedVehicle={hasSelectedVehicle}
        hasSelectedObdCode={hasSelectedObdCode}
        isNotFound={isNotFoundRoute}
        currentPath={location.pathname}
      />

      {/* Sticky Global Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        selectedPresetId={selectedPresetId}
        hasSelectedVehicle={hasSelectedVehicle}
        onSelectPreset={handleSelectPreset}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      />

      {/* Main Content Container */}
      <main className="w-full max-w-[1440px] mx-auto min-h-[85dvh] px-4 sm:px-6 lg:px-10 pt-6 sm:pt-8 pb-28 lg:pb-16 space-y-10 sm:space-y-12">
        {isNotFoundRoute ? (
          <section
            data-testid="not-found-view"
            className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-5 shadow-card dark:shadow-none"
          >
            <span className="inline-flex items-center px-3 py-1 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 text-xs font-mono font-semibold">
              404 · Route not found
            </span>
            <h1 className="text-h1 font-sans font-bold tracking-tight text-ink dark:text-zinc-50">
              404 — Telemetry Route Not Found
            </h1>
            <p className="text-xs sm:text-sm font-sans text-body dark:text-zinc-300 leading-relaxed max-w-[54ch] mx-auto">
              The vehicle configuration or diagnostic URL you requested could not be found in the DriveLedger catalog. Select one of our primary calculators below to continue.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectTab('overview');
                }}
                className="min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white font-sans text-xs font-semibold transition-colors"
              >
                Return to Overview
              </a>
              <a
                href="/tco"
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectTab('tco');
                }}
                className="min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-canvas dark:bg-zinc-900 dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 font-sans text-xs font-semibold border border-border/80 dark:border-zinc-700 transition-colors"
              >
                5-Year TCO Calculator
              </a>
              <a
                href="/risk-matrix"
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectTab('risk');
                }}
                className="min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-canvas dark:bg-zinc-900 dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 font-sans text-xs font-semibold border border-border/80 dark:border-zinc-700 transition-colors"
              >
                Maintenance Risk Matrix
              </a>
              <a
                href="/obd-estimator"
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectTab('obd');
                }}
                className="min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-canvas dark:bg-zinc-900 dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 font-sans text-xs font-semibold border border-border/80 dark:border-zinc-700 transition-colors"
              >
                OBD-II Repair Estimator
              </a>
              <a
                href="/vehicles"
                onClick={(e) => {
                  e.preventDefault();
                  handleNavigateToVehicles();
                }}
                className="min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-canvas dark:bg-zinc-900 dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 font-sans text-xs font-semibold border border-border/80 dark:border-zinc-700 transition-colors"
              >
                All 179+ Vehicles
              </a>
            </div>
          </section>
        ) : isDirectLegalPath ? (
          <LegalModal
            standalone
            activePolicy={activeLegalModal}
            onSelectPolicy={handleSelectLegalPolicy}
            onClose={handleCloseLegalModal}
            onOpenCookieSettings={() => handleSelectLegalPolicy('cookies')}
          />
        ) : (
        /* Dynamic Calculator Workspace */
        <div
          key={activeTab}
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="min-h-[640px] animate-fade-in"
        >
          {!hasSelectedVehicle && ['tco', 'risk', 'compare', 'checklist'].includes(activeTab) && (
            <div
              data-testid="benchmark-default-notice"
              className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-sans text-emerald-900 dark:text-emerald-200"
            >
              <span>
                <strong>Benchmark Example Loaded:</strong>{' '}
                {activeTab === 'compare'
                  ? 'VW Golf 2.0 TDI vs. Toyota Camry Hybrid 2.5L — use the selectors below to compare any two models.'
                  : 'VW Golf 2.0 TDI — click "Switch Car" below to inspect any of our 179+ benchmarked vehicles.'}
              </span>
            </div>
          )}

          <Suspense
            fallback={
              <div className="min-h-[360px] flex items-center justify-center text-xs font-sans text-muted dark:text-zinc-400">
                Loading DriveLedger module…
              </div>
            }
          >
            {/* TAB 0: INDEPENDENT CAR COST PLATFORM OVERVIEW */}
            {activeTab === 'overview' && (
              <HomePage
                selectedPresetId={selectedPresetId}
                hasSelectedVehicle={hasSelectedVehicle}
                onSelectPreset={handleSelectPreset}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToObd={handleNavigateToObd}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToMethodology={() => handleSelectTab('methodology')}
                onNavigateToBlog={() => handleSelectTab('guides')}
                onNavigateToGuides={() => handleSelectTab('guides')}
                onNavigateToVehicles={handleNavigateToVehicles}
                onNavigateToQuoteChecker={() => handleSelectTab('quote')}
                onNavigateToBudgetMatcher={() => handleSelectTab('budget')}
                onNavigateToDealAnalyzer={() => handleSelectTab('deal')}
                onNavigateToVinLookup={() => handleSelectTab('vin')}
                onNavigateToServiceLog={() => handleSelectTab('servicelog')}
                onNavigateToCompare={handleNavigateToCompare}
                onSelectGuide={handleSelectGuide}
              />
            )}

            {/* TAB 1: 5-YEAR TRUE COST TO OWN */}
            {activeTab === 'tco' && (
              <TcoCalculator
                selectedPresetId={selectedPresetId || BENCHMARK_DEFAULT_PRESET_A}
                hasSelectedVehicle={true}
                initialOdometerMiles={riskOdometerOverride?.miles}
                onSelectPreset={handleSelectPreset}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRiskMatrix={handleNavigateToRiskMatrix}
                onNavigateToRiskBracket={handleNavigateToRiskBracket}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToObd={handleNavigateToObd}
                onNavigateToHybridObd={handleNavigateToHybridObd}
                onNavigateToCompare={handleNavigateToCompare}
                onNavigateToVehicles={handleNavigateToVehicles}
                onNavigateToDealAnalyzer={() => handleSelectTab('deal')}
                onNavigateToCarFinder={() => handleSelectTab('finder')}
              />
            )}

            {/* TAB 2: MAINTENANCE CHECK & POWERTRAIN WEAR RISK */}
            {activeTab === 'risk' && (
              <MaintenanceRiskMatrix
                selectedPresetId={selectedPresetId || BENCHMARK_DEFAULT_PRESET_A}
                hasSelectedVehicle={true}
                onSelectPreset={handleSelectPreset}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToRiskBracket={handleNavigateToRiskBracket}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToObd={handleNavigateToObd}
                onNavigateToHybridObd={handleNavigateToHybridObd}
                onNavigateToCompare={handleNavigateToCompare}
                onNavigateToVehicles={handleNavigateToVehicles}
                onNavigateToQuoteChecker={() => handleSelectTab('quote')}
                initialOdometerMiles={riskOdometerOverride?.miles}
              />
            )}

            {/* TAB 3: OBD2 WORKSHOP REPAIR ESTIMATOR */}
            {activeTab === 'obd' && (
              <ObdEstimator
                selectedPresetId={selectedPresetId}
                hasSelectedVehicle={hasSelectedVehicle}
                onSelectPreset={handleSelectPreset}
                selectedObdCode={selectedObdCode}
                selectedCode={selectedObdCode}
                onSelectObdCode={handleSelectObdCode}
                onSelectCode={handleSelectObdCode}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToRiskBracket={handleNavigateToRiskBracket}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToHybridObd={handleNavigateToHybridObd}
                onNavigateToCompare={handleNavigateToCompare}
                onNavigateToVehicles={handleNavigateToVehicles}
                onNavigateToQuoteChecker={() => handleSelectTab('quote')}
              />
            )}

            {/* TAB 4: VEHICLE COMPARATOR / SIDE-BY-SIDE COMPARISON */}
            {activeTab === 'compare' && (
              <VehicleComparator
                primaryPresetId={selectedPresetId || BENCHMARK_DEFAULT_PRESET_A}
                hasSelectedVehicle={true}
                secondaryPresetId={
                  secondaryPresetId ||
                  (selectedPresetId === BENCHMARK_DEFAULT_PRESET_B
                    ? BENCHMARK_DEFAULT_PRESET_A
                    : BENCHMARK_DEFAULT_PRESET_B)
                }
                onApplyPreset={handleSelectPreset}
                onSelectSecondaryPreset={handleSelectSecondaryPreset}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToVehicles={handleNavigateToVehicles}
                onClose={() => handleSelectTab('overview')}
                standalone
              />
            )}

            {/* TAB 5: PRE-PURCHASE INSPECTION CHECKLIST (PPI) */}
            {activeTab === 'checklist' && (
              <PreInspectionChecklist
                presetId={selectedPresetId || BENCHMARK_DEFAULT_PRESET_A}
                hasSelectedVehicle={true}
                onSelectPreset={handleSelectPreset}
                onNavigateToObd={handleNavigateToObd}
                onNavigateToHybridObd={handleNavigateToHybridObd}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToRiskBracket={handleNavigateToRiskBracket}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToCompare={handleNavigateToCompare}
                onNavigateToVehicles={handleNavigateToVehicles}
                standalone
              />
            )}

            {/* TAB 5A: 5-STEP VISUAL CAR FINDER QUIZ */}
            {activeTab === 'finder' && (
              <CarFinderQuiz
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToCompare={handleNavigateToCompare}
              />
            )}

            {/* TAB 5B: SMART BUYER & OWNER TOOLS HUB */}
            {SMART_TOOL_TABS.includes(activeTab) && (
              <SmartBuyerToolsHub
                activeToolTab={activeTab}
                onSelectToolTab={handleSelectTab}
                selectedPresetId={selectedPresetId}
                hasSelectedVehicle={hasSelectedVehicle}
                onSelectPreset={handleSelectPreset}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToObd={handleNavigateToObd}
                onNavigateToChecklist={handleNavigateToChecklist}
                onNavigateToCompare={handleNavigateToCompare}
                onNavigateToSellerDossier={(dossierPath) => {
                  const parsed = parseSellerDossierPath(dossierPath);
                  if (parsed) {
                    setActiveDossierSlug(parsed.slug);
                    setActiveTabState('dossier');
                    setIsNotFoundRoute(false);
                    navigate(dossierPath);
                  }
                }}
              />
            )}

            {/* TAB 5C: PUBLIC SHAREABLE SELLER SERVICE DOSSIER (/dossier/:slug) */}
            {activeTab === 'dossier' && (
              <PublicSellerDossierPage
                dossierSlug={activeDossierSlug}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToChecklist={handleNavigateToChecklist}
              />
            )}

            {/* TAB 5D: 9:16 SHORTS / TIKTOK / REDDIT VIRAL CONTENT STUDIO (/studio) */}
            {activeTab === 'studio' && <ViralContentStudioPage />}

            {/* SUBPAGE: COMPLETE BRAND & MODEL HTML VEHICLE DIRECTORY & BRAND HUBS */}
            {activeTab === 'vehicles' && (
              <VehiclesCatalogPage
                activeBrandSlug={activeBrandSlug}
                onNavigateToBrand={handleNavigateToVehicles}
                onSelectPreset={handleSelectPreset}
                onNavigateToTco={handleNavigateToPresetTco}
                onNavigateToRisk={handleNavigateToRiskMatrix}
                onNavigateToChecklist={handleNavigateToChecklist}
              />
            )}

            {/* SUBPAGE: BLOG & AUTOMOTIVE FIELD NOTES */}
            {activeTab === 'blog' && (
              <BlogPage
                onNavigateToTco={() => handleSelectTab('tco')}
                onNavigateToRisk={() => handleSelectTab('risk')}
                onNavigateToObd={() => handleSelectTab('obd')}
              />
            )}

            {/* SUBPAGE: METHODOLOGY & WHITE PAPER */}
            {(activeTab === 'methodology' || activeTab === 'reviews') && (
              <TechnicalMethodologyGuide onOpenLegalModal={handleOpenLegalModal} />
            )}

            {/* TAB 6: BUYER GUIDES & EDITORIAL INSIGHTS */}
            {activeTab === 'guides' && (
              <GuidesPage
                activeSlug={activeGuideSlug}
                onSelectGuide={handleSelectGuide}
                onNavigateTab={handleSelectTab}
              />
            )}

            {/* TAB 7: STANDALONE ABOUT US & METHODOLOGY PAGE */}
            {activeTab === 'about' && (
              <AboutPage onNavigateTab={handleSelectTab} />
            )}

            {/* TAB 8: STANDALONE CONTACT US PAGE */}
            {activeTab === 'contact' && (
              <ContactPage onNavigateTab={handleSelectTab} onOpenLegalModal={handleOpenLegalModal} />
            )}
          </Suspense>
        </div>
        )}

        {/* Subtle 1-Line Legal Notice Directly Below Main Calculator Workspace */}
        <p
          data-testid="workspace-legal-notice"
          className="text-[11px] font-sans text-muted dark:text-zinc-400 text-center leading-relaxed px-4 py-2.5 rounded-xl border border-zinc-200/70 dark:border-zinc-800/70 bg-surface-subtle/60 dark:bg-zinc-900/40"
        >
          {WORKSPACE_LEGAL_NOTICE_LINE}
        </p>

        {/* Global Bottom Section (FAQ Accordion, Minimalist Footer, Modals) */}
        <Footer
          onSelectTab={handleSelectTab}
          onSelectPreset={handleNavigateToPresetTco}
          onSelectObdCode={handleNavigateToObd}
          onSelectHybridObd={handleNavigateToHybridObd}
          onNavigateToVehicles={handleNavigateToVehicles}
          onOpenLegalModal={handleOpenLegalModal}
          onOpenCookiePreferences={() => handleOpenLegalModal('cookies')}
          hideFaq={isDirectLegalPath || activeTab === 'overview' || activeTab === 'methodology'}
          hideVinBanner
          selectedPresetId={selectedPresetId}
          hasSelectedVehicle={hasSelectedVehicle}
        />
      </main>

      {/* Global Cmd+K / Ctrl+K Command Palette */}
      <CommandPaletteDialog
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onSelectTab={handleSelectTab}
        onSelectPreset={handleSelectPreset}
        onSelectObdCode={handleNavigateToObd}
      />

      {/* Comprehensive Legal & Regulatory Modal Suite (only rendered as overlay when opened via #hash) */}
      {activeLegalModal && !isDirectLegalPath && (
        <LegalModal
          activePolicy={activeLegalModal}
          onSelectPolicy={handleSelectLegalPolicy}
          onClose={handleCloseLegalModal}
          onOpenCookieSettings={() => handleSelectLegalPolicy('cookies')}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <UnitProvider>
        <GarageProvider>
          <DriveLedgerWorkspace />
        </GarageProvider>
      </UnitProvider>
    </ThemeProvider>
  );
}
