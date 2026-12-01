var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../server/http.ts
var HttpError = class extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
  status;
  details;
  static {
    __name(this, "HttpError");
  }
};
function json(data, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { ...init, headers });
}
__name(json, "json");
function publicJson(data, maxAge = 60) {
  return json(data, {
    headers: { "cache-control": `public, max-age=${maxAge}, s-maxage=${maxAge * 5}, stale-while-revalidate=600` }
  });
}
__name(publicJson, "publicJson");
function errorResponse(err) {
  if (err instanceof HttpError) {
    const body = { error: err.message };
    if (err.details) body.details = err.details;
    return json(body, { status: err.status });
  }
  console.error("Unhandled error", err);
  return json({ error: "Internal server error" }, { status: 500 });
}
__name(errorResponse, "errorResponse");
async function readJson(request) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/json")) throw new HttpError(415, "Expected application/json");
  const text = await request.text();
  if (text.length > 512e3) throw new HttpError(413, "Payload too large (max 500 KB)");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}
__name(readJson, "readJson");
function intParam(value, fallback, min, max) {
  const n = Number.parseInt(value ?? "", 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
__name(intParam, "intParam");
function idParam(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "Invalid id");
  return n;
}
__name(idParam, "idParam");
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
__name(escapeHtml, "escapeHtml");
function escapeXml(s) {
  return escapeHtml(s);
}
__name(escapeXml, "escapeXml");
function handle(fn) {
  return async (ctx) => {
    try {
      return await fn(ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
__name(handle, "handle");

// ../server/repo.ts
var SUMMARY_COLUMNS = `
  p.id, p.title, p.slug, p.artist, p.category_id, p.song_key, p.capo, p.difficulty,
  p.tags, p.status, p.featured, p.views, p.published_at, p.updated_at,
  c.name AS category_name, c.slug AS category_slug, c.color AS category_color`;
var FULL_COLUMNS = `${SUMMARY_COLUMNS},
  p.content, p.content_format, p.tuning, p.tempo, p.video_url, p.notes, p.created_at`;
function toSummary(r) {
  return {
    id: r.id,
    title: r.title,
    slug: r.slug,
    artist: r.artist,
    category_id: r.category_id ?? null,
    category_name: r.category_name ?? null,
    category_slug: r.category_slug ?? null,
    category_color: r.category_color ?? null,
    song_key: r.song_key,
    capo: r.capo,
    difficulty: r.difficulty,
    tags: r.tags ? String(r.tags).split(",").filter(Boolean) : [],
    status: r.status,
    featured: Boolean(r.featured),
    views: r.views,
    published_at: r.published_at ?? null,
    updated_at: r.updated_at
  };
}
__name(toSummary, "toSummary");
function toPost(r) {
  return {
    ...toSummary(r),
    content: r.content,
    content_format: r.content_format,
    tuning: r.tuning,
    tempo: r.tempo ?? null,
    video_url: r.video_url,
    notes: r.notes,
    created_at: r.created_at
  };
}
__name(toPost, "toPost");
function isUniqueViolation(err) {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}
__name(isUniqueViolation, "isUniqueViolation");
var now = /* @__PURE__ */ __name(() => (/* @__PURE__ */ new Date()).toISOString(), "now");
async function listCategories(db, opts) {
  const countFilter = opts.publishedCountsOnly ? "AND p.status = 'published'" : "";
  const { results } = await db.prepare(
    `SELECT c.*, COUNT(p.id) AS post_count
       FROM categories c LEFT JOIN posts p ON p.category_id = c.id ${countFilter}
       GROUP BY c.id ORDER BY c.sort_order, c.name COLLATE NOCASE`
  ).all();
  return results;
}
__name(listCategories, "listCategories");
async function getCategoryBySlug(db, slug) {
  return db.prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id AND p.status = 'published') AS post_count
       FROM categories c WHERE c.slug = ?`
  ).bind(slug).first();
}
__name(getCategoryBySlug, "getCategoryBySlug");
async function createCategory(db, c) {
  try {
    const row = await db.prepare("INSERT INTO categories (name, slug, description, color, sort_order) VALUES (?, ?, ?, ?, ?) RETURNING *").bind(c.name, c.slug, c.description, c.color, c.sort_order).first();
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "Slug already in use", { slug: "Already used by another category" });
    throw err;
  }
}
__name(createCategory, "createCategory");
async function updateCategory(db, id, c) {
  try {
    const row = await db.prepare(
      `UPDATE categories SET name = ?, slug = ?, description = ?, color = ?, sort_order = ?, updated_at = ?
         WHERE id = ? RETURNING *`
    ).bind(c.name, c.slug, c.description, c.color, c.sort_order, now(), id).first();
    if (!row) throw new HttpError(404, "Category not found");
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "Slug already in use", { slug: "Already used by another category" });
    throw err;
  }
}
__name(updateCategory, "updateCategory");
async function deleteCategory(db, id) {
  const [, del] = await db.batch([
    db.prepare("UPDATE posts SET category_id = NULL WHERE category_id = ?").bind(id),
    db.prepare("DELETE FROM categories WHERE id = ?").bind(id)
  ]);
  if (!del?.meta.changes) throw new HttpError(404, "Category not found");
}
__name(deleteCategory, "deleteCategory");
var SORTS = {
  recent: "COALESCE(p.published_at, p.created_at) DESC, p.id DESC",
  updated: "p.updated_at DESC, p.id DESC",
  title: "p.title COLLATE NOCASE ASC",
  popular: "p.views DESC, p.id DESC"
};
function likeEscape(s) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
__name(likeEscape, "likeEscape");
async function listPosts(db, q) {
  const where = [];
  const params = [];
  const status = q.status ?? "published";
  if (status !== "all") {
    where.push("p.status = ?");
    params.push(status);
  }
  if (q.categorySlug) {
    where.push("c.slug = ?");
    params.push(q.categorySlug);
  }
  if (q.categoryId === "none") where.push("p.category_id IS NULL");
  else if (q.categoryId) {
    where.push("p.category_id = ?");
    params.push(q.categoryId);
  }
  if (q.tag) {
    where.push("(',' || p.tags || ',') LIKE ? ESCAPE '\\'");
    params.push(`%,${likeEscape(q.tag)},%`);
  }
  if (q.artist) {
    where.push("p.artist = ? COLLATE NOCASE");
    params.push(q.artist);
  }
  if (q.featured) where.push("p.featured = 1");
  if (q.q) {
    const term = `%${likeEscape(q.q.trim())}%`;
    where.push("(p.title LIKE ? ESCAPE '\\' OR p.artist LIKE ? ESCAPE '\\' OR p.tags LIKE ? ESCAPE '\\' OR p.content LIKE ? ESCAPE '\\')");
    params.push(term, term, term, term);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = "FROM posts p LEFT JOIN categories c ON c.id = p.category_id";
  const order = SORTS[q.sort ?? "recent"] ?? SORTS.recent;
  const offset = (q.page - 1) * q.pageSize;
  const [countRes, rowsRes] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS total ${from} ${whereSql}`).bind(...params),
    db.prepare(`SELECT ${SUMMARY_COLUMNS} ${from} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...params, q.pageSize, offset)
  ]);
  const total = countRes?.results?.[0]?.total ?? 0;
  return {
    items: (rowsRes?.results ?? []).map(toSummary),
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize))
  };
}
__name(listPosts, "listPosts");
async function getPostBySlug(db, slug, publishedOnly = true) {
  const row = await db.prepare(
    `SELECT ${FULL_COLUMNS} FROM posts p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.slug = ? ${publishedOnly ? "AND p.status = 'published'" : ""}`
  ).bind(slug).first();
  return row ? toPost(row) : null;
}
__name(getPostBySlug, "getPostBySlug");
async function getPostById(db, id) {
  const row = await db.prepare(`SELECT ${FULL_COLUMNS} FROM posts p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?`).bind(id).first();
  return row ? toPost(row) : null;
}
__name(getPostById, "getPostById");
async function assertCategoryExists(db, id) {
  if (id === null) return;
  const row = await db.prepare("SELECT id FROM categories WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(422, "Validation failed", { category_id: "Category does not exist" });
}
__name(assertCategoryExists, "assertCategoryExists");
async function createPost(db, p) {
  await assertCategoryExists(db, p.category_id);
  const publishedAt = p.status === "published" ? now() : null;
  try {
    const row = await db.prepare(
      `INSERT INTO posts (title, slug, artist, category_id, content, content_format, song_key, capo, tuning, tempo,
           difficulty, video_url, notes, tags, status, featured, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
    ).bind(
      p.title,
      p.slug,
      p.artist,
      p.category_id,
      p.content,
      p.content_format,
      p.song_key,
      p.capo,
      p.tuning,
      p.tempo,
      p.difficulty,
      p.video_url,
      p.notes,
      p.tags,
      p.status,
      p.featured,
      publishedAt
    ).first();
    return await getPostById(db, row.id);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "Slug already in use", { slug: "Already used by another post" });
    throw err;
  }
}
__name(createPost, "createPost");
async function updatePost(db, id, p) {
  await assertCategoryExists(db, p.category_id);
  try {
    const res = await db.prepare(
      `UPDATE posts SET title = ?, slug = ?, artist = ?, category_id = ?, content = ?, content_format = ?, song_key = ?,
           capo = ?, tuning = ?, tempo = ?, difficulty = ?, video_url = ?, notes = ?, tags = ?, status = ?, featured = ?,
           published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END,
           updated_at = ?
         WHERE id = ?`
    ).bind(
      p.title,
      p.slug,
      p.artist,
      p.category_id,
      p.content,
      p.content_format,
      p.song_key,
      p.capo,
      p.tuning,
      p.tempo,
      p.difficulty,
      p.video_url,
      p.notes,
      p.tags,
      p.status,
      p.featured,
      p.status,
      now(),
      now(),
      id
    ).run();
    if (!res.meta.changes) throw new HttpError(404, "Post not found");
    return await getPostById(db, id);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "Slug already in use", { slug: "Already used by another post" });
    throw err;
  }
}
__name(updatePost, "updatePost");
async function deletePost(db, id) {
  const res = await db.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
  if (!res.meta.changes) throw new HttpError(404, "Post not found");
}
__name(deletePost, "deletePost");
async function listTags(db) {
  const { results } = await db.prepare("SELECT tags FROM posts WHERE status = 'published' AND tags != ''").all();
  const counts = /* @__PURE__ */ new Map();
  for (const r of results) for (const t of r.tags.split(",")) if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
__name(listTags, "listTags");
async function listArtists(db) {
  const { results } = await db.prepare(
    `SELECT artist, COUNT(*) AS count FROM posts WHERE status = 'published' AND artist != ''
       GROUP BY artist COLLATE NOCASE ORDER BY artist COLLATE NOCASE`
  ).all();
  return results;
}
__name(listArtists, "listArtists");
async function stats(db) {
  const row = await db.prepare(
    `SELECT
         (SELECT COUNT(*) FROM posts) AS posts,
         (SELECT COUNT(*) FROM posts WHERE status = 'published') AS published,
         (SELECT COUNT(*) FROM posts WHERE status = 'draft') AS drafts,
         (SELECT COUNT(*) FROM categories) AS categories,
         (SELECT COALESCE(SUM(views), 0) FROM posts) AS views`
  ).first();
  return row;
}
__name(stats, "stats");

// ../shared/types.ts
var CONTENT_FORMATS = ["chordpro", "chords_over_words", "ultimate_guitar"];
var DIFFICULTIES = ["beginner", "intermediate", "advanced"];
var STATUSES = ["draft", "published"];

// ../shared/slug.ts
function slugify(input) {
  return input.replace(/[đĐ]/g, "d").replace(/[ßẞ]/g, "ss").replace(/[æÆ]/g, "ae").replace(/[øØ]/g, "o").replace(/[łŁ]/g, "l").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/g, "");
}
__name(slugify, "slugify");
function normalizeTags(input) {
  const list = Array.isArray(input) ? input : (input ?? "").split(",");
  const out = [];
  for (const raw of list) {
    const t = slugify(String(raw)).slice(0, 32);
    if (t && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 20);
}
__name(normalizeTags, "normalizeTags");

// ../server/validate.ts
function str(v, max, field, errors, required = false) {
  if (v === void 0 || v === null) {
    if (required) errors[field] = "Required";
    return "";
  }
  if (typeof v !== "string") {
    errors[field] = "Must be a string";
    return "";
  }
  const s = v.trim();
  if (required && !s) errors[field] = "Required";
  if (s.length > max) errors[field] = `Max ${max} characters`;
  return s;
}
__name(str, "str");
function fail(errors) {
  if (Object.keys(errors).length) throw new HttpError(422, "Validation failed", errors);
}
__name(fail, "fail");
function validateCategory(input) {
  const e = {};
  const name = str(input?.name, 80, "name", e, true);
  const slug = slugify(str(input?.slug, 80, "slug", e) || name);
  if (!slug && !e.name) e.slug = "Could not create a slug \u2014 use latin letters or digits";
  const description = str(input?.description, 500, "description", e);
  const color = str(input?.color, 7, "color", e) || "#f2a541";
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) e.color = "Use a hex colour like #f2a541";
  const sort = Number(input?.sort_order ?? 0);
  if (!Number.isInteger(sort) || sort < -9999 || sort > 9999) e.sort_order = "Integer between -9999 and 9999";
  fail(e);
  return { name, slug, description, color: color.toLowerCase(), sort_order: sort };
}
__name(validateCategory, "validateCategory");
function validatePost(input) {
  const e = {};
  const title = str(input?.title, 160, "title", e, true);
  const slug = slugify(str(input?.slug, 80, "slug", e) || `${title}${input?.artist ? ` ${input.artist}` : ""}`);
  if (!slug && !e.title) e.slug = "Could not create a slug \u2014 use latin letters or digits";
  const artist = str(input?.artist, 120, "artist", e);
  const content = typeof input?.content === "string" ? input.content.replace(/\r\n/g, "\n") : "";
  if (content.length > 2e5) e.content = "Max 200 000 characters";
  const content_format = input?.content_format ?? "chordpro";
  if (!CONTENT_FORMATS.includes(content_format)) e.content_format = `One of ${CONTENT_FORMATS.join(", ")}`;
  const difficulty = input?.difficulty ?? "beginner";
  if (!DIFFICULTIES.includes(difficulty)) e.difficulty = `One of ${DIFFICULTIES.join(", ")}`;
  const status = input?.status ?? "draft";
  if (!STATUSES.includes(status)) e.status = `One of ${STATUSES.join(", ")}`;
  const song_key = str(input?.song_key, 8, "song_key", e);
  if (song_key && !/^[A-G][#b]?m?$/.test(song_key)) e.song_key = "Use a key like G, F#m, Bb";
  const capo = Number(input?.capo ?? 0);
  if (!Number.isInteger(capo) || capo < 0 || capo > 12) e.capo = "Integer 0\u201312";
  let tempo = null;
  if (input?.tempo !== void 0 && input?.tempo !== null && String(input.tempo) !== "") {
    tempo = Number(input.tempo);
    if (!Number.isInteger(tempo) || tempo < 20 || tempo > 400) e.tempo = "Integer 20\u2013400";
  }
  let category_id = null;
  if (input?.category_id !== void 0 && input?.category_id !== null && String(input.category_id) !== "") {
    category_id = Number(input.category_id);
    if (!Number.isInteger(category_id) || category_id <= 0) e.category_id = "Invalid category";
  }
  const video_url = str(input?.video_url, 300, "video_url", e);
  if (video_url) {
    try {
      const u = new URL(video_url);
      if (u.protocol !== "https:") e.video_url = "Must be an https:// URL";
    } catch {
      e.video_url = "Invalid URL";
    }
  }
  const tuning = str(input?.tuning, 80, "tuning", e) || "Standard (E A D G B E)";
  const notes = str(input?.notes, 5e3, "notes", e);
  const tags = normalizeTags(input?.tags).join(",");
  fail(e);
  return {
    title,
    slug,
    artist,
    category_id,
    content,
    content_format,
    song_key,
    capo,
    tuning,
    tempo,
    difficulty,
    video_url,
    notes,
    tags,
    status,
    featured: input?.featured ? 1 : 0
  };
}
__name(validatePost, "validatePost");

// api/admin/categories/[id].ts
var onRequestPut = handle(async ({ env, request, params }) => {
  const input = validateCategory(await readJson(request));
  return json(await updateCategory(env.DB, idParam(params.id), input));
});
var onRequestDelete = handle(async ({ env, params }) => {
  await deleteCategory(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});

// api/admin/posts/[id].ts
var onRequestGet = handle(async ({ env, params }) => {
  const post = await getPostById(env.DB, idParam(params.id));
  if (!post) throw new HttpError(404, "Post not found");
  return json(post);
});
var onRequestPut2 = handle(async ({ env, request, params }) => {
  const input = validatePost(await readJson(request));
  return json(await updatePost(env.DB, idParam(params.id), input));
});
var onRequestDelete2 = handle(async ({ env, params }) => {
  await deletePost(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});

// api/admin/categories/index.ts
var onRequestGet2 = handle(
  async ({ env }) => json(await listCategories(env.DB, { publishedCountsOnly: false }))
);
var onRequestPost = handle(async ({ env, request }) => {
  const input = validateCategory(await readJson(request));
  return json(await createCategory(env.DB, input), { status: 201 });
});

// api/admin/posts/index.ts
var onRequestGet3 = handle(async ({ env, request }) => {
  const sp = new URL(request.url).searchParams;
  const status = sp.get("status") || "all";
  const cat = sp.get("category");
  const sort = sp.get("sort");
  return json(
    await listPosts(env.DB, {
      status: status && ["all", "draft", "published"].includes(status) ? status : "all",
      categoryId: cat === "none" ? "none" : cat ? Number(cat) || void 0 : void 0,
      q: sp.get("q")?.slice(0, 100) || void 0,
      sort: sort && ["recent", "title", "popular", "updated"].includes(sort) ? sort : "updated",
      page: intParam(sp.get("page"), 1, 1, 1e4),
      pageSize: intParam(sp.get("pageSize"), 25, 1, 100)
    })
  );
});
var onRequestPost2 = handle(async ({ env, request }) => {
  const input = validatePost(await readJson(request));
  return json(await createPost(env.DB, input), { status: 201 });
});

// api/admin/stats.ts
var onRequestGet4 = handle(async ({ env }) => {
  const [totals, recent, popular] = await Promise.all([
    stats(env.DB),
    listPosts(env.DB, { status: "all", sort: "updated", page: 1, pageSize: 6 }),
    listPosts(env.DB, { status: "published", sort: "popular", page: 1, pageSize: 6 })
  ]);
  return json({ totals, recent: recent.items, popular: popular.items });
});

// ../server/auth.ts
var COOKIE_NAME = "chords_session";
var enc = new TextEncoder();
function b64url(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(b64url, "b64url");
function fromB64url(s) {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
__name(fromB64url, "fromB64url");
function timingSafeEqual(a, b) {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
__name(timingSafeEqual, "timingSafeEqual");
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
__name(hmacKey, "hmacKey");
function requireSecret(env) {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new HttpError(500, "SESSION_SECRET is missing or shorter than 32 characters. See .env.example.");
  }
  return secret;
}
__name(requireSecret, "requireSecret");
async function createSessionToken(env, username) {
  const hours = Number(env.SESSION_TTL_HOURS) || 168;
  const maxAge = Math.round(hours * 3600);
  const payload = b64url(enc.encode(JSON.stringify({ u: username, exp: Math.floor(Date.now() / 1e3) + maxAge })));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(requireSecret(env)), enc.encode(payload));
  return { token: `${payload}.${b64url(sig)}`, maxAge };
}
__name(createSessionToken, "createSessionToken");
async function verifySessionToken(env, token) {
  if (!token || !env.SESSION_SECRET) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(requireSecret(env)), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (!data.u || typeof data.exp !== "number" || data.exp < Date.now() / 1e3) return null;
    return { username: data.u };
  } catch {
    return null;
  }
}
__name(verifySessionToken, "verifySessionToken");
function getCookie(request, name) {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}
__name(getCookie, "getCookie");
function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}
__name(sessionCookie, "sessionCookie");
function clearSessionCookie(request) {
  return sessionCookie(request, "", 0);
}
__name(clearSessionCookie, "clearSessionCookie");
async function verifyPasswordHash(password, stored) {
  const [algo, iterStr, saltB64, hashB64] = stored.trim().split(/[:$]/);
  if (algo !== "pbkdf2" || !iterStr || !saltB64 || !hashB64) return false;
  const iterations = Number(iterStr);
  if (!Number.isInteger(iterations) || iterations < 1e4 || iterations > 1e5) return false;
  const expected = fromB64url(hashB64);
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64url(saltB64), iterations },
    key,
    expected.length * 8
  );
  return timingSafeEqual(new Uint8Array(bits), expected);
}
__name(verifyPasswordHash, "verifyPasswordHash");
async function checkCredentials(env, username, password) {
  const expectedUser = env.ADMIN_USERNAME || "admin";
  const userOk = timingSafeEqual(enc.encode(username), enc.encode(expectedUser));
  let passOk = false;
  if (env.ADMIN_PASSWORD_HASH) {
    passOk = await verifyPasswordHash(password, env.ADMIN_PASSWORD_HASH);
  } else if (env.ADMIN_PASSWORD) {
    passOk = timingSafeEqual(enc.encode(password), enc.encode(env.ADMIN_PASSWORD));
  } else {
    throw new HttpError(500, "No admin password configured. Set ADMIN_PASSWORD_HASH (see README).");
  }
  return userOk && passOk;
}
__name(checkCredentials, "checkCredentials");
function assertSameOrigin(request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, "Cross-origin request rejected");
}
__name(assertSameOrigin, "assertSameOrigin");
var WINDOW_SECONDS = 15 * 60;
var MAX_FAILURES = 5;
function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
__name(clientIp, "clientIp");
async function assertNotRateLimited(env, ip) {
  const since = Math.floor(Date.now() / 1e3) - WINDOW_SECONDS;
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND created_at > ?").bind(ip, since).first();
  if ((row?.n ?? 0) >= MAX_FAILURES) throw new HttpError(429, "Too many failed attempts. Try again in 15 minutes.");
}
__name(assertNotRateLimited, "assertNotRateLimited");
async function recordFailure(env, ip) {
  const now2 = Math.floor(Date.now() / 1e3);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO login_attempts (ip, created_at) VALUES (?, ?)").bind(ip, now2),
    env.DB.prepare("DELETE FROM login_attempts WHERE created_at < ?").bind(now2 - 86400)
  ]);
}
__name(recordFailure, "recordFailure");
async function clearFailures(env, ip) {
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
}
__name(clearFailures, "clearFailures");

