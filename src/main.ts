import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/main.css';

import { configureAnalytics, pauseAnalytics, trackPageView } from './analytics';
import { api } from './api';
import { route, startRouter } from './router';
import { site } from './state';
import { markActiveNav, renderChrome } from './ui/layout';
import { artistsView, notFoundView } from './views/browse';
import { homeView } from './views/home';
import { songsView } from './views/songs';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.error('Could not register the offline app worker', error);
    });
  });
}

// Heavy views are code-split: ChordSheetJS + renderers load only on song/admin pages.
const songView = () => import('./views/song').then((m) => m.songView());
const dashboardView = () => import('./views/admin/dashboard').then((m) => m.dashboardView());
const loginView = () => import('./views/admin/login').then((m) => m.loginView());
const adminPostsView = () => import('./views/admin/posts').then((m) => m.adminPostsView());
const editorView = () => import('./views/admin/editor').then((m) => m.editorView());
const adminArtistsView = () => import('./views/admin/artists').then((m) => m.adminArtistsView());
const setlistsView = () => import('./views/setlists').then((m) => m.setlistsView());
const performanceView = () => import('./views/setlists').then((m) => m.performanceView());
const adminSetlistsView = () => import('./views/admin/setlists').then((m) => m.adminSetlistsView());
const adminAlbumsView = () => import('./views/admin/albums').then((m) => m.adminAlbumsView());
const adminSettingsView = () => import('./views/admin/settings').then((m) => m.adminSettingsView());
const legalView = () => import('./views/legal');
const albumsView = () => import('./views/albums').then((m) => m.albumsView());
const albumView = () => import('./views/albums').then((m) => m.albumView());

// Public
route('/', homeView);
route('/songs', () => songsView('all'));
route('/categories', artistsView);
route('/category/:slug', () => songsView('category'));
route('/artists', artistsView);
route('/albums', albumsView);
route('/album/:slug', albumView);
route('/setlists', setlistsView);
route('/setlist/:slug', performanceView);
route('/privacy-policy', () => legalView().then((m) => m.legalView('privacy')));
route('/terms-of-use', () => legalView().then((m) => m.legalView('terms')));
route('/song/:slug', songView);
// Admin
route('/admin', dashboardView);
route('/admin/login', loginView);
route('/admin/posts', adminPostsView);
route('/admin/posts/new', editorView);
route('/admin/posts/:id', editorView);
route('/admin/artists', adminArtistsView);
route('/admin/setlists', adminSetlistsView);
route('/admin/albums', adminAlbumsView);
route('/admin/settings', adminSettingsView);

async function boot(): Promise<void> {
  try {
    Object.assign(site, await api.site());
  } catch {
    /* fall back to defaults */
  }
  configureAnalytics(site, { suppressPrompt: location.pathname.startsWith('/admin') });
  renderChrome(site);
  startRouter(document.getElementById('app')!, notFoundView, (path) => {
    markActiveNav(path);
    if (path.startsWith('/admin')) pauseAnalytics();
    else {
      configureAnalytics(site);
      const currentPath = `${location.pathname}${location.search}`;
      window.setTimeout(() => trackPageView(currentPath), 0);
    }
  });
}

void boot();
