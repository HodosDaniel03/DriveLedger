/**
 * DriveLedger v3.0 | Phase 3 Cloudflare Worker Cloud Garage, Passwordless Magic Link,
 * Daily Event-Driven Alert Cron, Live SVG Forum Badge, Public Seller Dossier & Pro Email-to-Log API
 *
 * Pure Web-Standard Worker handlers (Web Crypto SHA-256 + HMAC-SHA256, D1 SQLite, zero Node built-ins).
 */

import { VEHICLE_PRESETS, getPresetById } from '../data/vehiclePresets.js';
import { normalizeRegionId, getRegionSeoConfig } from '../data/regionalMarkets.js';
import {
  getTodayPlainIso,
  evaluateDueGarageAlerts,
  renderLiveForumBadgeSvg,
  buildPublicSellerDossierPayload,
} from '../data/garageCalendarAndDossierEngine.js';

const PRESET_MAP = new Map(VEHICLE_PRESETS.map((p) => [p.id.toLowerCase(), p]));
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function bytesToHex(uint8) {
  let out = '';
  for (let i = 0; i < uint8.length; i++) {
    out += uint8[i].toString(16).padStart(2, '0');
  }
  return out;
}

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export async function sha256Hex(input) {
  const data = new TextEncoder().encode(String(input));
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(hashBuf));
}

async function signSessionPayload(payloadObj, secret) {
  const encodedPayload = toBase64Url(JSON.stringify(payloadObj));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(encodedPayload)
  );
  const sigHex = bytesToHex(new Uint8Array(sigBuf));
  return `${encodedPayload}.${sigHex}`;
}

export async function verifySessionBearerToken(token, env) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encodedPayload, providedSigHex] = token.split('.');
  if (!encodedPayload || !providedSigHex) return null;

  const secret = env?.MAGIC_LINK_SECRET || 'driveledger-v3-edge-signing-key';
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(encodedPayload)
  );
  const expectedHex = bytesToHex(new Uint8Array(expectedBuf));
  if (expectedHex !== providedSigHex) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload));
    if (!parsed?.sub || !parsed?.email) return null;
    if (Number(parsed.exp) && Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(request) {
  const auth = request.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

async function dispatchTransactionalEmail(env, { to, subject, html, text }) {
  if (env?.RESEND_API_KEY) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: env.ALERT_FROM_EMAIL || 'DriveLedger Garage <alerts@mydriveledger.com>',
          to: [to],
          subject,
          html,
          text,
        }),
      });
      return { sent: res.ok, provider: 'resend' };
    } catch {
      return { sent: false, provider: 'resend' };
    }
  }

  if (env?.EMAIL_WEBHOOK_URL) {
    try {
      const res = await fetch(env.EMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to, subject, html, text }),
      });
      return { sent: res.ok, provider: 'webhook' };
    } catch {
      return { sent: false, provider: 'webhook' };
    }
  }

  return { sent: false, provider: 'preview_unconfigured' };
}

function generateShortPublicSlug(presetId, seedStr) {
  const cleanPreset = String(presetId || 'vehicle')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
  const suffix = String(seedStr || crypto.randomUUID()).replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase();
  return `${cleanPreset}-${suffix}`;
}