// api/auth/login.ts
var onRequestPost3 = handle(async ({ env, request }) => {
  const ip = clientIp(request);
  await assertNotRateLimited(env, ip);
  const body = await readJson(request);
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) throw new HttpError(400, "Username and password are required");
  if (!await checkCredentials(env, username, password)) {
    await recordFailure(env, ip);
    throw new HttpError(401, "Invalid username or password");
  }
  await clearFailures(env, ip);
  const { token, maxAge } = await createSessionToken(env, username);
  return json({ username }, { headers: { "set-cookie": sessionCookie(request, token, maxAge) } });
});

// api/auth/logout.ts
var onRequestPost4 = /* @__PURE__ */ __name(async ({ request }) => json({ ok: true }, { headers: { "set-cookie": clearSessionCookie(request) } }), "onRequestPost");

// api/auth/me.ts
var onRequestGet5 = handle(async ({ data }) => {
  if (!data.user) throw new HttpError(401, "Not authenticated");
  return json(data.user);
});

// api/categories/[slug].ts
var onRequestGet6 = handle(async ({ env, params }) => {
  const category = await getCategoryBySlug(env.DB, String(params.slug));
  if (!category) throw new HttpError(404, "Category not found");
  return publicJson(category);
});

// api/posts/[slug].ts
var onRequestGet7 = handle(async ({ env, params }) => {
  const post = await getPostBySlug(env.DB, String(params.slug));
  if (!post) throw new HttpError(404, "Song not found");
  return publicJson(post, 60);
});

