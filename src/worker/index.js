/**
 * DriveLedger v3.0 | Cloudflare Worker Edge SSR, Regional Hreflang, Regulatory & D1 API Entrypoint
 *
 * Follows Cloudflare Workers production best practices:
 * - Zero module-level mutable request state
 * - Explicit structured JSON observability logging
 * - Direct `env.ASSETS` static asset shell hydration (zero extra origin hops)
 * - Unobstructed 200 OK raw HTML responses for Googlebot, OAI-SearchBot, ClaudeBot & PerplexityBot
 * - Server-side UK DVSA MOT / US NHTSA lookup proxy & Smart Hybrid Give-to-Get D1 invoices API
 */

import {
  resolveEdgeSeoDocument,
  applyEdgeSsrToTemplate,
  renderDynamicOgSvg,
} from '../seo/regionalSsrEngine.js';
import { resolveCountryToRegion } from '../data/regionalMarkets.js';
import {
  CARVERTICAL_EXCLUSIVE_VIN_PARTNER,
  assertCarVerticalExclusivity,
} from '../config/monetizationConfig.js';
import {
  handleGovTelemetryRequest,
  handleGovVehicleLookupRequest,
  runScheduledGovSync,
} from './govTelemetryApi.js';
import {
  handleGetCommunityInvoices,
  handlePostCommunityInvoice,
} from './communityInvoicesApi.js';
import {
  handleRequestMagicLink,
  handleVerifyMagicLink,
  handleGarageCloudSync,
  handlePublicSellerDossierRequest,
  handleLiveForumBadgeRequest,
  handleInboundEmailInvoice,
  runDailyGarageAlertDispatch,
} from './garageCloudApi.js';

