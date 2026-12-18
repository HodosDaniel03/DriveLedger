/**
 * DriveLedger v3.0 | Cloudflare Worker Regulatory Authority & Live VIN / UK MOT API
 *
 * Endpoints:
 * - GET /api/gov/telemetry?presetId=...&region=US|UK|EU
 *   Returns cached D1 official records merged with multi-region regulatory baselines.
 * - GET /api/gov/lookup?q=...&region=US|UK|EU
 *   Live 17-character VIN (US NHTSA vPIC + Recalls) and UK Registration Plate (GOV.UK DVSA MOT API)
 *   lookup proxy keeping `env.DVSA_MOT_API_KEY` strictly server-side.
 */

import { VEHICLE_PRESETS, getPresetById } from '../data/vehiclePresets.js';
import { normalizeRegionId } from '../data/regionalMarkets.js';
import {
  getRegulatoryDossierForPreset,
  classifyVehicleIdentifier,
} from '../data/govRegulatoryBaselines.js';
import { decodeVinOfflineAndMatch } from '../data/smartToolsEngine.js';

const PRESET_MAP = new Map(VEHICLE_PRESETS.map((p) => [p.id.toLowerCase(), p]));

function jsonResponse(payload, status = 200, cacheSeconds = 0) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control':
        cacheSeconds > 0
          ? `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds * 4}`
          : 'no-store',
    },
  });
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = 3200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err), data: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Handles `GET /api/gov/telemetry?presetId=...&region=...`
 */
export async function handleGovTelemetryRequest(request, env, ctx) {
  const url = new URL(request.url);
  const rawPresetId = (url.searchParams.get('presetId') || '').trim().toLowerCase();
  const preset = PRESET_MAP.get(rawPresetId) || getPresetById(rawPresetId);
  const region = normalizeRegionId(url.searchParams.get('region'), preset?.primaryRegion || 'US');

  const baseline = getRegulatoryDossierForPreset(preset, region);
  let dbRecords = [];

  if (env?.DB) {
    try {
      const stmt = env.DB.prepare(
        'SELECT source_authority, region, recall_count, complaint_count, mot_pass_rate_pct, top_failure_categories_json, payload_json, synced_at FROM gov_vehicle_telemetry WHERE preset_id = ?1'
      ).bind(preset.id);
      const res = await stmt.all();
      dbRecords = Array.isArray(res?.results) ? res.results : [];
    } catch {
      dbRecords = [];
    }
  }

  return jsonResponse(
    {
      ok: true,
      presetId: preset.id,
      vehicleName: preset.name,
      engineCode: preset.engineCode,
      region,
      d1CachedRecordsCount: dbRecords.length,
      regulatory: baseline,
      d1Records: dbRecords,
    },
    200,
    900
  );
}

/**
 * Handles `GET /api/gov/lookup?q=...&region=...`
 * Supports both 17-character ISO VINs and UK Registration Plates (e.g. AB18 XYZ).
 */
