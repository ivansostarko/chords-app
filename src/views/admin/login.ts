import { api, ApiError } from '../../api';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { loadTurnstile } from '../../ui/turnstile';
import { setUser } from './shell';

export function loginView(): View {
  let turnstileToken = '';
  let turnstileWidgetId = '';
  let destroyed = false;
  let submitPending = false;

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
              ${site.turnstile_site_key ? html`<div class="turnstile-widget turnstile-widget--deferred" data-turnstile></div>` : ''}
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
      const button = $('button[type="submit"]', form) as HTMLButtonElement;
      async function submitLogin(): Promise<void> {
        if (site.turnstile_site_key && !turnstileToken) {
          if (!turnstileWidgetId || !window.turnstile) {
            showError('The security check is still loading. Please try again in a moment.');
            return;
          }
          submitPending = true;
          button.disabled = true;
          errEl.hidden = true;
          try {
            window.turnstile.execute(turnstileWidgetId);
          } catch {
            submitPending = false;
            button.disabled = false;
            showError('Security verification could not start. Please try again.');
          }
          return;
        }
        const fd = new FormData(form);
        button.disabled = true;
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
          submitPending = false;
          if (turnstileWidgetId) window.turnstile?.reset(turnstileWidgetId);
          showError(err instanceof ApiError ? err.message : 'Login failed');
          button.disabled = false;
        }
      }
      if (site.turnstile_site_key) {
        const container = $('[data-turnstile]', form)!;
        void loadTurnstile()
          .then((turnstile) => {
            if (destroyed || !container.isConnected) return;
            turnstileWidgetId = turnstile.render(container, {
              sitekey: site.turnstile_site_key,
              action: 'admin_login',
              theme: 'auto',
              execution: 'execute',
              appearance: 'interaction-only',
              callback: (token) => {
                turnstileToken = token;
                errEl.hidden = true;
                if (submitPending && !destroyed) {
                  submitPending = false;
                  void submitLogin();
                }
              },
              'error-callback': () => {
                turnstileToken = '';
                submitPending = false;
                button.disabled = false;
                showError('Security verification could not complete. Please try again.');
              },
              'expired-callback': () => {
                turnstileToken = '';
                submitPending = false;
                button.disabled = false;
                showError('Security verification expired. Please complete it again.');
              },
            });
          })
          .catch(() => {
            if (!destroyed) showError('Unable to load the security check. Refresh the page and try again.');
          });
      }
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        void submitLogin();
      });
    },
  };
}