function logStructured(level, event, fields = {}) {
  console.log(
    JSON.stringify({
      level,
      event,
      ts: new Date().toISOString(),
      ...fields,
    })
  );
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    try {
      // 1. Edge Health & Regional Geo-Detection Diagnostic Endpoint
      if (url.pathname === '/api/health') {
        const cfCountry =
          request.cf?.country || request.headers.get('CF-IPCountry') || null;
        const detectedRegion = resolveCountryToRegion(cfCountry, 'US');
        assertCarVerticalExclusivity();

        return new Response(
          JSON.stringify({
            ok: true,
            service: 'driveledger-edge-ssr',
            version: '3.0.0',
            detectedCountry: cfCountry,
            detectedRegion,
            carVerticalExclusive: CARVERTICAL_EXCLUSIVE_VIN_PARTNER,
            hasD1Binding: Boolean(env?.DB),
            hasDvsaMotKey: Boolean(env?.DVSA_MOT_API_KEY),
          }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
            },
          }
        );
      }

      // 1b. Official Regulatory Authority Telemetry & Live VIN / UK MOT Lookup APIs
      if (url.pathname === '/api/gov/telemetry' && method === 'GET') {
        return handleGovTelemetryRequest(request, env, ctx);
      }

      if (url.pathname === '/api/gov/lookup' && method === 'GET') {
        return handleGovVehicleLookupRequest(request, env, ctx);
      }

      // 1c. Smart Hybrid "Give-to-Get" Community Invoices API (D1 + P5-P95 Outlier Quarantine)
      if (url.pathname === '/api/invoices') {
        if (method === 'GET') {
          return handleGetCommunityInvoices(request, env);
        }
        if (method === 'POST') {
          return handlePostCommunityInvoice(request, env);
        }
        return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
          status: 405,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      // 1d. Phase 3 Cloud Digital Garage (Passwordless Magic Link, Sync, Email-to-Log, Seller Dossier & Live Forum Badge)
      if (url.pathname === '/api/garage/auth/request-link' && method === 'POST') {
        return handleRequestMagicLink(request, env);
      }

      if (url.pathname === '/api/garage/auth/verify' && method === 'POST') {
        return handleVerifyMagicLink(request, env);
      }

      if (url.pathname === '/api/garage/sync' && (method === 'GET' || method === 'POST')) {
        return handleGarageCloudSync(request, env);
      }

      if (url.pathname === '/api/garage/inbound-invoice' && method === 'POST') {
        return handleInboundEmailInvoice(request, env);
      }

      const dossierApiMatch = url.pathname.match(/^\/api\/dossier\/([^/]+)$/);
      if (dossierApiMatch && method === 'GET') {
        return handlePublicSellerDossierRequest(request, env, dossierApiMatch[1]);
      }

      const badgeApiMatch = url.pathname.match(/^\/api\/badge\/([^/]+)\.svg$/i);
      if (badgeApiMatch && (method === 'GET' || method === 'HEAD')) {
        return handleLiveForumBadgeRequest(request, badgeApiMatch[1]);
      }

      if (method !== 'GET' && method !== 'HEAD') {
        return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
          status: 405,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }

      // 2. Dynamic Open Graph Preview Cards (/og/*)
      if (url.pathname.startsWith('/og/')) {
        const svg = renderDynamicOgSvg(url.pathname, url.searchParams);
        return new Response(method === 'HEAD' ? null : svg, {
          status: 200,
          headers: {
            'content-type': 'image/svg+xml; charset=utf-8',
            'cache-control': 'public, max-age=86400, s-maxage=604800',
            'x-content-type-options': 'nosniff',
          },
        });
      }

      // 3. Sitemap XML Files — serve directly from static assets with strict XML content-type
      if (/^\/sitemap(?:-[a-z0-9]+)?\.xml$/i.test(url.pathname)) {
        if (env?.ASSETS?.fetch) {
          const assetRes = await env.ASSETS.fetch(request);
          if (assetRes.ok) {
            const headers = new Headers(assetRes.headers);
            headers.set('content-type', 'application/xml; charset=utf-8');
            headers.set('cache-control', 'public, max-age=3600, s-maxage=14400');
            return new Response(method === 'HEAD' ? null : assetRes.body, {
              status: 200,
              headers,
            });
          }
        }
      }

      // 4. Regional Edge SSR (/us/*, /uk/*, /eu/*) & Legacy Market-Aware 301 Redirects
      const doc = resolveEdgeSeoDocument(url.pathname, url.searchParams);
      if (!doc) {
        if (env?.ASSETS?.fetch) {
          return env.ASSETS.fetch(request);
        }
        return new Response('Not Found', { status: 404 });
      }

      if (doc.status === 301 && doc.redirectTo) {
        const targetUrl = `${url.origin}${doc.redirectTo}${url.search}`;
        logStructured('info', 'regional_seo_redirect', {
          from: url.pathname,
          to: doc.redirectTo,
          ua: request.headers.get('user-agent') || '',
        });
        return new Response(null, {
          status: 301,
          headers: {
            location: targetUrl,
            'cache-control': 'public, max-age=86400',
          },
        });
      }

      // Fetch base SPA HTML shell from Static Assets
      let templateHtml = '<!DOCTYPE html><html lang="en"><head><title>DriveLedger</title><meta name="description" content="" /><link rel="canonical" href="https://mydriveledger.com/" /></head><body><div id="root"></div></body></html>';
      if (env?.ASSETS?.fetch) {
        const shellReq = new Request(new URL('/index.html', url.origin).toString(), {
          method: 'GET',
        });
        const shellRes = await env.ASSETS.fetch(shellReq);
        if (shellRes.ok) {
          templateHtml = await shellRes.text();
        }
      }

      if (doc.status === 404) {
        const notFoundHtml = applyEdgeSsrToTemplate(templateHtml, {
          title: 'Page Not Found (404) | DriveLedger',
          description: 'The requested vehicle configuration or regional route does not exist.',
          canonicalUrl: `${url.origin}/`,
          robots: 'noindex, nofollow',
          htmlLang: 'en',
        });
        return new Response(method === 'HEAD' ? null : notFoundHtml, {
          status: 404,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'x-robots-tag': 'noindex, nofollow',
          },
        });
      }

      const renderedHtml = applyEdgeSsrToTemplate(templateHtml, doc);
      return new Response(method === 'HEAD' ? null : renderedHtml, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
          'x-driveledger-region': doc.region || 'US',
          'x-robots-tag': doc.robots || 'index, follow',
          vary: 'Accept-Encoding',
        },
      });
    } catch (err) {
      logStructured('error', 'edge_ssr_exception', {
        path: url.pathname,
        message: err instanceof Error ? err.message : String(err),
      });
      if (env?.ASSETS?.fetch) {
        return env.ASSETS.fetch(request);
      }
      return new Response('Internal Server Error', { status: 500 });
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const cronExpr = controller?.cron || 'weekly';
        if (cronExpr === '0 7 * * *') {
          const alertRes = await runDailyGarageAlertDispatch(env);
          logStructured('info', 'daily_garage_alerts_complete', {
            cron: cronExpr,
            ...alertRes,
          });
          return;
        }
        const govRes = await runScheduledGovSync(env);
        const alertRes = await runDailyGarageAlertDispatch(env);
        logStructured('info', 'scheduled_gov_and_alert_sync_complete', {
          cron: cronExpr,
          ...govRes,
          alertsQueued: alertRes.alertsQueued,
        });
      })()
    );
  },
};