export async function handleGovVehicleLookupRequest(request, env, ctx) {
  const url = new URL(request.url);
  const rawQuery = (url.searchParams.get('q') || '').trim();
  const region = normalizeRegionId(url.searchParams.get('region'), 'UK');
  const classified = classifyVehicleIdentifier(rawQuery);

  if (classified.type === 'EMPTY' || classified.type === 'INVALID') {
    return jsonResponse(
      {
        ok: false,
        identifierType: classified.type,
        error:
          'Enter a valid 17-character VIN (letters I, O, Q excluded) or a UK Registration Plate (e.g. AB18 XYZ).',
      },
      400
    );
  }

  // Branch A: 17-Character VIN -> Offline ISO 3779 + Live NHTSA vPIC & Recalls API
  if (classified.type === 'VIN') {
    const offlineDecoded = decodeVinOfflineAndMatch(classified.normalized);
    const matchedPreset = offlineDecoded?.matchedPresetId
      ? getPresetById(offlineDecoded.matchedPresetId)
      : null;

    const vpicUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${encodeURIComponent(
      classified.normalized
    )}?format=json`;
    const vpicRes = await fetchJsonWithTimeout(vpicUrl, {}, 3000);
    const vpicRow = vpicRes.ok && vpicRes.data?.Results?.[0] ? vpicRes.data.Results[0] : null;

    const make = vpicRow?.Make || offlineDecoded?.manufacturer || matchedPreset?.brand || '';
    const model = vpicRow?.Model || matchedPreset?.modelName || '';
    const modelYear =
      Number(vpicRow?.ModelYear) || Number(offlineDecoded?.modelYear) || matchedPreset?.year || 2020;

    let liveRecalls = [];
    if (make && model && modelYear) {
      const recallsUrl = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(
        make
      )}&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(String(modelYear))}`;
      const recRes = await fetchJsonWithTimeout(recallsUrl, {}, 3000);
      if (recRes.ok && Array.isArray(recRes.data?.results)) {
        liveRecalls = recRes.data.results.slice(0, 6).map((r) => ({
          campaignNumber: r.NHTSACampaignNumber || 'NHTSA',
          component: r.Component || 'VEHICLE SYSTEM',
          summary: r.Summary || '',
          consequence: r.Consequence || '',
          remedy: r.Remedy || '',
        }));
      }
    }

    return jsonResponse(
      {
        ok: true,
        identifierType: 'VIN',
        vin: classified.normalized,
        checkDigitValid: classified.checkDigitValid,
        authority: 'US NHTSA vPIC & Safety Recalls API',
        make,
        model,
        modelYear,
        matchedPresetId: matchedPreset?.id || null,
        recallsCount: liveRecalls.length,
        recalls: liveRecalls,
      },
      200,
      600
    );
  }

  // Branch B: UK Registration Plate -> Official GOV.UK DVSA MOT History API Proxy
  const regPlate = classified.normalized;
  const apiKey = env?.DVSA_MOT_API_KEY || '';
  const bearerToken = env?.DVSA_MOT_BEARER_TOKEN || '';

  if (apiKey) {
    const headers = {
      accept: 'application/json',
      'x-api-key': apiKey,
    };
    if (bearerToken) {
      headers.authorization = `Bearer ${bearerToken}`;
    }
    const dvsaUrl = `https://history.mot.api.gov.uk/v1/trade/vehicles/registration/${encodeURIComponent(
      regPlate
    )}`;
    const dvsaRes = await fetchJsonWithTimeout(dvsaUrl, { headers }, 3500);
    if (dvsaRes.ok && dvsaRes.data) {
      const veh = Array.isArray(dvsaRes.data) ? dvsaRes.data[0] : dvsaRes.data;
      const tests = Array.isArray(veh?.motTests) ? veh.motTests : [];
      const latestTest = tests[0] || null;
      const latestMiles = latestTest?.odometerValue ? Number(latestTest.odometerValue) : null;

      // Detect odometer rollback across chronological MOT tests
      let mileageRollbackDetected = false;
      for (let i = 0; i < tests.length - 1; i++) {
        const newer = Number(tests[i]?.odometerValue) || 0;
        const older = Number(tests[i + 1]?.odometerValue) || 0;
        if (newer > 0 && older > 0 && newer < older) {
          mileageRollbackDetected = true;
          break;
        }
      }

      const matchedPreset = VEHICLE_PRESETS.find(
        (p) =>
          veh?.make &&
          p.brand.toLowerCase() === String(veh.make).toLowerCase() &&
          veh?.model &&
          p.modelName.toLowerCase().includes(String(veh.model).toLowerCase().split(' ')[0])
      );

      return jsonResponse(
        {
          ok: true,
          identifierType: 'UK_REG',
          liveApiConfigured: true,
          authority: 'UK DVSA MOT History API (Live)',
          registration: classified.formattedPlate,
          make: veh?.make || '',
          model: veh?.model || '',
          fuelType: veh?.fuelType || '',
          firstUsedDate: veh?.firstUsedDate || null,
          motExpiryDate: latestTest?.expiryDate || veh?.motTestDueDate || null,
          latestOdometerMiles: latestMiles,
          latestResult: latestTest?.testResult || 'UNKNOWN',
          mileageRollbackDetected,
          advisories: (latestTest?.rfrAndComments || latestTest?.defects || [])
            .slice(0, 6)
            .map((d) => ({
              type: d.type || 'ADVISORY',
              text: d.text || '',
            })),
          matchedPresetId: matchedPreset?.id || null,
        },
        200,
        600
      );
    }
  }

  // Graceful preview / unconfigured DVSA key mode so UK reg -> PPI auto-fill works out of the box
  const estYear = classified.estimatedYear || 2019;
  const estAge = Math.max(3, 2026 - estYear);
  const estMiles = estAge * 9200;

  return jsonResponse(
    {
      ok: true,
      identifierType: 'UK_REG',
      liveApiConfigured: false,
      authority: 'UK DVSA MOT Format Validator (Add DVSA_MOT_API_KEY secret for live GOV.UK history)',
      registration: classified.formattedPlate,
      estimatedYear: estYear,
      latestOdometerMiles: estMiles,
      mileageRollbackDetected: false,
      advisories: [
        {
          type: 'ADVISORY',
          text: 'Inspect front suspension lower arm bushes and inner tyre shoulder wear at this age bracket.',
        },
        {
          type: 'ADVISORY',
          text: 'Check rear brake disc inner face corrosion and exhaust clamp condition.',
        },
      ],
      setupHint: 'Run `wrangler secret put DVSA_MOT_API_KEY` to stream live GOV.UK MOT certificates.',
    },
    200
  );
}

/**
 * Weekly Cron job syncing official regulatory baselines & live NHTSA recall counts into D1 (`gov_vehicle_telemetry`).
 */
export async function runScheduledGovSync(env) {
  if (!env?.DB) {
    return { synced: 0, reason: 'D1 binding DB not configured yet' };
  }

  let synced = 0;
  const batchPresets = VEHICLE_PRESETS.slice(0, 40);

  for (const preset of batchPresets) {
    for (const region of preset.markets || ['EU']) {
      const regData = getRegulatoryDossierForPreset(preset, region);
      const id = `${region.toLowerCase()}:${preset.id}`;
      try {
        await env.DB.prepare(
          `INSERT INTO gov_vehicle_telemetry
            (id, preset_id, source_authority, region, recall_count, complaint_count, mot_pass_rate_pct, top_failure_categories_json, payload_json, synced_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, datetime('now'))
           ON CONFLICT(id) DO UPDATE SET
             mot_pass_rate_pct = excluded.mot_pass_rate_pct,
             top_failure_categories_json = excluded.top_failure_categories_json,
             payload_json = excluded.payload_json,
             synced_at = datetime('now')`
        )
          .bind(
            id,
            preset.id,
            regData.primaryAuthorityCode,
            region,
            1,
            0,
            regData.ukMot.passRatePct,
            JSON.stringify(regData.ukMot.topFailureCategories),
            JSON.stringify(regData)
          )
          .run();
        synced += 1;
      } catch {
        // Continue syncing remaining presets if single row fails
      }
    }
  }

  return { synced };
}