// api/views/[slug].ts
var onRequestPost5 = handle(async ({ env, params }) => {
  await env.DB.prepare("UPDATE posts SET views = views + 1 WHERE slug = ? AND status = 'published'").bind(String(params.slug)).run();
  return json({ ok: true });
});

// api/artists.ts
var onRequestGet8 = handle(async ({ env }) => publicJson(await listArtists(env.DB), 120));

// api/categories/index.ts
var onRequestGet9 = handle(
  async ({ env }) => publicJson(await listCategories(env.DB, { publishedCountsOnly: true }))
);

// api/posts/index.ts
var onRequestGet10 = handle(async ({ env, request }) => {
  const sp = new URL(request.url).searchParams;
  const sort = sp.get("sort");
  const result = await listPosts(env.DB, {
    status: "published",
    q: sp.get("q")?.slice(0, 100) || void 0,
    categorySlug: sp.get("category") || void 0,
    tag: sp.get("tag") || void 0,
    artist: sp.get("artist") || void 0,
    featured: sp.get("featured") === "1",
    sort: sort && ["recent", "title", "popular"].includes(sort) ? sort : "recent",
    page: intParam(sp.get("page"), 1, 1, 1e4),
    pageSize: intParam(sp.get("pageSize"), 20, 1, 100)
  });
  return publicJson(result, 30);
});