async function upsertGarageSnapshotIntoD1(db, userId, snapshot, defaultRegion = 'EU') {
  if (!db || !userId || !snapshot || typeof snapshot !== 'object') {
    return { vehiclesSynced: 0, logsSynced: 0 };
  }

  const savedVehicles = Array.isArray(snapshot.savedVehicles) ? snapshot.savedVehicles.slice(0, 20) : [];
  const serviceLogsByPreset =
    snapshot.serviceLogsByPreset && typeof snapshot.serviceLogsByPreset === 'object'
      ? snapshot.serviceLogsByPreset
      : {};
  const remindersByPreset =
    snapshot.remindersByPreset && typeof snapshot.remindersByPreset === 'object'
      ? snapshot.remindersByPreset
      : {};

  let vehiclesSynced = 0;
  let logsSynced = 0;

  for (const item of savedVehicles) {
    const rawPresetId = String(item?.presetId || item?.id || '').trim().toLowerCase();
    const preset = PRESET_MAP.get(rawPresetId) || getPresetById(rawPresetId);
    if (!preset) continue;

    const region = normalizeRegionId(item.region || defaultRegion, preset.primaryRegion || 'EU');
    const regCfg = getRegionSeoConfig(region);
    const odoMiles = Math.max(0, Number(item.odometerMiles) || preset.defaultOdometerMiles || 48000);
    const odoKm = Math.round(odoMiles * 1.609344);
    const annualKm = Math.round((Number(item.annualDistanceMiles) || preset.annualDistanceMiles || 12000) * 1.609344);
    const priceLocal = Math.round((Number(item.purchasePriceUsd) || preset.purchasePriceUsd || 22000) * regCfg.currencyRate);
    const rem = remindersByPreset[preset.id] || {};
    const vehicleRowId = `gv_${userId.slice(0, 8)}_${preset.id}`.slice(0, 64);
    const shareSlug =
      item.publicShareSlug ||
      rem.publicShareSlug ||
      generateShortPublicSlug(preset.id, `${userId}${preset.id}`);

    await db
      .prepare(
        `INSERT INTO garage_vehicles
          (id, user_id, preset_id, engine_code, vin_or_reg, region, purchase_price_local,
           current_odometer_km, annual_distance_km, urban_share_pct, inspection_due_date,
           insurance_renewal_date, public_share_slug, alerts_enabled, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           vin_or_reg = excluded.vin_or_reg,
           region = excluded.region,
           purchase_price_local = excluded.purchase_price_local,
           current_odometer_km = excluded.current_odometer_km,
           annual_distance_km = excluded.annual_distance_km,
           inspection_due_date = excluded.inspection_due_date,
           insurance_renewal_date = excluded.insurance_renewal_date,
           alerts_enabled = excluded.alerts_enabled,
           updated_at = datetime('now')`
      )
      .bind(
        vehicleRowId,
        userId,
        preset.id,
        preset.engineCode || '',
        String(rem.vinOrReg || item.vinOrReg || '').slice(0, 24),
        region,
        priceLocal,
        odoKm,
        annualKm,
        Number(item.urbanSharePct) || 45,
        rem.inspectionDueDate || item.inspectionDueDate || null,
        rem.insuranceRenewalDate || item.insuranceRenewalDate || null,
        shareSlug,
        rem.alertsEnabled === false ? 0 : 1
      )
      .run();
    vehiclesSynced += 1;

    const logsForVehicle = Array.isArray(serviceLogsByPreset[preset.id])
      ? serviceLogsByPreset[preset.id].slice(0, 40)
      : [];
    for (const log of logsForVehicle) {
      const logId = String(log.id || crypto.randomUUID()).slice(0, 64);
      const logOdoKm = Math.round((Number(log.odometerMiles) || odoMiles) * 1.609344);
      const amountLocal = Math.round((Number(log.costUsd) || 0) * regCfg.currencyRate);
      await db
        .prepare(
          `INSERT OR REPLACE INTO service_logs
            (id, garage_vehicle_id, category, assembly_id, workshop_tier, amount_local,
             currency_code, odometer_km, service_date, notes, receipt_verified, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, datetime('now'))`
        )
        .bind(
          logId,
          vehicleRowId,
          String(log.category || 'maintenance').slice(0, 32),
          log.assemblyId || null,
          String(log.workshopTier || 'independent').slice(0, 24),
          amountLocal,
          regCfg.currencyCode,
          logOdoKm,
          String(log.date || getTodayPlainIso()).slice(0, 10),
          String(log.title ? `${log.title}${log.notes ? ` — ${log.notes}` : ''}` : log.notes || '').slice(0, 280),
          log.receiptVerified ? 1 : 0
        )
        .run();
      logsSynced += 1;
    }
  }

  return { vehiclesSynced, logsSynced };
}

