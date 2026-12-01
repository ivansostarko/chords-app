import { onRequestDelete as __api_admin_categories__id__ts_onRequestDelete } from "/www/docker/chords-app/functions/api/admin/categories/[id].ts"
import { onRequestPut as __api_admin_categories__id__ts_onRequestPut } from "/www/docker/chords-app/functions/api/admin/categories/[id].ts"
import { onRequestDelete as __api_admin_posts__id__ts_onRequestDelete } from "/www/docker/chords-app/functions/api/admin/posts/[id].ts"
import { onRequestGet as __api_admin_posts__id__ts_onRequestGet } from "/www/docker/chords-app/functions/api/admin/posts/[id].ts"
import { onRequestPut as __api_admin_posts__id__ts_onRequestPut } from "/www/docker/chords-app/functions/api/admin/posts/[id].ts"
import { onRequestGet as __api_admin_categories_index_ts_onRequestGet } from "/www/docker/chords-app/functions/api/admin/categories/index.ts"
import { onRequestPost as __api_admin_categories_index_ts_onRequestPost } from "/www/docker/chords-app/functions/api/admin/categories/index.ts"
import { onRequestGet as __api_admin_posts_index_ts_onRequestGet } from "/www/docker/chords-app/functions/api/admin/posts/index.ts"
import { onRequestPost as __api_admin_posts_index_ts_onRequestPost } from "/www/docker/chords-app/functions/api/admin/posts/index.ts"
import { onRequestGet as __api_admin_stats_ts_onRequestGet } from "/www/docker/chords-app/functions/api/admin/stats.ts"
import { onRequestPost as __api_auth_login_ts_onRequestPost } from "/www/docker/chords-app/functions/api/auth/login.ts"
import { onRequestPost as __api_auth_logout_ts_onRequestPost } from "/www/docker/chords-app/functions/api/auth/logout.ts"
import { onRequestGet as __api_auth_me_ts_onRequestGet } from "/www/docker/chords-app/functions/api/auth/me.ts"
import { onRequestGet as __api_categories__slug__ts_onRequestGet } from "/www/docker/chords-app/functions/api/categories/[slug].ts"
import { onRequestGet as __api_posts__slug__ts_onRequestGet } from "/www/docker/chords-app/functions/api/posts/[slug].ts"
import { onRequestPost as __api_views__slug__ts_onRequestPost } from "/www/docker/chords-app/functions/api/views/[slug].ts"
import { onRequestGet as __api_artists_ts_onRequestGet } from "/www/docker/chords-app/functions/api/artists.ts"
import { onRequestGet as __api_categories_index_ts_onRequestGet } from "/www/docker/chords-app/functions/api/categories/index.ts"
import { onRequestGet as __api_posts_index_ts_onRequestGet } from "/www/docker/chords-app/functions/api/posts/index.ts"
import { onRequestGet as __api_site_ts_onRequestGet } from "/www/docker/chords-app/functions/api/site.ts"
import { onRequestGet as __api_tags_ts_onRequestGet } from "/www/docker/chords-app/functions/api/tags.ts"
import { onRequestGet as __song__slug__ts_onRequestGet } from "/www/docker/chords-app/functions/song/[slug].ts"
import { onRequestGet as __robots_txt_ts_onRequestGet } from "/www/docker/chords-app/functions/robots.txt.ts"
import { onRequestGet as __rss_xml_ts_onRequestGet } from "/www/docker/chords-app/functions/rss.xml.ts"
import { onRequestGet as __sitemap_xml_ts_onRequestGet } from "/www/docker/chords-app/functions/sitemap.xml.ts"
import { onRequest as __api__middleware_ts_onRequest } from "/www/docker/chords-app/functions/api/_middleware.ts"
import { onRequest as ___middleware_ts_onRequest } from "/www/docker/chords-app/functions/_middleware.ts"

