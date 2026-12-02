import { api, ApiError } from '../../api';
import type { BackupSummary } from '../../../shared/types';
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
      let backups: BackupSummary[] = [];
      let backupError = '';
      try {
        backups = await api.admin.backups();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) handleAdminError(error);
        backupError = error instanceof Error ? error.message : 'Backup storage is unavailable';
      }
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
          </section>
          <section class="panel settings-panel backup-panel">
            <h2>Database backups</h2>
            <p class="muted">Backups include database records and album cover images and are saved to private R2 storage. Restoring replaces the current database contents.</p>
            <button type="button" class="btn btn-primary" data-act="create-backup">Create backup now</button>
            <div id="backup-content">${backupContent(backups, backupError)}</div>
          </section>`,
      );
      const refreshBackups = (items: BackupSummary[], error = '') => {
        backups = items;
        backupError = error;
        setHTML($('#backup-content', main)!, backupContent(backups, backupError));
      };
      main.addEventListener('click', async (event) => {
        const button = (event.target as Element).closest<HTMLButtonElement>('[data-act="create-backup"], [data-act="restore-backup"]');
        if (!button) return;
        if (button.dataset.act === 'restore-backup') {
          const confirmation = window.prompt('Restoring replaces all current database data. Type RESTORE to continue:');
          if (confirmation !== 'RESTORE') return;
          button.disabled = true;
          try {
            await api.admin.restoreBackup(button.dataset.backupId!);
            toast('Backup restored. Reloading…', 'ok');
            window.location.reload();
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleAdminError(error);
            toast(error instanceof Error ? error.message : 'Could not restore backup', 'error');
          } finally {
            button.disabled = false;
          }
          return;
        }
        button.disabled = true;
        try {
          const previousBackups = backups;
          const created = await api.admin.createBackup();
          refreshBackups([created, ...previousBackups]);
          toast('Backup created in R2', 'ok');
          try {
            refreshBackups(await api.admin.backups());
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleAdminError(error);
            refreshBackups([created, ...previousBackups], error instanceof Error ? `Backup created, but refreshing the list failed: ${error.message}` : 'Backup created, but list refresh failed.');
          }
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          refreshBackups(backups, error instanceof Error ? error.message : 'Could not create backup');
          toast(error instanceof Error ? error.message : 'Could not create backup', 'error');
        } finally {
          button.disabled = false;
        }
      });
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

function backupContent(backups: BackupSummary[], error: string) {
  if (error) return html`<p class="field-error" role="alert">${error}</p>`;
  if (!backups.length) return html`<p class="muted small">No backups have been created yet.</p>`;
  return html`<ul class="backup-list">${backups.map((backup) => html`<li>
    <div><strong>${new Date(backup.created_at).toLocaleString()}</strong><small class="muted">${(backup.size / 1024 / 1024).toFixed(2)} MB</small></div>
    <button type="button" class="btn btn-ghost" data-act="restore-backup" data-backup-id="${backup.id}">Restore</button>
  </li>`)}</ul>`;
}
