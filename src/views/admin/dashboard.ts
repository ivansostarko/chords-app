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
            <a class="stat" href="/admin/categories"><span class="stat-n">${t.categories}</span><span>Categories</span></a>
            <div class="stat"><span class="stat-n">${t.views}</span><span>Total views</span></div>
          </div>
          <div class="admin-cols">
            <section class="panel"><h2>Recently edited</h2>
              ${s.recent.length ? html`<ul class="mini-list">${s.recent.map((p) => row(p, 'updated'))}</ul>` : html`<p class="muted">No songs yet. <a href="/admin/posts/new">Create the first one →</a></p>`}
            </section>
            <section class="panel"><h2>Most viewed</h2>
              ${s.popular.length ? html`<ul class="mini-list">${s.popular.map((p) => row(p, 'views'))}</ul>` : html`<p class="muted">No published songs yet.</p>`}
            </section>
          </div>`,
      );
    },
  };
}
