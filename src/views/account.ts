import { api, ApiError, type AccountData } from '../api';
import type { View } from '../router';
import { site } from '../state';
import { html, setHTML } from '../ui/dom';
import { setTitle } from '../ui/components';
import { toast } from '../ui/toast';

function songLink(song: { slug: string; title: string; artist: string }) {
  return html`<a href="/song/${song.slug}"><strong>${song.title}</strong><span class="muted">${song.artist}</span></a>`;
}

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function accountView(): View {
  let active = true;
  return {
    destroy() {
      active = false;
    },
    async render(outlet) {
      setTitle('Your music', site.name, { noindex: true });
      setHTML(outlet, html`<main class="container page account-page"><div class="admin-loading">Loading your account…</div></main>`);
      const renderSignedOut = () => {
        setHTML(outlet, html`
          <main class="container page account-page">
            <header class="page-head"><div><p class="eyebrow">YOUR SONGBOOK</p><h1>Your music</h1>
              <p class="muted">Sign in to sync bookmarks, collections, setlists and practice history.</p></div></header>
            <div class="account-auth-grid">
              <form class="panel account-auth-form" data-auth-action="login">
                <h2>Sign in</h2>
                <label class="field"><span>Username</span><input name="username" minlength="3" maxlength="32" autocomplete="username" required /></label>
                <label class="field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required /></label>
                <button class="btn btn-primary" type="submit">Sign in</button>
                <p class="form-status" role="status" aria-live="polite"></p>
              </form>
              <form class="panel account-auth-form" data-auth-action="register">
                <h2>Create account</h2>
                <label class="field"><span>Username</span><input name="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9_-]+" autocomplete="username" required /></label>
                <label class="field"><span>Password <small class="muted">(12 characters minimum)</small></span><input name="password" type="password" minlength="12" maxlength="200" autocomplete="new-password" required /></label>
                <button class="btn btn-ghost" type="submit">Create account</button>
                <p class="form-status" role="status" aria-live="polite"></p>
                <p class="muted small">Accounts use a username and password only. There is no password reset by email; choose a password you can keep safe.</p>
              </form>
            </div>
          </main>`);
        outlet.querySelectorAll<HTMLFormElement>('[data-auth-action]').forEach((form) => {
          form.addEventListener('submit', (event) => {
            event.preventDefault();
            const action = form.dataset.authAction;
            const values = new FormData(form);
            const status = form.querySelector<HTMLElement>('.form-status')!;
            const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
            button.disabled = true;
            status.textContent = '';
            const request = action === 'register'
              ? api.account.register(String(values.get('username') ?? ''), String(values.get('password') ?? ''))
              : api.account.login(String(values.get('username') ?? ''), String(values.get('password') ?? ''));
            void request.then(async () => {
              if (!active) return;
              await renderSignedIn();
            }).catch((error: unknown) => {
              status.textContent = error instanceof Error ? error.message : 'Could not sign in.';
            }).finally(() => {
              button.disabled = false;
            });
          });
        });
      };

      const renderSignedIn = async () => {
        const [account, data] = await Promise.all([api.account.me(), api.account.data()]);
        if (!active) return;
        const renderData = (snapshot: AccountData) => {
          if (!active) return;
          setHTML(outlet, html`
            <main class="container page account-page account-content">
              <header class="page-head account-head"><div><p class="eyebrow">YOUR SONGBOOK</p><h1>Welcome, ${account.username}</h1>
                <p class="muted">Your private library is synced to this account.</p></div>
                <button type="button" class="btn btn-ghost" data-account-act="logout">Sign out</button>
              </header>
              <div class="stats">
                <div class="stat"><span class="stat-n">${snapshot.favorites.length}</span><span>Bookmarks</span></div>
                <div class="stat"><span class="stat-n">${snapshot.collections.length}</span><span>Collections</span></div>
                <div class="stat"><span class="stat-n">${snapshot.setlists.length}</span><span>Setlists</span></div>
                <div class="stat"><span class="stat-n">${snapshot.practice.sessions}</span><span>Practice sessions</span></div>
                <div class="stat"><span class="stat-n">${duration(snapshot.practice.seconds)}</span><span>Practice time</span></div>
              </div>
              <div class="account-create-grid">
                <form class="panel account-create-form" data-account-form="collection-create">
                  <h2>New collection</h2><label class="field"><span>Name</span><input name="name" maxlength="80" required placeholder="Campfire songs" /></label>
                  <button class="btn btn-ghost" type="submit">Create collection</button>
                </form>
                <form class="panel account-create-form" data-account-form="setlist-create">
                  <h2>New setlist</h2><label class="field"><span>Name</span><input name="name" maxlength="80" required placeholder="Friday rehearsal" /></label>
                  <button class="btn btn-ghost" type="submit">Create setlist</button>
                </form>
                <form class="panel account-create-form" data-account-form="pattern-create">
                  <h2>New strumming pattern</h2><label class="field"><span>Name</span><input name="name" maxlength="80" required placeholder="Folk groove" /></label>
                  <label class="field"><span>Strokes <small class="muted">D down · U up · x muted · - rest</small></span><input name="pattern" maxlength="100" required placeholder="D - D U - U D U" /></label>
                  <button class="btn btn-ghost" type="submit">Save pattern</button>
                </form>
              </div>
              <section class="panel account-list"><h2>Bookmarks</h2>
                ${snapshot.favorites.length ? html`<ul class="account-song-list">${snapshot.favorites.map((song) => html`
                  <li>${songLink(song)}<button class="linklike" type="button" data-account-act="favorite-remove" data-post-id="${song.id}">Remove</button></li>`)}</ul>` : html`<p class="muted">Bookmark songs using the star button on a song page.</p>`}
              </section>
              <div class="account-lists">
                <section class="panel"><h2>Collections</h2>
                  ${snapshot.collections.length ? snapshot.collections.map((collection) => html`
                    <details class="account-group"><summary><strong>${collection.name}</strong><span class="muted">${collection.songs.length} songs</span></summary>
                      <button class="linklike" type="button" data-account-act="collection-delete" data-collection-id="${collection.id}">Delete collection</button>
                      ${collection.songs.length ? html`<ul class="account-song-list">${collection.songs.map((song) => html`
                        <li>${songLink(song)}<button class="linklike" type="button" data-account-act="collection-song-remove" data-collection-id="${collection.id}" data-post-id="${song.id}">Remove</button></li>`)}</ul>` : html`<p class="muted small">Add songs from their song pages.</p>`}
                    </details>`) : html`<p class="muted">Create a collection for songs you want to keep together.</p>`}
                </section>
                <section class="panel"><h2>Setlists</h2>
                  ${snapshot.setlists.length ? snapshot.setlists.map((setlist) => html`
                    <details class="account-group" open><summary><strong>${setlist.name}</strong><span class="muted">${setlist.songs.length} songs</span></summary>
                      <button class="linklike" type="button" data-account-act="setlist-delete" data-setlist-id="${setlist.id}">Delete setlist</button>
                      ${setlist.songs.length ? html`
                        <p><a class="btn btn-primary btn-sm" href="/song/${setlist.songs[0]!.slug}?setlist=${setlist.id}&index=0">Start performance</a></p>
                        <ol class="setlist-songs">${setlist.songs.map((song, index) => html`
                          <li>${songLink(song)}
                            <span class="setlist-row-actions">
                              <button type="button" class="icon-btn" data-account-act="move-song" data-direction="-1" data-setlist-id="${setlist.id}" data-post-id="${song.id}" aria-label="Move ${song.title} up" ${index === 0 ? 'disabled' : ''}>↑</button>
                              <button type="button" class="icon-btn" data-account-act="move-song" data-direction="1" data-setlist-id="${setlist.id}" data-post-id="${song.id}" aria-label="Move ${song.title} down" ${index === setlist.songs.length - 1 ? 'disabled' : ''}>↓</button>
                              <label class="sr-only" for="transpose-${setlist.id}-${song.id}">Transpose ${song.title}</label>
                              <input id="transpose-${setlist.id}-${song.id}" class="setlist-transpose" type="number" min="-11" max="11" value="${song.transpose}" data-account-transpose="${setlist.id}:${song.id}" />
                              <button type="button" class="linklike" data-account-act="save-transpose" data-setlist-id="${setlist.id}" data-post-id="${song.id}">Key</button>
                              <button type="button" class="linklike" data-account-act="setlist-song-remove" data-setlist-id="${setlist.id}" data-post-id="${song.id}">Remove</button>
                            </span>
                          </li>`)}</ol>` : html`<p class="muted small">Add songs from their song pages. Then reorder them here.</p>`}
                    </details>`) : html`<p class="muted">Create a setlist for rehearsals or performances.</p>`}
                </section>
              </div>
              <section class="panel account-patterns"><h2>Your strumming patterns</h2>
                ${snapshot.patterns.length ? html`<ul class="account-pattern-list">${snapshot.patterns.map((pattern) => html`
                  <li><span><strong>${pattern.name}</strong><code>${pattern.pattern}</code></span><button class="linklike" type="button" data-account-act="pattern-delete" data-pattern-id="${pattern.id}">Delete</button></li>`)}</ul>` : html`<p class="muted">Save patterns here to use them from the practice panel.</p>`}
              </section>
              <section class="panel"><h2>Recent practice</h2>
                ${snapshot.practice.recent.length ? html`<ul class="account-practice-list">${snapshot.practice.recent.map((session) => html`
                  <li>${songLink(session)}<span class="muted">${duration(session.duration_seconds)}${session.bpm ? ` · ${session.bpm} BPM` : ''} · ${new Date(session.practiced_at).toLocaleDateString()}</span></li>`)}</ul>` : html`<p class="muted">Use the metronome on a song page to log a practice session.</p>`}
              </section>
              <details class="account-danger">
                <summary>Delete account</summary>
                <p class="muted">This permanently removes your bookmarks, collections, setlists, patterns, and practice history.</p>
                <form data-account-delete>
                  <label class="field"><span>Confirm your password</span><input name="password" type="password" autocomplete="current-password" required /></label>
                  <button class="btn btn-danger" type="submit">Delete my account</button>
                </form>
                <p class="form-status" data-delete-status role="status" aria-live="polite"></p>
              </details>
            </main>`);
          const refresh = async () => renderData(await api.account.data());
          const content = outlet.querySelector<HTMLElement>('.account-content')!;
          const deleteForm = content.querySelector<HTMLFormElement>('[data-account-delete]')!;
          deleteForm.addEventListener('submit', (event) => {
            event.preventDefault();
            if (!window.confirm('Delete your account and all personal songbook data? This cannot be undone.')) return;
            const password = String(new FormData(deleteForm).get('password') ?? '');
            const status = content.querySelector<HTMLElement>('[data-delete-status]')!;
            const button = deleteForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
            button.disabled = true;
            void api.account.delete(password).then(() => {
              toast('Your account and personal data were deleted.', 'ok');
              if (active) renderSignedOut();
            }).catch((error: unknown) => {
              status.textContent = error instanceof Error ? error.message : 'Account could not be deleted.';
              button.disabled = false;
            });
          });
          content.querySelectorAll<HTMLFormElement>('[data-account-form]').forEach((form) => {
            form.addEventListener('submit', (event) => {
              event.preventDefault();
              const values = new FormData(form);
              const action = form.dataset.accountForm;
              const payload = action === 'collection-create'
                ? { action, name: String(values.get('name') ?? '') }
                : action === 'setlist-create'
                  ? { action, name: String(values.get('name') ?? '') }
                  : { action, name: String(values.get('name') ?? ''), pattern: String(values.get('pattern') ?? '') };
              void api.account.mutate(payload).then(refresh).catch((error: unknown) => {
                toast(error instanceof Error ? error.message : 'Could not save this item.', 'error');
              });
            });
          });
          const onAccountAction = (event: Event) => {
            const button = (event.target as Element).closest<HTMLButtonElement>('[data-account-act]');
            if (!button) return;
            const action = button.dataset.accountAct;
            if (action === 'logout') {
              void api.account.logout().then(() => {
                if (active) renderSignedOut();
              }).catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not sign out.', 'error'));
              return;
            }
            const id = (key: string) => Number(button.dataset[key]);
            let payload: Record<string, unknown> | null = null;
            if (action === 'favorite-remove') payload = { action: 'favorite', postId: id('postId'), active: false };
            if (action === 'collection-delete') payload = { action, collectionId: id('collectionId') };
            if (action === 'collection-song-remove') payload = {
              action: 'collection-song', collectionId: id('collectionId'), postId: id('postId'), active: false,
            };
            if (action === 'setlist-delete') payload = { action, setlistId: id('setlistId') };
            if (action === 'setlist-song-remove') payload = {
              action: 'setlist-song', setlistId: id('setlistId'), postId: id('postId'), operation: 'remove',
            };
            if (action === 'save-transpose') {
              const input = outlet.querySelector<HTMLInputElement>(`[data-account-transpose="${id('setlistId')}:${id('postId')}"]`);
              payload = {
                action: 'setlist-song', setlistId: id('setlistId'), postId: id('postId'), operation: 'transpose',
                transpose: Number(input?.value ?? 0),
              };
            }
            if (action === 'move-song') payload = {
              action: 'setlist-song', setlistId: id('setlistId'), postId: id('postId'), operation: 'move',
              direction: Number(button.dataset.direction),
            };
            if (action === 'pattern-delete') payload = { action, patternId: id('patternId') };
            if (payload) void api.account.mutate(payload).then(refresh).catch((error: unknown) => {
              toast(error instanceof Error ? error.message : 'Could not update your music.', 'error');
            });
          };
          content.addEventListener('click', onAccountAction);
        };
        renderData(data);
      };

      try {
        await renderSignedIn();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) renderSignedOut();
        else throw error;
      }
    },
  };
}
