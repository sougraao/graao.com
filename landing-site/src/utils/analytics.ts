export type AnalyticsEventName =
  | 'marketing_page_view'
  | 'hero_cta_click'
  | 'secondary_cta_click'
  | 'navigation_item_click'
  | 'white_label_lab_started'
  | 'white_label_color_changed'
  | 'white_label_logo_added'
  | 'white_label_preview_changed'
  | 'white_label_lab_completed'
  | 'product_journey_interacted'
  | 'ai_demo_started'
  | 'ai_demo_message_sent'
  | 'revenue_simulator_started'
  | 'revenue_simulator_completed'
  | 'solution_builder_started'
  | 'solution_builder_completed'
  | 'industry_selected'
  | 'pricing_viewed'
  | 'plan_selected'
  | 'faq_opened'
  | 'signup_started'
  | 'signup_completed'
  | 'contact_cta_clicked';

export type ConsentStatus = 'pending' | 'accepted' | 'essential_only';

const CONSENT_STORAGE_KEY = 'graao_analytics_consent_v1';

export function getAnalyticsConsent(): ConsentStatus {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw === 'accepted' || raw === 'essential_only') return raw;
  } catch {
    // Storage unavailable
  }
  return 'pending';
}

export function setAnalyticsConsent(status: 'accepted' | 'essential_only'): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, status);
  } catch {
    // Storage unavailable
  }
}

/**
 * Dispatches anonymized product interaction telemetry strictly without PII,
 * conversation bodies, uploaded logos, or agency names.
 */
export function trackEvent(
  name: AnalyticsEventName,
  metadata?: Record<string, string | number | boolean>
): void {
  const consent = getAnalyticsConsent();
  if (consent !== 'accepted') return;

  const sanitizedMeta: Record<string, string | number | boolean> = {};
  if (metadata) {
    for (const [key, val] of Object.entries(metadata)) {
      if (typeof val === 'string' && val.length > 64) continue;
      sanitizedMeta[key] = val;
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('graao:analytics', {
        detail: {
          event: name,
          timestamp: Date.now(),
          path: window.location.pathname,
          ...sanitizedMeta,
        },
      })
    );
  }
}