// ../server/env.ts
function siteInfo(env, request) {
  const fallbackUrl = request ? new URL(request.url).origin : "http://localhost:8788";
  return {
    name: env.SITE_NAME || "Chords",
    description: env.SITE_DESCRIPTION || "Guitar chords, lyrics and tabs.",
    url: (env.SITE_URL || fallbackUrl).replace(/\/+$/, "")
  };
}
__name(siteInfo, "siteInfo");

// api/site.ts
var onRequestGet11 = /* @__PURE__ */ __name(async ({ env, request }) => publicJson(siteInfo(env, request), 300), "onRequestGet");

// api/tags.ts
var onRequestGet12 = handle(async ({ env }) => publicJson(await listTags(env.DB), 120));

// ../server/seo.ts
function plainLyrics(post) {
  let text = post.content.replace(/\{(start_of_tab|sot|start_of_alphatex)[^}]*\}[\s\S]*?\{(end_of_tab|eot|end_of_alphatex)\}/gi, "");
  if (post.content_format === "chordpro") {
    text = text.replace(/^\s*\{(?:c|comment|ci|comment_italic)\s*:\s*([^}]*)\}\s*$/gim, "($1)").replace(/^\s*\{[^}]*\}\s*$/gm, "").replace(/\[[^\]]*\]/g, "");
  }
  return text.replace(/\n{3,}/g, "\n\n").trim();
}
__name(plainLyrics, "plainLyrics");
function describe(post) {
  const parts = [`${post.title}${post.artist ? ` by ${post.artist}` : ""} \u2014 chords`];
  if (post.song_key) parts.push(`key of ${post.song_key}`);
  if (post.capo) parts.push(`capo ${post.capo}`);
  const lyric = plainLyrics(post).replace(/\s+/g, " ").slice(0, 110);
  return `${parts.join(", ")}. ${lyric}${lyric.length >= 110 ? "\u2026" : ""}`.trim();
}
__name(describe, "describe");
function rewriteShell(shell, site, post) {
  const url = `${site.url}/song/${post.slug}`;
  const title = `${post.title}${post.artist ? ` \u2013 ${post.artist}` : ""} chords | ${site.name}`;
  const description = describe(post);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "MusicComposition",
    name: post.title,
    composer: post.artist ? { "@type": "Person", name: post.artist } : void 0,
    musicalKey: post.song_key || void 0,
    url,
    datePublished: post.published_at ?? void 0,
    dateModified: post.updated_at
  };
  const safeJson = /* @__PURE__ */ __name((v) => JSON.stringify(v).replace(/</g, "\\u003c"), "safeJson");
  const head = `
    <meta name="description" content="${escapeHtml(description)}">
    <link rel="canonical" href="${escapeHtml(url)}">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${escapeHtml(url)}">
    <meta property="og:site_name" content="${escapeHtml(site.name)}">
    <meta name="twitter:card" content="summary">
    <script type="application/ld+json">${safeJson(jsonLd)}<\/script>
    <script id="preload-post" type="application/json">${safeJson(post)}<\/script>`;
  const fallback = `<article class="ssr-fallback"><h1>${escapeHtml(post.title)}</h1>
    ${post.artist ? `<p>${escapeHtml(post.artist)}</p>` : ""}<pre>${escapeHtml(plainLyrics(post))}</pre></article>`;
  return new HTMLRewriter().on("title", { element: /* @__PURE__ */ __name((el) => void el.setInnerContent(title), "element") }).on('meta[name="description"]', { element: /* @__PURE__ */ __name((el) => void el.remove(), "element") }).on("head", { element: /* @__PURE__ */ __name((el) => void el.append(head, { html: true }), "element") }).on("#app", { element: /* @__PURE__ */ __name((el) => void el.setInnerContent(fallback, { html: true }), "element") }).transform(shell);
}
__name(rewriteShell, "rewriteShell");

