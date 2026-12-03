import type {
  Album,
  AlbumInput,
  AlbumSummary,
  ArtistSummary,
  Category,
  CategoryInput,
  Paginated,
  Post,
  PostInput,
  PostSummary,
  PostRevision,
  ArtistInput,
  SiteInfo,
  SongComment,
  SongFeedback,
  SongRatingSummary,
  TrackingSettings,
  BackupSummary,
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
  instrument?: 'guitar' | 'ukulele';
  featured?: boolean;
  sort?: 'recent' | 'title' | 'popular';
  page?: number;
  pageSize?: number;
}

export interface AdminPostListParams {
  q?: string;
  status?: 'all' | 'draft' | 'published';
  artist?: string;
  sort?:
    | 'updated'
    | 'updated_asc'
    | 'recent'
    | 'title'
    | 'title_desc'
    | 'artist'
    | 'artist_desc'
    | 'status'
    | 'status_desc'
    | 'popular'
    | 'popular_asc';
  pageSize?: number;
  page?: number;
}

export interface AdminStats {
  totals: {
    posts: number;
    published: number;
    drafts: number;
    artists: number;
    views: number;
    accounts: number;
    favorites: number;
    practice_sessions: number;
    practice_seconds: number;
  };
  recent: PostSummary[];
  popular: PostSummary[];
  mostSaved: { post: PostSummary; saves: number }[];
  mostPracticed: { post: PostSummary; sessions: number; seconds: number }[];
}

export interface AccountData {
  favorites: { id: number; slug: string; title: string; artist: string }[];
  collections: {
    id: number;
    name: string;
    songs: { id: number; slug: string; title: string; artist: string }[];
  }[];
  setlists: {
    id: number;
    name: string;
    songs: { id: number; slug: string; title: string; artist: string; position: number; transpose: number; notes: string }[];
  }[];
  patterns: { id: number; name: string; pattern: string }[];
  practice: {
    sessions: number;
    seconds: number;
    recent: { title: string; slug: string; artist: string; bpm: number | null; duration_seconds: number; practiced_at: string }[];
  };
}