/**
 * 1. `POST /api/garage/auth/request-link`
 * Issues a passwordless Magic Link token storing the user's `localStorage` garage snapshot
 * for seamless lazy-registration migration upon verification.
 */
export async function handleRequestMagicLink(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  if (body?.website_honeypot && String(body.website_honeypot).trim() !== '') {
    return jsonResponse({ ok: true, sent: true }, 200);
  }

  const email = String(body?.email || '').trim().toLowerCase();
  if (!EMAIL_REGEX.test(email) || email.length > 180) {
    return jsonResponse({ ok: false, error: 'Enter a valid email address.' }, 400);
  }

  const region = normalizeRegionId(body?.region, 'EU');
  const rawToken = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
  const tokenHash = await sha256Hex(rawToken);
  const expiresAtIso = new Date(Date.now() + 20 * 60 * 1000).toISOString();
  const snapshotJson = body?.garageSnapshot
    ? JSON.stringify(body.garageSnapshot).slice(0, 65000)
    : null;

  let storedInD1 = false;
  if (env?.DB) {
    try {
      await env.DB.prepare(
        `INSERT INTO magic_link_tokens (token_hash, email, garage_snapshot_json, expires_at, used_at)
         VALUES (?1, ?2, ?3, ?4, NULL)`
      )
        .bind(tokenHash, email, snapshotJson, expiresAtIso)
        .run();
      storedInD1 = true;
    } catch {
      storedInD1 = false;
    }
  }

  const url = new URL(request.url);
  const magicLinkUrl = `${url.origin}/service-log?magic_token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}&reg=${encodeURIComponent(region)}`;
  const emailDispatch = await dispatchTransactionalEmail(env, {
    to: email,
    subject: 'Your DriveLedger Digital Garage Magic Sync Link',
    text: `Sign in and sync your DriveLedger Digital Garage (valid for 20 minutes): ${magicLinkUrl}`,
    html: `<p>Click below to sync your <strong>DriveLedger Digital Garage</strong> across devices (valid for 20 minutes):</p><p><a href="${magicLinkUrl}">Sync My Digital Garage</a></p>`,
  });

  const responsePayload = {
    ok: true,
    email,
    storedInD1,
    deliveryMode: emailDispatch.sent ? emailDispatch.provider : 'instant_preview',
    expiresAt: expiresAtIso,
  };

  // When external transactional email provider is not yet configured, expose instant-verify token for zero-friction preview/testing
  if (!emailDispatch.sent) {
    responsePayload.previewMagicToken = rawToken;
    responsePayload.previewMagicUrl = magicLinkUrl;
  }

  return jsonResponse(responsePayload, 200);
}

/**
 * 2. `POST /api/garage/auth/verify`
 * Verifies a one-time Magic Link token, creates/fetches the user in D1, migrates any attached
 * `localStorage` garage snapshot, and returns an HMAC-signed bearer session token.
 */
