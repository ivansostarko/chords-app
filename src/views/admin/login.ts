import { api, ApiError } from '../../api';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { setUser } from './shell';

interface Turnstile {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme: 'auto';
      callback: (token: string) => void;
      'error-callback': () => void;
      'expired-callback': () => void;
    },
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let turnstilePromise: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstilePromise) {
    turnstilePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.turnstile) resolve(window.turnstile);
        else {
          turnstilePromise = null;
          reject(new Error('Turnstile API did not initialize'));
        }
      };
      script.onerror = () => {
        turnstilePromise = null;
        reject(new Error('Turnstile API could not be loaded'));
      };
      document.head.append(script);
    });
  }
  return turnstilePromise;
}

export function loginView(): View {
  let turnstileToken = '';
  let turnstileWidgetId = '';
  let destroyed = false;

  return {
    destroy() {
      destroyed = true;
      if (turnstileWidgetId) window.turnstile?.remove(turnstileWidgetId);
    },

    render(outlet, ctx) {
      setTitle('Admin login', site.name);
      const next = ctx.query.get('next');
      const safeNext = next && next.startsWith('/admin') && !next.startsWith('//') ? next : '/admin';
      setHTML(
        outlet,
        html`
          <div class="login-wrap">
            <form class="login-card" novalidate>
              <a class="brand" href="/">${icon('guitar', 22)}<span class="brand-name">${site.name}</span></a>
              <h1>Sign in</h1>
              <p class="muted">Manage songs and categories.</p>
              <label class="field"><span>Username</span><input name="username" autocomplete="username" required autofocus /></label>
              <label class="field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required /></label>
              ${site.turnstile_site_key ? html`<div class="turnstile-widget" data-turnstile></div>` : ''}
              <p class="form-error" role="alert" hidden></p>
              <button class="btn btn-primary btn-block" type="submit">Sign in</button>
            </form>
          </div>`,
      );
      const form = $('form', outlet) as HTMLFormElement;
      const errEl = $('.form-error', outlet)!;
      const showError = (message: string) => {
        errEl.textContent = message;
        errEl.hidden = false;
      };
      if (site.turnstile_site_key) {
        const container = $('[data-turnstile]', form)!;
        void loadTurnstile()
          .then((turnstile) => {
            if (destroyed || !container.isConnected) return;
            turnstileWidgetId = turnstile.render(container, {
              sitekey: site.turnstile_site_key,
              action: 'admin_login',
              theme: 'auto',
              callback: (token) => {
                turnstileToken = token;
                errEl.hidden = true;
              },
              'error-callback': () => {
                turnstileToken = '';
                showError('Security verification could not complete. Please try again.');
              },
              'expired-callback': () => {
                turnstileToken = '';
                showError('Security verification expired. Please complete it again.');
              },
            });
          })
          .catch(() => {
            if (!destroyed) showError('Unable to load the security check. Refresh the page and try again.');
          });
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = form.querySelector('button')!;
        btn.disabled = true;
        errEl.hidden = true;
        try {
          const user = await api.auth.login(
            String(fd.get('username')),
            String(fd.get('password')),
            turnstileToken,
          );
          setUser(user);
          navigate(safeNext, true);
        } catch (err) {
          turnstileToken = '';
          if (turnstileWidgetId) window.turnstile?.reset(turnstileWidgetId);
          showError(err instanceof ApiError ? err.message : 'Login failed');
          btn.disabled = false;
        }
      });
    },
  };
}
