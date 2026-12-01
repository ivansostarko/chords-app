import type {
  Category,
  CategoryInput,
  Paginated,
  Post,
  PostInput,
  PostSummary,
  SiteInfo,
} from '../shared/types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string; details?: Record<string, string> };
  if (!res.ok) throw new ApiError(res.status, data.error || res.statusText, data.details);
  return data as T;
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export interface PostListParams {
  q?: string;
  category?: string;
  tag?: string;
  artist?: string;
  featured?: boolean;
  sort?: 'recent' | 'title' | 'popular';
  page?: number;
  pageSize?: number;
}

export interface AdminPostListParams {
  q?: string;
  status?: 'all' | 'draft' | 'published';
  category?: string;
  sort?: 'updated' | 'recent' | 'title' | 'popular';
  page?: number;
}

export interface AdminStats {
  totals: { posts: number; published: number; drafts: number; categories: number; views: number };
  recent: PostSummary[];
  popular: PostSummary[];
}

export const api = {
  site: () => request<SiteInfo>('GET', '/api/site'),
  categories: () => request<Category[]>('GET', '/api/categories'),
  category: (slug: string) => request<Category>('GET', `/api/categories/${encodeURIComponent(slug)}`),
  posts: (p: PostListParams = {}) => request<Paginated<PostSummary>>('GET', `/api/posts${qs({ ...p })}`),
  post: (slug: string) => request<Post>('GET', `/api/posts/${encodeURIComponent(slug)}`),
  view: (slug: string) => request<{ ok: boolean }>('POST', `/api/views/${encodeURIComponent(slug)}`),
  tags: () => request<{ tag: string; count: number }[]>('GET', '/api/tags'),
  artists: () => request<{ artist: string; count: number }[]>('GET', '/api/artists'),

  auth: {
    me: () => request<{ username: string }>('GET', '/api/auth/me'),
    login: (username: string, password: string) => request<{ username: string }>('POST', '/api/auth/login', { username, password }),
    logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout', {}),
  },

  admin: {
    stats: () => request<AdminStats>('GET', '/api/admin/stats'),
    categories: () => request<Category[]>('GET', '/api/admin/categories'),
    createCategory: (c: CategoryInput) => request<Category>('POST', '/api/admin/categories', c),
    updateCategory: (id: number, c: CategoryInput) => request<Category>('PUT', `/api/admin/categories/${id}`, c),
    deleteCategory: (id: number) => request<void>('DELETE', `/api/admin/categories/${id}`),
    posts: (p: AdminPostListParams = {}) => request<Paginated<PostSummary>>('GET', `/api/admin/posts${qs({ ...p })}`),
    post: (id: number) => request<Post>('GET', `/api/admin/posts/${id}`),
    createPost: (p: PostInput) => request<Post>('POST', '/api/admin/posts', p),
    updatePost: (id: number, p: PostInput) => request<Post>('PUT', `/api/admin/posts/${id}`, p),
    deletePost: (id: number) => request<void>('DELETE', `/api/admin/posts/${id}`),
  },
};
