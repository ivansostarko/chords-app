import type { PostSummary } from '../../../shared/types';
import { api } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { formatDate, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { adminLayout, handleAdminError, requireAuth } from './shell';

function row(p: PostSummary, metric: 'updated' | 'views') {
  return html`<li><a href="/admin/posts/${p.id}"><span class="dot dot--${p.status}" title="${p.status}"></span>
    <span class="grow"><strong>${p.title}</strong> <span class="muted">${p.artist}</span></span>
    <span class="muted">${metric === 'views' ? `${p.views} views` : formatDate(p.updated_at)}</span></a></li>`;
}

function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function dashboardView(): View {
  return {
    async render(outlet) {
      const user = await requireAuth();
      if (!user) return;
      setTitle('Dashboard', site.name);
      const main = adminLayout(outlet, '/admin', html`<div class="admin-loading">Loading…</div>`);
      const s = await api.admin.stats().catch(handleAdminError);
      const t = s.totals;
      setHTML(
        main,
        html`
          <header class="admin-head">
            <div><h1>Welcome back, ${user.username}</h1><p class="muted">Here's what's on the songbook.</p></div>
            <a class="btn btn-primary" href="/admin/posts/new">${icon('plus', 16)} New song</a>
          </header>
          <div class="stats">
            <a class="stat" href="/admin/posts?status=published"><span class="stat-n">${t.published}</span><span>Published</span></a>
            <a class="stat" href="/admin/posts?status=draft"><span class="stat-n">${t.drafts}</span><span>Drafts</span></a>
            <a class="stat" href="/admin/artists"><span class="stat-n">${t.artists}</span><span>Artists</span></a>
            <div class="stat"><span class="stat-n">${t.views}</span><span>Total views</span></div>
            <div class="stat"><span class="stat-n">${t.accounts}</span><span>Accounts</span></div>
            <div class="stat"><span class="stat-n">${t.favorites}</span><span>Bookmarks</span></div>
            <div class="stat"><span class="stat-n">${t.practice_sessions}</span><span>Practice sessions</span></div>
            <div class="stat"><span class="stat-n">${duration(t.practice_seconds)}</span><span>Practice time</span></div>
          </div>
          <div class="admin-cols">
            <section class="panel"><h2>Recently edited</h2>
              ${s.recent.length ? html`<ul class="mini-list">${s.recent.map((p) => row(p, 'updated'))}</ul>` : html`<p class="muted">No songs yet. <a href="/admin/posts/new">Create the first one →</a></p>`}
            </section>
            <section class="panel"><h2>Most viewed</h2>
              ${s.popular.length ? html`<ul class="mini-list">${s.popular.map((p) => row(p, 'views'))}</ul>` : html`<p class="muted">No published songs yet.</p>`}
            </section>
            <section class="panel"><h2>Most bookmarked</h2>
              ${s.mostSaved.length ? html`<ul class="mini-list">${s.mostSaved.map(({ post, saves }) => html`
                <li><a href="/admin/posts/${post.id}"><span class="grow"><strong>${post.title}</strong> <span class="muted">${post.artist}</span></span><span class="muted">${saves} saves</span></a></li>`)}
              </ul>` : html`<p class="muted">No bookmarks yet.</p>`}
            </section>
            <section class="panel"><h2>Most practiced</h2>
              ${s.mostPracticed.length ? html`<ul class="mini-list">${s.mostPracticed.map(({ post, sessions, seconds }) => html`
                <li><a href="/admin/posts/${post.id}"><span class="grow"><strong>${post.title}</strong> <span class="muted">${post.artist}</span></span><span class="muted">${sessions} sessions · ${duration(seconds)}</span></a></li>`)}
              </ul>` : html`<p class="muted">No practice sessions yet.</p>`}
            </section>
          </div>`,
      );
    },
  };
}