// song/[slug].ts
var onRequestGet13 = /* @__PURE__ */ __name(async ({ env, request, params }) => {
  const shell = await env.ASSETS.fetch(new URL("/", request.url));
  try {
    const post = await getPostBySlug(env.DB, String(params.slug));
    if (!post) {
      return new Response(shell.body, { status: 404, headers: shell.headers });
    }
    const res = rewriteShell(shell, siteInfo(env, request), post);
    const out = new Response(res.body, res);
    out.headers.set("cache-control", "public, max-age=60, s-maxage=300");
    return out;
  } catch (err) {
    console.error("song SSR failed", err);
    return shell;
  }
}, "onRequestGet");

// robots.txt.ts
var onRequestGet14 = /* @__PURE__ */ __name(async ({ env, request }) => new Response(`User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${siteInfo(env, request).url}/sitemap.xml
`, {
  headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" }
}), "onRequestGet");

// rss.xml.ts
var onRequestGet15 = /* @__PURE__ */ __name(async ({ env, request }) => {
  const site = siteInfo(env, request);
  const { items } = await listPosts(env.DB, { status: "published", sort: "recent", page: 1, pageSize: 30 });
  const entries = items.map((p) => {
    const link = `${site.url}/song/${p.slug}`;
    return `<item><title>${escapeXml(p.title + (p.artist ? ` \u2013 ${p.artist}` : ""))}</title><link>${escapeXml(link)}</link><guid>${escapeXml(link)}</guid>${p.published_at ? `<pubDate>${new Date(p.published_at).toUTCString()}</pubDate>` : ""}${p.category_name ? `<category>${escapeXml(p.category_name)}</category>` : ""}</item>`;
  }).join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${escapeXml(site.name)}</title><link>${escapeXml(site.url)}</link><description>${escapeXml(site.description)}</description>
${entries}
</channel></rss>`,
    { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=900" } }
  );
}, "onRequestGet");

// sitemap.xml.ts
var onRequestGet16 = /* @__PURE__ */ __name(async ({ env, request }) => {
  const site = siteInfo(env, request);
  const [posts, cats] = await env.DB.batch([
    env.DB.prepare("SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT 45000"),
    env.DB.prepare("SELECT slug, updated_at FROM categories")
  ]);
  const urls = [
    `<url><loc>${escapeXml(site.url)}/</loc><changefreq>daily</changefreq></url>`,
    ...(cats?.results ?? []).map((c) => `<url><loc>${escapeXml(`${site.url}/category/${c.slug}`)}</loc><lastmod>${c.updated_at}</lastmod></url>`),
    ...(posts?.results ?? []).map((p) => `<url><loc>${escapeXml(`${site.url}/song/${p.slug}`)}</loc><lastmod>${p.updated_at}</lastmod></url>`)
  ];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`,
    { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } }
  );
}, "onRequestGet");

