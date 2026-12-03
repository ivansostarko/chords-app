import type { BackupSummary } from '../shared/types';
import type { Env } from './env';
import { HttpError } from './http';
import { exportDatabase, restoreDatabase, type DatabaseBackup } from './repo';

const DATABASE_PREFIX = 'backups/';
const MEDIA_PREFIX = 'backup-media/';
const MAX_BACKUP_SIZE = 50 * 1024 * 1024;
const MEDIA_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/;
const BACKUP_ID_PATTERN = /^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function buckets(env: Env): { art: R2Bucket; backups: R2Bucket } {
  if (!env.ALBUM_ART || !env.BACKUPS) {
    throw new HttpError(503, 'Configure both ALBUM_ART and BACKUPS R2 bindings before using backups');
  }
  return { art: env.ALBUM_ART, backups: env.BACKUPS };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseBackup(value: unknown): DatabaseBackup {
  if (!isRecord(value) || value.format !== 'chords-app-database-backup' || value.version !== 1 || !isRecord(value.tables)) {
    throw new HttpError(422, 'This backup format is not supported');
  }
  const tableNames = [
    'categories', 'artists', 'albums', 'posts', 'site_settings', 'login_attempts', 'post_revisions',
  ] as const;
  for (const name of tableNames) {
    if (!Array.isArray(value.tables[name]) || value.tables[name].some((row) => !isRecord(row))) {
      throw new HttpError(422, `Backup table "${name}" is invalid`);
    }
  }
  for (const name of [
    'song_ratings', 'song_comments', 'accounts', 'user_favorites', 'user_collections', 'user_collection_songs',
    'user_setlists', 'user_setlist_songs', 'practice_sessions', 'user_rhythm_patterns',
  ] as const) {
    if (
      value.tables[name] !== undefined &&
      (!Array.isArray(value.tables[name]) || value.tables[name].some((row) => !isRecord(row)))
    ) {
      throw new HttpError(422, `Backup table "${name}" is invalid`);
    }
  }
  if (!Array.isArray(value.media_keys) || value.media_keys.some((key) => typeof key !== 'string' || !MEDIA_KEY_PATTERN.test(key))) {
    throw new HttpError(422, 'Backup media list is invalid');
  }
  if (typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))) {
    throw new HttpError(422, 'Backup timestamp is invalid');
  }
  return value as unknown as DatabaseBackup;
}

export async function listBackups(env: Env): Promise<BackupSummary[]> {
  const { backups } = buckets(env);
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const result = await backups.list({ prefix: DATABASE_PREFIX, limit: 1000, cursor, include: ['customMetadata'] });
    objects.push(...result.objects);
    if (!result.truncated) break;
    cursor = result.cursor;
  }
  return objects
    .filter((object) => object.key.startsWith(DATABASE_PREFIX) && object.key.endsWith('.json'))
    .map((object) => {
      const totalSize = Number(object.customMetadata?.total_size);
      return {
        id: object.key.slice(DATABASE_PREFIX.length, -'.json'.length),
        created_at: object.uploaded.toISOString(),
        size: Number.isFinite(totalSize) && totalSize > 0 ? totalSize : object.size,
      };
    })
    .filter((item) => BACKUP_ID_PATTERN.test(item.id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 100);
}

export async function createBackup(env: Env): Promise<BackupSummary> {
  const { art, backups } = buckets(env);
  const backupId = `${Date.now()}-${crypto.randomUUID()}`;
  const database = await exportDatabase(env.DB, []);
  const mediaKeys = [...new Set([
    ...database.tables.posts.map((row) => row.album_art_key),
    ...database.tables.albums.map((row) => row.cover_art_key),
    ...database.tables.artists.map((row) => row.image_key),
  ].filter((key): key is string => typeof key === 'string' && key !== ''))];
  if (mediaKeys.some((key) => !MEDIA_KEY_PATTERN.test(key))) throw new HttpError(500, 'Database contains an invalid album-art key');
  database.media_keys = mediaKeys;
  const serialized = JSON.stringify(database);
  let totalSize = new TextEncoder().encode(serialized).byteLength;
  if (totalSize > MAX_BACKUP_SIZE) {
    throw new HttpError(413, 'Database backup exceeds the 50 MB limit');
  }

  for (const key of mediaKeys) {
    const object = await art.head(key);
    if (!object) throw new HttpError(500, `Referenced album image is missing from R2: ${key}`);
    totalSize += object.size;
    if (totalSize > MAX_BACKUP_SIZE) throw new HttpError(413, 'Database and album images exceed the 50 MB backup limit');
  }
  for (const key of mediaKeys) {
    const object = await art.get(key);
    if (!object) throw new HttpError(500, `Referenced album image is missing from R2: ${key}`);
    await backups.put(`${MEDIA_PREFIX}${backupId}/${key}`, await object.arrayBuffer(), {
      httpMetadata: object.httpMetadata,
      customMetadata: object.customMetadata,
    });
  }
  await backups.put(`${DATABASE_PREFIX}${backupId}.json`, serialized, {
    httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' },
    customMetadata: { created_at: database.created_at, version: '1', total_size: String(totalSize) },
  });
  return { id: backupId, created_at: database.created_at, size: totalSize };
}

export async function restoreBackup(env: Env, backupId: string): Promise<void> {
  if (!BACKUP_ID_PATTERN.test(backupId)) throw new HttpError(404, 'Backup not found');
  const { art, backups } = buckets(env);
  const object = await backups.get(`${DATABASE_PREFIX}${backupId}.json`);
  if (!object) throw new HttpError(404, 'Backup not found');
  if (object.size > MAX_BACKUP_SIZE) throw new HttpError(413, 'Backup exceeds the 50 MB restore limit');
  let contents: unknown;
  try {
    contents = JSON.parse(await object.text()) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) throw new HttpError(422, 'Backup file is not valid JSON');
    throw error;
  }
  const backup = parseBackup(contents);
  let totalSize = object.size;
  for (const key of backup.media_keys) {
    const image = await backups.head(`${MEDIA_PREFIX}${backupId}/${key}`);
    if (!image) throw new HttpError(422, `Backup image is missing: ${key}`);
    totalSize += image.size;
    if (totalSize > MAX_BACKUP_SIZE) throw new HttpError(413, 'Database and album images exceed the 50 MB restore limit');
  }
  for (const key of backup.media_keys) {
    const image = await backups.get(`${MEDIA_PREFIX}${backupId}/${key}`);
    if (!image) throw new HttpError(422, `Backup image is missing: ${key}`);
    await art.put(key, await image.arrayBuffer(), {
      httpMetadata: image.httpMetadata,
      customMetadata: image.customMetadata,
    });
  }
  await restoreDatabase(env.DB, backup);
}
