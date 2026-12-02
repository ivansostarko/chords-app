import { api, ApiError } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, $$, html, setHTML } from '../../ui/dom';
import { toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

export function adminSettingsView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Settings', site.name);
      const main = adminLayout(outlet, '/admin/settings', html`<div class="admin-loading">Loading…</div>`);
      const settings = await api.admin.settings().catch(handleAdminError);
      setHTML(
        main,
        html`<header class="admin-head"><div><h1>Settings</h1><p class="muted">Configure optional site analytics.</p></div></header>
          <section class="panel settings-panel">
            <h2>Analytics</h2>
            <p>Enter provider IDs only. Tracking scripts are not accepted here and are only loaded after a visitor accepts optional analytics.</p>
            <form id="tracking-settings" class="settings-form" novalidate>
              <label class="field"><span>Google Analytics 4 measurement ID</span>
                <input name="google_analytics_id" value="${settings.google_analytics_id}" maxlength="24" placeholder="G-ABC123DEF4" autocomplete="off" />
                <small class="muted">Find this under Admin → Data streams → Web stream details in Google Analytics.</small>
                <em class="field-error" data-for="google_analytics_id"></em>
              </label>
              <label class="field"><span>Microsoft Clarity project ID</span>
                <input name="microsoft_clarity_id" value="${settings.microsoft_clarity_id}" maxlength="32" placeholder="a1b2c3d4e5" autocomplete="off" />
                <small class="muted">Copy the project ID from the Clarity project settings.</small>
                <em class="field-error" data-for="microsoft_clarity_id"></em>
              </label>
              <p class="muted small">Visitors can accept or reject analytics on the public site. Update the <a href="/privacy-policy">privacy policy</a> if your use of tracking changes.</p>
              <button type="submit" class="btn btn-primary">Save settings</button>
            </form>
          </section>`,
      );
      $('#tracking-settings', main)!.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.target as HTMLFormElement;
        const data = new FormData(form);
        const input = {
          google_analytics_id: String(data.get('google_analytics_id') ?? '').trim(),
          microsoft_clarity_id: String(data.get('microsoft_clarity_id') ?? '').trim(),
        };
        $$('.field-error', main).forEach((el) => (el.textContent = ''));
        const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        submit.disabled = true;
        try {
          await api.admin.updateSettings(input);
          toast('Settings saved. They will be used on your next page load.', 'ok');
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          if (error instanceof ApiError && error.details) {
            for (const [field, message] of Object.entries(error.details)) {
              const target = $(`[data-for="${field}"]`, main);
              if (target) target.textContent = message;
            }
          }
          toast(error instanceof Error ? error.message : 'Could not save settings', 'error');
        } finally {
          submit.disabled = false;
        }
      });
    },
  };
}
