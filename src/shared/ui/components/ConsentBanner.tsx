import React, { useState } from 'react';
import { getPublicConfig } from '@/config/env';
import { acceptAnalytics, hasAnalyticsConsent } from '@/analytics';
import styles from '../styles/ConsentBanner.module.css';

/**
 * Minimal bottom banner asking user to accept analytics.
 * - Renders only if a GA Measurement ID is present
 * - Persists acceptance in localStorage under 'ehub_ga_consent' = 'granted'
 */
export default function ConsentBanner() {
  const [visible, setVisible] = useState(
    () => Boolean(getPublicConfig().gaMeasurementId) && !hasAnalyticsConsent(),
  );

  if (!visible) return null;

  return (
    <div className={styles.banner} role="dialog" aria-live="polite" aria-label="Analytics consent">
      <div className={styles.text}>
        We use anonymized analytics to improve Earthquake Hub. No personally identifiable information is collected.
      </div>
      <div className={styles.btnGroup}>
        <button
          className={`${styles.btn} ${styles.accept}`}
          onClick={() => {
            acceptAnalytics();
            setVisible(false);
          }}
        >
          Accept analytics
        </button>
        <button className={`${styles.btn} ${styles.later}`} onClick={() => setVisible(false)}>
          Maybe later
        </button>
      </div>
    </div>
  );
}

