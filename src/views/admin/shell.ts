import { api, ApiError } from '../../api';
import { navigate } from '../../router';
import { site } from '../../state';
import { html, setHTML, store, type Raw } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { currentTheme, setTheme } from '../../ui/layout';

let cachedUser: { username: string } | null = null;

/** Ensures an admin session exists, otherwise redirects to the login page. */
export async function requireAuth(): Promise<{ username: string } | null> {
  if (cachedUser) return cachedUser;
  try {
    cachedUser = await api.auth.me();
    store.set('isAdmin', true);
    return cachedUser;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      store.set('isAdmin', false);
      navigate(`/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`, true);
      return null;
    }
    throw err;
  }
}

export function setUser(u: { username: string } | null): void {
  cachedUser = u;
  store.set('isAdmin', !!u);
}

/** Handles 401s from admin API calls made after the initial auth check (expired session). */
export function handleAdminError(err: unknown): never {
  if (err instanceof ApiError && err.status === 401) {
    setUser(null);
    navigate(`/admin/login?next=${encodeURIComponent(location.pathname)}`, true);
  }
  throw err;
}

const NAV = [
  { href: '/admin', label: 'Dashboard', icon: 'home', exact: true },
  { href: '/admin/posts', label: 'Songs', icon: 'music' },
  { href: '/admin/artists', label: 'Artists', icon: 'music' },
  { href: '/admin/albums', label: 'Albums', icon: 'folder' },
  { href: '/admin/setlists', label: 'Setlists', icon: 'list' },
  { href: '/admin/settings', label: 'Settings', icon: 'settings' },
];

export function adminLayout(outlet: HTMLElement, active: string, content: Raw): HTMLElement {
  const path = location.pathname;
  setHTML(
    outlet,
    html`
      <div class="admin">
        <aside class="admin-side">
          <a class="brand" href="/admin">${icon('guitar', 20)}<span class="brand-name">${site.name}</span><span class="badge">admin</span></a>
          <nav class="admin-nav" aria-label="Admin">
            ${NAV.map(
              (n) => html`<a href="${n.href}" class="${(n.exact ? path === n.href : path.startsWith(n.href)) || active === n.href ? 'is-active' : ''}">${icon(n.icon, 17)}<span>${n.label}</span></a>`,
            )}
            <a href="/admin/posts/new" class="admin-new">${icon('plus', 17)}<span>New song</span></a>
          </nav>
          <div class="admin-side-foot">
            <a href="/" title="View site">${icon('external', 16)}<span>View site</span></a>
            <button type="button" class="linklike" data-act="theme">${icon(currentTheme() === 'dark' ? 'sun' : 'moon', 16)}<span>Theme</span></button>
            <button type="button" class="linklike" data-act="logout">${icon('logout', 16)}<span>Log out</span></button>
          </div>
        </aside>
        <main class="admin-main" id="admin-main">${content}</main>
      </div>`,
  );
  outlet.querySelector('[data-act="logout"]')!.addEventListener('click', async () => {
    await api.auth.logout().catch(() => {});
    setUser(null);
    navigate('/admin/login');
  });
  outlet.querySelector('[data-act="theme"]')!.addEventListener('click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
  return outlet.querySelector('#admin-main')!;
}
