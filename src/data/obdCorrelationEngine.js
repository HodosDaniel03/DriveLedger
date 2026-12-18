/**
 * DriveLedger | Multi-OBD-II Fault Correlation & Anti-Upsell Cascade Engine
 *
 * Detects cascading multi-DTC failure chains (e.g., P0128 thermostat blocking DPF
 * regeneration P2002/P2463, P0171 vacuum leak triggering P0300 misfires, or
 * upstream P0300/P0171 poisoning a catalytic converter P0420), deduplicates
 * overlapping diagnostic & teardown labor, orders inspection steps cheapest-first,
 * and suggests powertrain-compatible co-occurring OBD-II codes.
 */

import {
  OBD_CODES,
  LABOR_RATE_TIERS,
  calculateObdWorkshopEstimate,
  buildObdCodeSummary,
} from './obdCodes.js';
import { isObdCompatibleWithVehicle } from './seoMatrixData.js';
import { resolvePowertrainType, POWERTRAIN_TYPES } from './powertrainTypes.js';

const OBD_BY_CODE = new Map(OBD_CODES.map((entry) => [entry.code.toUpperCase(), entry]));

const DIESEL_ONLY_CODES = new Set(['P2002', 'P2463', 'P20EE']);
const PETROL_ONLY_CODES = new Set(['P0455', 'P0442', 'P0420']);

const MIN_OVERLAP_DISCOUNT = 0.22;
const MAX_OVERLAP_DISCOUNT = 0.35;

/**
 * Curated technical domain keywords used to detect shared physical root causes
 * when 2-4 DTCs do not match an explicit cascade rule.
 */
const ROOT_CAUSE_KEYWORDS = [
  'vacuum',
  'pcv',
  'intake',
  'maf',
  'airflow',
  'boost',
  'intercooler',
  'turbo',
  'wastegate',
  'egr',
  'dpf',
  'soot',
  'ash',
  'regen',
  'thermostat',
  'coolant',
  'catalyst',
  'catalytic',
  'exhaust',
  'oxygen',
  'injector',
  'fuel',
  'rail',
  'hpfp',
  'pump',
  'ignition',
  'coil',
  'spark',
  'misfire',
  'carbon',
  'valve',
  'timing',
  'chain',
  'vvt',
  'can',
  'ground',
  'relay',
  'voltage',
  'battery',
  'evap',
  'purge',
  'vapor',
  'canister',
  'sensor',
  'pressure',
  'leak',
  'hose',
  'gasket',
  'sludge',
  'backpressure',
  'actuator',
  'solenoid',
  'mechatronic',
];

/**
 * Real-world multi-DTC cascade rules with ordered cheapest-first inspection steps
 * and workshop anti-upsell warnings.
 */
