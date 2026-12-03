import type { Handler } from '../../../server/env';
import { HttpError, handle, json, readJson } from '../../../server/http';
import { getAccountData, mutateAccountData, type AccountMutation } from '../../../server/repo';

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(422, 'Invalid request');
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, field: string, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new HttpError(422, `Invalid ${field}`);
  return parsed;
}

function name(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
    throw new HttpError(422, 'Name must be between 1 and 80 characters');
  }
  return value.trim();
}

function parseMutation(input: unknown): AccountMutation {
  const value = record(input);
  switch (value.action) {
    case 'favorite':
      if (typeof value.active !== 'boolean') throw new HttpError(422, 'Invalid favorite state');
      return { action: value.action, postId: integer(value.postId, 'song'), active: value.active };
    case 'collection-create':
    case 'setlist-create':
      return { action: value.action, name: name(value.name) };
    case 'collection-delete':
      return { action: value.action, collectionId: integer(value.collectionId, 'collection') };
    case 'collection-song':
      if (typeof value.active !== 'boolean') throw new HttpError(422, 'Invalid collection state');
      return {
        action: value.action,
        collectionId: integer(value.collectionId, 'collection'),
        postId: integer(value.postId, 'song'),
        active: value.active,
      };
    case 'setlist-delete':
      return { action: value.action, setlistId: integer(value.setlistId, 'setlist') };
    case 'setlist-song':
      if (value.operation !== 'add' && value.operation !== 'remove' && value.operation !== 'transpose' && value.operation !== 'move') {
        throw new HttpError(422, 'Invalid setlist operation');
      }
      const direction = value.direction;
      if (value.operation === 'move' && direction !== -1 && direction !== 1) {
        throw new HttpError(422, 'Invalid setlist movement direction');
      }
      return {
        action: value.action,
        setlistId: integer(value.setlistId, 'setlist'),
        postId: integer(value.postId, 'song'),
        operation: value.operation,
        ...(value.operation === 'transpose' ? { transpose: integer(value.transpose, 'transpose', -11, 11) } : {}),
        ...(value.operation === 'move' ? { direction: direction === -1 ? -1 : 1 } : {}),
      };
    case 'pattern-create': {
      const pattern = typeof value.pattern === 'string' ? value.pattern.trim().split(/\s+/) : [];
      if (!pattern.length || pattern.length > 32 || pattern.some((stroke) => !['D', 'U', 'x', '-'].includes(stroke))) {
        throw new HttpError(422, 'Use up to 32 rhythm strokes: D, U, x, or -');
      }
      return { action: value.action, name: name(value.name), pattern: pattern.join(' ') };
    }
    case 'pattern-delete':
      return { action: value.action, patternId: integer(value.patternId, 'rhythm pattern') };
    case 'practice':
      return {
        action: value.action,
        postId: integer(value.postId, 'song'),
        durationSeconds: integer(value.durationSeconds, 'practice duration', 1, 86_400),
        bpm: value.bpm === null ? null : integer(value.bpm, 'tempo', 20, 400),
      };
    default:
      throw new HttpError(422, 'Unknown account action');
  }
}

export const onRequestGet: Handler = handle(async ({ data, env }) => {
  if (!data.account) throw new HttpError(401, 'Not signed in');
  return json(await getAccountData(env.DB, data.account.id));
});

export const onRequestPost: Handler = handle(async ({ data, env, request }) => {
  if (!data.account) throw new HttpError(401, 'Not signed in');
  await mutateAccountData(env.DB, data.account.id, parseMutation(await readJson<unknown>(request)));
  return json({ ok: true });
});
