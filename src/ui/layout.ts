import type { SiteInfo } from '../../shared/types';
import { openAnalyticsPreferences } from '../analytics';
import { navigate } from '../router';
import { $, html, setHTML, store } from './dom';
import { icon } from './icons';

export type Theme = 'dark' | 'light';

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function setTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  store.set('theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#faf6ef' : '#15120f');
  window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
}

export function renderChrome(site: SiteInfo): void {
  setHTML(
    $('#site-header')!,
    html`
      <div class="container header-inner">
        <a href="/" class="brand" aria-label="${site.name} home">
          <span class="brand-mark" aria-hidden="true">${icon('guitar', 22)}</span>
          <span class="brand-name">${site.name}</span>
        </a>
        <nav class="main-nav" aria-label="Main">
          <a href="/songs" data-nav="/songs">Songs</a>
          <a href="/artists" data-nav="/artists">Artists</a>
          <a href="/setlists" data-nav="/setlists">Setlists</a>
        </nav>
        <form class="header-search" role="search" action="/songs">
          <label class="sr-only" for="q">Search songs</label>
          ${icon('search', 16)}
          <input id="q" name="q" type="search" placeholder="Search songs, artists…" autocomplete="off" />
          <kbd class="kbd-hint" aria-hidden="true">/</kbd>
        </form>
        <button class="icon-btn theme-toggle" type="button" aria-label="Toggle colour theme">
          <span class="when-dark">${icon('sun')}</span><span class="when-light">${icon('moon')}</span>
        </button>
      </div>`,
  );
  setHTML(
    $('#site-footer')!,
    html`
      <div class="container footer-inner">
        <p><strong>${site.name}</strong> — ${site.description}</p>
        <p class="footer-links">
          <a href="/rss.xml" data-external>${icon('rss', 14)} RSS</a>
          <a href="https://github.com/ivansostarko/chords-app" target="_blank" rel="noopener">${icon('github', 14)} Source</a>
          <a href="/admin">Admin</a>
          <a href="/privacy-policy">Privacy</a>
          <a href="/terms-of-use">Terms</a>
          ${site.google_analytics_id || site.microsoft_clarity_id ? html`<button type="button" class="linklike" data-act="analytics-settings">Cookie settings</button>` : ''}
        </p>
      </div>`,
  );

  $('.theme-toggle')!.addEventListener('click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
  $('[data-act="analytics-settings"]')?.addEventListener('click', openAnalyticsPreferences);
  const form = $('.header-search') as HTMLFormElement;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = (form.elements.namedItem('q') as HTMLInputElement).value.trim();
    navigate(q ? `/songs?q=${encodeURIComponent(q)}` : '/songs');
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
      e.preventDefault();
      ($('#q') as HTMLInputElement).focus();
    }
  });
}

export function markActiveNav(path: string): void {
  document.body.classList.toggle('is-admin', path.startsWith('/admin'));
  const analyticsPreferences = document.querySelector<HTMLElement>('[data-act="analytics-settings"]');
  if (analyticsPreferences) analyticsPreferences.hidden = path.startsWith('/admin');
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-nav]')) {
    a.classList.toggle('is-active', path.startsWith(a.dataset.nav!));
  }
  const q = $('#q') as HTMLInputElement | null;
  if (q && path === '/songs') q.value = new URLSearchParams(location.search).get('q') ?? '';
}
