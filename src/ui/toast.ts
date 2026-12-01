import { esc } from './dom';

let host: HTMLElement | null = null;

export function toast(message: string, kind: 'ok' | 'error' | 'info' = 'info', ms = 3200): void {
  if (!host) {
    host = document.createElement('div');
    host.className = 'toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.innerHTML = esc(message);
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => {
    el.classList.remove('is-in');
    setTimeout(() => el.remove(), 300);
  }, ms);
}

/** Accessible confirm dialog using <dialog>. Resolves true if confirmed. */
export function confirmDialog(opts: { title: string; message: string; confirm?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dialog';
    d.innerHTML = `
      <form method="dialog">
        <h2>${esc(opts.title)}</h2>
        <p>${esc(opts.message)}</p>
        <div class="dialog-actions">
          <button value="cancel" class="btn btn-ghost">Cancel</button>
          <button value="ok" class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" autofocus>${esc(opts.confirm ?? 'Confirm')}</button>
        </div>
      </form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => {
      resolve(d.returnValue === 'ok');
      d.remove();
    });
    d.showModal();
  });
}