// api/_middleware.ts
var onRequest = /* @__PURE__ */ __name(async (ctx) => {
  try {
    assertSameOrigin(ctx.request);
    const user = await verifySessionToken(ctx.env, getCookie(ctx.request, COOKIE_NAME));
    if (user) ctx.data.user = user;
    if (new URL(ctx.request.url).pathname.startsWith("/api/admin/") && !user) {
      throw new HttpError(401, "Not authenticated");
    }
    return await ctx.next();
  } catch (err) {
    return errorResponse(err);
  }
}, "onRequest");

// ../server/headers.ts
var CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

// _middleware.ts
var onRequest2 = /* @__PURE__ */ __name(async (ctx) => {
  let res;
  try {
    res = await ctx.next();
  } catch (err) {
    res = errorResponse(err);
  }
  res = new Response(res.body, res);
  res.headers.set("x-content-type-options", "nosniff");
  res.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  res.headers.set("x-frame-options", "DENY");
  if (res.headers.get("content-type")?.includes("text/html")) {
    res.headers.set("content-security-policy", CONTENT_SECURITY_POLICY);
  }
  return res;
}, "onRequest");

// ../.wrangler/tmp/pages-kzqN4e/functionsRoutes-0.8565122915225468.mjs
var routes = [
  {
    routePath: "/api/admin/categories/:id",
    mountPath: "/api/admin/categories",
    method: "DELETE",
    middlewares: [],
    modules: [onRequestDelete]
  },
  {
    routePath: "/api/admin/categories/:id",
    mountPath: "/api/admin/categories",
    method: "PUT",
    middlewares: [],
    modules: [onRequestPut]
  },
  {
    routePath: "/api/admin/posts/:id",
    mountPath: "/api/admin/posts",
    method: "DELETE",
    middlewares: [],
    modules: [onRequestDelete2]
  },
  {
    routePath: "/api/admin/posts/:id",
    mountPath: "/api/admin/posts",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet]
  },
  {
    routePath: "/api/admin/posts/:id",
    mountPath: "/api/admin/posts",
    method: "PUT",
    middlewares: [],
    modules: [onRequestPut2]
  },
  {
    routePath: "/api/admin/categories",
    mountPath: "/api/admin/categories",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet2]
  },
  {
    routePath: "/api/admin/categories",
    mountPath: "/api/admin/categories",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost]
  },
  {
    routePath: "/api/admin/posts",
    mountPath: "/api/admin/posts",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet3]
  },
  {
    routePath: "/api/admin/posts",
    mountPath: "/api/admin/posts",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost2]
  },
  {
    routePath: "/api/admin/stats",
    mountPath: "/api/admin",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet4]
  },
  {
    routePath: "/api/auth/login",
    mountPath: "/api/auth",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost3]
  },
  {
    routePath: "/api/auth/logout",
    mountPath: "/api/auth",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost4]
  },
  {
    routePath: "/api/auth/me",
    mountPath: "/api/auth",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet5]
  },
  {
    routePath: "/api/categories/:slug",
    mountPath: "/api/categories",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet6]
  },
  {
    routePath: "/api/posts/:slug",
    mountPath: "/api/posts",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet7]
  },
  {
    routePath: "/api/views/:slug",
    mountPath: "/api/views",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost5]
  },
  {
    routePath: "/api/artists",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet8]
  },
  {
    routePath: "/api/categories",
    mountPath: "/api/categories",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet9]
  },
  {
    routePath: "/api/posts",
    mountPath: "/api/posts",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet10]
  },
  {
    routePath: "/api/site",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet11]
  },
  {
    routePath: "/api/tags",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet12]
  },
  {
    routePath: "/song/:slug",
    mountPath: "/song",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet13]
  },
  {
    routePath: "/robots.txt",
    mountPath: "/",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet14]
  },
  {
    routePath: "/rss.xml",
    mountPath: "/",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet15]
  },
  {
    routePath: "/sitemap.xml",
    mountPath: "/",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet16]
  },
  {
    routePath: "/api",
    mountPath: "/api",
    method: "",
    middlewares: [onRequest],
    modules: []
  },
  {
    routePath: "/",
    mountPath: "/",
    method: "",
    middlewares: [onRequest2],
    modules: []
  }
];