export async function handleVerifyMagicLink(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const rawToken = String(body?.token || '').trim();
  const fallbackEmail = String(body?.email || '').trim().toLowerCase();
  const region = normalizeRegionId(body?.region, 'EU');
  if (rawToken.length < 16) {
    return jsonResponse({ ok: false, error: 'Invalid or expired magic link token.' }, 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  let verifiedEmail = fallbackEmail;
  let snapshotObj = body?.garageSnapshot || null;
  let userId = `usr_${(await sha256Hex(verifiedEmail || tokenHash)).slice(0, 20)}`;

  if (env?.DB) {
    const tokenRes = await env.DB.prepare(
      `SELECT token_hash, email, garage_snapshot_json, expires_at, used_at
       FROM magic_link_tokens
       WHERE token_hash = ?1`
    )
      .bind(tokenHash)
      .all();

    const tokenRow = tokenRes?.results?.[0];
    if (!tokenRow) {
      return jsonResponse({ ok: false, error: 'Magic link token not found.' }, 401);
    }
    if (tokenRow.used_at) {
      return jsonResponse({ ok: false, error: 'Magic link token has already been used.' }, 401);
    }
    if (tokenRow.expires_at && Date.now() > Date.parse(tokenRow.expires_at)) {
      return jsonResponse({ ok: false, error: 'Magic link token expired.' }, 401);
    }

    verifiedEmail = tokenRow.email;
    userId = `usr_${(await sha256Hex(verifiedEmail)).slice(0, 20)}`;

    await env.DB.prepare(
      `UPDATE magic_link_tokens SET used_at = datetime('now') WHERE token_hash = ?1`
    )
      .bind(tokenHash)
      .run();

    await env.DB.prepare(
      `INSERT INTO users (id, email, auth_provider, preferred_region, created_at)
       VALUES (?1, ?2, 'magic_link', ?3, datetime('now'))
       ON CONFLICT(email) DO UPDATE SET preferred_region = excluded.preferred_region`
    )
      .bind(userId, verifiedEmail, region)
      .run();

    if (!snapshotObj && tokenRow.garage_snapshot_json) {
      try {
        snapshotObj = JSON.parse(tokenRow.garage_snapshot_json);
      } catch {
        snapshotObj = null;
      }
    }

    if (snapshotObj) {
      await upsertGarageSnapshotIntoD1(env.DB, userId, snapshotObj, region);
    }
  } else if (!EMAIL_REGEX.test(verifiedEmail)) {
    return jsonResponse({ ok: false, error: 'Valid email required in stateless preview mode.' }, 400);
  }

  const secret = env?.MAGIC_LINK_SECRET || 'driveledger-v3-edge-signing-key';
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30-day session
  const sessionToken = await signSessionPayload(
    { sub: userId, email: verifiedEmail, region, exp },
    secret
  );

  return jsonResponse(
    {
      ok: true,
      user: { id: userId, email: verifiedEmail, preferredRegion: region },
      sessionToken,
      expiresAt: new Date(exp).toISOString(),
    },
    200
  );
}

/**
 * 3. `GET /api/garage/sync` & `POST /api/garage/sync`
 * Reads or writes the authenticated user's D1 `garage_vehicles` and `service_logs`.
 */
export async function handleGarageCloudSync(request, env) {
  const bearer = extractBearerToken(request);
  const claims = await verifySessionBearerToken(bearer, env);
  if (!claims) {
    return jsonResponse({ ok: false, error: 'Unauthorized: valid Magic Link session required.' }, 401);
  }

  const method = request.method.toUpperCase();
  if (method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
    }

    const syncStats = env?.DB
      ? await upsertGarageSnapshotIntoD1(
          env.DB,
          claims.sub,
          body?.garageSnapshot || body,
          claims.region || 'EU'
        )
      : { vehiclesSynced: 0, logsSynced: 0 };

    return jsonResponse(
      {
        ok: true,
        userId: claims.sub,
        email: claims.email,
        ...syncStats,
        syncedAt: new Date().toISOString(),
      },
      200
    );
  }

  // GET: Fetch cloud garage vehicles + service logs
  let vehicles = [];
  let serviceLogs = [];
  if (env?.DB) {
    const vehRes = await env.DB.prepare(
      `SELECT id, preset_id, engine_code, vin_or_reg, region, purchase_price_local,
              current_odometer_km, annual_distance_km, urban_share_pct, inspection_due_date,
              insurance_renewal_date, public_share_slug, alerts_enabled, updated_at
       FROM garage_vehicles
       WHERE user_id = ?1
       ORDER BY updated_at DESC`
    )
      .bind(claims.sub)
      .all();
    vehicles = Array.isArray(vehRes?.results) ? vehRes.results : [];

    for (const v of vehicles) {
      const logRes = await env.DB.prepare(
        `SELECT id, garage_vehicle_id, category, assembly_id, workshop_tier, amount_local,
                currency_code, odometer_km, service_date, notes, receipt_verified
         FROM service_logs
         WHERE garage_vehicle_id = ?1
         ORDER BY service_date DESC`
      )
        .bind(v.id)
        .all();
      if (Array.isArray(logRes?.results)) {
        serviceLogs.push(...logRes.results);
      }
    }
  }

  return jsonResponse(
    {
      ok: true,
      user: { id: claims.sub, email: claims.email, region: claims.region },
      vehicles,
      serviceLogs,
    },
    200
  );
}

/**
 * 4. `GET /api/dossier/:slug`
 * Public Seller Service Dossier API resolving D1-verified garage history or stateless snapshot tokens.
 */
export async function handlePublicSellerDossierRequest(request, env, slug) {
  const cleanSlug = decodeURIComponent(String(slug || '').trim());
  const url = new URL(request.url);
  const regionOverride = url.searchParams.get('reg') || null;

  let d1Vehicle = null;
  let d1Logs = [];

  if (env?.DB && cleanSlug && !cleanSlug.startsWith('dl1-')) {
    try {
      const vRes = await env.DB.prepare(
        `SELECT id, preset_id, engine_code, vin_or_reg, region, purchase_price_local,
                current_odometer_km, annual_distance_km, urban_share_pct, inspection_due_date,
                insurance_renewal_date, public_share_slug, updated_at
         FROM garage_vehicles
         WHERE public_share_slug = ?1`
      )
        .bind(cleanSlug)
        .all();
      d1Vehicle = vRes?.results?.[0] || null;

      if (d1Vehicle) {
        const lRes = await env.DB.prepare(
          `SELECT id, category, assembly_id, workshop_tier, amount_local, currency_code,
                  odometer_km, service_date, notes, receipt_verified
           FROM service_logs
           WHERE garage_vehicle_id = ?1
           ORDER BY service_date DESC`
        )
          .bind(d1Vehicle.id)
          .all();
        d1Logs = Array.isArray(lRes?.results) ? lRes.results : [];
      }
    } catch {
      d1Vehicle = null;
    }
  }

  const dossier = buildPublicSellerDossierPayload({
    slug: cleanSlug,
    d1VehicleRow: d1Vehicle,
    d1ServiceLogs: d1Logs,
    regionOverride,
  });

  if (!dossier) {
    return jsonResponse({ ok: false, error: 'Public vehicle service dossier not found.' }, 404);
  }

  return jsonResponse(dossier, 200);
}

/**
 * 5. `GET /api/badge/:id.svg`
 * Serves live Spritmonitor-style dynamic SVG forum signature badges at the Cloudflare Edge.
 */
export function handleLiveForumBadgeRequest(request, rawBadgeId) {
  const url = new URL(request.url);
  const svg = renderLiveForumBadgeSvg({
    presetId: rawBadgeId,
    regionId: url.searchParams.get('reg'),
    odometerMilesOverride: url.searchParams.get('odo'),
    loggedCountOverride: url.searchParams.get('logs'),
  });

  return new Response(request.method.toUpperCase() === 'HEAD' ? null : svg, {
    status: 200,
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=3600, s-maxage=21600',
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * 6. `POST /api/garage/inbound-invoice`
 * DriveLedger Pro ("Email-to-Log") foundation endpoint: ingests structured workshop invoice payloads
 * forwarded via Cloudflare Email Routing and appends a receipt-verified `service_logs` row.
 */
export async function handleInboundEmailInvoice(request, env) {
  const expectedSecret = env?.INBOUND_EMAIL_WEBHOOK_SECRET || '';
  if (expectedSecret) {
    const provided = request.headers.get('x-driveledger-inbound-secret') || '';
    if (provided !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
    }
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const garageVehicleId = String(body?.garageVehicleId || '').trim();
  const amountLocal = Number(body?.amountLocal);
  if (!garageVehicleId || !Number.isFinite(amountLocal) || amountLocal <= 0) {
    return jsonResponse(
      { ok: false, error: 'garageVehicleId and positive amountLocal are required.' },
      400
    );
  }

  const logId = `inbound_${crypto.randomUUID().slice(0, 18)}`;
  const serviceDate = String(body?.serviceDate || getTodayPlainIso()).slice(0, 10);
  const category = String(body?.category || 'repair').slice(0, 32);
  const currencyCode = String(body?.currencyCode || 'EUR').slice(0, 6).toUpperCase();
  const odometerKm = Math.max(0, Math.round(Number(body?.odometerKm) || 100000));
  const notes = String(body?.summary || 'Inbound Email-to-Log Workshop Receipt').slice(0, 280);

  let persisted = false;
  if (env?.DB) {
    try {
      await env.DB.prepare(
        `INSERT INTO service_logs
          (id, garage_vehicle_id, category, assembly_id, workshop_tier, amount_local,
           currency_code, odometer_km, service_date, notes, receipt_verified, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1, datetime('now'))`
      )
        .bind(
          logId,
          garageVehicleId,
          category,
          body?.assemblyId || null,
          String(body?.workshopTier || 'independent').slice(0, 24),
          Math.round(amountLocal),
          currencyCode,
          odometerKm,
          serviceDate,
          notes
        )
        .run();
      persisted = true;
    } catch {
      persisted = false;
    }
  }

  return jsonResponse({ ok: true, logId, receiptVerified: true, persistedToD1: persisted }, 201);
}

/**
 * 7. Daily Cron Job: `runDailyGarageAlertDispatch(env, referenceTodayIso)`
 * Scans `garage_vehicles` with `alerts_enabled = 1`, evaluates the 4 non-spam alert triggers,
 * deduplicates strictly against `alert_deliveries` (`UNIQUE(garage_vehicle_id, alert_type, reference_key)`),
 * and dispatches reminder emails.
 */
export async function runDailyGarageAlertDispatch(env, referenceTodayIso = getTodayPlainIso()) {
  if (!env?.DB) {
    return { scanned: 0, alertsQueued: 0, reason: 'D1 binding DB not configured' };
  }

  const rowsRes = await env.DB.prepare(
    `SELECT gv.id, gv.user_id, gv.preset_id, gv.region, gv.inspection_due_date,
            gv.insurance_renewal_date, gv.alerts_enabled, u.email
     FROM garage_vehicles gv
     JOIN users u ON u.id = gv.user_id
     WHERE gv.alerts_enabled = 1`
  ).all();

  const rows = Array.isArray(rowsRes?.results) ? rowsRes.results : [];
  let alertsQueued = 0;
  let duplicatesSkipped = 0;

  for (const row of rows) {
    const dueList = evaluateDueGarageAlerts(row, referenceTodayIso);
    for (const alert of dueList) {
      const checkRes = await env.DB.prepare(
        `SELECT id FROM alert_deliveries
         WHERE garage_vehicle_id = ?1 AND alert_type = ?2 AND reference_key = ?3`
      )
        .bind(row.id, alert.alertType, alert.referenceKey)
        .all();

      if (Array.isArray(checkRes?.results) && checkRes.results.length > 0) {
        duplicatesSkipped += 1;
        continue;
      }

      const deliveryId = `alrt_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
      await env.DB.prepare(
        `INSERT INTO alert_deliveries (id, garage_vehicle_id, alert_type, reference_key, sent_at)
         VALUES (?1, ?2, ?3, ?4, datetime('now'))`
      )
        .bind(deliveryId, row.id, alert.alertType, alert.referenceKey)
        .run();

      await dispatchTransactionalEmail(env, {
        to: row.email,
        subject: alert.subject,
        text: alert.summary,
        html: `<p>${alert.summary}</p><p><a href="https://mydriveledger.com/service-log">Manage your DriveLedger Digital Garage alerts</a></p>`,
      });
      alertsQueued += 1;
    }
  }

  return {
    scanned: rows.length,
    alertsQueued,
    duplicatesSkipped,
    evaluatedDate: referenceTodayIso,
  };
}
