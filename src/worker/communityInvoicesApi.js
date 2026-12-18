/**
 * DriveLedger v3.0 | Cloudflare Worker D1 Community Invoices API ("Smart Hybrid Give-to-Get")
 *
 * Endpoints:
 * - GET  /api/invoices?presetId=...&region=US|UK|EU&unlocked=0|1
 * - POST /api/invoices
 */

import { VEHICLE_PRESETS, getPresetById } from '../data/vehiclePresets.js';
import { getRegionSeoConfig, normalizeRegionId } from '../data/regionalMarkets.js';
import {
  getInvoiceAssemblyById,
  evaluateInvoiceOutlierStatus,
  buildHybridCommunityLedgerResponse,
} from '../data/communityInvoiceSeed.js';

const PRESET_MAP = new Map(VEHICLE_PRESETS.map((p) => [p.id.toLowerCase(), p]));
const ALLOWED_TIERS = new Set(['diy', 'independent', 'dealer']);

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export async function handleGetCommunityInvoices(request, env) {
  const url = new URL(request.url);
  const rawPresetId = (url.searchParams.get('presetId') || '').trim().toLowerCase();
  const preset = PRESET_MAP.get(rawPresetId) || getPresetById(rawPresetId);
  const region = normalizeRegionId(url.searchParams.get('region'), preset.primaryRegion || 'US');
  const unlocked = url.searchParams.get('unlocked') === '1';

  let dbRows = [];
  if (env?.DB) {
    try {
      const res = await env.DB.prepare(
        `SELECT id, preset_id, engine_code, region, assembly_id, workshop_tier,
                parts_amount_local, labor_amount_local, amount_local, currency_code,
                amount_usd_norm, odometer_km, repair_year, diy_difficulty,
                is_verified_receipt, is_outlier_quarantined, created_at
         FROM community_invoices
         WHERE preset_id = ?1 AND is_outlier_quarantined = 0
         ORDER BY created_at DESC
         LIMIT 50`
      )
        .bind(preset.id)
        .all();
      dbRows = Array.isArray(res?.results) ? res.results : [];
    } catch {
      dbRows = [];
    }
  }

  const ledger = buildHybridCommunityLedgerResponse({
    preset,
    regionId: region,
    dbRows,
    unlocked,
  });

  return jsonResponse(ledger, 200);
}

export async function handlePostCommunityInvoice(request, env) {
  let body;
  try {
    const rawText = await request.text();
    if (rawText.length > 16384) {
      return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
    }
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  // Honeypot anti-bot check (forms guide §8)
  if (body?.website_honeypot && String(body.website_honeypot).trim() !== '') {
    return jsonResponse({ ok: true, isOutlierQuarantined: true }, 200);
  }

  const rawPresetId = String(body?.presetId || '').trim().toLowerCase();
  const preset = PRESET_MAP.get(rawPresetId);
  if (!preset) {
    return jsonResponse({ ok: false, error: 'Unknown vehicle model presetId' }, 400);
  }

  const region = normalizeRegionId(body?.region, preset.primaryRegion || 'US');
  const regCfg = getRegionSeoConfig(region);
  const assembly = getInvoiceAssemblyById(String(body?.assemblyId || ''));
  const rawTier = String(body?.workshopTier || 'independent').toLowerCase();
  const workshopTier = ALLOWED_TIERS.has(rawTier) ? rawTier : 'independent';

  const amountLocal = Number(body?.amountLocal);
  if (!Number.isFinite(amountLocal) || amountLocal <= 0) {
    return jsonResponse({ ok: false, error: 'Repair amount must be a positive number' }, 400);
  }

  const odometerKm = Math.max(0, Math.min(1200000, Math.round(Number(body?.odometerKm) || 100000)));
  const currentYear = new Date().getUTCFullYear();
  const repairYear = Math.max(2005, Math.min(currentYear + 1, Math.round(Number(body?.repairYear) || currentYear)));
  const diyDifficulty = Math.max(1, Math.min(5, Math.round(Number(body?.diyDifficulty) || assembly.diyDifficulty)));
  const isVerifiedReceipt = body?.hasReceiptReference || body?.isVerifiedReceipt ? 1 : 0;

  const amountUsdNorm = +(amountLocal / (regCfg.currencyRate || 1)).toFixed(2);
  const outlierCheck = evaluateInvoiceOutlierStatus({
    assemblyId: assembly.id,
    amountUsdNorm,
    wearFactor: preset.maintenanceWearFactor,
  });

  const partsLocal =
    Number(body?.partsAmountLocal) >= 0
      ? Math.round(Number(body.partsAmountLocal))
      : Math.round(amountLocal * (workshopTier === 'diy' ? 1 : assembly.partsSharePct / 100));
  const laborLocal = Math.max(0, Math.round(amountLocal) - partsLocal);

  const invoiceId = crypto.randomUUID();
  const quarantinedInt = outlierCheck.isOutlierQuarantined ? 1 : 0;

  let persistedToD1 = false;
  if (env?.DB) {
    try {
      await env.DB.prepare(
        `INSERT INTO community_invoices
          (id, preset_id, engine_code, region, assembly_id, workshop_tier,
           parts_amount_local, labor_amount_local, amount_local, currency_code,
           amount_usd_norm, odometer_km, repair_year, diy_difficulty,
           is_verified_receipt, is_outlier_quarantined, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, datetime('now'))`
      )
        .bind(
          invoiceId,
          preset.id,
          preset.engineCode || '',
          region,
          assembly.id,
          workshopTier,
          partsLocal,
          laborLocal,
          Math.round(amountLocal),
          regCfg.currencyCode,
          amountUsdNorm,
          odometerKm,
          repairYear,
          diyDifficulty,
          isVerifiedReceipt,
          quarantinedInt
        )
        .run();
      persistedToD1 = true;
    } catch {
      persistedToD1 = false;
    }
  }

  const submittedRecord = {
    id: invoiceId,
    presetId: preset.id,
    engineCode: preset.engineCode || '',
    region,
    assemblyId: assembly.id,
    assemblyLabel: assembly.label,
    workshopTier,
    partsAmountLocal: partsLocal,
    laborAmountLocal: laborLocal,
    amountLocal: Math.round(amountLocal),
    currencyCode: regCfg.currencyCode,
    currencySymbol: regCfg.currencySymbol,
    amountUsdNorm,
    odometerKm,
    repairYear,
    diyDifficulty,
    isVerifiedReceipt: Boolean(isVerifiedReceipt),
    isOutlierQuarantined: outlierCheck.isOutlierQuarantined,
  };

  return jsonResponse(
    {
      ok: true,
      persistedToD1,
      unlocked: true,
      isOutlierQuarantined: outlierCheck.isOutlierQuarantined,
      outlierReason: outlierCheck.reason,
      invoice: submittedRecord,
    },
    201
  );
}