export const MULTI_CODE_CORRELATION_RULES = Object.freeze([
  {
    id: 'lean-vacuum-misfire-cascade',
    priority: 85,
    requiredClusters: [['P0171'], ['P0300', 'P0301']],
    overlapDiscountPct: 0.28,
    primaryCascadeTitle: 'Unmetered Intake / PCV Vacuum Leak Triggering Lean Misfire',
    sharedRootCauseExplanation:
      'Air entering downstream of the MAF sensor through a cracked breather hose, intake gasket, or torn PCV diaphragm drives Long-Term Fuel Trim past +20% (P0171). The resulting overly lean mixture misfires at idle or cold start (P0300/P0301) even though the ignition coils and oxygen sensors are healthy.',
    antiUpsellWarning:
      'Do not replace oxygen sensors, fuel injectors, or a full set of ignition coils before performing the 2-minute 2,500 RPM fuel-trim test and intake smoke check.',
    orderedInspectionSteps: [
      'Run the 2-minute Idle vs. 2,500 RPM Fuel Trim PID test ($0): if STFT+LTFT drops from >+20% at idle to <+5% at 2,500 RPM, an unmetered vacuum/PCV leak is confirmed.',
      'Listen for whistling around the crankcase PCV oil-separator diaphragm and inspect rubber breather hoses and intake boots ($0-$20 visual check).',
      'Perform a low-pressure intake smoke test ($60-$110 diag) to pinpoint cracked manifold gaskets, brake-booster check valves, or purge lines.',
      'If fuel trims worsen at 2,500 RPM instead of recovering, clean the hot-wire MAF element ($12 cleaner) before replacing spark plugs or coils.',
    ],
  },
  {
    id: 'thermostat-dpf-regen-block-cascade',
    priority: 95,
    requiredClusters: [['P0128'], ['P2002', 'P2463']],
    overlapDiscountPct: 0.31,
    primaryCascadeTitle: 'Stuck-Open Thermostat (<75C) Silently Blocking ECU DPF Active Regeneration',
    sharedRootCauseExplanation:
      'Diesel ECUs enforce a strict minimum coolant temperature threshold (typically 75C-82C) before permitting active DPF soot regeneration. A stuck-open thermostat (P0128) keeps coolant below threshold on highway runs, causing soot mass to accumulate past the warning limit and trip P2002 or P2463.',
    antiUpsellWarning:
      'Never authorize an $1,800+ DPF replacement—or even a standalone forced regeneration—without fixing the stuck-open thermostat first, or the filter will clog again within two weeks.',
    orderedInspectionSteps: [
      'Log Engine Coolant Temp (ECT) vs. Radiator Outlet Temp from a cold start ($0): if the radiator hose warms in lockstep before 85C, the thermostat is mechanically stuck open.',
      'Read DPF Differential Pressure at Key-ON Engine-OFF ($0): confirm 0.0 kPa zero-offset to ensure a drifted G450 pressure sensor is not compounding the fault.',
      'Verify Calculated vs. Measured Soot Mass (g) is below the ~45g thermal lockout ceiling and inspect oil level for diesel fuel dilution.',
      'Replace the faulty thermostat or coolant control valve ($55-$480 parts) first, then clear faults and execute a highway or bi-directional service DPF regeneration.',
    ],
  },
  {
    id: 'underboost-dpf-soot-cascade',
    priority: 92,
    requiredClusters: [['P0299'], ['P2002', 'P2463']],
    overlapDiscountPct: 0.31,
    primaryCascadeTitle: 'Split Intercooler Boost Hose Over-Fueling Soot Into the DPF',
    sharedRootCauseExplanation:
      'A split silicone charge pipe or leaking intercooler coupler (P0299) vents pressurized air after the MAF sensor. The ECU fuels for air mass that never reaches the cylinders, producing heavy black soot that loads the DPF up to 4x faster than normal (P2002/P2463)—or conversely, a plugged DPF creates exhaust backpressure that stalls turbo spool.',
    antiUpsellWarning:
      'Do not replace a $2,000 turbocharger or an $1,800 DPF independently before pressure-testing the charge-air piping and checking DPF differential pressure zero-offset.',
    orderedInspectionSteps: [
      'Log Commanded vs. Actual MAP (kPa) alongside MAF (g/s) during a 2,000-3,500 RPM pull ($0): high MAF with low Actual MAP proves a post-turbo boost leak.',
      'Inspect intercooler hoses, O-rings, and diverter/N75 vacuum lines for oil mist weeping or perform a pressurized charge-pipe leak test ($40-$90).',
      'Check DPF Differential Pressure at Key-ON Engine-OFF (must read 0.0 kPa) and inspect cracked rubber reference hoses before condemning the DPF substrate.',
      'Replace the split boost hose or control solenoid ($65-$280 parts) first, then run a bi-directional DPF service regeneration once boost tracks target.',
    ],
  },
  {
    id: 'egr-dpf-soot-imbalance-cascade',
    priority: 90,
    requiredClusters: [['P0401'], ['P2002', 'P2463']],
    overlapDiscountPct: 0.32,
    primaryCascadeTitle: 'Clogged EGR Valve / Cooler Soot Imbalance Overloading the DPF',
    sharedRootCauseExplanation:
      'Carbon-choked EGR cooler passages or a sticking EGR pintle (P0401) disrupt cylinder air-fuel ratios and prevent the ECU from entering clean DPF regeneration states, driving rapid soot buildup (P2002/P2463). Servicing the EGR cooler and DPF pressure lines together eliminates overlapping turbo/exhaust-bay teardown labor.',
    antiUpsellWarning:
      'Replacing the DPF without clearing plugged EGR cooler passages—or swapping an EGR valve without cleaning the manifold neck—causes both codes to return within 500 miles.',
    orderedInspectionSteps: [
      'Compare Commanded vs. Actual EGR Position (%) while watching MAF (g/s) at warm idle ($0): if EGR opens to 40% without MAF dropping 30%-45%, the cooler passage is plugged.',
      'Verify DPF Differential Pressure at Key-ON Engine-OFF (0.0 kPa) and clear any soot-plugged DPFE/pressure reference ports.',
      'Remove and decarb the EGR valve, intake neck, and EGR cooler passages during one shared exhaust-side teardown.',
      'Reset EGR/DPF learned adaptation values and complete a controlled stationary or highway regeneration after verifying airflow delta.',
    ],
  },
  {
    id: 'fuel-rail-starvation-misfire-cascade',
    priority: 93,
    requiredClusters: [['P0087'], ['P0300', 'P0301']],
    overlapDiscountPct: 0.27,
    primaryCascadeTitle: 'Low Fuel Rail Pressure / HPFP Starvation Causing Load Misfires',
    sharedRootCauseExplanation:
      'When high-pressure fuel rail delivery collapses under throttle demand (P0087) due to a restricted fuel filter, weak in-tank lift pump, or worn HPFP cam follower, combustion chambers run lean and misfire across one or all cylinders (P0300/P0301). Replacing ignition coils will not fix fuel starvation.',
    antiUpsellWarning:
      'Do not replace ignition coils, spark plugs, or a $1,600 HPFP before verifying low-pressure lift-pump supply (4.5-6.0 bar) and inspecting the fuel filter for metallic swarf.',
    orderedInspectionSteps: [
      'Log Fuel Rail Pressure Desired vs. Actual alongside Low-Pressure Lift Pump Duty Cycle (%) ($0): >85% lift-pump duty points to a clogged filter or weak tank pump.',
      'Inspect the fuel filter housing and HPFP metering valve (N290) for micron metal shavings before repeated cranking ($35-$75 inspection).',
      'Replace a restricted fuel filter or failing low-pressure lift pump ($65-$490) before condemning the HPFP or direct injectors.',
      'If supply pressure is healthy, run an injector back-leakage test and check HPFP cam follower wear before ordering injectors or coils.',
    ],
  },
  {
    id: 'fuel-rail-starvation-underboost-cascade',
    priority: 91,
    requiredClusters: [['P0087'], ['P0299']],
    overlapDiscountPct: 0.29,
    primaryCascadeTitle: 'Fuel Rail Starvation Triggering ECU Boost-Cut Limp Mode (Underboost)',
    sharedRootCauseExplanation:
      'To protect lean combustion chambers and pistons when fuel rail pressure drops below target (P0087), the ECU immediately commands the turbo wastegate/VNT actuator wide open to cut cylinder air mass, setting a secondary P0299 underboost code even when the turbocharger itself is mechanically sound.',
    antiUpsellWarning:
      'Never authorize a $2,000 turbocharger replacement while P0087 is active—fix the fuel delivery starvation first so the ECU restores normal boost control.',
    orderedInspectionSteps: [
      'Log Commanded vs. Actual Fuel Rail Pressure and Wastegate Duty Cycle (%) under load ($0): verify whether boost drops immediately after rail pressure sags.',
      'Check Low-Pressure Lift Pump supply pressure and inspect the fuel filter / HPFP metering valve for restriction or metallic debris ($35-$75).',
      'Perform a visual check of charge pipes and N75 vacuum lines only after confirming fuel filter and lift-pump pressure meet spec ($65-$490).',
      'Clear faults after restoring fuel rail pressure and re-log a 3rd-gear pull to confirm Actual MAP tracks Commanded MAP within +/-12 kPa.',
    ],
  },
  {
    id: 'misfire-poisoning-catalyst-cascade',
    priority: 96,
    requiredClusters: [['P0420'], ['P0300', 'P0301']],
    overlapDiscountPct: 0.26,
    primaryCascadeTitle: 'Active Cylinder Misfire Poisoning & Overheating Catalytic Converter',
    sharedRootCauseExplanation:
      'Unburned fuel dumped into the exhaust stream during P0300/P0301 misfires ignites inside the catalytic converter monolith above 1,000C, scorching the cerium/platinum washcoat and triggering P0420. Replacing the converter before curing the misfire destroys the new catalyst rapidly.',
    antiUpsellWarning:
      'Fix the upstream ignition, carbon-coking, or injector misfire (P0300/P0301) BEFORE replacing the catalytic converter—31% of P0420 replacements fail early when upstream faults remain.',
    orderedInspectionSteps: [
      'Read Mode $06 per-cylinder misfire counters ($0) and perform the zero-cost Coil/Plug Swap Test if a single cylinder (P0301) is misfiring.',
      'Graph upstream B1S1 vs. downstream B1S2 oxygen sensors at 2,200 RPM after warmup ($0) to confirm whether B1S2 is truly mirroring B1S1.',
      'Resolve the upstream ignition coil, spark plug, or injector misfire ($45-$460) and inspect the exhaust manifold/flex-pipe for pinhole leaks.',
      'Run a 50-mile readiness drive cycle after fixing the misfire; replace the catalytic converter only if P0420 persists once fuel trims and misfire counts are zero.',
    ],
  },
  {
    id: 'lean-trim-catalyst-cascade',
    priority: 88,
    requiredClusters: [['P0420'], ['P0171']],
    overlapDiscountPct: 0.27,
    primaryCascadeTitle: 'Upstream Lean Fuel Trim / Exhaust Leak Skewing Catalyst Efficiency',
    sharedRootCauseExplanation:
      'A chronic lean condition (P0171) from an intake vacuum leak, torn PCV valve, or pre-B1S2 exhaust flex-pipe leak introduces excess oxygen into the exhaust stream and elevates combustion temperatures, depleting catalyst oxygen-storage margin and triggering P0420.',
    antiUpsellWarning:
      'Never buy a $1,500 catalytic converter while P0171 is stored—repair the intake/PCV vacuum leak or exhaust flange leak upstream BEFORE condemning the catalyst.',
    orderedInspectionSteps: [
      'Run the 2-minute Idle vs. 2,500 RPM Fuel Trim PID test ($0) and graph upstream B1S1 vs. downstream B1S2 O2 sensor voltages.',
      'Smoke-test both the intake tract (for P0171 vacuum/PCV leaks) and the exhaust manifold flex-pipe upstream of B1S2 ($60-$110 combined).',
      'Repair any cracked PCV diaphragm, intake hose, or leaking exhaust flange gasket ($45-$290) before touching the catalytic converter.',
      'Reset fuel-trim adaptations and complete an emissions drive cycle to verify B1S2 stabilizes at 0.65V-0.78V.',
    ],
  },
  {
    id: 'canbus-ground-tcm-limp-cascade',
    priority: 94,
    requiredClusters: [['U0100'], ['P0700']],
    overlapDiscountPct: 0.33,
    primaryCascadeTitle: 'CAN-Bus Voltage Drop / Ground Strap Fault Triggering TCM Limp Mode',
    sharedRootCauseExplanation:
      'P0700 is a generic ECM gateway flag requesting a Module 02 (TCM) scan, while U0100 shows the ECM/TCM lost high-speed CAN-bus telemetry. A weak 12V battery (<9.8V cranking dip), corroded chassis-to-engine ground strap, or failing Terminal 30 relay drops modules offline simultaneously and locks the gearbox in fail-safe.',
    antiUpsellWarning:
      'Never approve a $1,400 ECM replacement or a $2,500+ transmission rebuild before load-testing the 12V battery, chassis ground straps, main relay, and 60-ohm CAN bus termination.',
    orderedInspectionSteps: [
      'Load-test the 12V battery and log Control Module Voltage PID $42 during cranking ($0-$25): dips below 9.8V trigger simultaneous U0100 and P0700 limp faults.',
      'With the 12V battery disconnected, measure resistance across OBD-II DLC Pin 6 and Pin 14 ($0): healthy CAN termination reads 60 ohms (120 ohms indicates an open wire).',
      'Clean and voltage-drop-test engine/gearbox ground straps and swap or load-test the Terminal 30 ECM power relay ($25-$60).',
      'Inspect under-cowl ECM/TCM plugs for water ingress and scan Module 02 directly for specific hydraulic or speed-sensor sub-codes before removing the gearbox pan.',
    ],
  },
  {
    id: 'maf-lean-trim-cascade',
    priority: 82,
    requiredClusters: [['P0101'], ['P0171']],
    overlapDiscountPct: 0.25,
    primaryCascadeTitle: 'Contaminated MAF Sensor or Accordion Boot Leak Skewing Fuel Trims Lean',
    sharedRootCauseExplanation:
      'An oil-fouled hot-wire MAF element or torn intake accordion boot between the MAF and throttle body under-reports incoming air mass (P0101), forcing the ECU to add +20% fuel trim compensation (P0171). Both codes stem from the exact same air-metering path.',
    antiUpsellWarning:
      'Do not replace O2 sensors or install a cheap unbranded $28 aftermarket MAF sensor—clean the OE sensor and inspect the rubber intake boot first.',
    orderedInspectionSteps: [
      'Compare MAF g/s at warm idle (~displacement in liters) and WOT vs. 2,500 RPM fuel-trim behavior ($0).',
      'Inspect the accordion intake duct between the airbox and throttle/turbo inlet for splits or loose clamps ($0-$20).',
      'Clean the OE MAF platinum sensing element with dedicated MAF cleaner spray ($12) and re-check fuel trims.',
      'Smoke-test the intake if trims stay elevated, or replace only with an OE-supplier Bosch/Hitachi MAF sensor ($95-$280).',
    ],
  },
  {
    id: 'evap-purge-lean-cascade',
    priority: 80,
    requiredClusters: [['P0455'], ['P0171']],
    overlapDiscountPct: 0.25,
    primaryCascadeTitle: 'Stuck-Open EVAP Purge Valve Creating Unmetered Intake Vacuum Leak',
    sharedRootCauseExplanation:
      'When the under-hood EVAP canister purge solenoid sticks mechanically open, intake vacuum continuously draws air through the charcoal canister vent line—setting a gross EVAP leak (P0455) while leaning out idle fuel trims (P0171).',
    antiUpsellWarning:
      'Do not pay for a $250 EVAP smoke test or replace O2 sensors before performing the 60-second finger-suction check on the under-hood purge valve.',
    orderedInspectionSteps: [
      'Monitor EVAP Purge Duty Cycle (%) and STFT at warm idle ($0) while pinching or disconnecting the tank-side vapor hose at the purge solenoid.',
      'Verify whether intake suction is felt on the purge valve port at 0% commanded duty ($0 60-second test).',
      'Inspect the fuel filler cap gasket and clean filler-neck lip corrosion ($0-$25).',
      'Replace the stuck-open EVAP purge solenoid ($45-$165) and verify LTFT returns within +/-8%.',
    ],
  },
]);