// ../node_modules/path-to-regexp/dist.es2015/index.js
function lexer(str2) {
  var tokens = [];
  var i = 0;
  while (i < str2.length) {
    var char = str2[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str2[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str2[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str2[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str2[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str2.length) {
        var code = str2.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str2[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str2[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str2.length) {
        if (str2[j] === "\\") {
          pattern += str2[j++] + str2[j++];
          continue;
        }
        if (str2[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str2[j] === "(") {
          count++;
          if (str2[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str2[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str2[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
function parse(str2, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str2);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
function match(str2, options) {
  var keys = [];
  var re = pathToRegexp(str2, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
function escapeString(str2) {
  return str2.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");

// ../node_modules/wrangler/templates/pages-template-worker.ts
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function getOriginalPathPrefix(requestPath, normalizedPrefix) {
  let end = 0;
  for (let index = 0; index < normalizedPrefix.length; index++) {
    end++;
    if (normalizedPrefix[index] === "/") {
      while (requestPath[end] === "/") {
        end++;
      }
    }
  }
  return requestPath.slice(0, end);
}
__name(getOriginalPathPrefix, "getOriginalPathPrefix");
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  const normalizedRequestPath = requestPath.replace(/\/+/g, "/");
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath) || routeMatcher(normalizedRequestPath);
    const originalMountMatch = mountMatcher(requestPath);
    const mountMatchResult = originalMountMatch || mountMatcher(normalizedRequestPath);
    if (matchResult && mountMatchResult) {
      const path = originalMountMatch ? originalMountMatch.path : getOriginalPathPrefix(requestPath, mountMatchResult.path);
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
export {
  pages_template_worker_default as default
};
