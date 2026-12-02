import type { SiteInfo } from '../shared/types';
import { $, html, setHTML, store } from './ui/dom';

type Consent = 'unset' | 'granted' | 'denied';
type Gtag = (...args: unknown[]) => void;
interface ClarityFn {
  (...args: unknown[]): void;
  q?: unknown[][];
}

declare global {
  interface Window {
    dataLayer?: unknown[][];
    gtag?: Gtag;
    clarity?: ClarityFn;
  }
}

const CONSENT_KEY = 'analyticsConsent';
let settings: Pick<SiteInfo, 'google_analytics_id' | 'microsoft_clarity_id'> = {
  google_analytics_id: '',
  microsoft_clarity_id: '',
};
let googleLoaded = '';
let clarityLoaded = '';

function consent(): Consent {
  const value = store.get<Consent>(CONSENT_KEY, 'unset');
  return value === 'granted' || value === 'denied' ? value : 'unset';
}

function closePrompt(): void {
  $('#analytics-consent')?.remove();
}

function updateConsent(consentValue: Exclude<Consent, 'unset'>): void {
  store.set(CONSENT_KEY, consentValue);
  closePrompt();
  if (consentValue === 'granted') {
    loadConfiguredTrackers();
    trackPageView(`${location.pathname}${location.search}`);
  } else {
    window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
    window.clarity?.('consent', false);
  }
}

function showPrompt(): void {
  closePrompt();
  const prompt = document.createElement('aside');
  prompt.id = 'analytics-consent';
  prompt.className = 'analytics-consent';
  prompt.setAttribute('aria-label', 'Analytics preferences');
  setHTML(
    prompt,
    html`<div class="analytics-consent__copy"><strong>Optional analytics</strong>
      <p>With your permission, this site uses Google Analytics and/or Microsoft Clarity to understand site usage. <a href="/privacy-policy">Read the privacy policy</a>.</p></div>
      <div class="analytics-consent__actions">
        <button class="btn btn-ghost" type="button" data-consent="denied">Reject</button>
        <button class="btn btn-primary" type="button" data-consent="granted">Accept</button>
      </div>`,
  );
  prompt.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-consent]');
    if (button?.dataset.consent === 'granted' || button?.dataset.consent === 'denied') {
      updateConsent(button.dataset.consent);
    }
  });
  document.body.append(prompt);
}

function loadConfiguredTrackers(): void {
  if (settings.google_analytics_id) {
    if (googleLoaded !== settings.google_analytics_id) {
      googleLoaded = settings.google_analytics_id;
      window.dataLayer ??= [];
      window.gtag = (...args: unknown[]) => window.dataLayer!.push(args);
      window.gtag('js', new Date());
      window.gtag('config', settings.google_analytics_id, { send_page_view: false, anonymize_ip: true });
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(settings.google_analytics_id)}`;
      document.head.append(script);
    }
    window.gtag?.('consent', 'update', { analytics_storage: 'granted' });
  }

  if (settings.microsoft_clarity_id) {
    if (clarityLoaded !== settings.microsoft_clarity_id) {
      clarityLoaded = settings.microsoft_clarity_id;
      const clarity: ClarityFn = (...args) => clarity.q!.push(args);
      clarity.q = [];
      window.clarity = clarity;
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${encodeURIComponent(settings.microsoft_clarity_id)}`;
      document.head.append(script);
    }
    window.clarity?.('consent', true);
  }
}

export function configureAnalytics(siteSettings: SiteInfo, options: { suppressPrompt?: boolean } = {}): void {
  settings = {
    google_analytics_id: siteSettings.google_analytics_id,
    microsoft_clarity_id: siteSettings.microsoft_clarity_id,
  };
  if (!settings.google_analytics_id && !settings.microsoft_clarity_id) {
    closePrompt();
    window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
    window.clarity?.('consent', false);
    return;
  }
  const choice = consent();
  if (choice === 'granted') {
    if (options.suppressPrompt) pauseAnalytics();
    else loadConfiguredTrackers();
    closePrompt();
  } else if (choice === 'unset') {
    if (options.suppressPrompt) closePrompt();
    else if (!$('#analytics-consent')) showPrompt();
  } else {
    closePrompt();
  }
}

export function openAnalyticsPreferences(): void {
  if (location.pathname.startsWith('/admin') || (!settings.google_analytics_id && !settings.microsoft_clarity_id)) return;
  store.set(CONSENT_KEY, 'unset');
  showPrompt();
}

export function trackPageView(path: string): void {
  if (consent() !== 'granted') return;
  window.gtag?.('event', 'page_view', {
    page_path: path,
    page_location: new URL(path, settingsUrl()).href,
    page_title: document.title,
  });
}

export function pauseAnalytics(): void {
  window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
  window.clarity?.('consent', false);
}

function settingsUrl(): string {
  return document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href || location.origin;
}