/**
 * Safely clamps a numeric value to finite bounds.
 */
function clampFinite(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Resolves a labor rate tier safely, defaulting to 'independent'.
 */
function resolveLaborTier(laborTierId) {
  const id = typeof laborTierId === 'string' ? laborTierId.trim().toLowerCase() : '';
  return LABOR_RATE_TIERS.find((t) => t.id === id) || LABOR_RATE_TIERS[1];
}

/**
 * Sanitizes vehicle options passed to calculateObdWorkshopEstimate so extreme
 * or non-finite maintenanceWearFactor values cannot produce NaN/Infinity/negatives.
 */
function buildEstimateOptions(vehicle) {
  if (!vehicle || typeof vehicle !== 'object') return undefined;
  const rawWear = Number(vehicle.maintenanceWearFactor);
  const safeWear = Number.isFinite(rawWear) && rawWear > 0 ? clampFinite(rawWear, 0.5, 3.0, 1.0) : 1.0;
  return { maintenanceWearFactor: safeWear };
}

/**
 * Normalizes and deduplicates up to 4 valid OBD code entries from OBD_CODES.
 */
function normalizeInputCodes(codeStrings) {
  const list = Array.isArray(codeStrings) ? codeStrings : [];
  const seen = new Set();
  const validDossiers = [];
  const invalidCodes = [];
  const truncatedExtraCodes = [];

  for (const item of list) {
    const raw =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object' && typeof item.code === 'string'
        ? item.code
        : '';
    const normalized = raw.trim().toUpperCase();
    if (!normalized) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    const dossier = OBD_BY_CODE.get(normalized);
    if (!dossier) {
      invalidCodes.push(normalized);
      continue;
    }

    if (validDossiers.length < 4) {
      validDossiers.push(dossier);
    } else {
      truncatedExtraCodes.push(normalized);
    }
  }

  return { validDossiers, invalidCodes, truncatedExtraCodes };
}

/**
 * Extracts curated technical keywords from an OBD dossier's rootCauses text.
 */
function extractRootCauseKeywords(dossier) {
  const text = (dossier.rootCauses || [])
    .map((rc) => `${rc.cause || ''} ${rc.componentNote || ''}`.toLowerCase())
    .join(' ');
  const found = new Set();
  for (const kw of ROOT_CAUSE_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}s?\\b`, 'i');
    if (regex.test(text)) {
      found.add(kw);
    }
  }
  return found;
}

/**
 * Finds all explicit MULTI_CODE_CORRELATION_RULES satisfied by the provided code set.
 */
function findMatchingRules(codeSet) {
  const matches = [];
  for (const rule of MULTI_CODE_CORRELATION_RULES) {
    const matchedCodes = [];
    const allClustersSatisfied = rule.requiredClusters.every((cluster) => {
      const hit = cluster.filter((c) => codeSet.has(c));
      if (hit.length > 0) {
        matchedCodes.push(...hit);
        return true;
      }
      return false;
    });
    if (allClustersSatisfied) {
      matches.push({
        rule,
        matchedCodes: Array.from(new Set(matchedCodes)),
        score: matchedCodes.length * 100 + rule.priority,
      });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  return matches;
}

/**
 * Estimates minimum USD repair cost for a single rootCause entry under a tier & wear scale.
 */
function computeRootCauseMinUsd(rc, tier, wearScale) {
  const minParts = Math.max(0, Number(rc?.partsCostUsd?.[0]) || 0) * tier.partsMarkupFactor * wearScale;
  const minLabor = Math.max(0, Number(rc?.laborHours?.[0]) || 0) * tier.rateUsdPerHr * wearScale;
  return Math.max(0, Math.round(minParts + minLabor));
}

/**
 * Builds 3 concrete cheapest-first inspection steps for a single OBD dossier.
 */
function buildSingleCodeSteps(dossier, tier, wearScale) {
  const pids = (dossier.liveTelemetryCheck?.pidsToMonitor || []).slice(0, 2).join(' and ');
  const steps = [
    `Verify live OBD-II telemetry (${pids || 'freeze-frame PIDs'}) ($0): ${
      dossier.liveTelemetryCheck?.baselineValues || 'confirm baseline values before ordering parts.'
    }`,
  ];

  const sortedCauses = [...(dossier.rootCauses || [])].sort(
    (a, b) => computeRootCauseMinUsd(a, tier, wearScale) - computeRootCauseMinUsd(b, tier, wearScale)
  );
  for (const rc of sortedCauses.slice(0, 2)) {
    const minCost = computeRootCauseMinUsd(rc, tier, wearScale);
    steps.push(`Inspect/test for ${rc.cause} (from ~$${minCost}): ${rc.componentNote || 'verify before replacement.'}`);
  }
  return steps.slice(0, 5);
}

/**
 * Builds 3-5 cheapest-first inspection steps dynamically from 2-4 OBD dossiers.
 */
function buildDynamicInspectionSteps(dossiers, tier, wearScale) {
  const allPids = Array.from(
    new Set(dossiers.flatMap((d) => (d.liveTelemetryCheck?.pidsToMonitor || []).slice(0, 2)))
  ).slice(0, 4);

  const steps = [
    `Capture one combined OBD-II live PID & freeze-frame log (${
      allPids.join(', ') || 'fuel trims, coolant temp, rail/boost pressure'
    }) ($0): isolate whether a single upstream sensor or leak is triggering multiple codes.`,
  ];

  const candidateCauses = [];
  for (const dossier of dossiers) {
    for (const rc of dossier.rootCauses || []) {
      const minCostUsd = computeRootCauseMinUsd(rc, tier, wearScale);
      candidateCauses.push({
        code: dossier.code,
        cause: rc.cause,
        note: rc.componentNote,
        minCostUsd,
      });
    }
  }

  candidateCauses.sort((a, b) => a.minCostUsd - b.minCostUsd);

  const seenPrefixes = new Set();
  for (const item of candidateCauses) {
    if (steps.length >= 4) break;
    const key = `${item.code}:${item.cause.slice(0, 24).toLowerCase()}`;
    if (seenPrefixes.has(key)) continue;
    seenPrefixes.add(key);
    steps.push(
      `[${item.code}] Check ${item.cause} (starting ~$${item.minCostUsd}): ${
        item.note || 'rule out low-cost wear items first.'
      }`
    );
  }

  if (steps.length < 3) {
    steps.push(
      'Perform a physical under-hood visual and wiring/hose integrity inspection across shared intake, cooling, and ground points before authorizing major parts.'
    );
  }

  steps.push(
    'Clear stored fault codes and complete a verified readiness drive cycle after resolving the lowest-cost root cause before approving secondary replacements.'
  );

  return steps.slice(0, 5);
}

/**
 * Analyzes shared system categories and root-cause keywords for dynamic correlation.
 */
function analyzeDynamicOverlap(dossiers) {
  const categoryCounts = new Map();
  for (const d of dossiers) {
    const cat = d.systemCategory || 'Powertrain Diagnostics';
    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
  }
  const sharedCategories = Array.from(categoryCounts.entries())
    .filter(([, count]) => count >= 2)
    .map(([cat]) => cat);

  const keywordCounts = new Map();
  for (const d of dossiers) {
    const kws = extractRootCauseKeywords(d);
    for (const kw of kws) {
      keywordCounts.set(kw, (keywordCounts.get(kw) || 0) + 1);
    }
  }
  const sharedKeywords = Array.from(keywordCounts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([kw]) => kw)
    .slice(0, 6);

  return { sharedCategories, sharedKeywords };
}

/**
 * Ensures vehicle object carries canonical powertrain flags for isObdCompatibleWithVehicle.
 */
function normalizeVehicleForCompatibility(vehicle) {
  if (!vehicle || typeof vehicle !== 'object') return null;
  const pt = resolvePowertrainType(vehicle);
  if (vehicle.powertrain || vehicle.fuelType || typeof vehicle.isEv === 'boolean') {
    return vehicle;
  }
  if (pt === POWERTRAIN_TYPES.EV) return { ...vehicle, isEv: true, powertrain: 'ev', fuelType: 'Electric' };
  if (pt === POWERTRAIN_TYPES.ICE_DIESEL) return { ...vehicle, isEv: false, powertrain: 'diesel', fuelType: 'Diesel' };
  if (pt === POWERTRAIN_TYPES.PHEV || pt === POWERTRAIN_TYPES.HEV) {
    return { ...vehicle, isEv: false, powertrain: 'hybrid', fuelType: 'Hybrid' };
  }
  return { ...vehicle, isEv: false, powertrain: 'gasoline-turbo', fuelType: 'Gasoline' };
}

/**
 * Correlates 0-4 OBD-II diagnostic trouble codes, detecting upstream root-cause
 * cascades, anti-upsell guidance, ordered cheapest-first inspection steps, and
 * deduplicated workshop cost estimates (22%-35% shared labor/diagnostic overlap discount).
 *
 * @param {Array<string|{code: string}>} codeStrings
 * @param {object|null} vehicle
 * @param {'dealership'|'independent'|'diy'} laborTierId
 */
export function correlateMultipleObdCodes(codeStrings = [], vehicle = null, laborTierId = 'independent') {
  const tier = resolveLaborTier(laborTierId);
  const estimateOptions = buildEstimateOptions(vehicle);
  const wearScale = estimateOptions?.maintenanceWearFactor ?? 1.0;
  const { validDossiers, invalidCodes, truncatedExtraCodes } = normalizeInputCodes(codeStrings);

  // 0 valid codes
  if (validDossiers.length === 0) {
    return {
      isMultiCode: false,
      matchType: 'none',
      matchedRuleId: null,
      matchedRuleIds: [],
      codes: [],
      dossiers: [],
      invalidCodes,
      truncatedExtraCodes,
      laborTierId: tier.id,
      laborTierLabel: tier.label,
      primaryCascadeTitle: 'No Valid OBD-II Fault Codes Provided',
      sharedRootCauseExplanation:
        'Select 2 to 4 valid OBD-II trouble codes to analyze cascading fault relationships, inspection order, and shared workshop labor overlap.',
      antiUpsellWarning:
        'Always obtain a full-module OBD-II scan and freeze-frame telemetry snapshot before approving repairs.',
      orderedInspectionSteps: [],
      naiveCombinedEstimateUsd: [0, 0],
      deduplicatedEstimateUsd: [0, 0],
      estimatedOverlapSavingsUsd: 0,
      estimatedOverlapSavingsRangeUsd: [0, 0],
      overlapDiscountPct: 0,
      sharedCategories: [],
      sharedKeywords: [],
    };
  }

  // 1 valid code
  if (validDossiers.length === 1) {
    const dossier = validDossiers[0];
    const est = calculateObdWorkshopEstimate(dossier, tier.id, estimateOptions);
    const minTotal = Math.max(0, Math.round(Number(est.minTotalUsd) || 0));
    const maxTotal = Math.max(minTotal, Math.round(Number(est.maxTotalUsd) || minTotal));
    const summary = buildObdCodeSummary(dossier, vehicle);

    return {
      isMultiCode: false,
      matchType: 'single',
      matchedRuleId: null,
      matchedRuleIds: [],
      codes: [dossier.code],
      dossiers: [dossier],
      invalidCodes,
      truncatedExtraCodes,
      laborTierId: tier.id,
      laborTierLabel: tier.label,
      primaryCascadeTitle: `${dossier.code}: ${dossier.title}`,
      sharedRootCauseExplanation: dossier.liveTelemetryCheck?.diagnosticProtocol || summary.description,
      antiUpsellWarning:
        dossier.liveTelemetryCheck?.costTrapWarning ||
        'Verify live PID telemetry before authorizing component replacement.',
      orderedInspectionSteps: buildSingleCodeSteps(dossier, tier, wearScale),
      naiveCombinedEstimateUsd: [minTotal, maxTotal],
      deduplicatedEstimateUsd: [minTotal, maxTotal],
      estimatedOverlapSavingsUsd: 0,
      estimatedOverlapSavingsRangeUsd: [0, 0],
      overlapDiscountPct: 0,
      sharedCategories: [dossier.systemCategory],
      sharedKeywords: [],
    };
  }

  // 2-4 valid codes
  const codes = validDossiers.map((d) => d.code);
  const codeSet = new Set(codes);

  let naiveMin = 0;
  let naiveMax = 0;
  for (const dossier of validDossiers) {
    const est = calculateObdWorkshopEstimate(dossier, tier.id, estimateOptions);
    naiveMin += Math.max(0, Number(est.minTotalUsd) || 0);
    naiveMax += Math.max(0, Number(est.maxTotalUsd) || 0);
  }
  naiveMin = Math.max(0, Math.round(naiveMin));
  naiveMax = Math.max(naiveMin, Math.round(naiveMax));

  const ruleMatches = findMatchingRules(codeSet);
  const { sharedCategories, sharedKeywords } = analyzeDynamicOverlap(validDossiers);

  let matchType = 'dynamic';
  let matchedRuleId = null;
  let matchedRuleIds = [];
  let primaryCascadeTitle = '';
  let sharedRootCauseExplanation = '';
  let antiUpsellWarning = '';
  let orderedInspectionSteps = [];
  let discountRate = MIN_OVERLAP_DISCOUNT;

  if (ruleMatches.length > 0) {
    const primaryMatch = ruleMatches[0].rule;
    const extraCount = Math.max(0, validDossiers.length - 2);
    matchType = 'rule';
    matchedRuleId = primaryMatch.id;
    matchedRuleIds = ruleMatches.map((m) => m.rule.id);
    primaryCascadeTitle = primaryMatch.primaryCascadeTitle;
    sharedRootCauseExplanation = primaryMatch.sharedRootCauseExplanation;

    if (ruleMatches.length > 1) {
      const secondaryTitles = ruleMatches
        .slice(1)
        .map((m) => m.rule.primaryCascadeTitle)
        .join('; ');
      sharedRootCauseExplanation += ` Additional interacting cascade detected (${secondaryTitles}), compounding the need to resolve the upstream trigger first.`;
    }

    antiUpsellWarning = primaryMatch.antiUpsellWarning;
    orderedInspectionSteps = [...primaryMatch.orderedInspectionSteps].slice(0, 5);
    discountRate = clampFinite(
      primaryMatch.overlapDiscountPct + extraCount * 0.015,
      MIN_OVERLAP_DISCOUNT,
      MAX_OVERLAP_DISCOUNT,
      0.28
    );
  } else {
    const hasSharedCategory = sharedCategories.length > 0;
    const hasSharedKeywords = sharedKeywords.length > 0;
    const extraCount = Math.max(0, validDossiers.length - 2);

    if (hasSharedCategory || hasSharedKeywords) {
      const categoryClause = hasSharedCategory
        ? `shared ${sharedCategories.join(' & ')} subsystem`
        : 'cross-system telemetry overlap';
      const keywordClause = hasSharedKeywords
        ? `common failure vectors (${sharedKeywords.slice(0, 4).join(', ')})`
        : 'overlapping diagnostic access';

      primaryCascadeTitle = hasSharedCategory
        ? `Shared ${sharedCategories[0]} Fault Cluster (${codes.join(' + ')})`
        : `Correlated Multi-System Fault Cluster (${codes.join(' + ')})`;

      sharedRootCauseExplanation = `${codes.join(
        ' and '
      )} exhibit ${categoryClause} with ${keywordClause}. Inspecting the shared physical harness, hoses, and live PIDs in a single bay session eliminates duplicate diagnostic hookups and overlapping teardown labor.`;

      antiUpsellWarning = `Do not authorize separate line-item repairs for ${codes.join(
        ', '
      )} without a unified root-cause telemetry log—resolving the cheapest shared upstream cause often clears secondary codes.`;

      discountRate = clampFinite(
        0.23 + (hasSharedCategory ? 0.03 : 0) + (hasSharedKeywords ? 0.02 : 0) + extraCount * 0.015,
        MIN_OVERLAP_DISCOUNT,
        MAX_OVERLAP_DISCOUNT,
        0.26
      );
    } else {
      primaryCascadeTitle = `Bundled Multi-System Diagnostic Cluster (${codes.join(' + ')})`;
      sharedRootCauseExplanation = `${codes.join(
        ', '
      )} span distinct vehicle subsystems (${Array.from(
        new Set(validDossiers.map((d) => d.systemCategory))
      ).join(
        ', '
      )}). While they likely do not share one mechanical part, bundling OBD-II PID verification, road testing, and shop intake reduces total diagnostic and inspection overlap.`;
      antiUpsellWarning =
        'Prioritize CRITICAL stop-driving faults before emissions-only codes, and insist on a single bundled diagnostic fee rather than per-code scan charges.';
      discountRate = clampFinite(0.22 + extraCount * 0.01, MIN_OVERLAP_DISCOUNT, MAX_OVERLAP_DISCOUNT, 0.22);
    }

    orderedInspectionSteps = buildDynamicInspectionSteps(validDossiers, tier, wearScale);
  }

  const deduplicatedMin = Math.max(0, Math.round(naiveMin * (1 - discountRate)));
  const deduplicatedMax = Math.max(deduplicatedMin, Math.round(naiveMax * (1 - discountRate)));
  const naiveMid = Math.round((naiveMin + naiveMax) / 2);
  const deduplicatedMid = Math.round((deduplicatedMin + deduplicatedMax) / 2);
  const estimatedOverlapSavingsUsd = Math.max(0, naiveMid - deduplicatedMid);
  const minSavings = Math.max(0, naiveMin - deduplicatedMin);
  const maxSavings = Math.max(minSavings, naiveMax - deduplicatedMax);

  return {
    isMultiCode: true,
    matchType,
    matchedRuleId,
    matchedRuleIds,
    codes,
    dossiers: validDossiers,
    invalidCodes,
    truncatedExtraCodes,
    laborTierId: tier.id,
    laborTierLabel: tier.label,
    primaryCascadeTitle,
    sharedRootCauseExplanation,
    antiUpsellWarning,
    orderedInspectionSteps,
    naiveCombinedEstimateUsd: [naiveMin, naiveMax],
    deduplicatedEstimateUsd: [deduplicatedMin, deduplicatedMax],
    estimatedOverlapSavingsUsd,
    estimatedOverlapSavingsRangeUsd: [minSavings, maxSavings],
    overlapDiscountPct: Math.round(discountRate * 100),
    sharedCategories,
    sharedKeywords,
  };
}

/**
 * Suggests 3-4 realistic co-occurring OBD-II codes from OBD_CODES compatible with
 * the supplied vehicle's powertrain (note: pure EVs only have 3 EV-compatible
 * codes total in OBD_CODES, so 2-3 codes are returned without adding ICE codes).
 *
 * @param {string|{code: string}} primaryCode
 * @param {object|null} vehicle
 * @returns {Array<object>} Enriched OBD_CODES dossier objects
 */
export function suggestRelatedObdCodes(primaryCode, vehicle = null) {
  const rawCode =
    typeof primaryCode === 'string'
      ? primaryCode
      : primaryCode && typeof primaryCode === 'object' && typeof primaryCode.code === 'string'
      ? primaryCode.code
      : '';
  const normalizedPrimary = rawCode.trim().toUpperCase();
  const primaryDossier = OBD_BY_CODE.get(normalizedPrimary) || null;
  const primaryKeywords = primaryDossier ? extractRootCauseKeywords(primaryDossier) : new Set();

  const normalizedVehicle = normalizeVehicleForCompatibility(vehicle);
  const vehicleCommonSet = new Set(
    Array.isArray(vehicle?.commonObdCodes)
      ? vehicle.commonObdCodes.map((c) => String(c || '').toUpperCase())
      : []
  );

  const candidates = OBD_CODES.filter((candidate) => {
    if (candidate.code === normalizedPrimary) return false;
    if (normalizedVehicle) {
      return isObdCompatibleWithVehicle(normalizedVehicle, candidate);
    }
    // Without a vehicle, avoid impossible cross-fuel pairings when primaryCode is fuel-specific
    if (DIESEL_ONLY_CODES.has(normalizedPrimary)) {
      return !PETROL_ONLY_CODES.has(candidate.code) && candidate.code !== 'P0A80';
    }
    if (PETROL_ONLY_CODES.has(normalizedPrimary)) {
      return !DIESEL_ONLY_CODES.has(candidate.code);
    }
    return true;
  });

  const scored = candidates.map((candidate, index) => {
    let score = 0;
    let reason = `Shares ${candidate.systemCategory.toLowerCase()} diagnostic context`;
    let hasDirectCascadeRule = false;

    if (normalizedPrimary) {
      const pairMatches = findMatchingRules(new Set([normalizedPrimary, candidate.code]));
      if (pairMatches.length > 0) {
        score += 100 + pairMatches[0].rule.priority * 0.1;
        hasDirectCascadeRule = true;
        reason = pairMatches[0].rule.primaryCascadeTitle;
      }
    }

    if (vehicleCommonSet.has(candidate.code)) {
      score += 40;
      if (!hasDirectCascadeRule) {
        reason = `Frequent model-specific fault alongside ${normalizedPrimary || 'powertrain codes'}`;
      }
    }

    if (primaryDossier && candidate.systemCategory === primaryDossier.systemCategory) {
      score += 25;
      if (!hasDirectCascadeRule && !vehicleCommonSet.has(candidate.code)) {
        reason = `Co-occurring fault in ${candidate.systemCategory}`;
      }
    }

    if (primaryKeywords.size > 0) {
      const candidateKeywords = extractRootCauseKeywords(candidate);
      let sharedCount = 0;
      const sharedList = [];
      for (const kw of candidateKeywords) {
        if (primaryKeywords.has(kw)) {
          sharedCount += 1;
          sharedList.push(kw);
        }
      }
      score += Math.min(30, sharedCount * 10);
      if (!hasDirectCascadeRule && sharedList.length > 0 && score < 50) {
        reason = `Overlapping ${sharedList.slice(0, 2).join('/')} root-cause indicators`;
      }
    }

    // Clinical sibling boosts for codes not paired in an explicit cascade rule
    if (
      (normalizedPrimary === 'P0300' && candidate.code === 'P0301') ||
      (normalizedPrimary === 'P0301' && candidate.code === 'P0300') ||
      (normalizedPrimary === 'P2002' && candidate.code === 'P2463') ||
      (normalizedPrimary === 'P2463' && candidate.code === 'P2002') ||
      (normalizedPrimary === 'P0455' && candidate.code === 'P0442') ||
      (normalizedPrimary === 'P0442' && candidate.code === 'P0455') ||
      (normalizedPrimary === 'P0101' && candidate.code === 'P0113') ||
      (normalizedPrimary === 'P0113' && candidate.code === 'P0101') ||
      (normalizedPrimary === 'P0A80' && candidate.code === 'U0100') ||
      (normalizedPrimary === 'U0100' && candidate.code === 'P0A80')
    ) {
      score += 55;
      if (!hasDirectCascadeRule) {
        reason = `Direct sibling fault frequently stored alongside ${normalizedPrimary}`;
      }
    }

    return {
      candidate,
      score,
      index,
      reason,
      hasDirectCascadeRule,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);

  return scored.slice(0, 4).map(({ candidate, reason, hasDirectCascadeRule }) => ({
    ...candidate,
    correlationReason: reason,
    hasDirectCascadeRule,
  }));
}
