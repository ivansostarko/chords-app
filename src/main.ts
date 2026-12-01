import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/main.css';

import { api } from './api';
import { route, startRouter } from './router';
import { site } from './state';
import { markActiveNav, renderChrome } from './ui/layout';
import { categoriesView, artistsView, notFoundView } from './views/browse';
import { homeView } from './views/home';
import { songsView } from './views/songs';

// Heavy views are code-split: ChordSheetJS + renderers load only on song/admin pages.
const songView = () => import('./views/song').then((m) => m.songView());
const dashboardView = () => import('./views/admin/dashboard').then((m) => m.dashboardView());
const loginView = () => import('./views/admin/login').then((m) => m.loginView());
const adminPostsView = () => import('./views/admin/posts').then((m) => m.adminPostsView());
const editorView = () => import('./views/admin/editor').then((m) => m.editorView());
const adminCategoriesView = () => import('./views/admin/categories').then((m) => m.adminCategoriesView());

// Public
route('/', homeView);
route('/songs', () => songsView('all'));
route('/categories', categoriesView);
route('/category/:slug', () => songsView('category'));
route('/artists', artistsView);
route('/song/:slug', songView);
// Admin
route('/admin', dashboardView);
route('/admin/login', loginView);
route('/admin/posts', adminPostsView);
route('/admin/posts/new', editorView);
route('/admin/posts/:id', editorView);
route('/admin/categories', adminCategoriesView);

async function boot(): Promise<void> {
  try {
    Object.assign(site, await api.site());
  } catch {
    /* fall back to defaults */
  }
  renderChrome(site);
  startRouter(document.getElementById('app')!, notFoundView, markActiveNav);
}

void boot();