export const api = {
  site: () => request<SiteInfo>('GET', '/api/site'),
  categories: () => request<Category[]>('GET', '/api/categories'),
  category: (slug: string) => request<Category>('GET', `/api/categories/${encodeURIComponent(slug)}`),
  posts: (p: PostListParams = {}) => request<Paginated<PostSummary>>('GET', `/api/posts${qs({ ...p })}`),
  post: (slug: string) => request<Post>('GET', `/api/posts/${encodeURIComponent(slug)}`),
  feedback: (slug: string) => request<SongFeedback>('GET', `/api/posts/${encodeURIComponent(slug)}/feedback`),
  rateSong: (slug: string, rating: number, voter_id: string) =>
    request<{ type: 'rating'; rating: SongRatingSummary }>('POST', `/api/posts/${encodeURIComponent(slug)}/feedback`, {
      type: 'rating',
      rating,
      voter_id,
    }),
  commentSong: (slug: string, nickname: string, content: string, turnstileToken = '') =>
    request<{ type: 'comment'; comment: SongComment; feedback: SongFeedback }>(
      'POST',
      `/api/posts/${encodeURIComponent(slug)}/feedback`,
      {
      type: 'comment',
      nickname,
      content,
      turnstile_token: turnstileToken,
      },
    ),
  view: (slug: string) => request<{ ok: boolean }>('POST', `/api/views/${encodeURIComponent(slug)}`),
  tags: () => request<{ tag: string; count: number }[]>('GET', '/api/tags'),
  artists: () => request<ArtistSummary[]>('GET', '/api/artists'),
  albums: () => request<AlbumSummary[]>('GET', '/api/albums'),
  album: (slug: string) => request<Album>('GET', `/api/albums/${encodeURIComponent(slug)}`),

  auth: {
    me: () => request<{ username: string }>('GET', '/api/auth/me'),
    login: (username: string, password: string, turnstileToken = '') =>
      request<{ username: string }>('POST', '/api/auth/login', {
        username,
        password,
        turnstile_token: turnstileToken,
      }),
    logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout', {}),
  },

  account: {
    me: () => request<{ username: string }>('GET', '/api/account/auth'),
    login: (username: string, password: string) =>
      request<{ username: string }>('POST', '/api/account/auth', { action: 'login', username, password }),
    register: (username: string, password: string) =>
      request<{ username: string }>('POST', '/api/account/auth', { action: 'register', username, password }),
    logout: () => request<{ ok: boolean }>('DELETE', '/api/account/auth'),
    delete: (password: string) => request<{ ok: boolean }>('DELETE', '/api/account/auth', { action: 'delete', password }),
    data: () => request<AccountData>('GET', '/api/account/data'),
    mutate: (input: Record<string, unknown>) => request<{ ok: boolean }>('POST', '/api/account/data', input),
  },

  admin: {
    stats: () => request<AdminStats>('GET', '/api/admin/stats'),
    settings: () => request<TrackingSettings>('GET', '/api/admin/settings'),
    updateSettings: (s: TrackingSettings) => request<TrackingSettings>('PUT', '/api/admin/settings', s),
    categories: () => request<Category[]>('GET', '/api/admin/categories'),
    artists: () => request<ArtistSummary[]>('GET', '/api/admin/artists'),
    createArtist: (artist: ArtistInput) =>
      request<{ id: number; name: string; image_key: string }>('POST', '/api/admin/artists', artist),
    updateArtist: (id: number, artist: ArtistInput) =>
      request<{ id: number; name: string; image_key: string }>('PUT', `/api/admin/artists/${id}`, artist),
    deleteArtist: (id: number) => request<void>('DELETE', `/api/admin/artists/${id}`),
    albums: () => request<AlbumSummary[]>('GET', '/api/admin/albums'),
    createAlbum: (album: AlbumInput) => request<AlbumSummary>('POST', '/api/admin/albums', album),
    updateAlbum: (id: number, album: AlbumInput) => request<AlbumSummary>('PUT', `/api/admin/albums/${id}`, album),
    deleteAlbum: (id: number) => request<void>('DELETE', `/api/admin/albums/${id}`),
    backups: () => request<BackupSummary[]>('GET', '/api/admin/backups'),
    createBackup: () => request<BackupSummary>('POST', '/api/admin/backups'),
    restoreBackup: (id: string) => request<{ ok: boolean }>('POST', '/api/admin/backups/restore', { id }),
    revisions: (id: number) => request<PostRevision[]>('GET', `/api/admin/posts/${id}/revisions`),
    restoreRevision: (id: number, revisionId: number) =>
      request<Post>('POST', `/api/admin/posts/${id}/revisions/${revisionId}`),
    uploadAlbumArt: async (file: File): Promise<{ key: string; url: string }> => {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/admin/album-art', { method: 'POST', credentials: 'same-origin', body });
      const data = (await res.json().catch(() => ({}))) as { key?: string; url?: string; error?: string };
      if (!res.ok || !data.key || !data.url) throw new ApiError(res.status, data.error || res.statusText);
      return { key: data.key, url: data.url };
    },
    createCategory: (c: CategoryInput) => request<Category>('POST', '/api/admin/categories', c),
    updateCategory: (id: number, c: CategoryInput) => request<Category>('PUT', `/api/admin/categories/${id}`, c),
    deleteCategory: (id: number) => request<void>('DELETE', `/api/admin/categories/${id}`),
    posts: (p: AdminPostListParams = {}) => request<Paginated<PostSummary>>('GET', `/api/admin/posts${qs({ ...p })}`),
    post: (id: number) => request<Post>('GET', `/api/admin/posts/${id}`),
    createPost: (p: PostInput) => request<Post>('POST', '/api/admin/posts', p),
    updatePost: (id: number, p: PostInput) => request<Post>('PUT', `/api/admin/posts/${id}`, p),
    deletePost: (id: number) => request<void>('DELETE', `/api/admin/posts/${id}`),
    comments: (id: number, page = 1, pageSize = 25) =>
      request<Paginated<SongComment>>('GET', `/api/admin/posts/${id}/comments${qs({ page, pageSize })}`),
    updateComment: (postId: number, commentId: number, nickname: string, content: string) =>
      request<SongComment>('PUT', `/api/admin/posts/${postId}/comments/${commentId}`, { nickname, content }),
    deleteComment: (postId: number, commentId: number) =>
      request<void>('DELETE', `/api/admin/posts/${postId}/comments/${commentId}`),
  },
};
