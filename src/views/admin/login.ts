import { api, ApiError } from '../../api';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { setUser } from './shell';

export function loginView(): View {
  return {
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
              <p class="form-error" role="alert" hidden></p>
              <button class="btn btn-primary btn-block" type="submit">Sign in</button>
            </form>
          </div>`,
      );
      const form = $('form', outlet) as HTMLFormElement;
      const errEl = $('.form-error', outlet)!;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = form.querySelector('button')!;
        btn.disabled = true;
        errEl.hidden = true;
        try {
          const user = await api.auth.login(String(fd.get('username')), String(fd.get('password')));
          setUser(user);
          navigate(safeNext, true);
        } catch (err) {
          errEl.textContent = err instanceof ApiError ? err.message : 'Login failed';
          errEl.hidden = false;
          btn.disabled = false;
        }
      });
    },
  };
}
