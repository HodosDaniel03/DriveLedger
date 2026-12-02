/**
 * Google Funding Choices (IAB TCF v2.2 CMP) Integration Helper
 *
 * DriveLedger relies exclusively on Google's certified Privacy & Messaging CMP
 * (`fundingchoicesmessages.google.com`) for EEA, UK, Switzerland (GDPR), and US state
 * privacy consent dialogs. Custom non-TCF cookie banners are intentionally disabled.
 */

export const COOKIE_CONSENT_STORAGE_KEY = 'driveledger_cookie_consent';

export function isGoogleCmpPresent() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.googlefc ||
    typeof window.__tcfapi === 'function' ||
    typeof window.__gpp === 'function' ||
    typeof window.__uspapi === 'function'
  );
}

export function openPrivacySettings(fallbackCallback) {
  if (typeof window !== 'undefined') {
    // 1. Direct call if window.googlefc.showRevocationMessage is already available
    if (window.googlefc && typeof window.googlefc.showRevocationMessage === 'function') {
      try {
        window.googlefc.showRevocationMessage();
        return true;
      } catch (_err) {
        // Fall back if exception thrown
      }
    }

    // 2. Queue via callbackQueue if window.googlefc is present or loading,
    //    with a short timeout fallback in case Google CMP has no active message for the visitor's region/state
    if (window.googlefc && typeof window.googlefc === 'object') {
      window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
      let handled = false;
      const fallbackTimer =
        typeof setTimeout === 'function'
          ? setTimeout(() => {
              if (!handled) {
                handled = true;
                if (typeof fallbackCallback === 'function') {
                  fallbackCallback();
                }
              }
            }, 600)
          : null;

      try {
        window.googlefc.callbackQueue.push({
          CONSENT_DATA_READY: () => {
            if (handled) return;
            handled = true;
            if (fallbackTimer && typeof clearTimeout === 'function') {
              clearTimeout(fallbackTimer);
            }
            if (window.googlefc && typeof window.googlefc.showRevocationMessage === 'function') {
              try {
                window.googlefc.showRevocationMessage();
                return;
              } catch (_innerErr) {
                // Fall through to fallbackCallback
              }
            }
            if (typeof fallbackCallback === 'function') {
              fallbackCallback();
            }
          },
        });
        return true;
      } catch (_err) {
        if (fallbackTimer && typeof clearTimeout === 'function') {
          clearTimeout(fallbackTimer);
        }
      }
    }
  }

  // 3. Fallback (e.g. open Cookie Policy modal) if Google CMP is blocked or unavailable
  if (typeof fallbackCallback === 'function') {
    fallbackCallback();
  }
  return false;
}

export default function CookieConsentBanner() {
  return null;
}
