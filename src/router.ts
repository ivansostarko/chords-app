/** Minimal History-API router. Routes are matched in order; `:param` segments are captured. */
export interface RouteContext {
  params: Record<string, string>;
  query: URLSearchParams;
  path: string;
}

export interface View {
  /** Render into the outlet. May be async. */
  render(outlet: HTMLElement, ctx: RouteContext): void | Promise<void>;
  /** Called before navigating away. */
  destroy?(): void;
  /** Return false (or a message) to block navigation, e.g. unsaved changes. */
  canLeave?(): boolean;
}

type ViewFactory = () => View | Promise<View>;
interface Route {
  pattern: RegExp;
  keys: string[];
  factory: ViewFactory;
}

const routes: Route[] = [];
let current: View | null = null;
let outletEl: HTMLElement;
let notFound: ViewFactory;
let onChange: (path: string) => void = () => {};
let loaderTimer = 0;
let loaderFinishTimer = 0;

export function route(path: string, factory: ViewFactory): void {
  const keys: string[] = [];
  const pattern = new RegExp(
    '^' + path.replace(/\/:([a-zA-Z_]+)/g, (_, k: string) => (keys.push(k), '/([^/]+)')).replace(/\/$/, '') + '/?$',
  );
  routes.push({ pattern, keys, factory });
}

export function startRouter(outlet: HTMLElement, fallback: ViewFactory, changed: (path: string) => void): void {
  outletEl = outlet;
  notFound = fallback;
  onChange = changed;
  window.addEventListener('popstate', () => void resolve());
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest('a');
    if (!a || a.target || a.hasAttribute('download') || a.dataset.external !== undefined) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    if (/\.(xml|txt)$/.test(url.pathname) || url.pathname.startsWith('/api/')) return;
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  });
  void resolve();
}

export function navigate(to: string, replace = false): void {
  if (current?.canLeave && !current.canLeave()) return;
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  void resolve();
}

let token = 0;
async function resolve(): Promise<void> {
  const myToken = ++token;
  startTopLoader(myToken);
  try {
    const path = location.pathname;
    const query = new URLSearchParams(location.search);
    current?.destroy?.();
    let view: View | null = null;
    let params: Record<string, string> = {};
    for (const r of routes) {
      const m = r.pattern.exec(path);
      if (m) {
        params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)]));
        view = await r.factory();
        break;
      }
    }
    view ??= await notFound();
    if (myToken !== token) return;
    current = view;
    onChange(path);
    if (!location.hash) window.scrollTo({ top: 0 });
    await view.render(outletEl, { params, query, path });
  } catch (err) {
    if (myToken !== token) return;
    console.error(err);
    outletEl.innerHTML = `<div class="container empty-state"><h1>Something went wrong</h1><p>${String(
      (err as Error).message ?? err,
    ).replace(/</g, '&lt;')}</p><a class="btn" href="/">Go home</a></div>`;
  } finally {
    if (myToken === token) finishTopLoader();
  }
}

function startTopLoader(myToken: number): void {
  window.clearTimeout(loaderTimer);
  window.clearTimeout(loaderFinishTimer);
  const loader = document.getElementById('top-loader');
  if (!loader) return;
  loader.classList.remove('is-complete');
  loader.hidden = true;
  loaderTimer = window.setTimeout(() => {
    if (myToken !== token) return;
    loader.hidden = false;
  }, 120);
}

function finishTopLoader(): void {
  window.clearTimeout(loaderTimer);
  const loader = document.getElementById('top-loader');
  if (!loader || loader.hidden) return;
  loader.classList.add('is-complete');
  loaderFinishTimer = window.setTimeout(() => {
    loader.hidden = true;
    loader.classList.remove('is-complete');
  }, 180);
}

/** True if the given render pass is still the active one (guards async renders). */
export function isCurrent(view: View): boolean {
  return current === view;
}

window.addEventListener('beforeunload', (e) => {
  if (current?.canLeave && !current.canLeave()) e.preventDefault();
});
