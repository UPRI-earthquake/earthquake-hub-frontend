import { getPublicConfig } from './config/env';

const CONSENT_KEY = 'ehub_ga_consent';

export function hasAnalyticsConsent() {
  try {
    return window.localStorage.getItem(CONSENT_KEY) === 'granted';
  } catch {
    return false;
  }
}

export function acceptAnalytics() {
  window.gtag?.('consent', 'update', { analytics_storage: 'granted' });
  try {
    window.localStorage.setItem(CONSENT_KEY, 'granted');
  } catch {
    // Consent still applies for this page if browser storage is unavailable.
  }
}

export function startAnalytics() {
  const { gaMeasurementId } = getPublicConfig();
  if (!gaMeasurementId) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };

  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: hasAnalyticsConsent() ? 'granted' : 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted',
    wait_for_update: 500,
  });
  window.gtag('js', new Date());
  window.gtag('config', gaMeasurementId);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`;
  document.head.appendChild(script);
}

export function trackEvent(name, params = {}) {
  try {
    window.gtag?.('event', name, params);
  } catch (_) {}
}