export const routes = [
    {
      routePath: "/api/admin/categories/:id",
      mountPath: "/api/admin/categories",
      method: "DELETE",
      middlewares: [],
      modules: [__api_admin_categories__id__ts_onRequestDelete],
    },
  {
      routePath: "/api/admin/categories/:id",
      mountPath: "/api/admin/categories",
      method: "PUT",
      middlewares: [],
      modules: [__api_admin_categories__id__ts_onRequestPut],
    },
  {
      routePath: "/api/admin/posts/:id",
      mountPath: "/api/admin/posts",
      method: "DELETE",
      middlewares: [],
      modules: [__api_admin_posts__id__ts_onRequestDelete],
    },
  {
      routePath: "/api/admin/posts/:id",
      mountPath: "/api/admin/posts",
      method: "GET",
      middlewares: [],
      modules: [__api_admin_posts__id__ts_onRequestGet],
    },
  {
      routePath: "/api/admin/posts/:id",
      mountPath: "/api/admin/posts",
      method: "PUT",
      middlewares: [],
      modules: [__api_admin_posts__id__ts_onRequestPut],
    },
  {
      routePath: "/api/admin/categories",
      mountPath: "/api/admin/categories",
      method: "GET",
      middlewares: [],
      modules: [__api_admin_categories_index_ts_onRequestGet],
    },
  {
      routePath: "/api/admin/categories",
      mountPath: "/api/admin/categories",
      method: "POST",
      middlewares: [],
      modules: [__api_admin_categories_index_ts_onRequestPost],
    },
  {
      routePath: "/api/admin/posts",
      mountPath: "/api/admin/posts",
      method: "GET",
      middlewares: [],
      modules: [__api_admin_posts_index_ts_onRequestGet],
    },
  {
      routePath: "/api/admin/posts",
      mountPath: "/api/admin/posts",
      method: "POST",
      middlewares: [],
      modules: [__api_admin_posts_index_ts_onRequestPost],
    },
  {
      routePath: "/api/admin/stats",
      mountPath: "/api/admin",
      method: "GET",
      middlewares: [],
      modules: [__api_admin_stats_ts_onRequestGet],
    },
  {
      routePath: "/api/auth/login",
      mountPath: "/api/auth",
      method: "POST",
      middlewares: [],
      modules: [__api_auth_login_ts_onRequestPost],
    },
  {
      routePath: "/api/auth/logout",
      mountPath: "/api/auth",
      method: "POST",
      middlewares: [],
      modules: [__api_auth_logout_ts_onRequestPost],
    },
  {
      routePath: "/api/auth/me",
      mountPath: "/api/auth",
      method: "GET",
      middlewares: [],
      modules: [__api_auth_me_ts_onRequestGet],
    },
  {
      routePath: "/api/categories/:slug",
      mountPath: "/api/categories",
      method: "GET",
      middlewares: [],
      modules: [__api_categories__slug__ts_onRequestGet],
    },
  {
      routePath: "/api/posts/:slug",
      mountPath: "/api/posts",
      method: "GET",
      middlewares: [],
      modules: [__api_posts__slug__ts_onRequestGet],
    },
  {
      routePath: "/api/views/:slug",
      mountPath: "/api/views",
      method: "POST",
      middlewares: [],
      modules: [__api_views__slug__ts_onRequestPost],
    },
  {
      routePath: "/api/artists",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_artists_ts_onRequestGet],
    },
  {
      routePath: "/api/categories",
      mountPath: "/api/categories",
      method: "GET",
      middlewares: [],
      modules: [__api_categories_index_ts_onRequestGet],
    },
  {
      routePath: "/api/posts",
      mountPath: "/api/posts",
      method: "GET",
      middlewares: [],
      modules: [__api_posts_index_ts_onRequestGet],
    },
  {
      routePath: "/api/site",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_site_ts_onRequestGet],
    },
  {
      routePath: "/api/tags",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_tags_ts_onRequestGet],
    },
  {
      routePath: "/song/:slug",
      mountPath: "/song",
      method: "GET",
      middlewares: [],
      modules: [__song__slug__ts_onRequestGet],
    },
  {
      routePath: "/robots.txt",
      mountPath: "/",
      method: "GET",
      middlewares: [],
      modules: [__robots_txt_ts_onRequestGet],
    },
  {
      routePath: "/rss.xml",
      mountPath: "/",
      method: "GET",
      middlewares: [],
      modules: [__rss_xml_ts_onRequestGet],
    },
  {
      routePath: "/sitemap.xml",
      mountPath: "/",
      method: "GET",
      middlewares: [],
      modules: [__sitemap_xml_ts_onRequestGet],
    },
  {
      routePath: "/api",
      mountPath: "/api",
      method: "",
      middlewares: [__api__middleware_ts_onRequest],
      modules: [],
    },
  {
      routePath: "/",
      mountPath: "/",
      method: "",
      middlewares: [___middleware_ts_onRequest],
      modules: [],
    },
  ]